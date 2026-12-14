-- SPDX-License-Identifier: GPL-3.0-only
-- Normalize only observed native defaults from the v0.25.0 Save/Load
-- cycle. Keep non-default values, multiplicity, ordered lists and unknown data.
-- Compare the supplied declarations with SaveDB, including inactive sets.
-- Additions are allowed only at their native location. Never discard an
-- existing input because the engine failed to save it.
local function check(ok)
  if not ok then error("MIGRATION_LOSSY_IMPORT", 0) end
end

local function defaults(node, attrs)
  for k,v in pairs(attrs) do if node.attrib[k] == nil then node.attrib[k] = v end end
end

-- These collections are keyed in the loader. Do not sort specs, sets,
-- socket groups, gems, custom modifier blocks or modifiers.
local function keyed(node, key, added)
  local seen = {}
  for i=#node,1,-1 do
    local row = node[i]
    local id = key(row)
    check(id and not seen[id])
    seen[id] = row
    if added and added(row,id) then table.remove(node,i) end
  end
  table.sort(node,function(a,b) return key(a)<key(b) end)
  return seen
end

local function itemText(node)
  local lines, seen = {}, {}
  local armour = build.itemsTab.items[tonumber(node.attrib.id)].base.armour
  for line in node[1]:gmatch("[^\r\n]+") do
    -- Item:BuildModListForSlotNum recomputes these two armour headers.
    if line:match("^Implicits:") then armour=nil end
    local field = armour and line:match("^(%a+): %d+$")
    if field=="Armour" or field=="Evasion" then
      check(not seen[field])
      seen[field]=true
    else
      lines[#lines+1] = line
    end
  end
  return lines
end

local function item(a,b)
  local x,y = itemText(a),itemText(b)
  local i, headers = 1, true
  for _,line in ipairs(y) do
    if line:match("^Implicits:") then headers=false end
    if line == x[i] then i=i+1
    else
      -- Item:BuildRaw adds derived headers to compact item descriptions.
      check(headers and (line:match("^LevelReq: %d+$") or line:match("^Charm Slots: %d+$")
        or line:match("^Base Type Id: %S+$") or line=="Quality: 0"))
    end
  end
  check(i == #x+1)
  a[1], b[1] = table.concat(x,"\n"), table.concat(x,"\n")
  -- Legacy ModRange children are generated from the parsed modifier lines.
  if #a==1 then
    for j=#b,2,-1 do
      local r=b[j]
      check(r.elem=="ModRange" and tonumber(r.attrib.range)==main.defaultItemAffixQuality)
      table.remove(b,j)
    end
  end
end

local function slots(a,b)
  local function key(r) return r.elem..":"..(r.attrib.name or r.attrib.slotName) end
  for _,r in ipairs(a) do
    if r.elem=="Slot" then
      defaults(r,{itemPbURL=""})
      if r.attrib.active=="false" then r.attrib.active=nil end
    end
  end
  local seen=keyed(a,key)
  keyed(b,key,function(r,id)
    return not seen[id] and (r.elem=="Slot" and r.attrib.itemId=="0" and not r.attrib.active
      and not r.attrib.note and r.attrib.itemPbURL=="" or r.elem=="RuneSlot" and r.attrib.runeName=="None")
  end)
end

local function config(a,b)
  local tab=build.configTab
  local set=tab.configSets[tonumber(a.attrib.id)]
  local function key(r)
    if r.elem=="CustomModifierBlock" then return "block"..r.order end
    check(r.elem=="Input" or r.elem=="Placeholder")
    return r.elem..":"..r.attrib.name
  end
  for _,node in ipairs({a,b}) do
    local index=0
    for _,r in ipairs(node) do
      if r.elem=="CustomModifierBlock" then index=index+1 r.order=index end
    end
  end
  local seen=keyed(a,key)
  local saved=keyed(b,key,function(r,id)
    if seen[id] then return false end
    return r.elem=="Placeholder" and r.attrib.number and tonumber(r.attrib.number)==set.placeholder[r.attrib.name]
      or r.elem=="CustomModifierBlock" and #r==0 and r.attrib.enabled=="true" and r.attrib.title=="Default"
  end)
  -- ConfigTab:Save omits exactly GetDefaultState, including enemyLevel
  -- when it equals the active placeholder. Verify the typed native input.
  for i=#a,1,-1 do
    local r=a[i]
    if r.elem=="Input" and not saved[key(r)] then
      local k=r.attrib.name
      local v=set.input[k]
      -- GetDefaultState consults the *active* placeholder even when
      -- saving other sets. A different local default would lose an input.
      local own=set.placeholder[k]
      if own==nil then own=tab.defaultState[k] end
      check(tab.varControls[k] and v~=nil and v==own and v==tab:GetDefaultState(k,type(v))
        and r.attrib[type(v)]==tostring(v) and #r==0)
      for name in pairs(r.attrib) do check(name=="name" or name==type(v)) end
      table.remove(a,i)
    end
  end
end

local function sortedIds(value)
  local ids={}
  for n in value:gmatch("[^,]+") do
    check(tostring(tonumber(n))==n)
    ids[#ids+1]=tonumber(n)
  end
  check(table.concat(ids,",")==value)
  table.sort(ids)
  return table.concat(ids,",")
end

local function spec(a,b)
  a.attrib.nodes=sortedIds(a.attrib.nodes)
  local function choice(r) return r.elem..":"..(r.attrib.nodeId or "") end
  for _,r in ipairs(a) do
    if r.elem=="Overrides" then
      keyed(r,choice)
      for _,o in ipairs(r) do
        if o.elem=="AttributeOverride" then
          for _,k in ipairs({"strNodes","intNodes","dexNodes"}) do o.attrib[k]=sortedIds(o.attrib[k]) end
        end
      end
    end
  end
  defaults(a,{classId=b.attrib.classId,ascendClassId=b.attrib.ascendClassId})
  if a.attrib.secondaryAscendClassId=="0" and b.attrib.secondaryAscendClassId=="nil" then
    a.attrib.secondaryAscendClassId="nil"
  end
  for i=#b,1,-1 do
    local r=b[i]
    if r.elem=="Overrides" then
      keyed(r,choice)
    elseif r.elem=="URL" or r.elem=="Sockets" and #r==0 then
      local found=false
      for _,row in ipairs(a) do if row.elem==r.elem then found=true end end
      if not found then table.remove(b,i) end
    end
  end
end

local function skills(a,b)
  -- SkillsTab appends grants from the active tree/equipment on load.
  for i=#b,#a+1,-1 do
    local r=b[i]
    local source=r.attrib.source or ""
    check(r.elem=="Skill" and (source:match("^Tree:[1-9]%d*$") or source:match("^Item:[1-9]%d*:"))
      and not r.attrib.removed and #r==1 and r[1].elem=="Gem")
    table.remove(b,i)
  end
  local function explicitDefault(original, saved, key, value)
    if original.attrib[key]=="nil" and saved.attrib[key]==value then
      original.attrib[key]=value
    end
  end
  for i,group in ipairs(a) do
    local savedGroup=b[i]
    if group.elem=="Skill" and savedGroup and savedGroup.elem=="Skill" then
      -- The pinned SkillsTab loader defaults both active indices to 1.
      explicitDefault(group,savedGroup,"mainActiveSkill","1")
      explicitDefault(group,savedGroup,"mainActiveSkillCalcs","1")
    end
    for j,gem in ipairs(group) do
      if gem.elem=="Gem" then
        defaults(gem,{enableGlobal1="true",enableGlobal2="false",corrupted="false",corruptLevel="0"})
        local savedGem=savedGroup and savedGroup[j]
        if savedGem and savedGem.elem=="Gem" then
          -- Public export may serialize nil; the native loader resolves these
          -- to false/0. Accept only when SaveDB emitted that exact default.
          explicitDefault(gem,savedGem,"corrupted","false")
          explicitDefault(gem,savedGem,"corruptLevel","0")
        end
      end
    end
  end
end

local function desktop(root,saved)
  local optional={Calcs=true,Import=true,Party=true,TreeView=true}
  local function key(r) return r.elem end
  local original=keyed(root,key)
  local output=keyed(saved,key,function(r,id) return not original[id] and optional[id] end)
  local compare={Spec=spec,Item=item,ItemSet=slots,SkillSet=skills,ConfigSet=config}
  defaults(original.Build,{viewMode="TREE"})
  defaults(original.Items,{showStatDifferences="true"})
  defaults(original.Skills,{sortGemsByDPS="true",sortGemsByDPSField="CombinedDPS",showLegacyGems="false",showSupportGemTypes="ALL"})
  if #original.Build==0 and #output.Build==1 and output.Build[1].elem=="TimelessData" then table.remove(output.Build) end
  if original.Calcs then
    local function section(r) return r.elem..":"..(r.attrib.name or r.attrib.id)..":"..(r.attrib.subsection or "") end
    local seen=keyed(original.Calcs,section)
    keyed(output.Calcs,section,function(r,id) return not seen[id] and r.elem=="Section" and r.attrib.collapsed=="false" end)
  end
  for _,section in ipairs({"Tree","Items","Config","Skills"}) do
    for i,row in ipairs(original[section]) do
      local other=output[section][i]
      check(other and row.elem==other.elem)
      if compare[row.elem] then compare[row.elem](row,other) end
    end
  end
end

return function(root,saved,knight)
  if saved then return desktop(root,saved) end
  for _, section in ipairs(root) do
    if type(section) == "table" then
      if section.elem == "Build" then
        for _, child in ipairs(section) do
          if type(child) == "table" and child.elem == "TimelessData" and child.attrib.socketFilterDistance == nil then
            child.attrib.socketFilterDistance = "0"
          end
        end
      elseif section.elem == "Config" then
        for _, set in ipairs(section) do
          if type(set) == "table" and set.elem == "ConfigSet" and set.attrib.title == nil then set.attrib.title = "Default" end
        end
      elseif section.elem == "Items" then
        local found = false
        for _, child in ipairs(section) do
          if type(child) == "table" and child.elem == "TradeSearchWeights" then found = true end
        end
        if not found then section[#section + 1] = {elem="TradeSearchWeights", attrib={}} end
      elseif section.elem == "Skills" then
        if section.attrib.defaultGemQuality == "nil" then section.attrib.defaultGemQuality = "0" end
        for _, set in ipairs(section) do
          if type(set) == "table" and set.elem == "SkillSet" then
            for _, group in ipairs(set) do
              if type(group) == "table" and group.elem == "Skill" then
                if group.attrib.includeInFullDPS == "nil" then group.attrib.includeInFullDPS = "false" end
                local source,slot = group.attrib.source or "",group.attrib.slot or ""
                local weaponGrant = source:match("^Item:[1-9]%d*:[^%c]+$")
                  and (slot:match("^Weapon [12]$") or slot:match("^Weapon [12] Swap$"))
                -- SkillsTab:LoadSocketGroup (76a451c:324) uses tonumber(mainActiveSkillCalcs) or 1.
                if (source == "Default Attack" or weaponGrant or knight and source == "" or knight and source:match("^Tree:[1-9]%d*$")) and group.attrib.mainActiveSkillCalcs == "nil" then
                  group.attrib.mainActiveSkillCalcs = "1"
                end
                for _, gem in ipairs(group) do
                  if type(gem) == "table" and gem.elem == "Gem" then
                    if gem.attrib.statSetIndex == nil then gem.attrib.statSetIndex = "nil" end
                    if gem.attrib.statSetIndexCalcs == nil then gem.attrib.statSetIndexCalcs = "nil" end
                  end
                end
              end
            end
          end
        end
      end
    end
  end
end
