-- SPDX-License-Identifier: GPL-3.0-only
-- Run twice in a disposable, offline PoB 0.24.0 source tree using LuaJIT.
local root = arg[0]:gsub("\\", "/"):match("^(.*/)")
assert(root, "CHARACTER_FIXTURE_SCRIPT_PATH")
assert(loadfile(root .. "headless-bootstrap.lua"))("0.24.0")
assert(not main.api.authToken and not main.api.refreshToken, "CHARACTER_FIXTURE_HAS_ACCOUNT_STATE")
local adapter = dofile(root .. "character-snapshot.lua")
local json = require("dkjson")
local snapshotFile = "pob2-character-fixture.xml"
local selection = { id = string.rep("b", 64), name = "LabSyncWitch", league = "SyncFixture" }

local function expectBuild()
  assert(build.spec.curClassName == "Witch" and build.characterLevel == 20, "CHARACTER_CLASS_LEVEL")
  assert(build.spec.allocNodes[4739], "CHARACTER_PASSIVE")
  local gems = build.skillsTab.socketGroupList[1].gemList
  assert(gems[1].nameSpec == "Spark" and gems[1].level == 3, "CHARACTER_SKILL")
  assert(gems[2].nameSpec == "Rapid Casting I" and gems[2].level == 1, "CHARACTER_SUPPORT")
  local ring = build.itemsTab.items[build.itemsTab.activeItemSet["Ring 1"].selItemId]
  assert(ring and ring.baseName == "Sapphire Ring" and ring.itemLevel == 44, "CHARACTER_RING")
end

local stage = os.getenv("POB2_CHARACTER_TEST_STAGE")
if stage == "reimport" then
  local file = assert(io.open(snapshotFile, "rb"))
  local xml = assert(file:read(2 * 1024 * 1024 + 1))
  assert(file:close() and #xml <= 2 * 1024 * 1024)
  loadBuildFromXML(xml, "Independent character verification")
  expectBuild()
  print("POE2_CHARACTER_INDEPENDENT_REIMPORT_PASS")
  return
end
assert(stage == "capture", "CHARACTER_FIXTURE_STAGE")

local character = {
  id = selection.id, name = selection.name, league = selection.league, realm = "pc",
  class = "Witch", level = 20,
  equipment = { { id = string.rep("a", 64), name = "", typeLine = "Sapphire Ring",
    baseType = "Sapphire Ring", inventoryId = "Ring", frameType = 0, ilvl = 44 } },
  jewels = {},
  skills = { { typeLine = "Spark", properties = { { name = "Level", values = { { "3", 0 } } } },
    socketedItems = { { typeLine = "Rapid Casting I", support = true,
      properties = { { name = "Level", values = { { "1", 0 } } } } } } } },
  passives = { hashes = { 4739 }, mastery_effects = {}, skill_overrides = {}, specialisations = {}, jewel_data = {} },
  metadata = { version = "fixture" },
}

local requests, creates, finishes = 0, 0, 0
local function fakeAPI(body, err)
  return { DownloadCharacter = function(_, realm, name, receive)
    requests = requests + 1
    assert(realm == "poe2" and name == selection.name, "CHARACTER_WRONG_REQUEST")
    receive(body, err)
    receive(body, err)
  end }
end
local function fresh()
  creates = creates + 1
  newBuild()
  return build
end
local function response(row)
  return assert(json.encode({ character = row }))
end
local function rejected(body, errorCode, downstreamError)
  local previous = creates
  local calls = 0
  adapter.download(fakeAPI(body, downstreamError), selection, fresh, function(result, why)
    calls = calls + 1
    assert(result == nil and why == errorCode, "CHARACTER_REFUSAL")
  end)
  assert(calls == 1 and creates == previous, "CHARACTER_REFUSAL_MUTATED_BUILD")
end
rejected(response(character) .. " true", "CHARACTER_RESPONSE_INVALID")
rejected(response(character):gsub(selection.league, "UnexpectedLeague"), "CHARACTER_SELECTION_CHANGED")
rejected(response(character):gsub(selection.id, string.rep("c", 64)), "CHARACTER_SELECTION_CHANGED")
rejected(response(character):gsub(selection.name, "UnexpectedCharacter"), "CHARACTER_SELECTION_CHANGED")
rejected(response({ id = selection.id, name = selection.name, league = selection.league, level = 20, class = "Witch" }),
  "CHARACTER_SNAPSHOT_INCOMPLETE")
rejected(nil, "CHARACTER_AUTH_REQUIRED", "Response code: 401")
rejected(nil, "CHARACTER_RATE_LIMITED", "Response code: 429")

local beforeInvalid = requests
adapter.download(fakeAPI(response(character)), { name = "\n" }, fresh, function(result, why)
  assert(result == nil and why == "CHARACTER_SELECTION_INVALID", "CHARACTER_INVALID_SELECTION_ACCEPTED")
end)
assert(requests == beforeInvalid and creates == 0, "CHARACTER_INVALID_SELECTION_DISPATCHED")

local sameBody = response(character)
adapter.download(fakeAPI(sameBody), selection, function()
  return { dbFileName = "existing-build.xml" }
end, function(result, why)
  assert(result == nil and why == "CHARACTER_BUILD_NOT_DISPOSABLE", "CHARACTER_EXISTING_BUILD_ACCEPTED")
end)

local captured
local startRequests = requests
adapter.download(fakeAPI(sameBody), selection, fresh, function(result, why)
  finishes = finishes + 1
  captured = assert(result, why)
end)
assert(finishes == 1 and creates == 1 and requests == startRequests + 1 and captured.gameVersion == "fixture",
  "CHARACTER_NOT_ONE_SNAPSHOT")
expectBuild()
local previous = io.open(snapshotFile, "rb")
if previous then previous:close(); error("CHARACTER_FIXTURE_ALREADY_EXISTS") end
local file = assert(io.open(snapshotFile, "wb"))
assert(file:write(captured.xml) and file:close())
print("POE2_CHARACTER_SINGLE_RESPONSE_PASS")
