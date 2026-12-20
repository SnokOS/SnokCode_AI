import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { DATA } from './paths.mjs';
let owned=null;
export function ollamaExecutable(){return [join(DATA,'ollama',process.platform==='win32'?'ollama.exe':'ollama'),join(DATA,'ollama',`ollama-${process.platform}`),join(DATA,'ollama/bin/ollama')].find(existsSync);}
export async function localStatus(){
  let models=[],running=[],online=false;
  try{const r=await fetch('http://127.0.0.1:11434/api/tags',{signal:AbortSignal.timeout(1500)});if(r.ok){models=(await r.json()).models||[];online=true;}}catch{}
  // /api/ps lists the models currently loaded in memory: those are "running"
  if(online)try{const r=await fetch('http://127.0.0.1:11434/api/ps',{signal:AbortSignal.timeout(1500)});if(r.ok)running=((await r.json()).models||[]).map(m=>m.name||m.model).filter(Boolean);}catch{}
  return {installed:!!ollamaExecutable(),online,owned:!!owned,models:models.map(m=>({name:m.name,size:m.size,running:running.some(n=>n===m.name||n===m.model)}))};
}
export async function startLocal(){
  if((await localStatus()).online)return {alreadyRunning:true};
  const exe=ollamaExecutable();if(!exe)throw new Error('Install portable Ollama using the local-model setup command shown in System');
  await new Promise((resolve,reject)=>{owned=spawn(exe,['serve'],{env:{...process.env,OLLAMA_MODELS:join(DATA,'ollama/data'),OLLAMA_HOST:'127.0.0.1:11434'},stdio:'ignore'});owned.once('spawn',resolve);owned.once('error',e=>{owned=null;reject(e);});owned.once('exit',()=>{owned=null;});});
  return {starting:true};
}
export function stopLocal(){if(!owned)throw new Error('This server was not started by SnokCode-AI; stop it in its own application');owned.kill('SIGTERM');owned=null;}
// Pull jobs live on the server, so a page reload or a closed tab does not stop a download and failures keep their reason.
const progress=new Map(),controllers=new Map();
const RETAIN_DONE_MS=10000;
export function pullProgress(){return [...progress.values()].filter(p=>p.state==='downloading');}
export function pullJobs(now=Date.now()){
  for(const [model,job] of progress)if(job.state==='done'&&now-job.finishedAt>RETAIN_DONE_MS)progress.delete(model);
  return [...progress.values()];
}
export function dismissPull(model){const job=progress.get(model);if(job&&job.state!=='downloading')progress.delete(model);}
export function cancelPull(model){const controller=controllers.get(model);if(controller){progress.get(model).state='cancelling';controller.abort();}else dismissPull(model);}
// Start a download in the background and return at once; poll pullJobs() for progress, completion or the reason it failed.
export function startPull(model,options={}){
  if(typeof model!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,180}$/.test(model))throw new Error('Invalid Ollama model name');
  if(progress.get(model)?.state==='downloading')throw new Error('This model is already downloading');
  progress.delete(model);const controller=new AbortController();controllers.set(model,controller);
  pullModel(model,controller.signal,options).then(()=>{},()=>{}).finally(()=>controllers.delete(model));
  return progress.get(model)||{model,state:'downloading',status:'starting',completed:0,total:0,speed:0};
}
export async function pullModel(model,signal,{fetcher=fetch,host='http://127.0.0.1:11434'}={}){
  if(typeof model!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,180}$/.test(model))throw new Error('Invalid Ollama model name');
  const state={model,state:'downloading',status:'starting',completed:0,total:0,speed:0,startedAt:Date.now(),error:null};
  const fail=error=>{state.state=signal?.aborted?'cancelled':'failed';state.error=signal?.aborted?null:error.message;state.speed=0;if(state.state==='cancelled')progress.delete(model);throw error;};
  progress.set(model,state);
  // Stream the pull: a non-streaming request sends no response headers until the whole model is downloaded,
  // and Node aborts it after 5 minutes, which breaks every multi-gigabyte download. Ollama resumes partly downloaded layers by itself.
  let res;
  try{res=await fetcher(`${host}/api/pull`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:true}),signal});}
  catch(error){if(error?.name==='AbortError')return fail(error);return fail(new Error('Ollama is not running. Start the server in System first, then download again.'));}
  if(!res.ok){let detail='';try{detail=(await res.json()).error||'';}catch{}return fail(new Error(detail||`Ollama returned HTTP ${res.status}`));}
  try{
    const decoder=new TextDecoder();let buffer='',last=null;const layers=new Map();let sampleAt=Date.now(),sampleBytes=0;
    const handle=line=>{
      if(!line.trim())return;let event;try{event=JSON.parse(line);}catch{return;}
      if(event.error)throw new Error(event.error);
      last=event;state.status=event.status||state.status;
      if(Number.isFinite(event.total)&&event.total>0){
        // One model is several layers: report the sum of all of them, not just the layer that is downloading right now.
        layers.set(event.digest||event.status,{total:event.total,completed:Math.min(Number(event.completed)||0,event.total)});
        let total=0,completed=0;for(const layer of layers.values()){total+=layer.total;completed+=layer.completed;}
        state.total=total;state.completed=completed;
        const now=Date.now();if(now-sampleAt>=800){const rate=(completed-sampleBytes)/((now-sampleAt)/1000);state.speed=state.speed?state.speed*0.6+rate*0.4:rate;sampleAt=now;sampleBytes=completed;}
      }
    };
    for await(const chunk of res.body){buffer+=decoder.decode(chunk,{stream:true});let n;while((n=buffer.indexOf('\n'))>=0){handle(buffer.slice(0,n));buffer=buffer.slice(n+1);}}
    handle(buffer);
    if(last?.status!=='success')throw new Error('The download ended before Ollama reported success (connection lost?). Press Resume: finished parts are reused.');
    state.state='done';state.finishedAt=Date.now();state.completed=state.total||state.completed;state.speed=0;
    return {status:'success'};
  }catch(error){return fail(error);}
}
