import {AsyncLocalStorage} from 'node:async_hooks';
const scopes=new AsyncLocalStorage();
const expired=scope=>scope&&(scope.closed||Date.now()>=scope.expiresAt);
const budgetError=()=>Error('RPC quote search budget expired.');
export async function withRpcBudget(fn,{timeoutMs=12000}={}){const scope={expiresAt:Date.now()+timeoutMs,closed:false};try{return await scopes.run(scope,fn);}finally{scope.closed=true;}}
export function shortenRpcBudget(milliseconds){const scope=scopes.getStore();if(scope)scope.expiresAt=Math.min(scope.expiresAt,Date.now()+milliseconds);}
// Bound public RPC bursts across all quote requests sharing this provider.
// Existing errors and replies are preserved; no transaction data is altered.
export function limitRpcRequests(provider,{concurrency=4,intervalMs=25}={}){
 const send=provider.send.bind(provider),queue=[];let active=0,nextAt=0,timer=null;
 function pump(){
  while(queue.length&&expired(queue[0].scope))queue.shift().reject(budgetError());if(!queue.length||active>=concurrency)return;
  const delay=nextAt-Date.now();if(delay>0){if(!timer)timer=setTimeout(()=>{timer=null;pump();},delay);return;}
  const task=queue.shift();active++;nextAt=Date.now()+intervalMs;
  Promise.resolve().then(()=>send(task.method,task.params)).then(task.resolve,task.reject).finally(()=>{active--;pump();});pump();
 }
 provider.send=(method,params)=>new Promise((resolve,reject)=>{const scope=scopes.getStore();if(expired(scope)){reject(budgetError());return;}if(queue.length>=512){reject(Error('RPC requests are busy. Retry shortly.'));return;}queue.push({method,params,resolve,reject,scope});pump();});return provider;
}
