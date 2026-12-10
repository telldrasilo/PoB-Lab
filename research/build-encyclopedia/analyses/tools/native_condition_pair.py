#!/usr/bin/env python3
# Fixed public-data research experiment, no source/variant persistence or network execution.
import base64, copy, hashlib, json, math, pathlib, subprocess, tempfile, time, xml.etree.ElementTree as ET, zlib
from concurrent.futures import ThreadPoolExecutor

import argparse
parser=argparse.ArgumentParser(description='Fixed public native conditional-pair experiment; see analyses/README.md for the workspace layout.')
parser.add_argument('--workspace',required=True,type=pathlib.Path)
parser.add_argument('--case',choices=['alilgupee','ellishouts'],default='alilgupee')
args=parser.parse_args()
ROOT=args.workspace.resolve()
CASE=args.case
EXPECTED_LEVEL=89 if CASE=='alilgupee' else 97
EXPECTED_GROUP=10 if CASE=='alilgupee' else 1
EXPECTED_SKILL='Twister' if CASE=='alilgupee' else 'Azmerian Wolf'
BASE=ROOT/'pob-encyclopedia/research/build-encyclopedia'
SOURCE=BASE/'collections/2026-12-11-league-closeout/captures/defence'/('05-hc-witchhunter-alilgupee/week-1.pob.txt' if CASE=='alilgupee' else '08-runes-hc-gemling-ellishouts/latest.pob.txt')
raw=SOURCE.read_bytes();code=raw.strip();xml=zlib.decompress(base64.urlsafe_b64decode(code+b'='*(-len(code)%4)))
source_root=ET.fromstring(xml)
base_nodes=set(map(int,source_root.find('Tree/Spec').get('nodes').split(',')))
node_ids={'escape':5227,'careful':17955}
command=['unshare','--user','--map-root-user','--net','/usr/bin/bwrap','--unshare-pid','--cap-drop','ALL','--die-with-parent','--new-session','--ro-bind','/usr','/usr','--ro-bind','/lib','/lib','--ro-bind','/lib64','/lib64','--proc','/proc','--dev','/dev','--ro-bind',str(ROOT/'pob-upstream'),'/engine','--ro-bind',str(ROOT/'pob-engine-context'),'/project','--ro-bind',str(ROOT/'luajit/src/luajit'),'/luajit','--ro-bind',str(ROOT/'native-modules'),'/modules','--ro-bind',str(ROOT/'native-first'),'/input','--ro-bind',str(pathlib.Path(__file__).with_name('native_snapshot.lua')),'/probe.lua','--tmpfs','/tmp','--clearenv','--setenv','PATH','/usr/bin:/bin','--setenv','HOME','/tmp','--setenv','TMPDIR','/tmp','--setenv','CI','true','--setenv','LUA_INIT','@/project/scripts/lua/headless-compat.lua','--setenv','LUA_PATH','/engine/src/?.lua;/engine/src/?/init.lua;/engine/runtime/lua/?.lua;/engine/runtime/lua/?/init.lua','--setenv','LUA_CPATH','/modules/?.so','--chdir','/engine/src','--','/luajit','/probe.lua']
assert subprocess.check_output(['git','-C',str(ROOT/'pob-engine-context'),'rev-parse','HEAD'],text=True).strip()=='b15c5f4a308d25ef04d4189ac593d054d3ee3464'
assert subprocess.check_output(['git','-C',str(ROOT/'luajit'),'rev-parse','HEAD'],text=True).strip()=='2460b3ff93a1c955de3d62cfc825de7d68dc272e'
assert subprocess.check_output(['git','-C',str(ROOT/'luautf8'),'rev-parse','HEAD'],text=True).strip()=='1bb70d45208d4033dcc75efee968be70534dd3ab'
for checkout in ('pob-upstream','pob-engine-context','luajit','luautf8'):
 subprocess.run(['git','-C',str(ROOT/checkout),'diff','--quiet','HEAD','--'],check=True)
assert subprocess.check_output(['git','-C',str(ROOT/'pob-encyclopedia'),'show','9ed75b79767f4005a4f23b9d210de1ec4e269972:'+SOURCE.relative_to(ROOT/'pob-encyclopedia').as_posix()])==raw
assert subprocess.check_output(['git','-C',str(ROOT/'pob-upstream'),'rev-parse','HEAD'],text=True).strip()=='473b801a0c64ab8d735f92077334e49134c4c8c5'
records=[]
def run_case(spec):
 name,escape,careful,hit=spec
 tree=copy.deepcopy(source_root)
 removed=[v for k,v in node_ids.items() if not (escape if k=='escape' else careful)]
 tree.find('Tree/Spec').set('nodes',','.join(str(n) for n in sorted(base_nodes-set(removed))))
 inp=next(n for n in tree.findall('Config/ConfigSet/Input') if n.get('name')=='conditionBeenHitRecently')
 inp.set('boolean',str(hit).lower())
 candidate=ET.tostring(tree,encoding='utf-8',xml_declaration=True)
 with tempfile.TemporaryDirectory(prefix='encyclopedia-pair-',dir=ROOT) as tmp:
  d=pathlib.Path(tmp);(d/'input.xml').write_bytes(candidate)
  cmd=[str(d) if x==str(ROOT/'native-first') else x for x in command]
  started=time.monotonic();r=subprocess.run(cmd,capture_output=True,timeout=60)
  if r.returncode:raise RuntimeError((name,r.returncode,r.stderr.decode()[-3000:]))
  lines=[x for x in r.stdout.decode().splitlines() if x.startswith('ENCYCLOPEDIA_NATIVE_V1\t')]
  assert len(lines)==1
  result=json.loads(lines[0].split('\t',1)[1])
  actual_nodes={n['id'] for n in result['nodes']}
  assert actual_nodes==base_nodes-set(removed),(name,actual_nodes^(base_nodes-set(removed)))
  assert result['beenHitRecently']==hit and result['level']==EXPECTED_LEVEL and result['skillName']==EXPECTED_SKILL and result['mainSocketGroup']==EXPECTED_GROUP
  fields=['Evasion','DeflectionRating','DeflectChance','sharedAegis','Armour','Life','EnergyShield','TotalEHP','FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken','PhysicalMaximumHitTaken','ChaosMaximumHitTaken','Int','ReqInt','Dex','ReqDex','CombinedDPS','ManaRegenRecovery','ManaPerSecondCost']
  return {'case':name,'escapeStrategy':escape,'carefulConsideration':careful,'beenHitRecently':hit,'removedNodes':removed,'candidateXmlSha256':hashlib.sha256(candidate).hexdigest(),'elapsedSeconds':round(time.monotonic()-started,4),'inputChanges':'Only Spec.nodes removing the declared leaf nodes and conditionBeenHitRecently; all other XML elements retained, cached numbers recalculated by native engine.','readback':{'allocatedNodeSetExact':True,'mainSocketGroup':EXPECTED_GROUP,'skill':EXPECTED_SKILL,'level':EXPECTED_LEVEL,'engineVersion':result['engineVersion'],'groupCount':len(result['groups'])},'values':{k:result['values'].get(k) for k in fields},'fullScalarOutput':result['values'],'nonfinite':result['nonfinite']}
