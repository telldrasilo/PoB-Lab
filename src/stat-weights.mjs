// Bounded selection of upstream's global-affix probes. Never edits equipment.
// Prefer jewellery carriers to avoid local armour/weapon scaling ambiguity.
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
export const carriers=['Ring 1','Ring 2','Amulet','Belt'];
export const probeIds=['life-flat','life-inc','es-flat','es-inc','res-fire','res-cold','res-lightning','res-chaos','max-res','block-attack','suppression','str','dex','int','inc-damage','inc-spell','inc-attack','inc-elemental','inc-dot','inc-physical','inc-fire','inc-cold','inc-lightning','inc-chaos','attack-speed','cast-speed','crit-chance','crit-multi','added-physical-spells','added-fire-spells','added-cold-spells','added-lightning-spells','added-chaos-spells','pen-fire','pen-cold','pen-lightning'];
const metrics=['CombinedDPS','TotalEHP','Life','EnergyShield','Mana','PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken','ChaosMaximumHitTaken'];
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const close=(a,b)=>a===null&&b===null||a!==null&&b!==null&&Math.abs(a-b)<=Math.max(1e-6,Math.abs(a)*1e-6);
const project=s=>Object.fromEntries(metrics.map(k=>[k,num(s?.[k])]));
const pct=(a,b)=>a===null||b===null||b===0?null:(a-b)/b*100;
export async function measureWeights(client,probes,options){
 const ids=options.probes;
 const items=await client.getItems();
 const carrier=(options.slot?[options.slot]:carriers).map(slot=>items.find(i=>i.slot===slot&&i.shown!==false&&i.rarity==='RARE'&&typeof i.raw==='string'&&i.raw.length>0)).find(Boolean);
 if(!carrier)return {status:'NO_RARE_JEWELLERY_CARRIER',probes:[]};
 const call=repItem=>client.calcWith({repItem,repSlotName:carrier.slot,useFullDPS:false,fields:[...metrics,'MissingFireResist','MissingColdResist','MissingLightningResist','MissingChaosResist']});
 const control=await call(carrier.raw);
 const base=project(control.base),roundtrip=project(control.output);
 if(base.Life===null||base.TotalEHP===null||!metrics.every(k=>close(base[k],roundtrip[k])))return {status:'CARRIER_ROUNDTRIP_MISMATCH',slot:carrier.slot,probes:[]};
 const originalUnparsed=new Set(control.unrecognisedLines??[]);
 const results=[];
 for(const id of ids){
  const p=probes.find(x=>x.id===id);if(!p)throw Error('UPSTREAM_PROBE_NOT_FOUND');
  let roll=p.roll;
  if(p.resistElement){const missing=num(control.base?.['Missing'+p.resistElement+'Resist']);
    if(missing===null){results.push({id,label:p.label,status:'RESIST_HEADROOM_UNKNOWN',roll:null});continue;}
    roll=Math.min(roll,Math.max(0,missing));
    if(roll===0){results.push({id,label:p.label,status:'CAPPED',roll});continue;}
  }
  const trial=await call(carrier.raw+'\n'+p.line(roll));
  if((trial.unrecognisedLines??[]).some(l=>!originalUnparsed.has(l))){results.push({id,label:p.label,status:'UNRECOGNISED',roll});continue;}
  if(!metrics.every(k=>close(base[k],num(trial.base?.[k]))))throw Error('WEIGHT_BASELINE_DRIFT');
  const values=project(trial.output);
  if(values.Life===null||values.TotalEHP===null)throw Error('WEIGHT_OUTPUT_INCOMPLETE');
  const change=Object.fromEntries(metrics.map(k=>[k,pct(values[k],base[k])]));
  results.push({id,label:p.label,roll,status:metrics.some(k=>!close(base[k],values[k]))?'MEASURED':'NO_EFFECT',percent_change:change});
 }
 const end=await call(carrier.raw);
 if(!metrics.every(k=>close(base[k],num(end.base?.[k]))&&close(base[k],num(end.output?.[k]))))throw Error('WEIGHT_BASELINE_DRIFT');
 return {status:'MEASURED',slot:carrier.slot,baseline:base,probes:results,note:'One typical added roll, selected-skill DPS, not FullDPS. Hypothetical global modifiers; not proof of craftability or linear scaling.'};
}
export async function upstreamWeights(client,upstreamRoot,options){
 const {PROBES}=await import(pathToFileURL(join(upstreamRoot,'build','services','statWeights.js')).href);
 return measureWeights(client,PROBES,options);
}
