import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp=mkdtempSync(join(tmpdir(),'snok-projects-tests-'));
process.env.PORTABLE_AI_DATA_DIR=join(temp,'data');
const { projectSettings, setProjectSettings }=await import('../lib/projects.mjs');
const { saveAttachments }=await import('../lib/attachments.mjs');
const { SessionStore }=await import('../lib/sessions.mjs');
const { startDashboard }=await import('../dashboard/server.mjs');
test.after(()=>rmSync(temp,{recursive:true,force:true}));
const profile={provider:'custom',model:'test-model',auth:'api',baseUrl:'http://127.0.0.1:9099/v1',key:'test-secret-not-real'};
const authHeaders=app=>({'X-Portable-Token':app.token});

test('project display names are stored per workspace and sanitized',()=>{
  const root=join(temp,'projects.json');
  assert.deepEqual(projectSettings(root),{});
  assert.deepEqual(setProjectSettings('/work/a','  My Project\n',root),{'/work/a':{name:'My Project'}});
  assert.equal(projectSettings(root)['/work/a'].name,'My Project');
  assert.equal(setProjectSettings('/work/a','x'.repeat(120),root)['/work/a'].name.length,80);
  assert.deepEqual(setProjectSettings('/work/a','   ',root),{});
  assert.throws(()=>setProjectSettings('','name',root),/Choose a project/);
});

test('dashboard serves attachments with token query and byte ranges',async t=>{
  const store=new SessionStore(join(temp,'attachment-sessions'));
  const workspace=join(temp,'workspace-attachments');mkdirSync(workspace,{recursive:true});
  const session=store.create({workspace,profile,trusted:true});
  const [saved]=saveAttachments(session.id,[{name:'photo.png',type:'image/png',data:Buffer.from('0123456789').toString('base64')}]);
  const app=await startDashboard({port:0,store});t.after(()=>app.close());
  const url=`${app.origin}/api/sessions/${session.id}/attachments/${saved.id}`;
  assert.equal((await fetch(url)).status,401);
  const full=await fetch(`${url}?token=${app.token}`);assert.equal(full.status,200);assert.equal(full.headers.get('content-type'),'image/png');assert.equal(await full.text(),'0123456789');
  const partial=await fetch(`${url}?token=${app.token}`,{headers:{Range:'bytes=2-5'}});assert.equal(partial.status,206);assert.equal(partial.headers.get('content-range'),'bytes 2-5/10');assert.equal(await partial.text(),'2345');
  const invalid=await fetch(`${url}?token=${app.token}`,{headers:{Range:'bytes=50-60'}});assert.equal(invalid.status,416);
  const missing=await fetch(`${app.origin}/api/sessions/${session.id}/attachments/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?token=${app.token}`);assert.equal(missing.status,404);
});

test('project settings, reveal and delete endpoints work without touching disk files',async t=>{
  const store=new SessionStore(join(temp,'project-sessions'));
  const workspace=join(temp,'project-workspace');mkdirSync(workspace,{recursive:true});
  writeFileSync(join(workspace,'keep.txt'),'keep me');
  const session=store.create({workspace,profile,trusted:true});
  saveAttachments(session.id,[{name:'note.txt',type:'text/plain',data:Buffer.from('note').toString('base64')}]);
  let revealed=null;
  const app=await startDashboard({port:0,store,revealWorkspace:async target=>{revealed=target;}});t.after(()=>app.close());
  const headers={...authHeaders(app),'Content-Type':'application/json'};
  const saved=await fetch(`${app.origin}/api/projects/settings`,{method:'POST',headers,body:JSON.stringify({workspace,name:'Renamed'})});
  assert.equal(saved.status,200);assert.equal((await saved.json()).settings[workspace].name,'Renamed');
  const listed=await (await fetch(`${app.origin}/api/projects/settings`,{headers:authHeaders(app)})).json();assert.equal(listed.settings[workspace].name,'Renamed');
  const boot=await (await fetch(`${app.origin}/api/bootstrap`,{headers:authHeaders(app)})).json();assert.equal(boot.projectSettings[workspace].name,'Renamed');
  const reveal=await fetch(`${app.origin}/api/workspace/reveal`,{method:'POST',headers,body:JSON.stringify({workspace})});
  assert.equal(reveal.status,200);assert.equal(revealed,realpathSync(workspace));
  const deleted=await fetch(`${app.origin}/api/projects/delete`,{method:'POST',headers,body:JSON.stringify({workspace})});
  assert.equal(deleted.status,200);assert.equal((await deleted.json()).deleted,1);
  assert.equal(store.get(session.id),null);
  assert.equal(existsSync(join(temp,'data','attachments',session.id)),false);
  assert.equal(readFileSync(join(workspace,'keep.txt'),'utf8'),'keep me');
});
