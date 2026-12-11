# Third-party software and license notices

PoB-Lab project code is licensed under GNU GPL version 3 only (SPDX: GPL-3.0-only); see LICENSE. This is not a change to the original licenses of the upstream components, and does not license game assets, game data, trademarks or personal user data.

PoB-Lab fetches pinned upstream components during local setup and CI; the vendor directories are not tracked in this repository. See docs/UPSTREAM_LOCK.json and docs/LINUX_ENGINE_LOCK.json for the exact source revisions.

| Component | Pinned source | License / notice |
|---|---|---|
| pob-mcp | https://github.com/ianderse/pob-mcp/tree/1acd6d830011c559ec13831384c32fd89f770676 | [GPL v3](https://github.com/ianderse/pob-mcp/blob/1acd6d830011c559ec13831384c32fd89f770676/LICENSE) |
| Path of Building Community | https://github.com/PathOfBuildingCommunity/PathOfBuilding/tree/a41fec6c20f822a658ae5df1273e8c69d5969bac | [MIT-style license and bundled third-party notices](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/a41fec6c20f822a658ae5df1273e8c69d5969bac/LICENSE.md) |
| LuaJIT | https://github.com/LuaJIT/LuaJIT/tree/63c8f1a9b479ba5518cf6a170ff7729178bc3cfd | [Copyright and license](https://github.com/LuaJIT/LuaJIT/blob/63c8f1a9b479ba5518cf6a170ff7729178bc3cfd/COPYRIGHT) |
| lua-utf8 | https://github.com/starwing/luautf8/tree/1bb70d45208d4033dcc75efee968be70534dd3ab | [MIT](https://github.com/starwing/luautf8/blob/1bb70d45208d4033dcc75efee968be70534dd3ab/LICENSE) |

src/adapter.mjs contains matching excerpts of pinned pob-mcp Lua code and compatibility changes applied to disposable copies of pob_ops.lua and vanilla_stdio_bridge.lua. Original upstream authors retain their copyrights. The PoB-Lab modifications are documented in source and version history. For any distribution of the adapted sources or binaries, preserve upstream notices and applicable GPL corresponding-source obligations; do not distribute vendor runtimes/assets unless their individual terms have been checked. This repository's source and setup instructions are not a binary distribution or a claim that every possible third-party asset is redistributable.

Public source licensing does not authorize access to the owner-local MCP endpoint or private workspace. No credentials, builds or local runtime files are licensed or intended for publication.

## PoE 2 qualification sources

The isolated PoB2 v0.25.0 candidate uses the following upstream notices. The
qualification fetches the pinned source separately and retains its notices in
the extracted engine and build sources.

| Source | Notice at the candidate source pin |
| --- | --- |
| Path of Building Community PoE2 v0.25.0 | [Core license and third-party notices](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/9a094f80853e72e5ca4a71530363dd5ea478dcb0/LICENSE.md) |
| LuaJIT for PoE2 | [Copyright and license](https://github.com/LuaJIT/LuaJIT/blob/2460b3ff93a1c955de3d62cfc825de7d68dc272e/COPYRIGHT) |
| lua-utf8 for PoE2 | [MIT license](https://github.com/starwing/luautf8/blob/1bb70d45208d4033dcc75efee968be70534dd3ab/LICENSE) |
