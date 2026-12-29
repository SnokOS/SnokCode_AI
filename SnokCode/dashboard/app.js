import { marked } from '/vendor/marked.js';
import DOMPurify from '/vendor/purify.js';
import hljs from '/vendor/highlight.js';
import { icon, hydrateIcons } from '/icons.js';
import { ComposerRequests } from '/requests.js';
import { DH_TOKEN, isDhPrompt, isEnhanceableImage, enhanceImageFile } from '/image-enhance.js';

const $=(s,root=document)=>root.querySelector(s);
const $$=(s,root=document)=>[...root.querySelectorAll(s)];
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const EFFORT_LEVELS=['low','medium','high','xhigh','max'];
const EFFORT_NAMES={low:'Low',medium:'Medium',high:'High',xhigh:'Extra high',max:'Max'};
const SEARCH_ENGINES=['auto','anthropic','openrouter','exa','duckduckgo','searxng'];
const SEARCH_ENGINE_NAMES={auto:'Auto · native when available, otherwise free search',anthropic:'Anthropic native · web_search_20250305',openrouter:'OpenRouter native · openrouter:web_search',duckduckgo:'DuckDuckGo · free',searxng:'SearXNG · free',exa:'Exa · API key'};
const storedPreference=(key,allowed,fallback)=>{try{const value=localStorage.getItem(key);return allowed.includes(value)?value:fallback;}catch{return fallback;}};
const storedNumber=(key,min,max,fallback)=>{try{const value=Number(localStorage.getItem(key));return Number.isFinite(value)&&value>=min&&value<=max?Math.round(value):fallback;}catch{return fallback;}};
const storedText=(key,fallback='')=>{try{return localStorage.getItem(key)||fallback;}catch{return fallback;}};
// ---- Automatic language & writing direction (RTL/LTR) --------------------------------
const RTL_LETTER_RANGES=[[0x0590,0x08FF],[0xFB1D,0xFDFF],[0xFE70,0xFEFF]];
const LTR_LETTER_RANGES=[[0x0041,0x005A],[0x0061,0x007A],[0x00C0,0x00D6],[0x00D8,0x00F6],[0x00F8,0x02AF],[0x0370,0x03FF],[0x0400,0x052F],[0x0530,0x058F],[0x1E00,0x1EFF]];
const inRanges=(code,ranges)=>ranges.some(([start,end])=>code>=start&&code<=end);
function isRtlCode(code){return inRanges(code,RTL_LETTER_RANGES);}
function isLtrCode(code){return inRanges(code,LTR_LETTER_RANGES);}
function stripCodeForDirection(text){
  return String(text??'')
    .replace(/```[\s\S]*?```/g,' ')
    .replace(/~~~[\s\S]*?~~~/g,' ')
    .replace(/`[^`\n]*`/g,' ')
    .replace(/\]\([^)]*\)/g,'] ')
    .replace(/https?:\/\/\S+|www\.\S+/gi,' ')
    .replace(/<[^>]+>/g,' ')
    .replace(/(?:[A-Za-z]:)?(?:[\w.-]+[\\/])+[\w.-]+/g,' ')
    .replace(/\b[\w-]+\.[A-Za-z]{1,5}\b/g,' ');
}
const LATIN_WORDS={
  fr:new Set(['les','des','une','est','pour','avec','dans','sur','pas','que','qui','je','vous','nous','cette','sont','être','avoir','aux','bonjour','merci']),
  de:new Set(['der','die','das','und','ist','nicht','ein','eine','ich','du','wir','sie','mit','für','auf','von','zu','den','dem','des','sich','auch','aber','wie','oder','hallo','danke']),
  es:new Set(['el','los','las','una','es','por','para','con','que','no','del','se','al','lo','como','más','pero','sus','le','ya','este','esta','sí','son','está','hola','gracias']),
  pt:new Set(['os','as','um','uma','é','não','para','com','que','do','da','dos','das','em','no','na','por','mais','como','mas','seu','sua','são','está','olá','obrigado']),
  it:new Set(['il','lo','gli','le','una','è','non','per','con','che','del','della','dei','delle','sono','questo','questa','come','più','anche','ma','ciao','grazie']),
  nl:new Set(['het','een','van','dat','niet','op','zijn','voor','met','als','aan','er','ook','maar','ik','jij','hallo','bedankt']),
  tr:new Set(['ve','bir','bu','için','ile','değil','nasıl','ben','sen','biz','siz','onlar','var','yok','merhaba','teşekkür']),
  id:new Set(['dan','yang','dari','untuk','dengan','ini','itu','tidak','ada','saya','kamu','kita','mereka','akan','bisa','apa','halo','terima']),
  vi:new Set(['và','của','là','có','không','được','cho','một','những','các','người','trong','để','với','này','đó','xin','chào','cảm']),
  pl:new Set(['nie','się','jest','że','jak','ale','przez','dla','dziękuję']),
  sv:new Set(['och','att','det','som','på','är','av','för','med','till','den','inte','om','ett','han','hon','vi','tack']),
  en:new Set(['the','and','is','are','you','to','of','in','for','with','on','that','this','it','as','be','or','an','not','have','has','was','were','will','can','do','does','from','at','by','about','into','if','then','than','so','we','they','he','she','my','your','our','their','hello','thanks'])
};
const LATIN_GREETINGS={
  fr:new Set(['bonjour','merci']),de:new Set(['hallo','danke']),es:new Set(['hola','gracias']),pt:new Set(['olá','obrigado','obrigada']),
  it:new Set(['ciao','grazie']),nl:new Set(['bedankt']),tr:new Set(['merhaba','teşekkür']),id:new Set(['halo','terima']),
  vi:new Set(['xin','chào','cảm']),pl:new Set(['dziękuję']),sv:new Set(['tack'])
};
function detectLatinLanguage(text){
  const s=String(text??'').toLowerCase();
  if(/[đơưăạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/.test(s))return 'vi';
  if(/[ñ¿¡]/.test(s))return 'es';
  if(/[ãõ]/.test(s))return 'pt';
  if(/[ß]/.test(s))return 'de';
  if(/[ğış]/.test(s))return 'tr';
  if(/[œ]/.test(s))return 'fr';
  if(/[łśźżńćęą]/.test(s))return 'pl';
  const words=s.match(/[a-zà-ÿ\u0100-\u017f]+/g)||[];
  const scores={};
  for(const [lang,set] of Object.entries(LATIN_WORDS)){let score=0;for(const word of words)if(set.has(word))score++;scores[lang]=score;}
  let best='',bestScore=0;
  for(const [lang,score] of Object.entries(scores)){if(lang==='en')continue;if(score>bestScore){best=lang;bestScore=score;}}
  if(bestScore>=2&&bestScore>(scores.en||0))return best;
  if(!scores.en){for(const [lang,set] of Object.entries(LATIN_GREETINGS)){if(words.some(word=>set.has(word)))return lang;}}
  return 'en';
}
function detectTextInfo(text,{ignoreCode=true}={}){
  let raw=String(text??'');
  if(ignoreCode)raw=stripCodeForDirection(raw);
  const sample=raw.replace(/[\p{N}\p{P}\p{S}\p{M}\p{Z}\p{C}]/gu,'');
  let rtl=0,ltr=0,first=null;
  for(const ch of sample){
    const code=ch.codePointAt(0);
    if(isRtlCode(code)){rtl++;if(!first)first='rtl';}
    else if(isLtrCode(code)){ltr++;if(!first)first='ltr';}
  }
  let dir='ltr';
  if(rtl&&!ltr)dir='rtl';
  else if(ltr&&!rtl)dir='ltr';
  else if(rtl&&ltr){
    if(rtl>=ltr*1.2)dir='rtl';
    else if(ltr>=rtl*1.2)dir='ltr';
    else dir=first||'ltr';
  }
  let lang='en';
  if(dir==='rtl'){
    if(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(raw)){
      if(/[\u0679\u0688\u0691\u06BA\u06C1\u06D2\u06D3\u06BE]/.test(raw))lang='ur';
      else if(/[\u067E\u0686\u0698\u06AF\u06A9\u06CC]/.test(raw))lang='fa';
      else lang='ar';
    }
    else if(/[\u0590-\u05FF]/.test(raw))lang='he';
    else if(/[\u0700-\u074F]/.test(raw))lang='syr';
    else lang='ar';
  }else{
    if(/[\u3040-\u30FF]/.test(raw))lang='ja';
    else if(/[\uAC00-\uD7AF\u1100-\u11FF]/.test(raw))lang='ko';
    else if(/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(raw))lang='zh';
    else if(/[\u0400-\u052F]/.test(raw))lang=/[іїєґ]/i.test(raw)?'uk':'ru';
    else if(/[\u0370-\u03FF]/.test(raw))lang='el';
    else if(/[\u0530-\u058F]/.test(raw))lang='hy';
    else if(/[\u0900-\u097F]/.test(raw))lang='hi';
    else if(/[\u0980-\u09FF]/.test(raw))lang='bn';
    else if(/[\u0E00-\u0E7F]/.test(raw))lang='th';
    else if(/[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02AF\u1E00-\u1EFF]/.test(raw))lang=detectLatinLanguage(raw);
  }
  return {dir,lang};
}
function detectTextDirection(text,options){return detectTextInfo(text,options).dir;}
function applyAutoDirection(el,text,{ignoreCode=true,fallback='ltr'}={}){
  if(!el)return fallback;
  const value=String(text??'');
  const info=value.trim()?detectTextInfo(value,{ignoreCode}):{dir:fallback,lang:'en'};
  el.setAttribute('dir',info.dir);
  el.setAttribute('lang',info.lang);
  el.dataset.direction=info.dir;
  return info.dir;
}
const dirAttrs=(text,{ignoreCode=true}={})=>{const info=detectTextInfo(text,{ignoreCode});return `dir="${info.dir}" lang="${info.lang}"`;};
const state={config:{profiles:{}},providers:{},projectSettings:{},sessions:[],legacy:[],current:null,workspace:'',projectless:true,expandedProjects:new Set(),collapsedFolders:new Set(),selectedProfileId:null,editingNewAccount:false,selectedModels:[],snok:null,appVersion:'',runtime:{},responseTimeoutMs:900000,page:'studio',selectedProvider:'anthropic',models:[],freeModels:[],attachments:[],running:false,runStatus:'idle',runStartedAt:null,runTimer:null,lastRunDurationMs:0,followOutput:true,durationNote:null,permissionMode:storedPreference('portable-permission-mode',['default','acceptEdits','bypassPermissions'],'default'),activePermissionMode:'default',thinkingEnabled:storedPreference('portable-thinking',['true','false'],'false')==='true',effort:storedPreference('portable-effort',EFFORT_LEVELS,'medium'),activeThinking:false,activeEffort:'medium',notificationsEnabled:storedPreference('portable-notifications',['true','false'],'true')==='true',notificationDurationMs:storedNumber('portable-notification-duration',1,60,5)*1000,notificationSoundsEnabled:storedPreference('portable-notification-sounds',['true','false'],'true')==='true',notificationVolume:storedNumber('portable-notification-volume',0,100,70),webSearchEngine:storedPreference('portable-search-engine',SEARCH_ENGINES,'auto'),searxngUrl:storedText('portable-searxng-url',''),hasExaKey:false,canResume:false,warning:null,slashItems:[],slashIndex:0,slashOpen:false,notifiedRuns:new Set(),suppressNotifications:false,skills:[],skillsLoaded:false,skillsRequested:false,enhancing:false,dhEnhancePromise:null,discoveredModels:{},streaming:null,waiting:null,tools:new Map(),thinking:new Map(),seenEvents:new Set(),requestController:null,queuedMessages:[],queuedCollapsed:false};
const attachmentObjectUrls=new Map();
let dragDepth=0;
let mediaEditor=null,mediaCurrent=null,messageNavFrame=null;
let queuedSeq=0,queuedAutoSending=false;
let token=new URLSearchParams(location.hash.slice(1)).get('token')||sessionStorage.getItem('portable-token')||'';
if(token){sessionStorage.setItem('portable-token',token);history.replaceState(null,'',location.pathname);}
const profile=()=>state.config.profiles[state.config.active];
const displayRuntimeVersion=value=>String(value||'').replace(/Claude\s+Code/g,'Snok Code AI');
const baseProviderId=(id,p=state.config.profiles[id])=>p?.provider&&state.providers[p.provider]?p.provider:(state.providers[id]?id:p?.provider||id);
const profileModels=p=>Array.isArray(p?.models)&&p.models.length?p.models:(p?.model?[p.model]:[]);
const profilesForProvider=id=>Object.entries(state.config.profiles||{}).filter(([pid,p])=>baseProviderId(pid,p)===id).sort(([a],[b])=>a===id?-1:b===id?1:a.localeCompare(b));
const profileLabel=(id,p)=>{const baseId=baseProviderId(id,p),preset=state.providers[baseId]?.name||baseId;return p?.name&&p.name!==preset?`${preset} · ${p.name}`:preset;};
function currentSavedProfile(){if(state.editingNewAccount)return null;const id=state.selectedProfileId||state.selectedProvider;return state.config.profiles[id]||state.config.profiles[state.selectedProvider]||null;}
const shortPath=p=>String(p||'').split(/[\\/]/).filter(Boolean).at(-1)||'Workspace';
const projectDisplayName=workspace=>state.projectSettings?.[workspace]?.name||shortPath(workspace);
const pretty=value=>typeof value==='string'?value:JSON.stringify(value,null,2);
let toastTimer;
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,5500);}
async function api(path,body,method=body?'POST':'GET'){
  const res=await fetch(path,{method,headers:{'X-Portable-Token':token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await res.json();if(!res.ok)throw new Error(data.error||`Request failed (${res.status})`);return data;
}
function formMessage(id,message,error=false){const el=$(id);el.textContent=message;el.classList.toggle('error',error);}
async function busy(button,fn){const label=button.innerHTML;button.disabled=true;button.textContent='Working…';try{return await fn();}catch(e){toast(e.message);throw e;}finally{button.disabled=false;button.innerHTML=label;}}
function setTheme(theme){
  document.documentElement.dataset.theme=theme;localStorage.setItem('portable-theme',theme);
  const next=theme==='dark'?'light':'dark',symbol=theme==='dark'?'sun':'moon';$('#settings-theme').innerHTML=icon(symbol)+`Switch to ${next} theme`;
  const toggle=$('#theme-toggle');toggle.innerHTML=icon(symbol);toggle.setAttribute('aria-label',`Switch to ${next} theme`);toggle.setAttribute('title',`Switch to ${next} theme`);toggle.setAttribute('aria-pressed',String(theme==='light'));
}
function toggleTheme(){setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');}
hydrateIcons();setTheme(localStorage.getItem('portable-theme')||'dark');
// ---- Colour themes and accent colour ------------------------------------------------
const PALETTES=[
  {id:'classic',name:'Classic',sw:['#121517','#191d20','#6073ff']},
  {id:'ocean',name:'Ocean',sw:['#0f1a24','#14222e','#2fb7e6']},
  {id:'forest',name:'Forest',sw:['#121a15','#18231c','#4ccf7a']},
  {id:'sunset',name:'Sunset',sw:['#1a1411','#231a16','#ff8a4c']},
  {id:'rose',name:'Rose',sw:['#1a1217','#231820','#ff6fa5']},
  {id:'midnight',name:'Midnight',sw:['#000000','#0a0a0c','#b18cff']},
  {id:'snok-designer',name:'snok-designer',sw:['#1A1F2E','#101319','#3B6EF5']}
];
const HEX=/^#[0-9a-f]{6}$/i;
function currentAccent(){const v=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();return HEX.test(v)?v:'#6073ff';}
function applyAccent(hex){
  const root=document.documentElement.style;
  if(!HEX.test(hex||'')){['--accent','--accent-ink','--accent-bg'].forEach(k=>root.removeProperty(k));try{localStorage.removeItem('portable-accent');}catch{}}
  else{
    const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)),light=(0.299*r+0.587*g+0.114*b)/255>0.6;
    root.setProperty('--accent',hex);root.setProperty('--accent-ink',light?'#101315':'#ffffff');root.setProperty('--accent-bg',`color-mix(in srgb,${hex} 20%,var(--surface))`);
    try{localStorage.setItem('portable-accent',hex);}catch{}
  }
  const input=$('#accent-color');if(input)input.value=currentAccent();
}
function applyPalette(id){
  if(!PALETTES.some(p=>p.id===id))id='snok-designer';
  document.documentElement.dataset.palette=id;try{localStorage.setItem('portable-palette',id);}catch{}
  $$('#palette-grid [data-palette]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.palette===id)));
  const input=$('#accent-color');if(input)input.value=currentAccent();
}
function renderPalettes(){
  $('#palette-grid').innerHTML=PALETTES.map(p=>`<button type="button" class="palette-option" role="radio" aria-checked="false" data-palette="${p.id}"><span class="palette-swatch">${p.sw.map(()=>'<i></i>').join('')}</span><strong>${escape(p.name)}</strong></button>`).join('');
  $$('#palette-grid .palette-option').forEach((b,i)=>{$$('i',b).forEach((el,j)=>{el.style.background=PALETTES[i].sw[j];});b.onclick=()=>{applyAccent(null);applyPalette(b.dataset.palette);};});
}
$('#accent-color').oninput=e=>applyAccent(e.target.value);$('#accent-reset').onclick=()=>applyAccent(null);
renderPalettes();let savedPalette='snok-designer',savedAccent=null;try{savedPalette=localStorage.getItem('portable-palette')||'snok-designer';savedAccent=localStorage.getItem('portable-accent');}catch{}
applyPalette(savedPalette);if(savedAccent)applyAccent(savedAccent);

// ---- Skills on/off -------------------------------------------------------------------
async function loadSkills(){
  try{const {skills}=await api('/api/skills');state.skills=skills;state.skillsLoaded=true;renderSkills();}
  catch(e){formMessage('#skills-status',e.message,true);}
}
function renderSkills(){
  const list=state.skills||[],on=list.filter(s=>s.enabled).length;
  $('#skills-summary').textContent=list.length?`${on} of ${list.length} enabled`:'No skills installed yet.';
  $('#skills-list').innerHTML=list.map(sk=>{const d=sk.description.length>210?`${sk.description.slice(0,209).trimEnd()}…`:sk.description;
    return `<div class="skill-item"><div><strong>${escape(sk.name)}</strong><span class="tag subtle">${sk.source==='user'?'yours':'built-in'}</span><p>${escape(d||'No description.')}</p></div><label class="skill-switch"><input type="checkbox" role="switch" data-skill-id="${escape(sk.id)}" ${sk.enabled?'checked':''} aria-label="Enable ${escape(sk.name)}"><span class="switch-track" aria-hidden="true"></span></label></div>`;}).join('')||'<p class="muted">Add a folder with a SKILL.md inside data/skills to see it here.</p>';
  $$('#skills-list input[data-skill-id]').forEach(box=>box.onchange=async()=>{
    const enabled=box.checked;box.disabled=true;
    try{const {skills}=await api('/api/skills',{id:box.dataset.skillId,enabled});state.skills=skills;formMessage('#skills-status',enabled?'Skill enabled. It will be used from your next message.':'Skill disabled.');}
    catch(e){box.checked=!enabled;formMessage('#skills-status',e.message,true);}
    finally{box.disabled=false;renderSkills();}
  });
}

const sidebarLayout={width:Math.min(480,Math.max(220,Number(localStorage.getItem('portable-sidebar-width'))||240)),hidden:localStorage.getItem('portable-sidebar-hidden')==='true'};
function desktopSidebar(){return innerWidth>=768;}
function applySidebarLayout(){
  const desktop=desktopSidebar(),hidden=desktop&&sidebarLayout.hidden,shell=$('.shell'),resizer=$('#sidebar-resizer');
  shell.style.setProperty('--sidebar-width',`${sidebarLayout.width}px`);shell.classList.toggle('sidebar-collapsed',hidden);
  $('#sidebar-show').hidden=!hidden;$('#sidebar-hide').hidden=!desktop;resizer.hidden=!desktop||hidden;resizer.setAttribute('aria-valuenow',String(sidebarLayout.width));
}
function setSidebarHidden(hidden){sidebarLayout.hidden=hidden;localStorage.setItem('portable-sidebar-hidden',String(hidden));applySidebarLayout();}
$('#sidebar-hide').onclick=()=>setSidebarHidden(true);$('#sidebar-show').onclick=()=>setSidebarHidden(false);
const sidebarResizer=$('#sidebar-resizer');
sidebarResizer.addEventListener('pointerdown',event=>{
  if(!desktopSidebar()||event.button!==0)return;event.preventDefault();sidebarResizer.setPointerCapture(event.pointerId);
  const startX=event.clientX,startWidth=sidebarLayout.width;document.body.classList.add('resizing-sidebar');
  const move=moveEvent=>{sidebarLayout.width=Math.min(480,Math.max(220,startWidth+moveEvent.clientX-startX));applySidebarLayout();};
  const finish=()=>{document.body.classList.remove('resizing-sidebar');localStorage.setItem('portable-sidebar-width',String(sidebarLayout.width));sidebarResizer.removeEventListener('pointermove',move);sidebarResizer.removeEventListener('pointerup',finish);sidebarResizer.removeEventListener('pointercancel',finish);};
  sidebarResizer.addEventListener('pointermove',move);sidebarResizer.addEventListener('pointerup',finish);sidebarResizer.addEventListener('pointercancel',finish);
});
sidebarResizer.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();sidebarLayout.width=event.key==='Home'?220:event.key==='End'?480:Math.min(480,Math.max(220,sidebarLayout.width+(event.key==='ArrowLeft'?-10:10)));localStorage.setItem('portable-sidebar-width',String(sidebarLayout.width));applySidebarLayout();});
sidebarResizer.ondblclick=()=>{sidebarLayout.width=240;localStorage.setItem('portable-sidebar-width','240');applySidebarLayout();};
applySidebarLayout();
const permissionNames={default:'Review actions',acceptEdits:'Allow file edits',bypassPermissions:'Turbo'};
const PREF_STORAGE={permissionMode:'portable-permission-mode',thinking:'portable-thinking',effort:'portable-effort',notificationsEnabled:'portable-notifications',notificationDurationMs:'portable-notification-duration',notificationSoundsEnabled:'portable-notification-sounds',notificationVolume:'portable-notification-volume',webSearchEngine:'portable-search-engine',searxngUrl:'portable-searxng-url'};
function persistPreferences(patch){
  try{for(const [key,value] of Object.entries(patch)){const storage=PREF_STORAGE[key];if(storage)localStorage.setItem(storage,String(value));}}catch{}
  return api('/api/preferences',patch).catch(()=>{});
}
function notificationDuration(){return Math.max(1000,Math.min(60000,Number(state.notificationDurationMs)||5000));}
// Short musical cues for each notification state, synthesized locally with Web Audio (no files, no network).
const SOUND_CUES={
  start:[[392,0,.12],[523.25,.09,.18]],
  success:[[523.25,0,.14],[659.25,.1,.14],[783.99,.2,.16],[1046.5,.32,.3]],
  error:[[392,0,.18],[311.13,.16,.18],[233.08,.32,.34]],
  cancelled:[[587.33,0,.14],[440,.12,.14],[349.23,.24,.26]],
  interrupted:[[493.88,0,.16],[392,.15,.16],[329.63,.3,.32]],
  timeout:[[440,0,.16],[440,.2,.16],[349.23,.4,.34]],
  approval:[[659.25,0,.14],[783.99,.12,.14],[659.25,.28,.24]],
  question:[[698.46,0,.14],[880,.12,.14],[1046.5,.24,.14],[880,.38,.28]],
  warning:[[587.33,0,.14],[698.46,.14,.14],[587.33,.28,.26]],
  info:[[659.25,0,.14],[880,.12,.24]]
};
let notificationAudio=null;
function audioContext(){
  if(notificationAudio)return notificationAudio;
  const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return null;
  try{notificationAudio=new Ctx();}catch{return null;}
  return notificationAudio;
}
function unlockAudio(){const ctx=audioContext();if(ctx&&ctx.state==='suspended')ctx.resume().catch(()=>{});}
document.addEventListener('pointerdown',unlockAudio,{once:true});
document.addEventListener('keydown',unlockAudio,{once:true});
function playNotificationSound(cue='info',force=false){
  if(!force&&(!state.notificationSoundsEnabled||Number(state.notificationVolume)<=0))return;
  const notes=SOUND_CUES[cue]||SOUND_CUES.info,ctx=audioContext();if(!ctx)return;
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  const master=ctx.createGain();master.gain.value=Math.max(0,Math.min(1,(Number(state.notificationVolume)||0)/100))*0.55;master.connect(ctx.destination);
  const now=ctx.currentTime+0.02;
  for(const [freq,offset,duration] of notes){
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type='triangle';osc.frequency.setValueAtTime(freq,now+offset);
    gain.gain.setValueAtTime(0.0001,now+offset);
    gain.gain.exponentialRampToValueAtTime(0.16,now+offset+0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001,now+offset+duration);
    osc.connect(gain);gain.connect(master);
    osc.start(now+offset);osc.stop(now+offset+duration+0.03);
  }
  setTimeout(()=>{try{master.disconnect();}catch{}},1200);
}
function notify({title,message='',type='info',key='',force=false,sound=null}={}){
  if(!state.notificationsEnabled&&!force)return null;
  if(key&&state.notifiedRuns.has(key))return null;
  if(key)state.notifiedRuns.add(key);
  const box=$('#notifications');if(!box)return null;
  const icons={success:'check',info:'bell',warning:'alert',error:'alert'};
  const el=document.createElement('div');el.className=`notification notification-${type}`;el.setAttribute('role',type==='error'||type==='warning'?'alert':'status');
  el.innerHTML=`<span class="notification-icon">${icon(icons[type]||'bell')}</span><div class="notification-copy"><strong>${escape(title)}</strong>${message?`<p>${escape(message)}</p>`:''}</div><button type="button" class="notification-close" aria-label="Dismiss notification">${icon('close')}</button><span class="notification-timer" aria-hidden="true"></span>`;
  const duration=notificationDuration();el.style.setProperty('--notification-duration',`${duration}ms`);
  const dismiss=()=>{if(el.classList.contains('leaving'))return;el.classList.add('leaving');setTimeout(()=>el.remove(),220);};
  el.querySelector('.notification-close').onclick=dismiss;
  box.appendChild(el);while(box.children.length>4)box.firstElementChild.remove();
  setTimeout(dismiss,duration);
  playNotificationSound(sound||({success:'success',error:'error',warning:'warning'}[type]||'info'));
  return el;
}
function clampNotificationDuration(value){const seconds=Number(value);return Number.isFinite(seconds)?Math.max(1,Math.min(60,Math.round(seconds))):5;}
function syncNotificationSettings(){
  const enabled=$('#notifications-enabled'),duration=$('#notification-duration'),preview=$('#notifications-preview');if(!enabled)return;
  enabled.checked=state.notificationsEnabled;duration.value=String(Math.round(notificationDuration()/1000));duration.disabled=!state.notificationsEnabled;
  const sounds=$('#notification-sounds-enabled'),volume=$('#notification-volume'),volumeLabel=$('#notification-volume-label');
  if(sounds)sounds.checked=state.notificationSoundsEnabled;
  if(volume)volume.value=String(state.notificationVolume);
  if(volumeLabel)volumeLabel.textContent=`${state.notificationVolume}%`;
  preview.textContent=state.notificationsEnabled?`Top-right notifications are on for ${Math.round(notificationDuration()/1000)} seconds${state.notificationSoundsEnabled?` · sounds on (${state.notificationVolume}%)`:' · sounds off'}.`:'Top-right notifications are off.';
}
function updateSearchFields(){
  const select=$('#search-engine');if(!select)return;const engine=select.value;
  $('#searxng-field').hidden=engine!=='searxng';$('#exa-field').hidden=engine!=='exa';
  $('#exa-key-state').textContent=state.hasExaKey?'· saved':'';$('#exa-key').placeholder=state.hasExaKey?'Exa key saved · leave blank to keep':'Enter your Exa API key';
  const summary=$('#web-search-summary');if(summary)summary.textContent=SEARCH_ENGINE_NAMES[engine]||SEARCH_ENGINE_NAMES.auto;
}
function syncSearchSettings(){
  const select=$('#search-engine');if(!select)return;
  select.value=SEARCH_ENGINES.includes(state.webSearchEngine)?state.webSearchEngine:'auto';
  $('#searxng-url').value=state.searxngUrl||'';$('#exa-key').value='';updateSearchFields();
}
function applyPreferences(prefs={}){
  state.permissionMode=['default','acceptEdits','bypassPermissions'].includes(prefs.permissionMode)?prefs.permissionMode:'default';
  state.thinkingEnabled=prefs.thinking===true;
  state.effort=EFFORT_LEVELS.includes(prefs.effort)?prefs.effort:'medium';
  state.notificationsEnabled=prefs.notificationsEnabled!==false;
  const duration=Number(prefs.notificationDurationMs);
  state.notificationDurationMs=Number.isFinite(duration)&&duration>=1000&&duration<=60000?Math.round(duration):5000;
  state.notificationSoundsEnabled=prefs.notificationSoundsEnabled!==false;
  const volume=Number(prefs.notificationVolume);
  state.notificationVolume=Number.isFinite(volume)&&volume>=0&&volume<=100?Math.round(volume):70;
  state.webSearchEngine=SEARCH_ENGINES.includes(prefs.webSearchEngine)?prefs.webSearchEngine:'auto';
  state.searxngUrl=typeof prefs.searxngUrl==='string'?prefs.searxngUrl:'';
  state.hasExaKey=prefs.hasExaKey===true;
  try{localStorage.setItem('portable-permission-mode',state.permissionMode);localStorage.setItem('portable-thinking',String(state.thinkingEnabled));localStorage.setItem('portable-effort',state.effort);localStorage.setItem('portable-notifications',String(state.notificationsEnabled));localStorage.setItem('portable-notification-duration',String(Math.round(state.notificationDurationMs/1000)));localStorage.setItem('portable-notification-sounds',String(state.notificationSoundsEnabled));localStorage.setItem('portable-notification-volume',String(state.notificationVolume));localStorage.setItem('portable-search-engine',state.webSearchEngine);localStorage.setItem('portable-searxng-url',state.searxngUrl);}catch{}
  syncNotificationSettings();syncSearchSettings();syncThinkingControls();
}
function syncThinkingControls(){
  const toggle=$('#thinking-toggle'),picker=$('#effort-picker'),on=state.thinkingEnabled;
  toggle.classList.toggle('active',on);toggle.setAttribute('aria-pressed',String(on));
  toggle.title=on?'Deep thinking is on. The model reasons before answering.':'Deep thinking is off. Click to let the model reason longer before answering.';
  picker.classList.toggle('inactive',!on);$('#effort-label').textContent=EFFORT_NAMES[state.effort]||'Medium';
  $$('#effort-menu [data-effort]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.effort===state.effort)));
  $('#composer').classList.toggle('thinking-on',on);
}
const requests=new ComposerRequests({panel:$('#composer-request'),prompt:$('#prompt'),decide:body=>api(`/api/sessions/${state.current.id}/approve`,body),changed:syncComposer});
function syncComposer(){
  const pending=requests.active,warning=state.warning;
  const actions=$('.composer-actions'),actionDeny=actions.querySelector(':scope > .request-deny'),panelDeny=$('#composer-request .request-deny');
  if(!pending||requests.isQuestion)actionDeny?.remove();
  else if(panelDeny){actionDeny?.remove();actions.insertBefore(panelDeny,$('#stop'));}
  $('#composer').classList.toggle('has-request',!!pending);$('#composer').classList.toggle('has-warning',!!warning);
  $('#resume').hidden=!(state.canResume&&!state.running&&!pending&&!state.current?.legacy&&!warning);
  $('#stop').hidden=!state.running;
  $('#send').hidden=state.running&&!pending;$('#send').disabled=!!state.enhancing||!!state.current?.legacy||!!pending?.sending||!!warning||(!pending&&!$('#prompt').value.trim()&&!state.attachments.length);
  const label=pending?(requests.isQuestion?(requests.finalQuestion?'Send answer':'Continue'):'Allow once'):'Send message';
  $('#send').setAttribute('aria-label',label);$('#send').classList.toggle('request-send',!!pending);
  $('#send').innerHTML=pending?`${pending.sending?'Sending…':label}${icon('arrow-right')}`:icon('arrow-up');
  $('#prompt').disabled=!!state.enhancing||!!state.current?.legacy||!!pending?.sending||!!warning;
  if(!pending)$('#prompt').placeholder=state.enhancing?'Enhancing image(s) with /DH…':state.running?'Type a follow-up to queue while the agent works…':'What would you like to build?';
  const footHint=$('.composer-foot>span:last-child');if(footHint)footHint.textContent=state.enhancing?'Enhancing attached image(s) with /DH…':state.running?'Enter queues a message · Shift + Enter for a new line':'Shift + Enter for a new line';
  $('#attach-button').disabled=state.running||state.enhancing||!!state.current?.legacy||!!pending||!!warning;
  $('#thinking-toggle').disabled=!!state.current?.legacy||!!pending||!!warning;
  $('#effort-picker').disabled=!!state.current?.legacy||!!pending||!!warning;
  syncThinkingControls();
  const prompt=$('#prompt');applyAutoDirection(prompt,prompt.value);
  const style=getComputedStyle(prompt),lineHeight=parseFloat(style.lineHeight)||23,padding=(parseFloat(style.paddingTop)||0)+(parseFloat(style.paddingBottom)||0),minHeight=Math.ceil(lineHeight*2+padding),maxHeight=Math.ceil(lineHeight*5+padding);
  prompt.style.height='auto';const target=Math.min(maxHeight,Math.max(minHeight,prompt.scrollHeight));prompt.style.height=`${target}px`;prompt.style.overflowY=prompt.scrollHeight>maxHeight?'auto':'hidden';
}
function showCapabilityWarning(event){
  state.warning={requestId:event.requestId,message:event.message||'Web search is not supported by this provider.'};
  $('#capability-warning-text').textContent=state.warning.message;
  $('#capability-warning').hidden=false;
  $('#composer').classList.add('has-warning');
  syncComposer();
}
function hideCapabilityWarning(){
  state.warning=null;
  const panel=$('#capability-warning');if(panel)panel.hidden=true;
  $('#composer')?.classList.remove('has-warning');
  syncComposer();
}
async function respondToWarning(decision){
  const warning=state.warning;if(!warning||!state.current)return;
  const buttons=[$('#capability-warning-continue'),$('#capability-warning-stop')];
  buttons.forEach(b=>b.disabled=true);
  try{
    await api(`/api/sessions/${state.current.id}/warning`,{requestId:warning.requestId,decision});
    hideCapabilityWarning();
    if(decision==='continue')toast('Continuing without web search.');
  }catch(e){toast(e.message);}
  finally{buttons.forEach(b=>b.disabled=false);}
}
$('#capability-warning-continue').onclick=()=>respondToWarning('continue');
$('#capability-warning-stop').onclick=()=>respondToWarning('stop');
async function resumeRun(){
  if(!state.current||state.current.legacy||state.running||state.warning)return;
  const prompt='Continue from where you stopped. Do not repeat completed work; finish the remaining task.';
  state.canResume=false;state.followOutput=true;state.activePermissionMode=state.permissionMode;state.activeThinking=state.thinkingEnabled;state.activeEffort=state.effort;
  try{
    await consumeRun(`/api/sessions/${state.current.id}/run`,{prompt,skipUserMessage:true,resume:true,permissionMode:state.permissionMode,thinking:state.thinkingEnabled,effort:state.effort,...(state.permissionMode==='bypassPermissions'?{confirmation:'TURBO'}:{})},state.current.id);
  }catch(e){toast(e.message);}
}
$('#resume').onclick=resumeRun;
const SLASH_COMMANDS=[
  {token:'/model',title:'Model',description:'Switch provider and model',iconName:'server',run:()=>{openModelMenu();}},
  {token:DH_TOKEN,title:'DH · Enhance images',description:'Auto-fix colors, quality and sharpness while keeping faces unchanged',iconName:'image',insertOnly:true,run:async()=>{
    if(!state.attachments.length){toast('Attach one or more images first, then send /DH.');return;}
    if(!state.attachments.some(isEnhanceableImage)){toast('Use JPG, PNG, WebP, BMP or AVIF images with /DH.');return;}
    const result=await runDhEnhance();
    if(result.enhanced>0||result.failed>0)toastDhResult(result);
  }},
  {token:'/skills',title:'Skills',description:'Show and manage installed skills',iconName:'spark',run:()=>{setPage('settings');const card=$('#skills-card');if(card){card.open=true;card.scrollIntoView({block:'nearest'});}}},
  {token:'/project',title:'Work in a project',description:'Choose a project folder',iconName:'folder',run:()=>{chooseWorkspace();}},
  {token:'/new',title:'New chat',description:'Start a fresh conversation',iconName:'plus',run:()=>{newSession();}},
  {token:'/think',title:'Deep thinking',description:'Toggle deep thinking on or off',iconName:'brain',run:()=>{$('#thinking-toggle').click();}},
  {token:'/effort',title:'Thinking effort',description:'Choose Low, Medium, High, Extra high, or Max',iconName:'gauge',run:()=>{openEffortMenu();}},
  {token:'/search',title:'Web search',description:'Configure the free search engine',iconName:'globe',run:()=>{setPage('settings');const card=$('#web-search-card');if(card){card.open=true;card.scrollIntoView({block:'nearest'});}}},
  {token:'/settings',title:'Settings',description:'Open settings',iconName:'settings',run:()=>{setPage('settings');}},
  {token:'/terminal',title:'Open terminal',description:'Open a terminal in the project folder',iconName:'terminal',run:()=>{$('#open-terminal').click();}},
  {token:'/help',title:'Help',description:'Show tips for using Snok Code AI',iconName:'info',run:()=>{toast('Type / to see commands, @ to mention files, Shift + Enter for a new line.');}}
];
function slashSuggestions(query){
  const needle=String(query||'').toLowerCase();
  const actions=SLASH_COMMANDS.map(item=>({...item,group:'Actions'}));
  const skills=(state.skills||[]).filter(s=>s.enabled).map(s=>({token:`/${s.id}`,title:s.name,description:s.description||'Use this skill',iconName:'spark',skill:true,group:'Skills'}));
  return [...actions,...skills].filter(item=>item.token.slice(1).toLowerCase().startsWith(needle));
}
function closeSlashMenu(){
  state.slashOpen=false;state.slashItems=[];state.slashIndex=0;
  const menu=$('#slash-menu');if(menu){menu.hidden=true;menu.replaceChildren();}
  $('#prompt')?.setAttribute('aria-expanded','false');
}
function highlightSlash(index){
  const menu=$('#slash-menu');if(!menu)return;
  const options=$$('.slash-option',menu);if(!options.length)return;
  state.slashIndex=(index+options.length)%options.length;
  options.forEach((option,i)=>{const active=i===state.slashIndex;option.classList.toggle('active',active);option.setAttribute('aria-selected',String(active));});
  options[state.slashIndex]?.scrollIntoView({block:'nearest'});
}
function renderSlashMenu(){
  const menu=$('#slash-menu');if(!menu)return;
  if(!state.slashItems.length){closeSlashMenu();return;}
  const groups=[];
  state.slashItems.forEach((item,index)=>{
    const name=item.group||'Actions';
    let group=groups.find(g=>g.name===name);
    if(!group){group={name,items:[]};groups.push(group);}
    group.items.push({item,index});
  });
  menu.innerHTML=groups.map(group=>`<div class="slash-group-wrap"><div class="slash-group" role="presentation">${escape(group.name)}</div>${group.items.map(({item,index})=>`<button type="button" class="slash-option${index===state.slashIndex?' active':''}" role="option" id="slash-option-${index}" aria-selected="${index===state.slashIndex}" data-slash-index="${index}"><span class="slash-icon">${icon(item.iconName||'spark')}</span><span class="slash-copy"><strong>${escape(item.title)}</strong><small>${escape(item.description||'')}</small></span><span class="slash-token">${escape(item.token)}</span><span class="slash-chevron">${icon('chevron')}</span></button>`).join('')}</div>`).join('');
  menu.hidden=false;$('#prompt').setAttribute('aria-expanded','true');
  $$('.slash-option',menu).forEach(option=>{
    option.onmouseenter=()=>highlightSlash(Number(option.dataset.slashIndex));
    option.onclick=()=>chooseSlashItem(Number(option.dataset.slashIndex));
  });
}
function updateSlashMenu(){
  const prompt=$('#prompt');if(!prompt||prompt.disabled||requests.active||state.warning){closeSlashMenu();return;}
  const match=/^\/([A-Za-z0-9._-]*)$/.exec(prompt.value);
  if(!match){closeSlashMenu();return;}
  if(!state.skillsLoaded&&!state.skillsRequested){
    state.skillsRequested=true;
    loadSkills().finally(()=>{state.skillsRequested=false;if(state.skillsLoaded)updateSlashMenu();});
  }
  const items=slashSuggestions(match[1]);
  if(!items.length){closeSlashMenu();return;}
  state.slashItems=items;state.slashIndex=Math.min(state.slashIndex,items.length-1);state.slashOpen=true;renderSlashMenu();
}
function chooseSlashItem(index){
  const item=state.slashItems[index];if(!item)return;
  closeSlashMenu();
  const run=()=>{try{const result=item.run?.();if(result&&typeof result.catch==='function')result.catch(err=>toast(err.message));}catch(err){toast(err.message);}};
  if(item.skill||item.insertOnly){$('#prompt').value=`${item.token} `;$('#prompt').dispatchEvent(new Event('input'));$('#prompt').focus();run();return;}
  $('#prompt').value='';$('#prompt').dispatchEvent(new Event('input'));run();
}
function toastDhResult({enhanced=0,skipped=0,failed=0}={}){
  const parts=[];
  if(enhanced)parts.push(`Enhanced ${enhanced} image${enhanced===1?'':'s'} with /DH — colors, quality and sharpness improved while facial features stay unchanged.`);
  if(skipped)parts.push(`${skipped} item${skipped===1?'':'s'} left unchanged (already enhanced or unsupported format).`);
  if(failed)parts.push(`${failed} image${failed===1?'':'s'} could not be enhanced.`);
  if(parts.length)toast(parts.join(' '));
}
async function runDhEnhance(){
  if(state.dhEnhancePromise)return state.dhEnhancePromise;
  state.dhEnhancePromise=(async()=>{
    const candidates=state.attachments.filter(file=>isEnhanceableImage(file)&&!/^dh-/i.test(file.name||''));
    const skipped=state.attachments.length-candidates.length;
    if(!candidates.length)return {enhanced:0,skipped,failed:0};
    state.enhancing=true;syncComposer();
    let enhanced=0,failed=0;
    try{
      for(const file of candidates){
        try{
          const next=await enhanceImageFile(file);
          const index=state.attachments.indexOf(file);
          if(index<0)continue;
          revokeAttachmentUrl(file);
          state.attachments[index]=next;
          enhanced++;
          renderAttachments();
        }catch(err){failed++;console.warn('Failed to enhance image',file.name,err);}
      }
    }finally{
      state.enhancing=false;syncComposer();
    }
    return {enhanced,skipped,failed};
  })();
  try{return await state.dhEnhancePromise;}finally{state.dhEnhancePromise=null;}
}
function closePermissions(focus=false){$('#permission-menu').hidden=true;$('#permission-picker').setAttribute('aria-expanded','false');if(focus)$('#permission-picker').focus();}
function openPermissions(){ closeEffortMenu();$('#permission-menu').hidden=false;$('#permission-picker').setAttribute('aria-expanded','true');$('#permission-menu [aria-pressed="true"]').focus(); }
$('#permission-picker').onclick=()=>$('#permission-menu').hidden?openPermissions():closePermissions(true);
document.addEventListener('click',e=>{if(!e.target.closest('.permission-control'))closePermissions();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#permission-menu').hidden){e.preventDefault();closePermissions(true);}});
$('#permission-menu').addEventListener('focusout',e=>{if(!e.currentTarget.parentElement.contains(e.relatedTarget))closePermissions();});
$('#permission-menu').onkeydown=e=>{const buttons=$$('[data-permission]'),i=buttons.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length].focus();}};
$$('[data-permission]').forEach(button=>button.onclick=async()=>{
  const mode=button.dataset.permission;closePermissions(true);
  if(mode==='bypassPermissions'&&state.permissionMode!==mode){
    const confirmed=await dialog({title:'Enable Turbo mode?',html:'<p>The next turn can change files and execute commands without approval. This does not restrict the agent to your workspace. Use only in an isolated environment you trust.</p><label for="confirmation-input">Type TURBO to continue<input id="confirmation-input" required pattern="TURBO" autocomplete="off"></label>',confirm:'Enable Turbo for next turn',value:()=>$('#confirmation-input').value==='TURBO'});
    if(!confirmed)return;
  }
  state.permissionMode=mode;persistPreferences({permissionMode:mode});updateHeader();toast(state.running?`${permissionNames[mode]} selected for the next turn. The current turn is unchanged.`:`Permissions: ${permissionNames[mode]}.`);
});
$('#settings-permissions').onclick=()=>{setPage('studio');openPermissions();};
function closeEffortMenu(focus=false){const menu=$('#effort-menu');if(!menu)return;menu.hidden=true;$('#effort-picker').setAttribute('aria-expanded','false');if(focus)$('#effort-picker').focus();}
function openEffortMenu(){
  if($('#effort-picker').disabled)return;closePermissions();
  const menu=$('#effort-menu');menu.hidden=false;$('#effort-picker').setAttribute('aria-expanded','true');
  (menu.querySelector('[data-effort][aria-selected="true"]')||menu.querySelector('[data-effort]'))?.focus();
}
$('#effort-picker').onclick=()=>$('#effort-menu').hidden?openEffortMenu():closeEffortMenu(true);
$('#effort-picker').onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();openEffortMenu();}};
document.addEventListener('click',e=>{if(!e.target.closest('.effort-control'))closeEffortMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#effort-menu').hidden){e.preventDefault();closeEffortMenu(true);}});
$('#effort-menu').addEventListener('focusout',e=>{if(!e.currentTarget.parentElement.contains(e.relatedTarget))closeEffortMenu();});
$('#effort-menu').onkeydown=e=>{const options=$$('#effort-menu [data-effort]'),i=options.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();options[e.key==='Home'?0:e.key==='End'?options.length-1:(i+(e.key==='ArrowDown'?1:options.length-1))%options.length]?.focus();}};
$$('#effort-menu [data-effort]').forEach(button=>button.onclick=()=>{
  const effort=button.dataset.effort;if(!EFFORT_LEVELS.includes(effort))return;
  state.effort=effort;persistPreferences({effort});closeEffortMenu(true);syncThinkingControls();
  toast(`Thinking effort: ${EFFORT_NAMES[effort]}.${state.thinkingEnabled?'':' Turn on Deep thinking to use it.'}`);
});
$('#thinking-toggle').onclick=()=>{
  state.thinkingEnabled=!state.thinkingEnabled;persistPreferences({thinking:state.thinkingEnabled});syncThinkingControls();
  toast(state.thinkingEnabled?`Deep thinking on · ${EFFORT_NAMES[state.effort]} effort.`:'Deep thinking off.');
  $('#prompt').focus();
};

let dialogResolve=null;
function dialog({title,html,confirm='Continue',cancel='Cancel',value}){
  if(dialogResolve){dialogResolve(null);dialogResolve=null;}
  $('#dialog-title').textContent=title;$('#dialog-content').innerHTML=html;$('#dialog-confirm').textContent=confirm;$('#dialog-cancel').textContent=cancel;
  $$('input[type="text"],input:not([type]),textarea',$('#dialog-content')).forEach(el=>{if(!el.hasAttribute('dir'))el.setAttribute('dir','auto');applyAutoDirection(el,el.value||'');});
  $('#dialog').showModal();return new Promise(resolve=>{dialogResolve=result=>resolve(result);$('#dialog-form').onsubmit=e=>{e.preventDefault();const result=value?value():true;if(result===false)return;$('#dialog').close();dialogResolve?.(result);dialogResolve=null;};});
}
function closeDialog(){ $('#dialog').close();dialogResolve?.(null);dialogResolve=null; }
$('#dialog-cancel').onclick=closeDialog;$('#dialog-close').onclick=closeDialog;$('#dialog').addEventListener('cancel',()=>{dialogResolve?.(null);dialogResolve=null;});
async function confirmAction(title,text,confirm='Confirm'){return dialog({title,html:`<p>${escape(text)}</p>`,confirm});}

let lastDrawerFocus=null;
function syncPanels(){const open=$('.sidebar.open,.inspector.open');$('.main').inert=!!open;$('#sidebar').inert=open?open.id!=='sidebar':innerWidth<768;$('#inspector').inert=open?open.id!=='inspector':true;}
function closeDrawers(){for(const id of ['sidebar','inspector']){const el=$(`#${id}`);el.classList.remove('open');el.removeAttribute('role');el.removeAttribute('aria-modal');}$('#drawer-backdrop').hidden=true;$('#nav-toggle').setAttribute('aria-expanded','false');$('#inspector-toggle').setAttribute('aria-expanded','false');syncPanels();lastDrawerFocus?.focus();lastDrawerFocus=null;}
function openDrawer(id){closeDrawers();lastDrawerFocus=document.activeElement;const panel=$(`#${id}`);panel.classList.add('open');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');$('#drawer-backdrop').hidden=false;$(`#${id==='sidebar'?'nav':'inspector'}-toggle`).setAttribute('aria-expanded','true');syncPanels();panel.querySelector('button')?.focus();}
$('#nav-toggle').onclick=()=>openDrawer('sidebar');$('#inspector-toggle').onclick=()=>openDrawer('inspector');$('#drawer-backdrop').onclick=closeDrawers;$$('[data-close-drawers]').forEach(b=>b.onclick=closeDrawers);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')closeDrawers();
  if((e.metaKey||e.ctrlKey)&&e.key==='n'){e.preventDefault();newSession();}
  if((e.metaKey||e.ctrlKey)&&e.key==='o'){e.preventDefault();chooseWorkspace();}
  const panel=$('.sidebar.open,.inspector.open');if(panel&&e.key==='Tab'&&!$('#dialog').open){const f=[...panel.querySelectorAll('button,input,a,summary')].filter(x=>!x.disabled&&x.getClientRects().length);const first=f[0],last=f.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
});
window.addEventListener('resize',()=>{if(innerWidth>=768&&$('#sidebar').classList.contains('open'))closeDrawers();applySidebarLayout();syncPanels();});syncPanels();

function renderBreadcrumb(){
  const settingsChild=state.page==='providers'||state.page==='system';
  $('#breadcrumb-icon').innerHTML=icon(state.page==='studio'?'folder':'settings');
  $('#workspace-picker').textContent=state.page==='studio'?(state.projectless?'No project':projectDisplayName(state.workspace)):'Settings';applyAutoDirection($('#workspace-picker'),$('#workspace-picker').textContent);
  $('#workspace-picker').title=state.page==='studio'?(state.projectless?'Attach this chat to a project folder':state.workspace):settingsChild?'Back to Settings':'Back to chat';
  $('#workspace-picker').classList.toggle('breadcrumb-current',state.page==='settings');
  $('#breadcrumb-separator').hidden=state.page==='settings';
  $('#page-title').hidden=state.page==='settings';
  $('#page-title').textContent=state.page==='studio'?state.current?.title||'New session':state.page==='providers'?'AI Provider':'System diagnostics';applyAutoDirection($('#page-title'),$('#page-title').textContent);
}
function setPage(page){state.page=page;$$('.view').forEach(el=>el.hidden=el.id!==`view-${page}`);$$('[data-page]').forEach(el=>{el.classList.toggle('active',el.dataset.page===page);if(el.closest('nav'))el.setAttribute('aria-current',el.dataset.page===page?'page':'false');});renderBreadcrumb();closeDrawers();if(page==='providers'){renderProviders();const activeId=state.config.active,activeProfile=state.config.profiles[activeId];selectProvider(activeProfile?baseProviderId(activeId,activeProfile):state.selectedProvider,activeProfile?activeId:null);}if(page==='system')loadSystem().catch(e=>toast(e.message));if(page==='settings')loadSkills();}
$$('[data-page]').forEach(el=>el.onclick=()=>setPage(el.dataset.page));$('.brand').addEventListener('click',e=>{if(e.target.closest('button'))return;e.preventDefault();setPage('studio');});
$('#settings-launch').onclick=()=>setPage(state.page==='settings'?'studio':'settings');$('#settings-theme').onclick=toggleTheme;$('#theme-toggle').onclick=toggleTheme;
$('#settings-providers').onclick=()=>setPage('providers');$('#settings-system').onclick=()=>setPage('system');$('#connection').onclick=()=>setPage('providers');
$$('[data-back-settings]').forEach(button=>button.onclick=()=>setPage('settings'));
function selectableProfiles(){return Object.entries(state.config.profiles||{}).filter(([id,p])=>state.providers[baseProviderId(id,p)]&&p.auth!=='login');}
function selectedComposerProfile(profiles=selectableProfiles()){
  const currentId=state.current?.profileId||state.current?.provider||state.config.active;
  return profiles.find(([id])=>id===currentId)||profiles.find(([id])=>id===state.config.active)||profiles[0]||null;
}
const modelDiscoveryKey=(id,p)=>`${id}|${p?.baseUrl||''}|${p?.provider||''}`;
const discoveredModelIds=id=>state.discoveredModels[id]?.models||[];
const discoveredFreeModelIds=id=>state.discoveredModels[id]?.freeModels||[];
const parseModelList=list=>{
  const seen=new Set(),ids=[];
  for(const m of list||[]){const id=typeof m==='string'?m:m?.id;if(id&&!seen.has(id)){seen.add(id);ids.push(id);}}
  return ids;
};
async function ensureProviderModels(profileId,{force=false}={}){
  const p=state.config.profiles?.[profileId];
  if(!p||p.auth==='login'||baseProviderId(profileId,p)==='autofree')return [];
  const key=modelDiscoveryKey(profileId,p),entry=state.discoveredModels[profileId];
  if(entry&&entry.key===key){
    if(entry.loading)return entry.promise||entry.models||[];
    if(!force&&(entry.models.length||entry.freeModels?.length||Date.now()-(entry.at||0)<60000))return entry.models;
  }
  const models=entry?.key===key&&Array.isArray(entry.models)?entry.models:[];
  const freeModels=entry?.key===key&&Array.isArray(entry.freeModels)?entry.freeModels:[];
  const record={key,loading:true,models,freeModels,freeCount:entry?.freeCount||freeModels.length,totalCount:entry?.totalCount||models.length,freeTier:!!entry?.freeTier,local:!!entry?.local,freeKind:entry?.freeKind||null,error:'',at:entry?.key===key?entry.at||0:0,promise:null};
  state.discoveredModels[profileId]=record;
  const refresh=()=>{const selected=selectedComposerProfile();if(selected&&selected[0]===profileId)renderModelSwitcher();};
  refresh();
  record.promise=api('/api/models',{profileId}).then(res=>{
    const ids=parseModelList(res?.models),freeIds=parseModelList(res?.freeModels);
    if(state.discoveredModels[profileId]===record)Object.assign(record,{
      loading:false,models:ids,freeModels:freeIds,
      freeCount:Number.isFinite(res?.freeCount)?res.freeCount:freeIds.length,
      totalCount:Number.isFinite(res?.totalCount)?res.totalCount:ids.length,
      freeTier:!!res?.freeTier,local:!!res?.local,freeKind:res?.freeKind||null,
      error:'',at:Date.now()
    });
    refresh();return ids;
  }).catch(error=>{
    if(state.discoveredModels[profileId]===record)Object.assign(record,{loading:false,error:error.message||'Could not load models',at:Date.now()});
    refresh();return [];
  });
  return record.promise;
}
function renderModelSwitcher(){
  const providerButton=$('#composer-provider'),providerMenu=$('#composer-provider-menu'),providerLabel=$('#composer-provider-label');
  const modelButton=$('#composer-model'),modelMenu=$('#composer-model-menu'),modelLabel=$('#composer-model-label');
  const profiles=selectableProfiles(),selected=selectedComposerProfile(profiles);
  const [selectedProfileId,selectedP]=selected||[null,null];
  const baseId=selectedP?baseProviderId(selectedProfileId,selectedP):'',isAuto=baseId==='autofree';
  const currentProfileId=state.current?.profileId||state.current?.provider||state.config.active;
  const currentModel=state.current?.model;
  const providerWasOpen=!providerMenu.hidden,providerFocusId=providerMenu.contains(document.activeElement)?document.activeElement?.dataset?.profileId:null;
  let providerOptions='',providerSelectedLabel='',hasProviderSelected=false;
  for(const [id,p] of profiles){
    const isSelected=id===selectedProfileId,label=baseProviderId(id,p)==='autofree'?'Auto:FREE':profileLabel(id,p);
    const count=profileModels(p).length;
    const entry=state.discoveredModels[id],freeCount=entry?.key===modelDiscoveryKey(id,p)?(Number.isFinite(entry.freeCount)?entry.freeCount:entry.freeModels?.length||0):0;
    if(isSelected){providerSelectedLabel=label;hasProviderSelected=true;}
    const meta=freeCount?`${count} saved · ${freeCount} free`:`${count} model${count===1?'':'s'}`;
    providerOptions+=`<button type="button" class="composer-model-option" role="option" aria-selected="${isSelected}" data-profile-id="${escape(id)}" title="${escape(label)}"><span class="composer-model-option-text">${escape(label)}</span><small class="composer-model-option-meta">${escape(meta)}</small><span class="composer-model-check">${icon('check')}</span></button>`;
  }
  providerMenu.innerHTML=profiles.length?providerOptions:'<p class="composer-model-empty">Configure a provider in Settings to choose one here.</p>';
  providerLabel.textContent=profiles.length?(hasProviderSelected?providerSelectedLabel:'Choose a provider'):'Configure a provider';
  const providerDisabled=!profiles.length||state.running||!!state.current?.legacy;
  const providerOpen=providerWasOpen&&!providerDisabled;
  providerButton.disabled=providerDisabled;providerButton.setAttribute('aria-expanded',String(providerOpen));providerMenu.hidden=!providerOpen;
  providerButton.title=state.running?'Stop the active turn before switching providers':state.current?.legacy?'Legacy sessions are read-only':'Choose an AI provider. Its free models are discovered automatically and shown in the model list.';
  $$('.composer-model-option',providerMenu).forEach(option=>option.onclick=()=>{
    closeProviderMenu();
    selectComposerProvider(option.dataset.profileId).catch(error=>toast(error.message));
  });
  if(providerOpen&&providerFocusId)$$('.composer-model-option',providerMenu).find(option=>option.dataset.profileId===providerFocusId)?.focus();
  const modelWasOpen=!modelMenu.hidden,modelFocusValue=modelMenu.contains(document.activeElement)?document.activeElement?.dataset?.modelValue:null;
  const discovery=selectedProfileId?state.discoveredModels[selectedProfileId]:null;
  const savedModels=selectedP?profileModels(selectedP):[];
  const discoveryMatches=!!selectedP&&discovery?.key===modelDiscoveryKey(selectedProfileId,selectedP);
  const discoveredAll=discoveryMatches?discoveredModelIds(selectedProfileId):[];
  const discoveredFree=discoveryMatches?discoveredFreeModelIds(selectedProfileId):[];
  const freeSet=new Set(discoveredFree);
  const isFreeId=id=>freeSet.has(id)||/:free$/i.test(String(id||''));
  const groupLabel=isAuto?'Auto:FREE':(selectedP?profileLabel(selectedProfileId,selectedP):'Models');
  let modelOptions='',modelSelectedLabel='',hasModelSelected=false;
  if(selectedP){
    if(isAuto){
      const isCurrentAuto=selectedProfileId===currentProfileId;
      const text=`Auto:FREE · ${isCurrentAuto&&currentModel&&currentModel!=='auto'?currentModel:'best free model'}`;
      const value=JSON.stringify([selectedProfileId,'auto']);
      if(isCurrentAuto){modelSelectedLabel=text;hasModelSelected=true;}
      modelOptions+=`<div class="composer-model-group" role="group" aria-label="Auto:FREE"><div class="composer-model-group-label"><span>Auto:FREE</span></div><button type="button" class="composer-model-option" role="option" aria-selected="${isCurrentAuto}" data-model-value="${escape(value)}" title="${escape(text)}"><span class="composer-model-option-text">${escape(text)}</span><span class="composer-model-check">${icon('check')}</span></button></div>`;
    }else{
      const current=[selectedProfileId===currentProfileId&&currentModel?currentModel:''].filter(Boolean);
      const freeItems=[...new Set([...discoveredFree,...savedModels.filter(isFreeId),...current.filter(isFreeId)])];
      const freeSetAll=new Set(freeItems);
      const savedItems=[...new Set([...savedModels,...current])].filter(m=>!freeSetAll.has(m));
      const savedSet=new Set([...savedItems,...freeSetAll]);
      const otherItems=[...new Set(discoveredAll)].filter(m=>!savedSet.has(m));
      if(!freeItems.length&&!savedItems.length&&!otherItems.length&&selectedP.model){
        if(isFreeId(selectedP.model))freeItems.push(selectedP.model);else savedItems.push(selectedP.model);
      }
      const refreshButton=`<button type="button" class="composer-model-refresh" data-refresh-models aria-label="Refresh models for ${escape(groupLabel)}" title="Refresh models and free models from this provider">${icon('refresh')}</button>`;
      let refreshUsed=false;
      const groupHeader=(label,count)=>{
        const button=refreshUsed?'':refreshButton;refreshUsed=true;
        return `<div class="composer-model-group-label"><span>${escape(label)}${count?` · ${count}`:''}</span>${button}</div>`;
      };
      const optionHtml=(model,{free=false}={})=>{
        const selectedModel=selectedProfileId===currentProfileId&&(model===currentModel||(!currentModel&&model===selectedP.model));
        const light=baseId==='ollama'?lightFor(model):null,dot=light?`${LIGHT_EMOJI[lightState({state:light.state},light.running)]} `:'';
        const text=model||'Model not selected';
        const value=JSON.stringify([selectedProfileId,model]);
        if(selectedModel){modelSelectedLabel=dot+text;hasModelSelected=true;}
        return `<button type="button" class="composer-model-option" role="option" aria-selected="${selectedModel}" data-model-value="${escape(value)}" title="${escape(free?`${text} · Free`:text)}"><span class="composer-model-option-text">${escape(dot+text)}</span>${free?'<small class="composer-model-option-meta composer-model-free-tag">Free</small>':''}<span class="composer-model-check">${icon('check')}</span></button>`;
      };
      if(freeItems.length){
        modelOptions+=`<div class="composer-model-group" role="group" aria-label="Free models">${groupHeader('Free models',freeItems.length)}${freeItems.map(m=>optionHtml(m,{free:true})).join('')}</div>`;
      }
      if(savedItems.length){
        modelOptions+=`<div class="composer-model-group" role="group" aria-label="Saved models">${groupHeader('Saved models',savedItems.length)}${savedItems.map(m=>optionHtml(m)).join('')}</div>`;
      }
      if(otherItems.length){
        modelOptions+=`<div class="composer-model-group" role="group" aria-label="Other models">${groupHeader('Other models',otherItems.length)}${otherItems.map(m=>optionHtml(m)).join('')}</div>`;
      }
      if(!freeItems.length&&!savedItems.length&&!otherItems.length){
        modelOptions+=`<div class="composer-model-group" role="group" aria-label="${escape(groupLabel)}">${groupHeader(groupLabel,0)}</div>`;
      }
      if(discoveryMatches&&discovery.loading&&!freeItems.length&&!savedItems.length&&!otherItems.length)modelOptions+='<p class="composer-model-empty">Discovering free models…</p>';
      else if(discoveryMatches&&discovery.error&&!discoveredAll.length&&!savedModels.length)modelOptions+=`<p class="composer-model-empty">${escape(discovery.error)}</p>`;
      else if(!freeItems.length&&!savedItems.length&&!otherItems.length)modelOptions+='<p class="composer-model-empty">No models saved for this provider. Press refresh to discover free models.</p>';
      else if(discoveryMatches&&!discovery.loading&&!discovery.error&&!freeItems.length){
        modelOptions+=`<p class="composer-model-empty">${discovery.freeTier||discovery.local?'No free chat models were found for this provider.':'No free models were found for this provider.'}</p>`;
      }
    }
  }
  modelMenu.innerHTML=profiles.length?(selectedP?modelOptions:'<p class="composer-model-empty">Choose a provider first.</p>'):'<p class="composer-model-empty">Configure a provider in Settings to choose a model here.</p>';
  modelLabel.textContent=profiles.length&&selectedP?(hasModelSelected?modelSelectedLabel:isAuto?'best free model':(currentModel&&selectedProfileId===currentProfileId?currentModel:selectedP.model||'Choose a model')):'Configure a model';
  const modelDisabled=!profiles.length||!selectedP||state.running||!!state.current?.legacy;
  const modelOpen=modelWasOpen&&!modelDisabled;
  modelButton.disabled=modelDisabled;modelButton.setAttribute('aria-expanded',String(modelOpen));modelMenu.hidden=!modelOpen;
  modelButton.title=state.running?'Stop the active turn before switching models':state.current?.legacy?'Legacy sessions are read-only':'Switching keeps this chat and continues it on the chosen model. Free models are discovered automatically.';
  $$('.composer-model-option',modelMenu).forEach(option=>option.onclick=()=>{
    closeModelMenu(true);
    let profileId='',model='';
    try{[profileId,model]=JSON.parse(option.dataset.modelValue||'[]');}catch{return;}
    switchComposerModel(profileId,model);
  });
  const refreshButton=$('[data-refresh-models]',modelMenu);
  if(refreshButton)refreshButton.onclick=e=>{e.stopPropagation();if(selectedProfileId)ensureProviderModels(selectedProfileId,{force:true});};
  if(modelOpen&&modelFocusValue)$$('.composer-model-option',modelMenu).find(option=>option.dataset.modelValue===modelFocusValue)?.focus();
}
function closeProviderMenu(focus=false){const menu=$('#composer-provider-menu');if(!menu)return;menu.hidden=true;$('#composer-provider').setAttribute('aria-expanded','false');if(focus)$('#composer-provider').focus();}
function openProviderMenu(){
  const button=$('#composer-provider'),menu=$('#composer-provider-menu');if(button.disabled)return;
  closeModelMenu();
  menu.hidden=false;button.setAttribute('aria-expanded','true');
  const selected=selectedComposerProfile();
  if(selected)ensureProviderModels(selected[0]);
  (menu.querySelector('.composer-model-option[aria-selected="true"]')||menu.querySelector('.composer-model-option'))?.focus();
}
function closeModelMenu(focus=false){const menu=$('#composer-model-menu');if(!menu)return;menu.hidden=true;$('#composer-model').setAttribute('aria-expanded','false');if(focus)$('#composer-model').focus();}
function openModelMenu(){
  const button=$('#composer-model'),menu=$('#composer-model-menu');if(button.disabled)return;
  closeProviderMenu();
  menu.hidden=false;button.setAttribute('aria-expanded','true');
  const selected=selectedComposerProfile();
  if(selected)ensureProviderModels(selected[0]);
  (menu.querySelector('.composer-model-option[aria-selected="true"]')||menu.querySelector('.composer-model-option'))?.focus();
}
async function selectComposerProvider(profileId){
  const p=state.config.profiles?.[profileId];if(!p)return;
  const currentProfileId=state.current?.profileId||state.current?.provider||state.config.active;
  if(profileId!==currentProfileId){
    const isAuto=baseProviderId(profileId,p)==='autofree',models=profileModels(p);
    const targetModel=isAuto?(p.model||'auto'):(p.model||models[0]||'');
    const ok=await switchComposerModel(profileId,targetModel);
    if(!ok)return;
  }
  ensureProviderModels(profileId);
  const modelButton=$('#composer-model');
  if(modelButton&&!modelButton.disabled)openModelMenu();
}
function bindPickerKeyboard(menu,button){
  menu.onkeydown=e=>{
    const options=$$('.composer-model-option',menu),i=options.indexOf(document.activeElement);
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const next=options[e.key==='Home'?0:e.key==='End'?options.length-1:(i+(e.key==='ArrowDown'?1:options.length-1))%options.length];next?.focus();}
  };
  menu.addEventListener('focusout',e=>{if(!e.currentTarget.parentElement.contains(e.relatedTarget)){menu.hidden=true;button.setAttribute('aria-expanded','false');}});
}
$('#composer-provider').onclick=()=>$('#composer-provider-menu').hidden?openProviderMenu():closeProviderMenu(true);
$('#composer-provider').onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();openProviderMenu();}};
$('#composer-model').onclick=()=>$('#composer-model-menu').hidden?openModelMenu():closeModelMenu(true);
$('#composer-model').onkeydown=e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();openModelMenu();}};
document.addEventListener('click',e=>{if(!e.target.closest('.composer-provider-control'))closeProviderMenu();if(!e.target.closest('.composer-model-control'))closeModelMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('#composer-provider-menu').hidden){e.preventDefault();closeProviderMenu(true);}else if(!$('#composer-model-menu').hidden){e.preventDefault();closeModelMenu(true);}}});
bindPickerKeyboard($('#composer-provider-menu'),$('#composer-provider'));
bindPickerKeyboard($('#composer-model-menu'),$('#composer-model'));
const tokenCount=value=>{const n=Number(value);if(!Number.isFinite(n))return '—';if(n>=1000000)return `${(n/1000000).toFixed(n>=10000000?0:1)}m`;if(n>=1000)return `${Math.round(n/1000)}k`;return String(Math.round(n));};
function renderContextMeter(usage=state.current?.usage){
  const context=state.current||profile()||{},used=Number(usage?.input_tokens),limit=Number(context.contextWindow),meter=$('#context-meter');
  const knownUsed=Number.isFinite(used)&&used>=0,knownLimit=Number.isFinite(limit)&&limit>0,ratio=knownUsed&&knownLimit?used/limit:0;
  meter.hidden=!state.current||!knownUsed||used<=0;
  meter.textContent=`Context ${knownUsed?tokenCount(used):'—'} / ${knownLimit?tokenCount(limit):'?'}`;meter.classList.toggle('warning',ratio>=.8&&ratio<1);meter.classList.toggle('danger',ratio>=1);
  meter.title=knownLimit?`Latest request used ${knownUsed?used.toLocaleString():'an unknown number of'} of ${limit.toLocaleString()} configured context tokens${knownUsed?` (${Math.round(ratio*100)}%)`:''}.`:'The provider did not report this model’s context window. Set it in provider settings.';
}
function updateHeader(){
  const p=profile(),context=state.current||p;
  const ctxProfileId=state.current?.profileId||state.current?.provider||state.config.active;
  const ctxProfile=state.config.profiles[ctxProfileId]||context;
  const baseId=baseProviderId(ctxProfileId,ctxProfile);
  const provider=state.providers[baseId]?.name||baseId;
  const providerLabel=ctxProfile?.name&&ctxProfile.name!==provider?`${provider} · ${ctxProfile.name}`:provider;
  $('#connection').innerHTML=`<span class="status-dot ${context?'':'pending'}"></span>${context?`${escape(providerLabel||context.provider)} · ${escape(context.model||'Model not selected')}`:'Choose an AI provider and model'}`;
  $('#settings-connection-summary').textContent=context?`${providerLabel||context.provider} · ${context.model||'Model not selected'}`:'No AI provider selected';
  $('#setup-nudge').hidden=!!p;$('#workspace-name').textContent=state.projectless?'No project':projectDisplayName(state.workspace);applyAutoDirection($('#workspace-name'),$('#workspace-name').textContent);$('#composer-workspace').title=state.projectless?'Choose a project folder':state.workspace;renderBreadcrumb();
  $('#detail-workspace').textContent=state.projectless?'No project':projectDisplayName(state.current?.workspace||state.workspace);applyAutoDirection($('#detail-workspace'),$('#detail-workspace').textContent);$('#detail-workspace').title=state.projectless?'Projectless agent conversation':state.current?.workspace||state.workspace;
  $('#detail-provider').textContent=providerLabel||'—';$('#detail-model').textContent=context?.model||'—';
  const hasSession=!!state.current&&!state.current.legacy;
  $('#favorite-session').hidden=!hasSession;$('#rename-session').hidden=!hasSession;
  if(hasSession){const fav=!!state.current.favorite;$('#favorite-session-icon').innerHTML=icon(fav?'star-filled':'star');$('#favorite-session').classList.toggle('active',fav);$('#favorite-session').setAttribute('aria-label',fav?'Remove from favorites':'Add to favorites');$('#favorite-session').title=fav?'Remove from favorites':'Add to favorites';}
  const mode=state.running?state.activePermissionMode:state.permissionMode,danger=mode==='bypassPermissions';
  $('#detail-permissions').textContent=permissionNames[mode];$('#permission-label').textContent=permissionNames[state.permissionMode];$('#permission-picker').classList.toggle('danger',state.permissionMode==='bypassPermissions');
  $('#permission-picker>span:first-child').innerHTML=icon(state.permissionMode==='bypassPermissions'?'zap':'shield');
  $$('[data-permission]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.permission===state.permissionMode)));
  $('.composer-foot>span:first-child').innerHTML=icon(danger?'zap':'shield')+(state.running&&mode!==state.permissionMode?`Current turn: ${permissionNames[mode]}. Next: ${permissionNames[state.permissionMode]}.`:danger?'Turbo mode. Actions run without approval.':mode==='acceptEdits'?'File edits allowed. Other permission checks remain on.':'You stay in control. Approvals are on.');
  $('#settings-version').textContent=displayRuntimeVersion(state.runtime.version)||'Not installed';$('#health-runtime').textContent=state.runtime.installed?'Ready':'Not installed';renderModelSwitcher();renderContextMeter();syncThinkingControls();renderDataManagerSummary();
}
$('#favorite-session').onclick=()=>{if(state.current&&!state.current.legacy)toggleFavorite(state.current.id);};
$('#rename-session').onclick=()=>{if(state.current&&!state.current.legacy)renameSession(state.current.id);};
function renderSessions(){
  const search=$('#session-search').value.toLowerCase(),all=[...state.sessions,...state.legacy];
  const sessions=all.filter(s=>s.title.toLowerCase().includes(search));$('#session-count').textContent=state.sessions.length;
  const age=value=>{const seconds=Math.max(0,(Date.now()-new Date(value||0))/1000);return seconds<60?'now':seconds<3600?`${Math.floor(seconds/60)}m`:seconds<86400?`${Math.floor(seconds/3600)}h`:seconds<604800?`${Math.floor(seconds/86400)}d`:`${Math.floor(seconds/604800)}w`;};
  const byId=new Map(all.map(s=>[s.id,s])),childrenOf=new Map();
  for(const s of all){if(s.parentId&&byId.has(s.parentId)){if(!childrenOf.has(s.parentId))childrenOf.set(s.parentId,[]);childrenOf.get(s.parentId).push(s);}}
  const directMatch=new Set(search?all.filter(s=>s.title.toLowerCase().includes(search)).map(s=>s.id):all.map(s=>s.id));
  const visible=new Set(directMatch);
  if(search){
    for(const id of [...directMatch]){let p=byId.get(id)?.parentId;while(p&&byId.has(p)){visible.add(p);p=byId.get(p).parentId;}}
    const addDescendants=id=>{for(const c of childrenOf.get(id)||[]){if(!visible.has(c.id)){visible.add(c.id);addDescendants(c.id);}}};
    for(const id of [...directMatch])addDescendants(id);
  }
  const actions=s=>s.legacy?'':`<div class="session-actions"><button type="button" class="icon-btn star-btn ${s.favorite?'active':''}" data-favorite="${escape(s.id)}" aria-label="${s.favorite?'Remove from favorites':'Add to favorites'}" title="${s.favorite?'Remove from favorites':'Add to favorites'}">${icon(s.favorite?'star-filled':'star')}</button><button type="button" class="icon-btn" data-add-sub="${escape(s.id)}" aria-label="New sub-conversation" title="New sub-conversation">${icon('folder-plus')}</button><button type="button" class="icon-btn" data-rename="${escape(s.id)}" aria-label="Rename ${escape(s.title)}" title="Rename session">${icon('edit')}</button>${!s.nativeConversation?`<button type="button" class="icon-btn delete-session" data-delete="${escape(s.id)}" aria-label="Delete ${escape(s.title)}" title="Delete session">${icon('trash')}</button>`:''}</div>`;
  const simpleRow=s=>`<div class="session-row ${state.current?.id===s.id?'current':''} ${s.favorite?'favorite':''}"><button class="session-select" data-session="${escape(s.id)}" ${s.legacy?'data-legacy="true"':''} title="${escape(s.title)}"><span ${dirAttrs(s.title)}>${escape(s.title)}</span><time>${age(s.updated||s.created)}</time></button>${actions(s)}</div>`;
  const renderNode=(s,depth=0)=>{
    if(search&&!visible.has(s.id))return '';
    const children=(childrenOf.get(s.id)||[]).filter(c=>!search||visible.has(c.id));
    const expanded=!!search||!state.collapsedFolders.has(s.id);
    const rowClass=`session-row ${state.current?.id===s.id?'current':''} ${s.favorite?'favorite':''}`;
    if(children.length){
      return `<div class="session-folder" data-folder="${escape(s.id)}" style="--depth:${depth}"><div class="${rowClass} folder-row"><button type="button" class="folder-toggle" data-folder-toggle="${escape(s.id)}" aria-expanded="${expanded}" aria-label="${expanded?'Collapse':'Expand'} ${escape(s.title)}" title="${expanded?'Collapse':'Expand'} sub-conversations">${icon('chevron')}</button><button class="session-select folder-select" data-session="${escape(s.id)}" title="${escape(s.title)}"><span class="session-folder-icon">${icon('folder')}</span><span class="session-title" ${dirAttrs(s.title)}>${escape(s.title)}</span><span class="folder-count">${children.length}</span><time>${age(s.updated||s.created)}</time></button>${actions(s)}</div><div class="session-folder-children" ${expanded?'':'hidden'}>${children.map(c=>renderNode(c,depth+1)).join('')}</div></div>`;
    }
    return `<div class="${rowClass}" style="--depth:${depth}"><button class="session-select" data-session="${escape(s.id)}" ${s.legacy?'data-legacy="true"':''} title="${escape(s.title)}"><span ${dirAttrs(s.title)}>${escape(s.title)}</span><time>${age(s.updated||s.created)}</time></button>${actions(s)}</div>`;
  };
  const rootsOf=items=>items.filter(s=>!s.parentId||!byId.has(s.parentId));
  const favorites=all.filter(s=>s.favorite&&!s.legacy&&(!search||s.title.toLowerCase().includes(search)));
  const recent=sessions.filter(s=>s.projectless||s.legacy),projects=new Map();for(const s of sessions.filter(s=>!s.projectless&&!s.legacy)){const key=s.workspace||'Unknown project';if(!projects.has(key))projects.set(key,[]);projects.get(key).push(s);}
  let html='';
  if(favorites.length)html+=`<section class="sidebar-group favorites-group"><div class="sidebar-group-title"><span>Favorites</span><span>${favorites.length}</span></div>${favorites.map(simpleRow).join('')}</section>`;
  for(const [workspace,items] of projects){
    const expanded=!!search||state.expandedProjects.has(workspace);
    const displayName=projectDisplayName(workspace);
    html+=`<section class="sidebar-group project-group ${expanded?'expanded':'collapsed'}"><div class="project-row"><button type="button" class="project-heading" data-project-toggle="${escape(workspace)}" aria-expanded="${expanded}" title="${expanded?'Collapse':'Expand'} ${escape(displayName)}">${icon('folder')}<strong ${dirAttrs(displayName)}>${escape(displayName)}</strong><span class="project-count">${items.length}</span><span class="project-chevron">${icon('chevron')}</span></button><div class="project-actions"><button type="button" class="project-action" data-project-new="${escape(workspace)}" aria-label="New chat in ${escape(displayName)}" title="New chat in this project">${icon('plus')}</button><button type="button" class="project-action" data-project-menu="${escape(workspace)}" aria-label="Project options for ${escape(displayName)}" title="Project options">${icon('more')}</button></div></div><div class="project-conversations" ${expanded?'':'hidden'}>${rootsOf(items).map(s=>renderNode(s)).join('')}</div></section>`;
  }
  if(recent.length)html+=`<section class="sidebar-group conversations-group"><div class="sidebar-group-title"><span>Conversations</span><span>${recent.length}</span></div>${rootsOf(recent).map(s=>renderNode(s)).join('')}</section>`;
  $('#session-list').innerHTML=html||`<p class="sidebar-empty">${search?'No matching conversations.':'Start a normal chat or open a project folder.'}</p>`;
  $$('[data-session]').forEach(b=>b.onclick=()=>loadSession(b.dataset.session,!!b.dataset.legacy).catch(e=>toast(e.message)));
  $$('[data-project-toggle]').forEach(b=>b.onclick=()=>{const workspace=b.dataset.projectToggle;if(state.expandedProjects.has(workspace))state.expandedProjects.delete(workspace);else state.expandedProjects.add(workspace);renderSessions();});
  $$('[data-folder-toggle]').forEach(b=>b.onclick=()=>{const id=b.dataset.folderToggle;if(state.collapsedFolders.has(id))state.collapsedFolders.delete(id);else state.collapsedFolders.add(id);renderSessions();});
  $$('[data-favorite]').forEach(b=>b.onclick=()=>toggleFavorite(b.dataset.favorite));
  $$('[data-add-sub]').forEach(b=>b.onclick=()=>addSubConversation(b.dataset.addSub));
  $$('[data-rename]').forEach(b=>b.onclick=()=>renameSession(b.dataset.rename));
  $$('[data-delete]').forEach(b=>b.onclick=async()=>{if(!await confirmAction('Delete session?','This removes its dashboard transcript. Runtime session files are retained.','Delete'))return;try{await api(`/api/sessions/${b.dataset.delete}`,null,'DELETE');if(state.current?.id===b.dataset.delete)resetSession();state.queuedMessages=state.queuedMessages.filter(q=>q.sessionId!==b.dataset.delete);renderQueuedMessages();await refreshSessions();}catch(e){toast(e.message);}});
  $$('[data-project-new]').forEach(b=>b.onclick=e=>{e.stopPropagation();newSessionInProject(b.dataset.projectNew);});
  $$('[data-project-menu]').forEach(b=>b.onclick=e=>{e.stopPropagation();openProjectMenu(b.dataset.projectMenu,b);});
}
async function toggleFavorite(id){
  const s=state.sessions.find(x=>x.id===id)||state.current;if(!s||s.legacy)return;
  try{const updated=await api(`/api/sessions/${id}/favorite`,{favorite:!s.favorite});Object.assign(s,{favorite:updated.favorite});if(state.current?.id===id)state.current.favorite=updated.favorite;updateHeader();renderSessions();toast(updated.favorite?'Added to favorites.':'Removed from favorites.');}
  catch(e){toast(e.message);}
}
async function renameSession(id){
  const s=state.sessions.find(x=>x.id===id)||state.current;if(!s)return;
  const title=await dialog({title:'Rename session',html:`<label for="session-title-input">Session title<input id="session-title-input" dir="auto" required maxlength="200" value="${escape(s.title)}" autocomplete="off"></label>`,confirm:'Save name',value:()=>{const v=$('#session-title-input').value.trim();return v||false;}});
  if(!title)return;
  try{const updated=await api(`/api/sessions/${id}/rename`,{title});Object.assign(s,{title:updated.title});if(state.current?.id===id){state.current.title=updated.title;updateHeader();if(state.page==='studio'){$('#page-title').textContent=updated.title;applyAutoDirection($('#page-title'),updated.title);}}renderSessions();toast('Session renamed.');}
  catch(e){toast(e.message);}
}
async function addSubConversation(parentId){
  try{const session=await api('/api/sessions',{parentId,trusted:true});state.collapsedFolders.delete(parentId);await refreshSessions();await loadSession(session.id);toast('Sub-conversation created.');}
  catch(e){toast(e.message);}
}
async function newSessionInProject(workspace){
  try{
    const session=await api('/api/sessions',{workspace,projectless:false,trusted:true});
    state.expandedProjects.add(workspace);state.workspace=workspace;state.projectless=false;
    await refreshSessions();await loadSession(session.id);setPage('studio');
    toast(`New chat in ${projectDisplayName(workspace)}. The current session keeps running.`);
    $('#prompt')?.focus();
  }catch(e){toast(e.message);}
}
function closeProjectMenu(){const menu=$('#project-menu');if(!menu)return;menu.hidden=true;menu.replaceChildren();}
function openProjectMenu(workspace,anchor){
  const menu=$('#project-menu');if(!menu)return;
  const count=state.sessions.filter(s=>!s.projectless&&!s.legacy&&s.workspace===workspace).length;
  menu.innerHTML=`<button type="button" class="project-menu-item" role="menuitem" data-project-action="copy">${icon('copy')}<span>Copy Project Name</span></button><button type="button" class="project-menu-item" role="menuitem" data-project-action="settings">${icon('settings')}<span>Project Settings</span></button><button type="button" class="project-menu-item" role="menuitem" data-project-action="reveal">${icon('folder')}<span>Show in File Manager</span></button><div class="project-menu-sep" role="separator"></div><button type="button" class="project-menu-item danger" role="menuitem" data-project-action="delete">${icon('trash')}<span>Delete Project</span></button>`;
  menu.hidden=false;
  const rect=anchor.getBoundingClientRect(),width=menu.offsetWidth||220,height=menu.offsetHeight||190;
  menu.style.left=`${Math.max(8,Math.min(innerWidth-width-8,rect.left))}px`;
  menu.style.top=`${Math.max(8,Math.min(innerHeight-height-8,rect.bottom+6))}px`;
  const run=async action=>{
    closeProjectMenu();
    const displayName=projectDisplayName(workspace);
    if(action==='copy'){
      try{await navigator.clipboard.writeText(displayName);toast(`Copied “${displayName}”.`);}catch{toast('Clipboard unavailable.');}
    }else if(action==='settings'){
      const saved=await dialog({title:'Project settings',html:`<p><strong ${dirAttrs(displayName)}>${escape(displayName)}</strong></p><p class="muted" ${dirAttrs(workspace)}>${escape(workspace)}</p><p>${count} conversation${count===1?'':'s'} in this project.</p><label for="project-name-input">Display name <span class="muted">(optional)</span><input id="project-name-input" dir="auto" maxlength="80" value="${escape(state.projectSettings[workspace]?.name||'')}" placeholder="${escape(shortPath(workspace))}" autocomplete="off"></label><p class="muted">Leave blank to use the folder name. Project files on disk are never changed.</p>`,confirm:'Save settings',cancel:'Close',value:()=>$('#project-name-input').value});
      if(saved===null||saved===undefined)return;
      try{
        const result=await api('/api/projects/settings',{workspace,name:String(saved)});
        state.projectSettings=result.settings||{};
        renderSessions();updateHeader();renderBreadcrumb();toast('Project settings saved.');
      }catch(e){toast(e.message);}
    }else if(action==='reveal'){
      try{await api('/api/workspace/reveal',{workspace});toast('Opened the project folder.');}catch(e){toast(e.message);}
    }else if(action==='delete'){
      const ok=await dialog({title:'Delete project?',html:`<p>Remove <strong ${dirAttrs(displayName)}>${escape(displayName)}</strong> and its ${count} conversation${count===1?'':'s'} from Snok Code AI?</p><p class="muted">Your project files on disk are kept. Active turns in this project will be stopped.</p>`,confirm:'Delete project'});
      if(!ok)return;
      try{
        const result=await api('/api/projects/delete',{workspace});
        const currentWasInProject=state.current&&!state.current.legacy&&!state.current.projectless&&state.current.workspace===workspace;
        if(currentWasInProject)resetSession();
        state.expandedProjects.delete(workspace);await refreshSessions();
        toast(`Project removed (${result.deleted} conversation${result.deleted===1?'':'s'}). Files on disk were kept.`);
      }catch(e){toast(e.message);}
    }
  };
  $$('[data-project-action]',menu).forEach(b=>b.onclick=()=>run(b.dataset.projectAction));
}
document.addEventListener('click',e=>{if(!e.target.closest('#project-menu')&&!e.target.closest('[data-project-menu]'))closeProjectMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#project-menu').hidden)closeProjectMenu();});
async function refreshSessions(){const data=await api('/api/sessions');state.sessions=data.sessions;state.legacy=data.legacy;const latest=state.sessions.find(s=>s.id===state.current?.id);if(latest){Object.assign(state.current,latest);if(state.page==='studio'){const title=latest.title||'New session';$('#page-title').textContent=title;applyAutoDirection($('#page-title'),title);}updateHeader();}renderSessions();}
$('#session-search').oninput=()=>{applyAutoDirection($('#session-search'),$('#session-search').value);renderSessions();};
function detachRunStream(){state.requestController?.abort();state.requestController=null;}
function resetSession(){detachRunStream();if($('#media-dialog')?.open)closeMediaViewer();state.current=null;revokeAllAttachmentUrls();state.attachments=[];dragDepth=0;const overlay=$('#drop-overlay');if(overlay)overlay.hidden=true;$('#composer')?.classList.remove('dragging');renderAttachments();state.running=false;state.followOutput=true;state.durationNote=null;state.canResume=false;state.warning=null;const warningPanel=$('#capability-warning');if(warningPanel)warningPanel.hidden=true;$('#composer')?.classList.remove('has-warning');closeSlashMenu();state.tools.clear();state.thinking.clear();state.seenEvents.clear();requests.clear();state.streaming=null;clearWaiting();$('#transcript').replaceChildren();refreshMessageNav();hideMessageNavTip();renderQueuedMessages();$('#welcome').hidden=false;$('#activity-list').innerHTML=`<div class="activity-empty"><div class="activity-empty-icon">${icon('activity')}</div><strong>A clear view of every step</strong><p>Tool calls and results appear here.<br>Answer requests in your composer.</p></div>`;$('#activity-count').textContent='0';$('#usage-details').replaceChildren();$('#prompt').disabled=false;setRunStatus('idle');updateHeader();renderSessions();}
async function newSession(){state.projectless=true;resetSession();setPage('studio');$('#prompt').focus();}
$('#new-session').onclick=newSession;
async function chooseWorkspace(){
  const apply=async selected=>{
    const currentWorkspace=state.current?.workspace||state.workspace;
    if(selected===currentWorkspace){toast(`This chat is already working in ${shortPath(currentWorkspace)}.`);return currentWorkspace;}
    if(state.current){
      const startNew=await dialog({title:'Start a new chat for this folder?',html:`<p>This chat stays connected to <strong>${escape(shortPath(currentWorkspace))}</strong>. To work in <strong>${escape(shortPath(selected))}</strong>, start a new chat.</p>`,confirm:'Start new chat',cancel:'Continue in current workspace'});
      if(!startNew){toast(`Continuing in ${shortPath(currentWorkspace)}.`);return null;}
    }
    state.workspace=selected;state.projectless=false;resetSession();setPage('studio');toast(`Opened ${shortPath(state.workspace)} in a new chat.`);return state.workspace;
  };
  try{
    const result=await api('/api/workspace/pick',{initial:state.workspace});
    if(result.cancelled)return null;
    return apply(result.workspace);
  }catch(error){
    const result=await dialog({title:'Enter a workspace path',html:`<p>${escape(error.message)}</p><p>The agent can read files and request changes in this directory. Only select a project you trust.</p><label for="workspace-input">Absolute directory path<input id="workspace-input" required value="${escape(state.workspace)}" autocomplete="off"></label>`,confirm:'Use workspace',value:()=>$('#workspace-input').value.trim()||false});
    return result?apply(result):null;
  }
}
$('#workspace-picker').onclick=()=>state.page==='studio'?chooseWorkspace():state.page==='settings'?setPage('studio'):setPage('settings');$('#composer-workspace').onclick=chooseWorkspace;
async function switchComposerModel(profileId,model){
  if(!profileId)return false;
  const currentProfileId=state.current?.profileId||state.current?.provider||state.config.active;
  const currentModel=state.current?.model||state.config.profiles[state.config.active]?.model;
  const isAuto=baseProviderId(profileId,state.config.profiles[profileId])==='autofree';
  if(profileId===currentProfileId&&(isAuto||!model||model===currentModel)){$('#prompt').focus();return true;}
  try{
    const kept=await switchChatProvider(profileId,model);
    const p=state.config.profiles[profileId]||{},label=profileLabel(profileId,p);
    const shown=kept?state.current.model:(model||p.model);
    toast(kept?`This chat now uses ${label} · ${shown}. History kept.`:`New chat will use ${label} · ${shown}.`);$('#prompt').focus();return true;
  }catch(error){renderModelSwitcher();toast(error.message);return false;}
}
$('#open-folder').onclick=chooseWorkspace;
async function ensureSession(){
  if(state.current)return true;
  if(!profile()){setPage('providers');toast('Connect a provider to start a session.');return false;}
  if(profile().auth==='login'){setPage('providers');toast('Use an API credential for the dashboard, or launch account login in the terminal.');return false;}
  state.current=await api('/api/sessions',{workspace:state.workspace,projectless:state.projectless,trusted:true});updateHeader();await refreshSessions();return true;
}
function renderMessageBody(body,text){
  applyAutoDirection(body,text);
  body.innerHTML=DOMPurify.sanitize(marked.parse(text||''),{FORBID_TAGS:['style','iframe','form','input','button'],FORBID_ATTR:['style'],ALLOW_DATA_ATTR:false});
  body.querySelectorAll('a').forEach(a=>{if(!/^https?:\/\//i.test(a.getAttribute('href')||''))a.removeAttribute('href');else{a.target='_blank';a.rel='noopener noreferrer';}});
  body.querySelectorAll('img').forEach(img=>{if(!/^data:image\/(png|jpeg|gif|webp);base64,/.test(img.getAttribute('src')||''))img.remove();});
  body.querySelectorAll('pre, code').forEach(el=>el.setAttribute('dir','ltr'));
  body.querySelectorAll('pre code').forEach(code=>{
    if(code.textContent.length<100000)try{hljs.highlightElement(code);}catch{}
    const label=document.createElement('span');label.className='code-label';label.textContent=[...code.classList].find(c=>c.startsWith('language-'))?.slice(9)||'code';
    const copy=document.createElement('button');copy.type='button';copy.className='copy-code';copy.innerHTML=icon('copy')+'Copy';copy.setAttribute('aria-label','Copy code');copy.onclick=()=>navigator.clipboard.writeText(code.textContent).then(()=>toast('Code copied.')).catch(()=>toast('Clipboard unavailable. Select the code to copy.'));
    code.parentElement.prepend(label,copy);
  });
}
function continuesAssistantTurn(){
  for(const node of [...$('#transcript').children].reverse()){
    if(node.matches?.('.message.user'))return false;
    if(node.matches?.('.message.assistant:not(.model-waiting)'))return true;
  }
  return false;
}
function normalizeAssistantHeaders(){
  let headerShown=false;
  for(const node of $('#transcript').children){
    if(node.matches?.('.message.user')){headerShown=false;continue;}
    if(!node.matches?.('.message.assistant:not(.model-waiting)'))continue;
    const continuation=headerShown;
    node.classList.toggle('assistant-continuation',continuation);
    const header=node.querySelector('.message-header');if(header)header.hidden=continuation;
    headerShown=true;
  }
}
function addMessage(role,text,streaming=false,id,attachments=[],userIndex){
  const continuation=role==='assistant'&&continuesAssistantTurn();
  const ordinal=role==='user'?(Number.isInteger(userIndex)?userIndex:$$('.message.user',$('#transcript')).length):null;
  const el=document.createElement('article');el.className=`message ${role}${streaming?' streaming':''}${continuation?' assistant-continuation':''}`;
  if(id)el.dataset.messageId=id;
  if(role==='user'){el.dataset.userIndex=String(ordinal);el.dataset.rawText=text;}
  el.innerHTML=`<div class="message-header"${continuation?' hidden':''}><span class="avatar">${role==='user'?'Y':icon('spark')}</span>${role==='user'?'You':'Agent'}${streaming?'<span class="muted">· working</span>':''}</div><div class="message-body"></div>`;
  const body=el.querySelector('.message-body');if(streaming||role==='user'){body.textContent=text;applyAutoDirection(body,text);if(role==='user')body.style.whiteSpace='pre-wrap';}else{
    renderMessageBody(body,text);
  }
  if(attachments.length){
    const files=document.createElement('div');files.className='message-attachments';
    files.innerHTML=attachments.map(file=>{
      const src=attachmentUrl(state.current?.id,file.id),image=isImageType(file.type,file.name),video=isVideoType(file.type,file.name);
      const preview=image?`<img src="${src}" alt="">`:video?`<video src="${src}" muted preload="metadata"></video>`:`<span class="attachment-file-icon">${icon('file')}</span>`;
      return `<button type="button" class="attachment-thumb ${image?'image':video?'video':'file'}" data-attachment-id="${escape(file.id)}" data-attachment-name="${escape(file.name)}" data-attachment-type="${escape(file.type||'')}" data-attachment-size="${Number(file.size)||0}" title="Open ${escape(file.name)}">${preview}<span class="attachment-thumb-copy"><span ${dirAttrs(file.name)}>${escape(file.name)}</span><small>${formatBytes(file.size)}</small></span></button>`;
    }).join('');
    files.setAttribute('dir','ltr');
    files.querySelectorAll('.attachment-thumb').forEach(button=>button.onclick=()=>openMediaViewer({src:attachmentUrl(state.current?.id,button.dataset.attachmentId),name:button.dataset.attachmentName,type:button.dataset.attachmentType,size:Number(button.dataset.attachmentSize)||0,sessionId:state.current?.id,attachmentId:button.dataset.attachmentId}));
    body.append(files);
  }
  if(role==='user'&&!streaming){
    const actions=document.createElement('div');actions.className='message-actions';
    actions.innerHTML=`<button type="button" class="message-action" data-action="copy" aria-label="Copy message">${icon('copy')}<span>Copy</span></button><button type="button" class="message-action" data-action="edit" aria-label="Edit message">${icon('edit')}<span>Edit</span></button>`;
    actions.querySelector('[data-action="copy"]').onclick=()=>navigator.clipboard.writeText(el.dataset.rawText||text).then(()=>toast('Message copied.')).catch(()=>toast('Clipboard unavailable.'));
    actions.querySelector('[data-action="edit"]').onclick=()=>startEditUserMessage(el);
    el.append(actions);
  }
  $('#transcript').append(el);
  normalizeAssistantHeaders();$('#welcome').hidden=true;scrollConversation();if(role==='user')refreshMessageNav();return el;
}
function startEditUserMessage(el){
  if(!state.current||state.current.legacy||state.running){toast(state.running?'Stop the agent before editing a message.':'This message cannot be edited.');return;}
  if(el.classList.contains('editing'))return;
  const body=el.querySelector('.message-body'),actions=el.querySelector('.message-actions'),original=el.dataset.rawText||body.textContent;
  el.classList.add('editing');body.hidden=true;if(actions)actions.hidden=true;
  const editor=document.createElement('div');editor.className='message-edit';
  editor.innerHTML=`<textarea class="message-edit-input" dir="auto" rows="3" aria-label="Edit message"></textarea><div class="message-edit-actions"><button type="button" class="primary" data-edit-save>Save &amp; resend</button><button type="button" class="secondary" data-edit-cancel>Cancel</button></div>`;
  const input=editor.querySelector('.message-edit-input');input.value=original;applyAutoDirection(input,original);input.addEventListener('input',()=>applyAutoDirection(input,input.value));
  const close=()=>{editor.remove();el.classList.remove('editing');body.hidden=false;if(actions)actions.hidden=false;};
  const save=async()=>{
    const value=input.value.trim();if(!value){toast('Write a message before saving.');input.focus();return;}
    const saveBtn=editor.querySelector('[data-edit-save]'),cancelBtn=editor.querySelector('[data-edit-cancel]');
    if(!state.current||!el.isConnected)return;
    if(state.running){toast('Stop the agent before editing a message.');return;}
    saveBtn.disabled=true;cancelBtn.disabled=true;
    try{
      const id=state.current.id;
      const updated=await api(`/api/sessions/${id}/edit-message`,{userIndex:Number(el.dataset.userIndex),text:value});
      close();
      let next=el.nextElementSibling;while(next){const remove=next;next=next.nextElementSibling;remove.remove();}
      el.dataset.rawText=value;body.textContent=value;applyAutoDirection(body,value);body.style.whiteSpace='pre-wrap';refreshMessageNav();
      state.tools.clear();state.thinking.clear();state.seenEvents.clear();state.streaming=null;state.durationNote=null;state.canResume=false;hideCapabilityWarning();
      state.lastRunDurationMs=Number(updated.durationMs)||0;
      Object.assign(state.current,updated);updateUsage(updated.usage,updated.costUSD);updateHeader();if(state.page==='studio'){$('#page-title').textContent=state.current.title||'New session';applyAutoDirection($('#page-title'),state.current.title||'New session');}renderSessions();
      state.activePermissionMode=state.permissionMode;state.activeThinking=state.thinkingEnabled;state.activeEffort=state.effort;
      await consumeRun(`/api/sessions/${id}/run`,{prompt:value,skipUserMessage:true,permissionMode:state.permissionMode,thinking:state.thinkingEnabled,effort:state.effort,...(state.permissionMode==='bypassPermissions'?{confirmation:'TURBO'}:{})},id);
    }catch(e){toast(e.message);saveBtn.disabled=false;cancelBtn.disabled=false;}
  };
  editor.querySelector('[data-edit-save]').onclick=save;
  editor.querySelector('[data-edit-cancel]').onclick=()=>{close();$('#prompt').focus();};
  input.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();save();}});
  el.append(editor);input.focus();input.setSelectionRange(input.value.length,input.value.length);
}
function renderDurationNote(status){
  if(!state.lastRunDurationMs||state.durationNote)return;
  const note=document.createElement('p');note.className='run-duration-note';
  note.innerHTML=`${icon('check')}<span>${status==='cancelled'?'Stopped after':'Worked for'} ${workDuration(state.lastRunDurationMs)}</span>`;
  state.durationNote=note;$('#transcript').append(note);scrollConversation();
}
function toolSummary(name,input={}){
  if(name==='Read')return input.file_path||'Read file';
  if(name==='Bash')return input.description||input.command||'Run command';
  if(['Write','Edit','NotebookEdit'].includes(name))return input.file_path||input.notebook_path||'Update file';
  if(name==='Glob')return input.pattern||'Find files';
  if(name==='Grep')return input.pattern||'Search files';
  return input.description||input.query||input.url||'Tool request';
}
function toolInput(name,input={}){
  if(name==='Bash'&&input.command)return input.command;
  if(name==='Read'&&input.file_path)return input.file_path;
  return pretty(input);
}
function compactToolSummary(name,input={}){
  const summary=toolSummary(name,input);
  if(['Read','Write','Edit','NotebookEdit'].includes(name))return summary.split(/[\\/]/).filter(Boolean).pop()||summary;
  return summary.replace(/\s+/g,' ').trim();
}
function ensureAgentTurnHeader(){
  if(continuesAssistantTurn())return;
  const header=document.createElement('article');header.className='message assistant agent-step-header';header.innerHTML=`<div class="message-header"><span class="avatar">${icon('spark')}</span>Agent</div>`;$('#transcript').append(header);normalizeAssistantHeaders();
}
function appendTimelineStep(el){
  ensureAgentTurnHeader();$('#transcript').append(el);$('#welcome').hidden=true;scrollConversation();return el;
}
function renderChatTool(event){
  const el=document.createElement('details');el.className='chat-tool';el.dataset.toolId=event.id;
  const summary=compactToolSummary(event.name,event.input);
  el.innerHTML=`<summary title="Expand ${escape(event.name)} details"><span class="chat-tool-icon">${icon(event.name==='Read'?'review':'terminal')}</span><span class="chat-tool-name">${escape(event.name)}</span><span class="step-separator">·</span><span class="chat-tool-summary" ${dirAttrs(summary)}>${escape(summary)}</span><span class="chat-tool-state ${escape(event.status)}">${escape(event.status)}</span><span class="chat-tool-chevron">${icon('chevron')}</span></summary><div class="chat-tool-body"><div class="chat-tool-section"><span>INPUT</span><pre dir="ltr">${escape(toolInput(event.name,event.input))}</pre></div><div class="chat-tool-result" hidden><span>OUTPUT</span><pre dir="ltr"></pre></div></div>`;
  return appendTimelineStep(el);
}
function thinkingElement(id,effort,streaming=false){
  let el=state.thinking.get(id);
  if(el){
    if(streaming&&!el.classList.contains('streaming')){el.classList.add('streaming');el.open=true;}
    return el;
  }
  el=document.createElement('details');el.className=`thinking-step${streaming?' streaming':''}`;el.dataset.thinkingId=id;if(streaming)el.open=true;
  el.innerHTML=`<summary title="Expand model thinking">${icon('brain')}<span class="thinking-title">Deep thinking</span><span class="thinking-effort" hidden></span><span class="step-separator">·</span><span class="thinking-status">${streaming?'Thinking…':'Thought'}</span><span class="thinking-chevron">${icon('chevron')}</span></summary><div class="thinking-text"></div>`;
  state.thinking.set(id,el);appendTimelineStep(el);
  return el;
}
function setThinkingEffort(el,effort){
  const badge=el.querySelector('.thinking-effort'),name=EFFORT_NAMES[effort]||EFFORT_NAMES[state.activeEffort]||'Medium';
  badge.textContent=name;badge.hidden=false;badge.title=`Thinking effort: ${name}`;
}
function renderThinking(event){
  if(!event.text?.trim())return;
  const el=thinkingElement(event.id,event.effort,false);
  const textEl=el.querySelector('.thinking-text');textEl.textContent=event.text;applyAutoDirection(textEl,event.text);
  el.classList.remove('streaming');el.querySelector('.thinking-status').textContent='Thought';
  setThinkingEffort(el,event.effort);
  scrollConversation();
}
function renderThinkingDelta(event){
  const text=event.text||'';if(!text)return;
  const el=thinkingElement(event.id,event.effort,true);
  const textEl=el.querySelector('.thinking-text');textEl.textContent+=text;applyAutoDirection(textEl,textEl.textContent);
  setThinkingEffort(el,event.effort);
  scrollConversation();
}
function renderHistoryNote(text){const el=document.createElement('p');el.className='history-note';el.innerHTML=`${icon('info')}${escape(text)}`;appendTimelineStep(el);}
function hideMessageNavTip(){const tip=$('#message-nav-tip');if(!tip)return;tip.classList.remove('show');tip.hidden=true;}
function showMessageNavTip(dot,text){
  const tip=$('#message-nav-tip');if(!tip||!text)return;
  tip.textContent=text;applyAutoDirection(tip,text);tip.hidden=false;tip.classList.remove('show');
  const r=dot.getBoundingClientRect(),tw=tip.offsetWidth,th=tip.offsetHeight;
  let left=r.right+12;if(left+tw>innerWidth-8)left=Math.max(8,r.left-tw-12);
  const top=Math.max(8+th/2,Math.min(innerHeight-th/2-8,r.top+r.height/2));
  tip.style.left=`${left}px`;tip.style.top=`${top}px`;
  requestAnimationFrame(()=>tip.classList.add('show'));
}
function refreshMessageNav(){
  const nav=$('#message-nav');if(!nav)return;
  const messages=$$('.message.user',$('#transcript'));
  if(!messages.length){nav.hidden=true;nav.replaceChildren();hideMessageNavTip();return;}
  nav.hidden=false;
  nav.innerHTML=messages.map((el,index)=>{
    const raw=el.dataset.rawText||el.querySelector('.message-body')?.textContent||'';
    const preview=raw.replace(/\s+/g,' ').trim().slice(0,90)||`Message ${index+1}`;
    return `<button type="button" class="message-nav-dot" data-message-jump="${index}" aria-label="Jump to your message ${index+1}: ${escape(preview)}"></button>`;
  }).join('');
  $$('.message-nav-dot',nav).forEach(dot=>{
    const index=Number(dot.dataset.messageJump),message=messages[index];
    const raw=message?.dataset.rawText||message?.querySelector('.message-body')?.textContent||'';
    const preview=raw.replace(/\s+/g,' ').trim().slice(0,120)||`Message ${index+1}`;
    dot.onclick=()=>{
      if(!message)return;
      message.scrollIntoView({behavior:'smooth',block:'start'});
      message.classList.remove('flash');void message.offsetWidth;message.classList.add('flash');
      setTimeout(()=>message.classList.remove('flash'),1200);
      updateMessageNavActive();hideMessageNavTip();
    };
    dot.onpointerenter=()=>showMessageNavTip(dot,preview);
    dot.onpointerleave=hideMessageNavTip;
    dot.onfocus=()=>showMessageNavTip(dot,preview);
    dot.onblur=hideMessageNavTip;
  });
  updateMessageNavActive();
}
function updateMessageNavActive(){
  const nav=$('#message-nav');if(!nav||nav.hidden)return;
  const box=$('#conversation'),messages=$$('.message.user',$('#transcript'));
  if(!messages.length)return;
  const boxRect=box.getBoundingClientRect(),target=boxRect.top+Math.min(boxRect.height*0.35,180);
  let active=0;
  messages.forEach((el,index)=>{if(el.getBoundingClientRect().top<=target)active=index;});
  $$('.message-nav-dot',nav).forEach((dot,index)=>dot.classList.toggle('active',index===active));
}
function scrollConversation(force=false){
  if(!force&&!state.followOutput)return;
  requestAnimationFrame(()=>{const box=$('#conversation');if(force||state.followOutput)box.scrollTop=box.scrollHeight;});
}
$('#conversation').addEventListener('scroll',()=>{const box=$('#conversation');state.followOutput=box.scrollHeight-box.scrollTop-box.clientHeight<=48;if(!messageNavFrame)messageNavFrame=requestAnimationFrame(()=>{messageNavFrame=null;updateMessageNavActive();});},{passive:true});
async function loadSession(id,legacy=false){
  if(!legacy&&state.current?.id===id){setPage('studio');scrollConversation(true);return;}
  resetSession();const s=legacy?state.legacy.find(x=>x.id===id):await api(`/api/sessions/${id}`);state.current=s;renderQueuedMessages();state.lastRunDurationMs=Number(s.durationMs)||0;state.workspace=s.workspace||state.workspace;state.projectless=!!s.projectless;state.activePermissionMode=s.permissionMode||'default';
  if(legacy)s.messages?.forEach(m=>addMessage(m.role,typeof m.content==='string'?m.content:pretty(m.content)));
  else{const transcript=$('#transcript');transcript.classList.add('replaying');state.suppressNotifications=true;try{for(const event of s.transcript||[])renderEvent(event,true);}finally{transcript.classList.remove('replaying');state.suppressNotifications=false;}}
  refreshMessageNav();
  if(!['running','queued','awaiting_approval'].includes(s.status))requests.clear();
  setRunStatus(s.status||'idle');state.canResume=['cancelled','interrupted'].includes(s.status);syncComposer();updateUsage(s.usage,s.costUSD);updateHeader();renderSessions();setPage('studio');
  if(legacy){$('#prompt').disabled=true;$('#run-status').textContent='Legacy OpenClaude history · read-only. Start a new session to use Snok Code AI.';}
  else if(['running','queued','awaiting_approval'].includes(s.status))consumeRun(`/api/sessions/${id}/events`,null,id).catch(e=>toast(e.message));
  if(!legacy&&['completed','failed'].includes(s.status)&&state.queuedMessages.some(q=>q.sessionId===id))setTimeout(()=>{maybeSendQueued(id);},250);
}
const statusNames={idle:'Ready when you are',queued:'Queued',running:'Agent is working',awaiting_approval:'Your approval is needed',completed:'Turn completed',failed:'Something needs attention',cancelled:'Turn cancelled',interrupted:'Session interrupted'};
function showWaiting(status){
  if(state.streaming)return;
  if(!state.waiting){
    const el=document.createElement('article');el.className='message assistant model-waiting';el.setAttribute('role','status');el.setAttribute('aria-live','polite');
    el.innerHTML=`<div class="message-header"><span class="avatar">${icon('spark')}</span>Agent</div><div class="message-body"><span>${state.activeThinking?'Deep thinking':'Thinking'}</span><span class="waiting-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>`;
    $('#transcript').append(el);$('#welcome').hidden=true;state.waiting=el;scrollConversation();
  }
}
function clearWaiting(){state.waiting?.remove();state.waiting=null;}
function workDuration(ms){
  const seconds=Math.max(0,Math.floor(ms/1000)),minutes=Math.floor(seconds/60),remaining=seconds%60;
  return minutes?`${minutes}m${remaining?` ${remaining}s`:''}`:`${seconds}s`;
}
function renderWorkingStatus(){
  if(!state.runStartedAt||!['queued','running'].includes(state.runStatus))return;
  $('#run-status').innerHTML=`<span>Working for ${workDuration(Date.now()-state.runStartedAt)}</span><span class="waiting-dots" aria-hidden="true"><i></i><i></i><i></i></span>`;
}
function updateRunClock(status){
  if(['queued','running'].includes(status)&&!state.runStartedAt){state.runStartedAt=Date.now();state.lastRunDurationMs=0;clearInterval(state.runTimer);state.runTimer=setInterval(renderWorkingStatus,1000);}
  if(['completed','failed','cancelled','interrupted','idle'].includes(status)){
    if(state.runStartedAt)state.lastRunDurationMs=Date.now()-state.runStartedAt;
    state.runStartedAt=null;clearInterval(state.runTimer);state.runTimer=null;
    if(status==='idle')state.lastRunDurationMs=0;
  }
}
function setRunStatus(status,error){
  const previous=state.runStatus,startedAt=state.runStartedAt;
  state.runStatus=status;
  updateRunClock(status);
  state.running=['queued','running','awaiting_approval'].includes(status);$('#state-label').textContent=statusNames[status]||status;
  $('#state-icon').innerHTML=icon(status==='completed'?'check':status==='failed'?'alert':status==='awaiting_approval'?'shield':status==='running'?'activity':'circle');
  $('#state-copy').textContent=error||({idle:'Start a conversation to see your agent at work.',queued:'Preparing the runtime and your provider.',running:'Follow tool activity and results below.',awaiting_approval:'Review the exact action before continuing.',completed:'Ready for your next instruction.',cancelled:'No further actions will be started.',interrupted:'The studio restarted. Send a message to resume.'})[status]||'Check the error and try again.';
  if(status==='awaiting_approval'){$('#state-label').textContent=requests.isQuestion?'Waiting for your answer':'Waiting for approval';$('#state-copy').textContent='Respond in the composer below your conversation.';}
  if(['queued','running'].includes(status))showWaiting(status);else clearWaiting();
  $('#session-dot').className=`status-dot ${status==='failed'?'failed':status==='awaiting_approval'?'pending':''}`;
  if(error)$('#run-status').textContent=error;
  else if(['queued','running'].includes(status))renderWorkingStatus();
  else if(['completed','cancelled'].includes(status)){renderDurationNote(status);$('#run-status').textContent='';}
  else $('#run-status').textContent=['idle','completed'].includes(status)?'':statusNames[status]||status;
  $('#run-status').classList.toggle('error',status==='failed');
  if(!state.suppressNotifications&&state.current&&['queued','running','awaiting_approval'].includes(previous)&&['completed','failed','cancelled','interrupted'].includes(status)){
    const key=`run:${state.current.id||''}:${startedAt||0}:${status}`;
    const timedOut=/timed out|timeout|did not respond (?:within|in time)/i.test(String(error||''));
    if(status==='completed')notify({title:'Agent finished',message:state.current.title?`“${state.current.title}” is complete.`:'The agent finished working.',type:'success',key,sound:'success'});
    else if(status==='cancelled')notify({title:'Agent stopped',message:'Press Continue to resume where it stopped.',type:'warning',key,sound:'cancelled'});
    else if(status==='interrupted')notify({title:'Agent interrupted',message:'The connection ended. Reopen the session to reconnect.',type:'warning',key,sound:'interrupted'});
    else if(timedOut)notify({title:'Agent timed out',message:error||'The model did not respond in time.',type:'warning',key,sound:'timeout'});
    else notify({title:'Agent stopped',message:error||'The turn ended with an error.',type:'error',key,sound:'error'});
    const sessionId=state.current.id;
    if(!flushQueuedAfterStop(sessionId)&&['completed','failed'].includes(status))setTimeout(()=>{maybeSendQueued(sessionId);},0);
  }else if(!state.suppressNotifications&&state.current&&status==='running'&&!['queued','running','awaiting_approval'].includes(previous)){
    playNotificationSound('start');
  }
  syncComposer();updateHeader();
}
function updateUsage(usage,cost){
  if(state.current&&usage)state.current.usage=usage;renderContextMeter(usage);
  const lines=[];if(usage?.input_tokens!==undefined)lines.push(['Input tokens',usage.input_tokens.toLocaleString()]);if(usage?.output_tokens!==undefined)lines.push(['Output tokens',usage.output_tokens.toLocaleString()]);
  if(typeof cost==='number')lines.push(['Runtime cost estimate',`$${cost.toFixed(4)}`]);$('#usage-details').innerHTML=lines.map(([k,v])=>`<div class="usage-line"><span>${escape(k)}</span><span>${escape(v)}</span></div>`).join('');
}
function renderEvent(event,replay=false,sessionId=state.current?.id){
  if(sessionId&&state.current?.id!==sessionId)return;
  if(event.eventId&&!['delta','thinking_delta'].includes(event.type)){if(state.seenEvents.has(event.eventId))return;state.seenEvents.add(event.eventId);}
  if(event.type==='status')setRunStatus(event.status);
  if(event.type==='autofree'){if(state.current)state.current.model=`${event.providerName} · ${event.model}`;updateHeader();renderModelSwitcher();if(!replay&&event.switched)toast(`Auto:FREE moved to ${event.providerName} · ${event.model} (${event.reason}).`);}
  if(event.type==='delta'){
    clearWaiting();
    if(!state.streaming||state.streaming.dataset.messageId!==event.id){state.streaming=addMessage('assistant','',true,event.id);state.streaming.streamText='';}
    state.streaming.streamText+=event.text;renderMessageBody(state.streaming.querySelector('.message-body'),state.streaming.streamText);scrollConversation();
  }
  if(event.type==='message'){
    if(event.role==='assistant')clearWaiting();
    if(event.role==='assistant'&&state.streaming&&(!event.id||state.streaming.dataset.messageId===event.id)){
      const el=state.streaming;el.classList.remove('streaming');el.querySelector('.message-header .muted')?.remove();renderMessageBody(el.querySelector('.message-body'),event.text);state.streaming=null;
    }else{
      const el=addMessage(event.role||'assistant',event.text,false,event.id,event.attachments||[],event.userIndex);
      if(event.role==='user'&&state.waiting)state.waiting.before(el);
    }
  }
  if(event.type==='thinking_delta'){clearWaiting();renderThinkingDelta(event);}
  if(event.type==='thinking'){clearWaiting();renderThinking(event);}
  if(event.type==='history_note')renderHistoryNote(event.text);
  if(event.type==='tool'){
    clearWaiting();
    if(!state.tools.size)$('#activity-list').replaceChildren();
    const inspector=document.createElement('details');inspector.className='tool-item';inspector.innerHTML=`<summary>${icon('terminal')}<strong>${escape(event.name)}</strong><span class="tool-state">${escape(event.status)}</span></summary><pre class="tool-output" dir="ltr">${escape(pretty(event.input))}</pre>`;
    const chat=renderChatTool(event);state.tools.set(event.id,{inspector,chat,name:event.name,input:event.input,status:event.status});$('#activity-list').append(inspector);$('#activity-count').textContent=state.tools.size;scrollConversation();
  }
  if(['tool_result','tool_status'].includes(event.type)){
    const record=state.tools.get(event.id);if(record){
      record.status=event.status;
      for(const el of [record.inspector,record.chat]){const status=el.querySelector('.tool-state,.chat-tool-state');status.textContent=event.status;status.className=status.classList.contains('tool-state')?'tool-state':'chat-tool-state';status.classList.add(event.status);}
      if(event.type==='tool_result'){
        const out=document.createElement('pre');out.className='tool-output';out.dir='ltr';out.textContent=pretty(event.output);record.inspector.append(out);
        const result=record.chat.querySelector('.chat-tool-result');result.hidden=false;result.querySelector('pre').dir='ltr';result.querySelector('pre').textContent=pretty(event.output);
      }
    }
  }
  if(event.type==='approval'){
    requests.add(event,{focus:!replay&&state.page==='studio'});
    if(!replay){setRunStatus('awaiting_approval');$('#run-status').textContent=event.tool==='AskUserQuestion'?'The agent has a question for you.':'Review the action below to continue.';if(state.page!=='studio')toast('The agent needs your input. Return to Workspace to respond.');
      notify({title:event.tool==='AskUserQuestion'?'Agent has a question':'Approval needed',message:event.tool==='AskUserQuestion'?'The agent is waiting for your answer.':'The agent is waiting for your approval to continue.',type:'warning',key:`approval:${event.requestId}`,sound:event.tool==='AskUserQuestion'?'question':'approval'});}
  }
  if(event.type==='web_search_warning'){showCapabilityWarning(event);if(!replay)notify({title:'Web search unavailable',message:'Choose Continue to skip web search and keep working, or Stop.',type:'warning',key:`warning:${event.requestId}`,sound:'warning'});}
  if(event.type==='approval_resolved'){requests.remove(event.requestId);if(!replay)setRunStatus(requests.active?'awaiting_approval':'running');}
  if(event.type==='result'){hideCapabilityWarning();state.canResume=['cancelled','interrupted'].includes(event.status);requests.clear();if(Number(event.durationMs)>0)state.lastRunDurationMs=Number(event.durationMs);setRunStatus(event.status,event.error);updateUsage(event.usage,event.costUSD);}
  if(event.type==='end'){hideCapabilityWarning();setRunStatus(event.status,$('#run-status').classList.contains('error')?$('#run-status').textContent:undefined);state.streaming?.classList.remove('streaming');state.streaming=null;refreshSessions().catch(()=>{});}
  normalizeAssistantHeaders();
}
async function consumeRun(path,body,sessionId=state.current?.id){
  const controller=new AbortController();state.requestController=controller;
  if(body&&state.current?.id===sessionId)setRunStatus('queued');
  try{
    const res=await fetch(path,{method:body?'POST':'GET',headers:{'X-Portable-Token':token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:controller.signal});
    if(!res.ok){const err=await res.json();throw new Error(err.error||'Could not start the agent');}
    const reader=res.body.getReader(),decoder=new TextDecoder();let buffer='';
    while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let n;while((n=buffer.indexOf('\n\n'))>=0){const frame=buffer.slice(0,n);buffer=buffer.slice(n+2);const data=frame.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trim()).join('\n');if(data)renderEvent(JSON.parse(data),false,sessionId);}}
    if(state.current?.id===sessionId&&state.running)setRunStatus('interrupted','Connection ended. Reopen this session to reconnect.');
  }catch(e){if(e.name!=='AbortError'&&state.current?.id===sessionId){setRunStatus('failed',e.message);toast(e.message);}}
  finally{if(state.requestController===controller)state.requestController=null;await refreshSessions().catch(()=>{});}
}
function queuedSessionKey(){return state.current?.id||'';}
function queuedForCurrent(){const key=queuedSessionKey();return state.queuedMessages.filter(item=>item.sessionId===key);}
function renderQueuedMessages(){
  const panel=$('#queued-messages'),list=$('#queued-list'),count=$('#queued-count');if(!panel||!list||!count)return;
  const items=queuedForCurrent();
  panel.hidden=!items.length;
  if(!items.length){list.replaceChildren();count.textContent='0';panel.classList.remove('collapsed');return;}
  count.textContent=String(items.length);
  panel.classList.toggle('collapsed',!!state.queuedCollapsed);
  const toggle=$('#queued-toggle');if(toggle)toggle.setAttribute('aria-expanded',String(!state.queuedCollapsed));
  list.hidden=!!state.queuedCollapsed;
  list.innerHTML=items.map(item=>{const info=detectTextInfo(item.text);return `<div class="queued-item" data-queued-id="${escape(item.id)}"><span class="queued-text" dir="${info.dir}" lang="${info.lang}">${escape(item.text)}</span><div class="queued-actions"><button type="button" class="queued-action" data-queued-action="send" aria-label="Send this message now" title="Send now">${icon('arrow-right')}</button><button type="button" class="queued-action" data-queued-action="edit" aria-label="Edit queued message" title="Edit">${icon('edit')}</button><button type="button" class="queued-action" data-queued-action="delete" aria-label="Delete queued message" title="Delete">${icon('trash')}</button></div></div>`;}).join('');
  $$('.queued-item',list).forEach(row=>{
    const id=row.dataset.queuedId;
    row.querySelector('[data-queued-action="send"]').onclick=()=>sendQueuedNow(id);
    row.querySelector('[data-queued-action="edit"]').onclick=()=>editQueuedMessage(id);
    row.querySelector('[data-queued-action="delete"]').onclick=()=>deleteQueuedMessage(id);
  });
}
function queueMessage(text){
  const trimmed=String(text||'').trim();if(!trimmed)return false;
  const sessionId=queuedSessionKey();if(!sessionId)return false;
  state.queuedMessages.push({id:`q${Date.now()}-${++queuedSeq}`,text:trimmed,sessionId,createdAt:Date.now()});
  renderQueuedMessages();syncComposer();return true;
}
function deleteQueuedMessage(id){
  state.queuedMessages=state.queuedMessages.filter(item=>item.id!==id);
  renderQueuedMessages();syncComposer();
}
function editQueuedMessage(id){
  const item=state.queuedMessages.find(q=>q.id===id);if(!item)return;
  const prompt=$('#prompt'),current=prompt.value.trim();
  prompt.value=current?`${current}\n${item.text}`:item.text;
  deleteQueuedMessage(id);syncComposer();prompt.focus();
  prompt.setSelectionRange(prompt.value.length,prompt.value.length);
}
async function submitPromptText(text){
  const prompt=String(text||'').trim();if(!prompt)return;
  try{
    if(!await ensureSession())return;
    state.followOutput=true;state.canResume=false;setPage('studio');state.activePermissionMode=state.permissionMode;state.activeThinking=state.thinkingEnabled;state.activeEffort=state.effort;scrollConversation(true);
    const sessionId=state.current.id;
    await consumeRun(`/api/sessions/${sessionId}/run`,{prompt,attachments:[],permissionMode:state.permissionMode,thinking:state.thinkingEnabled,effort:state.effort,...(state.permissionMode==='bypassPermissions'?{confirmation:'TURBO'}:{})},sessionId);
  }catch(err){toast(err.message);}
}
async function sendQueuedNow(id){
  const item=state.queuedMessages.find(q=>q.id===id);if(!item)return;
  const sessionId=item.sessionId;
  if(state.current?.id!==sessionId){try{await loadSession(sessionId);}catch(e){toast(e.message);return;}}
  if(state.running){
    try{await api(`/api/sessions/${sessionId}/cancel`,{});}catch(e){toast(e.message);return;}
    const started=Date.now();
    while(state.running&&state.current?.id===sessionId&&Date.now()-started<5000)await new Promise(resolve=>setTimeout(resolve,80));
    if(state.running){item.sendAfterStop=true;toast('Stopping the current turn. Your queued message will send when it stops.');return;}
  }
  if(requests.active){toast('Answer the agent’s request before sending a queued message.');return;}
  if(state.warning){toast('Resolve the warning before sending a queued message.');return;}
  deleteQueuedMessage(id);
  await submitPromptText(item.text);
}
async function maybeSendQueued(sessionId){
  if(queuedAutoSending||state.suppressNotifications)return;
  if(!sessionId||state.current?.id!==sessionId)return;
  if(state.running||requests.active||state.warning||state.current?.legacy)return;
  const next=state.queuedMessages.find(q=>q.sessionId===sessionId&&!q.sendAfterStop);
  if(!next)return;
  queuedAutoSending=true;
  deleteQueuedMessage(next.id);
  try{await submitPromptText(next.text);}finally{queuedAutoSending=false;}
}
function flushQueuedAfterStop(sessionId){
  const next=state.queuedMessages.find(q=>q.sessionId===sessionId&&q.sendAfterStop);
  if(!next)return false;
  deleteQueuedMessage(next.id);
  setTimeout(()=>{submitPromptText(next.text);},0);
  return true;
}
$('#queued-toggle').onclick=()=>{state.queuedCollapsed=!state.queuedCollapsed;renderQueuedMessages();};
async function submitComposer(){
  const written=$('#prompt').value.trim();if(!written&&!state.attachments.length)return;
  try{
    if(!await ensureSession())return;
    if(isDhPrompt(written)){
      const images=state.attachments.filter(isEnhanceableImage);
      if(!state.attachments.length){toast('Attach one or more images first, then send /DH.');return;}
      if(!images.length){toast('Use JPG, PNG, WebP, BMP or AVIF images with /DH.');return;}
      const result=await runDhEnhance();
      if(result.enhanced>0||result.failed>0)toastDhResult(result);
      if(result.enhanced===0&&result.failed>0)return;
    }
    const uploaded=state.attachments.length?await uploadAttachments():[];
    const prompt=written||'Please inspect the attached files and help me continue this project.';
    revokeAllAttachmentUrls();state.attachments=[];renderAttachments();state.followOutput=true;state.canResume=false;$('#prompt').value='';$('#prompt').style.height='';setPage('studio');state.activePermissionMode=state.permissionMode;state.activeThinking=state.thinkingEnabled;state.activeEffort=state.effort;scrollConversation(true);
    const sessionId=state.current.id;
    await consumeRun(`/api/sessions/${sessionId}/run`,{prompt,attachments:uploaded.map(file=>file.id),permissionMode:state.permissionMode,thinking:state.thinkingEnabled,effort:state.effort,...(state.permissionMode==='bypassPermissions'?{confirmation:'TURBO'}:{})},sessionId);
  }catch(err){toast(err.message);}
}
$('#composer').onsubmit=async e=>{
  e.preventDefault();closeSlashMenu();if(state.warning)return;
  if(requests.active){await requests.submit();return;}
  if(state.running){
    const written=$('#prompt').value.trim();
    if(!written){if(state.attachments.length)toast('Wait for the agent to finish before attaching files.');return;}
    if(queueMessage(written)){$('#prompt').value='';$('#prompt').style.height='';syncComposer();toast('Message queued. It will send when the agent finishes.');}
    return;
  }
  await submitComposer();
};
$('#prompt').addEventListener('keydown',e=>{
  if(state.slashOpen&&state.slashItems.length){
    if(e.key==='ArrowDown'){e.preventDefault();highlightSlash(state.slashIndex+1);return;}
    if(e.key==='ArrowUp'){e.preventDefault();highlightSlash(state.slashIndex-1);return;}
    if(e.key==='Tab'||(e.key==='Enter'&&!e.shiftKey&&!e.isComposing)){e.preventDefault();chooseSlashItem(state.slashIndex);return;}
    if(e.key==='Escape'){e.preventDefault();closeSlashMenu();return;}
  }
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#composer').requestSubmit();}
});
$('#prompt').addEventListener('input',()=>{syncComposer();updateSlashMenu();});
$('#prompt').addEventListener('click',updateSlashMenu);
document.addEventListener('input',event=>{
  const el=event.target;
  if(!el||el.id==='prompt')return;
  if(el.tagName==='TEXTAREA'||(el.tagName==='INPUT'&&['text','search'].includes(el.type)))applyAutoDirection(el,el.value);
});
document.addEventListener('click',e=>{if(state.slashOpen&&!e.target.closest('#prompt')&&!e.target.closest('#slash-menu'))closeSlashMenu();});
const formatBytes=size=>size>=1024*1024?`${(size/1024/1024).toFixed(1)} MB`:size>=1024?`${Math.ceil(size/1024)} KB`:`${size} B`;
const attachmentUrl=(sessionId,id)=>`/api/sessions/${encodeURIComponent(sessionId||'')}/attachments/${encodeURIComponent(id||'')}?token=${encodeURIComponent(token)}`;
const isImageType=(type,name='')=>/^image\//i.test(type||'')||/\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(name);
const isVideoType=(type,name='')=>/^video\//i.test(type||'')||/\.(mp4|m4v|webm|mov|mkv|avi|ogv)$/i.test(name);
const isAudioType=(type,name='')=>/^audio\//i.test(type||'')||/\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(name);
const isTextType=(type,name='')=>/^text\//i.test(type||'')||/json|xml|javascript|yaml|markdown/i.test(type||'')||/\.(txt|md|markdown|json|jsonl|xml|csv|tsv|log|js|mjs|cjs|ts|tsx|jsx|css|html?|yml|yaml|ini|conf|toml|sql|py|sh)$/i.test(name);
function revokeAllAttachmentUrls(){for(const url of attachmentObjectUrls.values()){try{URL.revokeObjectURL(url);}catch{}}attachmentObjectUrls.clear();}
function fileObjectUrl(file){let url=attachmentObjectUrls.get(file);if(!url){url=URL.createObjectURL(file);attachmentObjectUrls.set(file,url);}return url;}
function revokeAttachmentUrl(file){const url=attachmentObjectUrls.get(file);if(url){try{URL.revokeObjectURL(url);}catch{}attachmentObjectUrls.delete(file);}}
function addAttachmentFiles(fileList){
  const incoming=[...fileList||[]];if(!incoming.length)return false;
  const combined=[...state.attachments],before=combined.length;
  for(const file of incoming){
    if(file.size>10*1024*1024){toast(`${file.name} is larger than 10 MB.`);continue;}
    if(combined.length>=10){toast('You can attach up to 10 files.');break;}
    if(!combined.some(saved=>saved.name===file.name&&saved.size===file.size&&saved.lastModified===file.lastModified))combined.push(file);
  }
  if(combined.reduce((sum,file)=>sum+file.size,0)>20*1024*1024){toast('Attachments must total 20 MB or less.');return false;}
  state.attachments=combined;renderAttachments();syncComposer();
  return combined.length>before;
}
function renderAttachments(){
  const list=$('#attachment-list');list.hidden=!state.attachments.length;
  list.innerHTML=state.attachments.map((file,index)=>{
    const src=fileObjectUrl(file),image=isImageType(file.type,file.name),video=isVideoType(file.type,file.name);
    const preview=image?`<img src="${src}" alt="">`:video?`<video src="${src}" muted preload="metadata"></video>`:`<span class="attachment-file-icon">${icon('file')}</span>`;
    return `<span class="attachment-chip"><button type="button" class="attachment-preview ${image?'image':video?'video':'file'}" data-preview-attachment="${index}" title="Preview ${escape(file.name)}" aria-label="Preview ${escape(file.name)}">${preview}</button><span class="attachment-copy" ${dirAttrs(file.name)} title="${escape(file.name)}">${escape(file.name)}</span><small>${formatBytes(file.size)}</small><button type="button" class="attachment-remove" data-remove-attachment="${index}" aria-label="Remove ${escape(file.name)}">${icon('close')}</button></span>`;
  }).join('');
  $$('[data-preview-attachment]',list).forEach(button=>button.onclick=()=>{
    const file=state.attachments[Number(button.dataset.previewAttachment)];if(!file)return;
    openMediaViewer({file,src:fileObjectUrl(file),name:file.name,type:file.type||'',size:file.size});
  });
  $$('[data-remove-attachment]',list).forEach(button=>button.onclick=()=>{
    const index=Number(button.dataset.removeAttachment),file=state.attachments[index];
    if(file)revokeAttachmentUrl(file);
    state.attachments.splice(index,1);renderAttachments();syncComposer();
  });
  syncComposer();
}
function fileBase64(file){return file.arrayBuffer().then(buffer=>{const bytes=new Uint8Array(buffer);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);});}
async function uploadAttachments(){const files=await Promise.all(state.attachments.map(async file=>({name:file.name,type:file.type,data:await fileBase64(file)})));return (await api(`/api/sessions/${state.current.id}/attachments`,{files})).attachments;}
$('#attach-button').onclick=()=>$('#attachment-input').click();
$('#attachment-input').onchange=()=>{const input=$('#attachment-input');addAttachmentFiles(input.files);input.value='';};
// ---- Drag and drop files into the composer ------------------------------------------
const composerEl=$('#composer'),dropOverlayEl=$('#drop-overlay');
const dragHasFiles=e=>[...(e.dataTransfer?.types||[])].includes('Files');
const showDropOverlay=()=>{if(dropOverlayEl)dropOverlayEl.hidden=false;composerEl?.classList.add('dragging');};
const hideDropOverlay=()=>{dragDepth=0;if(dropOverlayEl)dropOverlayEl.hidden=true;composerEl?.classList.remove('dragging');};
composerEl?.addEventListener('dragenter',e=>{if(!dragHasFiles(e))return;e.preventDefault();dragDepth++;showDropOverlay();});
composerEl?.addEventListener('dragover',e=>{if(!dragHasFiles(e))return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';showDropOverlay();});
composerEl?.addEventListener('dragleave',e=>{if(!dragHasFiles(e))return;dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)hideDropOverlay();});
composerEl?.addEventListener('drop',e=>{if(!dragHasFiles(e))return;e.preventDefault();hideDropOverlay();if(state.running||state.current?.legacy||requests.active||state.warning){toast('Attach files when the composer is ready.');return;}addAttachmentFiles(e.dataTransfer.files);});
document.addEventListener('dragover',e=>{if(dragHasFiles(e))e.preventDefault();});
document.addEventListener('drop',e=>{if(dragHasFiles(e))e.preventDefault();});
// ---- Media preview and image editor -------------------------------------------------
function clearOverlay(){if(!mediaEditor)return;mediaEditor.octx.clearRect(0,0,mediaEditor.overlay.width,mediaEditor.overlay.height);}
function normalizeRect(a,b){return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(b.x-a.x),h:Math.abs(b.y-a.y)};}
function canvasPoint(e){
  const rect=mediaEditor.overlay.getBoundingClientRect();
  return {x:(e.clientX-rect.left)*(mediaEditor.canvas.width/rect.width),y:(e.clientY-rect.top)*(mediaEditor.canvas.height/rect.height)};
}
function drawArrow(ctx,from,to,color,size){
  const angle=Math.atan2(to.y-from.y,to.x-from.x),head=Math.max(10,size*3);
  ctx.save();ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=size;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(to.x,to.y);ctx.stroke();
  ctx.beginPath();ctx.moveTo(to.x,to.y);ctx.lineTo(to.x-head*Math.cos(angle-Math.PI/6),to.y-head*Math.sin(angle-Math.PI/6));ctx.lineTo(to.x-head*Math.cos(angle+Math.PI/6),to.y-head*Math.sin(angle+Math.PI/6));ctx.closePath();ctx.fill();
  ctx.restore();
}
function textFont(size){return `600 ${Math.max(16,(size||4)*5)}px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif`;}
function objectBaseBounds(obj){
  if(obj.type==='rect')return {x:obj.x,y:obj.y,w:obj.w,h:obj.h};
  if(obj.type==='arrow'){
    const pad=Math.max(8,(obj.size||4)*2);
    return {x:Math.min(obj.x1,obj.x2)-pad,y:Math.min(obj.y1,obj.y2)-pad,w:Math.abs(obj.x2-obj.x1)+pad*2,h:Math.abs(obj.y2-obj.y1)+pad*2};
  }
  const measure=objectBaseBounds._canvas||(objectBaseBounds._canvas=document.createElement('canvas'));
  const mctx=measure.getContext('2d');mctx.font=textFont(obj.size);
  const w=Math.max(4,mctx.measureText(obj.text||'').width),h=Math.ceil(Math.max(16,(obj.size||4)*5)*1.2);
  return {x:obj.x,y:obj.y,w,h};
}
function scaledBounds(obj){
  const b=objectBaseBounds(obj),s=Number(obj.scale)||1,cx=b.x+b.w/2,cy=b.y+b.h/2;
  return {x:cx-b.w*s/2,y:cy-b.h*s/2,w:b.w*s,h:b.h*s,cx,cy};
}
function drawObject(ctx,obj){
  const s=Number(obj.scale)||1,b=scaledBounds(obj);
  ctx.save();ctx.translate(b.cx,b.cy);ctx.scale(s,s);ctx.translate(-b.cx,-b.cy);
  if(obj.type==='rect'){
    ctx.strokeStyle=obj.color;ctx.lineWidth=obj.size;ctx.lineJoin='miter';ctx.strokeRect(obj.x,obj.y,obj.w,obj.h);
  }else if(obj.type==='arrow'){
    drawArrow(ctx,{x:obj.x1,y:obj.y1},{x:obj.x2,y:obj.y2},obj.color,obj.size);
  }else if(obj.type==='text'){
    ctx.fillStyle=obj.color;ctx.textBaseline='top';ctx.font=textFont(obj.size);ctx.fillText(obj.text,obj.x,obj.y);
  }
  ctx.restore();
}
function pointInObject(obj,point){
  const b=scaledBounds(obj),pad=Math.max(6,(obj.size||4)*2);
  return point.x>=b.x-pad&&point.x<=b.x+b.w+pad&&point.y>=b.y-pad&&point.y<=b.y+b.h+pad;
}
function drawOverlay(){
  if(!mediaEditor)return;
  clearOverlay();
  const {octx,objects,selectedId,start,current,tool,color,size}=mediaEditor;
  for(const obj of objects)drawObject(octx,obj);
  const selected=objects.find(o=>o.id===selectedId);
  if(selected){
    const b=scaledBounds(selected);
    octx.save();octx.setLineDash([6,4]);octx.lineWidth=2;octx.strokeStyle='#6073ff';octx.fillStyle='rgba(96,115,255,.08)';octx.fillRect(b.x-4,b.y-4,b.w+8,b.h+8);octx.strokeRect(b.x-4,b.y-4,b.w+8,b.h+8);octx.restore();
  }
  if(start&&current){
    const rect=normalizeRect(start,current);
    if(tool==='select'||tool==='blur'){
      octx.save();octx.setLineDash([6,4]);octx.lineWidth=2;octx.strokeStyle=tool==='select'?'#6073ff':color;octx.fillStyle=tool==='select'?'rgba(96,115,255,.14)':'rgba(255,255,255,.12)';octx.fillRect(rect.x,rect.y,rect.w,rect.h);octx.strokeRect(rect.x,rect.y,rect.w,rect.h);octx.restore();
    }else if(tool==='rect'){
      octx.save();octx.strokeStyle=color;octx.lineWidth=size;octx.strokeRect(rect.x,rect.y,rect.w,rect.h);octx.restore();
    }else if(tool==='arrow'){
      drawArrow(octx,start,current,color,size);
    }
  }
}
function pixelate(x,y,w,h){
  const ctx=mediaEditor.ctx;
  const sx=Math.max(0,Math.floor(x)),sy=Math.max(0,Math.floor(y));
  const sw=Math.min(ctx.canvas.width-sx,Math.ceil(w)),sh=Math.min(ctx.canvas.height-sy,Math.ceil(h));
  if(sw<2||sh<2)return;
  const block=Math.max(6,Math.round(Math.min(sw,sh)/14));
  const image=ctx.getImageData(sx,sy,sw,sh),data=image.data;
  for(let by=0;by<sh;by+=block){
    for(let bx=0;bx<sw;bx+=block){
      let r=0,g=0,b=0,a=0,n=0;
      const maxY=Math.min(by+block,sh),maxX=Math.min(bx+block,sw);
      for(let yy=by;yy<maxY;yy++)for(let xx=bx;xx<maxX;xx++){const i=(yy*sw+xx)*4;r+=data[i];g+=data[i+1];b+=data[i+2];a+=data[i+3];n++;}
      r/=n;g/=n;b/=n;a/=n;
      for(let yy=by;yy<maxY;yy++)for(let xx=bx;xx<maxX;xx++){const i=(yy*sw+xx)*4;data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=a;}
    }
  }
  ctx.putImageData(image,sx,sy);
}
function compositeCanvas(){
  const {canvas,objects}=mediaEditor;
  const temp=document.createElement('canvas');temp.width=canvas.width;temp.height=canvas.height;
  const tctx=temp.getContext('2d');tctx.drawImage(canvas,0,0);
  for(const obj of objects)drawObject(tctx,obj);
  return temp;
}
function snapshotState(){
  if(!mediaEditor)return null;
  try{return {canvas:mediaEditor.canvas.toDataURL('image/png'),objects:mediaEditor.objects.map(o=>({...o}))};}catch{return null;}
}
function syncMediaHistoryButtons(){
  if(!mediaEditor)return;
  const undo=$('#media-undo'),redo=$('#media-redo');
  if(undo)undo.classList.toggle('is-disabled',!mediaEditor.history.length);
  if(redo)redo.classList.toggle('is-disabled',!mediaEditor.redo.length);
}
function pushHistory(){
  if(!mediaEditor)return;
  const snap=snapshotState();if(!snap)return;
  mediaEditor.history.push(snap);if(mediaEditor.history.length>20)mediaEditor.history.shift();
  mediaEditor.redo=[];mediaEditor.scalePushed=false;syncMediaHistoryButtons();
}
function updateObjectControl(){
  const control=$('#media-object-control');if(!control)return;
  if(!mediaEditor){control.hidden=true;return;}
  const selected=mediaEditor.objects.find(o=>o.id===mediaEditor.selectedId);
  if(!selected){control.hidden=true;return;}
  control.hidden=false;
  const pct=Math.round((Number(selected.scale)||1)*100),clamped=Math.min(300,Math.max(25,pct));
  const range=$('#media-object-scale');if(range)range.value=String(clamped);
  const label=$('#media-object-scale-label');if(label)label.textContent=`${clamped}%`;
}
function applyMediaZoom(){
  if(!mediaEditor)return;
  const zoom=Math.min(500,Math.max(10,Math.round(Number(mediaEditor.zoom)||100)));
  mediaEditor.zoom=zoom;
  const wrap=$('#media-canvas-wrap');
  if(wrap){wrap.style.width=`${Math.max(1,Math.round(mediaEditor.canvas.width*zoom/100))}px`;wrap.style.height=`${Math.max(1,Math.round(mediaEditor.canvas.height*zoom/100))}px`;}
  const range=$('#media-zoom-range');if(range)range.value=String(zoom);
  const label=$('#media-zoom-label');if(label)label.textContent=`${zoom}%`;
}
function fitMediaZoom(){
  if(!mediaEditor)return;
  const stage=$('#media-stage');if(!stage)return;
  const availW=Math.max(80,stage.clientWidth-36),availH=Math.max(80,stage.clientHeight-36);
  const zoom=Math.min(500,Math.max(10,Math.floor(Math.min(availW/mediaEditor.canvas.width,availH/mediaEditor.canvas.height)*100)));
  mediaEditor.fitMode=true;mediaEditor.zoom=zoom;applyMediaZoom();
}
function zoomMedia(value,{fit=false}={}){
  if(!mediaEditor)return;
  if(fit){fitMediaZoom();return;}
  mediaEditor.fitMode=false;mediaEditor.zoom=Math.min(500,Math.max(10,Math.round(Number(value)||100)));applyMediaZoom();
}
function restoreSnapshot(snapshot){
  return new Promise((resolve,reject)=>{
    if(!mediaEditor||!snapshot){resolve(false);return;}
    const seq=++mediaEditor.restoreSeq;
    const img=new Image();
    img.onload=()=>{
      if(!mediaEditor||seq!==mediaEditor.restoreSeq){resolve(false);return;}
      const {canvas,ctx,overlay}=mediaEditor;
      canvas.width=img.naturalWidth||img.width||1;canvas.height=img.naturalHeight||img.height||1;
      overlay.width=canvas.width;overlay.height=canvas.height;
      ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      mediaEditor.objects=(snapshot.objects||[]).map(o=>({...o}));
      mediaEditor.selectedId=null;mediaEditor.selection=null;mediaEditor.start=null;mediaEditor.current=null;mediaEditor.last=null;
      const crop=$('#media-crop');if(crop)crop.hidden=true;
      updateObjectControl();drawOverlay();syncMediaHistoryButtons();
      if(mediaEditor.fitMode)fitMediaZoom();else applyMediaZoom();
      resolve(true);
    };
    img.onerror=()=>reject(new Error('Could not restore this edit.'));
    img.src=snapshot.canvas;
  });
}
function setMediaTool(tool){
  if(!mediaEditor)return;
  mediaEditor.tool=tool;
  $$('#media-toolbar [data-media-tool]').forEach(button=>{const active=button.dataset.mediaTool===tool;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  const textInput=$('#media-text-input');textInput.hidden=tool!=='text';
  if(tool==='text')textInput.focus();
  const overlay=$('#media-overlay');if(overlay)overlay.style.cursor=tool==='select'?'default':'crosshair';
  if(tool!=='select'){mediaEditor.selectedId=null;updateObjectControl();}
  if(mediaEditor.selection){mediaEditor.selection=null;const crop=$('#media-crop');if(crop)crop.hidden=true;}
  drawOverlay();
}
function mediaUndo(){
  if(!mediaEditor)return;
  const snapshot=mediaEditor.history.pop();
  if(!snapshot){toast('Nothing to go back to.');syncMediaHistoryButtons();return;}
  const current=snapshotState();if(current)mediaEditor.redo.push(current);
  mediaEditor.selection=null;const crop=$('#media-crop');if(crop)crop.hidden=true;
  restoreSnapshot(snapshot).catch(e=>toast(e.message));
}
function mediaRedo(){
  if(!mediaEditor)return;
  const snapshot=mediaEditor.redo.pop();
  if(!snapshot){toast('Nothing to go forward to.');syncMediaHistoryButtons();return;}
  const current=snapshotState();
  if(current){mediaEditor.history.push(current);if(mediaEditor.history.length>20)mediaEditor.history.shift();}
  mediaEditor.selection=null;const crop=$('#media-crop');if(crop)crop.hidden=true;
  restoreSnapshot(snapshot).catch(e=>toast(e.message));
}
function mediaReset(){
  if(!mediaEditor)return;
  pushHistory();
  mediaEditor.objects=[];mediaEditor.selectedId=null;mediaEditor.selection=null;
  const crop=$('#media-crop');if(crop)crop.hidden=true;
  updateObjectControl();
  const original=mediaEditor.originalDataUrl||mediaEditor.originalSrc;
  if(!original){drawOverlay();return;}
  restoreSnapshot({canvas:original,objects:[]}).catch(e=>toast(e.message));
}
function mediaRotate(){
  if(!mediaEditor)return;
  pushHistory();
  const {canvas,ctx,overlay}=mediaEditor;
  const source=compositeCanvas();
  const temp=document.createElement('canvas');temp.width=source.height;temp.height=source.width;
  const tctx=temp.getContext('2d');tctx.translate(temp.width,0);tctx.rotate(Math.PI/2);tctx.drawImage(source,0,0);
  canvas.width=temp.width;canvas.height=temp.height;overlay.width=canvas.width;overlay.height=canvas.height;
  ctx.drawImage(temp,0,0);
  mediaEditor.objects=[];mediaEditor.selectedId=null;mediaEditor.selection=null;
  const crop=$('#media-crop');if(crop)crop.hidden=true;
  updateObjectControl();drawOverlay();
  if(mediaEditor.fitMode)fitMediaZoom();else applyMediaZoom();
}
function mediaCrop(){
  if(!mediaEditor||!mediaEditor.selection)return;
  const {canvas,ctx,overlay,selection}=mediaEditor;
  const x=Math.max(0,Math.round(selection.x)),y=Math.max(0,Math.round(selection.y));
  const w=Math.min(canvas.width-x,Math.round(selection.w)),h=Math.min(canvas.height-y,Math.round(selection.h));
  if(w<2||h<2){toast('Select a larger area to crop.');return;}
  pushHistory();
  const source=compositeCanvas();
  const temp=document.createElement('canvas');temp.width=w;temp.height=h;temp.getContext('2d').drawImage(source,x,y,w,h,0,0,w,h);
  canvas.width=w;canvas.height=h;overlay.width=w;overlay.height=h;ctx.drawImage(temp,0,0);
  mediaEditor.objects=[];mediaEditor.selectedId=null;mediaEditor.selection=null;
  const crop=$('#media-crop');if(crop)crop.hidden=true;
  updateObjectControl();drawOverlay();
  if(mediaEditor.fitMode)fitMediaZoom();else applyMediaZoom();
}
function setSelectedScale(value,{history=false}={}){
  if(!mediaEditor)return;
  const selected=mediaEditor.objects.find(o=>o.id===mediaEditor.selectedId);if(!selected)return;
  if(history)pushHistory();
  selected.scale=Math.min(3,Math.max(0.25,Math.round((Number(value)||1)*100)/100));
  updateObjectControl();drawOverlay();
}
const editedFileName=()=>`edited-${(mediaCurrent?.name||'image').replace(/\.[^.]+$/,'')||'image'}.png`;
const canvasBlob=canvas=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not export the image.')),'image/png'));
async function downloadEditedImage(showToast=false){
  if(!mediaEditor)return;
  try{
    const blob=await canvasBlob(compositeCanvas()),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=editedFileName();document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    if(showToast)toast(`Saved ${editedFileName()}.`);
  }catch(err){toast(err.message);}
}
async function attachEditedImage(){
  if(!mediaEditor)return;
  try{
    const blob=await canvasBlob(compositeCanvas()),file=new File([blob],editedFileName(),{type:'image/png',lastModified:Date.now()});
    const original=mediaEditor.file,index=original?state.attachments.indexOf(original):-1;
    let added=false;
    if(index>=0){revokeAttachmentUrl(original);state.attachments.splice(index,1,file);renderAttachments();syncComposer();added=true;}
    else added=addAttachmentFiles([file]);
    closeMediaViewer();
    if(added)toast('Edited image added to attachments.');
  }catch(e){toast(e.message);}
}
function showMediaFileCard({name,type,size,message=''}){
  const fileEl=$('#media-file');fileEl.hidden=false;
  const kind=isImageType(type,name)?'image':isVideoType(type,name)?'video':isAudioType(type,name)?'play':'file';
  fileEl.innerHTML=`<div class="media-file-icon">${icon(kind)}</div><strong>${escape(name)}</strong><small>${escape(type||'File')}${size?` · ${formatBytes(size)}`:''}</small>${message?`<p>${escape(message)}</p>`:''}`;
}
function resetMediaDialogUi(){
  const wrap=$('#media-canvas-wrap');if(wrap){wrap.hidden=true;wrap.style.width='';wrap.style.height='';}
  const toolbar=$('#media-toolbar');if(toolbar)toolbar.hidden=true;
  const viewbar=$('#media-viewbar');if(viewbar)viewbar.hidden=true;
  const objectControl=$('#media-object-control');if(objectControl)objectControl.hidden=true;
  const save=$('#media-save');if(save)save.hidden=true;
  const crop=$('#media-crop');if(crop)crop.hidden=true;
  const textInput=$('#media-text-input');if(textInput){textInput.hidden=true;textInput.value='';}
  const attach=$('#media-attach');if(attach)attach.hidden=true;
}
function closeMediaViewer(){
  const dialog=$('#media-dialog');if(!dialog)return;
  const video=$('#media-video');if(video){try{video.pause();}catch{}video.removeAttribute('src');}
  resetMediaDialogUi();
  mediaEditor=null;mediaCurrent=null;
  if(dialog.open)dialog.close();
}
function openMediaViewer({src,name='Attachment',type='',size=0,file=null,sessionId=null,attachmentId=null}){
  const dialog=$('#media-dialog');if(!dialog||!src)return;
  closeMediaViewer();
  mediaCurrent={src,name,type,size,file,sessionId,attachmentId};
  const image=isImageType(type,name),video=isVideoType(type,name),text=isTextType(type,name);
  $('#media-title').textContent=name;applyAutoDirection($('#media-title'),name);
  $('#media-meta').textContent=`${type||'File'}${size?` · ${formatBytes(size)}`:''}`;
  const wrap=$('#media-canvas-wrap'),videoEl=$('#media-video'),textEl=$('#media-text'),fileEl=$('#media-file'),toolbar=$('#media-toolbar'),viewbar=$('#media-viewbar'),save=$('#media-save');
  wrap.hidden=true;videoEl.hidden=true;textEl.hidden=true;fileEl.hidden=true;toolbar.hidden=true;viewbar.hidden=true;save.hidden=true;
  textEl.textContent='';fileEl.innerHTML='';
  const download=$('#media-download'),attach=$('#media-attach'),hint=$('#media-hint');
  download.hidden=false;download.href=src;download.download=name;download.textContent='Download';
  attach.hidden=true;attach.textContent='Use as attachment';
  hint.textContent='';
  if(image){
    wrap.hidden=false;toolbar.hidden=false;viewbar.hidden=false;attach.hidden=false;save.hidden=false;
    $('#media-crop').hidden=true;$('#media-text-input').hidden=true;
    hint.textContent='Pick a tool to draw, add text, rotate, blur, or crop. Use Back/Forward for history, zoom and scale selected elements, then Save edits or attach.';
    dialog.showModal();
    const img=new Image();
    img.onload=()=>{
      if(!mediaCurrent||mediaCurrent.src!==src)return;
      const max=4096;let w=img.naturalWidth||img.width||1,h=img.naturalHeight||img.height||1;
      if(w>max||h>max){const scale=Math.min(max/w,max/h);w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));}
      const canvas=$('#media-canvas'),overlay=$('#media-overlay'),ctx=canvas.getContext('2d'),octx=overlay.getContext('2d');
      canvas.width=w;canvas.height=h;overlay.width=w;overlay.height=h;
      ctx.drawImage(img,0,0,w,h);
      let originalDataUrl=null;try{originalDataUrl=canvas.toDataURL('image/png');}catch{}
      mediaEditor={canvas,ctx,overlay,octx,img,history:[],redo:[],objects:[],nextObjectId:1,selectedId:null,scalePushed:false,restoreSeq:0,zoom:100,fitMode:true,selection:null,tool:'select',drawing:false,start:null,current:null,last:null,color:$('#media-color').value||'#ff4d4f',size:Number($('#media-size').value)||4,name,file,sessionId,attachmentId,originalDataUrl,originalSrc:src,baseName:name.replace(/\.[^.]+$/,'')};
      $('#media-crop').hidden=true;$('#media-text-input').hidden=true;$('#media-text-input').value='';
      setMediaTool('select');updateObjectControl();syncMediaHistoryButtons();applyMediaZoom();
      requestAnimationFrame(()=>{if(mediaEditor&&mediaCurrent?.src===src)fitMediaZoom();});
    };
    img.onerror=()=>{
      if(!mediaCurrent||mediaCurrent.src!==src)return;
      wrap.hidden=true;toolbar.hidden=true;viewbar.hidden=true;save.hidden=true;attach.hidden=true;hint.textContent='';
      showMediaFileCard({name,type,size,message:'This image could not be previewed. Use Download to open it.'});
    };
    img.src=src;
    return;
  }
  if(video){
    videoEl.hidden=false;videoEl.src=src;
    hint.textContent='Video preview. Use Download to save the original file.';
    dialog.showModal();return;
  }
  showMediaFileCard({name,type,size,message:text?'':'Preview is not available for this file type. Use Download to open it.'});
  if(text){
    textEl.hidden=false;textEl.textContent='Loading preview…';
    const headers={};if(sessionId&&attachmentId)headers['X-Portable-Token']=token;
    fetch(src,{headers}).then(r=>{if(!r.ok)throw new Error('Could not load preview');return r.text();}).then(body=>{
      if(!mediaCurrent||mediaCurrent.src!==src)return;
      textEl.textContent=body.length>200000?`${body.slice(0,200000)}\n\n… preview truncated (${formatBytes(body.length)} total).`:(body||'(empty file)');applyAutoDirection(textEl,textEl.textContent);
    }).catch(()=>{if(mediaCurrent?.src===src)textEl.textContent='Preview could not be loaded. Use Download to open the file.';});
  }
  dialog.showModal();
}
const mediaOverlayEl=$('#media-overlay');
mediaOverlayEl.addEventListener('pointerdown',e=>{
  if(!mediaEditor)return;e.preventDefault();
  try{mediaOverlayEl.setPointerCapture(e.pointerId);}catch{}
  const point=canvasPoint(e),tool=mediaEditor.tool;
  if(tool==='select'){
    const hit=[...mediaEditor.objects].reverse().find(obj=>pointInObject(obj,point));
    if(hit){
      mediaEditor.selectedId=hit.id;mediaEditor.selection=null;
      const crop=$('#media-crop');if(crop)crop.hidden=true;
      updateObjectControl();drawOverlay();return;
    }
    if(mediaEditor.selectedId){mediaEditor.selectedId=null;updateObjectControl();drawOverlay();}
  }else if(tool==='text'){
    const input=$('#media-text-input'),value=input.value.trim();
    if(!value){toast('Type the text you want to add first.');input.focus();return;}
    pushHistory();
    const {color,size}=mediaEditor;
    const obj={id:mediaEditor.nextObjectId++,type:'text',x:point.x,y:point.y,text:value,color,size,scale:1};
    mediaEditor.objects.push(obj);mediaEditor.selectedId=obj.id;mediaEditor.selection=null;
    const crop=$('#media-crop');if(crop)crop.hidden=true;
    input.value='';updateObjectControl();drawOverlay();
    return;
  }
  mediaEditor.drawing=true;mediaEditor.start=point;mediaEditor.current=point;mediaEditor.last=point;
  if(tool==='pen'||tool==='eraser'){
    pushHistory();
    const {ctx,color,size}=mediaEditor;
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=tool==='eraser'?size*2:size;
    if(tool==='eraser')ctx.globalCompositeOperation='destination-out';
    ctx.strokeStyle=color;ctx.fillStyle=color;
    ctx.beginPath();ctx.arc(point.x,point.y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();
  }else{
    drawOverlay();
  }
});
mediaOverlayEl.addEventListener('pointermove',e=>{
  if(!mediaEditor||!mediaEditor.drawing)return;
  const point=canvasPoint(e),tool=mediaEditor.tool;
  if(tool==='pen'||tool==='eraser'){
    const {ctx,last}=mediaEditor;
    ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(point.x,point.y);ctx.stroke();
    mediaEditor.last=point;
  }else{
    mediaEditor.current=point;drawOverlay();
  }
});
function finishMediaStroke(){
  if(!mediaEditor||!mediaEditor.drawing)return;
  mediaEditor.drawing=false;
  const {tool,start,current,ctx,color,size}=mediaEditor;
  if(tool==='pen'||tool==='eraser'){ctx.restore();drawOverlay();}
  else if(tool==='select'){
    const rect=normalizeRect(start,current);
    mediaEditor.selection=rect.w>=4&&rect.h>=4?rect:null;
    const crop=$('#media-crop');if(crop)crop.hidden=!mediaEditor.selection;
    drawOverlay();
  }else if(tool==='rect'){
    const rect=normalizeRect(start,current);
    if(rect.w>=2&&rect.h>=2){
      pushHistory();
      const obj={id:mediaEditor.nextObjectId++,type:'rect',x:rect.x,y:rect.y,w:rect.w,h:rect.h,color,size,scale:1};
      mediaEditor.objects.push(obj);mediaEditor.selectedId=obj.id;updateObjectControl();
    }
    drawOverlay();
  }else if(tool==='arrow'){
    if(Math.hypot(current.x-start.x,current.y-start.y)>=3){
      pushHistory();
      const obj={id:mediaEditor.nextObjectId++,type:'arrow',x1:start.x,y1:start.y,x2:current.x,y2:current.y,color,size,scale:1};
      mediaEditor.objects.push(obj);mediaEditor.selectedId=obj.id;updateObjectControl();
    }
    drawOverlay();
  }else if(tool==='blur'){
    const rect=normalizeRect(start,current);
    if(rect.w>=4&&rect.h>=4){pushHistory();try{pixelate(rect.x,rect.y,rect.w,rect.h);}catch{toast('This image cannot be edited here.');}}
    drawOverlay();
  }else drawOverlay();
  mediaEditor.start=null;mediaEditor.current=null;mediaEditor.last=null;
}
mediaOverlayEl.addEventListener('pointerup',finishMediaStroke);
mediaOverlayEl.addEventListener('pointercancel',finishMediaStroke);
$$('#media-toolbar [data-media-tool]').forEach(button=>button.onclick=()=>setMediaTool(button.dataset.mediaTool));
$('#media-color').oninput=e=>{if(mediaEditor)mediaEditor.color=e.target.value||'#ff4d4f';};
$('#media-size').oninput=e=>{if(mediaEditor)mediaEditor.size=Math.max(1,Number(e.target.value)||4);};
$('#media-crop').onclick=mediaCrop;
$('#media-rotate').onclick=mediaRotate;
$('#media-undo').onclick=mediaUndo;
$('#media-redo').onclick=mediaRedo;
$('#media-clear').onclick=mediaReset;
$('#media-attach').onclick=attachEditedImage;
$('#media-save').onclick=()=>downloadEditedImage(true);
$('#media-download').onclick=e=>{if(!mediaEditor)return;e.preventDefault();downloadEditedImage(false);};
$('#media-zoom-out').onclick=()=>{if(mediaEditor)zoomMedia(mediaEditor.zoom-10);};
$('#media-zoom-in').onclick=()=>{if(mediaEditor)zoomMedia(mediaEditor.zoom+10);};
$('#media-zoom-range').oninput=e=>{if(mediaEditor)zoomMedia(Number(e.target.value)||100);};
$('#media-zoom-label').onclick=()=>{if(mediaEditor)zoomMedia(100);};
$('#media-zoom-fit').onclick=()=>{if(mediaEditor)fitMediaZoom();};
$('#media-object-smaller').onclick=()=>{if(!mediaEditor)return;const obj=mediaEditor.objects.find(o=>o.id===mediaEditor.selectedId);if(obj)setSelectedScale((Number(obj.scale)||1)-0.1,{history:true});};
$('#media-object-larger').onclick=()=>{if(!mediaEditor)return;const obj=mediaEditor.objects.find(o=>o.id===mediaEditor.selectedId);if(obj)setSelectedScale((Number(obj.scale)||1)+0.1,{history:true});};
$('#media-object-scale').oninput=e=>{
  if(!mediaEditor)return;
  const obj=mediaEditor.objects.find(o=>o.id===mediaEditor.selectedId);if(!obj)return;
  if(!mediaEditor.scalePushed){pushHistory();mediaEditor.scalePushed=true;}
  obj.scale=Math.min(3,Math.max(0.25,Math.round((Number(e.target.value)||100))/100));
  updateObjectControl();drawOverlay();
};
$('#media-object-scale').onchange=()=>{if(mediaEditor)mediaEditor.scalePushed=false;};
$('#media-delete-object').onclick=()=>{
  if(!mediaEditor)return;
  const index=mediaEditor.objects.findIndex(o=>o.id===mediaEditor.selectedId);if(index<0)return;
  pushHistory();mediaEditor.objects.splice(index,1);mediaEditor.selectedId=null;updateObjectControl();drawOverlay();
};
$('#media-close').onclick=closeMediaViewer;
$('#media-dialog').addEventListener('click',e=>{if(e.target===$('#media-dialog'))closeMediaViewer();});
$('#media-dialog').addEventListener('close',()=>{
  const dialog=$('#media-dialog');if(dialog.open)return;
  const video=$('#media-video');if(video){try{video.pause();}catch{}video.removeAttribute('src');}
  resetMediaDialogUi();mediaEditor=null;mediaCurrent=null;
});
document.addEventListener('keydown',e=>{
  if(!mediaEditor||!$('#media-dialog')?.open)return;
  const target=e.target;
  if(target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.isContentEditable))return;
  const key=String(e.key||'').toLowerCase();
  if((e.ctrlKey||e.metaKey)&&key==='z'){e.preventDefault();if(e.shiftKey)mediaRedo();else mediaUndo();}
  else if((e.ctrlKey||e.metaKey)&&key==='y'){e.preventDefault();mediaRedo();}
});
window.addEventListener('resize',()=>{if(mediaEditor&&mediaEditor.fitMode&&$('#media-dialog')?.open)fitMediaZoom();});
$('#stop').onclick=async()=>{try{await api(`/api/sessions/${state.current.id}/cancel`,{});state.canResume=true;syncComposer();}catch(e){toast(e.message);}};
$$('[data-suggestion]').forEach(b=>b.onclick=()=>{$('#prompt').value=b.dataset.suggestion;$('#prompt').dispatchEvent(new Event('input'));$('#prompt').focus();});

function renderProviders(){
  $('#provider-grid').innerHTML=Object.entries(state.providers).filter(([,p])=>!p.virtual).map(([id,p])=>{
    const accounts=profilesForProvider(id),connected=accounts.length>0;
    return `<button type="button" class="provider-option ${state.selectedProvider===id?'selected':''}" data-provider="${id}" aria-pressed="${state.selectedProvider===id}"><span class="provider-monogram">${escape(p.short)}</span><strong>${escape(p.name)}${accounts.length>1?` <span class="account-count">${accounts.length}</span>`:''}</strong><small>${escape(p.description)}</small>${connected?`<span class="connected-mark">${icon('check')}</span>`:''}</button>`;
  }).join('');
  $$('[data-provider]').forEach(b=>b.onclick=()=>selectProvider(b.dataset.provider));
}
function renderProviderAccounts(){
  const baseId=state.selectedProvider,p=state.providers[baseId],accounts=profilesForProvider(baseId);
  $('#provider-accounts-title').textContent=`${p?.name||baseId} accounts`;
  $('#provider-accounts').innerHTML=accounts.length?accounts.map(([pid,prof])=>{
    const isActive=state.config.active===pid,isSelected=!state.editingNewAccount&&state.selectedProfileId===pid;
    const models=profileModels(prof);
    return `<div class="provider-account ${isSelected?'selected':''} ${isActive?'active':''}" data-account="${escape(pid)}"><span class="account-monogram">${escape((prof.name||p?.short||'A').slice(0,2).toUpperCase())}</span><div class="account-copy"><strong>${escape(prof.name||pid)}${isActive?'<span class="tag active-tag">Active</span>':''}</strong><small>${escape(prof.model||'No model')}${models.length>1?` · ${models.length} models`:''} · ${escape(prof.baseUrl||'')}</small></div><div class="account-actions"><button type="button" class="secondary" data-account-edit="${escape(pid)}">Edit</button>${isActive?'':`<button type="button" class="secondary" data-account-use="${escape(pid)}">Use</button>`}<button type="button" class="icon-btn delete-session" data-account-delete="${escape(pid)}" aria-label="Delete ${escape(prof.name||pid)}" title="Delete account">${icon('trash')}</button></div></div>`;
  }).join(''):`<p class="muted">No ${escape(p?.name||'')} account saved yet. Fill in the form below and press “Save connection”.</p>`;
  $$('#provider-accounts [data-account-edit]').forEach(b=>b.onclick=()=>selectProvider(baseId,b.dataset.accountEdit));
  $$('#provider-accounts [data-account-use]').forEach(b=>b.onclick=()=>useAccount(b.dataset.accountUse,b));
  $$('#provider-accounts [data-account-delete]').forEach(b=>b.onclick=()=>deleteAccount(b.dataset.accountDelete,b));
}
async function useAccount(pid,button){
  try{await busy(button,async()=>{
    state.config=await api('/api/config/active',{provider:pid});
    const prof=state.config.profiles[pid];
    selectProvider(baseProviderId(pid,prof),pid);updateHeader();renderModelSwitcher();
    toast(`${profileLabel(pid,prof)} is now the active account.`);
  });}catch(e){toast(e.message);}
}
async function deleteAccount(pid,button){
  const prof=state.config.profiles[pid];if(!prof)return;
  if(!await confirmAction('Delete account?',`Remove “${prof.name||pid}” from saved accounts? Its credential and model list will be deleted.`,'Delete'))return;
  try{await busy(button,async()=>{
    state.config=await api('/api/config/delete',{provider:pid});
    const baseId=baseProviderId(pid,prof);
    if(state.selectedProfileId===pid){state.selectedProfileId=null;state.selectedModels=[];}
    selectProvider(baseId);updateHeader();renderModelSwitcher();toast('Account removed.');
  });}catch(e){toast(e.message);}
}
let freeSettingsRequest=0;
async function autoDiscoverFreeModelsForSettings(){
  const baseId=state.selectedProvider,profileId=state.selectedProfileId,saved=currentSavedProfile(),p=state.providers[baseId];
  if(!saved||!p||p.virtual||saved.auth==='login'||state.editingNewAccount)return;
  if(!p.local&&baseId!=='custom'&&!saved.hasKey)return;
  const requestId=++freeSettingsRequest;
  formMessage('#provider-message','Discovering free models automatically…');
  try{
    const data=await api('/api/models',{profileId,freeOnly:true});
    if(requestId!==freeSettingsRequest||state.selectedProvider!==baseId||state.selectedProfileId!==profileId||state.editingNewAccount)return;
    state.models=Array.isArray(data.models)?data.models:[];
    state.freeModels=state.models.slice();
    renderModelCheckList();
    const count=state.models.length;
    if(count)formMessage('#provider-message',`${count} free model${count===1?'':'s'} discovered automatically. Tick the ones you want to keep.`);
    else if(data.local||data.freeTier)formMessage('#provider-message','No free chat models were found for this provider. Press “Discover models” to list all models.');
    else formMessage('#provider-message','This provider does not list free models. Press “Discover models” to list all models.');
  }catch{
    if(requestId!==freeSettingsRequest||state.selectedProvider!==baseId||state.selectedProfileId!==profileId)return;
    formMessage('#provider-message','');
  }
}
function selectProvider(id,profileId=null){
  const rawProfile=state.config.profiles[id];
  const baseId=rawProfile?baseProviderId(id,rawProfile):id;
  const p=state.providers[baseId];if(!p)return;
  const accounts=profilesForProvider(baseId);
  if(!profileId){
    if(rawProfile&&baseId!==id)profileId=id;
    else if(accounts.some(([pid])=>pid===state.config.active))profileId=state.config.active;
    else if(accounts.length)profileId=accounts[0][0];
    else profileId=baseId;
  }
  const saved=state.config.profiles[profileId]||null;
  state.selectedProvider=baseId;state.selectedProfileId=profileId;state.editingNewAccount=false;
  state.models=[];state.freeModels=[];state.selectedModels=profileModels(saved);freeSettingsRequest++;
  renderProviders();renderProviderAccounts();
  $('#provider-title').textContent=saved?.name&&saved.name!==p.name?saved.name:p.name;
  $('#transport-tag').textContent=p.transport==='anthropic'?'Direct Messages API':'Local compatibility adapter';
  $('#provider-note').textContent=baseId==='anthropic'?'Use an API key in the studio, or choose account login for terminal sessions.':p.transport==='openai'?'The official agent connects through a local protocol adapter. Extended thinking and provider-specific server tools are not supported.':'This provider exposes an Anthropic-compatible endpoint. Model capabilities vary.';
  $('#account-name').value=saved&&saved.name&&saved.name!==p.name?saved.name:'';
  $('#base-url').value=saved?.baseUrl||p.baseUrl;$('#api-key').value='';setApiKeyVisibility(false);$('#api-key').placeholder=saved?.hasKey?'Credential saved · leave blank to keep':'Enter your provider API key';$('#key-saved').textContent=saved?.hasKey?'· saved':'';
  $('#model-name').value=saved?.model||p.defaultModel||'';$('#context-window').value=saved?.contextWindow||'';$('#auth').value=saved?.auth||'api';$('#auth-field').hidden=baseId!=='anthropic';$('#model-results').hidden=true;formMessage('#provider-message','');updateAuthField();updateAdapterFields(true);renderSelectedModels();renderModelCheckList();
  autoDiscoverFreeModelsForSettings();
}
function startNewAccount(){
  const baseId=state.selectedProvider,p=state.providers[baseId];if(!p)return;
  freeSettingsRequest++;
  state.editingNewAccount=true;state.selectedProfileId=null;state.models=[];state.freeModels=[];state.selectedModels=[];
  renderProviderAccounts();
  $('#provider-title').textContent=`New ${p.name} account`;
  $('#account-name').value='';$('#base-url').value=p.baseUrl;$('#api-key').value='';setApiKeyVisibility(false);$('#api-key').placeholder='Enter your provider API key';$('#key-saved').textContent='';
  $('#model-name').value=p.defaultModel||'';$('#context-window').value='';$('#auth').value='api';$('#auth-field').hidden=baseId!=='anthropic';$('#model-results').hidden=true;formMessage('#provider-message','');updateAuthField();updateAdapterFields(true);renderSelectedModels();renderModelCheckList();
  $('#account-name').focus();
}
$('#add-account').onclick=startNewAccount;
function updateAdapterFields(loadSaved=false){
  const p=state.providers[state.selectedProvider];const saved=currentSavedProfile();
  const supportsExternal=p?.transport==='openai';
  $('#adapter-field').hidden=!supportsExternal;
  if(loadSaved||!supportsExternal)$('#adapter-choice').value=supportsExternal?(saved?.adapter||'builtin'):'builtin';
  const external=supportsExternal&&$('#adapter-choice').value==='external';
  $('#tool-format-field').hidden=!external;$('#alias-field').hidden=!external;
  if(loadSaved){$('#tool-format').value=saved?.toolFormat||'native';$('#alias-opus').value=saved?.modelAliases?.opus||'';$('#alias-sonnet').value=saved?.modelAliases?.sonnet||'';$('#alias-haiku').value=saved?.modelAliases?.haiku||'';}
}
$('#adapter-choice').onchange=()=>updateAdapterFields();
function setApiKeyVisibility(visible){const input=$('#api-key'),button=$('#toggle-api-key');input.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',visible?'Hide API credential':'Show API credential');button.title=visible?'Hide API credential':'Show API credential';button.innerHTML=icon(visible?'eye-off':'eye');}
$('#toggle-api-key').onclick=async()=>{
  const reveal=$('#api-key').type==='password',saved=currentSavedProfile(),id=state.selectedProfileId||state.selectedProvider;
  if(reveal&&!$('#api-key').value&&saved?.hasKey){try{$('#api-key').value=(await api(`/api/config/key?provider=${encodeURIComponent(id)}`)).key||'';}catch(error){toast(error.message);return;}}
  setApiKeyVisibility(reveal);
};
function updateAuthField(){const login=state.selectedProvider==='anthropic'&&$('#auth').value==='login';$('#key-field').hidden=login;$('#discover-models').disabled=login;$('#test-connection').disabled=login;$('#base-url').readOnly=login;if(login)$('#base-url').value=state.providers.anthropic.baseUrl;}
$('#auth').onchange=updateAuthField;
function normalizeSelectedModels(){
  const seen=new Set(),out=[];
  for(const raw of state.selectedModels||[]){const m=String(raw??'').trim();if(!m||seen.has(m))continue;seen.add(m);out.push(m);}
  state.selectedModels=out;return out;
}
function renderSelectedModels(){
  const models=normalizeSelectedModels();
  $('#selected-models-count').textContent=models.length?`${models.length} selected`:'None selected';
  $('#selected-models').innerHTML=models.length?models.map(m=>`<span class="model-chip">${escape(m)}<button type="button" data-remove-model="${escape(m)}" aria-label="Remove ${escape(m)}">${icon('close')}</button></span>`).join(''):'<span class="muted">No extra models yet. Add one below or discover models from the provider.</span>';
  $$('#selected-models [data-remove-model]').forEach(b=>b.onclick=()=>removeSelectedModel(b.dataset.removeModel));
}
function addSelectedModel(value,{primary=false}={}){
  const model=String(value??'').trim();if(!model)return false;
  if(!state.selectedModels.includes(model))state.selectedModels.push(model);
  if(primary||!$('#model-name').value.trim())$('#model-name').value=model;
  renderSelectedModels();renderModelCheckList();return true;
}
function removeSelectedModel(model){
  state.selectedModels=state.selectedModels.filter(m=>m!==model);
  if($('#model-name').value.trim()===model)$('#model-name').value=state.selectedModels[0]||'';
  renderSelectedModels();renderModelCheckList();
}
function availableModelIds(){
  const ids=[];
  for(const m of state.models){const id=typeof m==='string'?m:m?.id;if(id&&!ids.includes(id))ids.push(id);}
  for(const m of state.selectedModels)if(m&&!ids.includes(m))ids.push(m);
  const typed=$('#model-name').value.trim();if(typed&&!ids.includes(typed))ids.push(typed);
  return ids;
}
function renderModelCheckList(){
  const ids=availableModelIds(),box=$('#model-check-list');
  const freeSet=new Set([...(state.freeModels||[]).map(m=>typeof m==='string'?m:m?.id),...state.models.filter(m=>m?.free).map(m=>m.id)].filter(Boolean));
  box.hidden=!ids.length;
  box.innerHTML=ids.map(id=>`<label class="model-check"><input type="checkbox" data-check-model="${escape(id)}" ${state.selectedModels.includes(id)?'checked':''}><span>${escape(id)}${freeSet.has(id)?' <small class="tag subtle model-free-tag">Free</small>':''}</span></label>`).join('');
  $$('#model-check-list [data-check-model]').forEach(input=>input.onchange=()=>{
    const model=input.dataset.checkModel;
    if(input.checked){if(!state.selectedModels.includes(model))state.selectedModels.push(model);if(!$('#model-name').value.trim())$('#model-name').value=model;}
    else{state.selectedModels=state.selectedModels.filter(m=>m!==model);if($('#model-name').value.trim()===model)$('#model-name').value=state.selectedModels[0]||'';}
    renderSelectedModels();renderModelCheckList();
  });
}
$('#models-select-all').onclick=()=>{
  for(const id of availableModelIds())if(!state.selectedModels.includes(id))state.selectedModels.push(id);
  if(!$('#model-name').value.trim()&&state.selectedModels.length)$('#model-name').value=state.selectedModels[0];
  renderSelectedModels();renderModelCheckList();
};
$('#models-clear').onclick=()=>{state.selectedModels=[];$('#model-name').value='';renderSelectedModels();renderModelCheckList();};
function providerInput(){
  const id=state.selectedProvider,saved=currentSavedProfile();
  const models=normalizeSelectedModels().slice(),primary=$('#model-name').value.trim();
  if(primary&&!models.includes(primary))models.unshift(primary);
  const model=primary||models[0]||'';
  const value={provider:id,auth:id==='anthropic'?$('#auth').value:'api',baseUrl:$('#base-url').value.trim(),model,models,contextWindow:$('#context-window').value.trim()};
  value.name=$('#account-name').value.trim();
  if(state.editingNewAccount)value.newAccount=true;
  else if(state.selectedProfileId&&state.selectedProfileId!==id)value.profileId=state.selectedProfileId;
  if($('#api-key').value||!saved?.hasKey)value.key=$('#api-key').value;
  const p=state.providers[id];
  if(p?.transport==='openai'){
    value.adapter=$('#adapter-choice').value||'builtin';
    if(value.adapter==='external'){
      value.toolFormat=$('#tool-format').value||'native';
      const aliases={opus:$('#alias-opus').value.trim(),sonnet:$('#alias-sonnet').value.trim(),haiku:$('#alias-haiku').value.trim()};
      for(const k of Object.keys(aliases))if(!aliases[k])delete aliases[k];
      if(Object.keys(aliases).length)value.modelAliases=aliases;
    }
  }
  return value;
}
$('#discover-models').onclick=()=>busy($('#discover-models'),async()=>{
  const typed=$('#model-name').value.trim();if(typed)addSelectedModel(typed,{primary:true});
  freeSettingsRequest++;
  try{
    const data=await api('/api/models',providerInput());
    state.models=Array.isArray(data.models)?data.models:[];
    state.freeModels=Array.isArray(data.freeModels)?data.freeModels:[];
    renderModels();renderModelCheckList();
    const freeCount=state.freeModels.length;
    formMessage('#provider-message',`${state.models.length} models discovered${freeCount?` (${freeCount} free)`:''}. Tick the ones you want to keep.`);
  }
  catch(e){formMessage('#provider-message',e.message,true);throw e;}
}).catch(()=>{});
$('#test-connection').onclick=()=>busy($('#test-connection'),async()=>{formMessage('#provider-message','Testing endpoint and credential…');try{const result=await api('/api/connection/test',providerInput());formMessage('#provider-message',result.message);}catch(error){formMessage('#provider-message',error.message,true);throw error;}}).catch(()=>{});
function renderModels(){
  const query=$('#model-name').value.toLowerCase();
  const freeSet=new Set((state.freeModels||[]).map(m=>typeof m==='string'?m:m?.id).filter(Boolean));
  const items=state.models.map(m=>typeof m==='string'?{id:m,name:m}:m).filter(m=>m?.id&&(m.id.toLowerCase().includes(query)||String(m.name||m.id).toLowerCase().includes(query))).slice(0,100);
  $('#model-results').hidden=!state.models.length;
  $('#model-results').innerHTML=items.length?items.map(m=>{
    const isFree=m.free===true||freeSet.has(m.id);
    const meta=[isFree?'Free':'',m.contextWindow?`${tokenCount(m.contextWindow)} context`:''].filter(Boolean).join(' · ');
    return `<button type="button" data-model="${escape(m.id)}" data-context-window="${escape(m.contextWindow||'')}"><span>${escape(m.id)}</span>${meta?`<small>${escape(meta)}</small>`:''}</button>`;
  }).join(''):'<p>No matching models. You can enter an identifier manually.</p>';
  $$('#model-results [data-model]').forEach(b=>b.onclick=()=>{
    $('#model-name').value=b.dataset.model;
    if(b.dataset.contextWindow)$('#context-window').value=b.dataset.contextWindow;
    addSelectedModel(b.dataset.model,{primary:true});$('#model-results').hidden=true;
  });
}
$('#model-name').oninput=()=>{renderModels();renderModelCheckList();};
$('#model-name').onfocus=()=>{if(state.models.length)renderModels();};
$('#model-name').onchange=()=>{const value=$('#model-name').value.trim();if(value)addSelectedModel(value,{primary:true});};
$('#provider-form').onsubmit=e=>{
  e.preventDefault();
  const typed=$('#model-name').value.trim();if(typed)addSelectedModel(typed,{primary:true});
  if(!$('#model-name').value.trim()&&state.selectedModels.length)$('#model-name').value=state.selectedModels[0];
  busy($('#provider-form button[type=submit]'),async()=>{
    try{
      const result=await api('/api/config',providerInput());
      state.config=result;const activeId=result.active;
      state.editingNewAccount=false;state.selectedProfileId=activeId;state.selectedModels=profileModels(result.profiles[activeId]);
      resetSession();selectProvider(baseProviderId(activeId,result.profiles[activeId]),activeId);updateHeader();renderModelSwitcher();
      formMessage('#provider-message','Connection saved. Start a new session when you’re ready.');
      toast('Provider saved. Your next session will use this connection.');
    }catch(err){formMessage('#provider-message',err.message,true);}
  });
};
async function loadSystem(){
  const data=await api('/api/system');state.runtime=data.runtime;updateHeader();
  $('#system-grid').innerHTML=[['Snok Code AI',displayRuntimeVersion(data.runtime.version)||'Not installed'],['Agent SDK',data.runtime.sdk],['Platform',data.runtime.platform],['Bundled Node.js',data.runtime.node]].map(([k,v])=>`<div class="system-stat"><span>${escape(k)}</span><strong>${escape(v)}</strong></div>`).join('');
  $('#ollama-status').textContent=data.local.online?'Online':data.local.installed?'Installed · stopped':'Not installed';$('#local-start').disabled=data.local.online||!data.local.installed;$('#local-stop').disabled=!data.local.owned;
  renderHardware(data.hardware);state.lights=Object.fromEntries(data.local.models.map(m=>[m.name,{state:m.fit?.state,running:!!m.running}]));renderModelSwitcher();
  $('#local-model-list').innerHTML=data.local.models.length?data.local.models.map(m=>`<div class="local-model"><strong>${lightDot(m.fit,m.running)}${escape(m.name)}</strong><small>${(m.size/1e9).toFixed(1)} GB${m.running?' · running':''}</small></div>`).join(''):'<p class="muted">No local models available. Start your server or download a model below.</p>';
  renderCatalog(data.local.models);loadAutoFree();loadModelFiles();
  $('#local-command').textContent=data.runtime.platform.startsWith('win32')?'.\\START.bat local-setup':'bash start.sh local-setup';
  $('#log-buttons').innerHTML=data.logs.length?data.logs.map(name=>`<button class="secondary" data-log="${escape(name)}">${icon('terminal')}${escape(name)}</button>`).join(''):'<p class="muted">No logs yet.</p>';
  $$('[data-log]').forEach(b=>b.onclick=async()=>{try{$('#log-output').textContent=(await api(`/api/log?name=${encodeURIComponent(b.dataset.log)}`)).text||'This log is empty.';}catch(e){toast(e.message);}});
}
$('#system-refresh').onclick=()=>loadSystem().catch(e=>toast(e.message));
$('#copy-local-command').onclick=()=>navigator.clipboard.writeText($('#local-command').textContent).then(()=>toast('Setup command copied.'));
for(const [id,action]of[['local-start','start'],['local-stop','stop']])$(`#${id}`).onclick=()=>busy($(`#${id}`),async()=>{await api('/api/local',{action});await loadSystem();toast(action==='start'?'Server is starting. Refresh to check its status.':'Owned server stopped.');}).catch(()=>{});
$('#pull-form').onsubmit=async e=>{e.preventDefault();const model=$('#pull-name').value.trim();if(!await confirmAction('Download a local model?',`Download ${model}? This may consume many gigabytes of storage and network traffic. The download is managed by your local Ollama server.`,'Download'))return;busy($('#pull-form button'),async()=>{formMessage('#pull-status','Downloading model. Keep this page open; large models may take a while.');await pullWithProgress(model,'#pull-status');formMessage('#pull-status','Model downloaded. Select it in Providers → Ollama.');await loadSystem();}).catch(e=>formMessage('#pull-status',e.message,true));};

// ---- Hardware lights: green = can run here, red = not enough hardware, blue = running now ----
const LIGHT_EMOJI={ok:'🟢',no:'🔴',run:'🔵',unknown:'⚪'};
const lightState=(fit,running)=>running?'run':fit?.state==='ok'?'ok':fit?.state==='no'?'no':'unknown';
function lightDot(fit,running){const st=lightState(fit,running),tip=running?'Running now':(fit?.note||'Hardware check not available');return `<span class="light light-${st}" role="img" aria-label="${escape(tip)}" title="${escape(tip)}"></span>`;}
const lightFor=name=>{const l=state.lights?.[name]||state.lights?.[`${name}:latest`];return l?{state:l.state,running:l.running}:null;};
async function refreshLights(){try{state.lights=(await api('/api/local/lights')).models||{};}catch{state.lights={};}renderModelSwitcher();}
function renderHardware(hw){
  const gb=b=>`${(b/1024**3).toFixed(b>=10*1024**3?0:1)} GB`;
  if(!hw){$('#hardware-info').innerHTML='<p class="muted">Hardware could not be detected.</p>';$('#hardware-accel').textContent='Unknown';return;}
  $('#hardware-accel').textContent=hw.acceleration==='CPU'?'CPU only':`${hw.acceleration} acceleration`;
  const gpus=hw.gpus.length?hw.gpus.map(g=>`${g.name}${g.vramTotal?` · ${g.unified?'unified memory':gb(g.vramTotal)}`:''}`).join('; '):'No dedicated GPU found';
  $('#hardware-info').innerHTML=[['Processor',`${hw.cpu.model} · ${hw.cpu.cores} threads`],['Memory',`${gb(hw.memory.total)} total · ${gb(hw.memory.free)} free`],['Graphics',gpus],['System',`${hw.platform} · ${hw.arch}`]].map(([k,v])=>`<div class="system-stat"><span>${escape(k)}</span><strong>${escape(v)}</strong></div>`).join('');
}

// ---- Download tray: one card per download with an exact progress bar ----
const fmtSize=bytes=>bytes>=1e9?`${(bytes/1e9).toFixed(2)} GB`:bytes>=1e6?`${(bytes/1e6).toFixed(bytes>=1e8?0:1)} MB`:bytes>0?`${Math.max(1,Math.round(bytes/1e3))} KB`:'0 MB';
const fmtCount=n=>n>=1e6?`${(n/1e6).toFixed(1)}M`:n>=1e3?`${(n/1e3).toFixed(1)}K`:String(n);
const fmtEta=sec=>!Number.isFinite(sec)||sec<0?'':sec<60?`${Math.ceil(sec)} s`:sec<3600?`${Math.ceil(sec/60)} min`:`${Math.floor(sec/3600)} h ${Math.ceil(sec%3600/60)} min`;
state.dlDone=new Set();state.pullWaiters=new Map();state.pullSelectors=new Map();state.trayTimer=null;
function trayCard(id){
  const tray=$('#download-tray');let el=[...tray.children].find(c=>c.dataset.dl===id);
  if(!el){el=document.createElement('div');el.className='dl-card';el.dataset.dl=id;el.innerHTML='<div class="dl-head"><strong class="dl-title"></strong><span class="dl-pct"></span></div><div class="dl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><div class="dl-fill"></div></div><div class="dl-meta"></div><div class="dl-warn" role="alert" hidden></div><div class="dl-actions"></div>';tray.appendChild(el);}
  return el;
}
function trayUpdate(id,{title,percent=0,meta='',state:st='downloading',warn='',actions=[]}){
  const el=trayCard(id);el.className=`dl-card dl-${st}`;
  const pct=Math.max(0,Math.min(100,percent));
  $('.dl-title',el).textContent=title;$('.dl-title',el).title=title;$('.dl-pct',el).textContent=`${pct.toFixed(1)}%`;
  $('.dl-fill',el).style.width=`${pct}%`;$('.dl-bar',el).setAttribute('aria-valuenow',pct.toFixed(1));
  $('.dl-meta',el).textContent=meta;
  const w=$('.dl-warn',el);w.hidden=!warn;w.textContent=warn;
  const box=$('.dl-actions',el);box.innerHTML='';
  for(const a of actions){const b=document.createElement('button');b.type='button';b.className=a.primary?'primary':'secondary';b.textContent=a.label;b.onclick=a.run;box.appendChild(b);}
}
function trayRemove(id){const el=trayCard(id);el.classList.add('dl-hide');setTimeout(()=>el.remove(),450);}
function trayDone(id,title){trayUpdate(id,{title,percent:100,state:'done',meta:'Download complete'});const el=trayCard(id);setTimeout(()=>{el.classList.add('dl-hide');setTimeout(()=>el.remove(),450);},1600);}
const ACTIVE_FILE=new Set(['queued','downloading','verifying','retrying']);
function fileJobToTray(j){
  const id=j.id,pct=j.percent||0,bytes=j.size?`${fmtSize(j.received)} of ${fmtSize(j.size)}`:fmtSize(j.received);
  const act=(label,action,primary)=>({label,primary,run:()=>api(`/api/downloads/${id}/${action}`,{}).then(pollTray).catch(e=>toast(e.message))});
  if(j.state==='downloading'||j.state==='queued')trayUpdate(id,{title:j.label,percent:pct,meta:j.state==='queued'?'Starting…':`${bytes}${j.speed>0?` · ${fmtSize(j.speed)}/s`:''}${j.etaSec?` · ${fmtEta(j.etaSec)} left`:''}`,actions:[act('Pause','pause'),act('Cancel','cancel')]});
  else if(j.state==='verifying')trayUpdate(id,{title:j.label,percent:100,state:'verifying',meta:'Verifying file integrity…'});
  else if(j.state==='retrying')trayUpdate(id,{title:j.label,percent:pct,state:'paused',meta:bytes,warn:j.error?.message||'Reconnecting…',actions:[act('Cancel','cancel')]});
  else if(j.state==='paused')trayUpdate(id,{title:j.label,percent:pct,state:'paused',meta:bytes,warn:j.error?.message||`Paused at ${pct.toFixed(1)}%. Press Resume to continue where it stopped.`,actions:[act('Resume','resume',true),act('Cancel','cancel')]});
  else if(j.state==='failed')trayUpdate(id,{title:j.label,percent:pct,state:'failed',meta:bytes,warn:j.error?.message||'The download stopped.',actions:[act('Resume','resume',true),act('Cancel','cancel')]});
  else if(j.state==='done'&&!state.dlDone.has(id)){state.dlDone.add(id);if(state.trayReady){trayDone(id,j.label);toast(`Downloaded ${j.label}`);loadModelFiles();}}
}
function settlePull(model,error){const w=state.pullWaiters.get(model);if(!w)return;state.pullWaiters.delete(model);error?w.reject(new Error(error)):w.resolve();}
function pullJobToTray(j){
  const id=`pull:${j.model}`,pct=j.total?Math.floor(j.completed/j.total*1000)/10:0,sel=state.pullSelectors.get(j.model);
  if(j.state==='downloading'||j.state==='cancelling'){
    const meta=j.total?`${fmtSize(j.completed)} of ${fmtSize(j.total)}${j.speed>0?` · ${fmtSize(j.speed)}/s`:''}${j.speed>0?` · ${fmtEta((j.total-j.completed)/j.speed)} left`:''}`:(j.status||'Starting…');
    trayUpdate(id,{title:j.model,percent:pct,state:/verif|writing/i.test(j.status||'')?'verifying':'downloading',meta:j.state==='cancelling'?'Cancelling…':meta,actions:j.state==='cancelling'?[]:[{label:'Cancel',run:()=>api('/api/local',{action:'pull-cancel',model:j.model}).then(pollTray).catch(e=>toast(e.message))}]});
    if(sel)formMessage(sel,`Downloading ${j.model}: ${pct.toFixed(1)}%`);
  }else if(j.state==='done'){
    const key=`${id}@${j.startedAt}`;if(!state.dlDone.has(key)){state.dlDone.add(key);if(state.trayReady){trayDone(id,j.model);toast(`Downloaded ${j.model}`);loadSystem().catch(()=>{});refreshLights();}}settlePull(j.model);
  }else if(j.state==='failed'){
    trayUpdate(id,{title:j.model,percent:pct,state:'failed',meta:j.total?`${fmtSize(j.completed)} of ${fmtSize(j.total)}`:'',warn:`${j.error||'The download stopped.'} Parts already downloaded are kept.`,actions:[{label:'Resume',primary:true,run:()=>api('/api/local',{action:'pull',model:j.model,confirm:true,background:true}).then(pollTray).catch(e=>toast(e.message))},{label:'Dismiss',run:()=>api('/api/local',{action:'pull-dismiss',model:j.model}).then(pollTray).catch(()=>{})}]});
    if(sel)formMessage(sel,j.error||'The download stopped.',true);settlePull(j.model,j.error||'The download stopped.');
  }
}
async function pollTray(){
  let files=[],pulls=[];
  try{files=(await api('/api/downloads')).jobs;}catch{}
  try{pulls=(await api('/api/local/progress')).jobs||[];}catch{}
  const live=new Set();
  for(const j of files){live.add(j.id);fileJobToTray(j);}
  for(const j of pulls){live.add(`pull:${j.model}`);pullJobToTray(j);}
  [...$('#download-tray').children].forEach(el=>{if(!live.has(el.dataset.dl)&&!el.classList.contains('dl-done')&&!el.classList.contains('dl-hide'))trayRemove(el.dataset.dl);});
  for(const [model,w] of state.pullWaiters)if(!pulls.some(j=>j.model===model)){state.pullWaiters.delete(model);w.reject(new Error('The download was cancelled.'));}
  state.trayReady=true;
  const active=files.some(j=>ACTIVE_FILE.has(j.state))||pulls.some(j=>j.state==='downloading'||j.state==='cancelling');
  if(active&&!state.trayTimer)state.trayTimer=setInterval(pollTray,1000);
  if(!active&&state.trayTimer){clearInterval(state.trayTimer);state.trayTimer=null;}
}
// Starts the download on the server (it keeps going if this page is closed) and resolves when Ollama reports success.
async function pullWithProgress(model,statusSelector){
  const finished=new Promise((resolve,reject)=>state.pullWaiters.set(model,{resolve,reject}));finished.catch(()=>{});
  if(statusSelector)state.pullSelectors.set(model,statusSelector);
  try{await api('/api/local',{action:'pull',model,confirm:true,background:true});}catch(e){state.pullWaiters.delete(model);throw e;}
  pollTray();return finished;
}

// ---- Ready-made model catalog -----------------------------------------------------
const ROLE_LABEL={text:'Text & agent',vision:'Vision',audio:'Audio',decision:'Decision'};
async function renderCatalog(localModels=[]){
  try{
    state.catalog||=await api('/api/catalog');
    const have=new Set(localModels.map(m=>String(m.name).toLowerCase())),cat=state.catalog;
    $('#catalog-total').textContent=`≈${cat.totalGB} GB for all four`;$('#catalog-requirement').textContent=cat.requirement;
    $('#catalog-list').innerHTML=cat.models.map(m=>{const done=have.has(m.model.toLowerCase());
      return `<article class="catalog-item" data-model="${escape(m.model)}"><div class="catalog-head"><div><span class="tag subtle">${escape(ROLE_LABEL[m.role]||m.role)}</span><strong>${lightDot(m.fit,false)}${escape(m.title)}</strong><small>${escape(m.file)}${m.mmproj?' + mmproj':''} · ${m.sizeGB.toFixed(2)} GB</small></div><button type="button" class="secondary" data-catalog-get ${done?'disabled':''}>${done?'Installed':`${icon('download')}Download`}</button></div><p>${escape(m.does)}</p>${m.note?`<p class="catalog-note">${escape(m.note)}</p>`:''}</article>`;}).join('');
    $$('#catalog-list [data-catalog-get]').forEach(b=>b.onclick=()=>catalogDownload([b.closest('.catalog-item').dataset.model],b));
    state.catalogPending=cat.models.filter(m=>!have.has(m.model.toLowerCase()));$('#catalog-all').disabled=!state.catalogPending.length;
  }catch(e){formMessage('#catalog-status',e.message,true);}
}
async function catalogDownload(models,button){
  const cat=state.catalog.models.filter(m=>models.includes(m.model)),gb=cat.reduce((n,m)=>n+m.sizeGB,0).toFixed(2);
  if(!await confirmAction('Download recommended models?',`Download ${cat.map(m=>m.title).join(', ')} (about ${gb} GB)? The download is managed by your local Ollama server.`,'Download'))return;
  button.disabled=true;
  try{for(const m of cat){formMessage('#catalog-status',`Starting ${m.title}…`);await pullWithProgress(m.model,'#catalog-status');}
    formMessage('#catalog-status',`Downloaded: ${cat.map(m=>m.title).join(', ')}. Select a model in Providers → Ollama.`);toast('Download complete.');}
  catch(e){formMessage('#catalog-status',e.message,true);}
  finally{await loadSystem().catch(()=>{});}
}
$('#catalog-all').onclick=()=>catalogDownload((state.catalogPending||[]).map(m=>m.model),$('#catalog-all'));

// ---- Search the model sites (Hugging Face, Ollama library) ----------------------------
function siteItemHtml(r){
  const badge=`<span class="site-badge">${r.site==='huggingface'?'Hugging Face':'Ollama'}</span>`;
  const meta=r.site==='huggingface'?[`${fmtCount(r.downloads||0)} downloads`,`${fmtCount(r.likes||0)} likes`,r.description]:[r.pulls&&`${r.pulls} pulls`,r.capabilities?.join(', '),r.tags&&`${r.tags} tags`];
  const cloudOnly=r.site==='ollama'&&r.capabilities?.includes('cloud')&&!r.sizes?.length,can=r.downloadable&&!cloudOnly;
  return `<article class="hf-item" data-site="${escape(r.site)}" data-id="${escape(r.id)}" data-sizes="${escape((r.sizes||[]).join(','))}"><div class="hf-head"><div><strong>${badge}${escape(r.title)}</strong><small>${meta.filter(Boolean).map(escape).join(' · ')}</small></div><div class="hf-actions"><a class="text-btn" href="${escape(r.url)}" target="_blank" rel="noopener noreferrer">Open</a>${can?`<button type="button" class="secondary" data-site-choose>${icon('download')}Download</button>`:`<span class="tag subtle">${cloudOnly?'Cloud only':'Not downloadable'}</span>`}</div></div>${r.site==='ollama'&&r.description?`<p class="site-desc">${escape(r.description)}</p>`:''}<div class="hf-quants" hidden></div></article>`;
}
async function siteSearch(){
  const query=$('#site-query').value.trim(),site=$('#site-choice').value,gguf=$('#site-gguf').checked;
  formMessage('#site-status','Searching…');$('#site-results').innerHTML='';
  try{
    const {results,errors}=await api(`/api/sites/search?q=${encodeURIComponent(query)}&site=${site}&gguf=${gguf?1:0}`);
    const warn=errors.map(e=>`${e.site}: ${e.message}`).join(' · ');
    formMessage('#site-status',results.length?`${results.length} models found${warn?` — ${warn}`:''}.`:(warn||'No models found. Try other keywords.'),!results.length&&!!warn);
    $('#site-results').innerHTML=results.map(siteItemHtml).join('');
    $$('#site-results [data-site-choose]').forEach(b=>b.onclick=()=>siteChoose(b.closest('.hf-item')));
  }catch(e){formMessage('#site-status',e.message,true);}
}
const chipHtml=(label,size,fit)=>`<button type="button" class="secondary" data-chip="${escape(label)}"><strong>${lightDot(fit,false)}${escape(label)}</strong><small>${size?fmtSize(size):'size unknown'}</small></button>`;
async function siteChoose(item){
  const box=item.querySelector('.hf-quants');
  if(!box.hidden){box.hidden=true;return;}
  box.hidden=false;box.innerHTML='<p class="muted">Loading available versions…</p>';
  const id=item.dataset.id;
  try{
    if(item.dataset.site==='huggingface'){
      const data=await api(`/api/hf/model?id=${encodeURIComponent(id)}`);
      if(!data.quants.length){box.innerHTML='<p class="muted">No downloadable GGUF versions were found in this repository.</p>';return;}
      box.innerHTML=`<p class="muted">Choose a version. Green runs on this computer, red is too big for it. Q4_K_M is a good default. The file is saved in your models folder and the download can be resumed.</p><div class="hf-quant-row">${data.quants.map(q=>chipHtml(q.quant,q.size,q.fit)).join('')}</div>`;
      $$('[data-chip]',box).forEach(b=>b.onclick=()=>siteDownloadHf(id,data.quants.find(q=>q.quant===b.dataset.chip)));
    }else{
      const tags=item.dataset.sizes?item.dataset.sizes.split(','):['latest'];
      const info=await api(`/api/sites/ollama-tags?name=${encodeURIComponent(id)}&tags=${encodeURIComponent(tags.join(','))}`);
      box.innerHTML=`<p class="muted">Choose a size. The model is downloaded by your local Ollama (start it in this page first).</p><div class="hf-quant-row">${info.tags.map(t=>chipHtml(t.tag,t.size,t.fit)).join('')}</div>`;
      $$('[data-chip]',box).forEach(b=>b.onclick=()=>siteDownloadOllama(id,info.tags.find(t=>t.tag===b.dataset.chip)));
    }
  }catch(e){box.innerHTML=`<p class="form-message error">${escape(e.message)}</p>`;}
}
const fitWarning=fit=>fit?.state==='no'?` Warning: ${fit.note}`:'';
async function siteDownloadHf(repo,q){
  if(!await confirmAction('Download this model?',`Download ${repo} (${q.quant}, ${fmtSize(q.size)}) into your models folder? It can be paused and resumed.${fitWarning(q.fit)}`,'Download'))return;
  try{await api('/api/downloads',{repo,quant:q.quant});formMessage('#site-status',`Downloading ${repo} · ${q.quant}. Progress is shown at the bottom right; the file appears in "Your model files" when it is complete.`);pollTray();}
  catch(e){formMessage('#site-status',e.message,true);}
}
async function siteDownloadOllama(name,t){
  const model=t.tag==='latest'?name:`${name}:${t.tag}`;
  if(!await confirmAction('Download this model?',`Download ${model}${t.size?` (${fmtSize(t.size)})`:''}? It is downloaded and kept by your local Ollama.${fitWarning(t.fit)}`,'Download'))return;
  formMessage('#site-status',`Downloading ${model}. Progress is shown at the bottom right.`);
  pullWithProgress(model,'#site-status').then(()=>formMessage('#site-status',`Downloaded ${model}. Select it in Providers → Ollama, or find it in the model picker.`)).catch(e=>formMessage('#site-status',e.message,true));
}
$('#site-form').onsubmit=e=>{e.preventDefault();siteSearch();};

// ---- Switching the chat to another provider (keeps the same session) ---------------
async function switchChatProvider(provider,model=null){
  const body={provider,...(model?{model}:{})};
  if(state.current&&!state.current.legacy){
    const updated=await api(`/api/sessions/${state.current.id}/model`,body);
    state.config=await api('/api/config/active',{provider,...(updated.model?{model:updated.model}:{})});
    Object.assign(state.current,{provider:updated.provider,profileId:updated.profileId,profileName:updated.profileName,model:updated.model,contextWindow:updated.contextWindow,fingerprint:updated.fingerprint,sdkSessionId:updated.sdkSessionId,handoff:updated.handoff});
    const row=state.sessions.find(s=>s.id===state.current.id);if(row)Object.assign(row,{provider:updated.provider,profileId:updated.profileId,profileName:updated.profileName,model:updated.model});
    renderModelSwitcher();renderContextMeter();updateHeader();renderSessions();return true;
  }
  state.config=await api('/api/config/active',body);resetSession();setPage('studio');renderModelSwitcher();updateHeader();return false;
}

// ---- Your model files (models folder) ----------------------------------------------
async function loadModelFiles(){
  try{const {dir,files}=await api('/api/model-files');renderFiles(dir,files);}
  catch(e){formMessage('#files-status',e.message,true);}
}
function renderFiles(dir,files){
  $('#files-dir').textContent=dir;$('#files-count').textContent=`${files.length} file${files.length===1?'':'s'}`;
  $('#files-list').innerHTML=files.length?files.map(f=>{const light=lightFor(f.model),running=!!light?.running;
    return `<div class="file-row" data-file="${escape(f.id)}"><div>${lightDot(f.fit,running)}<span><strong>${escape(f.id)}</strong><small>${fmtSize(f.size)}${f.registered?' · imported in Ollama':''}</small></span></div><button type="button" class="secondary" data-use>${running?'Running':f.registered?'Run':'Use'}</button></div>`;}).join(''):'<p class="muted">The folder is empty. Copy .gguf files into it, or download one with the search below.</p>';
  $$('#files-list [data-use]').forEach(b=>b.onclick=()=>useModelFile(b.closest('.file-row').dataset.file,b));
}
async function useModelFile(id,button){
  formMessage('#files-status',`Loading ${id}… The first time, Ollama imports the file, which can take a minute for large models.`);
  try{
    await busy(button,async()=>{
      const r=await api('/api/model-files/use',{id});state.config=r.config;
      const kept=await switchChatProvider('ollama');
      formMessage('#files-status',`${r.file} is running as ${r.model}${kept?'. This chat now uses it.':'.'}`);toast('Model is running.');
    });
  }catch(e){formMessage('#files-status',e.message,true);}
  await refreshLights();await loadModelFiles();loadSystem().catch(()=>{});
}
$('#files-refresh').onclick=()=>{loadModelFiles();refreshLights();};

// ---- Auto:FREE ---------------------------------------------------------------------
const FREE_KIND={tier:'free tier',free:'OpenRouter free',local:'local'};
async function loadAutoFree(){try{renderAutoFree(await api('/api/autofree'));}catch(e){formMessage('#autofree-status',e.message,true);}}
function renderAutoFree(s){
  state.autofree=s;const activeBase=baseProviderId(state.config.active,state.config.profiles[state.config.active]);
  $('#autofree-tag').textContent=s.enabled?(activeBase==='autofree'?'Active':'Ready'):'Off';
  $('#autofree-auto').checked=s.autoSelect!==false;
  $('#autofree-auto').onchange=async e=>{
    const enabled=e.target.checked;
    try{const r=await api('/api/autofree/auto',{enabled});renderAutoFree(r);formMessage('#autofree-status',enabled?'New free models will be selected automatically.':'New free models will stay off until you enable them.');}
    catch(err){e.target.checked=!enabled;formMessage('#autofree-status',err.message,true);}
  };
  $('#autofree-select-all').onclick=()=>api('/api/autofree/select-all',{enabled:true}).then(r=>{renderAutoFree(r);formMessage('#autofree-status','All free models enabled.');}).catch(e=>formMessage('#autofree-status',e.message,true));
  $('#autofree-clear-all').onclick=()=>api('/api/autofree/select-all',{enabled:false}).then(r=>{renderAutoFree(r);formMessage('#autofree-status','All free models disabled.');}).catch(e=>formMessage('#autofree-status',e.message,true));
  const models=Array.isArray(s.models)?s.models:[];
  $('#autofree-list').innerHTML=models.length?models.map((m,i)=>{
    const paused=m.pausedUntil?Math.max(1,Math.ceil((m.pausedUntil-Date.now())/60000)):0;
    return `<div class="autofree-row ${paused?'paused':''}" data-i="${i}"><div><span class="rank">${i+1}</span><span><strong>${escape(m.providerName)} · ${escape(m.model)}</strong><small>${escape(FREE_KIND[m.kind]||m.kind)}${m.saved?'':' · provider not saved'}${paused?` · <span class="paused-note">paused about ${paused} min (${escape(m.pausedReason||'unavailable')})</span>`:''}</small></span></div><div class="autofree-ctl"><span class="arrows"><button type="button" class="secondary" data-up ${i===0?'disabled':''} aria-label="Move up">▲</button><button type="button" class="secondary" data-down ${i===models.length-1?'disabled':''} aria-label="Move down">▼</button></span><label class="skill-switch"><input type="checkbox" role="switch" data-toggle ${m.enabled?'checked':''} aria-label="Use ${escape(m.model)}"><span class="switch-track" aria-hidden="true"></span></label></div></div>`;}).join(''):'<p class="muted">No free models found yet. Press "Discover free models".</p>';
  const save=async list=>{try{renderAutoFree(await api('/api/autofree/order',{models:list.map(({provider,model,enabled})=>({provider,model,enabled}))}));}catch(e){formMessage('#autofree-status',e.message,true);}};
  $$('#autofree-list .autofree-row').forEach(row=>{const i=Number(row.dataset.i);
    row.querySelector('[data-up]').onclick=()=>{const l=[...models];[l[i-1],l[i]]=[l[i],l[i-1]];save(l);};
    row.querySelector('[data-down]').onclick=()=>{const l=[...models];[l[i+1],l[i]]=[l[i],l[i+1]];save(l);};
    row.querySelector('[data-toggle]').onchange=e=>{const l=models.map((m,j)=>j===i?{...m,enabled:e.target.checked}:m);save(l);};
  });
}
$('#autofree-discover').onclick=()=>busy($('#autofree-discover'),async()=>{
  formMessage('#autofree-status','Looking for free models in your saved providers…');
  const r=await api('/api/autofree/discover',{});renderAutoFree(r);
  const warn=(r.errors||[]).map(e=>`${state.providers[e.provider]?.name||state.providers[e.providerType]?.name||e.provider}: ${e.message}`).join(' · ');
  formMessage('#autofree-status',r.models.length?`${r.models.length} free models found and ranked${warn?` — ${warn}`:''}.`:`No free models found.${warn?` ${warn}`:' Save a provider with a free tier first.'}`,!r.models.length);
}).catch(e=>formMessage('#autofree-status',e.message,true));
$('#autofree-resume').onclick=()=>api('/api/autofree/resume',{}).then(r=>{renderAutoFree(r);formMessage('#autofree-status','Paused models are available again.');}).catch(e=>formMessage('#autofree-status',e.message,true));
$('#autofree-use').onclick=()=>busy($('#autofree-use'),async()=>{
  const r=await api('/api/autofree/enable',{});state.config=r.config;
  if(!state.autofree?.models.length){const d=await api('/api/autofree/discover',{});renderAutoFree(d);}
  const kept=await switchChatProvider('autofree');await loadAutoFree();
  formMessage('#autofree-status',`Auto:FREE is on${kept?' for this chat':''}. Each message uses the best free model and moves to the next one automatically when needed.`);toast('Auto:FREE is on.');
}).catch(e=>formMessage('#autofree-status',e.message,true));

// ---- Notifications & web search settings ---------------------------------------------
$('#notifications-enabled').onchange=async e=>{
  const enabled=e.target.checked;state.notificationsEnabled=enabled;syncNotificationSettings();
  try{await persistPreferences({notificationsEnabled:enabled});formMessage('#notifications-status',enabled?'Top-right notifications are on.':'Top-right notifications are off.');}
  catch(err){formMessage('#notifications-status',err.message,true);}
};
$('#notification-duration').onchange=async e=>{
  const seconds=clampNotificationDuration(e.target.value);state.notificationDurationMs=seconds*1000;syncNotificationSettings();
  try{await persistPreferences({notificationDurationMs:seconds*1000});formMessage('#notifications-status',`Notifications stay visible for ${seconds} seconds.`);}
  catch(err){formMessage('#notifications-status',err.message,true);}
};
$('#notifications-test').onclick=()=>notify({title:'Agent finished',message:'This is a preview notification.',type:'success',force:true,sound:'success'});
$('#notification-sounds-enabled').onchange=async e=>{
  const enabled=e.target.checked;state.notificationSoundsEnabled=enabled;syncNotificationSettings();
  try{await persistPreferences({notificationSoundsEnabled:enabled});formMessage('#notifications-status',enabled?'Notification sounds are on.':'Notification sounds are off.');if(enabled)playNotificationSound('info',true);}
  catch(err){formMessage('#notifications-status',err.message,true);}
};
$('#notification-volume').oninput=e=>{
  const value=Number(e.target.value);state.notificationVolume=Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value))):70;syncNotificationSettings();
};
$('#notification-volume').onchange=async e=>{
  const value=Number(e.target.value);state.notificationVolume=Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value))):70;syncNotificationSettings();
  try{await persistPreferences({notificationVolume:state.notificationVolume});formMessage('#notifications-status',`Notification volume set to ${state.notificationVolume}%.`);playNotificationSound('info',true);}
  catch(err){formMessage('#notifications-status',err.message,true);}
};
$('#notification-sound-preview').onclick=()=>{
  const cue=$('#notification-sound-test').value||'info';playNotificationSound(cue,true);
  formMessage('#notifications-status',`Playing the “${cue}” tone.`);
};
$('#search-engine').onchange=updateSearchFields;
$('#save-search').onclick=()=>busy($('#save-search'),async()=>{
  const engine=$('#search-engine').value,searxngUrl=$('#searxng-url').value.trim(),exaKey=$('#exa-key').value.trim();
  const patch={webSearchEngine:engine,searxngUrl};if(exaKey)patch.exaApiKey=exaKey;
  try{const {preferences}=await api('/api/preferences',patch);applyPreferences(preferences);formMessage('#search-status',`Search settings saved · ${preferences.webSearchEngine}.`);toast('Web search settings saved.');}
  catch(err){formMessage('#search-status',err.message,true);throw err;}
}).catch(()=>{});
$('#test-search').onclick=()=>busy($('#test-search'),async()=>{
  formMessage('#search-status','Testing web search…');$('#search-results').innerHTML='';
  try{
    const result=await api('/api/search/test',{query:'Snok Code AI'});
    formMessage('#search-status',`Search works with ${result.engine} · ${result.results.length} results.`);
    $('#search-results').innerHTML=result.results.slice(0,3).map(r=>`<a href="${escape(r.url)}" target="_blank" rel="noopener noreferrer"><strong>${escape(r.title)}</strong>${r.snippet?`<small>${escape(r.snippet)}</small>`:''}</a>`).join('');
  }catch(err){formMessage('#search-status',err.message,true);throw err;}
}).catch(()=>{});

