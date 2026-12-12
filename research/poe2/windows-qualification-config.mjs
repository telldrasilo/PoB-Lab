// SPDX-License-Identifier: GPL-3.0-only
// Fixed isolated Windows qualification child configuration. Not an RPC API,
// not network isolation, and not permission to run on the owner's desktop.
import {win32 as path} from 'node:path';
const safePath=p=>typeof p==='string'&&path.isAbsolute(p)&&
 !/[;?\x00\r\n]/.test(p)&&/^[A-Za-z]:\\/.test(p);
export function windowsQualificationEnvironment({work,systemRoot,compatLoader,trial,fixedGemling=false}){
 if(![work,systemRoot,compatLoader].every(safePath)||
  (trial!==undefined&&!['1','2'].includes(trial))||
  typeof fixedGemling!=='boolean'||(trial!==undefined&&fixedGemling))
  throw Error('POB2_WIN_ENV_INVALID');
 const dir=(...a)=>path.join(work,...a);
 const src=dir('inspect','src'),lua=dir('inspect','runtime','lua'),native=dir('native');
 return {
  SystemRoot:systemRoot,WINDIR:systemRoot,
  PATH:[native,path.join(systemRoot,'System32'),systemRoot].join(';'),
  HOME:dir('home'),USERPROFILE:dir('home'),APPDATA:dir('home','AppData','Roaming'),
  LOCALAPPDATA:dir('home','AppData','Local'),TEMP:dir('tmp'),TMP:dir('tmp'),
  CI:'true',POE_TRADE_ENABLED:'false',
  LUA_PATH:[path.join(src,'?.lua'),path.join(src,'?','init.lua'),path.join(lua,'?.lua'),
   path.join(lua,'?','init.lua')].join(';'),
  LUA_CPATH:path.join(native,'?.dll'),LUA_INIT:'@'+compatLoader,
  ...(trial===undefined?{}:{POB2_R1_TRIAL:trial}),
  ...(fixedGemling?{POB2_FIXED_MAIN_SKILL_PROOF:'1'}:{})
 };
}
