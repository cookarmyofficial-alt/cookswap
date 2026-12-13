'use strict';
(()=>{const E=ethers,$=id=>document.getElementById(id);let quoteRetryCount=0;let networkKey=window.cookSwapConfig?.defaultNetwork||'cookchain',networks=[],config,tokens=[],input,output,account='',quote=null,busy=false,timer,seq=0,selecting='input',imported=null,searchSeq=0,launches=[];

let protectionChecking=false;
const CUSD_ADDRESS = '0xA401cdDd8534fa38557919bF24904aF112493b35';
const CUSD_RESERVE = '0xa28324ec703C1620ae798b1cD540Bb90a2712d4a';
const CUSD_CODE_HASH = '0x9caa55c9b95bac33eed5ee7ae1443afa379b043cc302bd7dc6847963a222e63e';
function cusdTokens(){
  return [
    {address:CUSD_RESERVE,name:'Cookchain Bridged USDC',symbol:'USDC',decimals:6,logo:'/assets/usdc.webp'},
    {address:CUSD_ADDRESS,name:'Cook USD',symbol:'CUSD',decimals:6,logo:'/cusd-logo.png'}
  ];
}
function cusdDirection(){
  if(networkKey!=='cookchain'||Number(config?.chainId)!==20261001||!input||!output)return '';
  const [a,b]=[input.address.toLowerCase(),output.address.toLowerCase()];
  const [reserve,cusd]=[CUSD_RESERVE.toLowerCase(),CUSD_ADDRESS.toLowerCase()];
  return a===reserve&&b===cusd?'deposit':a===cusd&&b===reserve?'redeem':'';
}
function selectCusdPair(){
  if(busy||networkKey!=='cookchain'||Number(config?.chainId)!==20261001)return;
  $('market-tab')?.click();
  [input,output]=cusdTokens().map(t=>tokens.find(x=>x.address.toLowerCase()===t.address.toLowerCase())||t);
  amountMode='token';receiveMode='token';
  $('amount').value='';
  draw();invalidate();$('amount').focus();
}
function cusdQuote(direction){
  const raw=E.parseUnits(amount(),6);
  if(raw<=0n)throw Error('Enter an amount above zero.');
  const value=E.formatUnits(raw,6);
  return {kind:'cusd-convert',direction,amountInRaw:String(raw),amountOut:value,minimumOut:value,priceImpact:0,routerName:'CUSD Reserve',path:[input.address,output.address],createdAt:Date.now()};
}
async function executeCusd(q){
  const direction=cusdDirection();
  if(!direction||direction!==q.direction||BigInt(q.amountInRaw)!==E.parseUnits(amount(),6))throw Error('Conversion quote changed. Review the amount again.');
  const {p,signer}=await wallet();
  if(Number((await p.getNetwork()).chainId)!==20261001||E.keccak256(await p.getCode(CUSD_ADDRESS))!==CUSD_CODE_HASH)throw Error('CUSD contract verification failed.');
  const token=new E.Contract(CUSD_ADDRESS,['function deposit(uint256)','function redeem(uint256)','function balanceOf(address) view returns(uint256)'],signer);
  const reserve=new E.Contract(CUSD_RESERVE,[...ERC,'function balanceOf(address) view returns(uint256)'],signer);
  const raw=BigInt(q.amountInRaw),deposit=direction==='deposit',owner=await signer.getAddress();
  if(await (deposit?reserve:token).balanceOf(owner)<raw)throw Error('Insufficient '+(deposit?'USDC':'CUSD')+' balance.');
  if(deposit&&await reserve.allowance(owner,CUSD_ADDRESS)<raw){
    msg('Approve the exact USDC amount in your wallet.');
    const tx=await send(signer,p,await reserve.approve.populateTransaction(CUSD_ADDRESS,raw));
    showTx(tx.hash,'USDC approval');
    if((await tx.wait()).status!==1)throw Error('USDC approval failed.');
  }
  const action=deposit?token.deposit:token.redeem;
  await action.staticCall(raw);
  msg('Confirm the 1:1 conversion in your wallet.');
  const tx=await send(signer,p,await action.populateTransaction(raw));
  showTx(tx.hash,'Conversion');
  if((await tx.wait()).status!==1)throw Error('Conversion failed.');
  $('amount').value='';invalidate();await balances(true);
  msg('Conversion confirmed.');
}

function drawWrapTools(){
 const convert=$('cusd-convert');if(convert){convert.hidden=networkKey!=='cookchain';convert.setAttribute('aria-disabled',String(busy||!config||Number(config.chainId)!==20261001));convert.onclick=event=>{event.preventDefault();selectCusdPair();};}
 let box=$('wrap-tools');if(!box){box=document.createElement('div');box.id='wrap-tools';box.style.cssText='display:flex;gap:10px;flex-wrap:wrap;margin:16px 0';box.setAttribute('aria-label','Wrap or unwrap on selected chain');$('input-token').closest('.asset-box, .amount-box, .amount-panel, .token-panel')?.before(box);if(!box.isConnected)$('status').before(box);}
 const n=networks.find(n=>n.key===networkKey),native=tokens.find(t=>t.address==='native'),wrappedAddress=config?.wrapped||n?.wrapped;
 const supported=networkKey!=='solana'&&!config?.nativeToken&&!config?.noNativeWrap&&E.isAddress(wrappedAddress||'');
 box.replaceChildren();for(const reverse of [false,true]){const b=document.createElement('button');b.type='button';b.textContent=reverse?'Unwrap':'Wrap';b.title=b.textContent+' '+(n?.nativeSymbol||native?.symbol||'native');b.setAttribute('aria-label',b.title);b.disabled=busy||!supported;b.onclick=async()=>{if(busy)return;try{let wrapped=tokens.find(t=>t.address.toLowerCase()===wrappedAddress.toLowerCase());if(!wrapped){wrapped=await api('token/'+wrappedAddress);tokens.push(wrapped);}if(!native)throw Error('Native token unavailable.');[input,output]=reverse?[wrapped,native]:[native,wrapped];amountMode='token';draw();invalidate();msg('Enter the amount to '+(reverse?'unwrap':'wrap')+'. Conversion is 1:1.');}catch(e){msg(e.message);}};box.append(b);}

}

async function restoreWallet(){if(!config||!input||!output)return;if(window.cookLaunchAccount?.active()){account=window.cookLaunchAccount.address(networkKey);$('solana-wallet').hidden=true;$('connect').textContent='Connect external wallet';await balances();button();return;}$('solana-wallet').hidden=networkKey!=='solana';$('solana-wallet').value=window.cookSolanaWallet.choice();const selected=networkKey,selectedWallet=window.cookSolanaWallet.choice();let restored='';try{if(selected==='solana'){restored=await window.cookSolanaWallet.restore(config.rpc);}else if(window.CookSwapProvider){const accounts=await window.cookWallet.request({method:'eth_accounts'});restored=accounts[0]?E.getAddress(accounts[0]):'';}}catch{}if(selected!==networkKey||(selected==='solana'&&selectedWallet!==window.cookSolanaWallet.choice()))return;account=restored;$('connect').textContent=account?short(account)+' · Disconnect':'Connect wallet';if(account)await balances();button();}
const ERC=['function allowance(address,address) view returns(uint256)','function approve(address,uint256) returns(bool)'];
const V2=['function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256,uint256,address[],address,uint256)','function swapExactETHForTokensSupportingFeeOnTransferTokens(uint256,address[],address,uint256) payable','function swapExactTokensForETHSupportingFeeOnTransferTokens(uint256,uint256,address[],address,uint256)'];
const V3=['function exactInput((bytes path,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum)) payable returns(uint256)','function multicall(bytes[]) payable returns(bytes[])','function unwrapWETH9(uint256,address) payable','function refundETH() payable'];
const WRAP=['function deposit() payable','function withdraw(uint256)'];

const mintNetwork={key:'mintme',name:'MintMe.com Coin',chainId:24734,nativeSymbol:'MINTME',logo:'https://cookdex.net/static/mintme-market/mintme.svg',rpc:'https://node1.mintme.com',explorer:'https://www.mintme.com/explorer'};
const mintCatalog=[{"address":"0x7b535379bBAfD9cD12b35D91aDdAbF617Df902B2","name":"1000x","symbol":"1000X","decimals":12},{"address":"0xf8402c9E3218588EeEBb0CC08a01E841242bdEe0","name":"BANG","symbol":"BANG","decimals":12},{"address":"0x3Eb5Ea03039450621500a7481525494c33d2aa0A","name":"bitMonky","symbol":"BITM","decimals":12},{"address":"0x9D8dd79F2d4ba9E1C3820d7659A5F5D2FA1C22eF","name":"Bone","symbol":"BONE","decimals":18},{"address":"0xe0F92AF7C0Cfa302D2ceC624EB3FA22900a2a1Cf","name":"ByS","symbol":"ByS","decimals":18},{"address":"0xf4811B341Af177bDE2407B976311Af66c4B08021","name":"CLICK","symbol":"CLICK","decimals":12},{"address":"0x6CDEb9BF6F73D36f721ab6EFBFA35fa003CEF563","name":"CoronaCoin Extra","symbol":"COREX","decimals":12},{"address":"0x7457a49688E2D7a2067694f687Ff87A3D10008B3","name":"D Club","symbol":"D Club","decimals":12},{"address":"0x381911b21E0Cd8C3F4A57B332adCcfC0a64E26c5","name":"Dance and Music","symbol":"DANDM","decimals":12},{"address":"0x40c8dF1653b5368e3dE8AC8f69F85BFAc7C5C5FE","name":"deZentrale","symbol":"DEZEN","decimals":12},{"address":"0x7cC70Ee464C78FAa09403bf18D93aE8C75A3cbc5","name":"DogecoinX","symbol":"DOGEX","decimals":12},{"address":"0x1628160C66e0330090248a163A34Ba5B5A82D4f7","name":"DogSwap","symbol":"DOGSP","decimals":12},{"address":"0x7f0A21Dd46a87C3cEA64A36D771B13257b345324","name":"GTPC","symbol":"GTPC","decimals":12},{"address":"0xd0DB84A63475Af5236Db6A1EEf1b2f777Dd77F38","name":"LIBAS","symbol":"LIBAS","decimals":12},{"address":"0xA27c1AbD15bfFAAde6c2e873C10fc7a2beb72d69","name":"MineMintToken","symbol":"MMT","decimals":12},{"address":"0xd5c9BFF69210129764DEFEc86bD7e239dD2cE844","name":"Mintme Bull","symbol":"MMBUL","decimals":12},{"address":"0x3AD09254A2406B6CDf2b184479EaC284E99A72D3","name":"MintMoXMR","symbol":"MMXMR","decimals":12},{"address":"0xcD950CbE4e34357997c8c60c599A47605Fcc18Bf","name":"Ovelle","symbol":"OVELL","decimals":12},{"address":"0x35E4f986066a10023B32405E8B726A11f6042b38","name":"PETETE","symbol":"PETET","decimals":12},{"address":"0xe67f14Fa595947bd63546866a1FCCf27E2D58203","name":"PMINT","symbol":"PMINT","decimals":18},{"address":"0xFe56deBf29Cab1a641543107e17c8d6225F9f626","name":"PRSS","symbol":"PRSS","decimals":12},{"address":"0x78CF733E6e113BA393b3bd17E4738E4dd63366fb","name":"Prunity","symbol":"PRUNY","decimals":12},{"address":"0xe73eE985605Ee470f1CE67d8a3DA0D6301e77389","name":"Satoshi","symbol":"SATOI","decimals":12},{"address":"0xaa153Ce997E1363cb31231e644c4266d9C954630","name":"SHELLS","symbol":"SHELL","decimals":12},{"address":"0xe5a65FE59B03301C2409c6C5aDe432F44fa1eD0c","name":"Smile","symbol":"SMILE","decimals":12},{"address":"0x22b6bBbfFbf4D2eD3Da798e6f9E7a3c633585183","name":"Spiffcoin","symbol":"SPIFF","decimals":12},{"address":"0x69a3eDdB6bE2d56E668E7DfF68DB1303e675A0F0","name":"TREE","symbol":"TREE","decimals":12},{"address":"0xB580f1dbA1c17882Fca8f6DDadA8428c9cB177fC","name":"XatteR","symbol":"XTR","decimals":12}];
const mintRouter='0x44CbEff7F888C8d7eB8fed57E734e15d6bF4878d';
const mintAbi=['function swapPreview(address,address,uint256) view returns(uint256)','function swap(address,address,uint256,uint256)','function getBaseToken() view returns(address)'];
let mintReader;
function marketNetworks(rows){
 return rows.some(n=>n.key==='mintme')?rows:[...rows,mintNetwork];
}
function standaloneMint(chain){
 return chain==='mintme'&&!networks.some(n=>n.key===chain&&n.v2Router);
}
function mintProvider(){
 return mintReader ||= new E.JsonRpcProvider(mintNetwork.rpc,24734,{batchMaxCount:1});
}
const nativeMintRouter = '0xa6c72da53025c5291d326fadc5a1277aa21fef2c';
const nativeMintFactory = '0x86818c666b90f6f4706560afc72c2c2fa7b9c74a';
const wrappedMint = '0x067fa59cd5d5cd62be16c8d1df0d80e35a1d88dc';
const mintBase = '0x7b535379bbafd9cd12b35d91addabf617df902b2';
const nativeMintAbi = [
 'function factory() view returns(address)', 'function WETH() view returns(address)',
 'function getAmountsOut(uint256,address[]) view returns(uint256[])',
 'function swapExactETHForTokens(uint256,address[],address,uint256) payable returns(uint256[])',
 'function swapExactTokensForETH(uint256,uint256,address[],address,uint256) returns(uint256[])'
];
async function nativeMintQuote(pay, receive) {
 const buying = pay.address === 'native';
 if ((buying ? receive : pay).address.toLowerCase() !== mintBase) throw Error('Native MINTME trades against 1000X. Select 1000X for this leg.');
 const path = buying ? [wrappedMint, mintBase] : [mintBase, wrappedMint];
 const raw = E.parseUnits(amount(), pay.decimals);
 const slippage = BigInt($('slippage').value);
 const router = new E.Contract(nativeMintRouter, nativeMintAbi, mintProvider());
 const amounts = await router.getAmountsOut(raw, path);
 const minimum = amounts[1] * (10000n - slippage) / 10000n;
 if (minimum <= 0n) throw Error('No executable MINTME quote.');
 return {kind:'mintme-native',router:nativeMintRouter,routerName:'MintMe V2',path,buying,amountInRaw:String(raw),minimumOutRaw:String(minimum),amountOut:E.formatUnits(amounts[1],receive.decimals),minimumOut:E.formatUnits(minimum,receive.decimals),priceImpact:null,createdAt:Date.now()};
}
async function nativeMintExecute(q,p,signer) {
 if (BigInt(await p.send('eth_chainId',[])) !== 24734n) throw Error('Select MintMe.com Coin.');
 const router = new E.Contract(nativeMintRouter,nativeMintAbi,signer);
 const [factory,wrapped,owner] = await Promise.all([router.factory(),router.WETH(),signer.getAddress()]);
 if (factory.toLowerCase() !== nativeMintFactory || wrapped.toLowerCase() !== wrappedMint) throw Error('MintMe router verification failed.');
 const raw = BigInt(q.amountInRaw), minimum = BigInt(q.firstMinimum??q.minimumOutRaw);
 const fees = {type:0,gasPrice:BigInt(await p.send('eth_gasPrice',[]))};
 const check = () => {if(q !== quote || Date.now()-q.createdAt>45000) throw Error('Refresh the quote and review the current price.');};
 check();
 if (!q.buying) {
  const token = new E.Contract(mintBase,ERC,signer);
  if(await token.allowance(owner,nativeMintRouter)<raw){
   check();
   const approval=await token.approve(nativeMintRouter,raw,fees);
   showTx(approval.hash,'Approval');await approval.wait();await loadQuote();
   msg('Approval confirmed. Review the current quote.');return;
  }
 }
 const deadline=Math.floor(Date.now()/1000)+180;
 const method=q.buying?router.swapExactETHForTokens:router.swapExactTokensForETH;
 const args=q.buying?[minimum,q.path,owner,deadline,{...fees,value:raw}]:[raw,minimum,q.path,owner,deadline,fees];
 await method.staticCall(...args);check();
 const pendingStat=localSwapIntent('mintme',await method.populateTransaction(...args));const tx=await method(...args);pendingStat.then(info=>reportExternalSwap(info,tx.hash,'mintme'));showTx(tx.hash,'Swap');await finishMintLeg(q,await tx.wait());
}

const bySwapAdapter='0xb1dfa444e909a96e96025e03ae9812af6f6a87c5';
const bySwapVenue='0x7CdB062CF80D65A569CCDA7B997100AAc3fcfcf1';
const bySwapABI=['function swap((address input,address output,uint256 amount,uint256 minimum,uint256 deadline),bytes) payable returns(uint256)'];
async function bySwapQuote(pay,receive,quantity,bps){
 const poolsABI=new E.Interface(['function getPoolsDetailed() view returns(address[],uint256[],uint256[],uint256[])']);
 const call={to:bySwapVenue,data:poolsABI.encodeFunctionData('getPoolsDetailed')};
 let encoded;
 try{
  if(!window.ethereum || BigInt(await window.ethereum.request({method:'eth_chainId'}))!==24734n)throw Error();
  encoded=await window.ethereum.request({method:'eth_call',params:[call,'latest']});
 }catch{
  encoded=await mintProvider().call(call);
 }
 const [tokens,assets,coins]=poolsABI.decodeFunctionResult('getPoolsDetailed',encoded);
 const raw=E.parseUnits(quantity,pay.decimals);
 function leg(address,value,buy){
  const i=tokens.findIndex(t=>t.toLowerCase()===address.toLowerCase());
  if(i<0||!assets[i]||!coins[i])throw Error('No BySwap liquidity.');
  const net=value*99n/100n;
  return buy?assets[i]*net/(coins[i]+net):coins[i]*net/(assets[i]+net);
 }
 let out=raw;
 if(pay.address!=='native')out=leg(pay.address,out,false);
 if(receive.address!=='native')out=leg(receive.address,out,true);
 const minimum=out*(10000n-BigInt(bps))/10000n;
 if(raw<=0n||minimum<=0n)throw Error('BySwap amount too small.');
 return {kind:'byswap',router:bySwapAdapter,routerName:'BySwap',amountInRaw:String(raw),minimumOutRaw:String(minimum),amountOut:E.formatUnits(out,receive.decimals),minimumOut:E.formatUnits(minimum,receive.decimals),createdAt:Date.now(),priceImpact:null};
}
async function viaBaseQuote(pay,receive,quantity,bps){
 const buying=pay.address==='native',raw=E.parseUnits(quantity,pay.decimals);
 const provider=window.ethereum && BigInt(await window.ethereum.request({method:'eth_chainId'}).catch(()=>0))===24734n?new E.BrowserProvider(window.ethereum):mintProvider();
 const v2=new E.Contract(nativeMintRouter,nativeMintAbi,provider);
 const market=new E.Contract(mintRouter,mintAbi,provider);
 const path=buying?[wrappedMint,mintBase]:[pay.address,mintBase];
 const first=buying?(await v2.getAmountsOut(raw,path))[1]:await market.swapPreview(...path,raw);
 const out=buying?await market.swapPreview(mintBase,receive.address,first):(await v2.getAmountsOut(first,[mintBase,wrappedMint]))[1];
 const factor=10000n-BigInt(bps),firstMin=first*factor/10000n;
 if(firstMin<=0n||out<=0n)throw Error('Insufficient liquidity via 1000X.');
 const atomicAddress='0x186bd1c16c6af873549ba45b5ad3e6f39422f46b';
 const runtime=await provider.getCode(atomicAddress).catch(()=>null);
 const minimum=out*factor/10000n;
 if(runtime && minimum>0n && E.keccak256(runtime)==='0xa6d423cfc19387e990693211fe10a95b9c57779ce86ea4268cb29dcf7bdb9761'){
  return {kind:'mintme-atomic',router:atomicAddress,routerName:pay.symbol+' → 1000X → '+receive.symbol+' · 1 swap',
   buying,asset:buying?receive.address:pay.address,amountInRaw:String(raw),minimumOutRaw:String(minimum),
   minimumOut:E.formatUnits(minimum,receive.decimals),amountOut:E.formatUnits(out,receive.decimals),priceImpact:null,createdAt:Date.now()};
 }
 // Each trade is reviewed separately; the final output can change between confirmations.
 return {kind:'mintme-via-base',buying,path,routerName:pay.symbol+' → 1000X → '+receive.symbol+' · 2 separate swaps',
 amountInRaw:String(raw),firstMinimum:String(firstMin),minimumOutRaw:String(out*factor/10000n),minimumOut:'—',
 amountOut:E.formatUnits(out,receive.decimals),priceImpact:null,createdAt:Date.now(),target:receive,payer:account};
}
async function finishMintLeg(q,receipt){
 if(receipt.status!==1)throw Error('MintMe swap failed.');
 if(q.kind==='mintme-via-base'){
  const iface=new E.Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);
  let received=0n;
  for(const log of receipt.logs){
   if(log.address.toLowerCase()!==mintBase)continue;
   try{const event=iface.parseLog(log);if(event.args.to.toLowerCase()===q.payer.toLowerCase())received+=event.args.value;if(event.args.from.toLowerCase()===q.payer.toLowerCase())received-=event.args.value;}catch{}
  }
  if(received<=0n||networkKey!=='mintme'||account?.toLowerCase()!==q.payer.toLowerCase())throw Error('First trade confirmed. Check your 1000X balance before continuing.');
  input=mintCatalog[0];output=q.target;amountMode='token';$('amount').value=E.formatUnits(received,input.decimals);
  draw();invalidate();msg('1000X received. Review and confirm the second swap.');await balances(true);return;
 }
 $('amount').value='';invalidate();await balances(true);msg('Swap confirmed.');
}
async function bestMintMeQuote(launch){
 const wrapper='0x76c1bce2316b2ebaacc74ccce9368d5fbff43746';
 const addresses=[input.address.toLowerCase(),output.address.toLowerCase()];
 if(addresses.includes('native') && addresses.includes(wrapper)){
  if(config.wrapped?.toLowerCase()!==wrapper || config.nativeToken)throw Error('MintMe wrapper configuration mismatch.');
  const raw=E.parseUnits(amount(),18);
  if(raw<=0n)throw Error('Enter a positive amount.');
  const value=E.formatUnits(raw,18);
  return {kind:'wrap',routerName:'Wrapped MINTME',amountInRaw:String(raw),minimumOutRaw:String(raw),amountOut:value,minimumOut:value,priceImpact:0,createdAt:Date.now()};
 }
 const standalone=standaloneMint(networkKey);
 const decimals=output.decimals;
 const protocol=$('protocol').value;
 const body={adapterVersion:1,input:input.address,output:output.address,amount:amount(),protocol,slippageBps:Number($('slippage').value)};
 const quotes=standalone?[mintQuote()]:[api('quote',body)];
 if(protocol==='auto' && [input,output].some(t=>t.address==='native') && ![input,output].some(t=>t.address.toLowerCase()===mintBase))quotes.push(viaBaseQuote(input,output,amount(),body.slippageBps));
 if(protocol==='auto')quotes.push(bySwapQuote(input,output,amount(),body.slippageBps));
 if(!standalone&&(launch||networks.some(n=>n.key==='mintme'&&n.unified)&&account))quotes.push(unifiedOrLegacyQuote(launch));
 const base=mintCatalog[0].address.toLowerCase();
 if(!standalone&&[input,output].some(t=>t.address.toLowerCase()===base)&&(protocol==='auto'||protocol==='v2'&&[input,output].some(t=>t.address==='native')))quotes.push(mintQuote());
 const results=await Promise.allSettled(quotes);
 const usable=results.filter(r=>r.status==='fulfilled'&&r.value?.amountOut).map(r=>r.value);
 if(!usable.length)throw results[0].reason||Error('No MintMe route has liquidity for this pair.');
 return usable.reduce((best,q)=>E.parseUnits(String(q.amountOut),decimals)>E.parseUnits(String(best.amountOut),decimals)?q:best);
}
async function mintQuote(){
 const pay=input,receive=output;
 if(pay.address==="native"||receive.address==="native")return nativeMintQuote(pay,receive);
 if (![pay.address,receive.address].some(a=>a.toLowerCase()===mintCatalog[0].address.toLowerCase())||[pay,receive].some(t=>t.address==='native'))throw Error('Choose 1000X and a listed token. MINTME pays network gas.');
 const raw=E.parseUnits(amount(),pay.decimals),bps=BigInt($('slippage').value);
 const market=new E.Contract(mintRouter,mintAbi,mintProvider());
 const out=await market.swapPreview(pay.address,receive.address,raw),minimum=out*(10000n-bps)/10000n;
 if(raw<=0n||minimum<=0n)throw Error('No executable 1000x quote.');
 return {kind:'mintme-market',router:mintRouter,routerName:'1000x',path:[pay.address,receive.address],amountInRaw:String(raw),minimumOutRaw:String(minimum),amountOut:E.formatUnits(out,receive.decimals),minimumOut:E.formatUnits(minimum,receive.decimals),priceImpact:null,createdAt:Date.now()};
}
async function mintExecute(q,p,signer){
 if(BigInt(await p.send('eth_chainId',[]))!==24734n||E.keccak256(await p.getCode(mintRouter))!=='0x48cff3d1e669dc55284cc716541ae33cf8764a6b26a8e453e2e6f44ef6b3fa68')throw Error('MintMe market verification failed.');
 const market=new E.Contract(mintRouter,mintAbi,signer),token=new E.Contract(q.path[0],ERC,signer);
 if((await market.getBaseToken()).toLowerCase()!==mintCatalog[0].address.toLowerCase())throw Error('Unexpected base token.');
 const fees={type:0,gasPrice:BigInt(await p.send('eth_gasPrice',[]))},raw=BigInt(q.amountInRaw);
 if(q!==quote||Date.now()-q.createdAt>45000)throw Error('Refresh the quote and try again.');
 if(await token.allowance(await signer.getAddress(),mintRouter)<raw){
  const approval=await token.approve(mintRouter,raw,fees);showTx(approval.hash,'Approval');await approval.wait();await loadQuote();msg('Approval confirmed. Review the current quote.');return;
 }
 const args=[...q.path,raw,BigInt(q.firstMinimum??q.minimumOutRaw)];
 await market.swap.staticCall(...args,fees);
 const pendingStat=localSwapIntent('mintme',await market.swap.populateTransaction(...args,fees));const tx=await market.swap(...args,fees);pendingStat.then(info=>reportExternalSwap(info,tx.hash,'mintme'));showTx(tx.hash,'Swap');await finishMintLeg(q,await tx.wait());
}

const api=async(path,body,chain=networkKey)=>{
 if(path==='quote'&&body&&account)body={...body,owner:account};
 if(standaloneMint(chain)){
  if(path==='config')return {...mintNetwork,tokens:[{address:'native',symbol:'MINTME',name:mintNetwork.name,decimals:18,logo:mintNetwork.logo},...mintCatalog.map(t=>({...t}))],routers:[mintRouter]};
  if(path.startsWith('balance/')){
   const [,address,owner]=path.split('?')[0].split('/'),provider=mintProvider();
   const raw=address==='native'?await provider.getBalance(owner):await new E.Contract(address,['function balanceOf(address) view returns(uint256)'],provider).balanceOf(owner);
   return {balanceRaw:String(raw)};
  }
  if(path.startsWith('token/')&&E.isAddress(path.slice(6))){
   const address=E.getAddress(path.slice(6)),c=new E.Contract(address,['function symbol() view returns(string)','function decimals() view returns(uint8)'],mintProvider());
   const [symbol,decimals]=await Promise.all([c.symbol(),c.decimals()]);return {address,symbol,name:symbol,decimals:Number(decimals)};
  }
 }
const r=await fetch('/api/network/'+chain+'/'+path,{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)}),data=await r.json().catch(()=>({error:'Service temporarily unavailable. Please retry.'}));if(!r.ok)throw Error(data.error||'Service unavailable');
 if(chain==='mintme'&&path==='config'&&Array.isArray(data.tokens)){
 const known=new Set(data.tokens.map(t=>t.address.toLowerCase()));data.tokens.push(...mintCatalog.filter(t=>!known.has(t.address.toLowerCase())));
 }
 return data;};