specs=[(f'e{int(e)}c{int(c)}h{int(h)}',e,c,h) for e in (False,True) for c in (False,True) for h in (False,True)]
specs += [('repeat-e1c1h1',True,True,True),('repeat-e1c1h0',True,True,False)]
with ThreadPoolExecutor(max_workers=2) as pool:
 for record in pool.map(run_case,specs):
  records.append(record); print(record['case'],record['values']['Evasion'],record['values']['DeflectionRating'],record['values']['sharedAegis'],flush=True)
for h in (False,True):
 a=next(r for r in records if r['case']==f'e1c1h{int(h)}');b=next(r for r in records if r['case']==f'repeat-e1c1h{int(h)}')
 assert a['fullScalarOutput']==b['fullScalarOutput'] and a['nonfinite']==b['nonfinite']
by_case={r['case']:r['values'] for r in records}
for metric in ('Evasion','DeflectionRating','sharedAegis'):
 assert all(isinstance(r['values'][metric],(int,float)) and math.isfinite(r['values'][metric]) for r in records),(metric,'non-numeric defence output')
 assert by_case['e1c1h0'][metric]==by_case['e1c1h1'][metric],(metric,'paired defence changes with hit state')
 assert by_case['e0c0h0'][metric]==by_case['e0c0h1'][metric],(metric,'neither-node control changes with hit state')
 assert by_case['e0c1h0'][metric]==by_case['e1c0h1'][metric] and by_case['e0c1h1'][metric]==by_case['e1c0h0'][metric],(metric,'single-node controls are not symmetric')
assert by_case['e0c1h1']['Evasion'] < by_case['e1c1h0']['Evasion'] < by_case['e0c1h0']['Evasion'],'pair does not trade peak for minimum as hypothesised'
assert SOURCE.read_bytes()==raw
result={'status':'PASS_NATIVE_MODEL_CONDITIONAL_PAIR','dataRevision':'9ed75b79767f4005a4f23b9d210de1ec4e269972','projectBootstrapRevision':'b15c5f4a308d25ef04d4189ac593d054d3ee3464','engineSha':'473b801a0c64ab8d735f92077334e49134c4c8c5','engineVersion':'0.24.0','luaJitSha':'2460b3ff93a1c955de3d62cfc825de7d68dc272e','luaUtf8Sha':'1bb70d45208d4033dcc75efee968be70534dd3ab','sourcePath':SOURCE.relative_to(BASE).as_posix(),'sourceFileSha256':hashlib.sha256(raw).hexdigest(),'sourceXmlSha256':hashlib.sha256(xml).hexdigest(),'nativeRuns':len(records),'repeats':'EXACT_ALL_SCALAR_OUTPUTS_BOTH_PAIR_STATES','originalSourceUnchanged':True,'containment':'Unshared user+network namespace; bubblewrap separate PID, drop all capabilities; read-only engine/project/input/runtime mounts; empty process environment; writable temporary tmpfs only; 60-second timeout. No owner files or runtime.','scope':'Historical source-model causal probe. Not a legal complete build qualification or game/GUI/current-patch verification. Source attribute/other legality diagnostics remain unqualified; no persisted candidate XML.','cases':records}
result['checks']={'pairedDefencesEqualAcrossHitStates':True,'neitherNodeControlEqualAcrossHitStates':True,'singleNodeControlsSymmetric':True,'pairedEvasionBetweenSingleNodeExtremes':True,'defenceMetrics':['Evasion','DeflectionRating','sharedAegis']}
result['reproduction']={'driverSha256':hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),'luaProbeSha256':hashlib.sha256(pathlib.Path(__file__).with_name('native_snapshot.lua').read_bytes()).hexdigest(),'luaJitBinarySha256':hashlib.sha256((ROOT/'luajit/src/luajit').read_bytes()).hexdigest(),'luaUtf8ModuleSha256':hashlib.sha256((ROOT/'native-modules/lua-utf8.so').read_bytes()).hexdigest()}
out=BASE/('analyses/evidence/'+CASE+'-conditional-pair-native.json');out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
