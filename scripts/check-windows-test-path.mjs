// SPDX-License-Identifier: GPL-3.0-only
// GitHub's Windows process environment can use an alternate spelling of a
// temp path. Feed tests an ordinary canonical directory while keeping all
// product checks for reparse points and non-canonical paths enabled.
import {appendFileSync,lstatSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,resolve} from 'node:path';
import {ordinaryVmCiParents,samePath} from '../src/vm-ci-files.mjs';

if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'||!process.env.GITHUB_ENV)
 throw Error('EXPECTED_GITHUB_WINDOWS_RUNNER');
function pathObservation(path){
 for(let current=resolve(path);;current=dirname(current)){
  const stat=lstatSync(current);
  if(stat.isSymbolicLink())return 'LINKED_PARENT';
  if(!stat.isDirectory())return 'NON_DIRECTORY_PARENT';
  if(!samePath(current,realpathSync.native(current)))return 'NON_CANONICAL_PARENT';
  if(dirname(current)===current)return 'ORDINARY';
 }
}
const previous=tmpdir();
const canonical=realpathSync.native(previous);
console.log('WINDOWS_TEST_TEMP '+pathObservation(previous)+' -> '+pathObservation(canonical));
ordinaryVmCiParents(canonical);
if(/[\r\n]/.test(canonical)) throw Error('INVALID_TEST_TEMP');
appendFileSync(process.env.GITHUB_ENV,'TMP='+canonical+'\nTEMP='+canonical+'\n','utf8');
