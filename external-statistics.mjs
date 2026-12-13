import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { JsonRpcProvider, id, formatUnits } from 'ethers';
import { createExternalExecutionStore, verifiedExternalExecution } from './external-executions.mjs';
import { encodeExternalSwap } from './external-encoder.mjs';

const address = /^0x[0-9a-f]{40}$/i;
const hash = /^0x[0-9a-f]{64}$/i;
const solanaSignature = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const solanaMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const jupiterPrefix = 'Jupiter \u00b7 ';
const routeSeparator = ' \u2192 ';
const orderId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const externalVenue = name => typeof name === 'string' && name.length > 0 && !/^cookdex\b|^cookswap\b|^unified\b/i.test(name);
const lower = value => String(value || '').toLowerCase();
const now = () => Math.floor(Date.now() / 1000);

function solanaMessageHash(serialized) {
  const data = Buffer.from(serialized, 'base64');
  // Compact-u16 signature count precedes the fixed 64-byte signatures.
  let count = 0, header = 0;
  for (let shift = 0; shift <= 14; shift += 7) {
    if (header >= data.length) return null;
    const byte = data[header++];
    count |= (byte & 127) << shift;
    if (!(byte & 128)) {
      const offset = header + count * 64;
      return count > 0 && offset < data.length ? createHash('sha256').update(data.subarray(offset)).digest('hex') : null;
    }
  }
  return null;
}

async function priceInCents(chain, quote, native) {
  const path = native ? 'native-market/' + chain : 'token/' + chain + '/' + quote.input.address + '/market';
  try {
    if(!COOKDEX_ORIGIN)return null;
    const response = await fetch(COOKDEX_ORIGIN+'/api/public/' + path, { signal: AbortSignal.timeout(1700) });
    if (!response.ok) return null;
    const data = await response.json(), market = native ? data.market : data;
    if (!data.success || market?.stale || market?.unavailable || !market?.updatedAt ||
        Math.abs(now() - Number(market.updatedAt)) > 120) return null;
    const cents = Math.round(100 * Number(market.priceUsd) * Number(quote.amount ?? formatUnits(quote.amountInRaw, quote.input.decimals)));
    return Number.isSafeInteger(cents) && cents >= 0 && Number(market.priceUsd) > 0 ? cents : null;
  } catch {
    return null;
  }
}

async function solanaReceipt(signature) {
  const response = await fetch('https://solana-rpc.publicnode.com', {
    method:'POST', headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(10000),
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getTransaction',
      params:[signature,{encoding:'base64',commitment:'confirmed',maxSupportedTransactionVersion:0}]}),
  });
  const data = await response.json();
  if (!response.ok || data.error) throw Object.assign(Error('Solana receipt temporarily unavailable'),{status:503});
  return data.result;
}

