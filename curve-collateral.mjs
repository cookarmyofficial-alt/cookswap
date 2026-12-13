import {Contract,formatUnits} from 'ethers';

// Exact Cookchain bridge representations. Symbols alone never select a price.
const assets=new Map([
 ['0xa28324ec703c1620ae798b1cd540bb90a2712d4a',['usd-coin',6]],
 ['0x26af958cd7a09fef420795e7d68b19a0dc89a9e6',['ethereum',18]],
 ['0x3ab4db8ecb9f1139e156ff94ed630155e057166e',['bitcoin',8]],
 ['0xf87355f6fea17c0474905da410c6feb73ea8f484',['tether',6]],
 ['0xe55c11b040c5267f460ed52b9ba5f7912ce03e74',['solana',9]]
]);
export async function valueCurveCollateral(value,{provider,fetchPrices=defaultPrices,readDecimals,now=Date.now}={}){
 const rows=value.pools.filter(r=>r.chain==='cookchain'&&String(r.protocol).toUpperCase()==='CURVE'&&r.onchain?.status==='verified'&&assets.has(String(r.onchain.quoteToken).toLowerCase()));
 let prices={};
 try{prices=await fetchPrices([...new Set(rows.map(r=>'coingecko:'+assets.get(r.onchain.quoteToken.toLowerCase())[0]))]);}catch{}
 const decimals=new Map();
 for(const row of rows){
  const state=row.onchain,address=state.quoteToken.toLowerCase(),[id,expected]=assets.get(address);
  if(address!==String(row.quoteTokenAddress).toLowerCase())continue;
  try{
   const key=address+':'+state.block;
   if(!decimals.has(key))decimals.set(key,Promise.resolve(readDecimals?readDecimals(address,state.block):new Contract(address,['function decimals() view returns(uint8)'],provider).decimals({blockTag:state.block})));
   if(Number(await decimals.get(key))!==expected)throw Error('Quote token decimals mismatch');
   const raw=BigInt(state.realReserve);if(raw<0n)throw Error('Invalid reserve');
   const amount=formatUnits(raw,expected);row.curveRealAmount=amount;row.curveQuoteDecimals=expected;
   // An exactly zero verified reserve has a known USD value even during feed outages.
   if(raw===0n){row.curveRealUsd=0;row.collateralValuation={kind:'zero-reserve',block:state.block};continue;}
   const price=prices['coingecko:'+id],age=now()/1000-Number(price?.timestamp);
   if(!price||!Number.isFinite(price.price)||price.price<=0||!Number.isFinite(age)||age< -60||age>3600||Number(price.confidence??0)<0.9){row.curveRealUsd=null;row.collateralValuation={kind:'reference-unavailable',block:state.block};continue;}
   const usd=Number(amount)*price.price;if(!Number.isFinite(usd))throw Error('Invalid valuation');
   row.curveRealUsd=usd;row.collateralValuation={kind:'underlying-asset-reference',source:'DefiLlama price API',asset:'coingecko:'+id,priceUsd:price.price,priceTimestamp:price.timestamp,block:state.block};
  }catch{row.curveRealUsd=null;row.collateralValuation={kind:'unavailable',block:state.block};}
 }
 return value;
}
async function defaultPrices(ids){
 if(!ids.length)return{};
 const r=await fetch('https://coins.llama.fi/prices/current/'+ids.join(','),{signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('Collateral price reference unavailable');
 const data=await r.json();return data.coins||{};
}
