# Linux pinned engine bring-up (#33)

The dedicated owner VM currently proves Linux UNIT, not real engine execution. This draft adds an independent real-engine workflow, restricted to the authorized same-repository integration branch. Windows workflows remain unchanged.

Pinned PoB a41fec6's own `.github/workflows/test.yml` uses Linux in a container. Its Dockerfile installs luautf8 0.1.6-1; the pinned pob-mcp `src/utils/pobLayout.ts` searches runtime/*.so and ~/.luarocks/lib/lua/5.1, and its bridge uses FFI system zlib. The native Lua module is required by PoB Modules/Common.lua; Windows DLLs do not substitute. Linux-only dependency lock records the exact luautf8 commit and two source blobs, without changing existing three upstream pins. Build LuaJIT and native module in job scratch without sudo or Docker.

`scripts/smoke-headless-linux.sh` archives exact checked-out project HEAD, clones exact three existing pins and Linux native dependency into a unique temporary tree, uses temporary HOME/cache/builds, compiles with two make jobs, checks Lua UTF8/zlib, builds pinned MCP with npm ci --ignore-scripts, then executes existing real core, current-tree Bloodline, mastery and item/baseline/reimport acceptance scripts with per-stage timeouts. No owner XML or tunnel credentials, persistent variants, system package installation, public network ingress or deployment. Public pinned source/dependency downloads are necessary. A failure stops the run; no skips are promoted to PASS. Temporary tree removed on normal exit/signals, cancellation/host failure cleanup is not guaranteed. Keep an eye on disk space.

Evidence only after actual job logs confirm positive markers. Windows UNIT/WIN/REIMPORT, GUI and LIVE remain independent; no claim of cross-platform parity just because a Linux job exists.

## Verified initial result
On 9cf161b, run 45834818225/job 139960758399 completed SUCCESS on pob-linux-ci, actual merge 8f8d4e6. All four stages, real current mastery/Bloodline, baseline comparison, independent reimport and private storage passed. See DEVELOPMENT_STATE.md for exact evidence; this is Linux-only. Subsequent transport changes require their own run.