import {COOKDEX_ORIGIN} from './settings.mjs';
export function installExternalStatistics(app) {
  const directory = process.env.SWAP_ADMIN_DATA || './data/admin';
  const keyPath = join(directory, 'external-statistics.key');
  mkdirSync(directory, { recursive: true });
  try {
    writeFileSync(keyPath, randomBytes(32), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const key = readFileSync(keyPath);
  const store = createExternalExecutionStore(join(directory, 'external-executions'));
  const sign = data => createHmac('sha256', key).update(data).digest();
  let active = 0;
  let lookupProvider;
  const internalDirectory = join(directory, 'external-orders');
  const internalReady = mkdir(internalDirectory, {recursive:true,mode:0o700});
  const pendingChecks = new Set();
  const orderPath = id => join(internalDirectory, id + '.json');
  const startedPath = id => join(internalDirectory, id + '.started');
  const discard = file => unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
  const expiration = setInterval(async () => {
    try {
      for (const name of await readdir(internalDirectory)) {
        const file = join(internalDirectory,name);
        const info = await stat(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
        if (info && Date.now()-info.mtimeMs > 604800000) await discard(file);
      }
    } catch (error) {
      console.warn('CookSwap internal statistics cleanup:',error.message);
    }
  }, 3600000);
  expiration.unref();

  async function observeInternal(path, method, result) {
    if (!result.success) return;
    const quote = result.quote;
    if (method === 'POST' && path === '/trade/market-quote') {
      if (!quote?.marketSwap || !orderId.test(quote.id) || typeof quote.router!=='string' || !quote.router ||
          !/^[a-z][a-z0-9_-]{0,39}$/.test(quote.chain || '') ||
          !(quote.input === 'native' || address.test(quote.input || '') || solanaMint.test(quote.input || '')) ||
          !Number.isFinite(Number(quote.amount)) || Number(quote.amount) <= 0) return;
      await internalReady;
      await writeFile(orderPath(quote.id), JSON.stringify({
        chain:quote.chain,input:quote.input,amount:quote.amount,router:quote.router,createdAt:now()
      }),{flag:'wx',mode:0o600}).catch(error=>{if(error.code!=='EEXIST')throw error;});
      return;
    }
    const order = result.order;
    if (!orderId.test(order?.id || '') || !order.marketSwap ||
        path !== '/trade/' + order.id + (method === 'POST' ? '/execute' : '') ||
        pendingChecks.has(order.id) || pendingChecks.size >= 4) return;
    await internalReady;
    const file = orderPath(order.id);
    const saved = await readFile(file,'utf8').then(JSON.parse).catch(error=>{
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!saved || saved.chain !== order.chain || saved.router !== order.router) return;
    if (['failed','cancelled','expired'].includes(order.status)) {
      await Promise.all([discard(file),discard(startedPath(order.id))]);
      return;
    }
    if (method === 'POST' && ['signing','submitted','verification_pending','confirmed'].includes(order.status)) {
      await writeFile(startedPath(order.id),'',{flag:'wx',mode:0o600}).catch(error=>{if(error.code!=='EEXIST')throw error;});
    }
    if (order.status !== 'confirmed' || now()-saved.createdAt>86400*7 ||
        !await stat(startedPath(order.id)).catch(error=>{if(error.code!=='ENOENT')throw error;})) return;
    pendingChecks.add(order.id);
    try {
      let timestamp, chainId, venues, wrapped;
      if (saved.chain === 'solana') {
        if (!saved.router.startsWith(jupiterPrefix) || !solanaSignature.test(order.txHash || '')) return;
        const receipt = await solanaReceipt(order.txHash);
        if (!receipt?.meta || receipt.meta.err) return;
        timestamp = receipt.blockTime;
        chainId = 101;
        venues = saved.router.slice(jupiterPrefix.length).split(routeSeparator).filter(Boolean);
        wrapped = 'So11111111111111111111111111111111111111112';
      } else {
        if (!hash.test(order.txHash || '')) return;
        const provider = await lookupProvider(saved.chain);
        const config = provider.swapContext;
        const receipt = await provider.getTransactionReceipt(order.txHash);
        if (receipt?.status !== 1) return;
        const router = lower(receipt.to);
        const own=[config.v2Router,config.v3Router].some(value=>lower(value)===router);
        const source = own ? {name:'CookDEX'} : [...config.externalSources,...config.sources].find(item =>
          item.name === saved.router && [item.router,item.executionAdapter].some(value=>lower(value)===router));
        if (!source) return;
        timestamp = (await provider.getBlock(receipt.blockHash))?.timestamp;
        chainId = Number(config.chainId);
        venues = [source.name];
        wrapped = config.wrapped;
      }
      if (!Number.isSafeInteger(timestamp) || timestamp < saved.createdAt - 3 || !venues.length) return;
      const native = saved.input === 'native' || lower(saved.input) === lower(wrapped);
      const usdCents = await priceInCents(saved.chain, {input:{address:saved.input},amount:saved.amount}, native);
      await store.record({chain:saved.chain,chainId,timestamp,hash:order.txHash,
        internal:!externalVenue(saved.router),venues:[...new Set(venues)],inputToken:saved.input,amount:saved.amount,usdCents});
      await Promise.all([discard(file),discard(startedPath(order.id))]);
    } finally {
      pendingChecks.delete(order.id);
    }
  }
  const token = expected => {
    const encoded = Buffer.from(JSON.stringify(expected)).toString('base64url');
    return encoded + '.' + sign(encoded).toString('base64url');
  };

  app.post('/api/network/solana/external-quote', async (req, res, next) => {
    const { owner, input, output, amount, slippageBps } = req.body || {};
    const asset = value => value === 'native' || solanaMint.test(value || '');
    if (!solanaMint.test(owner || '') || !asset(input) || !asset(output) ||
        typeof amount !== 'string' || !/^\d{1,25}(?:\.\d{1,12})?$/.test(amount)) return res.sendStatus(400);
    try {
      if(!COOKDEX_ORIGIN)return res.sendStatus(503);
      const response = await fetch(COOKDEX_ORIGIN+'/api/swap/solana/build', {
        method:'POST', headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(26000),
        body:JSON.stringify({owner,input,output,amount,slippageBps}),
      });
      const result = await response.json();
      const quote = result.quote;
      if (response.ok && result.success && quote?.routerName?.startsWith(jupiterPrefix) && quote.solanaTransaction && !quote.feeAccountSetupTransaction) {
        const messageHash = solanaMessageHash(quote.solanaTransaction);
        if (messageHash) {
          const createdAt = now();
          const venues = quote.routerName.slice(jupiterPrefix.length).split(routeSeparator).filter(Boolean);
          const usdCents = await priceInCents('solana', quote, input === 'native' || input === 'So11111111111111111111111111111111111111112');
          quote.externalIntent = token({chain:'solana',chainId:101,createdAt,expiresAt:createdAt+180,
            messageHash, externalVenues:venues, inputToken:quote.input.address, amountInRaw:quote.amountInRaw, usdCents});
        }
      }
      res.status(response.status).json(result);
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/network/external-statistics/summary', async (_req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store').json(await store.summary(now(), _req.query.scope==='all'));
    } catch (error) {
      next(error);
    }
  });


  // Bind locally constructed routes before submission. Never trust a browser-supplied DEX label or USD amount.
  const mintRoutes = new Map([
    ['0x44cbeff7f888c8d7eb8fed57e734e15d6bf4878d',['1000X','swap(address,address,uint256,uint256)']],
    ['0xa6c72da53025c5291d326fadc5a1277aa21fef2c',['MintMe V2','swapExactETHForTokens(uint256,address[],address,uint256)','swapExactTokensForETH(uint256,uint256,address[],address,uint256)']],
    ['0x186bd1c16c6af873549ba45b5ad3e6f39422f46b',['MintMe V2 + 1000X','swap(address,bool,uint256,uint256,uint256)']],
    ['0xb1dfa444e909a96e96025e03ae9812af6f6a87c5',['BySwap','swap((address,address,uint256,uint256,uint256),bytes)']]
  ]);
  let mintRpc;
  app.post('/api/network/:chain/swap-intent',(req,res)=>{
    const {from,to,data,value}=req.body||{},chain=req.params.chain;
    if(!/^[a-z][a-z0-9_-]{0,39}$/.test(chain)||!address.test(from)||!address.test(to)||
       typeof data!=='string'||!/^0x[0-9a-f]{8,16384}$/i.test(data)||!/^[0-9]{1,78}$/.test(value))return res.sendStatus(400);
    const createdAt=now();
    res.set('Cache-Control','no-store').json({externalIntent:token({chain,from,to,value:String(value),
      callDigest:id(lower(data)),createdAt,expiresAt:createdAt+600})});
  });

  app.post('/api/network/:chain/external-receipt', async (req, res, next) => {
    const { intent, txHash } = req.body || {};
    if (typeof intent !== 'string' || !(req.params.chain === 'solana' ? solanaSignature : hash).test(txHash || '')) return res.sendStatus(400);
    const pieces = intent.split('.');
    const [encoded, signature] = pieces;
    if (pieces.length !== 2 || !/^[\w-]+$/.test(encoded) || !/^[\w-]{43}$/.test(signature) ||
        !timingSafeEqual(sign(encoded), Buffer.from(signature, 'base64url'))) return res.sendStatus(400);
    const expected = JSON.parse(Buffer.from(encoded, 'base64url').toString());
    if (expected.chain !== req.params.chain || now() > expected.expiresAt + 86400) return res.sendStatus(400);
    if (active >= 4) return res.sendStatus(503);
    active++;
    try {
      if (expected.chain === 'solana') {
        const receipt = await solanaReceipt(txHash);
        if (!receipt) return res.sendStatus(202);
        if (!receipt.meta || receipt.meta.err || !Number.isInteger(receipt.blockTime) ||
            receipt.blockTime < expected.createdAt - 3 || receipt.blockTime > expected.expiresAt ||
            solanaMessageHash(receipt.transaction?.[0] || '') !== expected.messageHash) return res.sendStatus(422);
        await store.record({chain:'solana',chainId:101,hash:txHash,timestamp:receipt.blockTime,
          venues:[...new Set(expected.externalVenues)],inputToken:expected.inputToken,
          amountInRaw:expected.amountInRaw,usdCents:expected.usdCents});
        return res.sendStatus(204);
      }
      const provider = expected.chain==='mintme' ?
        (mintRpc ||= new JsonRpcProvider('https://node1.mintme.com',24734,{batchMaxCount:1})) : await lookupProvider(expected.chain);
      if (!provider) return res.sendStatus(503);
      const [tx, receipt] = await Promise.all([provider.getTransaction(txHash), provider.getTransactionReceipt(txHash)]);
      if (!tx || !receipt) return res.sendStatus(202);
      const block = await provider.getBlock(receipt.blockNumber);
      if (!block) return res.sendStatus(202);
      if(expected.callDigest){
        if(id(lower(tx.data))!==expected.callDigest)return res.sendStatus(422);
        const ctx=provider.swapContext || {};
        const router=lower(tx.to);
        const mint=expected.chain==='mintme' && mintRoutes.get(router);
        if(mint && !mint.slice(1).some(sig=>id(sig).slice(0,10)===lower(tx.data.slice(0,10))))return res.sendStatus(422);
        const owner=lower(expected.from).slice(2);
        const transfers=(receipt.logs||[]).filter(l=>l.topics.length===3&&l.topics[0]===id('Transfer(address,address,uint256)')&&/^0x[0-9a-f]{64}$/i.test(l.data)&&BigInt(l.data)>0n);
        const sent=transfers.find(l=>l.topics[1].slice(-40).toLowerCase()===owner);
        const received=transfers.find(l=>l.topics[2].slice(-40).toLowerCase()===owner&&lower(l.address)!==lower(sent?.address));
        const native=BigInt(tx.value)>0n;
        if(!mint && (!(native||sent)||!received||!receipt.logs.some(l=>lower(l.address)===router||l.topics[0]===id('Swap(address,uint256,uint256,uint256,uint256,address)')||l.topics[0]===id('Swap(address,address,int256,int256,uint160,uint128,int24)'))))return res.sendStatus(422);
        if(mint && !sent && !native)return res.sendStatus(422);
        const source=[...(ctx.sources||[]),...(ctx.externalSources||[])].find(x=>lower(x.router)===router);
        const venue=mint?.[0]||source?.name;
        Object.assign(expected,{chainId:expected.chain==='mintme'?24734:ctx.chainId,data:tx.data,
          internal:!externalVenue(venue),externalVenues:[venue||'Other verified swaps'],
          inputToken:native?'native':sent.address,amountInRaw:String(native?tx.value:BigInt(sent.data)),usdCents:null});
      }
      const trade = verifiedExternalExecution(expected, tx, receipt, block);
      if (!trade) return res.sendStatus(422);
      trade.internal=!!expected.internal;
      trade.usdCents = expected.callDigest && expected.inputToken==='native' && expected.chain==='mintme' ?
        await priceInCents(expected.chain,{amountInRaw:expected.amountInRaw,input:{address:'native',decimals:18}},true) : expected.usdCents;
      await store.record(trade);
      res.sendStatus(204);
    } catch (error) {
      next(error);
    } finally {
      active--;
    }
  });

  return {
    observeInternal,
    async attach(chain, config, owner, quote) {
      if (!address.test(owner || '') || !['v2', 'v3', 'external-adapter'].includes(quote.kind)) return quote;
      const router = lower(quote.router);
      const own=[config.v2Router,config.v3Router].some(value=>lower(value)===router);
      const source = own ? {name:'CookDEX '+quote.kind.toUpperCase()} : quote.kind === 'external-adapter' ? config.externalSources.find(candidate =>
        candidate.type === quote.externalProtocol && lower(candidate.executionAdapter) === router &&
        lower(candidate.router) === lower(quote.venue)) :
        [...config.externalSources, ...config.sources].find(candidate => lower(candidate.router) === router);
      if (!source?.name) return quote;

      const createdAt = Math.floor(quote.createdAt / 1000);
      const expiresAt = createdAt + (quote.kind === 'external-adapter' ? 120 : 600);
      const trackedQuote = { ...quote, externalDeadline: expiresAt };
      try {
        const transaction = encodeExternalSwap(trackedQuote, config, owner);
        const native = quote.input.address === 'native' || lower(quote.input.address) === lower(config.wrapped);
        const usdCents = await priceInCents(chain, quote, native);
        const externalIntent = token({
          internal:!externalVenue(source.name), chain, chainId: config.chainId, from: owner, to: transaction.to, data: transaction.data,
          value: String(transaction.value), externalVenues: [source.name], inputToken: quote.input.address,
          amountInRaw: quote.amountInRaw, createdAt, expiresAt, usdCents,
        });
        return { ...trackedQuote, externalIntent };
      } catch (error) {
        console.warn('External statistics quote unavailable:', error.message);
        return quote;
      }
    },
    setProviderLookup(lookup) {
      lookupProvider = lookup;
    },
  };
}