const msg=s=>$('status').textContent=s,amount=()=>tokenAmount();

function balanceKey(chain,owner,token){return chain+':'+(chain==='solana'?owner:owner.toLowerCase())+':'+(chain==='solana'?token:token.toLowerCase());}
let amountMode='token',receiveMode='token',priceEpoch=0;const usdPrices=new Map(),pricePending=new Map(),walletBalances=new Map();
const usdFormat=n=>Number(n).toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:Math.abs(Number(n))<0.01?6:2});
function priceKey(t){return networkKey+':'+t.address.toLowerCase();}
function tokenPrice(t){const p=usdPrices.get(priceKey(t));return p&&Date.now()-p.time<120000?p.value:null;}
function tokenAmount(){const value=$('amount').value.trim().replace(',','.');if(amountMode==='token'||!value)return value;const price=tokenPrice(input);if(!price||!/^\d{1,24}(?:\.\d{0,18})?$/.test(value))return '';try{const raw=E.parseUnits(value,18)*10n**BigInt(input.decimals)/E.parseUnits(price.toFixed(18),18);return raw>0n?E.formatUnits(raw,input.decimals):'';}catch{return '';}}
function updateAmountValues(){
 const pi=input&&tokenPrice(input),po=output&&tokenPrice(output),raw=tokenAmount();
 $('amount-mode').checked=amountMode==='token';$('amount-mode-label').textContent=amountMode==='token'?'Token':'USD';$('amount-mode').disabled=busy||(!pi&&amountMode==='token');
 $('amount').placeholder=amountMode==='usd'?'0.00 USD':'0.0';$('amount').setAttribute('aria-label',amountMode==='usd'?'US dollar value to swap':'Token amount to swap');
 $('input-usd').textContent=pi?(amountMode==='usd'?(raw?fmt(raw)+' '+input.symbol:'Enter a USD value'):(raw?'≈ '+usdFormat(Number(raw)*pi):'')):'USD price unavailable';
 $('output-usd').textContent=po&&quote?'≈ '+usdFormat(Number(quote.amountOut)*po):po?'':'USD price unavailable';
 $('receive-mode').checked=receiveMode==='token';$('receive-mode-label').textContent=receiveMode==='token'?'Token':'USD';$('receive-mode').disabled=busy||(!po&&receiveMode==='token');
 for(const [side,t]of [['input',input],['output',output]]){if(!t)continue;const balance=account&&walletBalances.get(balanceKey(networkKey,account,t.address)),price=tokenPrice(t);if(balance!==undefined&&balance!==false&&balance!=='')$(side+'-balance').textContent='Balance: '+fmt(balance)+' '+t.symbol+(price?' ≈ '+usdFormat(Number(balance)*price):'');}
 if(quote){$('output-amount').textContent=receiveMode==='usd'&&po?usdFormat(Number(quote.amountOut)*po):fmt(quote.amountOut);if(receiveMode==='usd'&&po)$('output-usd').textContent=fmt(quote.amountOut)+' '+output.symbol;}
}
async function loadPrice(t){if(!t||t.address==='wcook-unavailable')return;const chain=networkKey,k=priceKey(t);if(tokenPrice(t)||pricePending.has(k))return pricePending.get(k);const task=(async()=>{try{
 const n=networks.find(n=>n.key===chain),native=t.address==='native'||t.address.toLowerCase()===String(config.wrapped||n?.wrapped||'').toLowerCase();
 const path=native?'native-market/'+chain:'token/'+chain+'/'+t.address+'/market';
 const r=await fetch('/api/cookdex/api/public/'+path,{signal:AbortSignal.timeout(15000)}),j=await r.json(),m=native?j.market:j,v=Number(m?.priceUsd);
 if(!r.ok||!j.success||m?.stale||m?.unavailable||!Number.isFinite(v)||v<=0||!m.updatedAt||Date.now()/1000-Number(m.updatedAt)>120)return;
 usdPrices.set(k,{value:v,time:Date.now()});
 }catch{}finally{pricePending.delete(k);if(networkKey===chain){updateAmountValues();if(amountMode==='usd')invalidate();}}})();pricePending.set(k,task);return task;}
function refreshPrices(){if(!input||!output)return;updateAmountValues();loadPrice(input);loadPrice(output);}
function savedTokenKey(){return 'cookswap:tokens:'+networkKey;}
function rememberToken(t){try{const saved=JSON.parse(localStorage.getItem(savedTokenKey())||'[]').filter(x=>x.address?.toLowerCase()!==t.address.toLowerCase());saved.unshift({address:t.address,symbol:t.symbol,name:t.name,decimals:t.decimals,logo:t.logo||null});localStorage.setItem(savedTokenKey(),JSON.stringify(saved.slice(0,50)));}catch{}}
function restoreTokens(){try{for(const t of JSON.parse(localStorage.getItem(savedTokenKey())||'[]').slice(0,50)){if(!(networkKey==='solana'?/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t.address):E.isAddress(t.address))||!Number.isInteger(t.decimals)||t.decimals<0||t.decimals>36||typeof t.symbol!=='string')continue;if(!tokens.some(x=>x.address.toLowerCase()===t.address.toLowerCase()))tokens.push(t);}}catch{}}
const EASY_LAUNCH_CONFIG={base:{router:'0x6303bfbc668ce916c7c9b40d6b67889d28a6cf4c',factory:'0xa3645d0d1869ec4a938076589ebe0047e2427ba4',version:2},cookchain:{router:'0x08caa3c1ec846099f36a046e06ab30968276164f',factory:'0x8ce5d09516b56744a0023cefca24e543ed4db1e8',version:2},bsc:{router:'0xa2a754d2f38a7ff4ba2e06049ad5ed7f684e0a7c',factory:'0x6f327af07d24c7a5b2c256122c7c1d2170b1ba87',version:3},robinhood:{router:'0x016ba57bac7b1e1f9d9f61c27d2d2e54f02a7035',factory:'0xcf179b57d9743f40f7e4e2e0cde34e796e02ce28',version:3},sonic:{router:'0xedf36e8ad12f88d159aa8abac7783910a2981d64',factory:'0xcb902d115b95e18b8f72bf339145e0fc7afd1e1c',version:3},avalanche:{router:'0x9fbfea94dcb78a0f20a09755dcd673ad5f5a2999',factory:'0x9256d90dcbc64d0bd7cd1662a9135639b2a638f7',version:2}};
let presales=[],presalesChain='',presalesAt=0;
async function refreshPresales(){const chain=networkKey;if(chain==='solana'){presales=[];return;}if(presalesChain===chain&&Date.now()-presalesAt<30000)return;const r=await fetch('/api/cookdex/api/public/unified-markets?chain='+chain+'&category=presales',{signal:AbortSignal.timeout(20000)}),j=await r.json();if(!r.ok||!j.success)throw Error('Presale discovery temporarily unavailable.');if(chain!==networkKey)return;presales=(j.items||[]).filter(p=>p.chain===chain&&E.isAddress(p.token)&&E.isAddress(p.campaign));presalesChain=chain;presalesAt=Date.now();for(const p of presales)if(!tokens.some(t=>t.address.toLowerCase()===p.token.toLowerCase()))tokens.push({address:p.token,name:p.name,symbol:p.symbol,decimals:p.decimals,logo:catalogLogo(p.logoURI)});if($('tokens').open)list();}
let launchesFetchedAt=0;
const launchesRefreshPending=new Map();
async function refreshLaunches(){const chain=networkKey;if(chain==='solana'||Date.now()-launchesFetchedAt<30000)return;if(launchesRefreshPending.has(chain))return launchesRefreshPending.get(chain);const job=(async()=>{const rows=[];for(let page=1;page<=20;page++){const r=await fetch('/api/cookdex/api/public/meme-easy-launch?chain='+chain+'&page='+page,{signal:AbortSignal.timeout(20000)}),j=await r.json();if(!r.ok||!j.success)throw Error('Launch discovery temporarily unavailable');rows.push(...(j.items||[]));if(page>=Number(j.pages||1))break;}if(networkKey!==chain)return;launches=rows.filter(l=>l.chain===chain&&E.isAddress(l.token)&&E.isAddress(l.curve));for(const l of launches){const pinned=EASY_LAUNCH_CONFIG[chain];if(pinned&&l.factory?.toLowerCase()===pinned.factory&&l.tradeRouter?.toLowerCase()!==pinned.router)throw Error('Unexpected EasyLaunch router for the configured factory');}launchesFetchedAt=Date.now();if($('tokens').open)list();})();launchesRefreshPending.set(chain,job);try{return await job;}finally{if(launchesRefreshPending.get(chain)===job)launchesRefreshPending.delete(chain);}}

const short=a=>a==='native'?'Native '+(config?.tokens?.[0]?.symbol||'coin'):a.slice(0,6)+'…'+a.slice(-4);
const fmt=n=>{const v=Number(n);return v===0?'0':v<.000001?String(n):v.toLocaleString('en-US',{maximumSignificantDigits:9});};
const canonicalCookchainLogos={"0xb1638b89dbec8af45d0ded8a203a744c19c53fc5":"https://cookdex.net/static/icons/web/bone-shibarium.webp","0xcfeb4dbb2e7aacb97ba0e422ec6cd9971918b647":"https://cookdex.net/static/unified-deployment-workflow/chain-logos/xlayer-chain-20261108.webp","0x751bef841f5be578da5297f0f42366a23d714b17":"https://cookdex.net/static/unified-deployment-workflow/chain-logos/xdc-chain-20261108.webp","0x9d1e50c2628733c0fca8c3ff2b63cad9051dafab":"https://cookdex.net/static/unified-deployment-workflow/chain-logos/xrplevm-token-20261108.webp","0x399ba8d30ca37f76a2a229e69bc43fb35ee0944f":"/token-whype-cookchain.webp","0xc3abc5ce81a28bcd2daa3d8534ec76dc6b2bb220":"/token-bad-cookchain.png","0x199533ca90db3164ff9165ea86839e1f10a17cd0":"/token-doge-cookchain.png","0x693984b6c3c5fdb68d96f31e916c4ad15e4ed461":"/token-wklay-cookchain.webp","0xa401cddd8534fa38557919bf24904af112493b35":"/cusd-logo.png"};
function wrappedLogo(t){const canonical=canonicalCookchainLogos[String(t.address).toLowerCase()];if(canonical)return canonical;const symbol=String(t.symbol||'').toLowerCase(),assets={wcook:'wcook',weth:'weth',wbnb:'bnb'},chains={wavax:'avalanche',ws:'sonic',wsonic:'sonic',wpol:'polygon',wmatic:'polygon',wmon:'monad',wftm:'fantom'};return assets[symbol]?'/assets/'+assets[symbol]+'.webp':chains[symbol]?'https://cookdex.net/media/chains/'+chains[symbol]+'.webp':null;}
function icon(t){
  if (networkKey === 'shibarium' && ['native','0xc76f4c819d820369fb2d7c1531ab3bb18e6fe8d8'].includes(String(t.address).toLowerCase())) {
    t.logo = 'https://cookdex.net/static/icons/web/bone-shibarium.webp';
  }
  if(networkKey==='stable'&&['native','0x779ded0c9e1022225f8e0630b35a9b54be713736'].includes(String(t.address).toLowerCase()))t.logo='https://cookdex.net/static/icons/usdt0-stable.png';if(networkKey==='solana'&&t.address==='native'&&!t.logo){const n=networks.find(n=>n.key==='solana');if(n?.logo)t.logo=new URL(n.logo,'https://cookdex.net').href;}if(networkKey==='solana'&&t.address!=='native'&&(!t.logo||/token-default|default\./.test(t.logo))){const mark=document.createElement('span');mark.className='solana-token-avatar';mark.textContent=String(t.symbol||'?').slice(0,1).toUpperCase();mark.style.cssText='display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:#dce9d6;color:#183a30;font-weight:700;flex-shrink:0';return mark;}const img=document.createElement('img');img.src=canonicalCookchainLogos[String(t.address).toLowerCase()]||t.logo||wrappedLogo(t)||'/assets/token-default.webp';img.alt='';img.onerror=()=>{img.onerror=null;img.src='/assets/token-default.webp';};return img;}
