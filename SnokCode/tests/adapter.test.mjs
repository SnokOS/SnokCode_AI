import test from 'node:test';
import assert from 'node:assert/strict';
import { translateRequest, translateResponse, translateStream, startAdapter } from '../lib/adapter.mjs';
import { sseData } from '../lib/http.mjs';

const input={model:'ignored',system:[{type:'text',text:'Keep every instruction.'}],max_tokens:100,messages:[{role:'user',content:'Hello'}]};
test('preserves system prompt, model, text, tool schemas, choices and tool results',()=>{
  const req=translateRequest({...input,tools:[{name:'Read',description:'Read file',input_schema:{type:'object'}}],tool_choice:{type:'any',disable_parallel_tool_use:true},messages:[...input.messages,{role:'assistant',content:[{type:'text',text:'Reading'},{type:'tool_use',id:'a',name:'Read',input:{file_path:'a.txt'}}]},{role:'user',content:[{type:'tool_result',tool_use_id:'a',content:[{type:'text',text:'file data'}]}]}]},'chosen-model');
  assert.equal(req.model,'chosen-model');assert.equal(req.messages[0].content,'Keep every instruction.');assert.equal(req.messages.at(-1).role,'tool');assert.equal(req.messages.at(-1).tool_call_id,'a');assert.equal(req.messages[2].tool_calls[0].function.arguments,'{"file_path":"a.txt"}');assert.equal(req.tool_choice,'required');assert.equal(req.parallel_tool_calls,false);
});
test('rejects unsupported content, tools and roles and maps thinking effort for providers',()=>{
  assert.throws(()=>translateRequest({...input,messages:[{role:'user',content:[{type:'document'}]}]},'m'),/Unsupported/);
  assert.throws(()=>translateRequest({...input,tools:[{type:'code_execution_20250522'}]},'m'),/Server tool/);
  assert.throws(()=>translateRequest({...input,messages:[{role:'invalid',content:'x'}]},'m'),/role/);
  assert.equal(translateRequest({...input,messages:[{role:'system',content:'Keep runtime reminder'}]},'m').messages[1].content,'Keep runtime reminder');
  const searchable=translateRequest({...input,tools:[{type:'web_search_20250305'}]},'m');
  assert.equal(searchable.tools,undefined);
  const openrouter=translateRequest({...input,tools:[{type:'web_search_20250305'}]},'m',{provider:'openrouter',webSearch:'openrouter'});
  assert.deepEqual(openrouter.tools,[{type:'openrouter:web_search'}]);
  const openai=translateRequest({...input,tools:[{type:'web_search_20250305'}]},'m',{provider:'openai',webSearch:'openai-responses'});
  assert.deepEqual(openai.tools,[{type:'web_search'}]);
  const enabled={...input,thinking:{type:'enabled'},output_config:{effort:'high'}};
  assert.equal(translateRequest(enabled,'m',{provider:'openai'}).reasoning_effort,'high');
  assert.equal(translateRequest(enabled,'m',{provider:'openai'}).reasoning,undefined);
  assert.deepEqual(translateRequest(enabled,'m',{provider:'openrouter'}).reasoning,{effort:'high'});
  const deepseek=translateRequest({...input,thinking:{type:'adaptive'},effort:'max'},'m',{provider:'deepseek'});
  assert.deepEqual(deepseek.thinking,{type:'enabled'});assert.equal(deepseek.reasoning_effort,'max');
  const disabled={...input,thinking:{type:'disabled'}};
  assert.equal(translateRequest(disabled,'m',{provider:'openai'}).reasoning_effort,undefined);
  assert.deepEqual(translateRequest(disabled,'m',{provider:'deepseek'}).thinking,{type:'disabled'});
  assert.deepEqual(translateRequest(disabled,'m',{provider:'openrouter'}).reasoning,{effort:'none'});
  const history=translateRequest({...input,messages:[{role:'assistant',content:[{type:'thinking',thinking:'private'},{type:'text',text:'Answer'}]}]},'m');
  assert.equal(history.messages.at(-1).content,'Answer');
});
test('translates provider reasoning into thinking blocks and stream deltas',async()=>{
  const body=translateResponse({id:'r',choices:[{message:{content:'Answer',reasoning_content:'Step one'},finish_reason:'stop'}]},'m');
  assert.deepEqual(body.content[0],{type:'thinking',thinking:'Step one',signature:''});
  assert.deepEqual(body.content[1],{type:'text',text:'Answer'});
  const frames=[{choices:[{delta:{reasoning_content:'Think '}}]},{choices:[{delta:{reasoning_content:'more'}}]},{choices:[{delta:{content:'Done'},finish_reason:'stop'}]},'[DONE]'];
  const events=[];await translateStream(chunks(frames),'m',(name,data)=>events.push(data));
  const starts=events.filter(e=>e.type==='content_block_start');
  assert.equal(starts[0].content_block.type,'thinking');assert.equal(starts[1].content_block.type,'text');
  assert.deepEqual(events.filter(e=>e.delta?.type==='thinking_delta').map(e=>e.delta.thinking),['Think ','more']);
  assert.deepEqual(events.filter(e=>e.type==='content_block_stop').map(e=>e.index),[0,1]);
});
test('translates image blocks and error tool results without removing them',()=>{
  const image={type:'image',source:{type:'base64',media_type:'image/png',data:'AAAA'}};
  const req=translateRequest({...input,messages:[{role:'user',content:[image]}]},'m');
  assert.equal(req.messages[1].content[0].image_url.url,'data:image/png;base64,AAAA');
  const toolImage=translateRequest({...input,messages:[{role:'assistant',content:[{type:'tool_use',id:'read-1',name:'Read',input:{}}]},{role:'user',content:[{type:'tool_result',tool_use_id:'read-1',content:[image]}]}]},'m');
  assert.equal(toolImage.messages.at(-2).role,'tool');assert.equal(toolImage.messages.at(-1).content[1].image_url.url,'data:image/png;base64,AAAA');
});
test('preserves Gemini thought signatures across tool-call history',async()=>{
  const metadata={google:{thought_signature:'opaque-signature'}},remembered=new Map();
  const body=translateResponse({choices:[{message:{tool_calls:[{id:'call-1',extra_content:metadata,function:{name:'Read',arguments:'{}'}}]},finish_reason:'tool_calls'}]},'gemini',{onToolCall:(id,value)=>remembered.set(id,value)});
  assert.equal(body.content[0].id,'call-1');
  const next=translateRequest({...input,messages:[{role:'assistant',content:[{type:'tool_use',id:'call-1',name:'Read',input:{}}]}]},'gemini',{toolMetadata:remembered});
  assert.deepEqual(next.messages.at(-1).tool_calls[0].extra_content,metadata);
  const streamed=[];await translateStream(chunks([{choices:[{delta:{tool_calls:[{index:0,id:'call-2',extra_content:metadata,function:{name:'Bash',arguments:'{}'}}]},finish_reason:'tool_calls'}]},'[DONE]']),'gemini',()=>{},{onToolCall:(id,value)=>streamed.push([id,value])});
  assert.deepEqual(streamed,[['call-2',metadata]]);
});
test('non-streaming responses preserve tool calls, usage and stop reasons',()=>{
  const body=translateResponse({id:'x',choices:[{message:{content:'Now',tool_calls:[{id:'a',function:{name:'Write',arguments:'{"a":1}'}}]},finish_reason:'tool_calls'}],usage:{prompt_tokens:12,completion_tokens:4}},'m');
  assert.deepEqual(body.content[1].input,{a:1});assert.equal(body.stop_reason,'tool_use');assert.equal(body.usage.input_tokens,12);
  assert.throws(()=>translateResponse({choices:[{message:{content:'',tool_calls:[{function:{arguments:'bad'}}]}}]},'m'));
});
function chunks(frames){const bytes=new TextEncoder().encode(frames.map(x=>`data: ${typeof x==='string'?x:JSON.stringify(x)}\r\n\r\n`).join(''));return new ReadableStream({start(c){for(let n=0;n<bytes.length;n+=7)c.enqueue(bytes.slice(n,n+7));c.close();}});}
test('streaming handles fragmented UTF-8 and multiple fragmented tool calls',async()=>{
  const frames=[{choices:[{delta:{content:'hello ✓'}}]},{choices:[{delta:{tool_calls:[{index:0,id:'a',function:{name:'Read',arguments:'{"file'}},{index:1,id:'b',function:{name:'Write',arguments:'{"x":'}}]}}]},{choices:[{delta:{tool_calls:[{index:0,function:{arguments:'":"a"}'}},{index:1,function:{arguments:'2}'}}]},finish_reason:'tool_calls'}]},{choices:[],usage:{prompt_tokens:10,completion_tokens:20}},'[DONE]'];
  const events=[];await translateStream(chunks(frames),'m',(name,data)=>events.push(data));
  assert.equal(events[0].type,'message_start');assert.equal(events.at(-1).type,'message_stop');assert.equal(events.filter(e=>e.type==='content_block_start').length,3);
  assert.equal(events.find(e=>e.delta?.text)?.delta.text,'hello ✓');assert.equal(events.find(e=>e.type==='message_delta').usage.output_tokens,20);
});
test('incomplete stream and malformed tool JSON fail clearly',async()=>{
  await assert.rejects(translateStream(chunks([{choices:[{delta:{content:'x'}}]}]),'m',()=>{}),/completion marker/);
  await assert.rejects(translateStream(chunks([{choices:[{delta:{tool_calls:[{index:0,id:'a',function:{name:'X',arguments:'bad'}}]},finish_reason:'tool_calls'}]}]),'m',()=>{}));
});
test('adapter authenticates, exposes estimated token counts, maps upstream errors',async t=>{
  let status=429;
  const app=await startAdapter({baseUrl:'http://example.test/v1',model:'m',key:'private-key'},{fetchImpl:async()=>new Response('{}',{status})});t.after(()=>app.close());
  assert.equal((await fetch(`${app.url}/v1/messages`,{method:'POST',body:'{}'})).status,401);
  const headers={Authorization:`Bearer ${app.token}`,'Content-Type':'application/json'};
  const count=await fetch(`${app.url}/v1/messages/count_tokens`,{method:'POST',headers,body:JSON.stringify(input)});assert.equal(count.headers.get('x-portable-ai-token-count'),'estimate');assert.equal((await count.json()).estimated,true);
  for(const expected of [429,401,403,500]){status=expected;const res=await fetch(`${app.url}/v1/messages`,{method:'POST',headers,body:JSON.stringify(input)});assert.equal(res.status,expected);assert.doesNotMatch(await res.text(),/private-key/);}
});
test('adapter cancellation propagates to the upstream request',async t=>{
  let upstreamSignal;let requested;const ready=new Promise(r=>requested=r);
  const app=await startAdapter({baseUrl:'http://example.test/v1',model:'m'}, {fetchImpl:async(url,options)=>{upstreamSignal=options.signal;requested();return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('cancelled')),{once:true}));}});t.after(()=>app.close());
  const controller=new AbortController();const request=fetch(`${app.url}/v1/messages`,{method:'POST',headers:{Authorization:`Bearer ${app.token}`},body:JSON.stringify(input),signal:controller.signal}).catch(()=>{});
  await ready;controller.abort();await request;
  await new Promise(resolve=>upstreamSignal.aborted?resolve():upstreamSignal.addEventListener('abort',resolve,{once:true}));assert.equal(upstreamSignal.aborted,true);
});
test('adapter reports the sanitized upstream error immediately',async t=>{
  let reported;
  const app=await startAdapter({baseUrl:'http://example.test/v1',model:'m',key:'private-key'},{fetchImpl:async()=>new Response(JSON.stringify({error:{message:'Rejected private-key for this model'}}),{status:400}),onError:message=>{reported=message;}});t.after(()=>app.close());
  const res=await fetch(`${app.url}/v1/messages`,{method:'POST',headers:{Authorization:`Bearer ${app.token}`,'Content-Type':'application/json'},body:JSON.stringify(input)});
  assert.equal(res.status,400);assert.match(reported,/HTTP 400.*Rejected.*\[REDACTED\]/);assert.doesNotMatch(reported,/private-key/);
});
test('adapter preserves a plain-text upstream error body',async t=>{
  let reported;const app=await startAdapter({baseUrl:'http://example.test/v1',model:'m'},{fetchImpl:async()=>new Response('model context length exceeded',{status:413}),onError:value=>{reported=value;}});t.after(()=>app.close());
  await fetch(`${app.url}/v1/messages`,{method:'POST',headers:{Authorization:`Bearer ${app.token}`,'Content-Type':'application/json'},body:JSON.stringify(input)});assert.match(reported,/HTTP 413.*context length exceeded/);
});
test('adapter injects free search context when provider has no native web search',async t=>{
  const seen=[];
  const html='<div class="result__body"><a class="result__a" href="https://example.com/a">Example A</a><a class="result__snippet">Snippet A</a></div>';
  const fetchImpl=async(url,options={})=>{
    seen.push({url:String(url),body:options.body?JSON.parse(options.body):null});
    if(String(url).includes('duckduckgo.com'))return new Response(html,{status:200,headers:{'content-type':'text/html'}});
    return new Response(JSON.stringify({id:'r',choices:[{message:{content:'Answer'},finish_reason:'stop'}]}),{status:200,headers:{'content-type':'application/json'}});
  };
  const app=await startAdapter({baseUrl:'http://example.test/v1',model:'m',key:'k'},{fetchImpl,search:{engine:'duckduckgo'}});t.after(()=>app.close());
  const headers={Authorization:`Bearer ${app.token}`,'Content-Type':'application/json'};
  const res=await fetch(`${app.url}/v1/messages`,{method:'POST',headers,body:JSON.stringify({...input,tools:[{type:'web_search_20250305'}],messages:[{role:'user',content:'latest news'}]})});
  assert.equal(res.status,200);
  const upstream=seen.find(x=>x.url.includes('/chat/completions'));
  assert.equal(upstream.body.tools,undefined);
  assert.match(JSON.stringify(upstream.body.messages),/Web search results/);
  assert.match(JSON.stringify(upstream.body.messages),/Example A/);
  const disabled=await startAdapter({baseUrl:'http://example.test/v1',model:'m',key:'k'},{fetchImpl,search:{engine:'duckduckgo'},webSearch:false});t.after(()=>disabled.close());
  seen.length=0;
  const skipped=await fetch(`${disabled.url}/v1/messages`,{method:'POST',headers:{Authorization:`Bearer ${disabled.token}`,'Content-Type':'application/json'},body:JSON.stringify({...input,tools:[{type:'web_search_20250305'}],messages:[{role:'user',content:'latest news'}]})});
  assert.equal(skipped.status,200);
  assert.equal(seen.length,1);
  assert.equal(seen[0].body.tools,undefined);
  assert.doesNotMatch(JSON.stringify(seen[0].body.messages),/Web search results/);
  const unsupported=await startAdapter({baseUrl:'http://example.test/v1',model:'m',key:'k'},{fetchImpl,search:{engine:'anthropic'}});t.after(()=>unsupported.close());
  const failed=await fetch(`${unsupported.url}/v1/messages`,{method:'POST',headers:{Authorization:`Bearer ${unsupported.token}`,'Content-Type':'application/json'},body:JSON.stringify({...input,tools:[{type:'web_search_20250305'}]})});
  assert.equal(failed.status,400);
  assert.match((await failed.json()).error.message,/Server tool web_search_20250305 is unsupported by this provider/);
});
