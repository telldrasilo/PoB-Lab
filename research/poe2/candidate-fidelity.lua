-- SPDX-License-Identifier: GPL-3.0-only
-- Private disposable synthetic CI snapshot only. Never print item/config
-- content or XML. Files are fixed and pre-created by the trusted parent.
local M={}
local json=require("dkjson")
local function array() return setmetatable({},{__jsontype="array"}) end
local function privateEvidence(b,structure)
  local items,configs,slots=array(),array(),array()
  local total=0
  local tab=b.itemsTab
  for _,row in ipairs(structure.inventory(b)) do
    local item=assert(tab.items[row[1]],"R2_ITEM_READBACK")
    local raw=item:BuildRaw()
    assert(type(raw)=="string" and #raw<=128*1024,"R2_ITEM_READBACK")
    total=total+#raw
    assert(total<=384*1024,"R2_ITEM_READBACK")
    items[#items+1]={item.id,raw,item.variant or json.null,item.variantAlt or json.null,
      item.variantAlt2 or json.null,item.variantAlt3 or json.null,item.variantAlt4 or json.null,item.variantAlt5 or json.null}
  end
  -- Native serialized config (non-default Input + Placeholder), including
  -- unprojected inputs. Sort by identity, not Lua hash iteration order.
  local config={elem="Config"}
  b.configTab:Save(config)
  assert(#config<=32,"R2_MUTATION_RELOAD_MISMATCH")
  for _,set in ipairs(config) do
    assert(set.elem=="ConfigSet" and set.attrib and type(set.attrib.id)=="string",
      "R2_MUTATION_RELOAD_MISMATCH")
    local entries=array()
    local seen={}
    for _,entry in ipairs(set) do
      local a=entry.attrib
      assert((entry.elem=="Input" or entry.elem=="Placeholder") and a and type(a.name)=="string"
        and #a.name<=128 and #entries<4096,"R2_MUTATION_RELOAD_MISMATCH")
      local value,kind,count
      count=0
      for _,k in ipairs({"number","string","boolean"}) do
        if a[k]~=nil then value,kind,count=a[k],k,count+1 end
      end
      local key=entry.elem..":"..a.name
      assert(count==1 and type(value)=="string" and #value<=8192 and not seen[key],
        "R2_MUTATION_RELOAD_MISMATCH")
      total=total+#key+#value
      assert(total<=384*1024,"R2_MUTATION_RELOAD_MISMATCH")
      seen[key]=true
      entries[#entries+1]={key,kind,value}
    end
    table.sort(entries,function(a,c) return a[1]<c[1] end)
    configs[#configs+1]={set.attrib.id,entries}
  end
  -- Occupied core slot activation matters for flasks/charms.
  for _,row in ipairs(structure.capture(b)[7]) do
    local slot=assert(tab.activeItemSet[row[1]],"R2_ITEM_READBACK")
    slots[#slots+1]={row[1],row[2],not not slot.active}
  end
  local evidence=json.encode({1,config.attrib.activeConfigSet,items,configs,slots})
  assert(type(evidence)=="string" and #evidence>0 and #evidence<=512*1024,
    "R2_MUTATION_RELOAD_MISMATCH")
  return evidence
end
local function fixedWrite(path,bytes,limit)
  assert(type(bytes)=="string" and #bytes>0 and #bytes<=limit,"INVALID_SYNTHETIC_XML")
  local check=assert(io.open(path,"rb"),"INVALID_SYNTHETIC_XML")
  local empty=check:read(1)==nil
  assert(check:close() and empty,"INVALID_SYNTHETIC_XML")
  local f=assert(io.open(path,"wb"),"INVALID_SYNTHETIC_XML")
  assert(f:write(bytes),"INVALID_SYNTHETIC_XML")
  assert(f:close(),"INVALID_SYNTHETIC_XML")
end
local function snapshot(b,observation,structure)
  return {observation.key(observation.capture(b)),structure.encode(structure.capture(b)),
    structure.encode(structure.nativeIdentity(b)),structure.encode(structure.inventory(b)),
    privateEvidence(b,structure)}
end
function M.export(b,observation,structure)
  local before=snapshot(b,observation,structure)
  -- SaveDB returns native XML in memory, not SaveDBFile. ItemsTab:Save
  -- reparses items and invalidates weaponData references; force recalculation.
  local bytes=assert(b:SaveDB("synthetic-candidate"),"INVALID_SYNTHETIC_XML")
  b.buildFlag=true
  runCallback("OnFrame")
  local after=snapshot(b,observation,structure)
  for i=1,5 do assert(before[i]==after[i],"R2_MUTATION_RELOAD_MISMATCH") end
  fixedWrite("pob2-candidate.xml",bytes,1024*1024)
  fixedWrite("pob2-candidate-evidence.json",after[5],512*1024)
end
function M.inspect(b,structure)
  fixedWrite("pob2-candidate-evidence.json",privateEvidence(b,structure),512*1024)
end
return M
