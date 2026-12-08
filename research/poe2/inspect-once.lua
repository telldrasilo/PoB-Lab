-- SPDX-License-Identifier: GPL-3.0-only
-- Internal one-shot engine entrypoint, not a registered MCP tool.
-- Trusted parent MUST preflight XML, use a disposable offline source snapshot,
-- provide the fixed regular input file, bound the child and verify readback.
-- No arbitrary path/URL, no edit, no SaveDB, no raw input echo.
local function phase(name)
  io.stderr:write("POB_CI_PHASE ENGINE_PHASE_",name,"\n")
  io.stderr:flush()
end
phase("BOOTSTRAP")
local scriptDir = assert(arg[0]:match("^(.*[/\\])"),"R2_SCRIPT_PATH")
dofile(scriptDir .. "headless-bootstrap.lua")
local observation = dofile(scriptDir .. "observe-build.lua")
local structure = dofile(scriptDir .. "observe-structure.lua")
phase("IMPORT")
local f = assert(io.open("pob2-inspect.xml","rb"),"INVALID_SYNTHETIC_XML")
local bytes = assert(f:read(5*1024*1024+1),"INVALID_SYNTHETIC_XML")
assert(f:close())
assert(#bytes > 0 and #bytes <= 5*1024*1024,"INVALID_SYNTHETIC_XML")
loadBuildFromXML(bytes,"isolated-inspect")
assert(main.mode == "BUILD" and not launch.promptMsg and build.targetVersion,
  "BUILD_NOT_READY: INSPECT_IMPORT")
local snapshot = observation.capture(build)
phase("EVIDENCE")
local structuralSnapshot = structure.encode(structure.capture(build))
io.write("POB2_INSPECT_V1\t",observation.key(snapshot),"\n")
io.write("POB2_STRUCTURE_V1\t",structuralSnapshot,"\n")
io.write("POB2_DECLARATIONS_V1\t",structure.encode(structure.nativeIdentity(build)),"\n")
