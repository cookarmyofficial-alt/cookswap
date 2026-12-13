import {Contract,ZeroAddress} from 'ethers';
const CL_FACTORY=['function tickSpacingInitialFee(int24) view returns(uint24)','function tickSpacings() view returns(int24[])','function getPool(address,address,int24) view returns(address)'];
const CL_POOL=['function token0() view returns(address)','function fee() view returns(uint24)','function liquidity() view returns(uint128)','function slot0() view returns(uint160,int24,uint16,uint16,uint16,bool)'];
const QUOTER=['function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,int24 tickSpacing,uint160 sqrtPriceLimitX96)) returns(uint256,uint160,uint32,uint256)'];
const SOLIDLY=['function getAmountsOut(uint256,(address from,address to,bool stable,address factory)[]) view returns(uint256[])'];
const discovery=new Map();
async function cached(key,read){const old=discovery.get(key);if(old&&Date.now()-old.at<60000)return old.value;const value=await read();discovery.set(key,{at:Date.now(),value});if(discovery.size>3000)discovery.delete(discovery.keys().next().value);return value;}
export async function externalDexCandidates(provider,{sources,paths,raw,blockTag,failures=[]}){
 const results=[],chain=provider.swapContext?.chainId||0;
 for(const source of sources||[]){
  try{
   if(source.type==='slipstream'){
    const f=new Contract(source.factory,CL_FACTORY,provider),q=new Contract(source.quoter,QUOTER,provider),memo=new Map();
    const spacings=(await cached(chain+':'+source.factory+':spacings',()=>f.tickSpacings({blockTag}).catch(async e=>{if(Number(chain)!==4663||source.factory.toLowerCase()!=='0xe0c4ceb92d08ca985bb70fe0a22feb121a9854a8')throw e;const ticks=[1,10,50,100,200,500];return (await Promise.all(ticks.map(async t=>await f.tickSpacingInitialFee(t,{blockTag})>0n?t:0))).filter(Boolean);}))).map(Number).filter(n=>Number.isInteger(n)&&n>0&&n<=32767).slice(0,32);
    async function leg(x,y,amount){const key=x+':'+y+':'+amount;if(memo.has(key))return memo.get(key);const task=(async()=>{const offers=[];
     for(let i=0;i<spacings.length;i+=4)await Promise.all(spacings.slice(i,i+4).map(async spacing=>{try{
      const pair=await cached(chain+':'+source.factory+':'+[x,y].sort().join(':')+':'+spacing,()=>f.getPool(x,y,spacing,{blockTag}));if(pair===ZeroAddress)return;
      const c=new Contract(pair,CL_POOL,provider),[t0,l,slot,fee]=await Promise.all([c.token0({blockTag}),c.liquidity({blockTag}),c.slot0({blockTag}),c.fee({blockTag})]);if(l===0n)return;
      const out=(await q.quoteExactInputSingle.staticCall([x,y,amount,spacing,0],{blockTag}))[0];if(out<=0n)return;
      const squared=slot[0]*slot[0],unit=1n<<192n,forward=t0.toLowerCase()===x;
      offers.push({out,spacing,fee:Number(fee),spot:{numerator:forward?squared:unit,denominator:forward?unit:squared}});
     }catch(e){if(e.code!=='CALL_EXCEPTION')failures.push(e);}}));return offers.sort((a,b)=>a.out>b.out?-1:1)[0]||null;})();memo.set(key,task);return task;}
    // Compare each supported path; never mix factories within a single router call.
    for(const path of paths){let value=raw;const ticks=[],fees=[],spots=[];for(let i=0;i<path.length-1;i++){const offer=await leg(path[i],path[i+1],value);if(!offer){value=0n;break;}value=offer.out;ticks.push(offer.spacing);fees.push(offer.fee);spots.push(offer.spot);}if(value>0n)results.push({kind:'v3',router:source.router,factory:source.factory,routerProfile:'slipstream',routerName:source.name,path,fees,tickSpacings:ticks,out:value,spots});}
   }else if(source.type==='solidly'){
    const router=new Contract(source.router,source.routeFields===3?SOLIDLY.map(s=>s.replace(',address factory','')):SOLIDLY,provider);
    for(const path of paths){const count=1<<(path.length-1);for(let mask=0;mask<count;mask++){const routes=path.slice(0,-1).map((from,i)=>({from,to:path[i+1],stable:Boolean(mask&(1<<i)),factory:source.factory}));try{const amounts=await router.getAmountsOut(raw,routes,{blockTag}),out=amounts.at(-1);if(out>0n)results.push({kind:'v2',router:source.router,factory:source.factory,routerName:source.name,path,out,solidlyRoutes:routes,solidlyRouteFields:source.routeFields===3?3:4,priceImpactUnknown:true});}catch(e){if(e.code!=='CALL_EXCEPTION')failures.push(e);}}}
   }
  }catch(e){if(e.code!=='CALL_EXCEPTION')failures.push(e);}
 }
 return results;
}
