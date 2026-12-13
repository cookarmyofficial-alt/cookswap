/* Balance percentages use integer token units, including the existing Max gas reserve. */
window.cookAmountSlider = (() => {
  let host, cache, pending, lastAttempt, retryTimer, epoch = 0;
  const balances=new Map(), gasPrices=new Map();
  const el = id => document.getElementById(id);
  const key = s => [s.chain,s.account,s.input?.address,s.input?.decimals].join(':');
  function update() {
    if (!host) return;
    const s=host.state(), k=key(s), ready=cache?.key===k;
    el('amount-slider').disabled=s.busy||!s.account||!ready||cache.raw===0n;
    let percentage=0;
    if(ready&&cache.raw>0n)try{percentage=Number(ethers.parseUnits(s.amount||'0',s.input.decimals)*100n/cache.raw);}catch{}
    percentage=Math.max(0,Math.min(100,percentage));
    el('amount-slider').value=percentage;el('amount-percent').textContent=percentage+'%';
    el('amount-slider').style.setProperty('--fill',percentage+'%');
    if(s.account&&!s.busy&&(!ready||Date.now()-cache.time>30000)&&pending!==k&&(lastAttempt?.key!==k||Date.now()-lastAttempt.time>30000)) refresh().catch(()=>{});
  }
  async function refresh(force=false) {
    const s=host.state(), k=key(s);
    if(!s.account||!s.input)return;
    if(!force&&cache?.key===k&&Date.now()-cache.time<30000)return cache;
    const request=++epoch;pending=k;lastAttempt={key:k,time:Date.now()};
    try {
      const known=balances.get(k);const d=known&&Date.now()-known.time<30000?known:await host.api('balance/'+s.input.address+'/'+s.account,undefined,s.chain);
      let raw=BigInt(d.balanceRaw);
      if(s.input.address==='native') {
        let fee={};if(s.chain!=='solana'){try{fee=await host.api('gas-price',undefined,s.chain);gasPrices.set(s.chain,{...fee,time:Date.now()});}catch(e){fee=gasPrices.get(s.chain);if(!fee||Date.now()-fee.time>60000)throw e;}}
        raw-=s.chain==='solana'?10000000n:BigInt(fee.gasPrice)*750000n/(s.config.nativeToken?1000000000000n:1n);
      }
      if(request!==epoch||key(host.state())!==k)return;
      cache={key:k,raw:raw>0n?raw:0n,time:Date.now()};return cache;
    } catch(e){if(request===epoch){clearTimeout(retryTimer);retryTimer=setTimeout(()=>{if(key(host.state())===k){lastAttempt=null;refresh().catch(()=>{});}},5000);}throw e;} finally {if(request===epoch){pending=null;update();}}
  }
  function apply(percent) {
    const s=host.state();if(s.busy||!cache||cache.key!==key(s))return;
    host.setAmount(ethers.formatUnits(cache.raw*BigInt(percent)/100n,s.input.decimals));update();
  }
  return {update,acceptBalance(chain,account,token,decimals,balanceRaw){const s=host?.state();if(!s||s.chain!==chain||s.account!==account||s.input?.address!==token||s.input?.decimals!==decimals)return;const k=key(s);balances.set(k,{balanceRaw:String(balanceRaw),time:Date.now()});if(!pending){lastAttempt=null;refresh(true).catch(()=>{});}},async max(){try{if(!host.state().account)await host.connect();const row=await refresh(true);if(row)apply(100);}catch(e){host.status(e.message);}},init(h){host=h;el('amount-slider').oninput=()=>apply(Number(el('amount-slider').value));update();}};
})();
