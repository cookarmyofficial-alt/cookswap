'use strict';
(()=>{
 const $=id=>document.getElementById(id),names={optimism:'Optimism',unichain:'Unichain',hyperevm:'HyperEVM',cookchain:'Cookchain',base:'Base',arc:'Arc',bsc:'BNB Smart Chain',robinhood:'Robinhood',polygon:"Polygon",monad:"Monad",avalanche:"Avalanche",linea:"Linea",sonic:"Sonic",fantom:"Fantom",arbitrum:"Arbitrum",mintme:'MintMe.com Coin'};
 const mintmeActive=()=>reg()?.routes.some(r=>r.enabled&&r.networks.mintme&&r.networks.cookchain&&r.symbol==='wCOOK');
 function allowedPair(a,b){return a!=='blast'&&b!=='blast'&&(![a,b].includes('mintme')||(mintmeActive()&&[a,b].includes('cookchain')));}
 function pendingMintme(select){const o=option('mintme','MintMe · awaiting route activation');o.disabled=true;select.append(o);}
 const address=(r,n)=>window.CookBridgeRoute.asset(r,n);
 function routeName(r){return r.symbol==='USDT'&&r.automatic&&['bsc','base'].includes(r.collateralChain)?'USDT \u00b7 '+(r.collateralChain==='bsc'?'BSC':'Base'):(r.name||r.symbol);}
 function tokens(reg,source){const groups=new Map();for(const r of reg.routes.filter(r=>r.enabled&&r.networks[source])){const addr=address(r,source);if(!addr)continue;const key=addr.toLowerCase();if(!groups.has(key))groups.set(key,{address:addr,symbol:source===r.collateralChain?r.symbol:(r.wrappedSymbol||r.symbol),name:routeName(r),routes:[]});groups.get(key).routes.push(r);}const a=window.CookBridgeNative?.aliases[source];
 if(a&&reg.chains.cookchain&&reg.chains[source]?.chainId===a.chainId){
  const wrapped=groups.get(a.address)||{address:a.address,routes:[]};
  const routes=wrapped.routes.filter(r=>r.networks.cookchain&&window.CookBridgeRoute.collateral(r,source));
  groups.set(a.address,{...wrapped,key:a.address,symbol:a.wrapped,name:'Wrapped '+a.native,routes,canonical:true});
  groups.set(window.CookBridgeNative.nativeKey(a),{address:a.address,key:window.CookBridgeNative.nativeKey(a),symbol:a.native,name:'Native coin · wraps automatically',routes,canonical:true,native:true});
 }
 return [...groups.values()].sort((a,b)=>Number(!!b.canonical)-Number(!!a.canonical));}
 function kaiaTargets(source){return !reg()?.chains?.kaia?[]:source==='kaia'?['cookchain']:source==='cookchain'?['kaia']:[];}
 function shibariumTargets(source){return !reg()?.chains?.shibarium?[]:source==='shibarium'?['cookchain']:source==='cookchain'?['shibarium']:[];}
 function xlayerTargets(source){return !reg()?.chains?.xlayer?[]:source==='xlayer'?['cookchain']:source==='cookchain'?['xlayer']:[];}
 function xdcTargets(source){return !reg()?.chains?.xdc?[]:source==='xdc'?['cookchain']:source==='cookchain'?['xdc']:[];}
 function xrplTargets(source){return !reg()?.chains?.xrplevm?[]:source==='xrplevm'?['cookchain']:source==='cookchain'?['xrplevm']:[];}
 function elysiumTargets(source){return !reg()?.chains?.elysium?[]:source==='elysium'?['cookchain']:source==='cookchain'?['elysium']:[];}
 function destinations(token,source){if(token?.canonical)return ['cookchain'];const targets=token?.routes.flatMap(r=>Object.keys(r.networks).filter(n=>n!==source))||[];if(source!=='cookchain'&&token?.routes.some(r=>r.collateral?.toLowerCase()==='0xf800bf07394e8290807b4ce579f4e9f99c3da869'&&r.collateralChain==='cookchain'))return [...new Set(targets)];if(reg()?.chains?.stable){if(source==='cookchain')targets.push('stable');if(source==='stable')targets.push('cookchain');}return [...new Set([...targets,...kaiaTargets(source),...shibariumTargets(source),...xlayerTargets(source),...xdcTargets(source),...xrplTargets(source),...elysiumTargets(source)])];}
 const selectionKey=t=>t.key||t.address.toLowerCase();
 window.CookBridgeSwapModel={tokens,destinations,address,selection:()=>selected,restore:(source,key)=>{
  if(!tokens(reg(),source).some(t=>selectionKey(t)===key&&t.canonical))return;
  $('swap-source').value=source;selected=key;drawTokens();drawDestination();
 }};
const tokenIcons={'elysium:0xba876237b0f021a6c6d852d6c26e107997cc5e81':'elysium-hype.webp','elysium:0xf4c0460ff7d98df38c6dff9bc2cf2fe56c64e272':'wcook.webp','elysium:0xb47c4c8f73f009cc0c0d3f92b388d13e293f0b65':'usdc.webp','xrplevm:0x7c21a90e3ecd3215d16c3bbe76a491f8f792d4bf':'xrplevm-token.webp','xrplevm:0x4e8275cc932190c36bd13acd7f5ec5e8b3b6cd4f':'cook.webp','xdc:0x951857744785e80e2de051c32ee7b25f9c458c42':'xdc-token.webp','xdc:0x3e40e976371aabcc4aba7a67aae47bca37bf2a7e':'cook.webp','xdc:0xfa2958cb79b0491cc627c1557f441ef849ca8eb1':'usdc.webp','xlayer:0xe538905cf8410324e03a5a23c1c177a474d59b2b':'okb-native-official.png','xlayer:0x845873da82ed922d71204a6f3dc0f744155c3630':'cook.webp','shibarium:0xc76f4c819d820369fb2d7c1531ab3bb18e6fe8d8':'bone.webp','shibarium:0xa43352318dc8c2bb50550afbed3de08fe5e4ddc0':'cook.webp',"optimism:0x0b2c639c533813f4aa9d7837caf62653d097ff85":"usdc.webp","unichain:0x078d782b760474a361dda0af3839290b0ef57ad6":"usdc.webp","optimism:0x4200000000000000000000000000000000000006":"weth.webp","unichain:0x4200000000000000000000000000000000000006":"weth.webp",
"hyperevm:0x327f195c268aa3910c6b4c15360b92b924724d0a":"wcook.webp",
"bsc:0x85dec769279e1303a6c4479beb3a578397024f44":"wcook.webp",
"arc:0xf1df4d18da9d31cbed16a7b1ef6846f77cf69ce0":"wcook.webp",
"robinhood:0xbe602d85593638894bd492cac1591afe7d92919d":"wcook.webp",
"sonic:0x14f68f3753d179a8da17d85e2f54445a416e925e":"wcook.webp",
"blast:0xfad5552b3bc8c62d66745e69485f33b81673fd6c":"wcook.webp",
"fantom:0xa2b11f59be5b81970b21a76b657b60708c0dc905":"wcook.webp",
"avalanche:0x130890d3fa866392edd99976e8f86bad9da6aff8":"wcook.webp",
"polygon:0xf62df06e93340c8f632b0691f444a159d0cddcaa":"wcook.webp",
"monad:0x56df9df1c148e5a146640965a0fd372c40faf2ad":"wcook.webp",
"linea:0x3cd633981b01a8341f59a015b3d5f00ee25af53d":"wcook.webp",

"sonic:0x039e2fb66102314ce7b64ce5ce3e5183bc94ad38":"ws.webp",
"blast:0x4300000000000000000000000000000000000004":"weth.webp",
"fantom:0x21be370d5312f44cb42ce377bc9b8a0cef1a4c83":"wftm.webp",
"arbitrum:0x82af49447d8a07e3bd95bd0d56f35241523fbab1":"weth.webp",
"avalanche:0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7":"wavax.webp",
"polygon:0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270":"wpol.webp",
"monad:0x3bd359c1119da7da1d913d1c4d2b7c461115433a":"wmon.webp",
"linea:0xe5d7c2a44ffddf6b295a15c148167daaaf5cf34f":"weth.webp",
"cookchain:0xd321b16f6501db36537a5718062425fe52d82ea8":"ws.webp",
"cookchain:0x26af958cd7a09fef420795e7d68b19a0dc89a9e6":"weth.webp",
"cookchain:0xb9fc593cd988a25ab1b51e1398d3207ac78103e9":"wftm.webp",
"cookchain:0x694423d43fee72223ef90bf3413bc75ca1d56988":"wavax.webp",
"cookchain:0x5c2e5dec72280f2ad5bb7f9befc0ef877aedf62d":"wpol.webp",
"cookchain:0xa8c69e1b3dba07717bbe7db9a03e3581f57fc4f7":"wmon.webp",

 "polygon:0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270":"wpol.webp",
 "monad:0x3bd359c1119da7da1d913d1c4d2b7c461115433a":"wmon.webp",
 "avalanche:0xb31f66aa3c1e785363f0875a1b74e27b85fd66c7":"wavax.webp",
 "linea:0xe5d7c2a44ffddf6b295a15c148167daaaf5cf34f":"weth.webp",
 "sonic:0x039e2fb66102314ce7b64ce5ce3e5183bc94ad38":"ws.webp",
 "fantom:0x21be370d5312f44cb42ce377bc9b8a0cef1a4c83":"wftm.webp",
 "arbitrum:0x82af49447d8a07e3bd95bd0d56f35241523fbab1":"weth.webp",
 "blast:0x4300000000000000000000000000000000000004":"weth.webp",
 "cookchain:0xd321b16f6501db36537a5718062425fe52d82ea8":"ws.webp",
 "cookchain:0x26af958cd7a09fef420795e7d68b19a0dc89a9e6":"weth.webp",

 'robinhood:0x0bd7d308f8e1639fab988df18a8011f41eacad73':'weth.webp',
 'robinhood:0x64ce7a75ae2f0ab86a8ae1d2ea8f412f44f94a5b':'usdc.webp',
 'cookchain:0xf800bf07394e8290807b4ce579f4e9f99c3da869':'wcook.webp',
 'base:0xfad5552b3bc8c62d66745e69485f33b81673fd6c':'wcook.webp',
 'cookchain:0xa28324ec703c1620ae798b1cd540bb90a2712d4a':'usdc.webp',
 'base:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913':'usdc.webp',
 'arc:0x3600000000000000000000000000000000000000':'usdc.webp',
 'bsc:0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d':'usdc.webp',
 'bsc:0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c':'bnb.webp',
 'cookchain:0x91d50ae88ff486fe67f3a7dc3c5d0873181bede':'bnb.webp',
 'cookchain:0x26af958cd7a09fef420795e7d68b19a0dc89a9e6':'weth.webp',
 'base:0x4200000000000000000000000000000000000006':'weth.webp',
 'arc:0x128cc466b61f542da60c70e3aa11c10e19b84edb':'weth.webp',
 'bsc:0x2170ed0880ac9a755fd29b2688956bd959f933f8':'weth.webp'
};
function originalIcon(chain,key){
 const alias=window.CookBridgeNative?.aliases[chain];
 if(chain==='mintme'&&key==='0x76c1bce2316b2ebaacc74ccce9368d5fbff43746')return '/mintme/mintme.svg';
 if(chain==='hyperevm'&&key==='0x5555555555555555555555555555555555555555')return '/bridge-assets/bridge-chain-logos/hyperevm.webp';
 const file=alias?.address===key?alias.icon:tokenIcons[chain+':'+key];
 return file?'/bridge-assets/bridge-token-logos/'+file:null;
}
window.CookBridgeTokenIcon=(addr,chain)=>{
 const key=String(addr||'').replace(/^native:/,'').toLowerCase();
 if(!key)return null;
 const direct=originalIcon(chain,key);
 if(direct)return direct;
 const origin=window.bridgeUI?.getRegistry()?.routes.find(r=>r.enabled&&r.collateralChain&&r.collateral&&r.networks[chain]&&address(r,chain)?.toLowerCase()===key);
 if(origin){
  const icon=originalIcon(origin.collateralChain,origin.collateral.toLowerCase());
  if(icon)return icon;
 }
 const route=window.bridgeUI?.getRegistry()?.routes.find(r=>r.enabled&&r.canonicalAssetV1&&r.networks[chain]&&address(r,chain)?.toLowerCase()===key);if(route&&['USDT','WBTC'].includes(route.symbol))return '/bridge-runtime/token-logos/'+route.symbol.toLowerCase()+'.png';
 const network=origin?.collateralChain||chain;
 const contract=origin?.collateral?.toLowerCase()||key;
 if(!/^[a-z0-9-]+$/.test(network||'')||!/^0x[0-9a-f]{40}$/.test(contract))return null;
 return 'https://cookdex.net/api/public/telegram-emoji-logo/'+network+'/'+contract+'.webp?v=transparent-v2';
};
function showIcon(id,addr,chain){
 const img=$(id),src=window.CookBridgeTokenIcon(addr,chain);
 img.hidden=!src;
 if(!src){img.removeAttribute('src');return;}
 img.referrerPolicy='no-referrer';
 img.onerror=()=>{img.hidden=true;};
 img.classList.toggle('cook-token-icon',src.endsWith('/cook.webp'));
 if(img.getAttribute('src')!==src)img.src=src;
 else if(img.complete&&!img.naturalWidth)img.hidden=true;
}
 let ready=false,syncing=false,selected='',balanceSeq=0;
 const reg=()=>window.bridgeUI?.getRegistry();
 const option=(value,text)=>{const o=document.createElement('option');o.value=value;o.textContent=text;return o;};
 const source=()=>$('swap-source').value;
 const token=()=>tokens(reg(),source()).find(t=>selectionKey(t)===selected);
 function drawTokens(){$('swap-token-search').placeholder=source()==='mintme'?'Search routes or paste a token address':'Search tokens';const q=$('swap-token-search').value.trim().toLowerCase(),items=tokens(reg(),source()).filter(t=>[t.symbol,t.name,t.address].join(' ').toLowerCase().includes(q));$('swap-token').replaceChildren(option('','Select a token'),...items.map(t=>option(selectionKey(t),t.symbol+' \u00b7 '+t.name+' \u00b7 '+ (t.native?'Native':t.address.slice(0,6)+'\u2026'+t.address.slice(-4)))));if(items.some(t=>selectionKey(t)===selected))$('swap-token').value=selected;$('swap-token-count').textContent=items.length+' available token'+(items.length===1?'':'s');}
 function drawDestination(){const files={elysium:"elysium.svg",optimism:'optimism.webp',unichain:'unichain.webp',hyperevm:'hyperevm.webp',base:"base.webp",arc:"arc.webp",bsc:"bsc.webp",cookchain:"cook.webp",robinhood:"robinhood.webp",polygon:"polygon.webp",monad:"monad.webp",avalanche:"avalanche.webp",linea:"linea.webp",sonic:"sonic.webp",fantom:"fantom.webp",arbitrum:"arbitrum.webp",blast:"blast.webp"};$("swap-source-logo").src=source()==='mintme'?'/mintme/mintme.svg':source()==='stable'?'https://cookdex.net/media/chains/stable.webp':"/bridge-assets/bridge-chain-logos/"+(files[source()]||source()+'.webp');const t=token(),old=$('swap-target').value,choices=(t?destinations(t,source()):Object.keys(reg()?.chains||{}).filter(n=>n!==source())).filter(n=>allowedPair(source(),n));$('swap-target').replaceChildren(...choices.map(n=>option(n,names[n])));if(source()==='cookchain'&&!mintmeActive())pendingMintme($('swap-target'));if(choices.includes(old))$('swap-target').value=old;$('swap-target').disabled=choices.length<2;$('swap-target-logo').src=$('swap-target').value==='mintme'?'/mintme/mintme.svg':$('swap-target').value==='stable'?'https://cookdex.net/media/chains/stable.webp':'/bridge-assets/bridge-chain-logos/'+(files[$('swap-target').value]||$('swap-target').value+'.webp');const gasAssets={elysium:['HYPE','elysium-hype.webp'],xrplevm:['XRP','xrplevm-token.webp'],xdc:['XDC','xdc-token.webp'],xlayer:['OKB','okb-native-official.png'],shibarium:['BONE','bone.webp'],kaia:['KAIA','kaia.webp'],stable:['USDT0','usdt.webp'],optimism:['ETH','weth.webp'],unichain:['ETH','weth.webp'],hyperevm:['HYPE','hype.webp'],base:['ETH','weth.webp'],arc:['USDC','usdc.webp'],bsc:['BNB','bnb.webp'],cookchain:['COOK','cook.webp'],robinhood:['ETH','weth.webp'],sonic:["S", "ws.webp"],blast:["ETH", "weth.webp"],fantom:["FTM", "wftm.webp"],arbitrum:["ETH", "weth.webp"],avalanche:["AVAX", "wavax.webp"],polygon:["POL", "wpol.webp"],monad:["MON", "wmon.webp"],linea:["ETH", "weth.webp"]};for(const [side,net]of [['source',source()],['target',$('swap-target').value]]){const box=$('swap-'+side+'-gas');box.replaceChildren();const img=document.createElement('img');img.src=net==='mintme'?'/mintme/mintme.svg':net==='hyperevm'?'/bridge-assets/bridge-chain-logos/hyperevm.webp':net==='stable'?'/bridge-runtime/token-logos/usdt.png':'/bridge-assets/bridge-token-logos/'+(gasAssets[net]||[reg().chains[net]?.nativeSymbol||'Gas','cook.webp'])[1];img.alt='';img.width=16;img.height=16;box.append(img,document.createTextNode('Gas: '+(gasAssets[net]||[reg().chains[net]?.nativeSymbol||'Gas','cook.webp'])[0]));}const r=t?.routes.find(r=>r.networks[$('swap-target').value]);$('swap-destination-symbol').textContent=r?(source()===r.collateralChain?(r.wrappedSymbol||r.symbol):r.symbol):t?.canonical?window.CookBridgeNative.aliases[source()].wrapped:'Destination token';$('swap-destination-name').textContent=r?routeName(r):t?.canonical?'Cookchain wrapped token · route setup required':'Check token availability before transferring';const addr=r?address(r,$('swap-target').value):null;showIcon('swap-source-token-logo',t?.address,source());showIcon('swap-target-token-logo',addr,$('swap-target').value);const link=$('swap-destination-contract');link.hidden=!addr;if(addr){link.textContent=addr;link.href=($('swap-target').value==='mintme'?'https://www.mintme.com/explorer/addr/':$('swap-target').value==='optimism'?'https://optimistic.etherscan.io/token/':$('swap-target').value==='unichain'?'https://uniscan.xyz/token/':$('swap-target').value==='hyperevm'?'https://hyperevmscan.io/token/':$('swap-target').value==='cookchain'?'https://cookscan.net/explorer/token/':$('swap-target').value==='base'?'https://basescan.org/token/':$('swap-target').value==='bsc'?'https://bscscan.com/token/':$('swap-target').value==="sonic"?"https://sonicscan.org/token/":$('swap-target').value==="blast"?"https://blastscan.io/token/":$('swap-target').value==="fantom"?"https://ftmscan.com/token/":$('swap-target').value==="arbitrum"?"https://arbiscan.io/token/":$('swap-target').value==="avalanche"?"https://snowtrace.io/token/":$('swap-target').value==="polygon"?"https://polygonscan.com/token/":$('swap-target').value==="monad"?"https://monadscan.com/token/":$('swap-target').value==="linea"?"https://lineascan.build/token/":$('swap-target').value==='robinhood'?'https://robinhoodchain.blockscout.com/token/':'https://explorer.arc.io/token/')+addr;}}
 function apply(){if(!ready||syncing)return;syncing=true;try{const src=source(),dst=$('swap-target').value,pair=src==='cookchain'?dst:src,t=token(),r=t?.routes.find(r=>r.networks[src]&&r.networks[dst]),typed=$('token-address').value;if($('network').value!==pair){$('network').value=pair;$('network').dispatchEvent(new Event('change'));}if(r){window.bridgeUI.selectRoute(r,src);}$('origin').value=src;$('origin').dispatchEvent(new Event('change'));if(r){$('token-address').value=address(r,src);}else{$('route').value='';$('token-address').value=t?.address||typed;$('send').disabled=true;}window.dispatchEvent(new Event('bridge-context'));window.dispatchEvent(new Event('bridge-max-refresh'));if(r){window.bridgeUI.message('Ready. Enter an amount and confirm the transfer in your wallet.');}else{$('send').disabled=true;if(t?.canonical){window.bridgeUI.message('Checking the existing Cookchain route setup …');$('check-token').onclick?.();}else window.bridgeUI.message('Choose an available token or check a token contract to create its route.');}}finally{syncing=false;}drawDestination();refreshBalance();}
 async function refreshBalance(){const seq=++balanceSeq,t=token(),src=source(),addr=t?.address||$('token-address').value.trim();$('swap-balance').textContent='Wallet balance: connect your wallet';try{const accounts=await window.cookWallet?.request({method:'eth_accounts'})||[];if(!accounts[0])return;if(!/^0x[0-9a-f]{40}$/i.test(addr)){$('swap-balance').textContent='Select a token to view your wallet balance';return;}$('swap-balance').textContent='Checking wallet balance\u2026';const route=t?.routes.find(r=>r.id===$('route').value),native=window.CookBridgeNative?.active(route,src);if(t?.native){
 const p=await window.CookBridgeNative.nativeProvider(src),balance=await p.getBalance(accounts[0]);
 if(seq===balanceSeq)$('swap-balance').textContent='Wallet balance: '+ethers.formatEther(balance)+' '+t.symbol;
 return;
 }if(native){const b=await window.CookBridgeNative.balances(route,src,accounts[0]);if(seq!==balanceSeq)return;$('swap-balance').textContent='Wallet balance: '+ethers.formatEther(b.native+b.wrapped)+' '+window.CookBridgeNative.symbols(route,src).native+' / '+window.CookBridgeNative.symbols(route,src).wrapped+' ('+ethers.formatEther(b.wrapped)+' '+window.CookBridgeNative.symbols(route,src).wrapped+' + '+ethers.formatEther(b.native)+' native '+window.CookBridgeNative.symbols(route,src).native+')';return;}const url='/api/read/bridge-balance/'+src+'/'+addr+'/'+accounts[0],d=await window.CookBridgeReadJSON(url);let decimals=t?.routes[0]?.networks[src]?.tokenDecimals??t?.routes[0]?.decimals;if(decimals===undefined){const v=await fetch('/api/read/bridge-token/'+src+'/'+addr,{signal:AbortSignal.timeout(12000)});const metadata=await v.json();if(!v.ok||metadata.decimals===null)throw Error('Token metadata unavailable');decimals=metadata.decimals;}if(seq!==balanceSeq)return;$('swap-balance').textContent='Wallet balance: '+ethers.formatUnits(BigInt(d.balanceRaw),decimals)+' '+(t?.symbol||'tokens');}catch(e){if(seq===balanceSeq)$('swap-balance').textContent=t?.native&&e.message.startsWith('Switch your wallet')?e.message:'Wallet balance temporarily unavailable';}}
 function reflect(){if(syncing||!ready)return;const r=reg()?.routes.find(r=>r.id===$('route').value),src=$('origin').value;if(!r||!src||!r.networks[src])return;syncing=true;try{$('swap-source').value=src;const addr=address(r,src).toLowerCase(),alias=window.CookBridgeNative?.aliases[src];
 if(!alias||selected!==window.CookBridgeNative.nativeKey(alias)||alias.address!==addr)selected=addr;
 const dst=Object.keys(r.networks).find(n=>n!==src);drawTokens();drawDestination();$('swap-target').value=dst;drawDestination();}finally{syncing=false;}refreshBalance();}

 let registryRefresh;
 async function refreshWcookDestinations(){
  if(document.hidden||!ready||registryRefresh)return;
  const registry=reg();
  registryRefresh=true;
  try{
   const response=await fetch('/bridge-assets/bridge-route-registry.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!response.ok)return;
   const fresh=await response.json();
   if(!Array.isArray(fresh.routes)||fresh.owner!==registry.owner||reg()!==registry)return;
   const isDirectWcook=route=>route.mesh&&!route.extension&&route.anchor?.toLowerCase()==='0xa2b11f59be5b81970b21a76b657b60708c0dc905';
   const incoming=fresh.routes.filter(route=>route.enabled&&isDirectWcook(route)&&
    Object.keys(route.networks).every(chain=>registry.chains[chain]));
   const current=registry.routes.filter(isDirectWcook);
   if(JSON.stringify(incoming)===JSON.stringify(current))return;
   registry.routes=registry.routes.filter(route=>!isDirectWcook(route)).concat(incoming);
   if(token())drawDestination();
  }catch{}finally{registryRefresh=false;}
 }
 setInterval(refreshWcookDestinations,30000);
 document.addEventListener('visibilitychange',refreshWcookDestinations);
 function init(){if(!reg()){setTimeout(init,150);return;}for(const [key,n]of Object.entries(reg().chains)){if(key==='blast'||(key==='mintme'&&!mintmeActive()))continue;names[key]||=n.name||key;if(!Array.from($('swap-source').options).some(o=>o.value===key))$('swap-source').append(option(key,names[key]));if(key!=='cookchain'&&!Array.from($('network').options).some(o=>o.value===key))$('network').append(option(key,names[key]));}if(!mintmeActive())pendingMintme($('swap-source'));ready=true;$('swap-source').value=$('origin').value||'base';const r=reg().routes.find(r=>r.id===$('route').value);selected=r?address(r,source())?.toLowerCase()||'':'';drawTokens();drawDestination();apply();
 $('swap-source').onchange=()=>{selected='';$('swap-token-search').value='';$('token-address').value='';drawTokens();drawDestination();apply();};
 $('swap-token-search').oninput=()=>{
   drawTokens();
   if(source()!=='mintme')return;
   const q=$('swap-token-search').value.trim().toLowerCase();
   if(!/^0x[0-9a-f]{40}$/.test(q))return;
   const found=tokens(reg(),source()).find(t=>!t.native&&t.address.toLowerCase()===q);
   if(found){$('swap-token').value=selectionKey(found);$('swap-token').onchange();return}
   $('token-address').value=q;$('token-address').dispatchEvent(new Event('input'));
   $('check-token').onclick?.();refreshBalance();
 };
 $('swap-token').onchange=()=>{selected=$('swap-token').value;if(source()==='mintme'){$('amount').value='';$('token-address').value=token()?.address||'';}drawDestination();apply();};
 $('swap-target').onchange=apply;
 $('token-address').addEventListener('input',()=>{selected='';$('swap-token').value='';if(source()==='mintme'){
   $('route').value='';$('amount').value='';window.dispatchEvent(new Event('bridge-max-refresh'));
   $('swap-destination-contract').removeAttribute('href');
 }drawDestination();$('send').disabled=true;balanceSeq++;$('swap-balance').textContent='Check the token contract to view its balance';});
 $('check-token').addEventListener('click',()=>{refreshBalance();});
 $('swap-connect').onclick=async()=>{try{if(!window.CookSwapProvider)throw Error('Please use MetaMask');await window.cookWallet.request({method:'eth_requestAccounts'});refreshBalance();window.dispatchEvent(new Event('bridge-max-refresh'));$('swap-connect').textContent='Wallet connected';}catch(e){window.bridgeUI.message(e.message);}};
 window.addEventListener('bridge-max-refresh',()=>{if(!syncing)queueMicrotask(reflect);});for(const event of ['cookswap:connected','cookswap:disconnected','ethereum#initialized'])window.addEventListener(event,refreshBalance);window.CookSwapProvider?.on?.('accountsChanged',refreshBalance);window.CookSwapProvider?.on?.('chainChanged',refreshBalance);setInterval(refreshBalance,20000);}
 init();
})();
