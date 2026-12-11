-- SPDX-License-Identifier: GPL-3.0-only
-- Shared pinned startup; only in a trusted disposable offline engine source snapshot.
local expectedVersion = ... or "0.23.1"
assert(expectedVersion == "0.23.1" or expectedVersion == "0.24.0" or expectedVersion == "0.25.0", "UNREVIEWED_VERSION")
assert(not arg[1], "UNEXPECTED_ARGUMENT")
assert(os.getenv("CI") == "true", "EXPECTED_HEADLESS_CI_MODE")
for _, path in ipairs({"first.run", "installed.cfg", "Settings.xml"}) do
  local f = io.open(path, "rb")
  if f then f:close(); error("NON_DISPOSABLE_SOURCE") end
end
-- The stock wrapper otherwise prompts on initialization errors.
io.read = function() error("UNEXPECTED_INTERACTIVE_READ") end
-- Stock wrapper returns "" for path getters, making Main.lua userPath "/".
-- Set relative paths before Launch initializes, without editing upstream.
local originalDofile = dofile
function dofile(path, ...)
  if path == "Launch.lua" then
    GetScriptPath = function() return "." end
    GetUserPath = function() return "." end
    GetRuntimePath = function() return "../runtime" end
    GetWorkDir = function() return "." end
  end
  return originalDofile(path, ...)
end
dofile("HeadlessWrapper.lua")
dofile = originalDofile
assert(APP_NAME == "Path of Building (PoE2)", "WRONG_ENGINE")
assert(launch and launch.devMode and not launch.promptMsg, "STARTUP_FAILED")
assert(launch.versionNumber == expectedVersion, "UNREVIEWED_VERSION")
assert(main and build and newBuild and loadBuildFromXML, "BUILD_API_UNAVAILABLE")
assert(main.userPath == "./", "UNEXPECTED_USER_PATH")
main.disableDevAutoSave = true
