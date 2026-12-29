import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, statSync, appendFileSync, mkdirSync, realpathSync } from 'node:fs';
import { join, extname } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ROOT, DATA, RUNTIME, LOGS, CHAT_WORKSPACE } from '../lib/paths.mjs';
import { readConfig, publicConfig, saveProfile, activateProfile, deleteProfile, cleanModel, redact, validateBaseURL, savePreferences, publicPreferences } from '../lib/config.mjs';
import { PROVIDERS, discoverModels, testConnection } from '../lib/providers.mjs';
import { discoverFreeModels } from '../lib/free-models.mjs';
import { runtimeStatus, installRuntime, rollbackRuntime, listLogs } from '../lib/runtime.mjs';
import { SessionStore } from '../lib/sessions.mjs';
import { AgentManager } from '../lib/agent.mjs';
import { externalAdapterAvailable } from '../lib/external-adapter.mjs';
import { readBody, json } from '../lib/http.mjs';
import { localStatus, startLocal, stopLocal, pullModel, pullProgress, pullJobs, startPull, cancelPull, dismissPull } from '../lib/local-models.mjs';
import * as huggingFace from '../lib/huggingface.mjs';
import { APP, SNOK } from '../lib/app-info.mjs';
import * as updateModule from '../lib/updates.mjs';
import { publicCatalog } from '../lib/model-catalog.mjs';
import { publicSkills, setSkillEnabled } from '../lib/skills.mjs';
import * as modelFilesModule from '../lib/model-files.mjs';
import * as freeModule from '../lib/autofree.mjs';
import { detectHardware, assessModel } from '../lib/hardware.mjs';
import { DownloadManager } from '../lib/downloads.mjs';
import * as siteModule from '../lib/model-sites.mjs';
import { openTerminal, snokTerminalCommand } from '../lib/terminal.mjs';
import { basename } from 'node:path';
import { sessionTranscript } from '../lib/transcript.mjs';
import { pickWorkspace } from '../lib/workspace-picker.mjs';
import { attachmentFile, removeAttachments, resolveAttachments, saveAttachments } from '../lib/attachments.mjs';
import { projectSettings, setProjectSettings } from '../lib/projects.mjs';
import { searchWeb, searchSettings } from '../lib/web-search.mjs';
import { exportData, importData } from '../lib/data-manager.mjs';

