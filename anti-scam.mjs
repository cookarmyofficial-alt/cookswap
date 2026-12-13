import fs from 'node:fs/promises';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {id,JsonRpcProvider,FetchRequest} from 'ethers';

export const officialWrapped=JSON.parse(readFileSync(new URL('./official-wrapped.json',import.meta.url),'utf8'));
const fields=['is_honeypot','cannot_buy','cannot_sell_all','is_blacklisted','transfer_pausable','slippage_modifiable','buy_tax','sell_tax'];
const yes=v=>v==='1'||v===1||v===true;
const present=v=>v!==undefined&&v!==null&&v!=='';
export function taxPercent(value){if(!present(value)||!/^\d+(?:\.\d+)?$/.test(String(value)))return null;const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=1?Math.round(n*10000)/100:null;}
export function providerFindings(data={}){
 const flags=[];const add=(key,code,message,severity='warning')=>{if(yes(data[key]))flags.push({code,message,severity,source:'GoPlus'});};
 add('is_honeypot','sell-risk','Security provider reports honeypot / sell restriction risk.','critical');
 add('cannot_buy','buy-restriction','Security provider reports a buying restriction.','critical');
 add('cannot_sell_all','sell-limit','Selling the full token balance may be restricted.');
 add('is_blacklisted','blacklist-capability','Blacklist functionality reported; this does not establish whether your wallet is blocked.');
 add('transfer_pausable','pause-capability','Token transfers can reportedly be paused.');
 add('slippage_modifiable','tax-change','Token taxes can reportedly be changed.');
 const taxes={buy:taxPercent(data.buy_tax),sell:taxPercent(data.sell_tax)};
 for(const [side,value]of Object.entries(taxes))if(value!==null&&value>=10)flags.push({code:side+'-tax',message:(side==='buy'?'Buy':'Sell')+' tax reported: '+value+' %.',severity:value>=30?'critical':'warning',source:'GoPlus'});
 const known=k=>k.endsWith('_tax')?taxPercent(data[k])!==null:['0','1',0,1,true,false].includes(data[k]);const coverage=fields.filter(known);return {flags,taxes,coverage,available:coverage.length>0,complete:fields.every(known)};
}

// Dispatch selectors are indicators, not a proof of active transfer restrictions.
const selectorRules=[
 ['blacklist-capability','Possible blacklist function detected in contract dispatch code; current enablement is unverified.',['setBlacklist(address,bool)','setBlackList(address,bool)','setBlacklisted(address,bool)','blacklist(address,bool)','addToBlacklist(address)','blacklistAddress(address,bool)','setBots(address[],bool)']],
 ['pause-capability','Possible trading / transfer controls detected in contract dispatch code; current enablement is unverified.',['pause()','setPaused(bool)','disableTrading()','setTradingEnabled(bool)','setTradingActive(bool)','setSellEnabled(bool)']],
 ['tax-change','Possible adjustable token taxes detected in contract dispatch code.',['setBuyTax(uint256)','setSellTax(uint256)','setTaxFeePercent(uint256)','setFees(uint256,uint256)','setTaxes(uint16,uint16,uint16)']],
];
export function dispatchSelectors(code){
 if(typeof code!=='string'||!/^0x(?:[0-9a-f]{2})*$/i.test(code)||code.length>524290)return new Set();
 const bytes=Buffer.from(code.slice(2),'hex'),ops=[];
 for(let i=0;i<bytes.length;){const op=bytes[i++],size=op>=0x60&&op<=0x7f?op-0x5f:0;if(i+size>bytes.length)break;ops.push({op,data:bytes.subarray(i,i+size).toString('hex')});i+=size;}
 const selectors=new Set();for(let i=0;i<ops.length;i++)if(ops[i].op===0x63&&ops.slice(i+1,i+4).some(o=>o.op===0x14)&&ops.slice(i+1,i+7).some(o=>o.op===0x57))selectors.add('0x'+ops[i].data);
 return selectors;
}
export function bytecodeFindings(code){const selectors=dispatchSelectors(code),flags=[];for(const [code,message,names]of selectorRules)if(names.some(name=>selectors.has(id(name).slice(0,10))))flags.push({code,message,severity:'warning',source:'Contract bytecode (indicator)'});return {selectors,flags};}
export function isExempt(network,address){
 if(address==='native')return true;
 const normalize=v=>network.isEvm?String(v||'').toLowerCase():String(v||'');const value=normalize(address);
 return [network.wrapped,network.nativeToken,...(officialWrapped[network.key]||[])].filter(Boolean).some(a=>normalize(a)===value);
}
export function mergeHistory(previous,result,now=Date.now()){
 if(!result.flags?.length)return previous||null;
 const history=structuredClone(previous||{chainId:result.chainId,chain:result.chain,address:result.address,firstFlagged:now,items:[]});history.lastFlagged=now;
 for(const flag of result.flags){const old=history.items.find(f=>f.code===flag.code&&f.source===flag.source);if(old)Object.assign(old,flag,{lastSeen:now});else history.items.push({...flag,firstSeen:now,lastSeen:now});}
 return history;
}

