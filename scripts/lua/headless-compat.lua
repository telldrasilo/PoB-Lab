-- PoB Lab read-only compatibility shim for stock Path of Building's "#@" file
-- header. Injected only in an isolated headless PoB process via LUA_INIT=@...
--
-- PoB's SimpleGraphic loader recognizes the "#@" / "#@ SimpleGraphic"
-- first-line marker; standard LuaJIT cannot parse it. This shim turns
-- ONLY the recognized marker into a comment at load time. No on-disk
-- PoB source is edited and the Lua chunk's line numbers are preserved.
--
-- Restrict normalization to the known official PoB entrypoint names.
-- This is not a general-purpose Lua source rewriter.

local native_loadfile = loadfile
local native_dofile = dofile
local allowed = {
  ["HeadlessWrapper.lua"] = true,
  ["Launch.lua"] = true,
  ["LaunchInstall.lua"] = true,
  ["UpdateCheck.lua"] = true,
  ["UpdateApply.lua"] = true,
  ["browse.lua"] = true,
}

local function get_marked_source(path)
  if type(path) ~= "string" then return nil end
  local name = path:gsub("\\", "/"):match("([^/]+)$")
  if not allowed[name] then return nil end

  local file = io.open(path, "rb")
  if not file then return nil end
  local header = file:read("*l")
  if not header or not (
    header:match("^#@%s*$") or
    header:match("^#@%s+SimpleGraphic%s*$")
  ) then
    file:close()
    return nil
  end

  file:seek("set", 0)
  local source = file:read("*a")
  file:close()
  return source
end

local function load_compatible(path)
  local source = get_marked_source(path)
  if source then
    -- Prefixing "--" comments out the magic header without deleting the line;
    -- traceback line numbers and every subsequent source byte are unchanged.
    local chunk, err = loadstring("--" .. source, "@" .. path)
    return chunk, true, err
  end
  return nil, false, nil
end

function loadfile(path, ...)
  local fn, handled, err = load_compatible(path)
  if handled then return fn, err end
  return native_loadfile(path, ...)
end

function dofile(path, ...)
  local fn, handled, err = load_compatible(path)
  if handled then
    if not fn then error(err, 2) end
    return fn()
  end
  return native_dofile(path, ...)
end
