function includeNetworks(snapshot,networks){const indexed=new Map(snapshot.chains.map(c=>[c.chain,c]));for(const n of networks){if(!indexed.has(n.key))indexed.set(n.key,{chain:n.key,name:n.name,pools:0,volume24h:0,swaps24h:0,liquidityUsd:null,curveRealUsd:null,volumeCoverage:0,swapCoverage:0});else indexed.get(n.key).name=n.name;}snapshot.chains=[...indexed.values()].sort((a,b)=>(a.name||a.chain).localeCompare(b.name||b.chain));return snapshot;}
const $=id=>document.getElementById(id),money=v=>v===null?'Not available':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2,notation:v>=1e6?'compact':'standard'}).format(v),num=v=>v===null?'Not available':new Intl.NumberFormat('en-US').format(v),el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
let data=null,sort='volume24h',ascending=false,limit=30,mode='volume';
$('theme').value=localStorage.getItem('cookswap:theme')||'dim';document.body.dataset.theme=$('theme').value;$('theme').onchange=()=>{document.body.dataset.theme=$('theme').value;localStorage.setItem('cookswap:theme',$('theme').value);};
function render(){if(!data)return;const chain=$('chain').value,all=data.pools.filter(p=>chain==='all'||p.chain===chain),metrics=chain==='all'?data.totals:data.chains.find(c=>c.chain===chain);if(!metrics)return;$('status').textContent=chain!=='all'&&!metrics.pools?'No indexed pool statistics are available for this chain yet.':data.databaseStatus==='unavailable'?'Database temporarily unavailable. Showing cached fallback data.':'Source: CookDEX database · Factory discovery and historical backfill are running; coverage is not complete yet.';
 $('volume').textContent=metrics.volumeCoverage?money(metrics.volume24h):'Not available';$('swaps').textContent=metrics.swapCoverage?num(metrics.swaps24h):'Not available';$('liquidity').textContent=money(metrics.pools?metrics.liquidityUsd:null);$('curve').textContent=money(metrics.pools?metrics.curveRealUsd:null);$('pools').textContent=num(metrics.pools);$('chains-note').textContent=chain==='all'?data.chains.length+' available chains':chain;
 $('volume-note').textContent=metrics.volumeCoverage+' / '+metrics.pools+' pools with volume data';$('swap-note').textContent=metrics.swapCoverage+' / '+metrics.pools+' pools with swap counts';$('updated').textContent='Server snapshot · '+new Date(data.snapshot?.updatedAt||data.updatedAt).toLocaleString('en-US')+' · hourly refresh'+(data.snapshot?.stale?' · last successful snapshot':'');
 const search=$('search').value.toLowerCase(),rows=all.filter(p=>(p.symbol+' '+p.address+' '+p.chain).toLowerCase().includes(search)).sort((a,b)=>(ascending?1:-1)*((a[sort]??-1)-(b[sort]??-1)));$('rows').replaceChildren(...rows.slice(0,limit).map(p=>{const tr=el('tr'),pair=el('td'),a=el('a',p.symbol);a.href='https://cookdex.net/token/'+encodeURIComponent(p.chain)+'/'+encodeURIComponent(p.token||'')+'?pair='+encodeURIComponent(p.address);pair.append(a,el('small',p.address.slice(0,8)+'…'+p.address.slice(-6)));const protocol=el('td');protocol.append(el('span',p.protocol,'badge'));const collateral=el('td',p.protocol==='Curve'?'Real collateral: '+money(p.curveRealUsd):money(p.liquidityUsd));if(p.curveRealAmount!==undefined){collateral.append(el('small','Reserve: '+p.curveRealAmount+' '+p.symbol.split(' / ').at(-1)));if(p.collateralValuation?.kind==='underlying-asset-reference')collateral.title='USD estimate uses the underlying asset reference price. Pool reserves are read onchain.';}tr.append(pair,el('td',p.chain),protocol,el('td',money(p.volume24h)),el('td',num(p.swaps24h)),collateral);return tr;}));if(!rows.length){const tr=el('tr'),td=el('td',all.length?'No matching pools.':'No indexed pools available for this chain yet.');td.colSpan=6;tr.append(td);$('rows').append(tr);}$('more').hidden=rows.length<=limit;$('coverage').textContent='Showing '+Math.min(limit,rows.length)+' of '+rows.length+' pools. 24h totals use indexed trade history. Pool states are checked onchain hourly; unavailable reads retain their coverage status.';
 const chains=data.chains.filter(c=>chain==='all'||c.chain===chain).sort((a,b)=>b.volume24h-a.volume24h),max=Math.max(...chains.map(c=>c.volume24h),1);$('chain-bars').replaceChildren(...chains.map(c=>{const row=el('div',undefined,'bar-row'),track=el('div',undefined,'bar-track'),fill=el('div',undefined,'bar-fill');fill.style.width=(c.volume24h/max*100)+'%';track.append(fill);row.append(el('span',c.name||c.chain),track,el('strong',c.volumeCoverage?money(c.volume24h):'Not available'));return row;}));drawChart(chain);
}
function drawChart(chain){const daily=data.daily.map(d=>{const history=data.history.filter(t=>t.date===d.date&&(chain==='all'||t.chain===chain));return{date:d.date,value:mode==='volume'?history.reduce((s,t)=>s+(t.volumeUsd||0),0):history.reduce((s,t)=>s+t.swaps,0)};}),max=Math.max(...daily.map(d=>d.value),1),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 700 225');svg.setAttribute('role','img');svg.setAttribute('aria-label','Indexed '+mode+' over seven days');
 const make=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text)e.textContent=text;return e;};for(let i=0;i<4;i++)svg.append(make('line',{x1:0,x2:700,y1:15+i*53,y2:15+i*53,stroke:'var(--line)'}));daily.forEach((d,i)=>{const h=d.value/max*150,x=i*100+21;const bar=make('rect',{x,y:175-h,width:56,height:Math.max(h,d.value?2:0),rx:7,fill:'var(--accent)',opacity:i===6?'.65':'1'});bar.append(make('title',{},d.date+': '+(mode==='volume'?money(d.value):num(d.value))));svg.append(bar,make('text',{x:x+28,y:201,'text-anchor':'middle',fill:'var(--muted)','font-size':12},d.date.slice(5)),make('text',{x:x+28,y:Math.max(13,166-h),'text-anchor':'middle',fill:'var(--text)','font-size':10},mode==='volume'?money(d.value):num(d.value)));});$('chart').replaceChildren(svg);}