// ---- Data Manager (Settings → Import / Export) ---------------------------------------
function dataManagerUiState(){
  return {
    theme: document.documentElement.dataset.theme || 'dark',
    palette: document.documentElement.dataset.palette || 'snok-designer',
    accent: (()=>{try{return localStorage.getItem('portable-accent')||'';}catch{return '';}})()
  };
}
function renderDataManagerSummary(){
  const el=$('#data-manager-summary');if(!el)return;
  const profiles=Object.entries(state.config?.profiles||{});
  const models=profiles.reduce((sum,[,p])=>sum+profileModels(p).length,0);
  const keys=profiles.filter(([,p])=>p.hasKey).length;
  el.textContent=profiles.length
    ?`${profiles.length} provider account${profiles.length===1?'':'s'} · ${models} model${models===1?'':'s'} · ${keys} saved API key${keys===1?'':'s'}`
    :'No provider accounts saved yet. Export still includes all app preferences.';
}
function dataManagerFileName(encrypted){
  const d=new Date(),pad=n=>String(n).padStart(2,'0');
  return `snokcode-data-${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${encrypted?'.locked':''}.json`;
}
function downloadJsonFile(filename,value){
  const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function applyImportedUi(ui){
  if(!ui||typeof ui!=='object')return;
  if(['dark','light'].includes(ui.theme))setTheme(ui.theme);
  if(typeof ui.palette==='string')applyPalette(ui.palette);
  if(typeof ui.accent==='string'&&HEX.test(ui.accent))applyAccent(ui.accent);
  else if(ui.accent==='')applyAccent(null);
}
async function refreshAfterDataImport(result){
  state.config=result.config||state.config;
  state.discoveredModels={};
  applyImportedUi(result.ui);
  applyPreferences(state.config.preferences||{});
  resetSession();
  const activeId=state.config.active,activeProfile=state.config.profiles?.[activeId];
  if(activeProfile)selectProvider(baseProviderId(activeId,activeProfile),activeId);
  else renderProviders();
  updateHeader();renderModelSwitcher();renderDataManagerSummary();renderAboutSnok();
  await loadSkills().catch(()=>{});
  await refreshSessions().catch(()=>{});
}
$('#data-export-encrypt').onchange=e=>{
  const field=$('#data-export-password-field');
  field.hidden=!e.target.checked;
  if(e.target.checked)$('#data-export-password').focus();
  else $('#data-export-password').value='';
};
$('#data-export-btn').onclick=()=>busy($('#data-export-btn'),async()=>{
  const encrypt=$('#data-export-encrypt').checked,password=$('#data-export-password').value;
  if(encrypt&&!password){formMessage('#data-export-status','Enter a password to encrypt the exported file.',true);$('#data-export-password').focus();return;}
  formMessage('#data-export-status','Preparing your data export…');
  try{
    const result=await api('/api/data/export',{password:encrypt?password:'',ui:dataManagerUiState()});
    const encrypted=result.encrypted===true;
    downloadJsonFile(dataManagerFileName(encrypted),result);
    const s=result.summary||{};
    formMessage('#data-export-status',`Exported ${s.profiles||0} provider account${s.profiles===1?'':'s'}, ${s.models||0} model${s.models===1?'':'s'}, and ${s.keys||0} saved API key${s.keys===1?'':'s'}${encrypted?' · encrypted with your password':''}.`);
    if(encrypt)$('#data-export-password').value='';
    toast(encrypted?'Encrypted data backup downloaded.':'Data backup downloaded.');
  }catch(err){formMessage('#data-export-status',err.message,true);throw err;}
}).catch(()=>{});
$('#data-import-btn').onclick=()=>busy($('#data-import-btn'),async()=>{
  const fileInput=$('#data-import-file'),file=fileInput.files?.[0];
  if(!file){formMessage('#data-import-status','Choose a backup file (.json) to import.',true);return;}
  formMessage('#data-import-status','Reading backup file…');
  let payload;
  try{
    const text=await file.text();
    if(text.length>4*1024*1024)throw new Error('Backup file is too large');
    payload=JSON.parse(text);
  }catch(err){formMessage('#data-import-status',err instanceof SyntaxError?'That file is not valid JSON.':err.message,true);throw err;}
  const password=$('#data-import-password').value;
  const mode=$('#data-import-mode').value==='merge'?'merge':'replace';
  const encrypted=payload&&payload.encrypted===true;
  if(encrypted&&!password){formMessage('#data-import-status','This backup is password-protected. Enter its password to import.',true);$('#data-import-password').focus();return;}
  const summary=payload?.summary||{};
  const count=summary.profiles!==undefined?` (${summary.profiles} provider account${summary.profiles===1?'':'s'})`:'';
  const effect=mode==='merge'?'Matching accounts will be merged with your current settings.':'Your current settings, provider accounts, API keys, and preferences will be replaced.';
  if(!await confirmAction('Import data?',`Import this ${encrypted?'encrypted ':''}backup${count}? ${effect}`,'Import'))return;
  formMessage('#data-import-status','Importing settings and provider accounts…');
  try{
    const result=await api('/api/data/import',{payload,password,mode});
    await refreshAfterDataImport(result);
    const s=result.summary||{};
    formMessage('#data-import-status',`Imported ${s.profiles||0} provider account${s.profiles===1?'':'s'}, ${s.models||0} model${s.models===1?'':'s'}, and ${s.keys||0} saved API key${s.keys===1?'':'s'}${s.encrypted?' from an encrypted backup':''}${mode==='merge'?' · merged with existing accounts':''}.`);
    fileInput.value='';$('#data-import-password').value='';
    toast('Data imported successfully.');
  }catch(err){formMessage('#data-import-status',err.message,true);throw err;}
}).catch(()=>{});

// ---- Terminal button (icon follows the host system) --------------------------------
function setupTerminal(platform=''){
  const kind=platform.startsWith('win32')?'windows':platform.startsWith('darwin')?'macos':'linux';
  const label={windows:'Open Snok Code AI terminal (PowerShell) in the project folder',macos:'Open Snok Code AI terminal in the project folder',linux:'Open Snok Code AI terminal in the project folder'}[kind];
  $('#terminal-icon').innerHTML=icon(`terminal-${kind}`);$('#open-terminal').title=label;$('#open-terminal').setAttribute('aria-label',label);
}
$('#open-terminal').onclick=()=>api('/api/terminal',{workspace:state.current?.workspace||state.workspace||''}).then(r=>toast(`Opened Snok Code AI terminal in ${r.terminal}.`)).catch(e=>toast(e.message));

// ---- Version management & SnokOS info ----------------------------------------------
function renderUpdateInfo(info){
  const repo=info.repoUrl||'https://github.com/SnokOS/SnokCode_AI';
  const rows=[];
  if(info.currentVersion)rows.push(`Current v${escape(info.currentVersion)}`);
  if(info.latestVersion)rows.push(`latest v${escape(info.latestVersion)}`);
  if(info.updateAvailable)rows.push('<strong>update available</strong>');
  else if(info.latestVersion)rows.push('up to date');
  if(info.latestMessage)rows.push(escape(String(info.latestMessage).split('\n')[0].slice(0,120)));
  const el=$('#update-status');el.classList.remove('error');
  el.innerHTML=`${rows.join(' · ')}${rows.length?' · ':''}<a href="${escape(repo)}" target="_blank" rel="noopener noreferrer">${escape(repo.replace(/^https?:\/\//,''))}</a>`;
}
$('#update-check').onclick=()=>busy($('#update-check'),async()=>{
  formMessage('#update-status','Checking SnokOS/SnokCode_AI for updates…');
  try{const info=await api('/api/update/check');renderUpdateInfo(info);toast(info.updateAvailable?`Update available: v${info.latestVersion}`:'Snok Code AI is up to date.');}
  catch(e){formMessage('#update-status',e.message,true);throw e;}
}).catch(()=>{});
$('#update-apply').onclick=async()=>{
  if(!await confirmAction('Apply update?','Download and apply the latest Snok Code AI update from github.com/SnokOS/SnokCode_AI? Your data, sessions, models, and credentials are kept. Restart the app after the update.','Update now'))return;
  busy($('#update-apply'),async()=>{
    formMessage('#update-status','Downloading update from SnokOS/SnokCode_AI…');
    try{const result=await api('/api/update/apply',{});formMessage('#update-status',`Update applied (${result.method||'archive'}) · v${result.version||'latest'}. Restart Snok Code AI to use it.`);toast('Update applied. Restart Snok Code AI.');}
    catch(e){formMessage('#update-status',e.message,true);throw e;}
  }).catch(()=>{});
};
$('#runtime-install').onclick=()=>busy($('#runtime-install'),async()=>{
  formMessage('#runtime-message','Installing pinned Snok Code AI runtime…');
  try{const result=await api('/api/runtime',{action:'install'});formMessage('#runtime-message',`Runtime ready · ${result.version||'installed'}. Restart Snok Code AI to use it.`);await loadSystem();}
  catch(e){formMessage('#runtime-message',e.message,true);throw e;}
}).catch(()=>{});
$('#runtime-rollback').onclick=()=>busy($('#runtime-rollback'),async()=>{
  try{const result=await api('/api/runtime',{action:'rollback'});formMessage('#runtime-message',`Runtime rolled back · ${result.version||'previous'}. Restart Snok Code AI to use it.`);await loadSystem();}
  catch(e){formMessage('#runtime-message',e.message,true);throw e;}
}).catch(()=>{});
function renderAboutSnok(){
  const s=state.snok||{name:'SnokOS',tagline:'Build The Future With SnokOS',developer:'Mahez Ben Mohammed',description:'SnokOS builds modern web, software, and system design solutions — and open-source tools like Snok Code AI.',services:['Web Development','Software Development','System Design','Open Source'],website:'https://snokos.github.io/SnokOS/',github:'https://github.com/SnokOS',repo:'https://github.com/SnokOS/SnokCode_AI',email:'SnokSoft@gmail.com',phone:'+216 26 360 802',location:'Tunis, Tunisia',license:'MIT'};
  const el=$('#about-snokos-content');if(!el)return;
  const services=(s.services||[]).map(x=>`<span class="tag">${escape(x)}</span>`).join('');
  el.innerHTML=`<p class="about-tagline"><strong>${escape(s.name||'SnokOS')}</strong> · ${escape(s.tagline||'Build The Future With SnokOS')}</p><p class="muted">${escape(s.description||'')}</p><div class="about-grid"><div class="system-stat"><span>DEVELOPER</span><strong>${escape(s.developer||'Mahez Ben Mohammed')}</strong></div><div class="system-stat"><span>LOCATION</span><strong>${escape(s.location||'Tunis, Tunisia')}</strong></div><div class="system-stat"><span>CONTACT</span><strong>${escape(s.email||'SnokSoft@gmail.com')}</strong><small>${escape(s.phone||'')}</small></div><div class="system-stat"><span>VERSION</span><strong>v${escape(state.appVersion||'6.1.0')}</strong><small>${escape(s.license||'MIT')} License</small></div></div><h3 class="settings-sub">Services</h3><div class="about-services">${services}</div><div class="about-links"><a href="${escape(s.website||'https://snokos.github.io/SnokOS/')}" target="_blank" rel="noopener noreferrer">${icon('globe')}Website · snokos.github.io/SnokOS</a><a href="${escape(s.github||'https://github.com/SnokOS')}" target="_blank" rel="noopener noreferrer">${icon('code')}GitHub · github.com/SnokOS</a><a href="${escape(s.repo||'https://github.com/SnokOS/SnokCode_AI')}" target="_blank" rel="noopener noreferrer">${icon('layers')}SnokCode_AI repository</a></div>`;
}
async function init(){
  const data=await api('/api/bootstrap');
  if(data.app){document.title=`${data.app.display} — Studio`;$('#app-version').textContent=`STUDIO · v${data.app.version}`;}
  Object.assign(state,{config:data.config,providers:data.providers,projectSettings:data.projectSettings||{},sessions:data.sessions,runtime:data.runtime,workspace:data.workspace,responseTimeoutMs:data.responseTimeoutMs||state.responseTimeoutMs,snok:data.snok||null,appVersion:data.app?.version||''});
  applyPreferences(data.config?.preferences||{});
  $('#health-connection').textContent='Connected';updateHeader();resetSession();renderProviders();renderAboutSnok();await refreshSessions();await loadSkills().catch(()=>{});$('#send').disabled=true;
  setupTerminal(data.runtime?.platform||'');refreshLights();pollTray();setInterval(()=>{if(!document.hidden)refreshLights();},20000);
}
init().catch(e=>{$('#connection').innerHTML='<span class="status-dot failed"></span>Disconnected';$('#health-connection').textContent='Disconnected';setRunStatus('failed',e.message);toast(e.message);});
