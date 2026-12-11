-- SPDX-License-Identifier: GPL-3.0-only
-- This entry is launched only in a disposable pinned engine snapshot.
local maxInput = 2 * 1024 * 1024
local maxOutput = 1024 * 1024
local function main()
  local scriptDir = assert(arg[0]:match("^(.*[/\\])"), "EXPERIMENT_SCRIPT_PATH")
  assert(loadfile(scriptDir .. "headless-bootstrap.lua"))("0.24.0")
  local json = require("dkjson")
  local bytes = assert(io.stdin:read(maxInput + 1), "EXPERIMENT_WIRE")
  assert(#bytes <= maxInput, "EXPERIMENT_WIRE")
  local request, pos, err = json.decode(bytes)
  assert(not err and pos == #bytes + 1 and type(request) == "table", "EXPERIMENT_WIRE")
  local worker = dofile(scriptDir .. "build-experiment-native.lua")
  local ok, result = pcall(worker.run, scriptDir, request)
  local reply
  if ok then
    reply = {version=1, status="OK", result=result}
  else
    local reason = type(result) == "string" and result:match(": (EXPERIMENT_[A-Z_]+)$")
    assert(reason and #reason <= 64, "EXPERIMENT_ENGINE")
    reply = {version=1, status="REJECTED", reason=reason}
  end
  local encoded = assert(json.encode(reply), "EXPERIMENT_REPLY")
  assert(#encoded < maxOutput - 64, "EXPERIMENT_REPLY")
  io.write("\nPOB2_EXPERIMENT_WIRE_V1\t", encoded, "\n")
end
if not pcall(main) then
  io.stderr:write("POE2_BUILD_LAB_ASSERT_V1\tBUILD_LAB_EXPERIMENT_ENGINE\n")
  os.exit(1)
end