export function createAntiScam({networks,directory,fetcher=fetch,now=Date.now,readContract}={}){
 const filename=path.join(directory,'anti-scam-history.json');const cache=new Map(),pending=new Map();let history={},loadError=null,saving=Promise.resolve(),supported=null,supportedAt=0,supportedPending=null,minute=0,checks=0,externalMinute=0,externalCalls=0;
 const loaded=fs.readFile(filename,'utf8').then(text=>{const value=JSON.parse(text);if(value?.version!==1||!value.tokens||Array.isArray(value.tokens))throw Error('Risk history format invalid');history=value.tokens;}).catch(error=>{if(error.code!=='ENOENT')loadError=error;});
 const save=()=>{saving=saving.catch(()=>{}).then(async()=>{await fs.mkdir(directory,{recursive:true,mode:0o700});const temp=filename+'.tmp';await fs.writeFile(temp,JSON.stringify({version:1,tokens:history}),{mode:0o600});await fs.rename(temp,filename);});return saving;};
 async function json(url){const bucket=Math.floor(now()/60000);if(externalMinute!==bucket){externalMinute=bucket;externalCalls=0;}if(++externalCalls>24)throw Error('Security provider rate limit reached.');const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('Security provider temporarily unavailable.');const data=await response.json();if(Number(data.code)!==1)throw Error('Security provider returned no usable data.');return data;}
 async function supportedChains(){if(supported&&now()-supportedAt<3600000)return supported;if(supportedPending)return supportedPending;supportedPending=json('https://api.gopluslabs.io/api/v1/supported_chains').then(data=>{supported=new Set((data.result||[]).map(n=>String(n.id)));supportedAt=now();return supported;}).finally(()=>{supportedPending=null;});return supportedPending;}
 async function local(network,address){
  const read=readContract||(async(n,a)=>{
   const request=new FetchRequest(n.rpc);request.timeout=5000;const p=new JsonRpcProvider(request,Number(n.chainId),{staticNetwork:true,batchMaxCount:1});
   try{
    if(BigInt(await p.send('eth_chainId',[]))!==BigInt(n.chainId))throw Error('RPC network identity mismatch.');const code=await p.getCode(a),scan=bytecodeFindings(code),values={};
    const getters=['paused()','transfersPaused()','tradingEnabled()','tradingActive()','sellEnabled()','buyTaxBps()','sellTaxBps()','buyFeeBps()','sellFeeBps()'];
    await Promise.all(getters.filter(name=>scan.selectors.has(id(name).slice(0,10))).map(async name=>{try{const raw=await p.call({to:a,data:id(name).slice(0,10)});if(/^0x[0-9a-f]{64}$/i.test(raw))values[name]=BigInt(raw);}catch{}}));
    const paused=['paused()','transfersPaused()'].some(name=>values[name]===1n),disabled=['tradingEnabled()','tradingActive()','sellEnabled()'].find(name=>values[name]===0n);
    const tax=names=>{const name=names.find(name=>values[name]!==undefined&&values[name]>=0n&&values[name]<=10000n);return name?Number(values[name])/100:null;};
    return {code,paused,disabled,taxes:{buy:tax(['buyTaxBps()','buyFeeBps()']),sell:tax(['sellTaxBps()','sellFeeBps()'])}};
   }finally{p.destroy();}
  });
  const {code,paused,disabled,taxes={buy:null,sell:null}}=await read(network,address);if(!code||code==='0x')return {flags:[],available:false,note:'No readable token contract.'};const scan=bytecodeFindings(code);
  if(paused===true)scan.flags.push({code:'paused-now',message:'Contract currently reports paused transfers.',severity:'critical',source:'Contract read'});
  if(disabled)scan.flags.push({code:'trading-disabled-now',message:'Contract reports '+disabled+' = false.',severity:'critical',source:'Contract read'});
  for(const [side,value]of Object.entries(taxes))if(value!==null&&value>=10)scan.flags.push({code:side+'-tax',message:(side==='buy'?'Buy':'Sell')+' tax BPS getter reports '+value+' %.',severity:value>=30?'critical':'warning',source:'Contract read'});
  return {flags:scan.flags,taxes,available:false,partial:true,note:'Contract indicators and recognized BPS getters only. Sellability for your wallet is unverified.'};
 }
 async function context(chain,address){const ns=await networks(),network=ns.find(n=>n.key===chain);if(!network)throw Object.assign(Error('Unknown network.'),{status:400});if(address!=='native'&&!(network.isEvm?/^0x[0-9a-f]{40}$/i:/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).test(address))throw Object.assign(Error('Invalid token address.'),{status:400});address=network.isEvm&&address!=='native'?address.toLowerCase():address;return {network,address,key:String(network.chainId||network.key)+':'+address};}
 async function get(chain,address,{cachedOnly=false}={}){
  await loaded;if(loadError)throw Error('Risk history could not be loaded.');const {network,address:token,key}=await context(chain,address);const base={chain,chainId:network.chainId||network.key,address:token,history:history[key]||null};
  if(isExempt(network,token))return {...base,status:'exempt',skipped:true,flags:[],blocking:false,note:'Native coin or official wrapped token: additional scan skipped.'};
  const old=cache.get(key);if(cachedOnly)return {...base,...(old?.result||{}),history:history[key]||null,cached:true,status:old?.result.status||'not-checked'};
  if(old&&now()-old.time<60000)return {...old.result,history:history[key]||null,cached:true};
  if(pending.has(key))return pending.get(key);
  const job=(async()=>{
   const bucket=Math.floor(now()/60000);if(minute!==bucket){minute=bucket;checks=0;}let result={...base,flags:[],taxes:{buy:null,sell:null},checkedAt:now(),status:'unknown',available:false,note:'A complete reliable check is unavailable.'};
   if(++checks>40)result.note='Checks are busy. Saved warnings remain visible.';
   else if(!network.isEvm)result.note='EVM contract checks are unavailable for this token.';
   else {
    try{if((await supportedChains()).has(String(network.chainId))){const data=await json('https://api.gopluslabs.io/api/v1/token_security/'+Number(network.chainId)+'?contract_addresses='+token),raw=data.result?.[token];if(raw){const assessment=providerFindings(raw);if(assessment.available)result={...result,...assessment,status:assessment.complete?'checked':'partial',source:'GoPlus',note:'Token risk data from the provider; no wallet-specific sell guarantee.'};}}}catch{}
    if(!result.available)try{result={...result,...await local(network,token),status:'partial',source:'Contract indicators'};}catch{result.note='Token check unavailable. This is not a clean result.';}
   }
   const record=mergeHistory(history[key],result,now());if(result.flags.length){history[key]=record;try{await save();}catch{result.storageWarning='Warning could not be saved permanently.';}}
   result.history=record;result.blocking=result.flags.some(f=>f.severity==='critical')||(!result.available&&!!record?.items.some(f=>f.severity==='critical'));
   cache.set(key,{time:now(),result});while(cache.size>1200)cache.delete(cache.keys().next().value);return result;
  })().finally(()=>pending.delete(key));pending.set(key,job);return job;
 }
 return {get};
}
export function installAntiScam(app,options){const service=createAntiScam(options);app.get('/api/anti-scam/:chain/:address',async(req,res)=>{try{res.set('Cache-Control','no-store');res.json({success:true,...await service.get(req.params.chain,req.params.address,{cachedOnly:req.query.cached==='1'})});}catch(error){res.status(error.status||503).json({success:false,error:error.status?error.message:'Risk check unavailable.'});}});return service;}
