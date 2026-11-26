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
