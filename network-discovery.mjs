import {COOKDEX_ORIGIN,PRIMARY} from './settings.mjs';
import {readFileSync} from 'node:fs';
export const networkEnabled=n=>n?.active!==false&&n?.enabled!==false&&n?.dexEnabled!==false;
const externalPresets=JSON.parse(readFileSync(new URL('./external-dex-presets.json',import.meta.url)));
const seed=JSON.parse(readFileSync(new URL('./networks.json',import.meta.url))).filter(networkEnabled).map(n=>({...n,sources:[...(n.sources||[]),...(n.externalSourcesManaged?[]:externalPresets[n.key]||[])]}));
const address=v=>typeof v==='string'&&/^0x(?!0{40})[a-f0-9]{40}$/i.test(v);
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
export function normalizeNetworks(rows){
 if(!Array.isArray(rows)||rows.length>200)throw Error('Invalid chain discovery response');
 const result=[],seen=new Set();
 for(let row of rows){
  if(!row||!networkEnabled(row)||!/^[a-z][a-z0-9_]{0,39}$/.test(row.key)||seen.has(row.key))continue;
  if(row.family==='solana'){const old=seed.find(n=>n.key===row.key);if(old){result.push({...old,name:String(row.name||old.name).slice(0,80),logo:row.logo||old.logo});seen.add(row.key);}continue;}
  if(row.isEvm!==true||!Number.isSafeInteger(row.chainId)||row.chainId<=0||!address(row.wrapped)||!url(row.rpc))continue;
  const sourceRows=[...(Array.isArray(row.sources)?row.sources:[]),...(row.externalSourcesManaged?[]:externalPresets[row.key]||[])],sourceMap=new Map(sourceRows.filter(s=>s&&typeof s==='object').map(s=>[s.type+':'+String(s.router).toLowerCase(),s]));
  const sources=[...sourceMap.values()].filter(s=>['shibarium-v2','shibarium-v3','shibarium-solidly','v2','v3','slipstream','solidly','v2-guard','v3-guard','algebra','algebra-integral','flap','fourmeme','v4','infinity-cl','infinity-bin','pons-v2','lfj-lb','dodo-private','blackhole-basic','swapsicle-pair','blackhole-cl','sonic-cl','beets-v2','mdex-pair','swapx-basic','op-cl','op-vault-v2','op-dvm','op-curve','op-trident','op-kyber-elastic','op-v2-pair','op-kyber-classic','elysium-cl','arb-cl','arb-vault-v2','arb-curve','arb-kyber-elastic','arb-v2-pair','arb-kyber-classic','arb-solidly','arb-lb','monad-cl','monad-lb','fantom-cl','fantom-vault-v2','fantom-curve','fantom-solidly','linea-cl','linea-dvm','linea-v2-pair','xlayer-v2-pair','xrplevm-moai-v2','xrplevm-moai-v3','linea-sync','linea-izi'].includes(s?.type)&&address(s.router)).slice(0,40).map(s=>({...(/^[a-z0-9-]{1,80}$/.test(s.id||'')?{id:s.id}:{}),name:String(s.name||'Configured DEX').slice(0,80),type:s.type,router:s.router,...(address(s.nativeWrapped)?{nativeWrapped:s.nativeWrapped}:{}),...(address(s.executionAdapter)?{executionAdapter:s.executionAdapter}:{}),...(address(s.permit2)?{permit2:s.permit2}:{}),...(Array.isArray(s.poolKeys)?{poolKeys:s.poolKeys.slice(0,256)}:{}),...(s.routeFields===3?{routeFields:3}:{}),...(Array.isArray(s.feeTiers)?{feeTiers:[...new Set(s.feeTiers.filter(n=>Number.isInteger(n)&&n>0&&n<1000000))].slice(0,32)}:{}),...(address(s.factory)?{factory:s.factory}:{}),...(address(s.quoter)?{quoter:s.quoter}:{})}));
  if(!((address(row.v2Factory)&&address(row.v2Router))||(address(row.v3Factory)&&address(row.v3Router))||(row.factories?.some(address)&&row.routers?.some(address)&&sources.length)))continue;
  let logo=null;try{const u=new URL(row.logo,'https://cookdex.net');if(u.protocol==='https:'&&['cookdex.net','cookscan.net'].includes(u.hostname)&&!u.username&&!u.password)logo=u.href;}catch{}
  const previous=seed.find(n=>n.key===row.key);
  row={...row,stablecoins:[...new Set([...(row.stablecoins||[]),...(previous?.stablecoins||[])].filter(address))]};
  result.push({...row,key:row.key,name:String(row.name||row.key).slice(0,80),nativeSymbol:String(row.nativeSymbol||'Native').slice(0,24),logo,rpc:url(row.rpc),fallback:(row.fallback||[]).map(url).filter(Boolean).slice(0,4),wrapped:row.wrapped.toLowerCase(),v2Factory:address(row.v2Factory)?row.v2Factory:'',v2Router:address(row.v2Router)?row.v2Router:'',v3Factory:address(row.v3Factory)?row.v3Factory:'',v3Router:address(row.v3Router)?row.v3Router:'',routers:(row.routers||[]).filter(address).slice(0,20),sources,stablecoins:(row.stablecoins||[]).filter(address).slice(0,6),explorer:url(row.explorer)||''});seen.add(row.key);
 }
 if(!result.some(n=>n.key===PRIMARY.key))throw Error('Primary network missing from discovery');
 return result;
}
export function createDiscovery(fetcher=fetch,now=Date.now){
 let current=seed,time=0,pending=null,retryAt=0;
 const refresh=()=>{
  if(pending)return pending;
  pending=(async()=>{const response=await fetcher(COOKDEX_ORIGIN+'/api/public/swap-networks',{redirect:'error',signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('Discovery unavailable');const body=await response.json();if(!body.success)throw Error('Discovery unavailable');current=normalizeNetworks(body.items);time=now();return current;})().catch(error=>{retryAt=now()+30000;console.warn('Swap chain discovery:',error.message);if(!time)throw error;return current;}).finally(()=>pending=null);
  return pending;
 };
 return {async networks(){if(!COOKDEX_ORIGIN)return seed;if(now()<retryAt)return current;if(!time)return refresh();if(now()-time>=60000)refresh();return current;},refresh};
}
const discovery=createDiscovery();
export const discoveredNetworks=()=>discovery.networks();
