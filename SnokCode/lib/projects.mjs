import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DATA } from './paths.mjs';

const defaultRoot=()=>join(DATA,'projects.json');
function read(root){try{const parsed=JSON.parse(readFileSync(root,'utf8'));return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};}catch{return {};}}
function write(root,data){mkdirSync(dirname(root),{recursive:true,mode:0o700});writeFileSync(root,JSON.stringify(data,null,2),{mode:0o600});}

export function projectSettings(root=defaultRoot()){
  const data=read(root),out={};
  for(const [workspace,value] of Object.entries(data)){
    if(value&&typeof value==='object'&&typeof value.name==='string'&&value.name.trim())out[workspace]={name:value.name.trim()};
  }
  return out;
}

export function setProjectSettings(workspace,name,root=defaultRoot()){
  if(typeof workspace!=='string'||!workspace.trim())throw new Error('Choose a project first');
  const clean=typeof name==='string'?name.replace(/[\r\n\0]/g,' ').trim().slice(0,80):'';
  const data=read(root);
  if(clean)data[workspace]={name:clean};
  else delete data[workspace];
  write(root,data);
  return projectSettings(root);
}
