-- SPDX-License-Identifier: GPL-3.0-only
-- Normalize only observed native defaults from the v0.25.0 Save/Load
-- cycle. Keep non-default values, multiplicity, child order and unknown data.
return function(root)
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
                if (source == "Default Attack" or weaponGrant) and group.attrib.mainActiveSkillCalcs == "nil" then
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
