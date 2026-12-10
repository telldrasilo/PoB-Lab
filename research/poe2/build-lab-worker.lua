-- SPDX-License-Identifier: GPL-3.0-only
-- Internal worker for a supervised, disposable, offline PoB2 0.24.0
-- process. The only input is a bounded request on stdin.
local scriptDir = assert(arg[0]:match("^(.*[/\\])"), "BUILD_LAB_SCRIPT_PATH")
assert(loadfile(scriptDir .. "headless-bootstrap.lua"))("0.24.0")
local json = require("dkjson")
local sha256 = require("sha2").sha256
local maxInput, maxOutput = 65536, 1024 * 1024
local input = assert(io.stdin:read(maxInput + 1), "BUILD_LAB_WIRE_INVALID")
assert(#input > 0 and #input <= maxInput, "BUILD_LAB_WIRE_INVALID")
local request, finish, err = json.decode(input)
assert(not err and finish == #input + 1 and request.version == 1
  and type(request.plan) == "string" and #request.plan <= 16384
  and (request.trial == "1" or request.trial == "2"), "BUILD_LAB_WIRE_INVALID")
local files = {}
local function read(name)
  assert(name == "build-lab-plan.json", "BUILD_LAB_WIRE_FILE")
  return request.plan
end
local function write(name, bytes)
  assert(request.trial == "1" and not files[name] and #bytes > 0
    and #bytes <= maxOutput, "BUILD_LAB_WIRE_FILE")
  files[name] = bytes
end
local buildLab = dofile(scriptDir .. "build-lab-native.lua")
local result = {version = 1, trial = request.trial}
if request.trial == "1" then
  buildLab.run(scriptDir, "1", read, write)
  result.files = files
else
  assert(type(request.xml) == "string" and #request.xml > 0 and type(request.index) == "number"
    and request.index == math.floor(request.index)
    and request.index >= 1 and request.index <= 3, "BUILD_LAB_WIRE_FILE")
  local outcome = buildLab.inspectCandidate(scriptDir, request.plan, request.index, request.xml)
  result.proof = { index = request.index, exact = outcome.exact, sha256 = sha256(request.xml) }
end
local encoded = assert(json.encode(result))
assert(#encoded <= maxOutput, "BUILD_LAB_WIRE_LIMIT")
io.write("POB2_BUILD_LAB_WIRE_V1\t", encoded, "\n")
