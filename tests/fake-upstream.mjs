#!/usr/bin/env node
import {createInterface} from 'node:readline';
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
let state={level:90, flasks:{}};
const write = (obj)=>process.stdout.write(JSON.stringify(obj)+'\n');
createInterface({input:process.stdin}).on('line', line=>{
  let m;try{m=JSON.parse(line);}catch{return;}
  if(m.id===undefined)return;
  if(m.method==='initialize') return write({jsonrpc:'2.0',id:m.id,result:{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'fake-pob',version:'0'}}});
  if(m.method==='tools/call') {
    const tool=m.params.name,args=m.params.arguments||{};
    if(tool==='analyze_build') {
      const p=path.join(process.env.POB_DIRECTORY,args.build_name);
      if(!readdirSync(process.env.POB_DIRECTORY).includes(args.build_name))return write({jsonrpc:'2.0',id:m.id,result:{isError:true,content:[{type:'text',text:'not found'}]}});
      const xml=readFileSync(p,'utf8');return write({jsonrpc:'2.0',id:m.id,result:{content:[{type:'text',text:xml}]}});
    }
    if(tool==='lua_get_capabilities')return write({jsonrpc:'2.0',id:m.id,result:{content:[{type:'text',text:process.env.LUA_INIT||'NOT_SET'}]}});
    if(tool==='lua_get_stats')return write({jsonrpc:'2.0',id:m.id,result:{content:[{type:'text',text:JSON.stringify(state)}]}});
    if(tool==='set_character_level')state.level=args.level;
    if(tool==='toggle_flask')state.flasks[args.flask_number]=args.active;
    if(tool==='lua_load_build')state={level:90,flasks:{}};
    return write({jsonrpc:'2.0',id:m.id,result:{content:[{type:'text',text:'ok'}]}});
  }
  write({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'unknown'}});
});
