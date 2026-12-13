(()=>{
 const listeners=new Map();let networksPromise,busy=false,confirmTransactions=true,preferencesReady=null,lastAccount=null,preferenceSaving=false;
 const active=()=>!!window.cookLaunchAccount?.active();
 const selected=()=>localStorage.getItem('cookswap:internal-chain')||'cookchain';
 const address=()=>window.cookLaunchAccount?.address(selected());
 const api=(path,body)=>window.cookLaunchAccount.api(path,body);
 async function networks(){return networksPromise??=fetch('/api/networks').then(r=>{if(!r.ok)throw Error('Networks unavailable');return r.json()}).catch(e=>{networksPromise=null;throw e});}
 async function network(){const n=(await networks()).find(n=>n.key===selected()&&n.isEvm);if(!n)throw Error('Choose a supported EVM network. Internal Solana bridge signing is not available.');return n;}
 function emit(type,value){for(const fn of listeners.get(type)||[])fn(value);}
 function changed(){if(active())loadPreferences().catch(()=>{});updatePreferenceControl();const current=active()?address()||'':'';if(current!==lastAccount){lastAccount=current;emit('accountsChanged',current?[current]:[]);}window.dispatchEvent(new Event('cookswap:connected'));window.dispatchEvent(new Event('bridge-max-refresh'));}
 async function setChain(chainId){const n=(await networks()).find(n=>n.isEvm&&BigInt(n.chainId)===BigInt(chainId));if(!n)throw Error('Unsupported internal wallet network.');if(n.key===selected())return;localStorage.setItem('cookswap:internal-chain',n.key);emit('chainChanged','0x'+Number(n.chainId).toString(16));changed();}
 function review(saved){return new Promise((resolve,reject)=>{
  const w=saved.withdrawal||saved,d=document.createElement('dialog');d.className='internal-wallet-review';d.setAttribute('aria-label','Confirm internal wallet transaction');
  const add=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;d.append(e);return e};
  add('h2','Review internal wallet transaction');add('p','This transaction uses your CookLaunch wallet. Your MetaMask wallet will not be used.');
  add('p','Network: '+w.chain+' · Chain ID '+w.chainId);add('p','From: '+w.from);add('p','To: '+w.recipient);add('p','Native amount: '+w.amount+' '+w.nativeSymbol);add('p','Maximum network fee: '+w.fee+' '+w.nativeSymbol);
  const data=w.transaction?.data||'0x',details=add('details',''),summary=document.createElement('summary');summary.textContent=data==='0x'?'Native transfer':'Contract call · '+data.slice(0,10)+' · show full transaction data';details.append(summary);const code=document.createElement('code');code.textContent=data;details.append(code);
  const status=add('p',''),confirm=add('button','Confirm & send'),cancel=add('button','Cancel');
  const close=()=>{d.close();d.remove()};
  cancel.onclick=async()=>{cancel.disabled=true;try{await api('/withdrawals/'+w.id+'/cancel',{});clearPending(w.id);close();reject(Object.assign(Error('Transaction cancelled.'),{code:4001}));}catch(e){status.textContent=e.message;cancel.disabled=false}};
  d.oncancel=e=>{e.preventDefault();if(!cancel.disabled)cancel.click()};
  confirm.onclick=async()=>{confirm.disabled=cancel.disabled=true;status.textContent='Submitting the saved transaction…';try{checkSaved(w);const result=await api('/withdrawals/'+w.id+'/contract-execute',{confirmed:true});const tx=result.withdrawal;if(!tx?.hash)throw Error(tx?.error||'No transaction hash returned. Check the saved wallet operation before retrying.');clearPending(w.id);close();resolve(tx.hash);}catch(e){status.textContent=e.message;confirm.disabled=false;cancel.disabled=false;}};
  document.body.append(d);d.showModal();confirm.focus();
 });}
 async function send(transaction){if(preferenceSaving)throw Error('Wait for your transaction-mode setting to be saved.');if(busy)throw Error('An internal wallet transaction is already open.');busy=true;try{
  const n=await network(),owner=address();if(transaction.chainId!=null&&BigInt(transaction.chainId)!==BigInt(n.chainId))throw Error('Transaction network changed.');if(transaction.from&&transaction.from.toLowerCase()!==owner.toLowerCase())throw Error('Transaction belongs to another wallet.');
  await (preferencesReady||loadPreferences());const saved=await api('/withdrawals/contract/prepare',{chain:n.key,transaction:{...transaction,from:owner,chainId:'0x'+Number(n.chainId).toString(16)}});
  if(!active()||address()?.toLowerCase()!==owner.toLowerCase()||selected()!==n.key){await api('/withdrawals/'+saved.withdrawal.id+'/cancel',{}).catch(()=>{});throw Error('Wallet or network changed before confirmation.');}savePending(saved.withdrawal);return confirmTransactions?await review(saved):await executeSaved(saved.withdrawal);
 }finally{busy=false}}

 function checkSaved(w){if(!active()||address()?.toLowerCase()!==w.from?.toLowerCase()||selected()!==w.chain)throw Error('Select the saved transaction wallet and network first.');}
 async function executeSaved(w){checkSaved(w);const result=await api('/withdrawals/'+w.id+'/contract-execute',{confirmed:true});if(!result.withdrawal?.hash)throw Error(result.withdrawal?.error||'Check the saved wallet operation before retrying.');clearPending(w.id);return result.withdrawal.hash;}
 async function loadPreferences(){if(!active())return;if(preferencesReady)return preferencesReady;preferencesReady=api('/withdrawals/preferences').then(r=>{confirmTransactions=r.confirmTransactions!==false;updatePreferenceControl();}).finally(()=>{preferencesReady=null;});return preferencesReady;}
 function updatePreferenceControl(){updatePendingControl();let label=document.getElementById('internal-transaction-mode');if(!label){label=document.createElement('label');label.id='internal-transaction-mode';label.textContent='Transactions ';const select=document.createElement('select');select.setAttribute('aria-label','Internal wallet transaction mode');for(const [value,text] of [['confirm','With confirmation'],['one-click','One-click']]){const o=document.createElement('option');o.value=value;o.textContent=text;select.append(o);}select.onchange=async()=>{preferenceSaving=true;select.disabled=true;try{const r=await api('/withdrawals/preferences',{confirmTransactions:select.value!=='one-click'});confirmTransactions=r.confirmTransactions!==false;await window.cookLaunchAccount.refresh();}catch(e){select.value=confirmTransactions?'confirm':'one-click';alert(e.message);}finally{preferenceSaving=false;select.disabled=false;}};label.append(select);document.querySelector('.header-actions')?.append(label);}label.hidden=!active();label.querySelector('select').value=confirmTransactions?'confirm':'one-click';}

 const pendingKey='cookswap:internal-pending';
 function pending(){try{const p=JSON.parse(localStorage.getItem(pendingKey)||'null');return p?.owner?.toLowerCase()===address()?.toLowerCase()?p:null}catch{return null}}
 function savePending(w){localStorage.setItem(pendingKey,JSON.stringify({id:w.id,owner:address()}));updatePendingControl();}
 function clearPending(id){if(pending()?.id===id)localStorage.removeItem(pendingKey);updatePendingControl();}
 function updatePendingControl(){let b=document.getElementById('internal-pending-operation');if(!b){b=document.createElement('button');b.id='internal-pending-operation';b.textContent='Continue saved wallet operation';b.onclick=async()=>{const saved=pending();if(!saved)return;b.disabled=true;try{const {withdrawal:w}=await api('/withdrawals/'+saved.id);if(['confirmed','failed','expired','cancelled'].includes(w.status)){clearPending(w.id);alert('Saved transaction: '+w.status+(w.hash?' · '+w.hash:''));}else if(w.status==='submitted'){alert('Transaction already submitted: '+w.hash+' · check its status before sending again.');}else{await (preferencesReady||loadPreferences());await (confirmTransactions?review({withdrawal:w}):executeSaved(w));}}catch(e){alert(e.message)}finally{b.disabled=false;}};document.querySelector('.header-actions')?.append(b);}b.hidden=!active()||!pending();}
 const provider={on(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);return this},removeListener(type,fn){listeners.get(type)?.delete(fn);return this},async request(q){
  if(!active())throw Object.assign(Error('Select your CookLaunch wallet first.'),{code:4100});
  if(q.method==='eth_accounts'||q.method==='eth_requestAccounts')return address()?[address()]:[];
  if(q.method==='wallet_switchEthereumChain'||q.method==='wallet_addEthereumChain'){await setChain(q.params?.[0]?.chainId);return null;}
  const n=await network();if(q.method==='eth_chainId')return '0x'+Number(n.chainId).toString(16);if(q.method==='net_version')return String(n.chainId);
  if(q.method==='eth_sendTransaction')return send(q.params?.[0]||{});
  if(['personal_sign','eth_sign','eth_signTypedData','eth_signTypedData_v4','eth_sendRawTransaction'].includes(q.method))throw Object.assign(Error('Arbitrary message signing is not available for the internal wallet.'),{code:4200});
  return (await api('/withdrawals/rpc',{chain:n.key,method:q.method,params:q.params||[]})).result;
 }};
 Object.defineProperty(window,'CookSwapProvider',{configurable:true,get:()=>active()?provider:window.cookWallet?.externalProvider?window.cookWallet.externalProvider():window.ethereum});
 window.cookInternalWallet={active,provider,setChain,preferencesSaving:()=>preferenceSaving};window.addEventListener('cookswap:internal-wallet',changed);window.addEventListener('storage',e=>{if(e.key==='cookswap:internal-chain')changed();});
 window.addEventListener('cookswap:selection',e=>{if(active()&&e.detail?.chain&&e.detail.chain!=='solana')networks().then(ns=>{const n=ns.find(n=>n.key===e.detail.chain&&n.isEvm);if(n)setChain(n.chainId)}).catch(()=>{});});
 const style=document.createElement('style');style.textContent='.internal-wallet-review{max-width:650px;width:calc(100% - 48px);box-sizing:border-box;padding:24px;border:1px solid var(--line);border-radius:16px;background:var(--surface);color:var(--text)}.internal-wallet-review p,.internal-wallet-review code{overflow-wrap:anywhere}.internal-wallet-review code{display:block;max-height:160px;overflow:auto}.internal-wallet-review label{display:block;margin:16px 0}.internal-wallet-review input[type=checkbox]{width:auto;min-height:0}.internal-wallet-review button{margin:12px 8px 0 0}.internal-wallet-review::backdrop{background:#0009}';document.head.append(style);
})();
