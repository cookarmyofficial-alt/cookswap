import {COOKDEX_ORIGIN} from './settings.mjs';
const GET=/^\/(?:me|status|market|wallet\/assets\/[a-z]+|withdrawals|balance\/[a-z]+|trade\/balances\/[a-z]+\/[A-Za-z0-9]+|trade\/(?:history|[0-9a-f-]{36})|withdrawals\/(?:preferences|[0-9a-f-]{36}))$/;
const POST=/^\/(?:wallet\/send\/prepare|auth\/(?:login|logout|register|wallet\/(?:challenge|verify))|trade\/(?:quote|market-quote)|trade\/[0-9a-f-]{36}\/execute|withdrawals\/(?:rpc|preferences|dex-session|contract\/prepare|[0-9a-f-]{36}\/(?:contract-execute|send-execute|cancel)))$/;
export function installLaunchpadProxy(app, externalStatistics){
 app.use('/api/cooklaunch',async(req,res)=>{
  if(!COOKDEX_ORIGIN)return res.sendStatus(503);
  if(!(req.method==='GET'?GET:req.method==='POST'?POST:/$a/).test(req.path))return res.status(404).json({error:'Endpoint unavailable.'});
  if(req.method==='POST'&&(req.get('origin')!==(process.env.APP_ORIGIN||'http://localhost:5012')||!req.is('application/json')||req.get('sec-fetch-site')==='cross-site'))return res.status(403).json({error:'Same-origin request required.'});
  try{
   const headers={Accept:'application/json'};
   const cookie=String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>/^cooklaunch_session=[A-Za-z0-9_-]{43}$/.test(v));if(cookie)headers.Cookie=cookie;
   if(req.method==='POST'){headers['Content-Type']='application/json';headers.Origin=COOKDEX_ORIGIN;const csrf=req.get('x-cooklaunch-csrf');if(csrf&&/^[A-Za-z0-9_-]{32}$/.test(csrf))headers['x-cooklaunch-csrf']=csrf;}
   const upstream=await fetch(COOKDEX_ORIGIN+'/api/launchpad'+req.path+(req.url.includes('?')?req.url.slice(req.url.indexOf('?')):''),{method:req.method,headers,body:req.method==='POST'?JSON.stringify(req.body):undefined,redirect:'error',signal:AbortSignal.timeout(55000)});
   for(const c of upstream.headers.getSetCookie())if(/^cooklaunch_session=/i.test(c))res.append('Set-Cookie',c.replace(/;\s*(?:Domain|Path|SameSite)=[^;]+/gi,'')+'; Path=/api/cooklaunch; SameSite=Strict');
   if(req.path==='/withdrawals/dex-session')for(const c of upstream.headers.getSetCookie())if(/^dex_user_session=/i.test(c))res.append('Set-Cookie',c.replace(/;\s*(?:Domain|Path|SameSite)=[^;]+/gi,'')+'; Path=/api/cookdex; Secure; HttpOnly; SameSite=Lax');
   if(!upstream.headers.get('content-type')?.includes('application/json'))throw Error('Login service unavailable.');
   const data=await upstream.text();
   if(upstream.ok&&cookie&&req.path.startsWith('/trade/')){
    try{
     const observation=externalStatistics.observeInternal(req.path,req.method,JSON.parse(data));
     if(req.path==='/trade/market-quote') await observation;
     else void observation.catch(error=>console.warn('CookSwap internal statistics:',error.message));
    }catch(error){console.warn('CookSwap internal statistics:',error.message);}
   }
   res.set('Cache-Control','no-store, private').status(upstream.status).type('application/json').send(data);
  }catch{res.status(502).json({error:'CookLaunch is temporarily unavailable. Please retry.'});}
 });
}
