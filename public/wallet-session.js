(()=>{Object.defineProperty(window,'CookSwapProvider',{configurable:true,get:()=>window.cookInternalWallet?.active()?window.cookInternalWallet.provider:selectedProvider()});const providerKey='cookswap:external-wallet-provider';
const announced=new Map();
window.addEventListener('eip6963:announceProvider',event=>{
  const {info,provider}=event.detail || {};
  if (info?.rdns && typeof provider?.request==='function' && !announced.has(info.rdns)) {
    announced.set(info.rdns,provider);
  }
});
window.dispatchEvent(new Event('eip6963:requestProvider'));
function selectedProvider() {
  const choice=localStorage.getItem(providerKey);
  if (choice==='cook-wallet') {
    return [announced.get('net.cookdex.wallet'), window.cookWalletProvider]
      .find(item=>item?.isCookWallet===true && typeof item.request==='function');
  }
  if (choice==='metamask') {
    const injected=window.ethereum;
    const providers=Array.isArray(injected?.providers)?injected.providers:[];
    return [announced.get('io.metamask'), ...providers, injected]
      .find(item=>item && item.isCookWallet!==true &&
        (item===announced.get('io.metamask') || item.isMetaMask===true) &&
        typeof item.request==='function');
  }
  return window.ethereum;
}
function choose(connect) {
  const dialog=document.getElementById('external-wallet-picker');
  const form=dialog.querySelector('form');
  if (dialog.open) return Promise.resolve();
  dialog.returnValue='';
  let status=form.querySelector('[role="status"]');
  if(!status){
    status=document.createElement('p');
    status.setAttribute('role','status');
    form.append(status);
  }
  status.textContent='';
  return new Promise((resolve,reject)=>{
    form.onclick=event=>{
      const button=event.target.closest('button');
      if (!button || !form.contains(button)) return;
      const selected=button.value;
      if (!['cook-wallet','metamask','default'].includes(selected)) return;
      event.preventDefault();
      localStorage.setItem(providerKey,selected);
      const status=form.querySelector('[role="status"]');
      const name=selected==='metamask'?'MetaMask':'your wallet';
      status.textContent='Waiting for '+name+'…';
      window.dispatchEvent(new Event('eip6963:requestProvider'));
      if(selected!=='metamask')dialog.close(selected);
      const reminder=selected==='metamask' && setTimeout(()=>{
        if(dialog.open && status.textContent==='Waiting for MetaMask…')
          status.textContent='Still waiting for MetaMask. Open it from the browser toolbar to check for a connection request.';
      },5000);
      const showError=error=>{
        clearTimeout(reminder);
        if(!dialog.open){reject(error);return;}
        status.textContent=error?.code===-32002
          ? 'MetaMask already has a pending request. Open it from the browser toolbar.'
          : error?.message || 'Could not connect to '+name+'.';
      };
      try {
        Promise.resolve(connect(selected)).then(result=>{
          clearTimeout(reminder);
          if(dialog.open)dialog.close(selected);
          resolve(result);
        },showError);
      } catch(error){showError(error);}
    };
    dialog.addEventListener('close',()=>{
      form.onclick=null;
      if (!['cook-wallet','metamask','default'].includes(dialog.returnValue)) resolve();
    },{once:true});
    dialog.showModal();
  });
}
const bound=new WeakSet();function bind(p){if(p?.on&&!bound.has(p)){bound.add(p);for(const event of ['accountsChanged','chainChanged'])p.on(event,()=>{if(p===window.CookSwapProvider)window.dispatchEvent(new Event('cookswap:provider-changed'));});}return p;}const key='cookswap:wallet-disconnected';const pending=new WeakMap();const disabled=()=>localStorage.getItem(key)==='1';async function provider(){for(let i=0;i<20;i++){if(window.CookSwapProvider)return bind(window.CookSwapProvider);await new Promise(r=>setTimeout(r,100));}if(localStorage.getItem(providerKey)==='metamask')throw Error('MetaMask was not detected. Enable the MetaMask extension for this site and try again.');throw Error(localStorage.getItem(providerKey)==='cook-wallet'?'Install or enable the Cook Wallet browser extension.':'Install a browser wallet.');}async function request(q){const p=await provider();if(window.cookInternalWallet?.active())return p.request(q);if(q.method==='eth_accounts'&&disabled())return [];if(q.method!=='eth_requestAccounts')return p.request(q);localStorage.removeItem(key);if(!pending.has(p))pending.set(p,p.request(q).finally(()=>pending.delete(p)));const result=await pending.get(p);window.dispatchEvent(new Event("cookswap:connected"));return result;}function disconnect(){if(window.cookInternalWallet?.active()){window.cookLaunchAccount.external();return;}localStorage.setItem(key,'1');window.dispatchEvent(new Event('cookswap:disconnected'));}window.cookWallet={request,disconnect,disabled,choose,externalProvider:selectedProvider};window.addEventListener('storage',e=>{if(e.key===key&&disabled())window.dispatchEvent(new Event('cookswap:disconnected'));});})();