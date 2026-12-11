import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
for(const dir of ['src','tests','scripts','research/poe2']){
 for(const name of readdirSync(dir).filter(n=>n.endsWith('.mjs')).sort()){
  const path=join(dir,name),r=spawnSync(process.execPath,['--check',path],{stdio:'inherit'});
  if(r.error)throw r.error;
  if(r.status!==0)process.exit(r.status??1);
 }
}
