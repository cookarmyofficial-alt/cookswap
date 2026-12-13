const HASH = /^0x[0-9a-f]{64}$/i;
const SOLANA_SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const identity = trade => trade.chain === 'solana' ? trade.hash : trade.hash.toLowerCase();
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

// The intent must come from CookSwap's server-side execution path.
// Never populate it from a receipt submitted by a browser.
export function verifiedExternalExecution(intent, transaction, receipt, block) {
  if (!intent?.externalVenues?.length || !HASH.test(transaction?.hash || '') ||
      !ADDRESS.test(intent.from || '') || !ADDRESS.test(intent.to || '') ||
      receipt?.status !== 1 || !same(receipt.hash, transaction.hash) ||
      !same(transaction.from, intent.from) || !same(transaction.to, intent.to) ||
      !same(receipt.from, intent.from) || !same(receipt.to, intent.to) ||
      !same(transaction.data, intent.data) ||
      BigInt(transaction.value) !== BigInt(intent.value) ||
      BigInt(transaction.chainId) !== BigInt(intent.chainId) ||
      !same(receipt.blockHash, block?.hash) || block.number !== receipt.blockNumber ||
      !Number.isSafeInteger(block.timestamp) || block.timestamp < intent.createdAt ||
      block.timestamp > intent.expiresAt) return null;

  return {
    chainId: Number(intent.chainId),
    chain: intent.chain,
    hash: transaction.hash.toLowerCase(),
    timestamp: block.timestamp,
    venues: [...new Set(intent.externalVenues)],
    inputToken: intent.inputToken,
    amountInRaw: BigInt(intent.amountInRaw).toString(),
    usdCents: null,
  };
}

export function summarizeExternalExecutions(executions, now) {
  const unique = new Map();
  for (const trade of executions) unique.set(trade.chain + ':' + trade.chainId + ':' + identity(trade), trade);
  const trades = [...unique.values()].filter(trade => trade.timestamp <= now);
  const windows = [['24h', now - 86400], ['7d', now - 604800], ['all', 0]];
  return Object.fromEntries(windows.map(([key, since]) => {
    const total = bucket();
    const chains = new Map();
    const venues = new Map();
    for (const trade of trades) {
      if (trade.timestamp < since) continue;
      count(total, trade);
      count(group(chains, trade.chain), trade);
      // A swap touching several DEXes has one volume, so attribute it once.
      count(group(venues, trade.venues.length === 1 ? trade.venues[0] : 'Multiple DEXes'), trade);
    }
    return [key, { total, byChain: Object.fromEntries(chains), byDex: Object.fromEntries(venues) }];
  }));
}

export function createExternalExecutionStore(directory) {
  const ready = mkdir(directory, { recursive: true, mode: 0o700 });
  return {
    async record(trade) {
      if (!Number.isSafeInteger(trade.chainId) || trade.chainId < 1 || !(trade.chain === 'solana' ? SOLANA_SIGNATURE : HASH).test(trade.hash)) {
        throw new TypeError('Invalid external swap identity');
      }
      await ready;
      const key = (trade.chain === 'solana' ? 'solana-' : trade.chainId + '-') + identity(trade);
      const staging = join(directory, '.' + randomUUID() + '.tmp');
      const target = join(directory, key + '.json');
      try {
        const file = await open(staging, 'wx', 0o600);
        try {
          await file.writeFile(JSON.stringify(trade));
          await file.sync();
        } finally {
          await file.close();
        }
        // The chain and hash identify a single confirmed swap even across workers.
        try {
          await link(staging, target);
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
        }
      } finally {
        await unlink(staging).catch(error => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
    },
    async summary(now = Math.floor(Date.now() / 1000), all = false) {
      await ready;
      const names = await readdir(directory);
      const executions = [];
      for (const name of names) {
        if (!/^(?:[1-9][0-9]*-0x[0-9a-f]{64}|solana-[1-9A-HJ-NP-Za-km-z]{64,88})\.json$/.test(name)) continue;
        const row=JSON.parse(await readFile(join(directory, name), 'utf8'));
        if(all || !row.internal) executions.push(row);
      }
      return summarizeExternalExecutions(executions, now);
    },
  };
}

function bucket() {
  return { swaps: 0, pricedSwaps: 0, usdCents: 0 };
}

function group(groups, key) {
  if (!groups.has(key)) groups.set(key, bucket());
  return groups.get(key);
}

function count(value, trade) {
  value.swaps++;
  if (Number.isSafeInteger(trade.usdCents) && trade.usdCents >= 0) {
    value.pricedSwaps++;
    value.usdCents += trade.usdCents;
  }
}
import { link, mkdir, open, readdir, readFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

