(()=>{
 const $=id=>document.getElementById(id),toggle=$('anti-scam-toggle'),state=$('anti-scam-state'),box=$('anti-scam-result');
 if(!toggle||!box)return;
 let selection=null,key='',generation=0,liveResultGeneration=-1,report=null,pending=null,controller=null,exempt=true,busy=false;
 let preference=localStorage.getItem('cookswap:anti-scam')!=='off';
 const official={
  "base": [
    "0xfad5552b3bc8c62d66745e69485f33b81673fd6c"
  ],
  "cookchain": [
    "0xf800bf07394e8290807b4ce579f4e9f99c3da869",
    "0x26af958cd7a09fef420795e7d68b19a0dc89a9e6",
    "0xd321b16f6501db36537a5718062425fe52d82ea8",
    "0xb9fc593cd988a25ab1b51e1398d3207ac78103e9",
    "0x694423d43fee72223ef90bf3413bc75ca1d56988",
    "0x5c2e5dec72280f2ad5bb7f9befc0ef877aedf62d",
    "0xa8c69e1b3dba07717bbe7db9a03e3581f57fc4f7",
    "0x3ab4db8ecb9f1139e156ff94ed630155e057166e",
    "0x91d50ae88ff486fe67f3a7dcd3c5d0873181bede"
  ],
  "bsc": [
    "0x85dec769279e1303a6c4479beb3a578397024f44"
  ],
  "arc": [
    "0xf1df4d18da9d31cbed16a7b1ef6846f77cf69ce0"
  ],
  "robinhood": [
    "0xbe602d85593638894bd492cac1591afe7d92919d"
  ],
  "sonic": [
    "0x14f68f3753d179a8da17d85e2f54445a416e925e"
  ],
  "blast": [
    "0xfad5552b3bc8c62d66745e69485f33b81673fd6c"
  ],
  "fantom": [
    "0xa2b11f59be5b81970b21a76b657b60708c0dc905"
  ],
  "avalanche": [
    "0x130890d3fa866392edd99976e8f86bad9da6aff8"
  ],
  "polygon": [
    "0xf62df06e93340c8f632b0691f444a159d0cddcaa"
  ],
  "monad": [
    "0x56df9df1c148e5a146640965a0fd372c40faf2ad"
  ],
  "linea": [
    "0x3cd633981b01a8341f59a015b3d5f00ee25af53d"
  ],
  "arbitrum": [
    "0xf62df06e93340c8f632b0691f444a159d0cddcaa"
  ],
  "hyperevm": [
    "0x327f195c268aa3910c6b4c15360b92b924724d0a"
  ],
  "unichain": [
    "0x87c9c5dd1e8c6e64343ee7136a028a2a22b4a845"
  ],
  "optimism": [
    "0xf1df4d18da9d31cbed16a7b1ef6846f77cf69ce0"
  ],
  "solana": [
    "GQVUG86aJ3ShkAZJDuXHbtV7tdLcVePCECZzDQpGjtGS"
  ]
};
 const norm=(chain,a)=>chain==='solana'?String(a||''):String(a||'').toLowerCase();
 function skip(s){if(!s?.output)return true;const a=norm(s.chain,s.output.address);return a==='native'||[s.wrapped,s.nativeToken,...(official[s.chain]||[])].filter(Boolean).some(v=>norm(s.chain,v)===a);}
 function enabled(){return preference&&!exempt;}
 function controls(){toggle.checked=enabled();toggle.disabled=exempt||busy;state.textContent=enabled()?'ON':'OFF';$('anti-scam-control').title=exempt?'Native coin or official wrapped token: no additional token scan.':'Check the token you receive. Turning this off skips new risk checks.';}
 function paragraph(text){const p=document.createElement('p');p.textContent=text;box.append(p);}
 function render(checking=false){
  controls();box.replaceChildren();box.className='anti-scam-result';box.hidden=exempt;if(exempt)return;
  const history=report?.history,flags=report?.flags||[];const caution=!!history?.items?.length||flags.length>0;
  if(!caution&&enabled()&&!checking&&report?.status==='checked'&&!report.blocking&&!report.storageWarning){
   const title=document.createElement('strong');title.className='anti-scam-clean-title';title.textContent='No listed risk flags reported';box.append(title);
   const tax=v=>v==null?'unknown':v+'%';paragraph('Reported tax · buy: '+tax(report.taxes?.buy)+' · sell: '+tax(report.taxes?.sell));
   return;
  }

  const informational=new Set(['tax-change','blacklist-capability','pause-capability']);
  const items=flags.length?flags:(history?.items||[]),risk=items.some(f=>!informational.has(f.code)||f.severity==='critical');
  if(caution){if(risk)box.classList.add('anti-scam-result--risk');const title=document.createElement('strong');title.textContent=risk?'⚠ Caution candidate'+(flags.length?' · warning saved':' · previously flagged'):'Contract features · informational';box.append(title);
   const list=document.createElement('ul');for(const flag of items){const li=document.createElement('li');li.textContent=flag.message;list.append(li);}box.append(list);
   if(!risk)paragraph('These capabilities alone do not establish an active restriction or high tax. Presale tokens may use trading controls before launch.');
   if(!flags.length&&history)paragraph('Historical warning; the restriction has not been confirmed by a fresh check.');
   if(history?.lastFlagged)paragraph('Last flagged '+new Date(history.lastFlagged).toLocaleString('en-US'));
  }
  if(!enabled())paragraph('Anti-Scam OFF · no new checks. Saved warnings are retained.');
  else if(checking)paragraph('Checking the receiving token…');
  else if(!report||report.status==='not-checked')paragraph('Not checked yet.');
  else {
   if(!caution){const title=document.createElement('strong');title.textContent=report.status==='checked'?'No listed risk flags reported':'Check incomplete / unavailable';box.append(title);}
   paragraph(report.note||'A token check is not a guarantee of a future sale.');
   if(report.taxes&&(report.taxes.buy!==null||report.taxes.sell!==null))paragraph('Reported tax · buy: '+(report.taxes.buy===null?'unknown':report.taxes.buy+'%')+' · sell: '+(report.taxes.sell===null?'unknown':report.taxes.sell+'%'));
   if(report.checkedAt)paragraph('Checked '+new Date(report.checkedAt).toLocaleString('en-US')+(report.cached?' · cached result':'')+(report.source?' · '+report.source:''));
   if(report.storageWarning)paragraph(report.storageWarning);
  }
  if(caution&&enabled()&&report?.blocking)paragraph('Purchase blocked while Anti-Scam is ON. Review the warning before changing this setting.');
 }
 async function request(cachedOnly,signal){const s=selection;const response=await fetch('/api/anti-scam/'+encodeURIComponent(s.chain)+'/'+encodeURIComponent(s.output.address)+(cachedOnly?'?cached=1':''),{cache:'no-store',signal});const data=await response.json();if(!response.ok||data.success===false)throw Error(data.error||'Risk check unavailable.');return data;}
 async function check(){
  if(exempt||!enabled())return report;if(pending)return pending;
  const current=generation;controller=new AbortController();const activeController=controller;const timer=setTimeout(()=>activeController.abort(),18000);render(true);
  pending=(async()=>{try{const data=await request(false,activeController.signal);if(current===generation){liveResultGeneration=current;report=data;render(false);}return data;}catch(error){if(current===generation){liveResultGeneration=current;report={...report,status:'unknown',note:'Risk check unavailable. This is not a clean result.',checkedAt:null};render(false);}return report;}finally{clearTimeout(timer);if(current===generation){pending=null;controller=null;}}})();return pending;
 }
 async function select(s){const next=s?.output?s.chain+':'+norm(s.chain,s.output.address):'';selection=s;if(next===key)return;key=next;generation++;controller?.abort();pending=null;report=null;exempt=skip(s);render();if(exempt)return;
  const current=generation;try{const saved=await request(true);if(current!==generation)return;if(liveResultGeneration!==current)report=saved;else if(saved.history&&!report?.history)report={...report,history:saved.history};render(!!pending);}catch{if(current!==generation)return;}
  if(current===generation&&enabled())check();
 }
 toggle.onchange=()=>{preference=toggle.checked;localStorage.setItem('cookswap:anti-scam',preference?'on':'off');if(!preference){controller?.abort();render();}else check();};
 window.addEventListener('cookswap:selection',e=>{select(e.detail).catch(()=>{});});
 window.cookAntiScam={setBusy(value){busy=!!value;controls();},async beforeSwap(s){
  const expected=s.chain+':'+norm(s.chain,s.address);if(expected!==key)throw Error('Receiving token changed. Refresh the quote.');if(!enabled())return;
  const current=generation;await check();if(current!==generation)throw Error('Receiving token changed. Review the new quote.');if(enabled()&&report?.blocking)throw Error('Anti-Scam blocked this purchase. See the red warning below the quote.');
 }};
 render();
})();
