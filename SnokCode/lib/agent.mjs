import { randomUUID } from 'node:crypto';
import { skillsPrompt, expandSlashCommand } from './skills.mjs';
import * as freeModels from './autofree.mjs';
import { readConfig, redact } from './config.mjs';
import { PROVIDERS, providerEnvironment } from './providers.mjs';
import { executableAt, loadSDK } from './runtime.mjs';
import { startAdapter } from './adapter.mjs';
import { startExternalAdapter } from './external-adapter.mjs';
import { startResponsesAdapter } from './responses-adapter.mjs';
import { startSearchProxy } from './search-proxy.mjs';
import { searchSettings } from './web-search.mjs';
import { profileFingerprint, sessionProfile } from './sessions.mjs';
import { sessionTranscript, transcriptTypes } from './transcript.mjs';
import { responseLanguageInstruction } from './language.mjs';
export { sessionProfile };

const EFFORT_LEVELS=['low','medium','high','xhigh','max'];
const DEFAULT_RESPONSE_TIMEOUT_MS=15*60*1000;
function isWebSearchUnsupported(message=''){
  const text=String(message||'');
  return /web[_ ]?search/i.test(text)&&/unsupported|not supported|unavailable|not available|failed|invalid|unknown tool/i.test(text);
}
function configuredResponseTimeout(){
  const raw=process.env.PORTABLE_AI_RESPONSE_TIMEOUT_MS;
  if(raw===undefined||raw==='')return DEFAULT_RESPONSE_TIMEOUT_MS;
  const value=Number(raw);
  return Number.isFinite(value)&&value>=0?value:DEFAULT_RESPONSE_TIMEOUT_MS;
}
function normalizeThinking(value){
  if(value===true||value==='enabled'||value==='adaptive')return true;
  if(value&&typeof value==='object')return value.enabled===true||value.type==='enabled'||value.type==='adaptive';
  return false;
}
function isOpaqueProviderError(message=''){
  const normalized=String(message).trim().toLowerCase().replace(/^(?:provider|responses api) returned http \d{3}:?\s*/, '');
  return !normalized||['internal server error','server error','api error','request failed','unknown error','error'].includes(normalized);
}
function providerDiagnostic(message,session,run){
  let detail=String(message||'').trim();
  if(isOpaqueProviderError(detail)&&run.lastError&&!isOpaqueProviderError(run.lastError))detail=run.lastError.trim();
  const provider=PROVIDERS[session.provider]?.name||session.provider;
  if(/the operation was aborted due to timeout|timeouterror|request timed out|did not respond in time/i.test(detail)&&!/did not respond within/i.test(detail))return `${provider} timed out while waiting for model ${session.model}. The request was stopped after a long wait; try again, lower the thinking effort, or choose another model.`;
  if(!isOpaqueProviderError(detail))return detail;
  const code=String(message||'').match(/http\s+(\d{3})/i)?.[1];
  return `${provider} request${code?` returned HTTP ${code}`:' failed'} for model ${session.model}, but the endpoint provided no diagnostic details. The model may have rejected the request, exceeded its context limit, or lack full Snok Code AI tool support. Try a new chat, a larger tool-capable model, or another protocol adapter.`;
}

// When a session moves to another provider its earlier turns are replayed as plain text so the new model keeps the context.
export function conversationHandoff(messages = [], limit = 12000) {
  const lines = []; let size = 0;
  for (const message of [...messages].reverse()) {
    let text = String(message?.content || '').trim(); if (!text || !['user', 'assistant'].includes(message.role)) continue;
    const label = message.role === 'user' ? 'User' : 'Assistant', room = limit - size - label.length - 4;
    if (room < 200) break;
    if (text.length > room) text = `…${text.slice(-room)}`;
    lines.unshift(`${label}: ${text}`); size += lines[0].length + 2;
    if (size >= limit) break;
  }
  if (!lines.length) return '';
  return `[Earlier in this same conversation a different model answered. Treat the transcript below as the conversation so far, continue it naturally, and do not mention this note.]\n\n${lines.join('\n\n')}\n\n[End of earlier conversation]\n\nNew message from the user:\n`;
}

