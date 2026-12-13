import {Contract,AbiCoder,ZeroAddress,id} from 'ethers';
import {readFileSync} from 'node:fs';
export const sonicProtocols=Object.freeze({'sonic-cl':15,'beets-v2':16,'mdex-pair':17,'swapx-basic':18});
const coder=AbiCoder.defaultAbiCoder(),same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase(),vaultAddress='0xba12222222228d8ba445958a75a0704d566bf2c8';
const seed=JSON.parse(readFileSync(new URL('./sonic-beets-pools.json',import.meta.url),'utf8')),beets=new Map(seed.pools.map(p=>[p.id,p]));let cursor=seed.block,refreshAt=0,refreshTask=null;
const VAULT=['function getPoolTokens(bytes32)view returns(address[],uint256[],uint256)','function queryBatchSwap(uint8,(bytes32 poolId,uint256 assetInIndex,uint256 assetOutIndex,uint256 amount,bytes userData)[],address[],(address sender,bool fromInternalBalance,address recipient,bool toInternalBalance)) returns(int256[])'];
function refreshBeets(provider){if(refreshTask||Date.now()<refreshAt)return;refreshAt=Date.now()+300000;refreshTask=(async()=>{const end=await provider.getBlockNumber();if(end<=cursor)return;const registered=id('PoolRegistered(bytes32,address,uint8)'),logs=await provider.getLogs({address:vaultAddress,topics:[[registered,id('TokensRegistered(bytes32,address[],address[])'),id('TokensDeregistered(bytes32,address[])')]],fromBlock:cursor+1,toBlock:end}),v=new Contract(vaultAddress,VAULT,provider);const rows=logs.slice(0,256),unique=[...new Map(rows.map(l=>[l.topics[1],l])).values()];for(let i=0;i<unique.length;i+=4)await Promise.all(unique.slice(i,i+4).map(async l=>{const poolId=l.topics[1];if(l.topics[0]===registered&&beets.has(poolId))return;const[tokens]=await v.getPoolTokens(poolId);beets.set(poolId,{id:poolId,tokens:[...tokens],block:l.blockNumber});}));cursor=logs.length>256?Math.max(cursor,rows.at(-1).blockNumber-1):end;})().catch(()=>{refreshAt=Date.now()+60000;}).finally(()=>{refreshTask=null;});}
const discovery=new Map();async function cached(key,load){const old=discovery.get(key);if(old&&Date.now()-old.at<60000)return old.value;const value=Promise.resolve().then(load);discovery.set(key,{at:Date.now(),value});if(discovery.size>2000)discovery.delete(discovery.keys().next().value);try{return await value;}catch(e){discovery.delete(key);throw e;}}
export async function sonicCandidates(provider,{source,input,output,wrapped,raw,blockTag,failures=[]}){
 if(Number(provider.swapContext?.chainId)!==146)return [];
 const a=input==='native'?wrapped:input,b=output==='native'?wrapped:output;if(same(a,b)||raw<=0n)return [];const result=[],add=(out,route)=>{if(out>0n)result.push({out,route,path:[a,b]});},attempt=async fn=>{try{await fn();}catch(e){if(e.code!=='CALL_EXCEPTION')failures.push(e);}};
 if(source.type==='sonic-cl'){
  const f=new Contract(source.factory,['function getPool(address,address,int24)view returns(address)'],provider),q=new Contract(source.executionAdapter,['function quoteSolidly(address,address,uint256,int24)returns(uint256)'],provider);
  await Promise.all([1,10,20,50,60,100,200,500,2000].map(spacing=>attempt(async()=>{const pool=await cached(source.factory+':'+a+':'+b+':'+spacing,()=>f.getPool(a,b,spacing,{blockTag}));if(pool===ZeroAddress)return;add(await q.quoteSolidly.staticCall(a,b,raw,spacing,{blockTag,gasLimit:2000000}),coder.encode(['int24'],[spacing]));})));
 }else if(source.type==='beets-v2'){
  if(!same(source.factory,vaultAddress)||!same(source.router,vaultAddress))return [];refreshBeets(provider);const v=new Contract(vaultAddress,VAULT,provider),pools=[...beets.values()].filter(p=>[a,b].every(t=>p.tokens.some(x=>same(x,t)))).slice(0,64);
  for(let start=0;start<pools.length;start+=4)await Promise.all(pools.slice(start,start+4).map(p=>attempt(async()=>{const deltas=await v.queryBatchSwap.staticCall(0,[[p.id,0,1,raw,'0x']],[a,b],[source.executionAdapter,false,source.executionAdapter,false],{blockTag,gasLimit:2000000});if(deltas[0]===raw&&deltas[1]<0n)add(-deltas[1],coder.encode(['bytes32'],[p.id]));})));
 }else{
  const swapx=source.type==='swapx-basic',f=new Contract(source.factory,[swapx?'function getPair(address,address,bool)view returns(address)':'function getPair(address,address)view returns(address)'],provider);
  await Promise.all((swapx?[false,true]:[false]).map(stable=>attempt(async()=>{const pool=await cached(source.factory+':'+a+':'+b+':'+stable,()=>swapx?f.getPair(a,b,stable,{blockTag}):f.getPair(a,b,{blockTag}));if(pool===ZeroAddress)return;
   if(swapx){if(raw<=1n)return;const p=new Contract(pool,['function getAmountOut(uint256,address)view returns(uint256)'],provider),out=await p.getAmountOut(raw-1n,a,{blockTag,from:source.executionAdapter});if(out>1n)add(out-1n,coder.encode(['bool'],[stable]));}
   else{const p=new Contract(pool,['function token0()view returns(address)','function getReserves()view returns(uint112,uint112,uint32)'],provider),[x,r]=await Promise.all([cached(pool+':token0',()=>p.token0({blockTag})),p.getReserves({blockTag})]),[ri,ro]=same(a,x)?[r[0],r[1]]:[r[1],r[0]];if(ri>0n&&ro>0n)add(raw*997n*ro/(ri*1000n+raw*997n),'0x');}
  })));
 }
 return result;
}
