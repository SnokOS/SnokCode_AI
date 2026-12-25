import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { attachmentFile, MAX_ATTACHMENT_BYTES, mimeForName, removeAttachments, resolveAttachments, saveAttachments } from '../lib/attachments.mjs';

test('attachments are stored under their session and resolved only by opaque IDs',()=>{
  const root=mkdtempSync(join(tmpdir(),'portable-attachments-')),session='12345678-1234-1234-1234-123456789abc';
  try{
    const [saved]=saveAttachments(session,[{name:'../project.zip',type:'application/zip',data:Buffer.from('fixture zip').toString('base64')}],root);
    assert.equal(saved.name,'project.zip');assert.equal(saved.size,11);assert.match(saved.id,/^[a-f0-9-]{36}$/);
    const [resolved]=resolveAttachments(session,[saved.id],root);assert.equal(resolved.name,'project.zip');assert.ok(resolved.path.startsWith(join(root,session)));
    assert.throws(()=>resolveAttachments(session,['../../secret']),/Invalid attachments/);
    removeAttachments(session,root);assert.equal(existsSync(join(root,session)),false);
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('attachment metadata keeps MIME types and resolves single files',()=>{
  const root=mkdtempSync(join(tmpdir(),'portable-attachments-')),session='12345678-1234-1234-1234-123456789abc';
  try{
    const [image,video]=saveAttachments(session,[{name:'photo.bin',type:'image/png',data:Buffer.from('png').toString('base64')},{name:'clip.mp4',data:Buffer.from('mp4').toString('base64')}],root);
    assert.equal(image.type,'image/png');assert.equal(video.type,'video/mp4');
    assert.equal(mimeForName('x.PNG'),'image/png');assert.equal(mimeForName('unknown.xyz'),'application/octet-stream');
    const file=attachmentFile(session,image.id,root);assert.equal(file.type,'image/png');assert.equal(file.name,'photo.bin');assert.ok(file.path.startsWith(join(root,session)));
    const [resolved]=resolveAttachments(session,[video.id],root);assert.equal(resolved.type,'video/mp4');
    assert.equal(attachmentFile(session,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',root),null);
    assert.throws(()=>attachmentFile(session,'../../secret',root),/Invalid attachment ID/);
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('attachment limits reject empty and oversized payloads',()=>{
  const root=mkdtempSync(join(tmpdir(),'portable-attachments-')),session='12345678-1234-1234-1234-123456789abc';
  try{
    assert.throws(()=>saveAttachments(session,[],root),/between 1 and 10/);
    assert.throws(()=>saveAttachments(session,[{name:'large.bin',data:Buffer.alloc(MAX_ATTACHMENT_BYTES+1).toString('base64')}],root),/Invalid attachment data|10 MB/);
  }finally{rmSync(root,{recursive:true,force:true});}
});