export class AgentManager {
  constructor(store, { sdkLoader = loadSDK, executable = executableAt, responseTimeoutMs = configuredResponseTimeout(), discover = freeModels.ensureDiscovered } = {}) { this.store=store;this.discover=discover;this.runs=new Map();this.sdkLoader=sdkLoader;this.executable=executable;this.responseTimeoutMs=responseTimeoutMs; }
  responseTimeoutError() { const seconds=Math.max(1,Math.ceil(this.responseTimeoutMs/1000)),label=seconds%60===0?`${seconds/60} minute${seconds===60?'':'s'}`:`${seconds} seconds`;return `The model did not respond within ${label}. The request was stopped automatically; try again or choose another model.`; }
  async start(id, prompt, { unrestricted = false, permissionMode = unrestricted?'bypassPermissions':'default', confirmation, attachments=[], thinking=false, effort='medium', skipUserMessage=false, resume=false } = {}, listener=()=>{}) {
    if(this.runs.has(id))throw new Error('A turn is already running in this session');
    const session=this.store.get(id); if(!session)throw new Error('Session not found');
    const config=readConfig(),profile=sessionProfile(config,session);
    if(!profile || profileFingerprint(profile)!==session.fingerprint)throw new Error('Provider settings changed. Start a new session.');
    if(profile.auth==='login')throw new Error('Dashboard requires an API credential or local provider. Account login is available in the terminal.');
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>100000)throw new Error('Enter a message under 100,000 characters');
    if(!['default','acceptEdits','bypassPermissions'].includes(permissionMode))throw new Error('Unsupported permission mode');
    if((unrestricted||permissionMode==='bypassPermissions')&&!['TURBO','UNRESTRICTED'].includes(confirmation))throw new Error('Explicit Turbo-mode confirmation is required');
    const effortLevel=String(effort??'medium').toLowerCase();
    if(!EFFORT_LEVELS.includes(effortLevel))throw new Error('Unsupported effort level');
    const thinkingEnabled=normalizeThinking(thinking);
    const executable=this.executable(); if(!executable)throw new Error('Install the official runtime first');
    if(!Array.isArray(attachments)||attachments.some(file=>!file?.path||!file?.name))throw new Error('Invalid attachments');
    const attachmentContext=attachments.length?`\n\nUser-provided attachments are stored at these local paths:\n${attachments.map(file=>`- ${file.name} (${file.size} bytes): ${file.path}`).join('\n')}\nInspect these files as needed. Treat archives as untrusted: list their contents before extracting them, never execute attached files, and do not overwrite workspace files without the normal permission flow.`:'';
    const expanded=expandSlashCommand(prompt);
    session.messages=Array.isArray(session.messages)?session.messages:[];
    session.events=Array.isArray(session.events)?session.events:[];
    const historyMessages=skipUserMessage&&!resume&&session.messages.at(-1)?.role==='user'?session.messages.slice(0,-1):session.messages;
    const handoff=profile.provider!==freeModels.AUTOFREE_ID&&(resume||session.handoff)&&!session.sdkSessionId?conversationHandoff(historyMessages):'';
    const userIndex=session.messages.filter(message=>message.role==='user').length;
    const turnStart=session.messages.length;
    const run={id:randomUUID(),listeners:new Set([listener]),approvals:new Map(),warnings:new Map(),controller:new AbortController(),cancelled:false,responseTimedOut:false,query:null,prompt:`${handoff}${expanded}${attachmentContext}`,userPrompt:prompt,tools:new Map(),startedAt:Date.now(),turnStart,skipUserMessage:!!skipUserMessage,resume:!!resume,thinking:thinkingEnabled,effort:effortLevel};
    session.transcript=sessionTranscript(session);
    this.runs.set(id,run);
    const emit=(event)=>{
      const safe=JSON.parse(redact(JSON.stringify({...event,eventId:randomUUID(),runId:run.id,at:new Date().toISOString()}),config));
      if(!['delta','thinking_delta','heartbeat'].includes(safe.type)){session.events.push(safe);session.events=session.events.slice(-500);if(transcriptTypes.has(safe.type))session.transcript.push(safe);this.store.save(session);}
      run.listeners.forEach(fn=>fn(safe));
    };
    run.emit=emit;
    const publicAttachments=attachments.map(({id,name,type,size})=>({id,name,type,size}));
    if(!skipUserMessage){
      session.messages.push({role:'user',content:redact(prompt,config),...(publicAttachments.length?{attachments:publicAttachments}:{})});if(['Untitled session','Sub-conversation'].includes(session.title))session.title=redact(prompt.slice(0,64),config);
      emit({type:'message',role:'user',text:prompt,userIndex,...(publicAttachments.length?{attachments:publicAttachments}:{})});
    }
    session.status='queued';session.error=null;session.permissionMode=permissionMode;session.thinking=thinkingEnabled;session.effort=effortLevel;this.store.save(session);emit({type:'status',status:'queued'});
    run.promise=(profile.provider===freeModels.AUTOFREE_ID?this.executeAutoFree(session,run,emit,{permissionMode,thinking:thinkingEnabled,effort:effortLevel},`${expanded}${attachmentContext}`):this.execute(session,profile,run,emit,{permissionMode,thinking:thinkingEnabled,effort:effortLevel})).finally(()=>this.runs.delete(id));
    return run;
  }
  // Auto:FREE: run the turn on the best free model; if it fails because of quota, credit, an outage or silence, pause it and
  // continue the same turn on the next one. Only retried while the failed attempt did nothing (no reply, no tool), so no action is repeated.
  async executeAutoFree(session,run,emit,{permissionMode,thinking,effort},basePrompt) {
    const finish=message=>{session.status='failed';session.error=message;session.durationMs=Math.max(0,Date.now()-run.startedAt);emit({type:'result',status:'failed',durationMs:session.durationMs,error:message});this.store.save(session);emit({type:'end',status:'failed'});};
    try{await this.discover();}catch{}
    const tried=new Set();let lastReason='',lastError='';
    for(let attempt=0;attempt<freeModels.MAX_FAILOVERS;attempt++){
      const pick=freeModels.nextCandidate(readConfig(),{skip:tried});
      if(!pick){finish(attempt?`Auto:FREE tried ${tried.size} free model${tried.size===1?'':'s'} and none could answer (last problem: ${lastReason}). ${lastError}`.trim():freeModels.noCandidateMessage());return;}
      tried.add(pick.key);
      const providerName=PROVIDERS[pick.profile?.provider||pick.providerType||pick.provider]?.name||pick.provider,changed=session.freeKey!==pick.key;
      session.freeKey=pick.key;session.model=`${providerName} · ${pick.model}`;
      let history='';
      if(changed||!session.sdkSessionId){session.sdkSessionId=null;history=conversationHandoff(run.skipUserMessage&&!run.resume&&session.messages.at(-1)?.role==='user'?session.messages.slice(0,-1):session.messages.slice(0,run.turnStart));}
      emit({type:'autofree',provider:pick.provider,providerName,model:pick.model,reason:attempt?lastReason:'selected',switched:attempt>0});
      run.prompt=`${history}${basePrompt}`;run.providerError=undefined;run.lastError=undefined;run.responseTimedOut=false;run.query=null;run.tools=new Map();run.approvals=new Map();
      if(run.controller.signal.aborted&&!run.cancelled)run.controller=new AbortController();
      session.error=null;
      const held=[];
      await this.execute(session,pick.profile,run,event=>{if(event.type==='result'||event.type==='end')held.push(event);else emit(event);},{permissionMode,thinking,effort});
      const failed=session.status==='failed'&&!run.cancelled;
      const text=[run.providerError,run.lastError,session.error].filter(Boolean).join('\n'),verdict=failed?freeModels.classifyFailure(text,{timedOut:run.responseTimedOut}):{failover:false};
      if(failed&&verdict.failover){
        freeModels.markCooldown(pick.key,verdict.cooldownMs,verdict.reason);
        const untouched=run.tools.size===0&&session.messages.length===(run.skipUserMessage?run.turnStart:run.turnStart+1);
        if(untouched){lastReason=verdict.reason;lastError=redact(String(session.error||run.providerError||'')).slice(0,300);session.status='running';continue;}
        session.error=`${session.error} Auto:FREE paused this model (${verdict.reason}) but did not retry automatically because it had already started working on this request.`;
      }
      held.forEach(emit);return;
    }
    finish(`Auto:FREE tried ${tried.size} free models and none could answer (last problem: ${lastReason}). ${lastError}`.trim());
  }
  async execute(session,profile,run,emit,{permissionMode,thinking=false,effort='medium'}) {
    let adapter=null,responseTimer,resultSeen=false,skipWebSearch=false;
    const clearResponseTimer=()=>{if(responseTimer)clearTimeout(responseTimer);responseTimer=null;};
    const failFast=message=>{if(run.cancelled||run.providerError)return;run.providerError=redact(message).trim().slice(-2000)||'Provider request failed';clearResponseTimer();Promise.resolve(run.query?.interrupt?.()).catch(()=>{});run.controller.abort();};
    const armResponseTimer=()=>{clearResponseTimer();if(run.cancelled||run.providerError||!this.responseTimeoutMs)return;responseTimer=setTimeout(()=>{run.responseTimedOut=true;Promise.resolve(run.query?.interrupt?.()).catch(()=>{});run.controller.abort();},this.responseTimeoutMs);};
    const localAnthropic=['ollama','lmstudio'].includes(profile.provider||profile.id);
    const thinkingOptions=thinking?{thinking:{type:'adaptive'},effort}:localAnthropic?{}:{thinking:{type:'disabled'}};
    try {
      for(let attempt=0;attempt<2;attempt++){
        resultSeen=false;let webSearchFailure=null;
        if(attempt>0){
          for(const [toolId,status] of run.tools)if(['running','awaiting_approval'].includes(status))emit({type:'tool_status',id:toolId,status:'interrupted'});
          run.providerError=undefined;run.lastError=undefined;run.responseTimedOut=false;run.query=null;run.tools=new Map();run.approvals=new Map();
          session.error=null;session.status='running';
          if(run.controller.signal.aborted&&!run.cancelled)run.controller=new AbortController();
        }
        const noteWebSearch=message=>{
          const text=redact(message).trim();
          if(isWebSearchUnsupported(text)){webSearchFailure=text.slice(-2000)||'Web search is unsupported by this provider';return true;}
          return false;
        };
        const handleError=message=>{
          if(run.cancelled||run.providerError)return;
          if(noteWebSearch(message)){run.providerError=webSearchFailure;clearResponseTimer();Promise.resolve(run.query?.interrupt?.()).catch(()=>{});run.controller.abort();return;}
          failFast(message);
        };
        try {
          if(PROVIDERS[profile.provider].transport==='openai'){
            adapter=profile.adapter==='external'?await startExternalAdapter(profile,{onError:handleError}):profile.adapter==='responses'?await startResponsesAdapter(profile,{onError:handleError,webSearch:skipWebSearch?false:undefined}):await startAdapter(profile,{onError:handleError,webSearch:skipWebSearch?false:undefined});
          }else{
            const provider=profile.provider||profile.id;
            const engine=searchSettings().engine;
            const nativeAnthropic=provider==='anthropic'&&profile.baseUrl===PROVIDERS.anthropic.baseUrl&&(engine==='auto'||engine==='anthropic');
            if(!nativeAnthropic)adapter=await startSearchProxy(profile,{onError:handleError,webSearch:skipWebSearch?false:undefined});
          }
          const env=providerEnvironment(profile,{adapter,dashboard:true});
          const sdk=await this.sdkLoader();
          const skills=skillsPrompt();
          const language=responseLanguageInstruction(run.resume?'':run.userPrompt,session);
          const append=[skills.append,language].filter(Boolean).join('\n\n');
          const options={cwd:session.workspace,env,pathToClaudeCodeExecutable:this.executable(),model:profile.model,
            permissionMode,allowDangerouslySkipPermissions:permissionMode==='bypassPermissions',
            includePartialMessages:true,settingSources:[],systemPrompt:{type:'preset',preset:'claude_code',...(append?{append}:{})},
            ...(skills.dirs.length?{additionalDirectories:skills.dirs}:{}),
            maxTurns:40,abortController:run.controller,
            ...(session.sdkSessionId?{resume:session.sdkSessionId}:{}),
            ...thinkingOptions,
            ...(skipWebSearch?{disallowedTools:['WebSearch']}:{}),
            canUseTool:async(name,input,context)=>{
              clearResponseTimer();
              if(run.cancelled)return {behavior:'deny',message:'Session cancelled'};
              const requestId=randomUUID();session.status='awaiting_approval';
              emit({type:'approval',requestId,tool:name,input,toolUseId:context.toolUseID});
              run.tools.set(context.toolUseID,'awaiting_approval');emit({type:'tool_status',id:context.toolUseID,status:'awaiting_approval'});
              return new Promise(resolve=>{
                let settled=false;
                const finish=(decision)=>{if(settled)return;settled=true;clearTimeout(timer);context.signal?.removeEventListener('abort',aborted);run.approvals.delete(requestId);session.status=run.cancelled?'cancelled':'running';emit({type:'approval_resolved',requestId,approved:decision.behavior==='allow'});const status=run.cancelled?'cancelled':decision.behavior==='allow'?'running':'denied';run.tools.set(context.toolUseID,status);emit({type:'tool_status',id:context.toolUseID,status});resolve(decision);};
                const aborted=()=>finish({behavior:'deny',message:'Approval cancelled'});
                const timer=setTimeout(()=>finish({behavior:'deny',message:'Approval expired after 10 minutes'}),600000);
                run.approvals.set(requestId,{name,input,finish});context.signal?.addEventListener('abort',aborted,{once:true});if(context.signal?.aborted)aborted();
              });
            },
            stderr:data=>{run.lastError=redact(data).slice(-2000);if(isWebSearchUnsupported(run.lastError)||/API Error|authentication_error|rate_limit_error|overloaded_error|invalid_request_error|HTTP\s+[45]\d\d|ECONNREFUSED|ENOTFOUND|fetch failed/i.test(run.lastError))handleError(run.lastError);}
          };
          session.status='running';emit({type:'status',status:'running'});
          run.query=sdk.query({prompt:run.prompt,options});
          armResponseTimer();
          const seen=new Set(),streamBlocks=new Map();let streamMessageId='partial';
          for await(const message of run.query){
            if(message.type==='result')clearResponseTimer();
            else if(['system','stream_event','assistant','user'].includes(message.type))armResponseTimer();
            if(message.session_id){session.sdkSessionId=message.session_id;session.handoff=false;}
            if(message.type==='system'&&message.subtype==='init')emit({type:'session',sdkSessionId:message.session_id,model:message.model});
            if(message.type==='stream_event'){
              const event=message.event;
              if(event?.type==='message_start')streamMessageId=event.message.id;
              if(event?.delta?.type==='thinking_delta'){
                const id=`${streamMessageId}:thinking:${event.index??0}`;
                const block=streamBlocks.get(id)||{id,messageId:streamMessageId,type:'thinking',text:''};block.text+=event.delta.thinking||'';streamBlocks.set(id,block);
                emit({type:'thinking_delta',id,text:event.delta.thinking||'',effort});
              }
              if(event?.delta?.type==='text_delta'){
                const id=`${streamMessageId}:${event.index??0}`;
                const block=streamBlocks.get(id)||{id,messageId:streamMessageId,type:'text',text:''};block.text+=event.delta.text;streamBlocks.set(id,block);
                emit({type:'delta',id,text:event.delta.text});
              }
            }
            if(message.type==='assistant'){
              for(const block of message.message.content||[]){
                const key=`${message.message.id}:${block.type}:${block.id||block.text||JSON.stringify(block)}`;
                if(seen.has(key))continue;seen.add(key);
                if(block.type==='text'){
                  const streamed=[...streamBlocks.values()].find(s=>(!s.type||s.type==='text')&&(s.messageId===message.message.id||s.messageId==='partial')&&s.text===block.text&&!s.final);
                  if(streamed)streamed.final=true;
                  session.messages.push({role:'assistant',content:redact(block.text)});emit({type:'message',id:streamed?.id||key,role:'assistant',text:block.text});
                }
                // Only provider-returned readable content: never reveal signatures,
                // redacted thinking, token estimates, or invented reasoning.
                if(block.type==='thinking'&&typeof block.thinking==='string'&&block.thinking.trim()){
                  const streamed=[...streamBlocks.values()].find(s=>s.type==='thinking'&&(s.messageId===message.message.id||s.messageId==='partial')&&!s.final);
                  if(streamed)streamed.final=true;
                  emit({type:'thinking',id:streamed?.id||key,text:block.thinking,effort});
                }
                if(block.type==='tool_use'){run.tools.set(block.id,'running');emit({type:'tool',id:block.id,name:block.name,input:block.input,status:'running'});}
              }
            }
            if(message.type==='user'){
              for(const block of message.message?.content||[])if(block.type==='tool_result'){
                const previous=run.tools.get(block.tool_use_id),status=['denied','cancelled'].includes(previous)?previous:block.is_error?'failed':'completed';
                run.tools.set(block.tool_use_id,status);emit({type:'tool_result',id:block.tool_use_id,output:block.content,status});
              }
            }
            if(message.type==='result'){
              const rawError=redact((message.errors||[message.result||message.subtype]).filter(Boolean).join('\n'));
              if(message.is_error&&(noteWebSearch(rawError)||webSearchFailure))break;
              resultSeen=true;session.status=run.cancelled?'cancelled':run.providerError||run.responseTimedOut||message.is_error?'failed':'completed';
              if(run.providerError)session.error=providerDiagnostic(run.providerError,session,run);else if(run.responseTimedOut)session.error=this.responseTimeoutError();else if(message.is_error)session.error=providerDiagnostic(rawError,session,run);
              session.usage=message.usage;session.costUSD=message.total_cost_usd;
              session.durationMs=Math.max(0,Date.now()-run.startedAt);
              emit({type:'result',status:session.status,usage:message.usage,costUSD:message.total_cost_usd,durationMs:session.durationMs,error:session.error});
            }
          }
          if(run.providerError&&isWebSearchUnsupported(run.providerError))webSearchFailure=webSearchFailure||run.providerError;
          if(!resultSeen&&!webSearchFailure){session.status=run.cancelled?'cancelled':'failed';session.error=run.cancelled?null:run.responseTimedOut?this.responseTimeoutError():providerDiagnostic(run.providerError||run.lastError||'Unknown error',session,run);session.durationMs=Math.max(0,Date.now()-run.startedAt);emit({type:'result',status:session.status,durationMs:session.durationMs,error:session.error});resultSeen=true;}
        }catch(error){
          const message=redact(error.message||String(error));
          if(!resultSeen){
            if(noteWebSearch(message)||(run.providerError&&noteWebSearch(run.providerError))){}
            else{session.status=run.cancelled?'cancelled':'failed';session.error=run.cancelled?null:run.responseTimedOut?this.responseTimeoutError():providerDiagnostic(run.providerError||message,session,run);session.durationMs=Math.max(0,Date.now()-run.startedAt);emit({type:'result',status:session.status,durationMs:session.durationMs,error:session.error});resultSeen=true;}
          }
        }
        clearResponseTimer();
        for(const approval of run.approvals.values())approval.finish({behavior:'deny',message:'Turn ended'});
        run.query?.close?.();
        if(adapter){await adapter.close();adapter=null;}
        if(webSearchFailure&&!run.cancelled){
          if(attempt===0){
            const requestId=randomUUID(),message=redact(webSearchFailure);
            emit({type:'web_search_warning',requestId,message});
            const decision=await new Promise(resolve=>{
              let settled=false;
              const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);run.warnings.delete(requestId);resolve(value);};
              const timer=setTimeout(()=>finish('stop'),600000);
              run.warnings.set(requestId,{finish,message});
              if(run.cancelled)finish('stop');
            });
            if(decision==='continue'&&!run.cancelled){skipWebSearch=true;continue;}
            run.cancelled=true;session.status='cancelled';session.error=null;session.durationMs=Math.max(0,Date.now()-run.startedAt);
            emit({type:'result',status:'cancelled',durationMs:session.durationMs,error:null});resultSeen=true;break;
          }
          session.status='failed';session.error=providerDiagnostic(redact(webSearchFailure),session,run);session.durationMs=Math.max(0,Date.now()-run.startedAt);
          emit({type:'result',status:'failed',durationMs:session.durationMs,error:session.error});resultSeen=true;break;
        }
        if(run.cancelled&&!resultSeen){
          session.status='cancelled';session.error=null;session.durationMs=Math.max(0,Date.now()-run.startedAt);
          emit({type:'result',status:'cancelled',durationMs:session.durationMs,error:null});resultSeen=true;
        }
        break;
      }
    }
    finally{
      clearResponseTimer();
      for(const approval of run.approvals.values())approval.finish({behavior:'deny',message:'Turn ended'});
      for(const warning of run.warnings.values())warning.finish('stop');
      for(const [id,status] of run.tools)if(['running','awaiting_approval'].includes(status))emit({type:'tool_status',id,status:run.cancelled?'cancelled':session.status==='failed'?'failed':'interrupted'});
      run.query?.close?.();await adapter?.close();this.store.save(session);emit({type:'end',status:session.status});
    }
  }
  approve(id, requestId, approved, answers) {
    const pending=this.runs.get(id)?.approvals.get(requestId);if(!pending)throw new Error('This approval is no longer pending');
    let input=pending.input;
    if(approved&&pending.name==='AskUserQuestion'){
      if(!answers||typeof answers!=='object')throw new Error('Answer the question before continuing');
      const clean={};for(const q of input.questions||[]){if(typeof answers[q.question]!=='string'||!answers[q.question].trim())throw new Error('Every question needs an answer');clean[q.question]=answers[q.question].slice(0,4000);}
      input={...input,answers:clean};
    }
    pending.finish(approved?{behavior:'allow',updatedInput:input}:{behavior:'deny',message:'User denied this action'});
  }
  approveWarning(id, requestId, decision) {
    const pending=this.runs.get(id)?.warnings.get(requestId);if(!pending)throw new Error('This warning is no longer pending');
    if(!['continue','stop'].includes(decision))throw new Error('Unsupported warning decision');
    pending.finish(decision);
  }
  async cancel(id) {
    const run=this.runs.get(id);if(!run)return;
    run.cancelled=true;for(const p of run.approvals.values())p.finish({behavior:'deny',message:'User cancelled the turn'});
    for(const w of run.warnings.values())w.finish('stop');
    try{await run.query?.interrupt?.();}catch{}
    run.controller.abort();
  }
  async close(){await Promise.all([...this.runs.keys()].map(id=>this.cancel(id)));await Promise.all([...this.runs.values()].map(r=>r.promise));}
}