const alternateSwapChains=new Set(["ethereum", "solana"]);
function chainMenuSections(rows){const cookchain=rows.find(n=>n.key==='cookchain'),others=rows.filter(n=>n.key!=='cookchain');return {cookchain,unified:others.filter(n=>!alternateSwapChains.has(n.key)),alternate:others.filter(n=>alternateSwapChains.has(n.key))};}
function drawChainPicker(){const trigger=$('chain-picker'),list=$('chain-list');if(!trigger||!list)return;
 const current=networks.find(n=>n.key===networkKey),label=n=>n?.key==='cookchain'?'Cookchain V5 Unified':n?.name||networkKey;const logo=n=>{const src=n?.key==='cookchain'?'/assets/cookchain-pastel-circle-20261026.png':n?.logo;if(!src)return document.createTextNode('');const img=document.createElement('img');if(n?.key==='cookchain')img.className='cookchain-network-logo';img.src=new URL(src,n?.key==='cookchain'?location.origin:'https://cookdex.net').href;img.alt='';img.width=24;img.height=24;img.onerror=()=>img.hidden=true;return img;};
 const name=document.createElement('span');name.className='chain-picker-name';name.textContent=label(current);trigger.title=name.textContent;trigger.setAttribute('aria-label','Switch network: '+name.textContent);trigger.disabled=busy;
 const focusedKey=list.contains(document.activeElement)?document.activeElement.dataset.chain:null,parts=chainMenuSections(networks),items=[];
 const button=n=>{const b=document.createElement('button');b.type='button';b.dataset.chain=n.key;b.setAttribute('role','menuitem');if(n.key===networkKey)b.setAttribute('aria-current','page');b.disabled=busy;b.replaceChildren(logo(n),document.createTextNode(label(n)));b.onclick=()=>{if(busy)return;list.hidden=true;trigger.setAttribute('aria-expanded','false');$('chain-select').value=n.key;$('chain-select').dispatchEvent(new Event('change'));};return b;};
 const divider=()=>{const hr=document.createElement('hr');hr.className='chain-group-divider';hr.setAttribute('role','separator');items.push(hr);};
 const heading=text=>{const h=document.createElement('div');h.className='chain-group-heading';h.textContent=text;h.setAttribute('role','presentation');items.push(h);};
 if(parts.cookchain)items.push(button(parts.cookchain));
 if(parts.unified.length){divider();heading('Unified chains');items.push(...parts.unified.map(button));}
 if(parts.alternate.length){divider();heading('Alternate swap');items.push(...parts.alternate.map(button));}
 list.replaceChildren(...items);if(focusedKey&&!list.hidden)Array.from(list.querySelectorAll('button')).find(b=>b.dataset.chain===focusedKey)?.focus();
 if(!trigger.dataset.bound){trigger.dataset.bound='1';trigger.onclick=()=>{if(busy)return;list.hidden=!list.hidden;trigger.setAttribute('aria-expanded',String(!list.hidden));if(!list.hidden){list.querySelector('button')?.focus();}};document.addEventListener('click',e=>{if(!e.target.closest('.chain-picker-wrap')){list.hidden=true;trigger.setAttribute('aria-expanded','false');}});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!list.hidden){list.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.focus();}});}
}
function drawChainLogo(){drawChainPicker();window.refreshOrbits?.(networks,networkKey);const n=networks.find(n=>n.key===networkKey),img=$('selected-chain-logo');img.classList.toggle('cookchain-network-logo',networkKey==='cookchain');img.alt=(n?.name||networkKey)+' logo';img.title=n?.name||networkKey;const src=n?.key==='cookchain'?'/assets/cookchain-pastel-circle-20261026.png':n?.logo;img.hidden=!src;if(src){const url=new URL(src,n?.key==='cookchain'?location.origin:'https://cookdex.net');img.src=url.href;}}
function swapTokenLabel(t){
  if(networkKey!=='stable')return t.symbol;
  if(t.address==='native')return t.symbol+' (Gas)';
  if(t.address.toLowerCase()==='0x779ded0c9e1022225f8e0630b35a9b54be713736')return 'USDT0 (ERC20)';
  return t.symbol;
}
function draw(){window.dispatchEvent(new CustomEvent('cookswap:selection',{detail:{chain:networkKey,input:input?{address:input.address,symbol:input.symbol}:null,output:output?{address:output.address,symbol:output.symbol}:null,wrapped:config?.wrapped,nativeToken:config?.nativeToken}}));drawChainLogo();drawWrapTools();for(const [side,t]of [['input',input],['output',output]]){$(side+'-token').replaceChildren(icon(t),document.createTextNode(swapTokenLabel(t)+' ⌄'));}balances();refreshPrices();}
async function balances(force=false){if(!account)return;const snap=account,chainSnap=networkKey;for(const [side,t]of [['input',input],['output',output]]){if(t.address==='wcook-unavailable')continue;try{const d=await api('balance/'+t.address+'/'+snap+(force?'?refresh=1':''),undefined,chainSnap);if(chainSnap===networkKey&&snap===account&&(side==='input'?input:output).address===t.address){$(side+'-balance').title=(d.balanceStale?'Last known balance. ':'')+(d.balanceCheckedAt?'Checked '+new Date(d.balanceCheckedAt).toLocaleTimeString('en-US'):'');walletBalances.set(balanceKey(chainSnap,snap,t.address),E.formatUnits(d.balanceRaw,t.decimals));updateAmountValues();if(side==='input')window.cookAmountSlider?.acceptBalance(chainSnap,snap,t.address,t.decimals,d.balanceRaw);window.cookAmountSlider?.update();}}catch{if(chainSnap===networkKey&&snap===account&&(side==='input'?input:output).address===t.address){const cached=walletBalances.get(balanceKey(chainSnap,snap,t.address));if(cached!==undefined){$(side+'-balance').textContent='Last known balance: '+fmt(cached)+' '+t.symbol;}else $(side+'-balance').textContent='Balance unavailable';}}}}
function button(){window.cookAntiScam?.setBusy(busy||protectionChecking);$('wallet-mode').disabled=busy;$('launch-login').disabled=busy;$('launch-register').disabled=busy;window.cookAmountSlider?.update();window.cookLimitOrders?.update();drawWrapTools();for(const id of ['chain-select','chain-picker','input-token','output-token','amount','reverse','max','protocol','slippage','connect','copy-link'])$(id).disabled=busy;$('protocol').disabled=busy||networkKey==='solana';$('slippage').disabled=busy;$('limit-tab').disabled=busy||window.cookLaunchAccount?.active();const b=$('swap');b.disabled=busy||protectionChecking||(!quote&&(networkKey!=='solana'||!!account))||(quote?.priceImpact>5&&!$('accept-impact').checked);b.textContent=protectionChecking?'Checking receiving token...':busy?(config?.key!==networkKey?'Loading network…':'Waiting for wallet…'):!amount()?'Enter an amount':!account?'Connect wallet':!quote?'No quote':quote.allocationOnly?'Contribute to presale':quote.kind==='wrap'?(input.address==='native'?'Wrap '+input.symbol:'Unwrap '+input.symbol):'Swap';}
function invalidate(){quoteRetryCount=0;seq++;quote=null;$('quote-info').hidden=true;$('impact-confirm').hidden=true;$('accept-impact').checked=false;$('output-amount').textContent='0.0';button();clearTimeout(timer);if(amount()&&!window.cookLimitOrders?.active())timer=setTimeout(loadQuote,400);else msg(amountMode==='usd'&&!tokenPrice(input)?'USD price unavailable. Switch to token amount.':'Choose your tokens and enter an amount.');updateAmountValues();}
function quoteRouteLabel(q){
 const dex=q.routerName||(typeof q.router==='string'&&!/^0x[0-9a-f]{40}$/i.test(q.router)?q.router:'')||((q.protocolKind||q.kind)==='wrap'?'Wrap / unwrap':'Configured pool');
 const path=(q.path||[]).map((a,i,list)=>i===0?input.symbol:i===list.length-1?output.symbol:(tokens.find(t=>t.address.toLowerCase()===String(a).toLowerCase())?.symbol||short(a)));
 return 'CookSwap via '+dex+(path.length?' \u00b7 '+path.join(' \u2192 '):'');
}
function quotePoolFeeLabel(q){if(Array.isArray(q.fees)&&q.fees.length)return q.fees.map(f=>(Number(f)/10000).toLocaleString('en-US',{maximumFractionDigits:4})+'%').join(' â†’ ');if(['wrap','cusd-convert'].includes(q.protocolKind||q.kind))return '0%';return 'Included in quoted output';}
async function unifiedOrLegacyQuote(launch){
 if(launch&&account&&networkKey!=='solana')return launchQuote(launch);
 if(!account&&networkKey!=='solana'){await refreshPresales();if(presales.some(p=>p.token.toLowerCase()===output.address.toLowerCase()))throw Error('Connect your wallet to quote this presale.');if(launch)throw Error('Connect your wallet to quote this bonding curve.');return api('quote',{adapterVersion:1,input:input.address,output:output.address,amount:amount(),protocol:$('protocol').value,slippageBps:Number($('slippage').value)});}
 if(networkKey==='solana')return launch?await launchQuote(launch):await api('quote',{adapterVersion:1,input:input.address,output:output.address,amount:amount(),protocol:$('protocol').value,slippageBps:Number($('slippage').value)});
 const body={chain:networkKey,owner:account,input:input.address,output:output.address,amount:amount(),protocol:$('protocol').value,slippageBps:Number($('slippage').value)};
 const r=await fetch('/api/cookdex/api/public/unified-quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)}),j=await r.json();
 if(!r.ok||!j.success)throw Error(j.detail||j.error||j.message||'Unified quote unavailable.');
 if(j.quote)return {...j.quote,createdAt:Date.now(),priceImpact:j.quote.priceImpact??null};
 return launch?await launchQuote(launch):await api('quote',{...body,adapterVersion:1});
}
async function loadQuote(){if(window.cookLimitOrders?.active())return;const id=++seq;const previousQuote=quote;button();if(!previousQuote)msg('Finding the best route…');if(networkKey==='solana'&&!account){msg('Connect a Solana wallet to request a Jupiter quote.');button();return;}try{if(output.address==='wcook-unavailable'||input.address==='wcook-unavailable')throw Error('wCOOK is not deployed on this network. Choose another token or use the bridge.');const stableCook='0xbbdbb4b6496d88c8064637e5dfeD1Cdd238D9E56'.toLowerCase();
if(networkKey==='stable'&&[input.address,output.address].includes('native')&&[input.address,output.address].some(a=>a.toLowerCase()===stableCook))throw Error('This curve uses USDT0 (ERC20). Select it in the token picker; USDT0 (Gas) is a separate balance.');
if(networkKey==='stable'&&input.address.toLowerCase()==='0x779ded0c9e1022225f8e0630b35a9b54be713736'&&(amount().split('.')[1]||'').replace(/0+$/,'').length>6)throw Error('Enter a USDT0 (ERC20) amount with at most 6 decimal places.');
const discoveryChain=networkKey,discoveryInput=input.address,discoveryOutput=output.address;const matchesLaunch=l=>l.chain===discoveryChain&&[discoveryInput,discoveryOutput].some(a=>a.toLowerCase()===l.token.toLowerCase())&&String(l.state?.graduatedAt??0)==='0';const knownLaunch=launches.some(matchesLaunch);void refreshLaunches().then(()=>{if(!knownLaunch&&id===seq&&!quote&&launches.some(matchesLaunch))loadQuote();}).catch(()=>{});if(id!==seq)return;const launch=launches.find(l=>l.chain===networkKey&&[input.address,output.address].some(a=>a.toLowerCase()===l.token.toLowerCase())&&String(l.state?.graduatedAt??0)==='0');if(launch&&!account)throw Error('Connect your wallet to quote this bonding curve.');const conversion=cusdDirection();const q=conversion?cusdQuote(conversion):window.cookLaunchAccount?.active()?await window.cookLaunchAccount.quote(networkKey,input,output,amount()):networkKey==='solana'?await solanaQuote():networkKey==='mintme'?await bestMintMeQuote(launch):await unifiedOrLegacyQuote(launch);if(id!==seq)return;quoteRetryCount=0;quote=q;$('output-amount').textContent=fmt(q.amountOut);updateAmountValues();$('quote-info').hidden=false;$('rate').textContent='1 '+input.symbol+' ≈ '+fmt(Number(q.amountOut)/Number(amount()))+' '+output.symbol;$('route').textContent=quoteRouteLabel(q);if($('pool-fee'))$('pool-fee').textContent=quotePoolFeeLabel(q);$('minimum').previousElementSibling.textContent=q.allocationOnly?'Allocation':'Minimum received';$('minimum').textContent=q.allocationOnly?'Indicative · claim after finalization':q.kind==='mintme-via-base'?E.formatUnits(q.firstMinimum,12)+' 1000X (first swap)':fmt(q.minimumOut)+' '+output.symbol;$('impact').textContent=q.priceImpactUnknown||q.priceImpact==null?'Unavailable':Number(q.priceImpact).toFixed(2)+'%';$('block').textContent=q.block?'#'+q.block:'CookSwap · live';$('impact-confirm').hidden=q.priceImpact<=5;msg(q.kind==='mintme-via-base'?'Two swaps. Confirm the first to receive 1000X, then review the new price and confirm the second.':q.allocationOnly?'Presale allocation estimate. Tokens are claimed after successful finalization; the final allocation may change.':q.kind==='internal'?'Quote ready. Internal wallet signs on the server. Your saved confirmation preference applies.':q.kind==='cusd-convert'?'Fixed 1:1 conversion. Network gas applies.':q.kind==='wrap'?input.symbol+' and '+output.symbol+' convert at 1:1.':q.priceImpact>5?'This swap moves the pool price significantly. Review the minimum received.':networkKey==='solana'?'Jupiter quote includes the Cookdex 0.25% platform fee. Network gas and token-account rent may apply.':'Quote ready. Your wallet confirms each transaction.');button();}catch(e){if(id!==seq)return;const transient=/retry limit|timed? out|timeout|temporar|fetch|network|429|503|502/i.test(e.message||'');if(transient&&quoteRetryCount<2){quoteRetryCount++;clearTimeout(timer);timer=setTimeout(()=>{if(id===seq&&!busy&&amount())loadQuote();},3000);}if(previousQuote){quote=previousQuote;msg('Quote update unavailable. Last quote remains displayed; a fresh quote is required before an expired quote can be executed.');}else msg(e.message);button();}}

const cookdexLogoChecked=new Map(),cookdexUpdated=new Map(),cookdexUpdatedPending=new Map();
async function updatedLogoCatalog(chain,extra){const addresses=[...new Set([...tokens.map(t=>t.address),extra].filter(a=>/^0x[0-9a-f]{40}$/i.test(a)).map(a=>a.toLowerCase()))].sort().slice(0,100);const key=chain+':'+addresses.join(',');const old=cookdexUpdated.get(key);if(old&&Date.now()-old.at<60000)return old.rows;if(cookdexUpdatedPending.has(key))return cookdexUpdatedPending.get(key);const task=(async()=>{const r=await fetch('/api/cookdex/api/public/token-logos?chain='+encodeURIComponent(chain)+'&addresses='+encodeURIComponent(addresses.join(',')),{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Token logos unavailable');const d=await r.json(),rows=new Map((d.items||[]).map(row=>[row.address.toLowerCase(),row]));cookdexUpdated.set(key,{at:Date.now(),rows});return rows;})().finally(()=>cookdexUpdatedPending.delete(key));cookdexUpdatedPending.set(key,task);return task;}

async function cookdexLogo(t,chain=networkKey){if(chain==='solana')return;if(t.address==='native'||t.address==='wcook-unavailable')return;const key=chain+':'+t.address.toLowerCase();if(Date.now()-(cookdexLogoChecked.get(key)||0)<60000)return;try{const rows=await updatedLogoCatalog(chain,t.address),row=rows.get(t.address.toLowerCase());const candidate=row?.logoURI||row?.logoUrl||row?.logo;let logo=wrappedLogo(t)||'/assets/token-default.webp';if(candidate&&!/\/default\.|token-default/i.test(candidate)){const url=new URL(candidate,'https://cookdex.net');if(url.protocol==='https:')logo=url.href;}t.logo=logo;cookdexLogoChecked.set(key,Date.now());try{const saved=JSON.parse(localStorage.getItem('cookswap:tokens:'+chain)||'[]'),old=saved.find(x=>x.address?.toLowerCase()===t.address.toLowerCase());if(old){old.logo=logo;localStorage.setItem('cookswap:tokens:'+chain,JSON.stringify(saved));}}catch{}if(networkKey===chain){for(const [side,selected]of [['input',input],['output',output]])if(selected?.address.toLowerCase()===t.address.toLowerCase()){$(side+'-token').replaceChildren(icon(t),document.createTextNode(swapTokenLabel(t)+' ⌄'));}if($('tokens').open)list();}}catch{}}

async function refreshCookdexLogos(){const chain=networkKey,rows=tokens.slice(0,60);for(const t of rows){const logo=wrappedLogo(t);if(logo&&(!t.logo||t.logo.includes('/assets/')||t.logo.includes('/default.')))t.logo=logo;}for(let i=0;i<rows.length;i+=3){if(chain!==networkKey)return;await Promise.all(rows.slice(i,i+3).map(t=>cookdexLogo(t,chain)));}}


let pumpRows=[],pumpFetchedAt=0,pumpPending=null,tokenCategory='tokens',tokenCatalogLoading=false,tokenCatalogError='';
function curvePumpPercent(l){if(String(l.state?.graduatedAt??0)!=='0'||l.summary?.phase==='graduated')return null;try{if(l.state?.targetRealCook){const target=BigInt(l.state.targetRealCook),real=BigInt(l.state.realCook||0);if(target>0n)return Math.max(0,Math.min(100,Number(real*1000000n/target)/10000));}}catch{}const p=l.summary?.progress;return p!==null&&p!==undefined&&Number.isFinite(Number(p))?Math.max(0,Math.min(100,Number(p))):null;}
function pumpLabel(t){if(t.address==='native')return '';const l=launches.find(l=>l.chain===networkKey&&l.token.toLowerCase()===t.address.toLowerCase()),p=l?curvePumpPercent(l):pumpRows.find(p=>p.chain===networkKey&&p.tokenA.toLowerCase()===t.address.toLowerCase())?.launchProgress;if(p===null||p===undefined||!Number.isFinite(Number(p)))return '';const n=Math.max(0,Math.min(100,Number(p))),value=n>0&&n<0.01?'<0.01':String(Math.floor(n*100)/100);return 'Pump '+value+'%';}
let pumpChain='';
async function refreshPumpProgress(){const chain=networkKey;if(chain==='solana')return;if(pumpPending){await pumpPending;if(networkKey!==chain)return;}if(pumpChain===chain&&Date.now()-pumpFetchedAt<60000)return;pumpPending=(async()=>{try{const j=await api('system-curves',null,chain);if(networkKey!==chain)return;if(Array.isArray(j.items)){pumpRows=j.items.filter(p=>p.chain===chain&&p.isBondingCurve&&p.systemCurveId&&p.status==='active'&&E.isAddress(p.tokenA));pumpChain=chain;pumpFetchedAt=Date.now();}else throw Error('Curve discovery temporarily unavailable');}catch(e){tokenCatalogError='Curve discovery temporarily unavailable. Try reopening the selector.';}finally{pumpPending=null;if(networkKey===chain&&$('tokens').open)list();}})();return pumpPending;}


function tokenGroup(t){
 if(t.address==='native'||t.address==='wcook-unavailable')return 'tokens';
 const address=t.address.toLowerCase();
 if(presalesChain===networkKey&&presales.some(p=>p.token.toLowerCase()===address))return 'presales';
 if(launches.some(l=>l.chain===networkKey&&l.token.toLowerCase()===address))return 'launches';
 return pumpRows.some(p=>p.chain===networkKey&&p.tokenA.toLowerCase()===address)?'curves':'tokens';
}
function tokenProgress(t){
 const address=t.address.toLowerCase(),launch=launches.find(l=>l.chain===networkKey&&l.token.toLowerCase()===address);
 if(launch){if(String(launch.state?.graduatedAt??0)!=='0'||launch.summary?.phase==='graduated')return 100;return curvePumpPercent(launch);}
 const value=pumpRows.find(p=>p.chain===networkKey&&p.tokenA.toLowerCase()===address)?.launchProgress;
 return value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))?Math.max(0,Math.min(100,Number(value))):null;
}
function setTokenCategory(category){
 tokenCategory=['tokens','launches','curves','presales'].includes(category)?category:'tokens';
 for(const button of document.querySelectorAll('[data-token-category]')){const selected=button.dataset.tokenCategory===tokenCategory;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;}
 $('token-results').setAttribute('aria-labelledby','token-tab-'+tokenCategory);
 list();
}
function tokenVisible(t){return networkKey==='solana'||tokenGroup(t)!=='tokens'||listedTokenAddresses.has(t.address.toLowerCase());}
function list(){
 const term=$('token-search').value.trim().toLowerCase(),result=$('token-results');result.replaceChildren();
 if(tokenCatalogLoading){const note=document.createElement('p');note.className='token-category-empty';note.textContent='Loading token categories…';result.append(note);return;}
 for(const category of ['tokens','launches','curves','presales'])$('token-count-'+category).textContent=String(tokens.filter(t=>tokenVisible(t)&&tokenGroup(t)===category).length);
 const rows=tokens.filter(t=>tokenVisible(t)&&tokenGroup(t)===tokenCategory&&[t.name,t.symbol,t.address].join(' ').toLowerCase().includes(term));
 for(const t of rows){const b=document.createElement('button');b.className='token-item';const span=document.createElement('span'),strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=swapTokenLabel(t);const pump=pumpLabel(t);if(pump){const badge=document.createElement('span');badge.className='pump-badge';badge.textContent=pump;strong.append(' ',badge);}small.textContent=t.name+' · '+short(t.address);span.append(strong,small);
 if(tokenCategory==='presales'){const note=document.createElement('small');const sale=presales.find(p=>p.token.toLowerCase()===t.address.toLowerCase());note.textContent=sale?.status==='finalized'?'Presale finalized':sale?.status==='cancelled'?'Presale cancelled / failed':'Presale allocation · claim after finalization';span.append(note);}
 if(!['tokens','presales'].includes(tokenCategory)){const percent=tokenProgress(t),line=document.createElement('small');line.className='token-progress-label';line.textContent=percent===100?'Pool live · 100%':percent===null?'Progress unavailable':'Progress '+(percent>0&&percent<0.01?'<0.01':String(Math.floor(percent*100)/100))+'%';span.append(line);if(percent!==null){const progress=document.createElement('progress');progress.max=100;progress.value=percent;progress.setAttribute('aria-label','Progress to finish');span.append(progress);}}
 b.append(icon(t),span);b.onclick=()=>choose(t);result.append(b);}
 if(!rows.length){const note=document.createElement('p');note.className='token-category-empty';note.textContent=tokenCatalogError||'No '+({tokens:'tokens',launches:'EasyLaunches',curves:'curve pools',presales:'presales'}[tokenCategory])+' found on this chain'+(term?' for this search.':'.');result.append(note);}
 $('token-category-note').textContent=tokenCatalogError||({tokens:'Tokens with a known market on the selected chain. Native and base assets remain available. You can import another token by contract address.',launches:'EasyLaunch tokens, including launches with a live pool.',curves:'System-curve tokens on the selected chain.',presales:'All known presale tokens on this chain, including finalized and cancelled sales. Active contributions allocate tokens for a later claim.'}[tokenCategory]);
}

function choose(t){if(selecting==='input'){if(t.address===output.address)output=input;input=t;}else{if(t.address===input.address)input=output;output=t;}$('tokens').close();draw();invalidate();}
async function open(side){
 selecting=side;$('token-search').value='';$('token-search-status').textContent='';$('import-token').hidden=true;tokenCatalogLoading=true;tokenCatalogError='';setTokenCategory(tokenCategory);$('tokens').showModal();$('token-search').focus();refreshCookdexLogos();
 const chain=networkKey;try{await Promise.all([refreshPresales(),refreshLaunches(),networkKey==='solana'?Promise.resolve():refreshPumpProgress(),refreshUpdatedTokens()]);}catch{tokenCatalogError='Launch discovery temporarily unavailable. Try reopening the selector.';}finally{if(networkKey===chain){tokenCatalogLoading=false;if($('tokens').open)list();}}
}
async function search(){list();const id=++searchSeq,a=$('token-search').value.trim();imported=null;$('import-token').hidden=true;$('token-search-status').textContent='';if(!(networkKey==='solana'?/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a):/^0x[0-9a-f]{40}$/i.test(a))||tokens.some(t=>t.address.toLowerCase()===a.toLowerCase()))return;$('token-search-status').textContent='Reading token contract…';try{const t=await api('token/'+a);await cookdexLogo(t);if(id!==searchSeq)return;imported=t;rememberToken(t);$('token-search-status').textContent=t.name+' ('+t.symbol+') · '+t.decimals+' decimals · '+t.address;$('import-token').hidden=false;}catch(e){if(id===searchSeq)$('token-search-status').textContent=e.message;}}
async function connect(){if(window.cookLaunchAccount?.active())window.cookLaunchAccount.external();if(networkKey==='solana'){const selected=networkKey,selectedWallet=window.cookSolanaWallet.choice();const restored=await window.cookSolanaWallet.connect(config.rpc);if(networkKey!==selected||selectedWallet!==window.cookSolanaWallet.choice())return;account=restored;$('connect').textContent=short(account)+' · Disconnect';await balances();if(amount())await loadQuote();button();return;}const accounts=await window.cookWallet.request({method:'eth_requestAccounts'});account=E.getAddress(accounts[0]);$('connect').textContent=short(account)+' · Disconnect';await balances();button();}
async function wallet(){if(window.cookLaunchAccount?.active())throw Error('Use External wallet for limit orders and external signing.');await connect();try{if(BigInt(await window.cookWallet.request({method:'eth_chainId'}))!==BigInt(config.chainId))await window.cookWallet.request({method:'wallet_switchEthereumChain',params:[{chainId:E.toQuantity(config.chainId)}]});}catch(e){if(e.code!==4902)throw e;await window.cookWallet.request({method:'wallet_addEthereumChain',params:[{chainId:E.toQuantity(config.chainId),chainName:config.name,nativeCurrency:{name:config.tokens[0].symbol,symbol:config.tokens[0].symbol,decimals:18},rpcUrls:[config.rpc],blockExplorerUrls:[config.explorer]}]});await window.cookWallet.request({method:'wallet_switchEthereumChain',params:[{chainId:E.toQuantity(config.chainId)}]});}const selectedProvider=window.CookSwapProvider;if(!selectedProvider)throw Error('Connect your wallet first.');const p=new E.BrowserProvider(selectedProvider,'any');if(Number((await p.getNetwork()).chainId)!==config.chainId||(config.genesis&&(await p.getBlock(0)).hash!==config.genesis))throw Error('Wallet is connected to the wrong Cookchain.');const signer=await p.getSigner();if((await signer.getAddress()).toLowerCase()!==account.toLowerCase())throw Error('Wallet account changed.');return{p,signer};}
function transaction(q,owner){if(q.kind==='external-adapter')return window.CookProtocolTransactions.encode(E,q,config,owner);const raw=BigInt(q.amountInRaw),min=BigInt(q.minimumOutRaw),deadline=q.externalDeadline ?? Math.floor(Date.now()/1000)+600;
 if(q.kind==='mintme-atomic'){
  if(networkKey!=='mintme'||q.router!=='0x186bd1c16c6af873549ba45b5ad3e6f39422f46b')throw Error('Unexpected MintMe adapter.');
  const abi=new E.Interface(['function swap(address,bool,uint256,uint256,uint256) payable returns(uint256)']);
  return {to:q.router,data:abi.encodeFunctionData('swap',[q.asset,q.buying,raw,min,deadline]),value:q.buying?raw:0n};
 }
 if(q.kind==='byswap'){
  if(networkKey!=='mintme'||q.router!==bySwapAdapter)throw Error('Invalid BySwap route.');
  const native=input.address==='native';
  const trade=[native?E.ZeroAddress:input.address,output.address==='native'?E.ZeroAddress:output.address,raw,min,deadline];
  return {to:bySwapAdapter,data:new E.Interface(bySwapABI).encodeFunctionData('swap',[trade,'0x']),value:native?raw:0n};
 }
 if(q.kind==='wrap'){const i=new E.Interface(WRAP);return {to:config.wrapped,data:i.encodeFunctionData(input.address==='native'?'deposit':'withdraw',input.address==='native'?[]:[raw]),value:input.address==='native'&&!config.nativeToken?raw:0n};}
 const router=q.router;if(!router||!config.routers.some(r=>r.toLowerCase()===router.toLowerCase()))throw Error('Unexpected router.');
 if(q.kind==='v2'){const solid=q.solidlyRoutes,route=solid||q.path;if(solid){const source=config.externalSources?.find(x=>x.type==='solidly'&&x.router.toLowerCase()===router.toLowerCase());if(!source||(q.solidlyRouteFields===3)!==(source.routeFields===3)||solid.length!==q.path.length-1||solid.some((r,i)=>r.from.toLowerCase()!==q.path[i].toLowerCase()||r.to.toLowerCase()!==q.path[i+1].toLowerCase()||r.factory.toLowerCase()!==source.factory.toLowerCase()))throw Error('Solidly route identity mismatch.');}const i=new E.Interface(solid?V2.map(x=>x.replaceAll('address[]',q.solidlyRouteFields===3?'(address from,address to,bool stable)[]':'(address from,address to,bool stable,address factory)[]')):V2);if(input.address==='native'&&!config.nativeToken)return {to:router,data:i.encodeFunctionData('swapExactETHForTokensSupportingFeeOnTransferTokens',[min,route,owner,deadline]),value:raw};const native=output.address==='native'&&!config.nativeToken;return {to:router,data:i.encodeFunctionData(native?'swapExactTokensForETHSupportingFeeOnTransferTokens':'swapExactTokensForTokensSupportingFeeOnTransferTokens',[raw,min,route,owner,deadline]),value:0n};}
 const i=new E.Interface(q.routerProfile==='router02'?V3.map(f=>f.startsWith('function exactInput(')?'function exactInput((bytes path,address recipient,uint256 amountIn,uint256 amountOutMinimum)) payable returns(uint256)':f.startsWith('function multicall(')?'function multicall(uint256,bytes[]) payable returns(bytes[])':f):V3),path='0x'+q.path.map((a,n)=>a.slice(2).toLowerCase()+(n<q.fees.length?(q.tickSpacings||q.fees)[n].toString(16).padStart(6,'0'):'')).join(''),calls=[i.encodeFunctionData('exactInput',[q.routerProfile==='router02'?[path,output.address==='native'&&!config.nativeToken?router:owner,raw,min]:[path,output.address==='native'&&!config.nativeToken?router:owner,deadline,raw,min]])];if(output.address==='native'&&!config.nativeToken)calls.push(i.encodeFunctionData('unwrapWETH9',[min,owner]));if(input.address==='native'&&!config.nativeToken)calls.push(i.encodeFunctionData('refundETH'));return {to:router,data:i.encodeFunctionData('multicall',q.routerProfile==='router02'?[deadline,calls]:[calls]),value:input.address==='native'&&!config.nativeToken?raw:0n};
}
async function localSwapIntent(chain,req){
 try{
  const result=await fetch('/api/network/'+chain+'/swap-intent',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({from:account,to:req.to,data:req.data,value:String(req.value||0)}),signal:AbortSignal.timeout(5000)});
  if(result.ok)return await result.json();
 }catch{}
 return {};
}
async function trackedSend(signer,p,req,gas){
 const chain=networkKey,pending=localSwapIntent(chain,req);
 const tx=await send(signer,p,req,gas);
 pending.then(q=>reportExternalSwap(q,tx.hash,chain));
 return tx;
}
function reportExternalSwap(q, hash, chain) {
 if (!q.externalIntent || !hash) return;
 const body = JSON.stringify({ intent: q.externalIntent, txHash: hash });
 const submit = async () => {
  for (const delay of [0, 1500, 4000, 10000, 20000, 40000]) {
   if (delay) await new Promise(resolve => setTimeout(resolve, delay));
   try {
    const result = await fetch('/api/network/' + chain + '/external-receipt', {
     method:'POST', headers:{'Content-Type':'application/json'}, body,
     keepalive:true, signal:AbortSignal.timeout(16000)
    });
    if (result.status === 204 || [400, 422].includes(result.status)) return;
   } catch {}
  }
 };
 void submit();
}
function walletError(e){if(e.code===4001||e.code==='ACTION_REJECTED')return 'Wallet request cancelled.';const messages=[];const seen=new Set();function visit(x,depth=0){if(!x||depth>6)return;if(typeof x==='string'){if(x.startsWith('{')){try{visit(JSON.parse(x),depth+1);}catch{}}return;}if(typeof x!=='object'||seen.has(x))return;seen.add(x);for(const key of ['error','data','originalError','cause','info'])visit(x[key],depth+1);if(typeof x.message==='string'&&!/could not coalesce error/i.test(x.message))messages.push(x.message);}visit(e);return messages[0]||e.reason||e.shortMessage||e.message||'Wallet RPC request failed.';}
async function send(signer,p,req,maximumGas=2000000n){let stage='read latest block';try{const block=await p.getBlock('latest');if(config.chainId===20261001)req.gasPrice=block.baseFeePerGas&&block.baseFeePerGas>=10000n?block.baseFeePerGas+10000n:10000n;else if(networkKey==='arc')req.gasPrice=BigInt((await api('gas-price')).gasPrice);stage='estimate gas';const estimate=await signer.estimateGas(req);req.gasLimit=estimate*120n/100n;if(req.gasLimit>maximumGas)throw Error('Unexpected gas estimate.');if(BigInt(await window.cookWallet.request({method:'eth_chainId'}))!==BigInt(config.chainId)||(await window.cookWallet.request({method:'eth_accounts'}))[0]?.toLowerCase()!==account.toLowerCase())throw Error('Wallet or network changed.');if((await signer.getAddress()).toLowerCase()!==account.toLowerCase())throw Error('Wallet account changed.');stage='send wallet transaction';return await signer.sendTransaction(req);}catch(e){throw e;}}
async function launchQuote(l){const r=await fetch('/api/cookdex/api/swap/'+networkKey+'/build',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:account,input:input.address,output:output.address,amount:amount(),slippageBps:Number($('slippage').value)})});const j=await r.json();if(!r.ok||!j.success)throw Error(j.detail||j.error||'Bonding quote unavailable.');const q=j.quote;if(q.kind?.startsWith('unified-'))return {...q,createdAt:Date.now(),priceImpact:q.priceImpact??null};if(!q.launchId){l.state={...l.state,graduatedAt:'1'};return api('quote',{adapterVersion:1,input:input.address,output:output.address,amount:amount(),protocol:$('protocol').value,slippageBps:Number($('slippage').value)});}if(q.launchId!==l.id||!['easylaunch','evm'].includes(q.kind)||q.router.toLowerCase()!==(l.tradeRouter||l.curve).toLowerCase())throw Error('Unexpected launch router.');const raw=E.parseUnits(q.amountIn,input.decimals),out=E.parseUnits(q.amountOut,output.decimals);let ideal=0;if(l.state){const vc=Number(l.state.virtualCook),vt=Number(l.state.virtualTokens);ideal=q.action==='sell'||input.address.toLowerCase()===l.token.toLowerCase()?Number(raw)*vc/vt:Number(raw)*vt/vc;}return {...q,kind:'bonding',launch:l,input,output,amountInRaw:String(raw),amountOutRaw:String(out),minimumOutRaw:q.minimumOutRaw||String(E.parseUnits(q.minimumOut,output.decimals)),priceImpact:ideal>0?Math.max(0,(ideal-Number(out))*100/ideal):0,createdAt:Date.now(),routerName:(l.tradeRouter?'CookDEX Launch router':'EasyLaunch bonding curve'),owner:account};}
async function swap(){if(protectionChecking)return;
 if(cusdDirection()){
  if(!quote||quote.kind!=='cusd-convert'||busy)return;
  if(window.cookLaunchAccount?.active()){msg('Select External wallet to convert USDC and CUSD.');return;}
  if(!account){try{await connect();if(amount())await loadQuote();}catch(e){msg(walletError(e));}return;}
  if(Date.now()-quote.createdAt>45000){await loadQuote();return;}
  busy=true;button();try{await executeCusd(quote);}catch(e){msg(walletError(e));}finally{busy=false;button();}return;
 }
if(quote&&!busy){const protectedQuote=quote;protectionChecking=true;button();try{await window.cookAntiScam?.beforeSwap({chain:networkKey,address:output?.address});if(quote!==protectedQuote)throw Error('Quote changed during the token check. Review the new quote.');}catch(e){msg(e.message);return;}finally{protectionChecking=false;button();}}if(window.cookLaunchAccount?.active()){if(!quote||quote.kind!=='internal'||busy)return;if(Date.now()-quote.createdAt>45000){await loadQuote();return;}busy=true;button();try{const order=await window.cookLaunchAccount.execute(quote);if(order){$('amount').value='';invalidate();await balances(true);msg('Internal wallet trade: '+order.status+'. '+(order.error||''));if(order.txHash)showTx(order.txHash,'Internal wallet '+(order.phase||'swap'));if(['signing','submitted','verification_pending'].includes(order.status))window.cookLaunchAccount.watch(order.id,next=>{if(networkKey!==next.chain)return;msg('Internal wallet trade: '+next.status+'. '+(next.error||''));if(next.txHash)showTx(next.txHash,'Internal wallet '+(next.phase||'swap'));if(next.status==='confirmed')balances(true);});}}catch(e){msg(e.message);}finally{busy=false;button();}return;}if(networkKey==='solana'){await solanaSwap();return;}if(!account){try{await connect();if(amount())await loadQuote();}catch(e){msg(e.message);}return;}if(!quote||busy)return;if(Date.now()-quote.createdAt>45000){msg('Refreshing expired quote. Review the new offer.');await loadQuote();return;}busy=true;button();let q=quote;try{const{p,signer}=await wallet();if(q.kind==='external-adapter'&&q.poolKey?.hooks&&q.poolKey.hooks.toLowerCase()!==E.ZeroAddress){const fresh=await api('config');if(Number(fresh.chainId)!==Number(config.chainId))throw Error('Source chain changed.');config.externalSources=fresh.externalSources;}if(q.kind==='mintme-via-base'){await (q.buying?nativeMintExecute:mintExecute)(q,p,signer);return;}if(q.kind==='mintme-native'){await nativeMintExecute(q,p,signer);return;}if(q.kind==='mintme-market'){await mintExecute(q,p,signer);return;}if(q.kind==='legacy-presale'){await legacyPresaleSwap(q,p,signer);return;}if(q.kind?.startsWith('unified-')){await unifiedSwap(q,p,signer);return;}if(q.kind==='system-curve'){await systemCurveSwap(q,p,signer);return;}if(q.kind==='bonding'){await bondingSwap(q,p,signer);return;}if(q!==quote){await loadQuote();q=quote;if(!q)throw Error('A current quote is unavailable. Please retry.');}if(q.kind!=='wrap'&&(input.address!=='native'||config.nativeToken)){const c=new E.Contract(input.address==='native'?config.nativeToken:input.address,ERC,signer),allowance=await c.allowance(account,q.router);if(allowance<BigInt(q.amountInRaw)){msg('Approve '+amount()+' '+input.symbol+' for Cookdex in your wallet.');if(allowance>0n){const reset=await send(signer,p,{to:input.address==='native'?config.nativeToken:input.address,data:c.interface.encodeFunctionData('approve',[q.router,0n]),value:0n});await reset.wait();}const tx=await send(signer,p,{to:input.address==='native'?config.nativeToken:input.address,data:c.interface.encodeFunctionData('approve',[q.router,BigInt(q.amountInRaw)]),value:0n});showTx(tx.hash,'Approval');const r=await tx.wait();if(r.status!==1)throw Error('Approval failed.');msg('Approval confirmed. Continue with the curve trade.');}}
if(!await reviewSwap(q))return;if(q!==quote||Date.now()-q.createdAt>45000)throw Error('Quote expired. Refresh and review it again.');msg('Confirm the swap in your wallet.');const executionChain=networkKey;const tx=await (q.externalIntent||q.kind==='wrap'?send:trackedSend)(signer,p,transaction(q,account));reportExternalSwap(q,tx.hash,executionChain);showTx(tx.hash,'Swap');msg('Swap submitted. Waiting for confirmation…');const r=await tx.wait().catch(error=>{if(error.code==='TRANSACTION_REPLACED'&&!error.cancelled&&error.receipt?.status===1)return error.receipt;throw error;});if(r.status!==1)throw Error('Swap failed.');reportExternalSwap(q,r.hash,executionChain);$('amount').value='';invalidate();await balances(true);msg('Swap confirmed in block #'+r.blockNumber+'.');}catch(e){msg(walletError(e));}finally{busy=false;button();}}
async function legacyPresaleSwap(q,p,signer){
 if(q.owner?.toLowerCase()!==account.toLowerCase()||q.chain!==networkKey||input.address!=='native'||q.output.address.toLowerCase()!==output.address.toLowerCase()||BigInt(q.amountInRaw)!==E.parseUnits(amount(),18)||Date.now()-q.createdAt>45000)throw Error('Presale quote changed. Request a fresh quote.');
 const r=await fetch('/api/cookdex/api/public/unified-markets?chain='+networkKey+'&category=presales',{signal:AbortSignal.timeout(15000)}),j=await r.json();
 const source=j.items?.find(x=>x.campaign.toLowerCase()===q.campaign.toLowerCase()&&x.token.toLowerCase()===output.address.toLowerCase()&&x.factory.toLowerCase()===q.factory.toLowerCase());
 if(!r.ok||!j.success||!source)throw Error('Presale source unavailable.');
 const sale=new E.Contract(q.campaign,['function factory() view returns(address)','function config() view returns(address creator,address token,address router)','function contribute() payable'],p),factory=new E.Contract(q.factory,['function isCampaign(address) view returns(bool)'],p);
 const [actual,c,registered]=await Promise.all([sale.factory(),sale.config(),factory.isCampaign(q.campaign)]);
 const t=q.swapTransaction;if(!registered||actual.toLowerCase()!==q.factory.toLowerCase()||c.token.toLowerCase()!==output.address.toLowerCase()||t.to.toLowerCase()!==q.campaign.toLowerCase()||t.from.toLowerCase()!==account.toLowerCase()||BigInt(t.chainId)!==BigInt(config.chainId)||BigInt(t.value)!==BigInt(q.amountInRaw)||t.data!==sale.interface.encodeFunctionData('contribute'))throw Error('Presale transaction identity mismatch.');
 await p.call(t);
 if(!confirm('Presale contribution: tokens are allocated now and claimed after successful finalization. The displayed allocation is indicative, not an immediately received token balance. Continue?'))return;
 if(q!==quote||Date.now()-q.createdAt>45000)throw Error('Presale quote expired. Request a fresh quote.');
 msg('Confirm the presale contribution in your wallet.');const tx=await send(signer,p,{to:t.to,data:t.data,value:BigInt(t.value)});showTx(tx.hash,'Presale contribution');const receipt=await tx.wait();if(receipt.status!==1)throw Error('Presale contribution reverted.');
 $('amount').value='';invalidate();await balances(true);msg('Presale contribution confirmed. Claim tokens after successful finalization.');
}
async function unifiedSwap(q,p,signer){
 if(q.owner?.toLowerCase()!==account.toLowerCase()||q.chain!==networkKey||q.input.address.toLowerCase()!==input.address.toLowerCase()||q.output.address.toLowerCase()!==output.address.toLowerCase()||BigInt(q.amountInRaw)!==E.parseUnits(amount(),input.decimals))throw Error('Wallet or quote changed. Refresh the quote.');
 const r=await fetch('/api/cookdex/api/public/unified-deployments',{cache:'no-store',signal:AbortSignal.timeout(15000)}),j=await r.json(),d=j.items?.find(d=>d.chain===networkKey&&d.hub?.toLowerCase()===q.hub.toLowerCase());
 if(!r.ok||!j.success||!d||(!d.active&&!d.adopted))throw Error('Unified deployment validation is unavailable.');
 const hub=new E.Contract(d.hub,['function market(bytes32) view returns(tuple(uint8 kind,uint16 version,address token0,address token1,uint24 fee,int24 tickSpacing,address hooks,address source,address pool,bytes32 poolId,address creator,bool legacy))'],p),m=await hub.market(q.marketId);
 const v4=q.kind==='unified-v4',v5=q.kind==='unified-v5';if(m.legacy||(v5?(Number(m.kind)!==1||Number(m.version)!==5||m.source.toLowerCase()!==d.modules.V5_REGISTRY.address.toLowerCase()||m.pool.toLowerCase()!==q.pool.toLowerCase()):v4?(Number(m.kind)!==1||Number(m.version)!==4||m.source.toLowerCase()!==d.modules.V4_POOL_MANAGER.address.toLowerCase()||m.poolId!==q.poolId):(m.source.toLowerCase()!==d.hub.toLowerCase()||![2,3,4].includes(Number(m.kind)))))throw Error('Unified market identity mismatch.');
 if(v5?(q.swapTransaction.to.toLowerCase()!==m.pool.toLowerCase()):v4?(q.swapTransaction.to.toLowerCase()!==d.modules.SWAP.address.toLowerCase()||q.permit2.toLowerCase()!==d.modules.PERMIT2.address.toLowerCase()):q.kind==='unified-presale'?(Number(m.kind)!==4||m.pool.toLowerCase()!==q.campaign.toLowerCase()||q.swapTransaction.to.toLowerCase()!==q.campaign.toLowerCase()):(q.swapTransaction.to.toLowerCase()!==d.modules.CURVE_ROUTER.address.toLowerCase()||m.pool.toLowerCase()!==q.curve.toLowerCase()))throw Error('Unified route mismatch.');
 if(v5){const call=new E.Interface(['function swapExactIn(address,address,uint256,uint256,address,uint256)']).parseTransaction({data:q.swapTransaction.data});const effective=a=>a==='native'?config.wrapped:a;if(call?.name!=='swapExactIn'||call.args[0].toLowerCase()!==effective(input.address).toLowerCase()||call.args[1].toLowerCase()!==effective(output.address).toLowerCase()||call.args[2]!==BigInt(q.amountInRaw)||call.args[3]!==BigInt(q.minimumOutRaw)||call.args[4].toLowerCase()!==account.toLowerCase()||call.args[5]<BigInt(Math.floor(Date.now()/1000))||call.args[5]>BigInt(Math.floor(Date.now()/1000)+600)||BigInt(q.swapTransaction.value)!==0n)throw Error('V5 swap call does not match the protected quote.');}
 if(q.allocationOnly&&!confirm('Presale purchase: tokens are allocated now and can be claimed after successful finalization. '+(q.fairSale?'The displayed allocation is indicative.':'Review the protected minimum allocation.')+' Continue?'))return;
 if(!await reviewSwap(q))return;
 const steps=[...(q.preparationTransactions||[]).map(x=>x.transaction),...(q.approvalTransaction?[q.approvalTransaction]:[]),q.swapTransaction];
 for(let i=0;i<steps.length;i++){
  if(q!==quote||Date.now()-q.createdAt>120000)throw Error('Quote expired. Confirmed approvals remain available; request a fresh quote.');
  const t=steps[i];if(t.from.toLowerCase()!==account.toLowerCase()||BigInt(t.chainId)!==BigInt(config.chainId))throw Error('Transaction wallet or chain mismatch.');
  if(i<steps.length-1){
   const asset=input.address==='native'?config.wrapped:input.address;
   if((v4||v5)&&input.address==='native'&&t.to.toLowerCase()===config.wrapped.toLowerCase()&&t.data==='0xd0e30db0'&&BigInt(t.value)===BigInt(q.amountInRaw)){}
   else if(v4&&t.to.toLowerCase()===q.permit2.toLowerCase()){const a=new E.Interface(['function approve(address,address,uint160,uint48)']).parseTransaction({data:t.data});if(a.args[0].toLowerCase()!==asset.toLowerCase()||a.args[1].toLowerCase()!==q.router.toLowerCase()||a.args[2]!==BigInt(q.amountInRaw)||a.args[3]>BigInt(Math.floor(Date.now()/1000)+180)||BigInt(t.value)!==0n)throw Error('Unexpected Permit2 authorization.');}
   else{const a=new E.Interface(ERC).parseTransaction({data:t.data});if(t.to.toLowerCase()!==asset.toLowerCase()||a?.name!=='approve'||a.args[0].toLowerCase()!==(v4?q.permit2:q.router).toLowerCase()||![0n,BigInt(q.amountInRaw)].includes(a.args[1])||BigInt(t.value)!==0n)throw Error('Unexpected token approval.');}
  }
  msg(i===steps.length-1?(q.allocationOnly?'Confirm the presale contribution.':'Confirm the curve swap.'):'Confirm the exact token approval.');
  const tx=await (i===steps.length-1&&!q.allocationOnly?trackedSend:send)(signer,p,{to:t.to,data:t.data,value:BigInt(t.value||0)},12000000n);showTx(tx.hash,q.allocationOnly?'Presale contribution':'Unified swap');const receipt=await tx.wait();if(receipt.status!==1)throw Error('The transaction reverted.');
  if(i===steps.length-1&&q.requiresUnwrap){const event=new E.Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);let received=0n;for(const log of receipt.logs||[]){if(log.address.toLowerCase()!==q.wrapped.toLowerCase())continue;try{const e=event.parseLog(log);if(e.args.to.toLowerCase()===account.toLowerCase())received+=e.args.value;if(e.args.from.toLowerCase()===account.toLowerCase())received-=e.args.value;}catch{}}if(received<BigInt(q.minimumOutRaw))throw Error('Swap confirmed. Verify the wrapped proceeds before unwrapping.');msg('Convert received proceeds to native coin.');const unwrap=await send(signer,p,{to:q.wrapped,data:new E.Interface(WRAP).encodeFunctionData('withdraw',[received]),value:0n});if((await unwrap.wait()).status!==1)throw Error('Swap confirmed; wrapped proceeds remain available to unwrap.');}
 }
 $('amount').value='';invalidate();await balances(true);msg(q.allocationOnly?'Presale contribution confirmed. Claim tokens after successful finalization.':'Swap confirmed.');
}
async function systemCurveSwap(q,p,signer){if(!await reviewSwap(q))return;if(q!==quote||Date.now()-q.createdAt>45000)throw Error('Quote expired. Refresh and review again.');const ABI=['function factory() view returns(address)','function token() view returns(address)','function quote() view returns(address)','function active() view returns(bool)','function migrated() view returns(bool)','function buy(uint256,uint256,uint256)','function sell(uint256,uint256,uint256)'],curve=new E.Contract(q.router,ABI,signer),[token,counter,active,migrated]=await Promise.all([curve.token(),curve.quote(),curve.active(),curve.migrated()]);if(token.toLowerCase()!==q.curveToken||counter.toLowerCase()!==q.curveQuote||!active||migrated)throw Error('Curve changed. Refresh the quote.');if(config.nativeToken&&((input.address==='native'&&(!q.buy||counter.toLowerCase()!==config.nativeToken.toLowerCase()))||(output.address==='native'&&(q.buy||counter.toLowerCase()!==config.nativeToken.toLowerCase()))))throw Error('Native token does not match this curve.');if(q.isLockedCurve){if(networkKey!=='cookchain'||!E.isAddress(q.curveFactory||'')||(await curve.factory()).toLowerCase()!==q.curveFactory.toLowerCase())throw Error('Locked curve factory mismatch.');}const raw=BigInt(q.amountInRaw),min=BigInt(q.minimumOutRaw),nativeIn=input.address==='native'&&!config.nativeToken,nativeOut=output.address==='native'&&!config.nativeToken,wrap=new E.Contract(counter,[...ERC,'function balanceOf(address) view returns(uint256)'],signer),before=nativeOut?await wrap.balanceOf(account):0n;if(nativeIn){if(counter.toLowerCase()!==config.wrapped.toLowerCase())throw Error('Native wrapping is unavailable for this curve.');msg('Wrap the native coin for the bonding trade.');const tx=await send(signer,p,{to:counter,data:new E.Interface(WRAP).encodeFunctionData('deposit'),value:raw});showTx(tx.hash,'Wrap');if((await tx.wait()).status!==1)throw Error('Wrapping failed.');}const asset=q.buy?counter:token,c=new E.Contract(asset,ERC,signer),allowance=await c.allowance(account,q.router);if(allowance<raw){if(allowance>0n){const reset=await send(signer,p,{to:asset,data:c.interface.encodeFunctionData('approve',[q.router,0n]),value:0n});await reset.wait();}msg('Approve the exact token amount for the bonding pool.');let tx;try{tx=await send(signer,p,{to:asset,data:c.interface.encodeFunctionData('approve',[q.router,raw]),value:0n});showTx(tx.hash,'Approval');msg('Approval submitted. Waiting for confirmation…');if((await tx.wait()).status!==1)throw Error('Approval failed.');}catch(e){throw new Error('Token approval: '+walletError(e),{cause:e});}msg('Approval confirmed. Continue with the curve trade.');}msg('Confirm the bonding-pool swap.');const tx=await trackedSend(signer,p,{to:q.router,data:curve.interface.encodeFunctionData(q.buy?'buy':'sell',[raw,min,(await p.getBlock('latest')).timestamp+600]),value:0n},q.isLockedCurve?12000000n:2000000n);showTx(tx.hash,'Bonding swap');const receipt=await tx.wait();if(receipt.status!==1)throw Error('Bonding swap failed.');if(nativeOut){const event=new E.Interface(['event Trade(address indexed wallet,bool buy,uint256 input,uint256 output)']);let received;for(const log of receipt.logs){if(log.address.toLowerCase()!==q.router.toLowerCase())continue;try{const t=event.parseLog(log);if(t?.name==='Trade'&&!t.args.buy&&t.args.wallet.toLowerCase()===account.toLowerCase())received=t.args.output;}catch{}}if(!received||received<=0n||await wrap.balanceOf(account)-before<received)throw Error('Trade confirmed. Wrapped proceeds remain in your wallet; unwrap them manually.');msg('Unwrap the received proceeds to native coin.');const tx=await send(signer,p,{to:counter,data:new E.Interface(WRAP).encodeFunctionData('withdraw',[received]),value:0n});if((await tx.wait()).status!==1)throw Error('Trade confirmed; unwrap the proceeds manually.');}$('amount').value='';invalidate();await balances(true);msg('Bonding-pool swap confirmed.');}
async function bondingSwap(q,p,signer){if(q.owner.toLowerCase()!==account.toLowerCase())throw Error('Wallet changed. Refresh the quote.');if(!await reviewSwap(q))return;if(q!==quote||Date.now()-q.createdAt>45000)throw Error('Quote expired. Refresh and review again.');const l=q.launch,raw=BigInt(q.amountInRaw),min=BigInt(q.minimumOutRaw),buy=output.address.toLowerCase()===l.token.toLowerCase(),nativeIn=input.address==='native'&&!config.nativeToken,nativeOut=output.address==='native'&&!config.nativeToken;if(l.tradeRouter){const tx=q.swapTransaction;if(tx.to.toLowerCase()!==l.tradeRouter.toLowerCase()||tx.from.toLowerCase()!==account.toLowerCase())throw Error('Launch transaction mismatch.');if(q.approvalTransaction){const token=new E.Contract(input.address,ERC,signer);const approval=await send(signer,p,{to:input.address,data:token.interface.encodeFunctionData('approve',[l.tradeRouter,raw]),value:0n});await approval.wait();}const txr=await trackedSend(signer,p,{to:tx.to,data:tx.data,value:BigInt(tx.value||0)});showTx(txr.hash,'Bonding swap');if((await txr.wait()).status!==1)throw Error('Bonding swap reverted.');}else{const wrapped=new E.Contract(l.wrapped,[...ERC,'function balanceOf(address) view returns(uint256)'],signer),before=nativeOut?await wrapped.balanceOf(account):0n;if(nativeIn){msg('Wrap native coin in your wallet, then approve and buy the launch token.');const t=await send(signer,p,{to:l.wrapped,data:new E.Interface(WRAP).encodeFunctionData('deposit'),value:raw});showTx(t.hash,'Wrap');if((await t.wait()).status!==1)throw Error('Wrapping failed.');}const asset=buy?l.wrapped:l.token,c=new E.Contract(asset,ERC,signer),allowance=await c.allowance(account,l.curve);if(allowance<raw){if(allowance>0n){const reset=await send(signer,p,{to:asset,data:c.interface.encodeFunctionData('approve',[l.curve,0n]),value:0n});await reset.wait();}msg('Approve the exact token amount for the bonding curve.');const tx=await send(signer,p,{to:asset,data:c.interface.encodeFunctionData('approve',[l.curve,raw]),value:0n});if((await tx.wait()).status!==1)throw Error('Approval failed.');}msg('Confirm the bonding-curve trade in your wallet.');const tx=await trackedSend(signer,p,{to:l.curve,data:new E.Interface(['function buy(uint256,uint256)','function sell(uint256,uint256)']).encodeFunctionData(buy?'buy':'sell',[raw,min]),value:0n});showTx(tx.hash,'Bonding swap');const receipt=await tx.wait();if(receipt.status!==1)throw Error('Bonding trade failed.');if(nativeOut){const events=new E.Interface(['event Trade(address indexed wallet,bool buy,uint256 input,uint256 output,uint256 fee)']);const trade=receipt.logs.filter(log=>log.address.toLowerCase()===l.curve.toLowerCase()).map(log=>{try{return events.parseLog(log);}catch{return null;}}).find(log=>log?.name==='Trade'&&log.args.wallet.toLowerCase()===account.toLowerCase()&&!log.args.buy);if(!trade)throw Error('Trade confirmed; check your wrapped proceeds before unwrapping.');const received=trade.args.output;if(await wrapped.balanceOf(account)-before<received)throw Error('Wrapped balance changed; unwrap the proceeds manually.');if(received<=0n)throw Error('No wrapped proceeds received.');msg('Trade confirmed. Unwrap the proceeds to native coin in your wallet.');const unwrap=await send(signer,p,{to:l.wrapped,data:new E.Interface(WRAP).encodeFunctionData('withdraw',[received]),value:0n});if((await unwrap.wait()).status!==1)throw Error('Trade succeeded; wrapped proceeds remain in your wallet.');}}$('amount').value='';invalidate();await balances(true);msg('Bonding-curve swap confirmed.');}
async function reviewSwap(q){return true;}function showTx(hash,label){$('transaction').hidden=false;$('transaction').href=config.explorer+(networkKey==='cookchain'?'/explorer/tx/':'/tx/')+hash;$('transaction').textContent=label+' transaction: '+short(hash);}
let updatedTokensChain='',updatedTokensAt=0,listedTokenAddresses=new Set(),baseTokenAddresses=new Set();
function catalogLogo(value){try{const u=new URL(value||'/assets/token-default.webp',value?'https://cookdex.net':location.origin);return u.protocol==='https:'||u.origin===location.origin?u.href:'/assets/token-default.webp';}catch{return '/assets/token-default.webp';}}
async function addCatalogTokens(rows,chain){
 for(let i=0;i<rows.length;i+=4){
  if(networkKey!==chain)return;
  await Promise.all(rows.slice(i,i+4).map(async row=>{
   const address=row.address||row.token;if(!E.isAddress(address||'')||tokens.some(t=>t.address.toLowerCase()===address.toLowerCase()))return;
   try{
    const t=row.decimals!=null&&Number.isInteger(Number(row.decimals))&&row.symbol?{address:E.getAddress(address),name:row.name||row.symbol,symbol:row.symbol,decimals:Number(row.decimals),logo:catalogLogo(row.logoURI||row.logo)}:await api('token/'+address,null,chain);
    if(networkKey!==chain)return;
    if(row.logoURI||row.logo)t.logo=catalogLogo(row.logoURI||row.logo);
    if(!tokens.some(x=>x.address.toLowerCase()===t.address.toLowerCase()))tokens.push(t);
   }catch{}
  }));
 }
}
async function refreshUpdatedTokens(){
 const chain=networkKey;if(chain==='solana'||updatedTokensChain===chain&&Date.now()-updatedTokensAt<30000)return;
 const rows=[];
 for(let offset=0;offset<100000;offset+=100){
  const r=await fetch('/api/cookdex/api/public/swap-token-catalog?chain='+encodeURIComponent(chain)+'&tradable=1&limit=100&offset='+offset,{signal:AbortSignal.timeout(15000)}),j=await r.json();
  if(!r.ok||!j.success||j.chain!==chain)throw Error('Updated token discovery temporarily unavailable');
  rows.push(...(j.items||[]).filter(t=>t.chain===chain));if(offset+100>=j.total||!j.items?.length)break;
 }
 await addCatalogTokens(rows,chain);if(networkKey===chain){listedTokenAddresses=new Set([...baseTokenAddresses,...rows.map(t=>t.address.toLowerCase())]);updatedTokensChain=chain;updatedTokensAt=Date.now();}
}
async function refreshSolanaTokenMetadata(){if(networkKey!=='solana')return;const chain=networkKey;for(let i=0;i<tokens.length;i+=3){if(networkKey!==chain)return;await Promise.allSettled(tokens.slice(i,i+3).filter(t=>t.address!=='native').map(async t=>{const fresh=await api('token/'+t.address,undefined,chain);if(networkKey!==chain)return;Object.assign(t,{...fresh,symbol:fresh.symbol==='TOKEN'&&t.symbol!=='TOKEN'?t.symbol:fresh.symbol,name:fresh.name==='Imported Solana token'&&t.name?t.name:fresh.name,logo:fresh.logo||t.logo||null});rememberToken(t);}));}}
async function defaults(){baseTokenAddresses=new Set((config.tokens||[]).map(t=>t.address.toLowerCase()));listedTokenAddresses=new Set(baseTokenAddresses);tokenCategory='tokens';tokenCatalogLoading=false;tokenCatalogError='';launches=[];launchesFetchedAt=0;restoreTokens();if(standaloneMint(networkKey)){input=tokens.find(t=>t.address==='native');output=tokens.find(t=>t.address.toLowerCase()===mintCatalog[0].address.toLowerCase());refreshCookdexLogos();return;}await refreshSolanaTokenMetadata();try{await Promise.allSettled([refreshLaunches(),refreshPumpProgress(),refreshUpdatedTokens()]);const addresses=[...new Set([...(networks.find(n=>n.key===networkKey)?.stablecoins||[]).slice(0,4),...launches.map(l=>l.token),...pumpRows.filter(p=>p.chain===networkKey).map(p=>p.tokenA)])];for(let i=0;i<addresses.length;i+=4){await Promise.all(addresses.slice(i,i+4).map(async address=>{if(tokens.some(t=>t.address.toLowerCase()===address.toLowerCase()))return;try{const t=await api('token/'+address),l=launches.find(l=>l.token.toLowerCase()===address.toLowerCase());if(l?.logo)t.logo=l.logo.startsWith('/')?'https://cookdex.net'+l.logo:l.logo;tokens.push(t);}catch{}}));}}catch{}const officialTokens = {
  stable: ['0x779Ded0c9e1022225f8E0630b35a9b54bE713736', '0xbBdbb4b6496d88c8064637E5dfeD1Cdd238D9E56'],
  solana: ['GQVUG86aJ3ShkAZJDuXHbtV7tdLcVePCECZzDQpGjtGS']
};
const tokenChain = networkKey;
const official = officialTokens[tokenChain] || [];
const sameAddress = (a,b) => tokenChain==='solana' ? a===b : a.toLowerCase()===b.toLowerCase();
await Promise.all(official.map(async address => {
  const known = tokens.find(t => sameAddress(t.address,address));
  try {
    const token = known || await api('token/'+address,undefined,tokenChain);
    if (networkKey!==tokenChain) return;
    if (!known) tokens.push(token);
    if (token.symbol.toLowerCase()==='wcook') token.logo='/assets/wcook.webp';
    baseTokenAddresses.add(token.address.toLowerCase());
    listedTokenAddresses.add(token.address.toLowerCase());
  } catch {}
}));
if (networkKey!==tokenChain) return;
input=tokens.find(t=>tokenChain==='stable'&&sameAddress(t.address,official[0]))||tokens.find(t=>t.address==='native');if(!input){const n=networks.find(n=>n.key===networkKey);input={address:'native',symbol:n?.nativeSymbol||'ETH',name:n?.nativeSymbol||'ETH',decimals:18,logo:'/assets/weth.webp'};tokens.unshift(input);}let target=official.length?tokens.find(t=>sameAddress(t.address,official.at(-1))):tokens.find(t=>t.symbol.toLowerCase()==='wcook');if(!target&&networkKey!=='solana'){try{const reg=await fetch('/api/bridge-assets/bridge-route-registry.json').then(r=>r.json());const route=reg.routes.find(r=>r.enabled&&r.symbol.toLowerCase()==='wcook'&&r.networks[networkKey]);if(route){const address=networkKey==='cookchain'?route.collateral:route.networks[networkKey].router;if(address){target=await api('token/'+address);target.logo='/assets/wcook.webp';tokens.push(target);}}}catch{}}output=target||(networkKey==='solana'?tokens.find(t=>t.address!==input.address):{address:'wcook-unavailable',symbol:'wCOOK',name:'wCOOK is not deployed on this network',decimals:18,logo:'/assets/wcook.webp'});if(!target&&networkKey!=='solana')$('output-balance').textContent='wCOOK is not deployed on this network. Choose another token.';refreshCookdexLogos();}

