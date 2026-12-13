-- SPDX-License-Identifier: GPL-3.0-only
-- Internal worker for a supervised, disposable, offline PoB2 0.24.0
-- process. The only input is a bounded request on stdin.
local primary = ...
local phase = "BUILD_LAB_BOOTSTRAP"
local function main()
  local scriptDir = assert(arg[0]:match("^(.*[/\\])"), "BUILD_LAB_SCRIPT_PATH")
  if not primary then assert(loadfile(scriptDir .. "headless-bootstrap.lua"))("0.24.0") end
  local json = require("dkjson")
  local sha256 = require("sha2").sha256
  local maxInput, maxOutput = 65536, 1024 * 1024
  phase = "BUILD_LAB_REQUEST"
  local input = primary and json.encode(primary) or assert(io.stdin:read(maxInput + 1), "BUILD_LAB_WIRE_INVALID")
  assert(#input > 0 and #input <= maxInput, "BUILD_LAB_WIRE_INVALID")
  local request, finish, err = json.decode(input)
  assert(not err and finish == #input + 1 and request.version == 1
    and type(request.plan) == "string" and #request.plan <= 16384
    and (request.trial == "1" or request.trial == "2"), "BUILD_LAB_WIRE_INVALID")
  local indices = request.indices
  if indices == nil then indices = {1, 2, 3} end
  assert(type(indices) == "table" and #indices >= 1 and #indices <= 3 and indices[1] == 1,
    "BUILD_LAB_WIRE_SELECTION")
  local last, selected = 0, {}
  for _, index in ipairs(indices) do
    assert(type(index) == "number" and index == math.floor(index) and index > last and index <= 3,
      "BUILD_LAB_WIRE_SELECTION")
    selected[index], last = true, index
  end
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
    phase = "BUILD_LAB_CAPTURE"
    buildLab.run(scriptDir, "1", read, write, indices)
    result.files = files
  else
    phase = "BUILD_LAB_REIMPORT"
    assert(type(request.xml) == "string" and #request.xml > 0 and type(request.index) == "number"
      and request.index == math.floor(request.index)
      and selected[request.index], "BUILD_LAB_WIRE_FILE")
    local outcome = buildLab.inspectCandidate(scriptDir, request.plan, request.index, request.xml)
    result.proof = { index = request.index, exact = outcome.exact, sha256 = sha256(request.xml),
      measurements = outcome.measurements, control = outcome.control }
  end
  phase = "BUILD_LAB_RESPONSE"
  local encoded = assert(json.encode(result))
  assert(#encoded <= maxOutput, "BUILD_LAB_WIRE_LIMIT")
  io.write("POB2_BUILD_LAB_WIRE_V1\t", encoded, "\n")
end
local ok, failure = pcall(main)
if not ok then
  local code = type(failure) == "string" and failure:match(": (BUILD_LAB_[A-Z0-9_]+)$")
  if not code and type(failure)=="string" then
    local bootstrap = failure:match(": ([A-Z0-9_]+)$")
    if bootstrap == "WRONG_ENGINE" or bootstrap == "UNREVIEWED_VERSION" or bootstrap == "STARTUP_FAILED"
      or bootstrap == "UNEXPECTED_USER_PATH" or bootstrap == "NON_DISPOSABLE_SOURCE" then
      code = "BUILD_LAB_" .. bootstrap
    elseif failure:match("module ['\"]sha2['\"] not found") then
      code = "BUILD_LAB_SHA2_MISSING"
    elseif failure:match("module ['\"]dkjson['\"] not found") then
      code = "BUILD_LAB_DKJSON_MISSING"
    end
  end
  io.stderr:write("POE2_BUILD_LAB_ASSERT_V1\t",code and #code<=52 and code or phase,"\n")
  os.exit(1)
end
