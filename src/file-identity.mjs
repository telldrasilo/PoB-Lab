import {constants} from 'node:fs';

// Never block opening a substituted FIFO on POSIX before fstat can reject it.
// This does not provide Windows reparse/ACL or arbitrary-device containment.
// Follow symlinks only for a trusted configured executable (not XML paths).
export function protectedReadFlags({followTrustedExecutable=false}={}){
 return constants.O_RDONLY|(process.platform==='win32'?0:
  (constants.O_NONBLOCK??0)|(followTrustedExecutable?0:(constants.O_NOFOLLOW??0)));
}

// Compare exact Node BigIntStats, never rounded Number inode or time values.
// Equality is defense in depth, not atomic path resolution or an ACL guarantee.
export function sameFileIdentity(a,b){
 return typeof a?.dev==='bigint'&&typeof a?.ino==='bigint'&&
  a.dev===b?.dev&&a.ino===b?.ino;
}
export function sameFileSnapshot(a,b){
 return sameFileIdentity(a,b)&&['size','mtimeNs','ctimeNs'].every(k=>
  typeof a[k]==='bigint'&&a[k]===b[k]);
}
