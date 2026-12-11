-- SPDX-License-Identifier: GPL-3.0-only
-- Candidate adapter for a selected character and a disposable native build.
-- The caller owns API access, the request deadline and private publication.
local json = require("dkjson")
local MAX_BODY = 2 * 1024 * 1024

local function label(value, limit)
  return type(value) == "string" and #value > 0 and #value <= limit
    and not value:find("[%z\1-\31\127]")
end

local function selected(selection)
  return type(selection) == "table"
    and label(selection.id, 64) and #selection.id == 64 and selection.id:match("^[a-fA-F0-9]+$")
    and label(selection.name, 128) and label(selection.league, 128)
end

local function capture(body, selection, freshBuild)
  if type(body) ~= "string" or #body == 0 or #body > MAX_BODY then
    return nil, "CHARACTER_RESPONSE_INVALID"
  end
  local response, after, parseError = json.decode(body, 1)
  local character = type(response) == "table" and response.character
  if parseError or not after or body:sub(after):find("%S") or type(character) ~= "table" then
    return nil, "CHARACTER_RESPONSE_INVALID"
  end
  if character.id ~= selection.id or character.name ~= selection.name
    or character.league ~= selection.league or character.deleted or character.expired then
    return nil, "CHARACTER_SELECTION_CHANGED"
  end
  local level, passives = character.level, character.passives
  if not label(character.class, 128) or type(level) ~= "number"
    or level < 1 or level > 100 or level % 1 ~= 0
    or type(passives) ~= "table" or type(passives.hashes) ~= "table"
    or (passives.quest_stats ~= nil and type(passives.quest_stats) ~= "table")
    or type(character.equipment) ~= "table" or type(character.skills) ~= "table"
    or type(character.jewels) ~= "table" then
    return nil, "CHARACTER_SNAPSHOT_INCOMPLETE"
  end

  local build = freshBuild()
  if not build or build.dbFileName or not build.importTab then
    return nil, "CHARACTER_BUILD_NOT_DISPOSABLE"
  end
  -- GGG marks quest_stats optional. The pinned PoB importer iterates it.
  passives.quest_stats = passives.quest_stats or {}
  build.importTab:ImportItemsAndSkills(character)
  build.importTab:ImportPassiveTreeAndJewels(character)
  if build.characterLevel ~= level then
    return nil, "CHARACTER_IMPORT_FAILED"
  end
  local xml = build:SaveDB("Character snapshot")
  if type(xml) ~= "string" or #xml == 0 or #xml > MAX_BODY then
    return nil, "CHARACTER_IMPORT_FAILED"
  end
  local version = type(character.metadata) == "table" and character.metadata.version
  return { xml = xml, gameVersion = label(version, 32) and version or nil }
end

local function download(api, selection, freshBuild, finish)
  if not selected(selection) then
    return finish(nil, "CHARACTER_SELECTION_INVALID")
  end
  local expected = { id = selection.id, name = selection.name, league = selection.league }
  local settled = false
  local function receive(body, err)
    if settled then return end
    settled = true
    if err then
      if err == api.ERROR_NO_AUTH or err == "Response code: 401" then
        return finish(nil, "CHARACTER_AUTH_REQUIRED")
      end
      if err == "Response code: 429" then return finish(nil, "CHARACTER_RATE_LIMITED") end
      return finish(nil, "CHARACTER_DOWNLOAD_FAILED")
    end
    local ok, result, why = pcall(capture, body, expected, freshBuild)
    if not ok then return finish(nil, "CHARACTER_IMPORT_FAILED") end
    return finish(result, why)
  end
  local started, failure = pcall(api.DownloadCharacter, api, "poe2", expected.name, receive)
  if not started then
    if settled then error(failure, 0) end
    receive(nil, "CHARACTER_DOWNLOAD_FAILED")
  end
end

return { download = download }
