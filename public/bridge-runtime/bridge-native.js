'use strict';
(()=>{
 const E=ethers,$=id=>document.getElementById(id),sources={"base":[8453,"0x4200000000000000000000000000000000000006","ETH"],"cookchain":[20261001,"0xf800bf07394e8290807b4ce579f4e9f99c3da869","COOK"],"bsc":[56,"0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c","BNB"],"robinhood":[4663,"0x0bd7d308f8e1639fab988df18a8011f41eacad73","ETH"],"sonic":[146,"0x039e2fb66102314ce7b64ce5ce3e5183bc94ad38","S"],"blast":[81457,"0x4300000000000000000000000000000000000004","ETH"],"fantom":[250,"0x21be370d5312f44cb42ce377bc9b8a0cef1a4c83","FTM"],"arbitrum":[42161,"0x82af49447d8a07e3bd95bd0d56f35241523fbab1","ETH"],"avalanche":[43114,"0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7","AVAX"],"polygon":[137,"0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270","POL"],"monad":[143,"0x3bd359c1119da7da1d913d1c4d2b7c461115433a","MON"],"linea":[59144,"0xe5d7c2a44ffddf6b295a15c148167daaaf5cf34f","ETH"],"hyperevm":[999,"0x5555555555555555555555555555555555555555","HYPE"],"unichain":[130,"0x4200000000000000000000000000000000000006","ETH"],"optimism":[10,"0x4200000000000000000000000000000000000006","ETH"]};
 const aliases=Object.freeze({
  mintme:{chainId:24734,address:'0x76c1bce2316b2ebaacc74ccce9368d5fbff43746',native:'MINTME',wrapped:'wMINTME',icon:'mintme.webp'},
  elysium:{chainId:99901,address:'0xba876237b0f021a6c6d852d6c26e107997cc5e81',native:'HYPE',wrapped:'WHYPE',icon:'elysium-hype.webp'},
  kaia:{chainId:8217,address:'0x19aac5f612f524b754ca7e7c41cbfa2e981a4432',native:'KAIA',wrapped:'WKAIA',icon:'kaia.webp'},
  xlayer:{chainId:196,address:'0xe538905cf8410324e03a5a23c1c177a474d59b2b',native:'OKB',wrapped:'WOKB',icon:'okb-native-official.png'},
  shibarium:{chainId:109,address:'0xc76f4c819d820369fb2d7c1531ab3bb18e6fe8d8',native:'BONE',wrapped:'WBONE',icon:'bone.webp'},
  xdc:{chainId:50,address:'0x951857744785e80e2de051c32ee7b25f9c458c42',native:'XDC',wrapped:'wXDC',icon:'xdc-token.webp'},
  xrplevm:{chainId:1440000,address:'0x7c21a90e3ecd3215d16c3bbe76a491f8f792d4bf',native:'XRP',wrapped:'WXRP',icon:'xrplevm-token.webp'}
 });
 const nativeKey=asset=>'native:'+asset.address;
 const selection=()=>window.CookBridgeSwapModel?.selection?.();
 function explicit(route,origin){
  const a=aliases[origin];
  return !!a&&route?.enabled&&route.decimals===18&&(route.networks[origin]?.tokenDecimals??18)===18
    &&!!route.networks.cookchain&&window.CookBridgeRoute.collateral(route,origin)
    &&window.CookBridgeRoute.asset(route,origin)?.toLowerCase()===a.address
    &&selection()===nativeKey(a);
 }
 async function nativeProvider(origin){
  const a=aliases[origin];
  if(BigInt(await window.cookWallet.request({method:'eth_chainId'}))!==BigInt(a.chainId))
   throw Error('Switch your wallet to '+(window.bridgeUI.getRegistry().chains[origin]?.name||origin)+' to view the native balance.');
  return new E.BrowserProvider(window.cookWallet);
 }
 const box=document.createElement('p');box.id='bridge-native-eth';box.hidden=true;box.textContent='';$('amount').closest('.swap-amount-row').before(box);
 function active(route,origin){const s=sources[origin];return explicit(route,origin)||!!s&&route?.decimals===18&&window.CookBridgeRoute.collateral(route,origin)&&window.CookBridgeRoute.asset(route,origin)?.toLowerCase()===s[1];}
 function current(){return {route:window.bridgeUI?.getRegistry()?.routes.find(r=>r.id===$('route').value),origin:$('origin').value};}
 function symbols(route,origin){if(aliases[origin])return aliases[origin];return {native:sources[origin]?.[2]||'native',wrapped:route?.symbol||'wrapped token'};}
 function update(){const c=current();box.hidden=!active(c.route,c.origin);if(explicit(c.route,c.origin)){const a=aliases[c.origin];box.textContent=a.native+' is wrapped into '+a.wrapped+' on the source network before bridging to Cookchain. Max reserves '+a.native+' for gas.';return;}if(!box.hidden){const s=symbols(c.route,c.origin);box.textContent=s.native+' and '+s.wrapped+' are combined. Existing '+s.wrapped+' is used first; only the missing amount is wrapped automatically before bridging. Max reserves '+s.native+' for gas.';}}
 async function balances(route,origin,holder){if(BigInt(await window.cookWallet.request({method:'eth_chainId'}))!==BigInt(sources[origin][0]))throw Error('Switch your wallet to '+origin+' to load ETH and WETH.');const provider=new E.BrowserProvider(window.cookWallet),token=new E.Contract(sources[origin][1],['function balanceOf(address) view returns(uint256)'],provider);const [raw,wrapped]=await Promise.all([window.cookWallet.request({method:'eth_getBalance',params:[holder,'latest']}),token.balanceOf(holder)]);return {native:BigInt(raw),wrapped:BigInt(wrapped),provider};}
 async function reserve(route,origin,provider){const fees=await provider.getFeeData(),price=fees.maxFeePerGas??fees.gasPrice;if(price===null)throw Error('Network gas estimate unavailable');const other=Object.keys(route.networks).find(n=>n!==origin),router=new E.Contract(route.networks[origin].router,['function quoteGasPayment(uint32) view returns(uint256)'],provider);return 500000n*price+await router.quoteGasPayment(route.networks[other].chainId);}
 async function readBalance(route,origin,holder,spendable){if(explicit(route,origin)){
  const provider=await nativeProvider(origin),native=await provider.getBalance(holder);
  if(!spendable)return native;
  const gas=await reserve(route,origin,provider);
  return native>gas?native-gas:0n;
 }const b=await balances(route,origin,holder);if(!spendable)return b.native+b.wrapped;const gas=await reserve(route,origin,b.provider);return b.wrapped+(b.native>gas?b.native-gas:0n);}
 async function prepareExplicit({route,origin,amount,provider,sender,send,recipient}){
  const a=aliases[origin],key='cookchain:bridge:wrap:explicit:'+a.chainId+':'+sender.toLowerCase();
  const token=new E.Contract(a.address,['function balanceOf(address) view returns(uint256)'],provider);
  const saved=JSON.parse(localStorage.getItem(key)||'null');
  const assertContext=async()=>{
   if(!explicit(route,origin)||current().route?.id!==route.id||current().origin!==origin||
      BigInt(await window.cookWallet.request({method:'eth_chainId'}))!==BigInt(a.chainId)||
      (await window.cookWallet.request({method:'eth_accounts'}))[0]?.toLowerCase()!==sender.toLowerCase())
     throw Error('Wallet or bridge selection changed. Review before continuing.');
  };
  await assertContext();
  if(saved){
   const receipt=await provider.getTransactionReceipt(saved.hash);
   if(!receipt)throw Error('Previous wrapping is awaiting confirmation. '+saved.hash);
   if(receipt.status===1){
    if(saved.route!==route.id||saved.amount!==amount.toString()||saved.recipient!==recipient.toLowerCase()||await token.balanceOf(sender)<amount)
     throw Error('A previous wrap succeeded. Select '+a.wrapped+' to bridge the wrapped balance.');
    return;
   }
   localStorage.removeItem(key);
  }
  if(await provider.getCode(a.address)==='0x')throw Error('Wrapped token contract unavailable');
  const fees=await provider.getFeeData(),price=fees.maxFeePerGas??fees.gasPrice;
  if(price===null)throw Error('Network gas estimate unavailable');
  const router=new E.Contract(route.networks[origin].router,['function quoteGasPayment(uint32) view returns(uint256)'],provider);
  const gas=500000n*price+await router.quoteGasPayment(route.networks.cookchain.chainId);
  if(await provider.getBalance(sender)<amount+gas)throw Error('Insufficient '+a.native+' after reserving gas. Reduce the amount.');
  await assertContext();
  window.bridgeUI.message('Confirm wrapping '+E.formatEther(amount)+' '+a.native+' to '+a.wrapped+'.');
  const tx=await send({to:a.address,data:'0xd0e30db0',value:amount});
  localStorage.setItem(key,JSON.stringify({hash:tx.hash,route:route.id,amount:amount.toString(),recipient:recipient.toLowerCase()}));
  window.bridgeUI.message('Wrapping submitted: '+tx.hash);
  const receipt=await tx.wait();
  if(receipt.status!==1)throw Error('Wrapping failed; no bridge transfer sent.');
  await assertContext();
  if(await token.balanceOf(sender)<amount)throw Error('Wrapping confirmed but the required '+a.wrapped+' balance is not available.');
  return;
 }
 async function prepare({route,origin,amount,provider,sender,send,recipient,selected}){
 if(aliases[origin]){
  if(selected!==selection())throw Error('Bridge input changed. Review before continuing.');
  if(selected===nativeKey(aliases[origin])&&!explicit(route,origin))throw Error('Native bridge route unavailable.');
  if(explicit(route,origin))return prepareExplicit({route,origin,amount,provider,sender,send,recipient});
  return;
 }if(!active(route,origin))return;const sym=symbols(route,origin);const assertContext=async()=>{const c=current();if(c.route?.id!==route.id||c.origin!==origin||BigInt(await window.cookWallet.request({method:'eth_chainId'}))!==BigInt(sources[origin][0])||(await window.cookWallet.request({method:'eth_accounts'}))[0]?.toLowerCase()!==sender.toLowerCase())throw Error('Wallet or bridge selection changed. Review before continuing.');};await assertContext();const key='cookchain:bridge:wrap:pending:v1',saved=JSON.parse(localStorage.getItem(key)||'null');if(saved&&saved.chainId===sources[origin][0]&&saved.sender?.toLowerCase()===sender.toLowerCase()){const old=await provider.getTransactionReceipt(saved.hash);if(!old)throw Error('Previous wrapping is still unconfirmed: '+saved.hash);localStorage.removeItem(key);if(old.status===1&&saved.route!==route.id)throw Error('Previous wrapping confirmed on another route. Review before continuing.');}const tokenAddress=sources[origin][1],token=new E.Contract(tokenAddress,['function balanceOf(address) view returns(uint256)'],provider),wrapped=await token.balanceOf(sender);if(wrapped>=amount)return;const missing=amount-wrapped;if(await provider.getCode(tokenAddress)==='0x')throw Error('Registered WETH contract unavailable');const b=await balances(route,origin,sender),gas=await reserve(route,origin,provider);if(b.native<missing+gas)throw Error('Insufficient '+sym.native+' and '+sym.wrapped+' after reserving gas. Reduce the amount.');await assertContext();window.bridgeUI.message('Confirm wrapping only the missing '+E.formatEther(missing)+' '+sym.native+' to '+sym.wrapped+'. Existing '+sym.wrapped+': '+E.formatEther(wrapped)+'.');const tx=await send({to:tokenAddress,data:'0xd0e30db0',value:missing});localStorage.setItem(key,JSON.stringify({hash:tx.hash,sender,chainId:sources[origin][0],route:route.id,amount:amount.toString(),wrapAmount:missing.toString()}));window.bridgeUI.message('Wrapping submitted: '+tx.hash);const receipt=await tx.wait();if(receipt.status!==1)throw Error('Wrapping failed; no bridge transfer sent.');await assertContext();localStorage.removeItem(key);if(await token.balanceOf(sender)<amount)throw Error('Wrapping confirmed but the required '+sym.wrapped+' balance is not available. No bridge transfer sent.');window.bridgeUI.message('Missing '+sym.native+' wrapped. Continuing with approval and bridging.');window.dispatchEvent(new Event('bridge-max-refresh'));}
 function submitted(route,origin,sender,amount){
  const a=aliases[origin];
  if(!a)return;
  const key='cookchain:bridge:wrap:explicit:'+a.chainId+':'+sender.toLowerCase();
  const saved=JSON.parse(localStorage.getItem(key)||'null');
  if(saved?.route===route.id&&saved.amount===amount.toString())localStorage.removeItem(key);
 }
 window.CookBridgeNative={active,explicit,aliases,nativeKey,nativeProvider,readBalance,balances,prepare,symbols,submitted};for(const event of ['bridge-context','bridge-max-refresh'])window.addEventListener(event,update);update();window.dispatchEvent(new Event('bridge-max-refresh'));
})();
