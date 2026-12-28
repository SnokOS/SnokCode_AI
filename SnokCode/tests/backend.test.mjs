import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, existsSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
const temp=mkdtempSync(join(tmpdir(),'portable-ai-tests-'));process.env.PORTABLE_AI_DATA_DIR=join(temp,'data');
const { saveProfile,activateProfile,readConfig,publicConfig,redact,parseLegacy,migrateLegacy,validateBaseURL,savePreferences,publicPreferences }=await import('../lib/config.mjs');
const { PROVIDERS,providerEnvironment,testConnection }=await import('../lib/providers.mjs');
const { SessionStore,profileFingerprint }=await import('../lib/sessions.mjs');
const { AgentManager }=await import('../lib/agent.mjs');
const { startDashboard }=await import('../dashboard/server.mjs');
const { installRuntime,rollbackRuntime,manifest }=await import('../lib/runtime.mjs');
const { sessionTranscript }=await import('../lib/transcript.mjs');
const { pickWorkspace }=await import('../lib/workspace-picker.mjs');
const { nativeSessionId }=await import('../lib/native-sessions.mjs');
test.after(()=>rmSync(temp,{recursive:true,force:true}));
const profile={provider:'custom',model:'test-model',auth:'api',baseUrl:'http://127.0.0.1:9099/v1',key:'test-secret-not-real'};
test('every provider preset is well formed and safe configuration round trips',()=>{
  const ids=Object.keys(PROVIDERS);assert.equal(ids.length,18);
  for(const id of ['anthropic','openrouter','deepseek','nvidia','gemini','openai','ollama','lmstudio','custom','groq','cerebras','mistral','sambanova','huggingface','together','fireworks','xai','autofree'])assert.ok(PROVIDERS[id],id);
  assert.equal(new Set(ids.map(id=>PROVIDERS[id].short)).size,ids.length,'monograms are unique');
  for(const [id,p] of Object.entries(PROVIDERS)){assert.ok(p.name&&p.short&&p.description,id);assert.ok(['openai','anthropic'].includes(p.transport),id);assert.doesNotThrow(()=>validateBaseURL(p.baseUrl),id);}
  for(const id of ['groq','cerebras','mistral','sambanova','huggingface','together','fireworks','xai'])assert.equal(PROVIDERS[id].transport,'openai',`${id} is OpenAI-compatible`);
  assert.equal(PROVIDERS.autofree.virtual,true);saveProfile({...profile,contextWindow:128000});
  assert.equal(readConfig().profiles.custom.contextWindow,128000);assert.throws(()=>saveProfile({...profile,contextWindow:100}),/Context window/);
  assert.equal(readConfig().profiles.custom.key,profile.key);assert.equal(publicConfig().profiles.custom.hasKey,true);assert.equal(publicConfig().profiles.custom.key,undefined);
  saveProfile({...profile,key:undefined,model:'next'});assert.equal(readConfig().profiles.custom.key,profile.key);saveProfile(profile);
  assert.equal(redact(`value ${profile.key}`),'value [REDACTED]');
  assert.throws(()=>validateBaseURL('http://remote.example/v1'),/HTTPS/);assert.throws(()=>validateBaseURL('https://key:secret@example.com'),/without credentials/);
  saveProfile({provider:'openrouter',model:'free-test',auth:'api',baseUrl:'https://openrouter.ai/api/v1',key:'fixture-key'});assert.equal(readConfig().profiles.openrouter.baseUrl,'https://openrouter.ai/api');
  assert.equal(activateProfile('openrouter').active,'openrouter');assert.throws(()=>activateProfile('gemini'),/Configure/);saveProfile(profile);
});
test('permission, thinking and effort preferences persist across restarts',()=>{
  const defaults={webSearchEngine:'auto',searxngUrl:'',exaApiKey:'',hasExaKey:false,notificationsEnabled:true,notificationDurationMs:5000,notificationSoundsEnabled:true,notificationVolume:70};
  const saved=savePreferences({permissionMode:'bypassPermissions',thinking:true,effort:'high'});
  assert.deepEqual(saved.preferences,{permissionMode:'bypassPermissions',thinking:true,effort:'high',...defaults});
  assert.deepEqual(publicPreferences(),{permissionMode:'bypassPermissions',thinking:true,effort:'high',...defaults});
  assert.equal(readConfig().preferences.effort,'high');
  assert.equal(publicConfig().preferences.permissionMode,'bypassPermissions');
  assert.throws(()=>savePreferences({permissionMode:'auto'}),/permission/);
  assert.throws(()=>savePreferences({thinking:'yes'}),/Thinking/);
  assert.throws(()=>savePreferences({effort:'extreme'}),/effort/);
  assert.throws(()=>savePreferences({webSearchEngine:'bing'}),/search engine/);
  assert.throws(()=>savePreferences({searxngUrl:'http://remote.example'}),/HTTPS/);
  assert.throws(()=>savePreferences({searxngUrl:'ftp://searx.be'}),/HTTP/);
  assert.throws(()=>savePreferences({notificationsEnabled:'yes'}),/Notification/);
  assert.throws(()=>savePreferences({notificationDurationMs:200}),/duration/);
  assert.throws(()=>savePreferences({notificationDurationMs:90000}),/duration/);
  assert.throws(()=>savePreferences({notificationSoundsEnabled:'yes'}),/sound/i);
  assert.throws(()=>savePreferences({notificationVolume:-1}),/volume/i);
  assert.throws(()=>savePreferences({notificationVolume:101}),/volume/i);
  const updated=savePreferences({webSearchEngine:'searxng',searxngUrl:'https://searx.be/',exaApiKey:'exa-secret',notificationsEnabled:false,notificationDurationMs:8000,notificationSoundsEnabled:false,notificationVolume:35});
  assert.equal(updated.preferences.webSearchEngine,'searxng');
  assert.equal(updated.preferences.searxngUrl,'https://searx.be');
  assert.equal(updated.preferences.exaApiKey,'');
  assert.equal(updated.preferences.hasExaKey,true);
  assert.equal(updated.preferences.notificationsEnabled,false);
  assert.equal(updated.preferences.notificationDurationMs,8000);
  assert.equal(updated.preferences.notificationSoundsEnabled,false);
  assert.equal(updated.preferences.notificationVolume,35);
  assert.equal(readConfig().preferences.exaApiKey,'exa-secret');
  savePreferences({permissionMode:'default',thinking:false,effort:'medium',webSearchEngine:'auto',searxngUrl:'',clearExaKey:true,notificationsEnabled:true,notificationDurationMs:5000,notificationSoundsEnabled:true,notificationVolume:70});
  assert.deepEqual(publicPreferences(),{permissionMode:'default',thinking:false,effort:'medium',...defaults});
});
test('legacy config parsing handles CRLF and keeps equal signs',()=>{
  const env=parseLegacy('# c\r\nAI_PROVIDER=openai\r\nOPENAI_BASE_URL=https://openrouter.ai/api/v1\r\nOPENAI_API_KEY=abc=def\r\nOPENAI_MODEL=model-a\r\n');
  const migrated=migrateLegacy(env);assert.equal(migrated.provider,'openrouter');assert.equal(migrated.key,'abc=def');assert.equal(migrated.baseUrl,'https://openrouter.ai/api');
});
test('provider environments remove ambient credentials and pin all model roles',()=>{
  const parent={HOME:'/unchanged',PATH:'/bin',ANTHROPIC_API_KEY:'must-not-leak',ANTHROPIC_AUTH_TOKEN:'must-not-leak',CLAUDE_CODE_USE_OPENAI:'1',OPENAI_API_KEY:'must-not-leak',AWS_SECRET_ACCESS_KEY:'must-not-leak'};
  const env=providerEnvironment(profile,{adapter:{url:'http://127.0.0.1:1',token:'local-token'},parent});
  assert.equal(env.HOME,'/unchanged');assert.equal(env.ANTHROPIC_AUTH_TOKEN,'local-token');assert.equal(env.OPENAI_API_KEY,undefined);assert.equal(env.AWS_SECRET_ACCESS_KEY,undefined);assert.equal(env.ANTHROPIC_DEFAULT_HAIKU_MODEL,profile.model);
  assert.throws(()=>providerEnvironment({provider:'openrouter',auth:'login',baseUrl:'https://openrouter.ai/api'},{}),/Subscription/);
  assert.throws(()=>providerEnvironment({provider:'anthropic',auth:'login'},{dashboard:true}),/terminal-only/);
});
test('connection test uses an authenticated provider endpoint and reports rejected keys',async()=>{
  let request;
  const candidate={provider:'openrouter',baseUrl:PROVIDERS.openrouter.baseUrl,key:'candidate-key'};
  const success=await testConnection(candidate,{fetcher:async(url,options)=>{request={url,options};return new Response('{}',{status:200,headers:{'content-type':'application/json'}});}});
  assert.equal(request.url,'https://openrouter.ai/api/v1/auth/key');assert.equal(request.options.headers.Authorization,'Bearer candidate-key');assert.equal(success.ok,true);
  await assert.rejects(testConnection(candidate,{fetcher:async()=>new Response(JSON.stringify({error:{message:'API key expired: candidate-key'}}),{status:401,headers:{'content-type':'application/json'}})}),error=>/credential was rejected.*API key expired.*\[REDACTED\]/i.test(error.message));
});
test('session workspace trust, traversal rejection, fingerprint and recovery',()=>{
  const store=new SessionStore(join(temp,'sessions'));assert.throws(()=>store.create({workspace:temp,profile,trusted:false}),/trust/);
  const session=store.create({workspace:temp,profile,trusted:true});assert.throws(()=>store.get('../secret'),/Invalid/);
  session.status='running';store.save(session);store.recover();assert.equal(store.get(session.id).status,'interrupted');assert.equal(store.list().length,1);store.delete(session.id);assert.equal(store.list().length,0);
});
test('native workspace picker validates the selected directory and handles cancellation',async()=>{
  let invocation;
  assert.equal(await pickWorkspace(temp,{platform:'darwin',runner:async(command,args)=>{invocation={command,args};return `${temp}\n`;}}),realpathSync(temp));
  assert.equal(invocation.command,'/usr/bin/osascript');assert.equal(invocation.args.at(-1),realpathSync(temp));
  assert.equal(await pickWorkspace(temp,{platform:'darwin',runner:async()=>{throw Object.assign(new Error('User canceled.'),{code:1});}}),null);
  assert.equal(await pickWorkspace(temp,{platform:'win32',runner:async(command,args,options)=>{invocation={command,args,options};return temp;}}),realpathSync(temp));
  assert.equal(invocation.command,'powershell.exe');assert.equal(invocation.args.at(-2),'-Command');
  assert.match(invocation.args.at(-1),/ShowDialog\(\$owner\)/);assert.equal(invocation.args.includes(temp),false);
  assert.equal(invocation.options.env.PORTABLE_AI_WORKSPACE_PICKER_INITIAL,realpathSync(temp));
});
test('failed runtime installation preserves the working copy',async()=>{
  const target=join(temp,'runtime/current');let staging;mkdirSync(target,{recursive:true});writeFileSync(join(target,'keep.txt'),'working');
  await assert.rejects(installRuntime({target,runner:async(_cmd,_args,options)=>{staging=options.cwd;writeFileSync(join(staging,'downloaded-part'),'reusable');throw new Error('simulated install failure');}}),/preserved for the next attempt.*runtime-install\.log/s);
  assert.equal(readFileSync(join(target,'keep.txt'),'utf8'),'working');assert.equal(existsSync(join(temp,'runtime/install.lock')),false);
  assert.equal(readFileSync(join(staging,'downloaded-part'),'utf8'),'reusable');
  assert.match(readFileSync(join(temp,'data/logs/runtime-install.log'),'utf8'),/INSTALL FAILED[\s\S]*simulated install failure/);
  const retryOutput=[];
  await assert.rejects(installRuntime({target,onOutput:text=>retryOutput.push(text),runner:async(_cmd,_args,options)=>{assert.equal(readFileSync(join(options.cwd,'downloaded-part'),'utf8'),'reusable');throw new Error('retry fixture');}}),/retry fixture/);
  assert.match(retryOutput.join(''),/Resuming the previous incomplete installation/);
});
test('verified runtime replacement retains the old copy and rollback restores it',async()=>{
  const target=join(temp,'transaction/current');let installArgs;
  const writeRuntime=(dir,tag)=>{mkdirSync(join(dir,'node_modules/@anthropic-ai/claude-code/bin'),{recursive:true});writeFileSync(join(dir,'node_modules/@anthropic-ai/claude-code/package.json'),JSON.stringify({bin:{claude:'bin/claude.exe'}}));writeFileSync(join(dir,'node_modules/@anthropic-ai/claude-code/bin/claude.exe'),tag);for(const dep of Object.keys(manifest.dependencies)){if(dep==='@anthropic-ai/claude-code')continue;mkdirSync(join(dir,'node_modules',dep),{recursive:true});writeFileSync(join(dir,'node_modules',dep,'package.json'),JSON.stringify({name:dep}));}};
  writeRuntime(target,'old');
  await installRuntime({target,runner:async(cmd,args,options)=>{if(args[0]==='--version')return '2.1.247 (Claude Code)';installArgs=args;writeRuntime(options.cwd,'new');return '';}});
  assert.equal(installArgs[installArgs.indexOf('--no-fund')+1],'--save=false');assert.ok(installArgs.includes('--no-bin-links'));
  const exe='node_modules/@anthropic-ai/claude-code/bin/claude.exe';assert.equal(readFileSync(join(target,exe),'utf8'),'new');
  await rollbackRuntime({target,runner:async()=> '2.1.247 (Claude Code)'});assert.equal(readFileSync(join(target,exe),'utf8'),'old');
});
test('dashboard blocks unauthenticated, cross-origin and rebinding requests',async t=>{
  const app=await startDashboard({port:0,store:new SessionStore(join(temp,'http-sessions')),workspacePicker:async()=>temp,connectionTester:async candidate=>({ok:true,message:`Validated ${candidate.provider}`} )});t.after(()=>app.close());
  assert.equal((await fetch(`${app.origin}/api/config`)).status,401);
  assert.equal((await fetch(`${app.origin}/api/config`,{headers:{'X-Portable-Token':app.token,Origin:'http://evil.example'}})).status,403);
  const rebinding=await new Promise((resolve,reject)=>{const req=request(`${app.origin}/api/config`,{headers:{'X-Portable-Token':app.token,Host:'evil.example'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);req.end();});assert.equal(rebinding,403);
  const response=await fetch(`${app.origin}/api/config`,{headers:{'X-Portable-Token':app.token}});assert.equal(response.status,200);assert.doesNotMatch(await response.text(),/test-secret-not-real/);
  const prefsPost=await fetch(`${app.origin}/api/preferences`,{method:'POST',headers:{'X-Portable-Token':app.token,'Content-Type':'application/json'},body:JSON.stringify({permissionMode:'bypassPermissions',thinking:true,effort:'high'})});
  assert.equal(prefsPost.status,200);assert.deepEqual((await prefsPost.json()).preferences,{permissionMode:'bypassPermissions',thinking:true,effort:'high',webSearchEngine:'auto',searxngUrl:'',exaApiKey:'',hasExaKey:false,notificationsEnabled:true,notificationDurationMs:5000,notificationSoundsEnabled:true,notificationVolume:70});
  const boot=await (await fetch(`${app.origin}/api/bootstrap`,{headers:{'X-Portable-Token':app.token}})).json();
  assert.equal(boot.config.preferences.permissionMode,'bypassPermissions');assert.equal(boot.config.preferences.thinking,true);assert.equal(boot.config.preferences.effort,'high');
  savePreferences({permissionMode:'default',thinking:false,effort:'medium'});
  const keyResponse=await fetch(`${app.origin}/api/config/key?provider=custom`,{headers:{'X-Portable-Token':app.token}});assert.equal(keyResponse.status,200);assert.deepEqual(await keyResponse.json(),{key:'test-secret-not-real'});
  const switched=await fetch(`${app.origin}/api/config/active`,{method:'POST',headers:{'X-Portable-Token':app.token,'Content-Type':'application/json'},body:JSON.stringify({provider:'openrouter'})});assert.equal(switched.status,200);assert.equal((await switched.json()).active,'openrouter');activateProfile('custom');
  const page=await fetch(app.origin);assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal((await fetch(`${app.origin}/data/settings.json`)).status,404);
  assert.equal((await fetch(`${app.origin}/api/config`,{method:'POST',headers:{'X-Portable-Token':app.token,'Content-Type':'text/plain'},body:'{}'})).status,415);
  const picked=await fetch(`${app.origin}/api/workspace/pick`,{method:'POST',headers:{'X-Portable-Token':app.token,'Content-Type':'application/json'},body:JSON.stringify({initial:'/ignored'})});
  assert.deepEqual(await picked.json(),{workspace:temp,cancelled:false});
  const created=await fetch(`${app.origin}/api/sessions`,{method:'POST',headers:{'X-Portable-Token':app.token,'Content-Type':'application/json'},body:JSON.stringify({workspace:temp,trusted:true})});const session=await created.json();assert.equal(created.status,201);
  const upload=await fetch(`${app.origin}/api/sessions/${session.id}/attachments`,{method:'POST',headers:{'X-Portable-Token':app.token,'Content-Type':'application/json'},body:JSON.stringify({files:[{name:'screen.png',type:'image/png',data:Buffer.from('image fixture').toString('base64')}]})});const uploaded=await upload.json();assert.equal(upload.status,201);assert.equal(uploaded.attachments[0].name,'screen.png');
  assert.equal((await fetch(`${app.origin}/api/sessions/${session.id}`,{method:'DELETE',headers:{'X-Portable-Token':app.token}})).status,200);
  const tested=await fetch(`${app.origin}/api/connection/test`,{method:'POST',headers:{'X-Portable-Token':app.token,'Content-Type':'application/json'},body:JSON.stringify(profile)});
  assert.deepEqual(await tested.json(),{ok:true,message:'Validated custom'});
});
test('SDK bridge forwards approval decisions, stores real session IDs and resumes',async()=>{
  saveProfile({...profile,provider:'lmstudio',baseUrl:PROVIDERS.lmstudio.baseUrl});const p=readConfig().profiles.lmstudio;
  const store=new SessionStore(join(temp,'agent-sessions'));const s=store.create({workspace:temp,profile:p,trusted:true});let decisions=[],resumes=[],prompts=[],visible=[];
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:({prompt,options})=>{
    prompts.push(prompt);resumes.push(options.resume);const q=(async function*(){yield {type:'system',subtype:'init',session_id:'sdk-session-123'};
      decisions.push(await options.canUseTool('Write',{file_path:'file.txt',content:'hello'},{signal:new AbortController().signal,toolUseID:'tool1'}));
      yield {type:'assistant',message:{id:'a',content:[{type:'text',text:'Done.'}]}};
      yield {type:'result',session_id:'sdk-session-123',is_error:false,usage:{input_tokens:10,output_tokens:5},total_cost_usd:0.001};})();q.close=()=>{};return q;
  }})});
  for(const approved of [true,false]){
    const run=await manager.start(s.id,'test',approved?{attachments:[{id:'file-id',name:'screen.png',type:'image/png',size:12,path:'/private/verified/screen.png'}]}:{},event=>{visible.push(event);if(event.type==='approval')setImmediate(()=>manager.approve(s.id,event.requestId,approved));});await run.promise;
  }
  assert.match(prompts[0],/screen\.png.*\/private\/verified\/screen\.png/);assert.doesNotMatch(JSON.stringify(visible.filter(event=>event.type==='message')),/\/private\/verified/);
  assert.equal(visible.find(event=>event.type==='message'&&event.role==='user').attachments[0].name,'screen.png');assert.equal(decisions[0].behavior,'allow');assert.equal(decisions[1].behavior,'deny');assert.equal(resumes[1],'sdk-session-123');assert.equal(store.get(s.id).sdkSessionId,'sdk-session-123');assert.equal(store.get(s.id).status,'completed');
  await assert.rejects(manager.start(s.id,'bad',{unrestricted:true}),/confirmation/);
});
test('OpenAI adapters resume the same native Claude conversation',async()=>{
  saveProfile(profile);const p=readConfig().profiles.custom;
  const store=new SessionStore(join(temp,'adapter-handoff-sessions')),s=store.create({workspace:temp,profile:p,trusted:true});const calls=[];let turn=0;
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:({prompt,options})=>{calls.push({prompt,resume:options.resume});const q=(async function*(){yield {type:'system',subtype:'init',session_id:`fresh-${++turn}`};yield {type:'assistant',message:{id:`a-${turn}`,content:[{type:'text',text:turn===1?'Your name is usaram.':'It is usaram.'}]}};yield {type:'result',is_error:false};})();q.close=()=>{};return q;}})});
  await(await manager.start(s.id,'my name is usaram')).promise;
  await(await manager.start(s.id,"what's my name?")).promise;
  assert.equal(calls[1].resume,'fresh-1');assert.equal(calls[1].prompt,"what's my name?");
});
test('native Claude terminal conversations are imported with their project and timeline',()=>{
  assert.equal(nativeSessionId('C:\\Users\\Tech Jarves\\data\\claude\\custom-api\\projects\\fixture\\11111111-2222-4333-8444-555555555555.jsonl'),'11111111-2222-4333-8444-555555555555');
  saveProfile(profile);const id='11111111-2222-4333-8444-555555555555',project=join(process.env.PORTABLE_AI_DATA_DIR,'claude','custom-api','projects','fixture-project');mkdirSync(project,{recursive:true});
  const rows=[{type:'user',cwd:temp,timestamp:'2026-01-01T00:00:00.000Z',message:{content:[{type:'text',text:'Terminal conversation'}]}},{type:'assistant',cwd:temp,timestamp:'2026-01-01T00:00:01.000Z',message:{id:'a',model:'test-model',content:[{type:'text',text:'Shared reply'}]}}];writeFileSync(join(project,`${id}.jsonl`),rows.map(JSON.stringify).join('\n')+'\n');
  const store=new SessionStore(join(temp,'native-import-sessions'));store.syncNative(readConfig());const imported=store.list().find(session=>session.sdkSessionId===id);assert.ok(imported);assert.equal(imported.workspace,temp);assert.equal(imported.nativeConversation,true);assert.deepEqual(store.get(imported.id).transcript.map(event=>event.text),['Terminal conversation','Shared reply']);
});
test('composer permissions map to the SDK and unrestricted access requires confirmation',async()=>{
  saveProfile({...profile,provider:'lmstudio',baseUrl:PROVIDERS.lmstudio.baseUrl});const p=readConfig().profiles.lmstudio;
  const store=new SessionStore(join(temp,'permission-sessions')),s=store.create({workspace:temp,profile:p,trusted:true});const observed=[];
  const manager=new AgentManager(store,{executable:()=>'/fixture/claude',sdkLoader:async()=>({query:({options})=>(async function*(){observed.push(options);yield {type:'result',is_error:false};})()})});
  for(const permissionMode of ['default','acceptEdits','bypassPermissions']){
    await(await manager.start(s.id,'test permissions',{permissionMode,...(permissionMode==='bypassPermissions'?{confirmation:'TURBO'}:{})})).promise;
    assert.equal(observed.at(-1).permissionMode,permissionMode);assert.equal(observed.at(-1).allowDangerouslySkipPermissions,permissionMode==='bypassPermissions');assert.equal(store.get(s.id).permissionMode,permissionMode);
  }
  await(await manager.start(s.id,'legacy confirmation',{permissionMode:'bypassPermissions',confirmation:'UNRESTRICTED'})).promise;
  await assert.rejects(manager.start(s.id,'bad',{permissionMode:'bypassPermissions'}),/confirmation/);
  await assert.rejects(manager.start(s.id,'bad',{permissionMode:'auto'}),/Unsupported permission/);
});
test('deep thinking and effort levels reach the SDK for every provider type',async()=>{
  const store=new SessionStore(join(temp,'thinking-sessions'));const observed=[];
  const sdkLoader=async()=>({query:({options})=>{observed.push(options);const q=(async function*(){yield {type:'result',is_error:false};})();q.close=()=>{};return q;}});
  const manager=new AgentManager(store,{executable:()=>'/fixture/claude',sdkLoader});
  saveProfile({...profile,provider:'lmstudio',baseUrl:PROVIDERS.lmstudio.baseUrl});const local=readConfig().profiles.lmstudio;
  const localSession=store.create({workspace:temp,profile:local,trusted:true});
  await(await manager.start(localSession.id,'think',{thinking:true,effort:'high'})).promise;
  assert.deepEqual(observed.at(-1).thinking,{type:'adaptive'});assert.equal(observed.at(-1).effort,'high');
  assert.equal(store.get(localSession.id).thinking,true);assert.equal(store.get(localSession.id).effort,'high');
  await(await manager.start(localSession.id,'plain',{})).promise;
  assert.equal(observed.at(-1).thinking,undefined);assert.equal(observed.at(-1).effort,undefined);
  saveProfile(profile);const custom=readConfig().profiles.custom;
  const customSession=store.create({workspace:temp,profile:custom,trusted:true});
  await(await manager.start(customSession.id,'think',{thinking:true,effort:'max'})).promise;
  assert.deepEqual(observed.at(-1).thinking,{type:'adaptive'});assert.equal(observed.at(-1).effort,'max');
  await(await manager.start(customSession.id,'plain',{})).promise;
  assert.deepEqual(observed.at(-1).thinking,{type:'disabled'});
  await assert.rejects(manager.start(customSession.id,'bad',{effort:'extreme'}),/effort/);
});
test('default response timeout allows long reasoning turns',()=>{
  const manager=new AgentManager(new SessionStore(join(temp,'default-timeout-sessions')));
  assert.ok(manager.responseTimeoutMs>=600000);
});
test('runtime questions require every answer and preserve multi-choice/custom text',async()=>{
  const p=readConfig().profiles.lmstudio,store=new SessionStore(join(temp,'question-sessions')),s=store.create({workspace:temp,profile:p,trusted:true});let decision;
  const manager=new AgentManager(store,{executable:()=>'/fixture/claude',sdkLoader:async()=>({query:({options})=>(async function*(){decision=await options.canUseTool('AskUserQuestion',{questions:[{question:'Focus?'},{question:'Details?',multiSelect:true}]},{toolUseID:'question',signal:options.abortController.signal});yield {type:'result',is_error:false};})()})});
  const run=await manager.start(s.id,'question',{},event=>{if(event.type==='approval')setImmediate(()=>{
    assert.throws(()=>manager.approve(s.id,event.requestId,true,{'Focus?':'UI'}),/Every question/);
    manager.approve(s.id,event.requestId,true,{'Focus?':'UI','Details?':'Keyboard\nMobile\nCustom detail'});
  });});await run.promise;assert.equal(decision.behavior,'allow');assert.equal(decision.updatedInput.answers['Details?'],'Keyboard\nMobile\nCustom detail');
});
test('cancellation denies pending approval and persists cancelled state',async()=>{
  const p=readConfig().profiles.lmstudio;const store=new SessionStore(join(temp,'cancel-sessions'));const s=store.create({workspace:temp,profile:p,trusted:true});let answer;
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:({options})=>{const q=(async function*(){answer=await options.canUseTool('Write',{file_path:'x'},{signal:options.abortController.signal,toolUseID:'cancel-tool'});yield {type:'result',is_error:false,session_id:'cancel-sdk'};})();q.close=()=>{};q.interrupt=async()=>{};return q;}})});
  const run=await manager.start(s.id,'cancel',{},event=>{if(event.type==='approval')setImmediate(()=>manager.cancel(s.id));});await run.promise;assert.equal(answer.behavior,'deny');assert.equal(store.get(s.id).status,'cancelled');assert.equal(manager.runs.size,0);
});
test('model response waits stop at the configured limit',async()=>{
  saveProfile({provider:'lmstudio',model:'timeout-model',auth:'api',baseUrl:PROVIDERS.lmstudio.baseUrl,key:''});const p=readConfig().profiles.lmstudio;
  const store=new SessionStore(join(temp,'timeout-sessions')),s=store.create({workspace:temp,profile:p,trusted:true});
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',responseTimeoutMs:20,sdkLoader:async()=>({query:({options})=>{
    const q=(async function*(){yield {type:'system',subtype:'init',session_id:'timeout-session'};await new Promise((resolve,reject)=>{const abort=()=>reject(new Error('aborted'));options.abortController.signal.addEventListener('abort',abort,{once:true});if(options.abortController.signal.aborted)abort();});})();
    q.interrupt=async()=>{};q.close=()=>{};return q;
  }})});
  await(await manager.start(s.id,'wait forever')).promise;
  assert.equal(store.get(s.id).status,'failed');assert.match(store.get(s.id).error,/did not respond within .*stopped automatically/i);assert.equal(manager.runs.size,0);
});
test('runtime provider errors fail immediately with their real message',async()=>{
  saveProfile({provider:'lmstudio',model:'error-model',auth:'api',baseUrl:PROVIDERS.lmstudio.baseUrl,key:''});const p=readConfig().profiles.lmstudio;
  const store=new SessionStore(join(temp,'provider-error-sessions')),s=store.create({workspace:temp,profile:p,trusted:true});
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',responseTimeoutMs:5000,sdkLoader:async()=>({query:({options})=>{
    const q=(async function*(){options.stderr('API Error: HTTP 401 upstream credential rejected');await new Promise((resolve,reject)=>{const abort=()=>reject(new Error('aborted'));options.abortController.signal.addEventListener('abort',abort,{once:true});if(options.abortController.signal.aborted)abort();});})();q.interrupt=async()=>{};q.close=()=>{};return q;
  }})});
  const started=Date.now();await(await manager.start(s.id,'fail fast')).promise;
  assert.equal(store.get(s.id).status,'failed');assert.match(store.get(s.id).error,/HTTP 401 upstream credential rejected/);assert.ok(Date.now()-started<1000);
});
test('opaque runtime failures become honest provider diagnostics',async()=>{
  const p=readConfig().profiles.lmstudio;const store=new SessionStore(join(temp,'opaque-error-sessions')),s=store.create({workspace:temp,profile:p,trusted:true});
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:()=>{const q=(async function*(){yield {type:'result',is_error:true,errors:['Internal server error']};})();q.close=()=>{};return q;}})});
  await(await manager.start(s.id,'trigger opaque error')).promise;const error=store.get(s.id).error;assert.match(error,/LM Studio request failed.*model.*no diagnostic details/i);assert.doesNotMatch(error,/^Internal server error$/i);
});
test('multiple blocks with one SDK message ID retain text and tools',async()=>{
  const p=readConfig().profiles.lmstudio;const store=new SessionStore(join(temp,'blocks-sessions'));const s=store.create({workspace:temp,profile:p,trusted:true});
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:()=>{const q=(async function*(){yield {type:'assistant',message:{id:'same',content:[{type:'text',text:'Read first'}]}};yield {type:'assistant',message:{id:'same',content:[{type:'tool_use',id:'read-1',name:'Read',input:{file_path:'x'}}]}};yield {type:'result',is_error:false};})();q.close=()=>{};return q;}})});
  await (await manager.start(s.id,'blocks',{},()=>{})).promise;const saved=store.get(s.id);assert.equal(saved.messages.filter(m=>m.role==='assistant').length,1);assert.ok(saved.events.some(e=>e.type==='tool'&&e.id==='read-1'));
});
test('conversation transcript preserves model text, tools, results and readable thinking in order',async()=>{
  const p=readConfig().profiles.lmstudio;const store=new SessionStore(join(temp,'timeline-sessions'));const s=store.create({workspace:temp,profile:p,trusted:true});
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:()=>{const q=(async function*(){
    yield {type:'assistant',message:{id:'one',content:[{type:'text',text:'I will inspect it.'},{type:'tool_use',id:'read',name:'Read',input:{file_path:'package.json'}}]}};
    yield {type:'user',message:{content:[{type:'tool_result',tool_use_id:'read',content:'package contents'}]}};
    yield {type:'assistant',message:{id:'two',content:[{type:'thinking',thinking:'This is provider-returned thinking.'},{type:'text',text:'Now I will test it.'},{type:'tool_use',id:'bash',name:'Bash',input:{command:'npm test'}}]}};
    yield {type:'user',message:{content:[{type:'tool_result',tool_use_id:'bash',content:'pass'}]}};
    yield {type:'assistant',message:{id:'three',content:[{type:'redacted_thinking',data:'never-show'},{type:'text',text:'Done.'}]}};
    yield {type:'result',is_error:false};})();q.close=()=>{};return q;}})});
  await(await manager.start(s.id,'Check the project')).promise;
  const timeline=store.get(s.id).transcript;
  assert.deepEqual(timeline.map(e=>e.type),['message','message','tool','tool_result','thinking','message','tool','tool_result','message']);
  assert.deepEqual(timeline.filter(e=>e.type==='tool').map(e=>e.name),['Read','Bash']);
  assert.equal(timeline.filter(e=>e.type==='thinking').length,1);assert.equal(timeline.at(-1).text,'Done.');
});
test('legacy transcript migration never fabricates ordering when event boundaries are missing',()=>{
  const migrated=sessionTranscript({messages:[{role:'user',content:'old question'},{role:'assistant',content:'old answer'}],events:[{type:'tool',id:'old-tool',name:'Read'},{type:'tool_result',id:'old-tool',output:'x'}]});
  assert.deepEqual(migrated.map(e=>e.type),['message','message','history_note','tool','tool_result']);
  assert.match(migrated[2].text,/positions were not recorded/);
});
test('editing a user message truncates later turns and resets the native session',()=>{
  saveProfile(profile);const p=readConfig().profiles.custom;
  const store=new SessionStore(join(temp,'edit-sessions'));
  const s=store.create({workspace:temp,profile:p,trusted:true});
  s.messages=[{role:'user',content:'first'},{role:'assistant',content:'reply one'},{role:'user',content:'second'},{role:'assistant',content:'reply two'}];
  s.events=[{type:'message',role:'user',text:'first'},{type:'message',role:'assistant',text:'reply one'},{type:'message',role:'user',text:'second'},{type:'message',role:'assistant',text:'reply two'}];
  s.sdkSessionId='sdk-old';s.status='completed';s.error='old';s.durationMs=123;s.title='first';
  store.save(s);
  const updated=store.editUserMessage(s.id,0,'first edited');
  assert.equal(updated.messages.length,1);
  assert.equal(updated.messages[0].content,'first edited');
  assert.equal(updated.sdkSessionId,null);
  assert.equal(updated.status,'idle');
  assert.equal(updated.error,null);
  assert.equal(updated.durationMs,0);
  assert.equal(updated.title,'first edited');
  assert.deepEqual(updated.transcript.map(e=>e.text),['first edited']);
  assert.equal(updated.events.length,1);
  assert.equal(updated.events[0].text,'first edited');
  assert.throws(()=>store.editUserMessage(s.id,1,'nope'),/Message not found/);
  const running=store.get(s.id);running.status='running';store.save(running);
  assert.throws(()=>store.editUserMessage(s.id,0,'x'),/Stop this session/);
  const idle=store.get(s.id);idle.status='idle';store.save(idle);
  assert.throws(()=>store.editUserMessage(s.id,0,'   '),/Enter a message/);
  assert.throws(()=>store.editUserMessage(s.id,-1,'x'),/Invalid message index/);
});
test('editing a native-imported session does not resurrect the old native file or overwrite the edited turn on sync',async()=>{
  saveProfile(profile);const p=readConfig().profiles.custom;
  const nativeId='33333333-4444-4555-8666-777777777777';
  const project=join(process.env.PORTABLE_AI_DATA_DIR,'claude','custom-api','projects','edit-native-project');
  mkdirSync(project,{recursive:true});
  const writeNative=(sdkId,rows)=>writeFileSync(join(project,`${sdkId}.jsonl`),rows.map(JSON.stringify).join('\n')+'\n');
  const turn=(sdkId,prompt,reply)=>{const now=new Date().toISOString();return [{type:'user',cwd:temp,timestamp:now,sessionId:sdkId,message:{content:[{type:'text',text:prompt}]}},{type:'assistant',cwd:temp,timestamp:now,sessionId:sdkId,message:{id:'a'+sdkId.slice(0,4)+prompt.length,model:'test-model',content:[{type:'text',text:reply}]}}];};
  writeNative(nativeId,[...turn(nativeId,'native first','native reply one'),...turn(nativeId,'native second','native reply two')]);
  const store=new SessionStore(join(temp,'edit-native-sessions'));
  store.syncNative(readConfig());
  const imported=store.list().find(s=>s.sdkSessionId===nativeId);
  assert.ok(imported);
  assert.equal(imported.nativeConversation,true);
  const edited=store.editUserMessage(imported.id,1,'native edited');
  assert.equal(edited.messages.length,3);
  assert.equal(edited.messages[2].content,'native edited');
  assert.equal(edited.transcript.at(-1).text,'native edited');
  assert.equal(edited.sdkSessionId,null);
  assert.equal(edited.handoff,true);
  assert.equal(edited.nativeSyncDisabled,true);
  assert.ok(edited.ignoredNativeIds.includes(nativeId));
  assert.ok(Array.isArray(edited.events));
  const freshId='44444444-5555-4666-8777-888888888888';
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:({prompt})=>{writeNative(freshId,turn(freshId,prompt,'edited native reply'));const q=(async function*(){yield {type:'system',subtype:'init',session_id:freshId};yield {type:'assistant',message:{id:'edited',content:[{type:'text',text:'edited native reply'}]}};yield {type:'result',session_id:freshId,is_error:false};})();q.close=()=>{};return q;}})});
  await(await manager.start(imported.id,'native edited',{skipUserMessage:true})).promise;
  store.syncNative(readConfig());
  const after=store.get(imported.id);
  assert.equal(after.title,'native first');
  assert.equal(after.messages.length,4);
  assert.equal(after.messages[2].content,'native edited');
  assert.equal(after.messages[3].content,'edited native reply');
  assert.equal(after.fingerprint,profileFingerprint(p),'fingerprint stays consistent with the session model');
  assert.equal(store.list().filter(s=>s.sdkSessionId===nativeId).length,0,'old native file is not re-imported as a duplicate session');
  assert.equal(store.list().filter(s=>s.id===imported.id).length,1);
  await(await manager.start(imported.id,'follow up')).promise;
  assert.equal(store.get(imported.id).status,'completed','a later turn still passes the provider fingerprint check');
});
test('session transcript fallback does not duplicate user messages when queued boundaries exist',()=>{
  const transcript=sessionTranscript({messages:[{role:'user',content:'first'},{role:'assistant',content:'reply one'},{role:'user',content:'second'},{role:'assistant',content:'reply two'}],events:[{type:'message',role:'user',text:'first'},{type:'status',status:'queued'},{type:'message',role:'assistant',text:'reply one'},{type:'result',status:'completed'},{type:'end',status:'completed'},{type:'message',role:'user',text:'second'},{type:'status',status:'queued'},{type:'message',role:'assistant',text:'reply two'},{type:'result',status:'completed'},{type:'end',status:'completed'}]});
  assert.deepEqual(transcript.map(e=>e.text),['first','reply one','second','reply two']);
});
test('web search failures warn, then continue without search or stop cleanly',async()=>{
  saveProfile({...profile,provider:'lmstudio',baseUrl:PROVIDERS.lmstudio.baseUrl});const p=readConfig().profiles.lmstudio;
  const store=new SessionStore(join(temp,'warning-sessions'));
  const queries=[];
  const sdkLoader=async()=>({query:({options})=>{
    queries.push(options);
    const q=(async function*(){
      yield {type:'system',subtype:'init',session_id:'sdk-warning'};
      if(queries.length===1){yield {type:'result',is_error:true,errors:['Server tool web_search_20250305 is unsupported by this provider']};return;}
      yield {type:'assistant',message:{id:'a1',content:[{type:'text',text:'Done without search.'}]}};
      yield {type:'result',session_id:'sdk-warning',is_error:false};
    })();
    q.close=()=>{};return q;
  }});
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader});
  const continued=store.create({workspace:temp,profile:p,trusted:true});const events=[];
  const run=await manager.start(continued.id,'search the web',{},event=>{
    events.push(event);
    if(event.type==='web_search_warning')setImmediate(()=>manager.approveWarning(continued.id,event.requestId,'continue'));
  });
  await run.promise;
  assert.equal(queries.length,2);
  assert.equal(queries[0].disallowedTools,undefined);
  assert.deepEqual(queries[1].disallowedTools,['WebSearch']);
  assert.ok(events.some(event=>event.type==='web_search_warning'));
  assert.equal(store.get(continued.id).status,'completed');
  assert.equal(manager.runs.size,0);

  queries.length=0;
  const stopped=store.create({workspace:temp,profile:p,trusted:true});
  const stopRun=await manager.start(stopped.id,'search again',{},event=>{
    if(event.type==='web_search_warning')setImmediate(()=>manager.approveWarning(stopped.id,event.requestId,'stop'));
  });
  await stopRun.promise;
  assert.equal(queries.length,1);
  assert.equal(store.get(stopped.id).status,'cancelled');
  assert.equal(manager.runs.size,0);
});
test('resuming a stopped turn skips duplicating the user message',async()=>{
  saveProfile({...profile,provider:'lmstudio',baseUrl:PROVIDERS.lmstudio.baseUrl});const p=readConfig().profiles.lmstudio;
  const store=new SessionStore(join(temp,'resume-sessions'));const s=store.create({workspace:temp,profile:p,trusted:true});
  const prompts=[];
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:({prompt})=>{
    prompts.push(prompt);const q=(async function*(){yield {type:'result',session_id:'sdk-resume',is_error:false};})();q.close=()=>{};return q;
  }})});
  const firstEvents=[];
  await(await manager.start(s.id,'first request',{},event=>firstEvents.push(event))).promise;
  const before=store.get(s.id);
  assert.equal(before.messages.filter(m=>m.role==='user').length,1);
  assert.equal(firstEvents.filter(e=>e.type==='message'&&e.role==='user').length,1);
  const secondEvents=[];
  await(await manager.start(s.id,'Continue from where you stopped.',{skipUserMessage:true},event=>secondEvents.push(event))).promise;
  const after=store.get(s.id);
  assert.equal(after.messages.filter(m=>m.role==='user').length,1);
  assert.equal(secondEvents.filter(e=>e.type==='message'&&e.role==='user').length,0);
  assert.equal(prompts[1],'Continue from where you stopped.');
  assert.equal(after.title,'first request');
});
test('resuming an interrupted turn without an SDK session carries the conversation history',async()=>{
  saveProfile({...profile,provider:'lmstudio',baseUrl:PROVIDERS.lmstudio.baseUrl});const p=readConfig().profiles.lmstudio;
  const store=new SessionStore(join(temp,'resume-handoff-sessions'));const s=store.create({workspace:temp,profile:p,trusted:true});
  const prompts=[];
  const manager=new AgentManager(store,{executable:()=>'/fake/claude',sdkLoader:async()=>({query:({prompt})=>{
    prompts.push(prompt);const q=(async function*(){yield {type:'result',is_error:false};})();q.close=()=>{};return q;
  }})});
  await(await manager.start(s.id,'original task')).promise;
  await(await manager.start(s.id,'Continue from where you stopped.',{skipUserMessage:true,resume:true})).promise;
  assert.match(prompts[1],/original task/);
  assert.match(prompts[1],/Continue from where you stopped/);
});
test('dashboard exposes edit-message, warning and free search test routes',async t=>{
  saveProfile(profile);const p=readConfig().profiles.custom;
  const store=new SessionStore(join(temp,'route-sessions'));
  const s=store.create({workspace:temp,profile:p,trusted:true});
  s.messages=[{role:'user',content:'old question'},{role:'assistant',content:'old answer'}];store.save(s);
  const warnings=[];
  const manager={runs:new Map(),approveWarning:(id,requestId,decision)=>warnings.push({id,requestId,decision}),close:async()=>{}};
  const app=await startDashboard({port:0,store,manager,workspacePicker:async()=>temp});t.after(()=>app.close());
  const headers={'X-Portable-Token':app.token,'Content-Type':'application/json'};
  const warning=await fetch(`${app.origin}/api/sessions/${s.id}/warning`,{method:'POST',headers,body:JSON.stringify({requestId:'w1',decision:'continue'})});
  assert.equal(warning.status,200);assert.deepEqual(warnings,[{id:s.id,requestId:'w1',decision:'continue'}]);
  const edited=await fetch(`${app.origin}/api/sessions/${s.id}/edit-message`,{method:'POST',headers,body:JSON.stringify({userIndex:0,text:'new question'})});
  assert.equal(edited.status,200);const editedBody=await edited.json();assert.equal(editedBody.messages[0].content,'new question');assert.equal(editedBody.messages.length,1);assert.equal(editedBody.transcript[0].text,'new question');
  const html='<div class="result__body"><a class="result__a" href="https://example.com/a">Example A</a><a class="result__snippet">Snippet A</a></div>';
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options)=>String(url).includes('duckduckgo.com')?new Response(html,{status:200}):originalFetch(url,options);
  savePreferences({webSearchEngine:'duckduckgo'});
  try{
    const searched=await originalFetch(`${app.origin}/api/search/test`,{method:'POST',headers,body:JSON.stringify({query:'snok code'})});
    assert.equal(searched.status,200);const result=await searched.json();assert.equal(result.engine,'duckduckgo');assert.equal(result.results[0].title,'Example A');
  }finally{globalThis.fetch=originalFetch;savePreferences({webSearchEngine:'auto'});}
});
