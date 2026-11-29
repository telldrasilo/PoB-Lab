// Read-only heuristic inventory of objects reachable from locally fetched refs.
// Output counts and Git object IDs only: never print matching text, paths or emails.
import {execFileSync} from 'node:child_process';
import {TextDecoder} from 'node:util';
const MiB=1024*1024, maxObjects=30000, maxObjectBytes=16*MiB, maxTotalBytes=512*MiB;
const env={...process.env,GIT_NO_REPLACE_OBJECTS:'1',GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'};
const sha=/^[0-9a-f]{40}$/;
function git(args,input){
 try{return execFileSync('git',args,{env,input,maxBuffer:32*MiB,stdio:['pipe','pipe','ignore']});}
 catch{throw Error('GIT_READ_FAILED');}
}
const findings=new Map();
function flag(category,id){
 if(!sha.test(id))throw Error('INVALID_OBJECT_ID');
 if(!findings.has(category))findings.set(category,new Set());
 findings.get(category).add(id);
}
const patterns=[
 ['possible_private_key',/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/],
 ['possible_github_token',/(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})/],
 ['possible_api_key',/\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b/],
 ['possible_bearer',/\bBearer [A-Za-z0-9_.-]{40,}/i],
 ['possible_jwt',/\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/],
 ['possible_uri_credentials',/https?:\/\/[^\s/:@]+:[^\s/@]+@/i],
 ['local_context',/[A-Z]:\\Users\\|\/home\/[A-Za-z0-9_.-]+\/|\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/i],
 ['possible_private_build',/<PathOfBuilding[\s>]/i],
 ['external_lfs_content',/^version https:\/\/git-lfs\.github\.com\/spec\/v1\r?\n/],
];
const sensitivePath=/(^|\/)(workspace|builds|secrets|vendor|node_modules)\/|\.(xml|pob|log|pem|key|pfx|p12|kdbx)$/i;
const envPath=/(^|\/)\.env(?!\.example$)(?:\.|$)/i;
function scanText(text,id){for(const [key,pattern] of patterns)if(pattern.test(text))flag(key,id);}
function audit(){
 if(git(['rev-parse','--is-shallow-repository']).toString().trim()!=='false')throw Error('SHALLOW_REPOSITORY');
 const ids=git(['rev-list','--objects','--no-object-names','--all','HEAD']).toString().trim().split(/\r?\n/).filter(Boolean);
 if(!ids.length||ids.length>maxObjects||ids.some(x=>!sha.test(x)))throw Error('OBJECT_LIMIT_OR_FORMAT');
 const objects=git(['cat-file','--batch-check=%(objectname) %(objecttype) %(objectsize)'],ids.join('\n')+'\n').toString().trim().split(/\r?\n/);
 if(objects.length!==ids.length)throw Error('INCOMPLETE_OBJECT_INVENTORY');
 let blobs=0,commits=0,tags=0,total=0;const roots=new Set();
 for(let i=0;i<objects.length;i++){
  const m=/^([0-9a-f]{40}) (blob|commit|tree|tag) (\d+)$/.exec(objects[i]);
  if(!m||m[1]!==ids[i])throw Error('OBJECT_MISSING_OR_INVALID');
  const [,id,type,rawSize]=m,size=Number(rawSize);
  if(type==='tree')continue;
  if(type==='blob')blobs++;else if(type==='commit')commits++;else tags++;
  if(!Number.isSafeInteger(size)||size>maxObjectBytes||total+size>maxTotalBytes){flag('unreviewed_size_limit',id);continue;}
  const bytes=git(['cat-file',type,id]);total+=size;
  if(bytes.length!==size)throw Error('OBJECT_SIZE_MISMATCH');
  let text;
  try{if(bytes.includes(0))throw Error('BINARY');text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}
  catch{flag('unreviewed_binary',id);continue;}
  scanText(text,id);
  if(type==='commit'){
   const root=/^tree ([0-9a-f]{40})\n/.exec(text)?.[1];if(!root)throw Error('INVALID_COMMIT_TREE');roots.add(root);
   const headers=text.split('\n\n',1)[0];
   for(const match of headers.matchAll(/^(?:author|committer) .* <([^>]+)> /gm))if(!/@users\.noreply\.github\.com$/i.test(match[1]))flag('non_noreply_commit_email',id);
  }
 }
 for(const root of roots){
  const entries=git(['ls-tree','-r','-z','--full-tree',root]).toString('utf8').split('\0').filter(Boolean);
  for(const entry of entries){
   const m=/^(\d+) (?:blob|commit) ([0-9a-f]{40})\t([\s\S]+)$/.exec(entry);
   if(!m)throw Error('INVALID_TREE_ENTRY');
   const [,mode,id,path]=m;
   if(sensitivePath.test(path)||envPath.test(path))flag('sensitive_historical_path',id);
   if(mode==='160000')flag('unreviewed_submodule',id);
  }
 }
 const result={status:findings.size?'REVIEW_REQUIRED':'NO_HEURISTIC_MATCHES',coverage:'LOCALLY_FETCHED_REACHABLE_GIT_OBJECTS_ONLY',objects:objects.length,blobs,commits,tags,root_trees:roots.size,bytes_examined:total,findings:[...findings].sort(([a],[b])=>a.localeCompare(b)).map(([category,set])=>({category,count:set.size,object_ids:[...set].sort().slice(0,500),sample_truncated:set.size>500}))};
 console.log(JSON.stringify(result));
 if(findings.size)process.exitCode=2;
}
try{audit();}catch(e){console.log(JSON.stringify({status:'INCOMPLETE',reason:/^[A-Z_]+$/.test(e?.message??'')?e.message:'AUDIT_FAILED'}));process.exitCode=3;}