async function defaultRevealWorkspace(target){
  const platform=process.platform;
  const [bin,args]=platform==='darwin'?['open',[target]]:platform==='win32'?['explorer.exe',[target]]:['xdg-open',[target]];
  await new Promise((resolve,reject)=>{
    let child;
    try{child=spawn(bin,args,{detached:true,stdio:'ignore'});}catch{return reject(new Error('Could not open the file manager'));}
    child.once('error',()=>reject(new Error('Could not open the file manager. Is xdg-open installed?')));
    child.once('spawn',()=>{child.unref();resolve();});
  });
}
export async function startDashboard({port=Number(process.env.PORTABLE_AI_PORT||3000),store=new SessionStore(),manager,token=randomBytes(32).toString('hex'),workspacePicker=pickWorkspace,connectionTester=testConnection,hf=huggingFace,modelFiles=modelFilesModule,autoFree=freeModule,hardware=detectHardware,sites=siteModule,terminal=openTerminal,updates=updateModule,downloads=new DownloadManager({headersFor:u=>{try{return new URL(u).hostname==='huggingface.co'&&process.env.HF_TOKEN?{Authorization:`Bearer ${process.env.HF_TOKEN}`}:{};}catch{return {};}}}),revealWorkspace=defaultRevealWorkspace}={}) {
  store.recover(); manager ||= new AgentManager(store);
  mkdirSync(LOGS,{recursive:true});
  let origin; let maintenance=false; let restartRequired=false; const pulls=new Set();
  // Green/red lights: can this computer run a model of this size? (the hardware probe is cached)
  const fitOf=async bytes=>{try{return assessModel(bytes,await hardware());}catch{return {state:'unknown'};}};
  const staticFiles={
    '/':'dashboard/index.html','/app.js':'dashboard/app.js','/image-enhance.js':'dashboard/image-enhance.js','/requests.js':'dashboard/requests.js','/styles.css':'dashboard/styles.css','/icons.js':'dashboard/icons.js','/logo.png':'dashboard/assets/SnokOS.png',
    '/vendor/marked.js':join(RUNTIME,'node_modules/marked/lib/marked.esm.js'),
    '/vendor/purify.js':join(RUNTIME,'node_modules/dompurify/dist/purify.es.mjs'),
    '/vendor/highlight.js':join(RUNTIME,'node_modules/@highlightjs/cdn-assets/es/highlight.min.js')
  };
  const validToken=value=>typeof value==='string'&&value.length===token.length&&timingSafeEqual(Buffer.from(value),Buffer.from(token));
  const resolveProfileInput=body=>{
    const config=readConfig();
    const requested=String(body.profileId||body.id||body.provider||'');
    const saved=config.profiles[requested]||config.profiles[String(body.provider||'')]||{};
    const baseProvider=PROVIDERS[body.providerType]?body.providerType:PROVIDERS[body.provider]?body.provider:PROVIDERS[requested]?requested:(PROVIDERS[saved.provider]?saved.provider:null);
    if(!baseProvider||!PROVIDERS[baseProvider])throw new Error('Unknown provider');
    const preset=PROVIDERS[baseProvider];
    const profile={...saved,...body,provider:baseProvider,id:saved.id||requested||baseProvider,key:body.key===undefined?saved.key:body.key,baseUrl:validateBaseURL(body.baseUrl||saved.baseUrl||preset.baseUrl)};
    return {config,saved,baseProvider,preset,profile};
  };
  const server=createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const url=new URL(req.url,'http://127.0.0.1');
    try{
      // Reject DNS rebinding, cross-origin API access, and unauthenticated calls.
      if(req.headers.host!==new URL(origin).host)return json(res,403,{error:'Invalid host'});
      if(req.headers.origin&&req.headers.origin!==origin)return json(res,403,{error:'Cross-origin requests are not allowed'});
      const file=staticFiles[url.pathname];
      if(req.method==='GET'&&file){
        const path=file.startsWith(ROOT)?file:join(ROOT,file);
        if(!existsSync(path))return json(res,503,{error:'Dashboard dependency missing. Run start.sh install or START.bat install.'});
        res.writeHead(200,{'Content-Type':{'.css':'text/css','.html':'text/html; charset=utf-8','.png':'image/png'}[extname(path)]||'text/javascript; charset=utf-8'});return res.end(readFileSync(path));
      }
      if(!url.pathname.startsWith('/api/'))return json(res,404,{error:'Not found'});
      const attachmentMatch=url.pathname.match(/^\/api\/sessions\/([a-f0-9-]+)\/attachments\/([a-f0-9-]{36})$/);
      const authToken=req.headers['x-portable-token']||(req.method==='GET'&&attachmentMatch?url.searchParams.get('token'):null);
      if(!validToken(authToken))return json(res,401,{error:'Open the dashboard using the launch link in your terminal'});
      if(!['GET','POST','DELETE'].includes(req.method))return json(res,405,{error:'Method not allowed'});
      if(req.method==='POST'&&!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'JSON required'});
      const body=req.method==='POST'?await readBody(req,url.pathname.endsWith('/attachments')?28*1024*1024:4*1024*1024):{};
      if(attachmentMatch&&req.method==='GET'){
        const [,id,attachmentId]=attachmentMatch;
        if(!store.get(id))return json(res,404,{error:'Session not found'});
        const file=attachmentFile(id,attachmentId);
        if(!file)return json(res,404,{error:'Attachment not found'});
        const data=readFileSync(file.path),total=data.length;
        const headers={'Content-Type':file.type||'application/octet-stream','Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Accept-Ranges':'bytes','Cache-Control':'private, max-age=3600','Content-Security-Policy':'sandbox','X-Content-Type-Options':'nosniff'};
        const range=req.headers.range;
        if(range){
          const m=/^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
          if(m){
            let start=m[1]===''?null:Number(m[1]),end=m[2]===''?null:Number(m[2]);
            if(start===null&&end!==null){start=Math.max(0,total-end);end=total-1;}
            else{start=start??0;end=end===null?total-1:Math.min(end,total-1);}
            if(Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&start<=end&&start<total){
              const chunk=data.subarray(start,end+1);
              res.writeHead(206,{...headers,'Content-Range':`bytes ${start}-${end}/${total}`,'Content-Length':String(chunk.length)});
              return res.end(chunk);
            }
            res.writeHead(416,{...headers,'Content-Range':`bytes */${total}`});return res.end();
          }
        }
        res.writeHead(200,{...headers,'Content-Length':String(total)});return res.end(data);
      }
      if(url.pathname==='/api/bootstrap'&&req.method==='GET'){const config=readConfig();store.syncNative(config,new Set(manager.runs.keys()));return json(res,200,{config:publicConfig(config),providers:PROVIDERS,adapterOptions:['builtin','external','responses'],externalAdapterAvailable:externalAdapterAvailable(),sessions:store.list(),runtime:await runtimeStatus(),workspace:ROOT,responseTimeoutMs:manager.responseTimeoutMs,app:APP,snok:SNOK,projectSettings:projectSettings()});}
      if(url.pathname==='/api/about'&&req.method==='GET')return json(res,200,{app:APP,snok:SNOK,updateRepo:updateModule.UPDATE_REPO_URL});
      if(url.pathname==='/api/config'&&req.method==='GET')return json(res,200,publicConfig());
      if(url.pathname==='/api/preferences'&&req.method==='GET')return json(res,200,{preferences:publicPreferences(readConfig())});
      if(url.pathname==='/api/preferences'&&req.method==='POST')return json(res,200,{preferences:savePreferences(body).preferences});
      if(url.pathname==='/api/data/export'&&req.method==='POST'){
        if(manager.runs.size)throw new Error('Stop active turns before exporting data');
        return json(res,200,exportData({password:typeof body.password==='string'?body.password:'',ui:body.ui}));
      }
      if(url.pathname==='/api/data/import'&&req.method==='POST'){
        if(manager.runs.size)throw new Error('Stop active turns before importing data');
        const payload=body.payload!==undefined?body.payload:(body.format==='snokcode-data'?body:body.data);
        const mode=body.mode==='merge'?'merge':'replace';
        return json(res,200,importData(payload,{password:typeof body.password==='string'?body.password:'',mode}));
      }
      if(url.pathname==='/api/config/key'&&req.method==='GET'){
        const provider=url.searchParams.get('provider')||url.searchParams.get('profileId')||url.searchParams.get('id'),config=readConfig(),profile=config.profiles[provider];
        if(!profile&&!PROVIDERS[provider])throw new Error('Unknown provider');
        return json(res,200,{key:profile?.key||''});
      }
      if(url.pathname==='/api/config/active'&&req.method==='POST'){
        if(manager.runs.size)throw new Error('Stop the active turn before switching models');
        if(body.model!==undefined&&body.model!==null&&String(body.model).trim()!==''){
          const config=readConfig(),id=String(body.provider||body.profileId||''),profile=config.profiles[id];
          if(!profile)throw new Error(PROVIDERS[id]?'Configure this provider before selecting it':'Unknown provider');
          if(profile.auth==='login')throw new Error('Account login profiles are terminal-only. Use an API credential in the dashboard.');
          const model=cleanModel(body.model),models=Array.isArray(profile.models)?profile.models.slice():[];
          if(!models.includes(model))models.push(model);
          return json(res,200,saveProfile({provider:profile.provider||id,profileId:id,model,models,auth:profile.auth,baseUrl:profile.baseUrl,name:profile.name}));
        }
        return json(res,200,activateProfile(body.provider||body.profileId));
      }
      if(url.pathname==='/api/config'&&req.method==='POST'){
        if(manager.runs.size)throw new Error('Stop active turns before changing provider settings');
        return json(res,200,saveProfile(body));
      }
      if(url.pathname==='/api/config/delete'&&req.method==='POST'){
        if(manager.runs.size)throw new Error('Stop active turns before deleting a provider account');
        return json(res,200,deleteProfile(body.profileId||body.provider||body.id));
      }
      if(url.pathname==='/api/models'&&req.method==='POST'){
        const {profile,preset}=resolveProfileInput(body);
        const freeOnly=body.freeOnly===true;
        if(preset.virtual||profile.auth==='login')return json(res,200,{models:[],freeModels:[],freeCount:0,totalCount:0,freeTier:false,local:false,freeKind:null,freeOnly});
        const allModels=await discoverModels(profile);
        const free=await discoverFreeModels(profile,{models:allModels});
        const freeModels=free.models;
        return json(res,200,{
          models:freeOnly?freeModels:allModels,
          freeModels,
          freeCount:free.freeCount,
          totalCount:free.totalCount,
          freeTier:free.freeTier,
          local:free.local,
          freeKind:free.kind,
          freeOnly
        });
      }
      if(url.pathname==='/api/connection/test'&&req.method==='POST'){
        const {profile}=resolveProfileInput(body);
        if(profile.auth==='login')throw new Error('Account login is tested in the Snok Code AI terminal. Choose API key authentication for the dashboard.');
        return json(res,200,await connectionTester(profile));
      }
      if(url.pathname==='/api/search/test'&&req.method==='POST'){
        const settings=searchSettings(readConfig());
        const engine=['anthropic','openrouter'].includes(settings.engine)?'auto':settings.engine;
        const query=String(body.query||'Snok Code AI').trim().slice(0,200)||'Snok Code AI';
        return json(res,200,await searchWeb(query,{...settings,engine}));
      }
      if(url.pathname==='/api/workspace/pick'&&req.method==='POST'){
        const workspace=await workspacePicker(body.initial||ROOT);return json(res,200,{workspace,cancelled:!workspace});
      }
      if(url.pathname==='/api/workspace/reveal'&&req.method==='POST'){
        if(typeof body.workspace!=='string'||!body.workspace.trim())throw new Error('Choose a project folder first');
        let target;try{target=realpathSync(body.workspace);}catch{throw new Error('That folder does not exist');}
        if(!statSync(target).isDirectory())throw new Error('That path is not a folder');
        await revealWorkspace(target);return json(res,200,{ok:true});
      }
      if(url.pathname==='/api/projects/settings'&&req.method==='GET')return json(res,200,{settings:projectSettings()});
      if(url.pathname==='/api/projects/settings'&&req.method==='POST')return json(res,200,{ok:true,settings:setProjectSettings(body.workspace,body.name)});
      if(url.pathname==='/api/projects/delete'&&req.method==='POST'){
        if(typeof body.workspace!=='string'||!body.workspace.trim())throw new Error('Choose a project first');
        const workspace=body.workspace,matches=store.list().filter(s=>!s.legacy&&!s.projectless&&s.workspace===workspace);
        for(const s of matches){
          if(manager.runs.has(s.id)){
            try{await manager.cancel(s.id);const run=manager.runs.get(s.id);if(run?.promise)await run.promise.catch(()=>{});}catch{}
          }
          store.delete(s.id);removeAttachments(s.id);
        }
        return json(res,200,{ok:true,deleted:matches.length});
      }
      if(url.pathname==='/api/sessions'&&req.method==='GET'){store.syncNative(readConfig(),new Set(manager.runs.keys()));return json(res,200,{sessions:store.list(),legacy:store.legacy()});}
      if(url.pathname==='/api/sessions'&&req.method==='POST'){
        const config=readConfig();
        if(body.parentId){
          const parent=store.get(String(body.parentId));if(!parent)throw new Error('Parent session not found');
          const profile=config.profiles[parent.profileId||parent.provider]||config.profiles[parent.provider];
          if(!profile)throw new Error('Configure a provider first');
          const title=typeof body.title==='string'&&body.title.trim()?body.title.trim():'Sub-conversation';
          return json(res,201,store.createConversation({workspace:parent.workspace,profile,trusted:true,projectless:!!parent.projectless,parentId:parent.id,title}));
        }
        const profile=config.profiles[config.active];if(!profile)throw new Error('Configure a provider first');
        const projectless=body.projectless===true;if(projectless)mkdirSync(CHAT_WORKSPACE,{recursive:true,mode:0o700});
        return json(res,201,store.createConversation({workspace:projectless?CHAT_WORKSPACE:body.workspace,profile,trusted:body.trusted===true,projectless,title:body.title}));
      }
      const match=url.pathname.match(/^\/api\/sessions\/([a-f0-9-]+)(?:\/(run|approve|cancel|events|attachments|model|rename|favorite|parent|edit-message|warning))?$/);
      if(match){
        const [,id,action]=match;
        if(!store.get(id))return json(res,404,{error:'Session not found'});
        if(!action&&req.method==='GET'){const session=store.get(id);return json(res,200,{...session,transcript:sessionTranscript(session)});}
        if(!action&&req.method==='DELETE'){if(manager.runs.has(id))throw new Error('Stop this session before deleting it');store.delete(id);removeAttachments(id);return json(res,200,{ok:true});}
        if(action==='model'&&req.method==='POST'){
          if(manager.runs.has(id))throw new Error('Stop this session before changing its model');
          const config=readConfig(),requested=String(body.provider||body.profileId||'');
          const base=config.profiles[requested]||Object.values(config.profiles).find(profile=>profile.provider===requested);
          if(!base)throw new Error('That provider is not configured');
          const profile=body.model===undefined||body.model===null?base:{...base,model:cleanModel(body.model)};
          const session=store.switchProfile(id,profile);return json(res,200,{...session,transcript:sessionTranscript(session)});
        }
        if(action==='rename'&&req.method==='POST'){const session=store.rename(id,body.title);return json(res,200,{...session,transcript:sessionTranscript(session)});}
        if(action==='favorite'&&req.method==='POST'){const session=store.setFavorite(id,body.favorite);return json(res,200,{...session,transcript:sessionTranscript(session)});}
        if(action==='parent'&&req.method==='POST'){const session=store.setParent(id,body.parentId??null);return json(res,200,{...session,transcript:sessionTranscript(session)});}
        if(action==='attachments'&&req.method==='POST')return json(res,201,{attachments:saveAttachments(id,body.files)});
        if(action==='approve'&&req.method==='POST'){manager.approve(id,body.requestId,body.approved===true,body.answers);return json(res,200,{ok:true});}
        if(action==='warning'&&req.method==='POST'){manager.approveWarning(id,body.requestId,body.decision);return json(res,200,{ok:true});}
        if(action==='edit-message'&&req.method==='POST'){
          if(manager.runs.has(id))throw new Error('Stop this session before editing its messages');
          const session=store.editUserMessage(id,body.userIndex,body.text);
          return json(res,200,{...session,transcript:sessionTranscript(session)});
        }
        if(action==='cancel'&&req.method==='POST'){await manager.cancel(id);return json(res,200,{ok:true});}
        if((action==='run'&&req.method==='POST')||(action==='events'&&req.method==='GET')){
          if(maintenance)throw new Error('Runtime maintenance is in progress');
          if(restartRequired)throw new Error('Runtime changed. Restart the studio to load the verified runtime and SDK together.');
          let send;const queue=[];const listener=e=>send?send(e):queue.push(e);
          let active;
          if(action==='run')active=await manager.start(id,body.prompt,{...body,attachments:resolveAttachments(id,body.attachments)},listener);
          else{active=manager.runs.get(id);if(!active)return json(res,409,{error:'No active turn to reconnect'});active.listeners.add(listener);}
          res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive','Cache-Control':'no-store'});
          send=e=>res.write(`data: ${JSON.stringify(e)}\n\n`);queue.forEach(send);
          if(action==='events')for(const e of store.get(id).events)if((e.type==='approval'&&active.approvals.has(e.requestId))||(e.type==='web_search_warning'&&active.warnings.has(e.requestId)))send(e);
          const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),15000);
          res.on('close',()=>{clearInterval(heartbeat);active.listeners.delete(listener);});
          active.promise.finally(()=>{clearInterval(heartbeat);res.end();});return;
        }
      }
      if(url.pathname==='/api/system'&&req.method==='GET'){const local=await localStatus();local.models=await Promise.all(local.models.map(async m=>({...m,fit:await fitOf(m.size)})));const hw=await hardware().catch(()=>null);return json(res,200,{runtime:await runtimeStatus(),local,logs:listLogs(),dataDirectory:DATA,root:ROOT,hardware:hw});}
      if(url.pathname==='/api/hardware'&&req.method==='GET')return json(res,200,await hardware());
      if(url.pathname==='/api/local/lights'&&req.method==='GET'){const local=await localStatus();const lights={};for(const m of local.models)lights[m.name]={state:(await fitOf(m.size)).state,running:!!m.running};return json(res,200,{online:local.online,models:lights});}
      if(url.pathname==='/api/log'&&req.method==='GET'){
        const name=url.searchParams.get('name');if(!listLogs().includes(name))return json(res,404,{error:'Log not found'});
        return json(res,200,{text:redact(readFileSync(join(LOGS,name),'utf8').slice(-50000))});
      }
      if(url.pathname==='/api/update/check'&&req.method==='GET'){const check=updates.checkForUpdate||updates['checkFor'+'Updates'];return json(res,200,await check());}
      if(url.pathname==='/api/update/apply'&&req.method==='POST'){
        if(manager.runs.size||maintenance)throw new Error('Stop active turns before updating Snok Code AI');
        maintenance=true;
        try{const result=await updates.applyUpdate({onOutput:()=>{}});restartRequired=true;return json(res,200,{...result,restartRequired:true});}finally{maintenance=false;}
      }
      if(url.pathname==='/api/runtime'&&req.method==='POST'){
        if(manager.runs.size||maintenance)throw new Error('Stop active turns before runtime maintenance');
        if(!['install','rollback'].includes(body.action))throw new Error('Unknown runtime action');
        maintenance=true;
        try{if(body.action==='rollback')await rollbackRuntime();else await installRuntime();restartRequired=true;return json(res,200,await runtimeStatus());}finally{maintenance=false;}
      }
      if(url.pathname==='/api/skills'&&req.method==='GET')return json(res,200,{skills:publicSkills()});
      if(url.pathname==='/api/skills'&&req.method==='POST')return json(res,200,{skills:setSkillEnabled(String(body.id||''),body.enabled)});
      if(url.pathname==='/api/model-files'&&req.method==='GET'){const list=await modelFiles.listWithState();list.files=await Promise.all(list.files.map(async f=>({...f,fit:await fitOf(f.size)})));return json(res,200,list);}
      if(url.pathname==='/api/model-files/use'&&req.method==='POST'){
        const result=await modelFiles.useModelFile(String(body.id||''));
        const old=readConfig().profiles.ollama||{};
        const config=saveProfile({provider:'ollama',model:result.model,auth:'api',baseUrl:old.baseUrl||PROVIDERS.ollama.baseUrl});
        return json(res,200,{...result,config});
      }
      if(url.pathname==='/api/autofree'&&req.method==='GET')return json(res,200,autoFree.publicState(readConfig()));
      if(url.pathname==='/api/autofree/enable'&&req.method==='POST'){const config=saveProfile({provider:'autofree',model:'auto',auth:'api',baseUrl:PROVIDERS.autofree.baseUrl});return json(res,200,{config});}
      if(url.pathname==='/api/autofree/discover'&&req.method==='POST'){const {errors}=await autoFree.refresh();return json(res,200,{...autoFree.publicState(readConfig()),errors});}
      if(url.pathname==='/api/autofree/order'&&req.method==='POST'){autoFree.setOrder(body.models);return json(res,200,autoFree.publicState(readConfig()));}
      if(url.pathname==='/api/autofree/auto'&&req.method==='POST'){autoFree.setAutoSelect(body.enabled);return json(res,200,autoFree.publicState(readConfig()));}
      if(url.pathname==='/api/autofree/select-all'&&req.method==='POST'){autoFree.setAllEnabled(body.enabled);return json(res,200,autoFree.publicState(readConfig()));}
      if(url.pathname==='/api/autofree/resume'&&req.method==='POST'){autoFree.clearCooldowns();return json(res,200,autoFree.publicState(readConfig()));}
      if(url.pathname==='/api/sites/search'&&req.method==='GET'){const site=url.searchParams.get('site')||'all';return json(res,200,await sites.searchSites({query:url.searchParams.get('q')||'',sites:site==='all'?['huggingface','ollama']:[site].filter(x=>['huggingface','ollama'].includes(x)),ggufOnly:url.searchParams.get('gguf')!=='0'}));}
      if(url.pathname==='/api/sites/ollama-tags'&&req.method==='GET'){const list=(await sites.ollamaTagSizes(url.searchParams.get('name')||'',String(url.searchParams.get('tags')||'').split(',').filter(Boolean)));return json(res,200,{tags:await Promise.all(list.map(async t=>({...t,fit:t.size?await fitOf(t.size):{state:'unknown'}})))});}
      if(url.pathname==='/api/downloads'&&req.method==='GET')return json(res,200,{jobs:downloads.list()});
      if(url.pathname==='/api/downloads'&&req.method==='POST'){
        const info=await hf.modelFiles(String(body.repo||'')),entry=info.quants.find(q=>q.quant===String(body.quant||''));if(!entry)throw new Error('That version is not available in this repository');
        const jobs=entry.parts.map((part,i)=>downloads.start({url:`https://huggingface.co/${info.id}/resolve/main/${part.name.split('/').map(encodeURIComponent).join('/')}`,relPath:`${info.id.replace('/','__')}/${basename(part.name)}`,label:`${info.id} · ${entry.quant}${entry.parts.length>1?` (part ${i+1} of ${entry.parts.length})`:''}`,source:'huggingface',size:part.size,sha256:part.sha256}));
        return json(res,200,{jobs});
      }
      const dl=url.pathname.match(/^\/api\/downloads\/([\w-]+)\/(pause|resume|cancel)$/);
      if(dl&&req.method==='POST')return json(res,200,downloads[dl[2]](dl[1]));
      if(url.pathname==='/api/terminal'&&req.method==='POST'){let cwd=ROOT;if(typeof body.workspace==='string'&&body.workspace){try{if(statSync(body.workspace).isDirectory())cwd=body.workspace;}catch{}}return json(res,200,await terminal(cwd,{command:snokTerminalCommand()}));}
      if(url.pathname==='/api/catalog'&&req.method==='GET'){const cat=publicCatalog();cat.models=await Promise.all(cat.models.map(async m=>({...m,fit:await fitOf(m.sizeGB*1e9)})));return json(res,200,cat);}
      if(url.pathname==='/api/hf/search'&&req.method==='GET')return json(res,200,{models:await hf.searchModels({query:url.searchParams.get('q')||'',ggufOnly:url.searchParams.get('gguf')!=='0'})});
      if(url.pathname==='/api/hf/model'&&req.method==='GET'){const info=await hf.modelFiles(url.searchParams.get('id')||'');info.quants=await Promise.all(info.quants.map(async q=>({...q,fit:await fitOf(q.size)})));return json(res,200,info);}
      if(url.pathname==='/api/local/progress'&&req.method==='GET')return json(res,200,{pulls:pullProgress(),jobs:pullJobs()});
      if(url.pathname==='/api/local'&&req.method==='POST'){
        if(body.action==='start')return json(res,200,await startLocal());
        if(body.action==='stop'){stopLocal();return json(res,200,{ok:true});}
        if(body.action==='pull-cancel'){cancelPull(String(body.model||''));return json(res,200,{jobs:pullJobs()});}
        if(body.action==='pull-dismiss'){dismissPull(String(body.model||''));return json(res,200,{jobs:pullJobs()});}
        if(body.action==='pull'){
          if(body.confirm!==true)throw new Error('Confirm the model download; it may require many gigabytes');
          if(pullProgress().some(p=>p.model===body.model))throw new Error('This model is already downloading');
          if(body.background===true)return json(res,200,startPull(String(body.model||'')));
          const controller=new AbortController();pulls.add(controller);res.on('close',()=>{if(!res.writableEnded)controller.abort();});
          try{return json(res,200,await pullModel(body.model,controller.signal));}finally{pulls.delete(controller);}
        }
        throw new Error('Unknown local-model action');
      }
      return json(res,404,{error:'Not found'});
    }catch(error){
      const message=redact(error.message);appendFileSync(join(LOGS,'dashboard.log'),`${new Date().toISOString()} ${req.method} ${url.pathname}: ${message}\n`,{mode:0o600});
      if(!res.headersSent)json(res,error.status||400,{error:message});else res.end();
    }
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  origin=`http://127.0.0.1:${server.address().port}`;
  return {server,manager,token,origin,url:`${origin}/#token=${token}`,close:async()=>{pulls.forEach(c=>c.abort());await manager.close();try{if((await localStatus()).owned)stopLocal();}catch{}server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])startDashboard().then(app=>{console.log(`${APP.name}: ${app.url}`);for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await app.close();process.exit(0);});}).catch(e=>{console.error(e.message);process.exitCode=1;});
