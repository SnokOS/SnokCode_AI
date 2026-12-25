import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DATA } from './paths.mjs';

export const MAX_ATTACHMENT_FILES = 10;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENT_TOTAL_BYTES = 20 * 1024 * 1024;
const validSession=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const safeName=value=>basename(String(value||'attachment')).replace(/[^\p{L}\p{N}._() -]/gu,'_').slice(0,160)||'attachment';
const MIME_BY_EXT={
  '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.bmp':'image/bmp','.svg':'image/svg+xml','.avif':'image/avif','.ico':'image/x-icon',
  '.mp4':'video/mp4','.m4v':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.mkv':'video/x-matroska','.avi':'video/x-msvideo','.ogv':'video/ogg',
  '.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.flac':'audio/flac','.aac':'audio/aac',
  '.pdf':'application/pdf','.zip':'application/zip','.gz':'application/gzip','.tar':'application/x-tar','.7z':'application/x-7z-compressed','.rar':'application/vnd.rar',
  '.txt':'text/plain; charset=utf-8','.md':'text/markdown; charset=utf-8','.markdown':'text/markdown; charset=utf-8','.json':'application/json; charset=utf-8','.jsonl':'application/x-ndjson; charset=utf-8','.xml':'application/xml; charset=utf-8','.csv':'text/csv; charset=utf-8','.tsv':'text/tab-separated-values; charset=utf-8','.log':'text/plain; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.cjs':'text/javascript; charset=utf-8','.ts':'text/plain; charset=utf-8','.tsx':'text/plain; charset=utf-8','.jsx':'text/plain; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.yml':'text/yaml; charset=utf-8','.yaml':'text/yaml; charset=utf-8','.ini':'text/plain; charset=utf-8','.conf':'text/plain; charset=utf-8','.toml':'text/plain; charset=utf-8','.sql':'text/plain; charset=utf-8','.py':'text/x-python; charset=utf-8','.sh':'text/x-shellscript; charset=utf-8',
  '.doc':'application/msword','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.xls':'application/vnd.ms-excel','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.ppt':'application/vnd.ms-powerpoint','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
export const mimeForName=name=>MIME_BY_EXT[extname(String(name||'')).toLowerCase()]||'application/octet-stream';
const metaPath=directory=>join(directory,'meta.json');
function readMeta(directory){try{const parsed=JSON.parse(readFileSync(metaPath(directory),'utf8'));return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};}catch{return {};}}
function writeMeta(directory,meta){try{writeFileSync(metaPath(directory),JSON.stringify(meta),{mode:0o600});}catch{/* metadata is optional; MIME can still be guessed from the extension */}}
function storedName(directory,id){const names=existsSync(directory)?readdirSync(directory):[];return names.find(name=>name.startsWith(`${id}-`))||null;}

export function saveAttachments(sessionId, files, root=join(DATA,'attachments')) {
  if(!validSession(sessionId))throw new Error('Invalid session ID');
  if(!Array.isArray(files)||!files.length||files.length>MAX_ATTACHMENT_FILES)throw new Error(`Attach between 1 and ${MAX_ATTACHMENT_FILES} files`);
  const directory=join(root,sessionId);mkdirSync(directory,{recursive:true,mode:0o700});
  let total=0;const saved=[];
  try{
    for(const file of files){
      const encoded=String(file?.data||'');
      if(!encoded||encoded.length>Math.ceil(MAX_ATTACHMENT_BYTES*4/3)+4||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw new Error('Invalid attachment data');
      const bytes=Buffer.from(encoded,'base64');total+=bytes.length;
      if(!bytes.length||bytes.length>MAX_ATTACHMENT_BYTES)throw new Error(`Each attachment must be ${MAX_ATTACHMENT_BYTES/1024/1024} MB or smaller`);
      if(total>MAX_ATTACHMENT_TOTAL_BYTES)throw new Error(`Attachments must total ${MAX_ATTACHMENT_TOTAL_BYTES/1024/1024} MB or less`);
      const id=randomUUID(),name=safeName(file.name),path=join(directory,`${id}-${name}`);
      const provided=String(file.type||'').trim().slice(0,120);
      const type=provided&&provided!=='application/octet-stream'?provided:mimeForName(name);
      writeFileSync(path,bytes,{mode:0o600,flag:'wx'});saved.push({id,name,type,size:bytes.length,path});
    }
    const meta=readMeta(directory);
    for(const item of saved)meta[item.id]={name:item.name,type:item.type,size:item.size};
    writeMeta(directory,meta);
    return saved.map(({path,...item})=>item);
  }catch(error){for(const item of saved)rmSync(join(directory,`${item.id}-${item.name}`),{force:true});throw error;}
}

export function resolveAttachments(sessionId, ids, root=join(DATA,'attachments')) {
  if(!validSession(sessionId))throw new Error('Invalid session ID');
  if(ids===undefined)return [];
  if(!Array.isArray(ids)||ids.length>MAX_ATTACHMENT_FILES||ids.some(id=>typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)))throw new Error('Invalid attachments');
  const directory=join(root,sessionId),meta=readMeta(directory);
  return ids.map(id=>{
    const stored=storedName(directory,id);if(!stored)throw new Error('An attachment is missing; add it again');
    const path=join(directory,stored),size=statSync(path).size,name=stored.slice(id.length+1);
    const type=typeof meta[id]?.type==='string'&&meta[id].type?meta[id].type:mimeForName(name);
    return {id,name,type,size,path};
  });
}

export function attachmentFile(sessionId, attachmentId, root=join(DATA,'attachments')) {
  if(!validSession(sessionId))throw new Error('Invalid session ID');
  if(typeof attachmentId!=='string'||!/^[a-f0-9-]{36}$/.test(attachmentId))throw new Error('Invalid attachment ID');
  const directory=join(root,sessionId),stored=storedName(directory,attachmentId);
  if(!stored)return null;
  const path=join(directory,stored),size=statSync(path).size,name=stored.slice(attachmentId.length+1);
  const meta=readMeta(directory);
  const type=typeof meta[attachmentId]?.type==='string'&&meta[attachmentId].type?meta[attachmentId].type:mimeForName(name);
  return {id:attachmentId,name,type,size,path};
}

export function removeAttachments(sessionId, root=join(DATA,'attachments')) {
  if(validSession(sessionId))rmSync(join(root,sessionId),{recursive:true,force:true});
}