// SHARE-LINK HELPERS START
function shareURL(state){const u=new URL(location.origin+location.pathname);for(const [key,value]of Object.entries(state)){if(value!==undefined&&value!==null&&value!=='')u.searchParams.set(key,String(value));}return u.href;}
function readSharePreset(search,chain){const p=new URLSearchParams(search),result={errors:[]};if(p.has('chain')&&p.get('chain')!==chain){result.errors.push('Unknown shared network.');return result;}const validToken=a=>a==='native'||(chain==='solana'?/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a):/^0x[0-9a-f]{40}$/i.test(a));for(const key of ['input','output'])if(p.has(key)){const a=p.get(key);if(validToken(a))result[key]=a;else result.errors.push('Invalid shared '+key+' token.');}for(const key of ['amountMode','receiveMode'])if(p.has(key)){if(['token','usd'].includes(p.get(key)))result[key]=p.get(key);else result.errors.push('Invalid shared amount mode.');}if(p.has('amount')){const a=p.get('amount');if(/^\d{1,24}(?:\.\d{0,36})?$/.test(a))result.amount=a;else result.errors.push('Invalid shared amount.');}if(p.has('protocol')){if(['auto','v2','v3'].includes(p.get('protocol')))result.protocol=p.get('protocol');else result.errors.push('Invalid shared routing.');}if(p.has('slippage')){if(['10','50','100','300','500'].includes(p.get('slippage')))result.slippage=p.get('slippage');else result.errors.push('Invalid shared slippage.');}return result;}
// SHARE-LINK HELPERS END
async function applySharePreset(){const preset=readSharePreset(location.search,networkKey),warnings=[...preset.errors],same=(a,b)=>networkKey==='solana'?a===b:a.toLowerCase()===b.toLowerCase();for(const side of ['input','output']){const address=preset[side];if(!address)continue;try{let token=tokens.find(t=>same(t.address,address));if(!token){token=await api('token/'+address);if(typeof token.address!=='string'||!same(token.address,address)||!Number.isInteger(token.decimals)||token.decimals<0||token.decimals>36)throw Error('Invalid token metadata');tokens.push(token);rememberToken(token);cookdexLogo(token);}if(side==='input')input=token;else output=token;}catch{warnings.push('Shared '+side+' token could not be loaded. Choose it manually.');}}if(preset.protocol)$('protocol').value=preset.protocol;if(preset.slippage)$('slippage').value=preset.slippage;amountMode=preset.amountMode||'token';receiveMode=preset.receiveMode||'token';if(preset.amount!==undefined){try{E.parseUnits(preset.amount,amountMode==='usd'?18:input.decimals);$('amount').value=preset.amount;}catch{warnings.push('Shared amount exceeds the supported precision.');}}return warnings;}
async function copyShareLink(){if(busy||!input||!output)return;const value=$('amount').value.trim().replace(',','.');if(value&&!/^\d{1,24}(?:\.\d{0,36})?$/.test(value)){msg('Enter a valid amount before copying the link.');return;}const state={chain:networkKey,input:input.address==='wcook-unavailable'?undefined:input.address,output:output.address==='wcook-unavailable'?undefined:output.address,amount:value,amountMode,receiveMode,protocol:$('protocol').value,slippage:$('slippage').value},url=shareURL(state);try{await navigator.clipboard.writeText(url);history.replaceState(null,'',url);const b=$('copy-link');b.textContent='Copied ✓';setTimeout(()=>b.textContent='Copy link',2000);}catch{let box=document.getElementById('share-link-fallback');if(!box){box=document.createElement('input');box.id='share-link-fallback';box.readOnly=true;box.setAttribute('aria-label','Swap link to copy');box.style.cssText='width:100%;margin-top:12px;font-size:12px;';$('status').after(box);}box.value=url;box.focus();box.select();msg('Copy the selected swap link.');}}