$('chain').onchange=()=>{limit=30;render();};$('search').oninput=()=>{limit=30;render();};$('more').onclick=()=>{limit+=30;render();};document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{ascending=sort===b.dataset.sort?!ascending:false;sort=b.dataset.sort;render();});for(const m of ['volume','swaps'])$('chart-'+m).onclick=()=>{mode=m;for(const n of ['volume','swaps'])$('chart-'+n).setAttribute('aria-pressed',String(n===m));render();};
async function refresh(){try{const r=await fetch('/api/dex-statistics',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Statistics are temporarily unavailable.');const snapshot=await r.json();data=includeNetworks(snapshot,snapshot.availableNetworks||[]);const selected=$('chain').value;$('chain').replaceChildren(new Option('All chains','all'),...data.chains.map(c=>new Option(c.name||c.chain,c.chain)));$('chain').value=data.chains.some(c=>c.chain===selected)?selected:'all';$('status').textContent='';render();}catch(e){$('status').textContent=e.message+(data?' Showing the previous snapshot.':' Please try again shortly.');}}refresh();setInterval(refresh,60000);

function chartOptions(){if(!data)return;const selected=$('chart-pool').value,rows=data.pools.filter(p=>p.token);$('chart-pool').replaceChildren(...rows.map(p=>new Option(p.symbol+' · '+p.chain,p.chain+':'+p.address)));if(rows.some(p=>p.chain+':'+p.address===selected))$('chart-pool').value=selected;}
function loadCookChart(){if($('chart-drawer').hidden||!data)return;const p=data.pools.find(p=>p.chain+':'+p.address===$('chart-pool').value);if(!p){$('chart-drawer-status').textContent='No indexed pool available.';return;}$('chart-drawer-status').textContent=p.symbol+' · '+p.chain;$('cookchart-frame').hidden=false;$('cookchart-frame').src='https://cookdex.net/charts/'+encodeURIComponent(p.chain)+'/'+encodeURIComponent(p.token)+'/embed?pair='+encodeURIComponent(p.address);}
function closeChart(){$('chart-drawer').hidden=true;$('chart-drawer-toggle').setAttribute('aria-expanded','false');$('cookchart-frame').removeAttribute('src');$('cookchart-frame').hidden=true;}
$('chart-drawer-toggle').onclick=()=>{if(!$('chart-drawer').hidden){closeChart();return;}chartOptions();$('chart-drawer').hidden=false;$('chart-drawer-toggle').setAttribute('aria-expanded','true');loadCookChart();};$('chart-drawer-close').onclick=closeChart;$('chart-pool').onchange=loadCookChart;document.addEventListener('keydown',e=>{if(e.key==='Escape')closeChart();});

let externalSummary;
function externalVolume(bucket) {
 return bucket.pricedSwaps || !bucket.swaps ? money(bucket.usdCents / 100) : 'Not available';
}
function renderExternal() {
 const current = externalSummary?.[$('external-period').value];
 if (!current) return;
 const { total, byChain, byDex } = current;
 $('external-total').textContent = num(total.swaps) + ' confirmed swaps · ' +
  externalVolume(total) + ' · ' + num(total.pricedSwaps) + ' priced';
 const rows = [['Network', byChain], ['DEX', byDex]].flatMap(([group, entries]) =>
  Object.entries(entries).sort((a,b)=>b[1].swaps-a[1].swaps).map(([name, bucket]) => {
   const row = el('tr');
   row.append(el('td', group), el('td', name), el('td', num(bucket.swaps)), el('td', externalVolume(bucket)));
   return row;
  })
 );
 $('external-rows').replaceChildren(...rows);
}
let statsRequest=0;
$('swap-scope').onchange=()=>{externalSummary=null;$('external-rows').replaceChildren();$('external-total').textContent='Loading…';refreshExternal()};
async function refreshExternal() {
 const request=++statsRequest;
 try {
  const response = await fetch('/api/network/external-statistics/summary?scope='+$('swap-scope').value, {cache:'no-store', signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('unavailable');
  const summary = await response.json();
  if (!summary['24h']?.total) throw Error('invalid response');
  if(request!==statsRequest)return; externalSummary = summary;
  renderExternal();
 } catch {
  if(request!==statsRequest)return; $('external-total').textContent = externalSummary ? 'Refresh unavailable. Showing the last result.' : 'External swap statistics are temporarily unavailable.';
 }
}
$('external-period').onchange = renderExternal;
void refreshExternal();
setInterval(refreshExternal, 60000);
