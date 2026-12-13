import {Contract,ZeroAddress,AbiCoder,keccak256} from 'ethers';
export const PONS_FACTORY='0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e';
export const PONS_ABI=['function getLaunchedToken(address) view returns((address token,address curve,address deployer,address creatorFeeRecipient,address pairToken,uint256 graduationThreshold,uint24 poolFee,int24 tickSpacing,uint16 creatorTaxBps,bool buybackEnabled,uint8 phase,uint256 sweptQuote,uint256 sweptTokens,uint256 sweptAt,bool exists))','function poolManager() view returns(address)','function memeHook() view returns(address)'];
const CURVE=['function isNativeQuote() view returns(bool)','function pairToken() view returns(address)','function getReserves() view returns(uint256,uint256)','function sellableTokens() view returns(uint256)','function feeBps() view returns(uint256)','function creatorTaxBps() view returns(uint256)','function currentSnipeTaxBps(address) view returns(uint256)','function readyToGraduate() view returns(bool)','function realQuoteReserve() view returns(uint256)'];
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const AIRLOCK='0xeb7c034704ef8dcd2d32324c1545f62fb4ad0862',INITIALIZER='0x4e3468951d49f2eea976ed0d6e75ffcb44a9a544',MANAGER='0x8366a39cc670b4001a1121b8f6a443a643e40951',keysCache=new Map();
const KEY='tuple(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)';
export async function robinhoodV4PoolKeys(provider,source,a,b,blockTag){
 if(Number(provider.swapContext?.chainId)!==4663||source.id!=='robinhood-launchpads-v4'||!same(source.factory,MANAGER))return [];
 const cacheKey=[a.toLowerCase(),b.toLowerCase()].sort().join(':'),old=keysCache.get(cacheKey);if(old&&Date.now()-old.at<(old.rows.length?30000:3000)){remember(source,old.rows);return old.rows;}
 const rows=[],coder=AbiCoder.defaultAbiCoder(),opts={blockTag};
 for(const token of [a,b].filter(t=>t!==ZeroAddress)){
  try{const f=new Contract(PONS_FACTORY,PONS_ABI,provider),r=await f.getLaunchedToken(token,opts);
   if(r.exists&&Number(r.phase)===2&&same(r.token,token)&&[a,b].some(t=>same(t,r.pairToken))){const [manager,hook]=await Promise.all([f.poolManager(opts),f.memeHook(opts)]);if(same(manager,MANAGER)&&await provider.getCode(hook,blockTag)!=='0x'){const [currency0,currency1]=[token.toLowerCase(),r.pairToken.toLowerCase()].sort();rows.push({currency0,currency1,fee:Number(r.poolFee),tickSpacing:Number(r.tickSpacing),hooks:hook,launchpad:'Pons V2'});}}
  }catch{}
  try{const air=new Contract(AIRLOCK,['function getAssetData(address) view returns(address numeraire,address timelock,address governance,address liquidityMigrator,address poolInitializer,address pool,address migrationPool,uint256 numTokensToSell,uint256 totalSupply,address integrator)'],provider),r=await air.getAssetData(token,opts);if(!same(r.poolInitializer,INITIALIZER)||![a,b].some(t=>same(t,r.numeraire)))continue;
   const c=new Contract(INITIALIZER,['function airlock() view returns(address)','function poolManager() view returns(address)','function getState(address) view returns(address numeraire,uint256 totalTokensOnBondingCurve,address dopplerHook,bytes graduationDopplerHookCalldata,uint8 status,'+KEY+' poolKey,int24 farTick)','function getPoolKey(bytes32) view returns(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)'],provider),[airlock,manager,state]=await Promise.all([c.airlock(opts),c.poolManager(opts),c.getState(token,opts)]);
   if(!same(airlock,AIRLOCK)||!same(manager,MANAGER)||Number(state.status)!==2||!same(state.numeraire,r.numeraire))continue;const k=state.poolKey;if(![k.currency0,k.currency1].some(t=>same(t,token))||![k.currency0,k.currency1].some(t=>same(t,r.numeraire)))continue;
   const poolId=keccak256(coder.encode([KEY],[k])),canonical=await c.getPoolKey(poolId,opts);if(keccak256(coder.encode([KEY],[canonical]))!==poolId)continue;
   const launchpad=same(r.integrator,'0x92d435c96e63c43e12d6d0ab28f6b0b04072f765')?'Long.xyz':same(r.integrator,'0xf60633d02690e2a15a54ab919925f3d038df163e')?'Bankr':'Doppler';rows.push({currency0:k.currency0,currency1:k.currency1,fee:Number(k.fee),tickSpacing:Number(k.tickSpacing),hooks:k.hooks,launchpad});
  }catch{}
 }
 const valid=rows.filter(k=>BigInt(k.currency0)<BigInt(k.currency1)&&k.tickSpacing>0&&k.tickSpacing<=32767&&(k.fee<1000000||k.fee===8388608));keysCache.set(cacheKey,{at:Date.now(),rows:valid});if(keysCache.size>1000)keysCache.delete(keysCache.keys().next().value);remember(source,valid);return valid;
}
function remember(source,rows){const id=k=>[k.currency0,k.currency1,k.fee,k.tickSpacing,k.hooks].join(':').toLowerCase();source.poolKeys=[...new Map([...(source.poolKeys||[]),...rows].map(k=>[id(k),k])).values()].slice(-256);}
export async function ponsCandidates(provider,{input,output,raw,blockTag}){
 if(Number(provider.swapContext?.chainId)!==4663)return [];
 const from=input==='native'?ZeroAddress:input.toLowerCase(),to=output==='native'?ZeroAddress:output.toLowerCase(),f=new Contract(PONS_FACTORY,PONS_ABI,provider),rows=[];
 await Promise.all([[to,true],[from,false]].filter(([t])=>t!==ZeroAddress).map(async([token,buy])=>{try{
  const r=await f.getLaunchedToken(token,{blockTag});if(!r.exists||Number(r.phase)!==0||!same(r.token,token)||!same(r.pairToken,buy?from:to))return;
  const c=new Contract(r.curve,CURVE,provider),opts={blockTag},[native,pair,reserves,fee,tax,closed]=await Promise.all([c.isNativeQuote(opts),c.pairToken(opts),c.getReserves(opts),c.feeBps(opts),c.creatorTaxBps(opts),c.readyToGraduate(opts)]);
  if(closed||!same(pair,r.pairToken)||native!==same(pair,ZeroAddress)||fee+tax>=10000n||reserves[0]<=0n||reserves[1]<=0n)return;
  let out,spent=raw;
  if(buy){let [snipe,available]=await Promise.all([c.currentSnipeTaxBps(ZeroAddress,opts),c.sellableTokens(opts)]);if(snipe>0n)return; // Wait for the short recipient-dependent launch tax to expire.
   const net=raw-raw*fee/10000n-raw*tax/10000n;out=net*reserves[1]/(reserves[0]+net);
   if(out>available){out=available;const need=out*reserves[0]/(reserves[1]-out)+1n;spent=(need*10000n+(10000n-fee-tax)-1n)/(10000n-fee-tax);if(spent>raw)spent=raw;}
  }else{const gross=raw*reserves[0]/(reserves[1]+raw);out=gross-gross*fee/10000n-gross*tax/10000n;if(out>await c.realQuoteReserve(opts))return;}
  if(out>0n)rows.push({kind:'pons-curve',router:r.curve,routerName:'Pons V2',path:[from,to],out,priceImpactUnknown:true,curveFactory:PONS_FACTORY,curveToken:token,curveQuote:pair,buy,refund:raw-spent});
 }catch{}}));return rows;
}