async function refreshNetworkList(){if(busy)return;try{const r=await fetch('/api/networks',{signal:AbortSignal.timeout(15000)});if(!r.ok)return;const next=marketNetworks(await r.json());if(!Array.isArray(next)||!next.some(n=>n.key===networkKey))return;networks=next;const select=$('chain-select');select.replaceChildren(...next.map(n=>{const o=document.createElement('option');o.value=n.key;o.textContent=n.name;return o;}));select.value=networkKey;drawChainLogo();}catch{}}
async function init(){try{for(const b of document.querySelectorAll('[data-token-category]')){b.onclick=()=>setTokenCategory(b.dataset.tokenCategory);b.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=['tokens','launches','curves','presales'],i=tabs.indexOf(tokenCategory),next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length;setTokenCategory(tabs[next]);$('token-tab-'+tabs[next]).focus();};}networks=marketNetworks(await fetch('/api/networks').then(r=>r.json()));const requestedChain=new URLSearchParams(location.search).get('chain');if(networks.some(n=>n.key===requestedChain))networkKey=requestedChain;for(const n of networks){const o=document.createElement('option');o.value=n.key;o.textContent=n.name;$('chain-select').append(o);}$('chain-select').value=networkKey;$('chain-select').onchange=()=>changeNetwork($('chain-select').value);config=await api('config');if(networkKey==='cookchain'&&Number(config.chainId)===20261001){const official=cusdTokens();config.tokens=[...config.tokens.filter(t=>!official.some(x=>x.address.toLowerCase()===t.address.toLowerCase())),...official];}tokens=config.tokens;await defaults();if(!input||!output)throw Error('Default tokens unavailable.');const shareWarnings=await applySharePreset();draw();msg(shareWarnings.length?shareWarnings.join(' '):'Choose your tokens and enter an amount.');$('solana-wallet').onchange=async()=>{if(busy){$('solana-wallet').value=window.cookSolanaWallet.choice();return;}window.cookSolanaWallet.select($('solana-wallet').value);account='';draw();invalidate();await restoreWallet();};$('copy-link').onclick=copyShareLink;$('input-token').onclick=()=>open('input');$('output-token').onclick=()=>open('output');$('close-tokens').onclick=()=>$('tokens').close();$('tokens').onclick=e=>{if(e.target===$('tokens'))$('tokens').close();};$('token-search').oninput=search;$('import-token').onclick=()=>{if(!imported)return;tokens.push(imported);rememberToken(imported);choose(imported);};$('reverse').onclick=()=>{if(busy)return;[input,output]=[output,input];draw();invalidate();};$('amount').oninput=invalidate;$('amount-mode').onchange=()=>{if(($('amount-mode').checked?'token':'usd')===amountMode)return;const pi=tokenPrice(input);if(busy)return;if(!pi){if(amountMode==='usd'){amountMode='token';$('amount').value='';invalidate();}return;}const tokenValue=tokenAmount();if(amountMode==='token'){amountMode='usd';$('amount').value=tokenValue?E.formatUnits(E.parseUnits(tokenValue,input.decimals)*E.parseUnits(pi.toFixed(18),18)/10n**BigInt(input.decimals),18):'';}else{amountMode='token';$('amount').value=tokenValue;}invalidate();};$('receive-mode').onchange=()=>{if(busy)return;receiveMode=$('receive-mode').checked?'token':'usd';updateAmountValues();};$('protocol').onchange=invalidate;$('slippage').onchange=invalidate;$('accept-impact').onchange=button;$('swap').onclick=swap;$('connect').onclick=async()=>{try{if(account&&!window.cookLaunchAccount?.active()){if(networkKey==='solana')await window.cookSolanaWallet.disconnect(config.rpc);else window.cookWallet.disconnect();return;}if(networkKey==='solana')await connect();else await window.cookWallet.choose(async selected=>{if(selected==='cook-wallet')msg('If the wallet does not open automatically, open Cook Wallet from the browser toolbar.');await connect();if(selected==='cook-wallet')msg('');});}catch(e){msg(e.message);}};$('max').onclick=()=>window.cookAmountSlider.max();await restoreWallet();window.addEventListener('cookswap:provider-changed',async()=>{if(networkKey==='solana'||window.cookLaunchAccount?.active())return;await restoreWallet();draw();invalidate();});if(!shareWarnings.length&&$('amount').value)invalidate();setInterval(refreshNetworkList,60000);setInterval(()=>{if(account&&!busy&&!document.hidden)balances();},30000);setInterval(()=>{if(!busy)refreshPrices();if(!busy&&$('tokens').open){refreshLaunches().catch(()=>{});if(networkKey!=='solana')refreshPumpProgress();}if(!busy&&quote&&Date.now()-quote.createdAt>45000)loadQuote();},15000);}catch(e){msg(e.message);}}

