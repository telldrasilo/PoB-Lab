// Exact-match numeric evidence, NOT a complete item or PoB calculation.
// Raw modifiers, user text and unknown lines never leave the local server.
const patterns=[
  ['flatLife',/^\+(\d{1,4}) to maximum Life$/],
  ['flatMana',/^\+(\d{1,4}) to maximum Mana$/],
  ['flatEnergyShield',/^\+(\d{1,4}) to maximum Energy Shield$/],
  ['flatStrength',/^\+(\d{1,4}) to Strength$/],
  ['flatDexterity',/^\+(\d{1,4}) to Dexterity$/],
  ['flatIntelligence',/^\+(\d{1,4}) to Intelligence$/],
  ['fireResistancePct',/^\+(\d{1,3})% to Fire Resistance$/],
  ['coldResistancePct',/^\+(\d{1,3})% to Cold Resistance$/],
  ['lightningResistancePct',/^\+(\d{1,3})% to Lightning Resistance$/],
  ['chaosResistancePct',/^\+(\d{1,3})% to Chaos Resistance$/],
  ['allElementalResistancesPct',/^\+(\d{1,3})% to all Elemental Resistances$/],
  ['spellDamageIncreasedPct',/^(\d{1,3})% increased Spell Damage$/],
  ['lightningDamageIncreasedPct',/^(\d{1,3})% increased Lightning Damage$/],
  ['castSpeedIncreasedPct',/^(\d{1,3})% increased Cast Speed$/],
  ['globalCriticalMultiplierPct',/^\+(\d{1,3})% to Global Critical Strike Multiplier$/],
  ['spellCriticalChanceIncreasedPct',/^(\d{1,3})% increased Critical Strike Chance for Spells$/]
];
export const allowedItemSignalNames=Object.freeze(patterns.map(([name])=>name));

export function extractEquipmentSignals(raw){
  if(typeof raw!=='string')return [];
  const signals=[];
  for(const line of raw.slice(0,16384).split(/\r?\n/)){
    if(line.length>120)continue;
    for(const [stat,pattern] of patterns){
      const match=pattern.exec(line);
      if(!match)continue;
      const value=Number(match[1]);
      if(Number.isInteger(value)&&value>0&&value<=9999)
        signals.push({stat,value});
      break;
    }
    if(signals.length>=16)break;
  }
  return signals;
}
