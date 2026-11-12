// Pure, conservative measurement-candidate generator. No PoB execution.
// A listed gem is NOT an upgrade recommendation or assertion that obtaining
// a higher level or quality is possible for that specific gem.
export function buildGemMeasurementCandidates(skills) {
  const groups=Array.isArray(skills?.groups)?skills.groups:[];
  const main=skills?.mainSocketGroup;
  const out=[];
  const emit=(g,gem,kind,to)=>{
    const evidence={
      groupIndex:g.index,gemIndex:gem.index,
      gemName:gem.name,from:kind==='level'?gem.level:gem.quality,
      to,activeMainGroup:Number(g.index)===Number(main),
      qualityId:gem.qualityId??null
    };
    out.push({
      id:'gem_'+kind+'_'+g.index+'_'+gem.index,
      type:'ONE_GEM_PARAMETER_MEASUREMENT',parameter:kind,
      evidence,priority:evidence.activeMainGroup?'main_group':'other_group',
      status:'PROPOSED_NOT_EXECUTED',
      warning:'Observed gem values only. Not a predicted DPS improvement, obtainable upgrade, cost estimate or league compatibility claim.'
    });
  };
  for(const g of groups){
    if(g?.enabled===false || !Number.isInteger(g?.index) || g.index<1)continue;
    for(const gem of (Array.isArray(g.gems)?g.gems:[])){
      if(gem?.enabled===false || !Number.isInteger(gem?.index) || gem.index<1 ||
        typeof gem?.name!=='string' || !gem.name.trim())continue;
      // Do NOT assume any particular gem's in-game cap. The numeric bounds
      // are only a conservative shortlist for operator review.
      if(Number.isInteger(gem.level)&&gem.level>=1&&gem.level<20)
        emit(g,gem,'level',gem.level+1);
      if(Number.isInteger(gem.quality)&&gem.quality>=0&&gem.quality<20)
        emit(g,gem,'quality',gem.quality+1);
    }
  }
  out.sort((a,b)=>
    Number(b.evidence.activeMainGroup)-Number(a.evidence.activeMainGroup) ||
    a.evidence.groupIndex-b.evidence.groupIndex ||
    a.evidence.gemIndex-b.evidence.gemIndex ||
    a.parameter.localeCompare(b.parameter));
  return out;
}
