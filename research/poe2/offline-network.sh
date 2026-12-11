# SPDX-License-Identifier: GPL-3.0-only
# Fixed Linux network namespace helper. Sourced by the disposable R1 runner.
# Never run payloads without an independently observed different net namespace.
offline_guard='
  parent=$1
  shift
  current=$(/usr/bin/readlink /proc/self/ns/net) || exit 78
  case "$current" in net:\[*\]) ;; *) exit 78;; esac
  [ "$current" != "$parent" ] || exit 78
  exec "$@"
'
offline_unshare() {
  /usr/bin/unshare -Urn "${baseenv[@]}" /bin/sh -c "$offline_guard" offline-net "$offline_parent" "$@"
}
offline_bwrap() {
  [[ -x /usr/bin/bwrap ]] || return 78
  /usr/bin/bwrap --unshare-user --unshare-net --unshare-pid --cap-drop ALL \
    --die-with-parent --new-session --ro-bind / / --bind "$work" "$work" \
    --dev /dev --proc /proc --chdir "$PWD" -- \
    "${baseenv[@]}" /bin/sh -c "$offline_guard" offline-net "$offline_parent" "$@"
}
offline_init() {
  offline_parent=$(/usr/bin/readlink /proc/self/ns/net) || return 1
  [[ $offline_parent =~ ^net:\[[0-9]+\]$ ]] || return 1
  offline_backend=
  if offline_unshare /usr/bin/true >/dev/null 2>&1; then
    offline_backend=unshare
  elif offline_bwrap /usr/bin/true >/dev/null 2>&1; then
    offline_backend=bwrap
  else
    return 1
  fi
  printf 'R1 offline backend: %s\n' "$offline_backend" >&2
}
offline() {
  case "$offline_backend" in
    unshare) offline_unshare "$@";;
    bwrap) offline_bwrap "$@";;
    *) return 78;;
  esac
}