async function changeNetwork(key){if(busy)return;busy=true;seq++;searchSeq++;quote=null;clearTimeout(timer);amountMode='token';receiveMode='token';$('amount').value='';$('output-amount').textContent='0.0';$('quote-info').hidden=true;$('impact-confirm').hidden=true;if((networkKey==='solana')!==(key==='solana'))account='';$('connect').textContent=account?short(account)+' · Disconnect':'Connect wallet';$('input-balance').textContent=$('output-balance').textContent='Balance: connect wallet';networkKey=key;drawChainLogo();$('transaction').hidden=true;button();msg('Loading '+key+'…');try{config=await api('config');if(networkKey==='cookchain'&&Number(config.chainId)===20261001){const official=cusdTokens();config.tokens=[...config.tokens.filter(t=>!official.some(x=>x.address.toLowerCase()===t.address.toLowerCase())),...official];}tokens=config.tokens;await defaults();draw();$('protocol').disabled=key==='solana';msg('Choose your tokens and enter an amount.');await restoreWallet();}catch(e){msg(e.message);}finally{busy=false;button();}}
async function solanaQuote(){E.parseUnits(amount(),input.decimals);const r=await fetch('/api/network/solana/external-quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:account,input:input.address,output:output.address,amount:amount(),slippageBps:Number($('slippage').value)})});const j=await r.json().catch(()=>({error:'Jupiter quote temporarily unavailable. Please retry.'}));if(!r.ok||!j.success)throw Error(j.detail||j.error?.replace('Cookdex pool service','Cookdex service')||'Jupiter quote unavailable.');return {...j.quote,kind:'solana',input,output,createdAt:Date.now(),priceImpact:Number(j.quote.priceImpactPct)*100};}
async function solanaSwap(){if(!account){try{await connect();}catch(e){msg(e.message);}return;}if(!quote||busy)return;if(Date.now()-quote.createdAt>45000){await loadQuote();return;}const q=quote;busy=true;button();try{if(!await reviewSwap(q))return;if(q!==quote||Date.now()-q.createdAt>45000)throw Error('Quote expired. Refresh and review again.');const w=await window.cookSolanaWallet.get(config.rpc);const adapter={sendTransaction:async(tx,connection)=>{if(w.signAndSendTransaction){const result=await w.signAndSendTransaction(tx);return result.signature;}if(w.signTransaction){const signed=await w.signTransaction(tx);return connection.sendRawTransaction(signed.serialize());}throw Error('The Solana wallet cannot sign transactions.');}};if(w.publicKey?.toString()!==account)throw Error('Solana wallet changed.');if(!window.cookSolanaTokenCreator)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/api/vendor/solana-transaction.js';s.onload=resolve;s.onerror=()=>reject(Error('Solana transaction module unavailable.'));document.head.append(s);});if(q.feeAccountSetupTransaction){msg('Confirm the token-account setup in your wallet. Rent: '+E.formatUnits(q.feeAccountSetupLamports||0,9)+' SOL.');await window.cookSolanaTokenCreator.sendSerialized(q.feeAccountSetupTransaction,config.rpc,adapter);await loadQuote();msg('Account setup confirmed. Review the new swap quote.');return;}if(!q.solanaTransaction)throw Error('Swap transaction unavailable. Refresh the quote.');msg('Confirm your Solana swap in the wallet.');const hash=await window.cookSolanaTokenCreator.sendSerialized(q.solanaTransaction,config.rpc,adapter);reportExternalSwap(q,hash,'solana');showTx(hash,'Swap');$('amount').value='';invalidate();await balances(true);msg('Solana swap confirmed.');}catch(e){msg(e.message);}finally{busy=false;button();}}

document.addEventListener('click',e=>{const settings=document.querySelector('.settings-toggle');if(settings?.open&&!settings.contains(e.target))settings.open=false;});document.addEventListener('keydown',e=>{const settings=document.querySelector('.settings-toggle');if(e.key==='Escape'&&settings?.open){settings.open=false;settings.querySelector('summary')?.focus();}});
window.addEventListener('cookswap:internal-wallet',()=>{if(config&&input&&output){if(window.cookLaunchAccount?.active()&&window.cookLimitOrders?.active()){$('limit-market').click();}restoreWallet().then(()=>{draw();invalidate();}).catch(e=>msg(e.message));}});
$('theme').value=localStorage.getItem('cookswap:theme')||'dim';document.body.dataset.theme=$('theme').value;$('theme').onchange=()=>{document.body.dataset.theme=$('theme').value;localStorage.setItem('cookswap:theme',$('theme').value);};window.addEventListener('cookswap:disconnected',()=>{if(networkKey==='solana'||window.cookLaunchAccount?.active())return;account='';$('connect').textContent='Connect wallet';$('connect').title='Connect wallet';$('input-balance').textContent=$('output-balance').textContent='Balance: connect wallet';invalidate();});window.addEventListener('cookswap:solana-changed',async()=>{if(networkKey!=='solana'||!config||window.cookLaunchAccount?.active())return;const selected=window.cookSolanaWallet.choice();try{const w=await window.cookSolanaWallet.get(config.rpc);if(networkKey!=='solana'||selected!==window.cookSolanaWallet.choice())return;account=!window.cookSolanaWallet.disabled()&&window.cookSolanaWallet.valid(w.publicKey)?w.publicKey.toString():'';}catch{account='';}$('connect').textContent=account?short(account)+' · Disconnect':'Connect wallet';draw();invalidate();});window.addEventListener('ethereum#initialized',()=>restoreWallet().catch(()=>{}));window.addEventListener('pageshow',()=>{if(config&&input&&output)restoreWallet().catch(()=>{});});window.cookLimitOrders.init({state:()=>({chain:networkKey,config,input,output,account,busy,amount:amount()}),wallet,send,connect,status:msg,invalidate,busy:v=>{busy=v;button();}});window.cookAmountSlider.init({state:()=>({chain:networkKey,config,input,account,busy,amount:amount()}),api,connect,status:msg,setAmount:value=>{amountMode='token';$('amount').value=value;invalidate();}});init();
})();

;(()=>{
//---------------------------------------------------------------------
//
// QR Code Generator for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//  http://www.opensource.org/licenses/mit-license.php
//
// The word 'QR Code' is registered trademark of
// DENSO WAVE INCORPORATED
//  http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------

var qrcode = function() {

  //---------------------------------------------------------------------
  // qrcode
  //---------------------------------------------------------------------

  /**
   * qrcode
   * @param typeNumber 1 to 40
   * @param errorCorrectionLevel 'L','M','Q','H'
   */
  var qrcode = function(typeNumber, errorCorrectionLevel) {

    var PAD0 = 0xEC;
    var PAD1 = 0x11;

    var _typeNumber = typeNumber;
    var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
    var _modules = null;
    var _moduleCount = 0;
    var _dataCache = null;
    var _dataList = [];

    var _this = {};

    var makeImpl = function(test, maskPattern) {

      _moduleCount = _typeNumber * 4 + 17;
      _modules = function(moduleCount) {
        var modules = new Array(moduleCount);
        for (var row = 0; row < moduleCount; row += 1) {
          modules[row] = new Array(moduleCount);
          for (var col = 0; col < moduleCount; col += 1) {
            modules[row][col] = null;
          }
        }
        return modules;
      }(_moduleCount);

      setupPositionProbePattern(0, 0);
      setupPositionProbePattern(_moduleCount - 7, 0);
      setupPositionProbePattern(0, _moduleCount - 7);
      setupPositionAdjustPattern();
      setupTimingPattern();
      setupTypeInfo(test, maskPattern);

      if (_typeNumber >= 7) {
        setupTypeNumber(test);
      }

      if (_dataCache == null) {
        _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
      }

      mapData(_dataCache, maskPattern);
    };

    var setupPositionProbePattern = function(row, col) {

      for (var r = -1; r <= 7; r += 1) {

        if (row + r <= -1 || _moduleCount <= row + r) continue;

        for (var c = -1; c <= 7; c += 1) {

          if (col + c <= -1 || _moduleCount <= col + c) continue;

          if ( (0 <= r && r <= 6 && (c == 0 || c == 6) )
              || (0 <= c && c <= 6 && (r == 0 || r == 6) )
              || (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
            _modules[row + r][col + c] = true;
          } else {
            _modules[row + r][col + c] = false;
          }
        }
      }
    };

    var getBestMaskPattern = function() {

      var minLostPoint = 0;
      var pattern = 0;

      for (var i = 0; i < 8; i += 1) {

        makeImpl(true, i);

        var lostPoint = QRUtil.getLostPoint(_this);

        if (i == 0 || minLostPoint > lostPoint) {
          minLostPoint = lostPoint;
          pattern = i;
        }
      }

      return pattern;
    };

    var setupTimingPattern = function() {

      for (var r = 8; r < _moduleCount - 8; r += 1) {
        if (_modules[r][6] != null) {
          continue;
        }
        _modules[r][6] = (r % 2 == 0);
      }

      for (var c = 8; c < _moduleCount - 8; c += 1) {
        if (_modules[6][c] != null) {
          continue;
        }
        _modules[6][c] = (c % 2 == 0);
      }
    };

    var setupPositionAdjustPattern = function() {

      var pos = QRUtil.getPatternPosition(_typeNumber);

      for (var i = 0; i < pos.length; i += 1) {

        for (var j = 0; j < pos.length; j += 1) {

          var row = pos[i];
          var col = pos[j];

          if (_modules[row][col] != null) {
            continue;
          }

          for (var r = -2; r <= 2; r += 1) {

            for (var c = -2; c <= 2; c += 1) {

              if (r == -2 || r == 2 || c == -2 || c == 2
                  || (r == 0 && c == 0) ) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        }
      }
    };

    var setupTypeNumber = function(test) {

      var bits = QRUtil.getBCHTypeNumber(_typeNumber);

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
      }

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
      }
    };

    var setupTypeInfo = function(test, maskPattern) {

      var data = (_errorCorrectionLevel << 3) | maskPattern;
      var bits = QRUtil.getBCHTypeInfo(data);

      // vertical
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 6) {
          _modules[i][8] = mod;
        } else if (i < 8) {
          _modules[i + 1][8] = mod;
        } else {
          _modules[_moduleCount - 15 + i][8] = mod;
        }
      }

      // horizontal
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 8) {
          _modules[8][_moduleCount - i - 1] = mod;
        } else if (i < 9) {
          _modules[8][15 - i - 1 + 1] = mod;
        } else {
          _modules[8][15 - i - 1] = mod;
        }
      }

      // fixed module
      _modules[_moduleCount - 8][8] = (!test);
    };

    var mapData = function(data, maskPattern) {

      var inc = -1;
      var row = _moduleCount - 1;
      var bitIndex = 7;
      var byteIndex = 0;
      var maskFunc = QRUtil.getMaskFunction(maskPattern);

      for (var col = _moduleCount - 1; col > 0; col -= 2) {

        if (col == 6) col -= 1;

        while (true) {

          for (var c = 0; c < 2; c += 1) {

            if (_modules[row][col - c] == null) {

              var dark = false;

              if (byteIndex < data.length) {
                dark = ( ( (data[byteIndex] >>> bitIndex) & 1) == 1);
              }

              var mask = maskFunc(row, col - c);

              if (mask) {
                dark = !dark;
              }

              _modules[row][col - c] = dark;
              bitIndex -= 1;

              if (bitIndex == -1) {
                byteIndex += 1;
                bitIndex = 7;
              }
            }
          }

          row += inc;

          if (row < 0 || _moduleCount <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    };

    var createBytes = function(buffer, rsBlocks) {

      var offset = 0;

      var maxDcCount = 0;
      var maxEcCount = 0;

      var dcdata = new Array(rsBlocks.length);
      var ecdata = new Array(rsBlocks.length);

      for (var r = 0; r < rsBlocks.length; r += 1) {

        var dcCount = rsBlocks[r].dataCount;
        var ecCount = rsBlocks[r].totalCount - dcCount;

        maxDcCount = Math.max(maxDcCount, dcCount);
        maxEcCount = Math.max(maxEcCount, ecCount);

        dcdata[r] = new Array(dcCount);

        for (var i = 0; i < dcdata[r].length; i += 1) {
          dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset];
        }
        offset += dcCount;

        var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
        var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);

        var modPoly = rawPoly.mod(rsPoly);
        ecdata[r] = new Array(rsPoly.getLength() - 1);
        for (var i = 0; i < ecdata[r].length; i += 1) {
          var modIndex = i + modPoly.getLength() - ecdata[r].length;
          ecdata[r][i] = (modIndex >= 0)? modPoly.getAt(modIndex) : 0;
        }
      }

      var totalCodeCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalCodeCount += rsBlocks[i].totalCount;
      }

      var data = new Array(totalCodeCount);
      var index = 0;

      for (var i = 0; i < maxDcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < dcdata[r].length) {
            data[index] = dcdata[r][i];
            index += 1;
          }
        }
      }

      for (var i = 0; i < maxEcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < ecdata[r].length) {
            data[index] = ecdata[r][i];
            index += 1;
          }
        }
      }

      return data;
    };

    var createData = function(typeNumber, errorCorrectionLevel, dataList) {

      var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);

      var buffer = qrBitBuffer();

      for (var i = 0; i < dataList.length; i += 1) {
        var data = dataList[i];
        buffer.put(data.getMode(), 4);
        buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
        data.write(buffer);
      }

      // calc num max data.
      var totalDataCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalDataCount += rsBlocks[i].dataCount;
      }

      if (buffer.getLengthInBits() > totalDataCount * 8) {
        throw 'code length overflow. ('
          + buffer.getLengthInBits()
          + '>'
          + totalDataCount * 8
          + ')';
      }

      // end code
      if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
        buffer.put(0, 4);
      }

      // padding
      while (buffer.getLengthInBits() % 8 != 0) {
        buffer.putBit(false);
      }

      // padding
      while (true) {

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD0, 8);

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD1, 8);
      }

      return createBytes(buffer, rsBlocks);
    };

    _this.addData = function(data, mode) {

      mode = mode || 'Byte';

      var newData = null;

      switch(mode) {
      case 'Numeric' :
        newData = qrNumber(data);
        break;
      case 'Alphanumeric' :
        newData = qrAlphaNum(data);
        break;
      case 'Byte' :
        newData = qr8BitByte(data);
        break;
      case 'Kanji' :
        newData = qrKanji(data);
        break;
      default :
        throw 'mode:' + mode;
      }

      _dataList.push(newData);
      _dataCache = null;
    };

    _this.isDark = function(row, col) {
      if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
        throw row + ',' + col;
      }
      return _modules[row][col];
    };

    _this.getModuleCount = function() {
      return _moduleCount;
    };

    _this.make = function() {
      if (_typeNumber < 1) {
        var typeNumber = 1;

        for (; typeNumber < 40; typeNumber++) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
          var buffer = qrBitBuffer();

          for (var i = 0; i < _dataList.length; i++) {
            var data = _dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
            data.write(buffer);
          }

          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i++) {
            totalDataCount += rsBlocks[i].dataCount;
          }

          if (buffer.getLengthInBits() <= totalDataCount * 8) {
            break;
          }
        }

        _typeNumber = typeNumber;
      }

      makeImpl(false, getBestMaskPattern() );
    };

    _this.createTableTag = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var qrHtml = '';

      qrHtml += '<table style="';
      qrHtml += ' border-width: 0px; border-style: none;';
      qrHtml += ' border-collapse: collapse;';
      qrHtml += ' padding: 0px; margin: ' + margin + 'px;';
      qrHtml += '">';
      qrHtml += '<tbody>';

      for (var r = 0; r < _this.getModuleCount(); r += 1) {

        qrHtml += '<tr>';

        for (var c = 0; c < _this.getModuleCount(); c += 1) {
          qrHtml += '<td style="';
          qrHtml += ' border-width: 0px; border-style: none;';
          qrHtml += ' border-collapse: collapse;';
          qrHtml += ' padding: 0px; margin: 0px;';
          qrHtml += ' width: ' + cellSize + 'px;';
          qrHtml += ' height: ' + cellSize + 'px;';
          qrHtml += ' background-color: ';
          qrHtml += _this.isDark(r, c)? '#000000' : '#ffffff';
          qrHtml += ';';
          qrHtml += '"/>';
        }

        qrHtml += '</tr>';
      }

      qrHtml += '</tbody>';
      qrHtml += '</table>';

      return qrHtml;
    };

    _this.createSvgTag = function(cellSize, margin, alt, title) {

      var opts = {};
      if (typeof arguments[0] == 'object') {
        // Called by options.
        opts = arguments[0];
        // overwrite cellSize and margin.
        cellSize = opts.cellSize;
        margin = opts.margin;
        alt = opts.alt;
        title = opts.title;
      }

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      // Compose alt property surrogate
      alt = (typeof alt === 'string') ? {text: alt} : alt || {};
      alt.text = alt.text || null;
      alt.id = (alt.text) ? alt.id || 'qrcode-description' : null;

      // Compose title property surrogate
      title = (typeof title === 'string') ? {text: title} : title || {};
      title.text = title.text || null;
      title.id = (title.text) ? title.id || 'qrcode-title' : null;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var c, mc, r, mr, qrSvg='', rect;

      rect = 'l' + cellSize + ',0 0,' + cellSize +
        ' -' + cellSize + ',0 0,-' + cellSize + 'z ';

      qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
      qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : '';
      qrSvg += ' viewBox="0 0 ' + size + ' ' + size + '" ';
      qrSvg += ' preserveAspectRatio="xMinYMin meet"';
      qrSvg += (title.text || alt.text) ? ' role="img" aria-labelledby="' +
          escapeXml([title.id, alt.id].join(' ').trim() ) + '"' : '';
      qrSvg += '>';
      qrSvg += (title.text) ? '<title id="' + escapeXml(title.id) + '">' +
          escapeXml(title.text) + '</title>' : '';
      qrSvg += (alt.text) ? '<description id="' + escapeXml(alt.id) + '">' +
          escapeXml(alt.text) + '</description>' : '';
      qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
      qrSvg += '<path d="';

      for (r = 0; r < _this.getModuleCount(); r += 1) {
        mr = r * cellSize + margin;
        for (c = 0; c < _this.getModuleCount(); c += 1) {
          if (_this.isDark(r, c) ) {
            mc = c*cellSize+margin;
            qrSvg += 'M' + mc + ',' + mr + rect;
          }
        }
      }

      qrSvg += '" stroke="transparent" fill="black"/>';
      qrSvg += '</svg>';

      return qrSvg;
    };

    _this.createDataURL = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      return createDataURL(size, size, function(x, y) {
        if (min <= x && x < max && min <= y && y < max) {
          var c = Math.floor( (x - min) / cellSize);
          var r = Math.floor( (y - min) / cellSize);
          return _this.isDark(r, c)? 0 : 1;
        } else {
          return 1;
        }
      } );
    };

    _this.createImgTag = function(cellSize, margin, alt) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;

      var img = '';
      img += '<img';
      img += '\u0020src="';
      img += _this.createDataURL(cellSize, margin);
      img += '"';
      img += '\u0020width="';
      img += size;
      img += '"';
      img += '\u0020height="';
      img += size;
      img += '"';
      if (alt) {
        img += '\u0020alt="';
        img += escapeXml(alt);
        img += '"';
      }
      img += '/>';

      return img;
    };

    var escapeXml = function(s) {
      var escaped = '';
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charAt(i);
        switch(c) {
        case '<': escaped += '&lt;'; break;
        case '>': escaped += '&gt;'; break;
        case '&': escaped += '&amp;'; break;
        case '"': escaped += '&quot;'; break;
        default : escaped += c; break;
        }
      }
      return escaped;
    };

    var _createHalfASCII = function(margin) {
      var cellSize = 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r1, r2, p;

      var blocks = {
        '██': '█',
        '█ ': '▀',
        ' █': '▄',
        '  ': ' '
      };

      var blocksLastLineNoMargin = {
        '██': '▀',
        '█ ': '▀',
        ' █': ' ',
        '  ': ' '
      };

      var ascii = '';
      for (y = 0; y < size; y += 2) {
        r1 = Math.floor((y - min) / cellSize);
        r2 = Math.floor((y + 1 - min) / cellSize);
        for (x = 0; x < size; x += 1) {
          p = '█';

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
            p = ' ';
          }

          if (min <= x && x < max && min <= y+1 && y+1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
            p += ' ';
          }
          else {
            p += '█';
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          ascii += (margin < 1 && y+1 >= max) ? blocksLastLineNoMargin[p] : blocks[p];
        }

        ascii += '\n';
      }

      if (size % 2 && margin > 0) {
        return ascii.substring(0, ascii.length - size - 1) + Array(size+1).join('▀');
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.createASCII = function(cellSize, margin) {
      cellSize = cellSize || 1;

      if (cellSize < 2) {
        return _createHalfASCII(margin);
      }

      cellSize -= 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r, p;

      var white = Array(cellSize+1).join('██');
      var black = Array(cellSize+1).join('  ');

      var ascii = '';
      var line = '';
      for (y = 0; y < size; y += 1) {
        r = Math.floor( (y - min) / cellSize);
        line = '';
        for (x = 0; x < size; x += 1) {
          p = 1;

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
            p = 0;
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          line += p ? white : black;
        }

        for (r = 0; r < cellSize; r += 1) {
          ascii += line + '\n';
        }
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.renderTo2dContext = function(context, cellSize) {
      cellSize = cellSize || 2;
      var length = _this.getModuleCount();
      for (var row = 0; row < length; row++) {
        for (var col = 0; col < length; col++) {
          context.fillStyle = _this.isDark(row, col) ? 'black' : 'white';
          context.fillRect(row * cellSize, col * cellSize, cellSize, cellSize);
        }
      }
    }

    return _this;
  };

  //---------------------------------------------------------------------
  // qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytesFuncs = {
    'default' : function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        bytes.push(c & 0xff);
      }
      return bytes;
    }
  };

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['default'];

  //---------------------------------------------------------------------
  // qrcode.createStringToBytes
  //---------------------------------------------------------------------

  /**
   * @param unicodeData base64 string of byte array.
   * [16bit Unicode],[16bit Bytes], ...
   * @param numChars
   */
  qrcode.createStringToBytes = function(unicodeData, numChars) {

    // create conversion map.

    var unicodeMap = function() {

      var bin = base64DecodeInputStream(unicodeData);
      var read = function() {
        var b = bin.read();
        if (b == -1) throw 'eof';
        return b;
      };

      var count = 0;
      var unicodeMap = {};
      while (true) {
        var b0 = bin.read();
        if (b0 == -1) break;
        var b1 = read();
        var b2 = read();
        var b3 = read();
        var k = String.fromCharCode( (b0 << 8) | b1);
        var v = (b2 << 8) | b3;
        unicodeMap[k] = v;
        count += 1;
      }
      if (count != numChars) {
        throw count + ' != ' + numChars;
      }

      return unicodeMap;
    }();

    var unknownChar = '?'.charCodeAt(0);

    return function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        if (c < 128) {
          bytes.push(c);
        } else {
          var b = unicodeMap[s.charAt(i)];
          if (typeof b == 'number') {
            if ( (b & 0xff) == b) {
              // 1byte
              bytes.push(b);
            } else {
              // 2bytes
              bytes.push(b >>> 8);
              bytes.push(b & 0xff);
            }
          } else {
            bytes.push(unknownChar);
          }
        }
      }
      return bytes;
    };
  };

  //---------------------------------------------------------------------
  // QRMode
  //---------------------------------------------------------------------

  var QRMode = {
    MODE_NUMBER :    1 << 0,
    MODE_ALPHA_NUM : 1 << 1,
    MODE_8BIT_BYTE : 1 << 2,
    MODE_KANJI :     1 << 3
  };

  //---------------------------------------------------------------------
  // QRErrorCorrectionLevel
  //---------------------------------------------------------------------

  var QRErrorCorrectionLevel = {
    L : 1,
    M : 0,
    Q : 3,
    H : 2
  };

  //---------------------------------------------------------------------
  // QRMaskPattern
  //---------------------------------------------------------------------

  var QRMaskPattern = {
    PATTERN000 : 0,
    PATTERN001 : 1,
    PATTERN010 : 2,
    PATTERN011 : 3,
    PATTERN100 : 4,
    PATTERN101 : 5,
    PATTERN110 : 6,
    PATTERN111 : 7
  };

  //---------------------------------------------------------------------
  // QRUtil
  //---------------------------------------------------------------------

  var QRUtil = function() {

    var PATTERN_POSITION_TABLE = [
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
      [6, 30, 54],
      [6, 32, 58],
      [6, 34, 62],
      [6, 26, 46, 66],
      [6, 26, 48, 70],
      [6, 26, 50, 74],
      [6, 30, 54, 78],
      [6, 30, 56, 82],
      [6, 30, 58, 86],
      [6, 34, 62, 90],
      [6, 28, 50, 72, 94],
      [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102],
      [6, 28, 54, 80, 106],
      [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114],
      [6, 34, 62, 90, 118],
      [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126],
      [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134],
      [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142],
      [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150],
      [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158],
      [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166],
      [6, 30, 58, 86, 114, 142, 170]
    ];
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

    var _this = {};

    var getBCHDigit = function(data) {
      var digit = 0;
      while (data != 0) {
        digit += 1;
        data >>>= 1;
      }
      return digit;
    };

    _this.getBCHTypeInfo = function(data) {
      var d = data << 10;
      while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
        d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15) ) );
      }
      return ( (data << 10) | d) ^ G15_MASK;
    };

    _this.getBCHTypeNumber = function(data) {
      var d = data << 12;
      while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
        d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18) ) );
      }
      return (data << 12) | d;
    };

    _this.getPatternPosition = function(typeNumber) {
      return PATTERN_POSITION_TABLE[typeNumber - 1];
    };

    _this.getMaskFunction = function(maskPattern) {

      switch (maskPattern) {

      case QRMaskPattern.PATTERN000 :
        return function(i, j) { return (i + j) % 2 == 0; };
      case QRMaskPattern.PATTERN001 :
        return function(i, j) { return i % 2 == 0; };
      case QRMaskPattern.PATTERN010 :
        return function(i, j) { return j % 3 == 0; };
      case QRMaskPattern.PATTERN011 :
        return function(i, j) { return (i + j) % 3 == 0; };
      case QRMaskPattern.PATTERN100 :
        return function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 == 0; };
      case QRMaskPattern.PATTERN101 :
        return function(i, j) { return (i * j) % 2 + (i * j) % 3 == 0; };
      case QRMaskPattern.PATTERN110 :
        return function(i, j) { return ( (i * j) % 2 + (i * j) % 3) % 2 == 0; };
      case QRMaskPattern.PATTERN111 :
        return function(i, j) { return ( (i * j) % 3 + (i + j) % 2) % 2 == 0; };

      default :
        throw 'bad maskPattern:' + maskPattern;
      }
    };

    _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
      var a = qrPolynomial([1], 0);
      for (var i = 0; i < errorCorrectLength; i += 1) {
        a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0) );
      }
      return a;
    };

    _this.getLengthInBits = function(mode, type) {

      if (1 <= type && type < 10) {

        // 1 - 9

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 10;
        case QRMode.MODE_ALPHA_NUM : return 9;
        case QRMode.MODE_8BIT_BYTE : return 8;
        case QRMode.MODE_KANJI     : return 8;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 27) {

        // 10 - 26

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 12;
        case QRMode.MODE_ALPHA_NUM : return 11;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 10;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 41) {

        // 27 - 40

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 14;
        case QRMode.MODE_ALPHA_NUM : return 13;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 12;
        default :
          throw 'mode:' + mode;
        }

      } else {
        throw 'type:' + type;
      }
    };

    _this.getLostPoint = function(qrcode) {

      var moduleCount = qrcode.getModuleCount();

      var lostPoint = 0;

      // LEVEL1

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount; col += 1) {

          var sameCount = 0;
          var dark = qrcode.isDark(row, col);

          for (var r = -1; r <= 1; r += 1) {

            if (row + r < 0 || moduleCount <= row + r) {
              continue;
            }

            for (var c = -1; c <= 1; c += 1) {

              if (col + c < 0 || moduleCount <= col + c) {
                continue;
              }

              if (r == 0 && c == 0) {
                continue;
              }

              if (dark == qrcode.isDark(row + r, col + c) ) {
                sameCount += 1;
              }
            }
          }

          if (sameCount > 5) {
            lostPoint += (3 + sameCount - 5);
          }
        }
      };

      // LEVEL2

      for (var row = 0; row < moduleCount - 1; row += 1) {
        for (var col = 0; col < moduleCount - 1; col += 1) {
          var count = 0;
          if (qrcode.isDark(row, col) ) count += 1;
          if (qrcode.isDark(row + 1, col) ) count += 1;
          if (qrcode.isDark(row, col + 1) ) count += 1;
          if (qrcode.isDark(row + 1, col + 1) ) count += 1;
          if (count == 0 || count == 4) {
            lostPoint += 3;
          }
        }
      }

      // LEVEL3

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount - 6; col += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row, col + 1)
              &&  qrcode.isDark(row, col + 2)
              &&  qrcode.isDark(row, col + 3)
              &&  qrcode.isDark(row, col + 4)
              && !qrcode.isDark(row, col + 5)
              &&  qrcode.isDark(row, col + 6) ) {
            lostPoint += 40;
          }
        }
      }

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount - 6; row += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row + 1, col)
              &&  qrcode.isDark(row + 2, col)
              &&  qrcode.isDark(row + 3, col)
              &&  qrcode.isDark(row + 4, col)
              && !qrcode.isDark(row + 5, col)
              &&  qrcode.isDark(row + 6, col) ) {
            lostPoint += 40;
          }
        }
      }

      // LEVEL4

      var darkCount = 0;

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount; row += 1) {
          if (qrcode.isDark(row, col) ) {
            darkCount += 1;
          }
        }
      }

      var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
      lostPoint += ratio * 10;

      return lostPoint;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // QRMath
  //---------------------------------------------------------------------

  var QRMath = function() {

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    // initialize tables
    for (var i = 0; i < 8; i += 1) {
      EXP_TABLE[i] = 1 << i;
    }
    for (var i = 8; i < 256; i += 1) {
      EXP_TABLE[i] = EXP_TABLE[i - 4]
        ^ EXP_TABLE[i - 5]
        ^ EXP_TABLE[i - 6]
        ^ EXP_TABLE[i - 8];
    }
    for (var i = 0; i < 255; i += 1) {
      LOG_TABLE[EXP_TABLE[i] ] = i;
    }

    var _this = {};

    _this.glog = function(n) {

      if (n < 1) {
        throw 'glog(' + n + ')';
      }

      return LOG_TABLE[n];
    };

    _this.gexp = function(n) {

      while (n < 0) {
        n += 255;
      }

      while (n >= 256) {
        n -= 255;
      }

      return EXP_TABLE[n];
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrPolynomial
  //---------------------------------------------------------------------

  function qrPolynomial(num, shift) {

    if (typeof num.length == 'undefined') {
      throw num.length + '/' + shift;
    }

    var _num = function() {
      var offset = 0;
      while (offset < num.length && num[offset] == 0) {
        offset += 1;
      }
      var _num = new Array(num.length - offset + shift);
      for (var i = 0; i < num.length - offset; i += 1) {
        _num[i] = num[i + offset];
      }
      return _num;
    }();

    var _this = {};

    _this.getAt = function(index) {
      return _num[index];
    };

    _this.getLength = function() {
      return _num.length;
    };

    _this.multiply = function(e) {

      var num = new Array(_this.getLength() + e.getLength() - 1);

      for (var i = 0; i < _this.getLength(); i += 1) {
        for (var j = 0; j < e.getLength(); j += 1) {
          num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i) ) + QRMath.glog(e.getAt(j) ) );
        }
      }

      return qrPolynomial(num, 0);
    };

    _this.mod = function(e) {

      if (_this.getLength() - e.getLength() < 0) {
        return _this;
      }

      var ratio = QRMath.glog(_this.getAt(0) ) - QRMath.glog(e.getAt(0) );

      var num = new Array(_this.getLength() );
      for (var i = 0; i < _this.getLength(); i += 1) {
        num[i] = _this.getAt(i);
      }

      for (var i = 0; i < e.getLength(); i += 1) {
        num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i) ) + ratio);
      }

      // recursive call
      return qrPolynomial(num, 0).mod(e);
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // QRRSBlock
  //---------------------------------------------------------------------

  var QRRSBlock = function() {

    var RS_BLOCK_TABLE = [

      // L
      // M
      // Q
      // H

      // 1
      [1, 26, 19],
      [1, 26, 16],
      [1, 26, 13],
      [1, 26, 9],

      // 2
      [1, 44, 34],
      [1, 44, 28],
      [1, 44, 22],
      [1, 44, 16],

      // 3
      [1, 70, 55],
      [1, 70, 44],
      [2, 35, 17],
      [2, 35, 13],

      // 4
      [1, 100, 80],
      [2, 50, 32],
      [2, 50, 24],
      [4, 25, 9],

      // 5
      [1, 134, 108],
      [2, 67, 43],
      [2, 33, 15, 2, 34, 16],
      [2, 33, 11, 2, 34, 12],

      // 6
      [2, 86, 68],
      [4, 43, 27],
      [4, 43, 19],
      [4, 43, 15],

      // 7
      [2, 98, 78],
      [4, 49, 31],
      [2, 32, 14, 4, 33, 15],
      [4, 39, 13, 1, 40, 14],

      // 8
      [2, 121, 97],
      [2, 60, 38, 2, 61, 39],
      [4, 40, 18, 2, 41, 19],
      [4, 40, 14, 2, 41, 15],

      // 9
      [2, 146, 116],
      [3, 58, 36, 2, 59, 37],
      [4, 36, 16, 4, 37, 17],
      [4, 36, 12, 4, 37, 13],

      // 10
      [2, 86, 68, 2, 87, 69],
      [4, 69, 43, 1, 70, 44],
      [6, 43, 19, 2, 44, 20],
      [6, 43, 15, 2, 44, 16],

      // 11
      [4, 101, 81],
      [1, 80, 50, 4, 81, 51],
      [4, 50, 22, 4, 51, 23],
      [3, 36, 12, 8, 37, 13],

      // 12
      [2, 116, 92, 2, 117, 93],
      [6, 58, 36, 2, 59, 37],
      [4, 46, 20, 6, 47, 21],
      [7, 42, 14, 4, 43, 15],

      // 13
      [4, 133, 107],
      [8, 59, 37, 1, 60, 38],
      [8, 44, 20, 4, 45, 21],
      [12, 33, 11, 4, 34, 12],

      // 14
      [3, 145, 115, 1, 146, 116],
      [4, 64, 40, 5, 65, 41],
      [11, 36, 16, 5, 37, 17],
      [11, 36, 12, 5, 37, 13],

      // 15
      [5, 109, 87, 1, 110, 88],
      [5, 65, 41, 5, 66, 42],
      [5, 54, 24, 7, 55, 25],
      [11, 36, 12, 7, 37, 13],

      // 16
      [5, 122, 98, 1, 123, 99],
      [7, 73, 45, 3, 74, 46],
      [15, 43, 19, 2, 44, 20],
      [3, 45, 15, 13, 46, 16],

      // 17
      [1, 135, 107, 5, 136, 108],
      [10, 74, 46, 1, 75, 47],
      [1, 50, 22, 15, 51, 23],
      [2, 42, 14, 17, 43, 15],

      // 18
      [5, 150, 120, 1, 151, 121],
      [9, 69, 43, 4, 70, 44],
      [17, 50, 22, 1, 51, 23],
      [2, 42, 14, 19, 43, 15],

      // 19
      [3, 141, 113, 4, 142, 114],
      [3, 70, 44, 11, 71, 45],
      [17, 47, 21, 4, 48, 22],
      [9, 39, 13, 16, 40, 14],

      // 20
      [3, 135, 107, 5, 136, 108],
      [3, 67, 41, 13, 68, 42],
      [15, 54, 24, 5, 55, 25],
      [15, 43, 15, 10, 44, 16],

      // 21
      [4, 144, 116, 4, 145, 117],
      [17, 68, 42],
      [17, 50, 22, 6, 51, 23],
      [19, 46, 16, 6, 47, 17],

      // 22
      [2, 139, 111, 7, 140, 112],
      [17, 74, 46],
      [7, 54, 24, 16, 55, 25],
      [34, 37, 13],

      // 23
      [4, 151, 121, 5, 152, 122],
      [4, 75, 47, 14, 76, 48],
      [11, 54, 24, 14, 55, 25],
      [16, 45, 15, 14, 46, 16],

      // 24
      [6, 147, 117, 4, 148, 118],
      [6, 73, 45, 14, 74, 46],
      [11, 54, 24, 16, 55, 25],
      [30, 46, 16, 2, 47, 17],

      // 25
      [8, 132, 106, 4, 133, 107],
      [8, 75, 47, 13, 76, 48],
      [7, 54, 24, 22, 55, 25],
      [22, 45, 15, 13, 46, 16],

      // 26
      [10, 142, 114, 2, 143, 115],
      [19, 74, 46, 4, 75, 47],
      [28, 50, 22, 6, 51, 23],
      [33, 46, 16, 4, 47, 17],

      // 27
      [8, 152, 122, 4, 153, 123],
      [22, 73, 45, 3, 74, 46],
      [8, 53, 23, 26, 54, 24],
      [12, 45, 15, 28, 46, 16],

      // 28
      [3, 147, 117, 10, 148, 118],
      [3, 73, 45, 23, 74, 46],
      [4, 54, 24, 31, 55, 25],
      [11, 45, 15, 31, 46, 16],

      // 29
      [7, 146, 116, 7, 147, 117],
      [21, 73, 45, 7, 74, 46],
      [1, 53, 23, 37, 54, 24],
      [19, 45, 15, 26, 46, 16],

      // 30
      [5, 145, 115, 10, 146, 116],
      [19, 75, 47, 10, 76, 48],
      [15, 54, 24, 25, 55, 25],
      [23, 45, 15, 25, 46, 16],

      // 31
      [13, 145, 115, 3, 146, 116],
      [2, 74, 46, 29, 75, 47],
      [42, 54, 24, 1, 55, 25],
      [23, 45, 15, 28, 46, 16],

      // 32
      [17, 145, 115],
      [10, 74, 46, 23, 75, 47],
      [10, 54, 24, 35, 55, 25],
      [19, 45, 15, 35, 46, 16],

      // 33
      [17, 145, 115, 1, 146, 116],
      [14, 74, 46, 21, 75, 47],
      [29, 54, 24, 19, 55, 25],
      [11, 45, 15, 46, 46, 16],

      // 34
      [13, 145, 115, 6, 146, 116],
      [14, 74, 46, 23, 75, 47],
      [44, 54, 24, 7, 55, 25],
      [59, 46, 16, 1, 47, 17],

      // 35
      [12, 151, 121, 7, 152, 122],
      [12, 75, 47, 26, 76, 48],
      [39, 54, 24, 14, 55, 25],
      [22, 45, 15, 41, 46, 16],

      // 36
      [6, 151, 121, 14, 152, 122],
      [6, 75, 47, 34, 76, 48],
      [46, 54, 24, 10, 55, 25],
      [2, 45, 15, 64, 46, 16],

      // 37
      [17, 152, 122, 4, 153, 123],
      [29, 74, 46, 14, 75, 47],
      [49, 54, 24, 10, 55, 25],
      [24, 45, 15, 46, 46, 16],

      // 38
      [4, 152, 122, 18, 153, 123],
      [13, 74, 46, 32, 75, 47],
      [48, 54, 24, 14, 55, 25],
      [42, 45, 15, 32, 46, 16],

      // 39
      [20, 147, 117, 4, 148, 118],
      [40, 75, 47, 7, 76, 48],
      [43, 54, 24, 22, 55, 25],
      [10, 45, 15, 67, 46, 16],

      // 40
      [19, 148, 118, 6, 149, 119],
      [18, 75, 47, 31, 76, 48],
      [34, 54, 24, 34, 55, 25],
      [20, 45, 15, 61, 46, 16]
    ];

    var qrRSBlock = function(totalCount, dataCount) {
      var _this = {};
      _this.totalCount = totalCount;
      _this.dataCount = dataCount;
      return _this;
    };

    var _this = {};

    var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {

      switch(errorCorrectionLevel) {
      case QRErrorCorrectionLevel.L :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
      case QRErrorCorrectionLevel.M :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
      case QRErrorCorrectionLevel.Q :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
      case QRErrorCorrectionLevel.H :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
      default :
        return undefined;
      }
    };

    _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {

      var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);

      if (typeof rsBlock == 'undefined') {
        throw 'bad rs block @ typeNumber:' + typeNumber +
            '/errorCorrectionLevel:' + errorCorrectionLevel;
      }

      var length = rsBlock.length / 3;

      var list = [];

      for (var i = 0; i < length; i += 1) {

        var count = rsBlock[i * 3 + 0];
        var totalCount = rsBlock[i * 3 + 1];
        var dataCount = rsBlock[i * 3 + 2];

        for (var j = 0; j < count; j += 1) {
          list.push(qrRSBlock(totalCount, dataCount) );
        }
      }

      return list;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrBitBuffer
  //---------------------------------------------------------------------

  var qrBitBuffer = function() {

    var _buffer = [];
    var _length = 0;

    var _this = {};

    _this.getBuffer = function() {
      return _buffer;
    };

    _this.getAt = function(index) {
      var bufIndex = Math.floor(index / 8);
      return ( (_buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
    };

    _this.put = function(num, length) {
      for (var i = 0; i < length; i += 1) {
        _this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
      }
    };

    _this.getLengthInBits = function() {
      return _length;
    };

    _this.putBit = function(bit) {

      var bufIndex = Math.floor(_length / 8);
      if (_buffer.length <= bufIndex) {
        _buffer.push(0);
      }

      if (bit) {
        _buffer[bufIndex] |= (0x80 >>> (_length % 8) );
      }

      _length += 1;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrNumber
  //---------------------------------------------------------------------

  var qrNumber = function(data) {

    var _mode = QRMode.MODE_NUMBER;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var data = _data;

      var i = 0;

      while (i + 2 < data.length) {
        buffer.put(strToNum(data.substring(i, i + 3) ), 10);
        i += 3;
      }

      if (i < data.length) {
        if (data.length - i == 1) {
          buffer.put(strToNum(data.substring(i, i + 1) ), 4);
        } else if (data.length - i == 2) {
          buffer.put(strToNum(data.substring(i, i + 2) ), 7);
        }
      }
    };

    var strToNum = function(s) {
      var num = 0;
      for (var i = 0; i < s.length; i += 1) {
        num = num * 10 + chatToNum(s.charAt(i) );
      }
      return num;
    };

    var chatToNum = function(c) {
      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      }
      throw 'illegal char :' + c;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrAlphaNum
  //---------------------------------------------------------------------

  var qrAlphaNum = function(data) {

    var _mode = QRMode.MODE_ALPHA_NUM;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var s = _data;

      var i = 0;

      while (i + 1 < s.length) {
        buffer.put(
          getCode(s.charAt(i) ) * 45 +
          getCode(s.charAt(i + 1) ), 11);
        i += 2;
      }

      if (i < s.length) {
        buffer.put(getCode(s.charAt(i) ), 6);
      }
    };

    var getCode = function(c) {

      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      } else if ('A' <= c && c <= 'Z') {
        return c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
      } else {
        switch (c) {
        case ' ' : return 36;
        case '$' : return 37;
        case '%' : return 38;
        case '*' : return 39;
        case '+' : return 40;
        case '-' : return 41;
        case '.' : return 42;
        case '/' : return 43;
        case ':' : return 44;
        default :
          throw 'illegal char :' + c;
        }
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qr8BitByte
  //---------------------------------------------------------------------

  var qr8BitByte = function(data) {

    var _mode = QRMode.MODE_8BIT_BYTE;
    var _data = data;
    var _bytes = qrcode.stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _bytes.length;
    };

    _this.write = function(buffer) {
      for (var i = 0; i < _bytes.length; i += 1) {
        buffer.put(_bytes[i], 8);
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrKanji
  //---------------------------------------------------------------------

  var qrKanji = function(data) {

    var _mode = QRMode.MODE_KANJI;
    var _data = data;

    var stringToBytes = qrcode.stringToBytesFuncs['SJIS'];
    if (!stringToBytes) {
      throw 'sjis not supported.';
    }
    !function(c, code) {
      // self test for sjis support.
      var test = stringToBytes(c);
      if (test.length != 2 || ( (test[0] << 8) | test[1]) != code) {
        throw 'sjis not supported.';
      }
    }('\u53cb', 0x9746);

    var _bytes = stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return ~~(_bytes.length / 2);
    };

    _this.write = function(buffer) {

      var data = _bytes;

      var i = 0;

      while (i + 1 < data.length) {

        var c = ( (0xff & data[i]) << 8) | (0xff & data[i + 1]);

        if (0x8140 <= c && c <= 0x9FFC) {
          c -= 0x8140;
        } else if (0xE040 <= c && c <= 0xEBBF) {
          c -= 0xC140;
        } else {
          throw 'illegal char at ' + (i + 1) + '/' + c;
        }

        c = ( (c >>> 8) & 0xff) * 0xC0 + (c & 0xff);

        buffer.put(c, 13);

        i += 2;
      }

      if (i < data.length) {
        throw 'illegal char at ' + (i + 1);
      }
    };

    return _this;
  };

  //=====================================================================
  // GIF Support etc.
  //

  //---------------------------------------------------------------------
  // byteArrayOutputStream
  //---------------------------------------------------------------------

  var byteArrayOutputStream = function() {

    var _bytes = [];

    var _this = {};

    _this.writeByte = function(b) {
      _bytes.push(b & 0xff);
    };

    _this.writeShort = function(i) {
      _this.writeByte(i);
      _this.writeByte(i >>> 8);
    };

    _this.writeBytes = function(b, off, len) {
      off = off || 0;
      len = len || b.length;
      for (var i = 0; i < len; i += 1) {
        _this.writeByte(b[i + off]);
      }
    };

    _this.writeString = function(s) {
      for (var i = 0; i < s.length; i += 1) {
        _this.writeByte(s.charCodeAt(i) );
      }
    };

    _this.toByteArray = function() {
      return _bytes;
    };

    _this.toString = function() {
      var s = '';
      s += '[';
      for (var i = 0; i < _bytes.length; i += 1) {
        if (i > 0) {
          s += ',';
        }
        s += _bytes[i];
      }
      s += ']';
      return s;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64EncodeOutputStream
  //---------------------------------------------------------------------

  var base64EncodeOutputStream = function() {

    var _buffer = 0;
    var _buflen = 0;
    var _length = 0;
    var _base64 = '';

    var _this = {};

    var writeEncoded = function(b) {
      _base64 += String.fromCharCode(encode(b & 0x3f) );
    };

    var encode = function(n) {
      if (n < 0) {
        // error.
      } else if (n < 26) {
        return 0x41 + n;
      } else if (n < 52) {
        return 0x61 + (n - 26);
      } else if (n < 62) {
        return 0x30 + (n - 52);
      } else if (n == 62) {
        return 0x2b;
      } else if (n == 63) {
        return 0x2f;
      }
      throw 'n:' + n;
    };

    _this.writeByte = function(n) {

      _buffer = (_buffer << 8) | (n & 0xff);
      _buflen += 8;
      _length += 1;

      while (_buflen >= 6) {
        writeEncoded(_buffer >>> (_buflen - 6) );
        _buflen -= 6;
      }
    };

    _this.flush = function() {

      if (_buflen > 0) {
        writeEncoded(_buffer << (6 - _buflen) );
        _buffer = 0;
        _buflen = 0;
      }

      if (_length % 3 != 0) {
        // padding
        var padlen = 3 - _length % 3;
        for (var i = 0; i < padlen; i += 1) {
          _base64 += '=';
        }
      }
    };

    _this.toString = function() {
      return _base64;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64DecodeInputStream
  //---------------------------------------------------------------------

  var base64DecodeInputStream = function(str) {

    var _str = str;
    var _pos = 0;
    var _buffer = 0;
    var _buflen = 0;

    var _this = {};

    _this.read = function() {

      while (_buflen < 8) {

        if (_pos >= _str.length) {
          if (_buflen == 0) {
            return -1;
          }
          throw 'unexpected end of file./' + _buflen;
        }

        var c = _str.charAt(_pos);
        _pos += 1;

        if (c == '=') {
          _buflen = 0;
          return -1;
        } else if (c.match(/^\s$/) ) {
          // ignore if whitespace.
          continue;
        }

        _buffer = (_buffer << 6) | decode(c.charCodeAt(0) );
        _buflen += 6;
      }

      var n = (_buffer >>> (_buflen - 8) ) & 0xff;
      _buflen -= 8;
      return n;
    };

    var decode = function(c) {
      if (0x41 <= c && c <= 0x5a) {
        return c - 0x41;
      } else if (0x61 <= c && c <= 0x7a) {
        return c - 0x61 + 26;
      } else if (0x30 <= c && c <= 0x39) {
        return c - 0x30 + 52;
      } else if (c == 0x2b) {
        return 62;
      } else if (c == 0x2f) {
        return 63;
      } else {
        throw 'c:' + c;
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // gifImage (B/W)
  //---------------------------------------------------------------------

  var gifImage = function(width, height) {

    var _width = width;
    var _height = height;
    var _data = new Array(width * height);

    var _this = {};

    _this.setPixel = function(x, y, pixel) {
      _data[y * _width + x] = pixel;
    };

    _this.write = function(out) {

      //---------------------------------
      // GIF Signature

      out.writeString('GIF87a');

      //---------------------------------
      // Screen Descriptor

      out.writeShort(_width);
      out.writeShort(_height);

      out.writeByte(0x80); // 2bit
      out.writeByte(0);
      out.writeByte(0);

      //---------------------------------
      // Global Color Map

      // black
      out.writeByte(0x00);
      out.writeByte(0x00);
      out.writeByte(0x00);

      // white
      out.writeByte(0xff);
      out.writeByte(0xff);
      out.writeByte(0xff);

      //---------------------------------
      // Image Descriptor

      out.writeString(',');
      out.writeShort(0);
      out.writeShort(0);
      out.writeShort(_width);
      out.writeShort(_height);
      out.writeByte(0);

      //---------------------------------
      // Local Color Map

      //---------------------------------
      // Raster Data

      var lzwMinCodeSize = 2;
      var raster = getLZWRaster(lzwMinCodeSize);

      out.writeByte(lzwMinCodeSize);

      var offset = 0;

      while (raster.length - offset > 255) {
        out.writeByte(255);
        out.writeBytes(raster, offset, 255);
        offset += 255;
      }

      out.writeByte(raster.length - offset);
      out.writeBytes(raster, offset, raster.length - offset);
      out.writeByte(0x00);

      //---------------------------------
      // GIF Terminator
      out.writeString(';');
    };

    var bitOutputStream = function(out) {

      var _out = out;
      var _bitLength = 0;
      var _bitBuffer = 0;

      var _this = {};

      _this.write = function(data, length) {

        if ( (data >>> length) != 0) {
          throw 'length over';
        }

        while (_bitLength + length >= 8) {
          _out.writeByte(0xff & ( (data << _bitLength) | _bitBuffer) );
          length -= (8 - _bitLength);
          data >>>= (8 - _bitLength);
          _bitBuffer = 0;
          _bitLength = 0;
        }

        _bitBuffer = (data << _bitLength) | _bitBuffer;
        _bitLength = _bitLength + length;
      };

      _this.flush = function() {
        if (_bitLength > 0) {
          _out.writeByte(_bitBuffer);
        }
      };

      return _this;
    };

    var getLZWRaster = function(lzwMinCodeSize) {

      var clearCode = 1 << lzwMinCodeSize;
      var endCode = (1 << lzwMinCodeSize) + 1;
      var bitLength = lzwMinCodeSize + 1;

      // Setup LZWTable
      var table = lzwTable();

      for (var i = 0; i < clearCode; i += 1) {
        table.add(String.fromCharCode(i) );
      }
      table.add(String.fromCharCode(clearCode) );
      table.add(String.fromCharCode(endCode) );

      var byteOut = byteArrayOutputStream();
      var bitOut = bitOutputStream(byteOut);

      // clear code
      bitOut.write(clearCode, bitLength);

      var dataIndex = 0;

      var s = String.fromCharCode(_data[dataIndex]);
      dataIndex += 1;

      while (dataIndex < _data.length) {

        var c = String.fromCharCode(_data[dataIndex]);
        dataIndex += 1;

        if (table.contains(s + c) ) {

          s = s + c;

        } else {

          bitOut.write(table.indexOf(s), bitLength);

          if (table.size() < 0xfff) {

            if (table.size() == (1 << bitLength) ) {
              bitLength += 1;
            }

            table.add(s + c);
          }

          s = c;
        }
      }

      bitOut.write(table.indexOf(s), bitLength);

      // end code
      bitOut.write(endCode, bitLength);

      bitOut.flush();

      return byteOut.toByteArray();
    };

    var lzwTable = function() {

      var _map = {};
      var _size = 0;

      var _this = {};

      _this.add = function(key) {
        if (_this.contains(key) ) {
          throw 'dup key:' + key;
        }
        _map[key] = _size;
        _size += 1;
      };

      _this.size = function() {
        return _size;
      };

      _this.indexOf = function(key) {
        return _map[key];
      };

      _this.contains = function(key) {
        return typeof _map[key] != 'undefined';
      };

      return _this;
    };

    return _this;
  };

  var createDataURL = function(width, height, getPixel) {
    var gif = gifImage(width, height);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        gif.setPixel(x, y, getPixel(x, y) );
      }
    }

    var b = byteArrayOutputStream();
    gif.write(b);

    var base64 = base64EncodeOutputStream();
    var bytes = b.toByteArray();
    for (var i = 0; i < bytes.length; i += 1) {
      base64.writeByte(bytes[i]);
    }
    base64.flush();

    return 'data:image/gif;base64,' + base64;
  };

  //---------------------------------------------------------------------
  // returns qrcode function.

  return qrcode;
}();

// multibyte support
!function() {

  qrcode.stringToBytesFuncs['UTF-8'] = function(s) {
    // http://stackoverflow.com/questions/18729405/how-to-convert-utf8-string-to-byte-array
    function toUTF8Array(str) {
      var utf8 = [];
      for (var i=0; i < str.length; i++) {
        var charcode = str.charCodeAt(i);
        if (charcode < 0x80) utf8.push(charcode);
        else if (charcode < 0x800) {
          utf8.push(0xc0 | (charcode >> 6),
              0x80 | (charcode & 0x3f));
        }
        else if (charcode < 0xd800 || charcode >= 0xe000) {
          utf8.push(0xe0 | (charcode >> 12),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
        // surrogate pair
        else {
          i++;
          // UTF-16 encodes 0x10000-0x10FFFF by
          // subtracting 0x10000 and splitting the
          // 20 bits of 0x0-0xFFFFF into two halves
          charcode = 0x10000 + (((charcode & 0x3ff)<<10)
            | (str.charCodeAt(i) & 0x3ff));
          utf8.push(0xf0 | (charcode >>18),
              0x80 | ((charcode>>12) & 0x3f),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
      }
      return utf8;
    }
    return toUTF8Array(s);
  };

}();

(function (factory) {
  if (typeof define === 'function' && define.amd) {
      define([], factory);
  } else if (typeof exports === 'object') {
      module.exports = factory();
  }
}(function () {
    return qrcode;
}));

const mobile=document.getElementById('mobile-apps');
document.getElementById('mobile-open').onclick=()=>{
 const link=new URL('/',location.origin);
 const chain=document.getElementById('chain-select').value;
 if(chain)link.searchParams.set('chain',chain);
 document.getElementById('open-mm').href='https://link.metamask.io/dapp/'+link.href.slice(8);
 document.getElementById('open-ph').href='https://phantom.app/ul/browse/'+encodeURIComponent(link.href)+'?ref='+encodeURIComponent(link.origin);
 const qr=qrcode(0,'M');qr.addData(link.href);qr.make();
 document.getElementById('mobile-qr').innerHTML=qr.createSvgTag(5,20);
 mobile.showModal();
};
})();
;(()=>{
 const toggle=document.getElementById('nav-toggle');
 if(!toggle)return;
 const opened=()=>toggle.getAttribute('aria-expanded')==='true';
 const set=open=>toggle.setAttribute('aria-expanded',String(open));
 toggle.onclick=()=>set(!opened());
 document.addEventListener('click',e=>{if(opened()&&!toggle.contains(e.target))set(false)});
 document.addEventListener('keydown',e=>{if(opened()&&e.key==='Escape'){set(false);toggle.focus()}});
 document.addEventListener('focusin',e=>{if(opened()&&!e.target.closest('#nav-toggle,#swap-nav'))set(false)});
 matchMedia('(max-width:700px)').addEventListener('change',()=>set(false));
})();

;(()=>{
 const sky=document.getElementById('cosmos');
 if(!sky)return;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const svgNS='http://www.w3.org/2000/svg';
 let animations=[],signature='',timer,networks=[],networkKey='cookchain';
 function sync(){
  sky.classList.toggle('paused',document.hidden);
  for(const a of animations)document.hidden||reduce.matches?a.pause():a.play();
 }
 function draw(){
  const w=sky.clientWidth,h=sky.clientHeight,small=w<=900;
  if(!w||!h||!networks.length)return;
  const keys=['ethereum','bsc','solana','mintme','base','polygon','arbitrum','avalanche','optimism','sonic'];
  const candidates=networks.filter(n=>n.logo&&n.key!=='cookchain');
  const planets=Array.from(new Set([...keys.map(k=>candidates.find(n=>n.key===k)),...candidates].filter(Boolean))).slice(0,small?7:10);
  const selected=candidates.find(n=>n.key===networkKey);
  if(selected&&!planets.includes(selected))planets[0]=selected;
  const next=[w,h,networkKey,...planets.map(n=>n.key)].join(':');
  if(next===signature)return;
  signature=next;
  animations.forEach(a=>a.cancel());animations=[];
  const frag=document.createDocumentFragment();
  function svg(tag,attrs,parent){
   const el=document.createElementNS(svgNS,tag);
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
   parent.append(el);return el;
  }
  const layer=svg('svg',{},frag);
  let seed=814;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  for(let i=0;i<2;i++){
   const group=svg('g',{class:i?'twinkle':'',fill:'var(--dust)'},layer);
   for(let j=0;j<(small?64:95);j++){
    const x=rand()*w,y=rand()*h;
    if(j%15===0)svg('path',{d:'M-4 0 Q0 -.2 0 -5 Q.2 0 4 0 Q0 .2 0 5 Q-.2 0 -4 0',transform:'translate('+x+' '+y+')',opacity:.66},group);
    else svg('circle',{cx:x,cy:y,r:rand()*1.1+.35,opacity:rand()*.45+.17},group);
   }
  }
  const x=small?w*.5:(w-540)*.23,y=small?70:h*.53;
  function orb(key,url,size,sun=false){
   const el=document.createElement('div'),im=new Image();
   el.className='orb'+(sun?' sun':'')+(key===networkKey?' active':'');
   el.style.width=el.style.height=size+'px';im.alt='';im.decoding='async';
   im.onerror=()=>el.hidden=true;im.src=url;el.append(im);frag.append(el);return el;
  }
  const size=small?60:Math.min(96,Math.round(w*.062));
  const sun=orb('cookchain','/assets/cookchain-pastel-circle-20261026.png',size,true);
  sun.style.transform='translate('+(x-size/2)+'px,'+(y-size/2)+'px)';
  const phases=[-.94,2.52,.12,-.36,1.05,3.8,.51,-.65,2.92,-.14];
  planets.forEach((n,i)=>{
   const active=n.key===networkKey;
   const near=small?i<2:[0,1,4,5,8].includes(i);
   const j=small?i:[0,1,0,1,2,3,2,3,4,4][i];
   const rx=small?Math.min(w,620)*[.22,.38,.32,.43,.475,.40,.465][i]:near?x*(.58+j*.27):w*(.395+j*.023);
   const ry=small?[32,49,114,168,228,302,386][i]:near?Math.min(h*.45,rx*.83):h*(.30+j*.068);
   const cx=small?x:near?x:w*.5;
   const cy=small?[70,72,151,195,244,338,409][i]:y;
   const tilt=small?[-.16,.11,.08,-.09,.025,.11,-.05][i]:near?-.32:-.12;
   const a=Math.cos(tilt),b=Math.sin(tilt);
   svg('ellipse',{cx,cy,rx,ry,transform:'rotate('+(tilt*180/Math.PI)+' '+cx+' '+cy+')',class:active?'lit':''},layer);
   const d=small?24+i%3*4:Math.min(46,Math.round(w*.021)+[2,10,7,0,6][j]);
   const el=orb(n.key,new URL(n.logo,'https://cookdex.net').href,d);
   const phase=small?[3.49,-.23,.65,2.89,.02,2.12,1.3][i]:phases[i];
   const frames=Array.from({length:97},(_,k)=>{
    const angle=phase+Math.PI*2*k/96;
    const dx=Math.cos(angle)*rx,dy=Math.sin(angle)*ry;
    return {transform:'translate3d('+(cx+a*dx-b*dy-d/2)+'px,'+(cy+b*dx+a*dy-d/2)+'px,0)'};
   });
   el.style.transform=frames[0].transform;
   if(el.animate)animations.push(el.animate(frames,{duration:(small?110:145)*1000+i*21000,iterations:Infinity}));
  });
  sky.replaceChildren(frag);sync();
 }
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(draw,50)};
 window.refreshOrbits=(items,active)=>{networks=items;networkKey=active;schedule()};
 document.addEventListener('visibilitychange',sync);
 reduce.addEventListener('change',sync);
 window.addEventListener('resize',schedule);
})();
