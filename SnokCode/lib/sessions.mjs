import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { DATA } from './paths.mjs';
import { writeJSON } from './config.mjs';
import { nativeSessions } from './native-sessions.mjs';
import { sessionTranscript } from './transcript.mjs';

export const profileFingerprint = p => createHash('sha256').update(JSON.stringify({ provider:p.provider, ...(p.id && p.id !== p.provider ? { profileId:p.id } : {}), model:p.model, baseUrl:p.baseUrl, auth:p.auth, adapter:p.adapter||'builtin', toolFormat:p.toolFormat||'native', modelAliases:p.modelAliases||{} })).digest('hex');
const baseProviderOf = profile => profile?.provider || profile?.id;
const profileIdOf = profile => profile?.id || profile?.provider;
const sessionProfileId = session => session?.profileId || session?.provider;
const cleanTitle = value => {
  const title = String(value ?? '').trim();
  if (!title || title.length > 200 || /[\r\n\0]/.test(title)) throw new Error('Enter a session title under 200 characters');
  return title;
};
export class SessionStore {
  constructor(directory = join(DATA,'sessions')) { this.directory = directory; mkdirSync(directory,{recursive:true,mode:0o700}); }
  path(id) { if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid session ID'); return join(this.directory,`${id}.json`); }
  get(id) { const p=this.path(id); return existsSync(p) ? JSON.parse(readFileSync(p,'utf8')) : null; }
  save(session) { session.updated=new Date().toISOString(); writeJSON(this.path(session.id),session); }
  create({ workspace, profile, trusted, title }) {
    if (!trusted) throw new Error('Confirm that you trust this workspace before starting an agent');
    const cwd = realpathSync(workspace); if (!statSync(cwd).isDirectory()) throw new Error('Workspace must be a directory');
    const provider = baseProviderOf(profile), profileId = profileIdOf(profile);
    const session = { id:randomUUID(),title:title?cleanTitle(title):'Untitled session',workspace:cwd,provider,...(profileId!==provider?{profileId}:{}),...(profile.name?{profileName:profile.name}:{}),model:profile.model,...(profile.contextWindow?{contextWindow:profile.contextWindow}:{}),fingerprint:profileFingerprint(profile),favorite:false,parentId:null,created:new Date().toISOString(),messages:[],events:[],status:'idle',sdkSessionId:null };
    this.save(session); return session;
  }
  // Change the model/provider of an existing session without losing its history.
  // Native Snok Code AI conversations are stored per provider account, so a different account cannot resume the old SDK session:
  // the readable history is carried into the next request instead (see conversationHandoff in agent.mjs).
  switchProfile(id, profile) {
    const session = this.get(id); if (!session) throw new Error('Session not found');
    if (!profile || profile.auth === 'login') throw new Error('Choose a provider that works in the dashboard');
    if (['running','queued','awaiting_approval'].includes(session.status)) throw new Error('Stop this session before changing its model');
    const provider = baseProviderOf(profile), profileId = profileIdOf(profile);
    const sameBackend = session.provider === provider && sessionProfileId(session) === profileId;
    Object.assign(session, { provider, model: profile.model, fingerprint: profileFingerprint(profile) });
    if (profileId !== provider) session.profileId = profileId; else delete session.profileId;
    if (profile.name) session.profileName = profile.name; else delete session.profileName;
    if (profile.contextWindow) session.contextWindow = profile.contextWindow; else delete session.contextWindow;
    if (!sameBackend && session.sdkSessionId) { session.sdkSessionId = null; session.handoff = true; }
    else if (!sameBackend && session.messages?.length) session.handoff = true;
    this.save(session); return session;
  }
  createConversation({workspace,profile,trusted,projectless=false,parentId=null,title}){if(parentId){const parent=this.get(parentId);if(!parent)throw new Error('Parent session not found');}const session=this.create({workspace,profile,trusted,title});session.projectless=projectless;if(parentId)session.parentId=String(parentId);this.save(session);return session;}
  rename(id, title) {
    const session = this.get(id); if (!session) throw new Error('Session not found');
    session.title = cleanTitle(title); this.save(session); return session;
  }
  setFavorite(id, favorite) {
    const session = this.get(id); if (!session) throw new Error('Session not found');
    if (typeof favorite !== 'boolean') throw new Error('Choose whether to favorite this session');
    session.favorite = favorite; this.save(session); return session;
  }
  // Rewrite an earlier user message and drop everything after it so the turn can be re-run.
  editUserMessage(id, userIndex, text) {
    const session = this.get(id); if (!session) throw new Error('Session not found');
    if (['running','queued','awaiting_approval'].includes(session.status)) throw new Error('Stop this session before editing its messages');
    const index = Number(userIndex);
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Invalid message index');
    const value = String(text ?? '').trim();
    if (!value || value.length > 100000) throw new Error('Enter a message under 100,000 characters');
    const messages = Array.isArray(session.messages) ? session.messages : [];
    const targets = messages.flatMap((message, position) => message.role === 'user' ? [position] : []);
    if (index >= targets.length) throw new Error('Message not found');
    const target = targets[index];
    const oldText = typeof messages[target].content === 'string' ? messages[target].content : '';
    messages[target] = { ...messages[target], content: value };
    session.messages = messages.slice(0, target + 1);
    const transcript = sessionTranscript(session);
    const userEvents = transcript.flatMap((event, position) => event.type === 'message' && event.role === 'user' ? [position] : []);
    if (userEvents[index] !== undefined) {
      const eventIndex = userEvents[index];
      transcript[eventIndex] = { ...transcript[eventIndex], text: value };
      session.transcript = transcript.slice(0, eventIndex + 1);
    } else session.transcript = transcript;
    session.sdkSessionId = null;
    if (session.messages.length > 1) session.handoff = true; else delete session.handoff;
    session.status = 'idle'; session.error = null; session.usage = null; session.costUSD = null; session.durationMs = 0;
    if (session.title === 'Untitled session' || session.title === oldText.slice(0, 64)) session.title = value.slice(0, 64);
    this.save(session); return session;
  }
  setParent(id, parentId) {
    const session = this.get(id); if (!session) throw new Error('Session not found');
    if (parentId === null || parentId === undefined || parentId === '') { session.parentId = null; this.save(session); return session; }
    const parent = this.get(String(parentId)); if (!parent) throw new Error('Parent session not found');
    if (parent.id === session.id) throw new Error('A session cannot be its own parent');
    let cursor = parent;
    while (cursor?.parentId) {
      if (cursor.parentId === session.id) throw new Error('A session cannot be moved inside its own sub-conversation');
      cursor = this.get(cursor.parentId);
    }
    session.parentId = parent.id; this.save(session); return session;
  }
  syncNative(config,activeIds=new Set()){
    const local=this.list(),bySdk=new Map(local.filter(s=>s.sdkSessionId).map(s=>[s.sdkSessionId,s]));
    for(const native of nativeSessions(config)){
      const existing=bySdk.get(native.sdkSessionId);if(existing&&activeIds.has(existing.id))continue;
      if(existing&&Number(existing.nativeSourceMtime||0)>=native.nativeSourceMtime)continue;
      const id=existing?.id||native.sdkSessionId,current=existing?this.get(id):null;
      const profile=config.profiles[native.profileId]||config.profiles[native.provider]||{provider:native.provider,id:native.profileId,model:native.model};
      writeJSON(this.path(id),{...current,...native,id,fingerprint:profileFingerprint(profile),projectless:current?.projectless||false,favorite:current?.favorite===true,parentId:current?.parentId||null,title:current?.title&&current.title!=='Untitled session'?current.title:native.title});
    }
  }
  list() { return readdirSync(this.directory).filter(n=>/^[a-f0-9-]{36}\.json$/.test(n)).flatMap(n=>{try{return [this.get(n.slice(0,-5))];}catch{return [];}}).sort((a,b)=>b.updated.localeCompare(a.updated)).map(({messages,events,...s})=>s); }
  delete(id) { const path=this.path(id); if(existsSync(path)) unlinkSync(path); }
  recover() { for(const summary of this.list()) if(['running','queued','awaiting_approval'].includes(summary.status)){const s=this.get(summary.id);s.status='interrupted';this.save(s);} }
  legacy() {
    const directory=join(DATA,'chats'); if(!existsSync(directory))return [];
    return readdirSync(directory).filter(n=>/^[\w-]+\.json$/.test(n)).flatMap(n=>{try {const s=JSON.parse(readFileSync(join(directory,n),'utf8'));return [{id:n.slice(0,-5),title:s.title||'Legacy conversation',messages:s.messages||[],legacy:true}];}catch{return [];}});
  }
}
