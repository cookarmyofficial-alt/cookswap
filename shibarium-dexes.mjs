import {Contract,AbiCoder,ZeroAddress,solidityPacked} from 'ethers';
const coder=AbiCoder.defaultAbiCoder(),same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
// Each source pins its router's native wrapper. Native BONE is never confused
// with the canonical WBONE ERC20 or another DEX's historical wrapper.
export async function shibariumCandidates(provider,{source,input,output,raw,blockTag,paths=[],failures=[]}){
 if(Number(provider.swapContext?.chainId??(await provider.getNetwork()).chainId)!==109)throw Error('Wrong Shibarium chain');
 if(blockTag==null||blockTag==='latest'){const height=BigInt(await provider.send('eth_blockNumber',[]));blockTag='0x'+(height>5n?height-5n:height).toString(16);}
 const native=source.nativeWrapped;if(!/^0x[0-9a-f]{40}$/i.test(native||''))throw Error('Shibarium source wrapper missing');
 const a=input==='native'?native:input,b=output==='native'?native:output;if(same(a,b))return [];
 const results=[],attempt=async(fn)=>{try{await fn()}catch(e){failures.push(e)}};
 const add=(out,route,path)=>{if(out>0n)results.push({out,route,path})};
 if(source.type==='shibarium-solidly'){
  const f=new Contract(source.factory,['function getPair(address,address,bool)view returns(address)'],provider);
  for(const stable of [false,true])await attempt(async()=>{const pool=await f.getPair(a,b,stable,{blockTag});if(pool===ZeroAddress)return;const c=new Contract(pool,['function getAmountOut(uint256,address)view returns(uint256)'],provider);add(await c.getAmountOut(raw,a,{blockTag}),coder.encode(['bool'],[stable]),[a,b]);});
  return results;
 }
 const options=[[a,b],...paths.filter(p=>p.length>=2&&p.length<=4).map(p=>p.map((v,i)=>i===0?a:i===p.length-1?b:v))];
 const unique=[...new Map(options.filter(p=>new Set(p.map(v=>v.toLowerCase())).size===p.length).map(p=>[p.join(':').toLowerCase(),p])).values()].slice(0,8);
 if(source.type==='shibarium-v2'){
  const router=new Contract(source.router,['function getAmountsOut(uint256,address[])view returns(uint256[])'],provider);
  await Promise.all(unique.map(path=>attempt(async()=>{const q=await router.getAmountsOut(raw,path,{blockTag});add(q.at(-1),coder.encode(['address[]'],[path]),path);})));return results;
 }
 const q=new Contract(source.quoter,['function quoteExactInput(bytes,uint256)returns(uint256)'],provider),fees=(source.feeTiers||[500,3000,10000]).slice(0,6),jobs=[];
 for(const path of unique.filter(p=>p.length<=3)){
  for(const f of fees)for(const g of path.length===3?fees:[f]){const levels=path.length===3?[f,g]:[f];jobs.push(async()=>{let packed=path[0];for(let i=0;i<levels.length;i++)packed+=solidityPacked(['uint24','address'],[levels[i],path[i+1]]).slice(2);const out=await q.quoteExactInput.staticCall(packed,raw,{blockTag,gasLimit:2000000});add(out,coder.encode(['address[]','uint24[]'],[path,levels]),path);});}
 }
 for(let i=0;i<Math.min(jobs.length,40);i+=8)await Promise.all(jobs.slice(i,i+8).map(attempt));return results;
}
