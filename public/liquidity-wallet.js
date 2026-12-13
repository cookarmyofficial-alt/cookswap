/* Standalone adapter. The Cookdex backend verifies the signed wallet session. */
(()=>{
 const state={address:'',chainName:'',chainIdHex:''}, receipts=new Map();let networks=[],expectedOwner='',expectedChain=0;let authentication=null,declinedOwner='',boundProvider=null;
 async function api(path,body){const r=await fetch('/api/cookdex/api/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)});const j=await r.json();if(!r.ok||j.success===false)throw Object.assign(Error(j.detail||j.error||'Cookdex request failed.'),{status:r.status});return j;}
 function emit(){document.getElementById('connect').textContent=state.address?state.address.slice(0,6)+'…'+state.address.slice(-4)+' · Disconnect':'Connect wallet';window.dispatchEvent(new CustomEvent('dex:wallet-state-changed',{detail:{...state}}));}
 async function existingSession(){const owner=state.address.toLowerCase();if(!owner)return false;let session;try{session=await api('user/session');}catch(e){if(e.status!==401&&e.status!==403)throw e;return false;}if(state.address.toLowerCase()!==owner||session?.wallet?.toLowerCase()!==owner)return false;expectedOwner=owner;return true;}
 async function authenticate({retry=false}={}){
  const owner=state.address.toLowerCase();if(!owner)throw Error('Connect your wallet first.');
  if(authentication)return authentication;
  authentication=(async()=>{
   if(await existingSession())return;
   if(declinedOwner===owner&&!retry)throw Error('Wallet connected. Click Refresh to confirm the CookDEX login message.');
   document.getElementById('poolIntegrationStatus').textContent=window.cookInternalWallet?.active()?'Loading your CookLaunch wallet pools…':'Wallet connected. Confirm the CookDEX login message in MetaMask to load your pools. No transaction is requested.';
   try{
    if(window.cookInternalWallet?.active()){const result=await window.cookLaunchAccount.api('/withdrawals/dex-session',{});if(result.wallet?.toLowerCase()!==owner||state.address.toLowerCase()!==owner)throw Error('Wallet account changed.');expectedOwner=owner;declinedOwner='';return;}
    const challenge=await api('user/challenge',{wallet:owner});
    const provider=new ethers.BrowserProvider(window.CookSwapProvider),signer=await provider.getSigner();
    if((await signer.getAddress()).toLowerCase()!==owner||state.address.toLowerCase()!==owner)throw Error('Wallet account changed.');
    const signature=await signer.signMessage(challenge.message);
    if(state.address.toLowerCase()!==owner)throw Error('Wallet account changed.');
    await api('user/login',{wallet:owner,signature});
    if(state.address.toLowerCase()!==owner)throw Error('Wallet account changed.');
    expectedOwner=owner;declinedOwner='';
   }catch(e){if(e.code===4001||e.code==='ACTION_REJECTED')declinedOwner=owner;throw e;}
  })().finally(()=>{authentication=null;});return authentication;
 }
 function bindProvider(){const p=window.CookSwapProvider;if(!p||p===boundProvider)return;boundProvider=p;p.on?.('accountsChanged',()=>{expectedOwner='';expectedChain=0;declinedOwner='';restore().catch(showError);});p.on?.('chainChanged',()=>restore().catch(showError));}
 function showError(e){document.getElementById('poolIntegrationStatus').textContent=e.shortMessage||e.message;}
 async function restore(){if(!window.CookSwapProvider)return;bindProvider();const accounts=await window.cookWallet.request({method:'eth_accounts'});const next=accounts[0]||'';if(next.toLowerCase()!==state.address.toLowerCase()){expectedOwner='';declinedOwner='';}state.address=next;state.chainIdHex=await window.cookWallet.request({method:'eth_chainId'});state.chainName=networks.find(n=>n.chainId===Number(BigInt(state.chainIdHex)))?.key||'';expectedChain=Number(BigInt(state.chainIdHex));emit();}
 async function connect(){if(!window.CookSwapProvider)throw Error('Open this page with an EVM wallet such as MetaMask.');const accounts=await window.cookWallet.request({method:'eth_requestAccounts'});state.address=accounts[0];state.chainIdHex=await window.cookWallet.request({method:'eth_chainId'});state.chainName=networks.find(n=>n.chainId===Number(BigInt(state.chainIdHex)))?.key||'';expectedChain=Number(BigInt(state.chainIdHex));emit();await authenticate({retry:true});return {...state};}
 async function switchToChain(key){const n=networks.find(n=>n.key===key);if(!n?.isEvm)throw Error('Use the official Solana pool creator for this network.');if(!state.address)await connect();const id='0x'+n.chainId.toString(16);try{if(BigInt(await window.cookWallet.request({method:'eth_chainId'}))!==BigInt(n.chainId))await window.cookWallet.request({method:'wallet_switchEthereumChain',params:[{chainId:id}]});}catch(e){if(e.code!==4902)throw e;await window.cookWallet.request({method:'wallet_addEthereumChain',params:[{chainId:id,chainName:n.name,nativeCurrency:{name:n.nativeSymbol,symbol:n.nativeSymbol,decimals:18},rpcUrls:[n.rpc],blockExplorerUrls:[n.explorer]}]});}
  if(Number(BigInt(await window.cookWallet.request({method:'eth_chainId'})))!==n.chainId)throw Error('Wrong wallet network.');state.chainName=key;state.chainIdHex=id;expectedChain=n.chainId;await authenticate();emit();return {...state};}
 async function verifiedSigner(){await authenticate();if(!expectedOwner||!expectedChain)throw Error('Connect the owner wallet and select the pool network first.');const accounts=await window.cookWallet.request({method:'eth_accounts'});if(accounts[0]?.toLowerCase()!==expectedOwner||Number(BigInt(await window.cookWallet.request({method:'eth_chainId'})))!==expectedChain)throw Error('Wallet account or network changed. Restart the operation.');const p=new ethers.BrowserProvider(window.CookSwapProvider);return {p,signer:await p.getSigner()};}
 function transaction(input){if(!input?.to||!ethers.isAddress(input.to))throw Error('Invalid pool transaction.');const t={to:input.to,data:input.data||'0x',value:BigInt(input.value||0)};if(input.from&&input.from.toLowerCase()!==expectedOwner)throw Error('Pool transaction belongs to another wallet.');return t;}
 async function priced(input){const {p,signer}=await verifiedSigner(),t=transaction(input);const gas=await signer.estimateGas(t);t.gasLimit=gas*120n/100n;const fees=await p.getFeeData();if(expectedChain===20261001){const r=await fetch('/api/gas-price').then(r=>r.json());t.gasPrice=BigInt(r.gasPrice);}return {p,signer,t,fee:t.gasLimit*(t.gasPrice||fees.maxFeePerGas||fees.gasPrice||0n)};}
 async function sendTransaction(input){const {signer,t}=await priced(input);await verifiedSigner();const sent=await signer.sendTransaction(t);receipts.set(sent.hash,sent);return sent.hash;}
 async function waitForTransaction(hash){const sent=receipts.get(hash);const receipt=sent?await sent.wait():await (await verifiedSigner()).p.waitForTransaction(hash);if(!receipt||receipt.status!==1)throw Error('The transaction reverted on-chain.');return receipt;}
 async function estimateTransaction(input){const {p,t,fee}=await priced(input),balance=await p.getBalance(state.address);return {enough:balance>=t.value+fee,gasFeeRaw:String(fee)};}
 window.addEventListener('cookswap:disconnected',()=>{state.address='';expectedOwner='';expectedChain=0;emit();});window.addEventListener('ethereum#initialized',()=>restore().catch(()=>{}));
 window.addEventListener('pageshow',()=>restore().catch(showError));window.addEventListener('focus',()=>restore().catch(showError));window.addEventListener('cookswap:connected',()=>restore().catch(showError));
 window.dexWallet={ensureSession:authenticate,getState:()=>({...state}),connect,switchToChain,sendTransaction,waitForTransaction,estimateTransaction};
 window.cookLiquidityReady=(async()=>{
  networks=await fetch('/api/networks').then(r=>r.json());const cfg=await api('pools/config');const select=document.querySelector('[name=chain]');
  for(const n of cfg.chains){const o=document.createElement('option');o.value=n.key;o.dataset.family=n.family||'evm';o.dataset.native=n.nativeSymbol;o.dataset.versions=n.versions.join(',');o.textContent=n.name;select.append(o);}if([...select.options].some(o=>o.value==='cookchain'))select.value='cookchain';
  document.body.dataset.theme=localStorage.getItem('cookswap:theme')||'dim';const theme=document.getElementById('theme');theme.value=document.body.dataset.theme;theme.onchange=()=>{document.body.dataset.theme=theme.value;localStorage.setItem('cookswap:theme',theme.value);};
  document.getElementById('connect').onclick=()=>{if(state.address){window.cookWallet.disconnect();return;}return connect().catch(e=>document.getElementById('poolStatus').textContent=e.shortMessage||e.message);};
  await window.cookLaunchAccount?.ready;bindProvider();await restore().catch(showError);
 })();
})();
