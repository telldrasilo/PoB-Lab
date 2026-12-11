#!/usr/bin/env python3
"""Fixed public scenario and resource controls; discard candidate XML after each run."""
import argparse
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET

sys.dont_write_bytecode = True
DATA_REVISION = '68c564e2f87bc8c8141577ef7d9bb02e05b1e9bc'
PINS = {
    'pob-upstream': '473b801a0c64ab8d735f92077334e49134c4c8c5',
    'pob-engine-context': 'b15c5f4a308d25ef04d4189ac593d054d3ee3464',
    'luajit': '2460b3ff93a1c955de3d62cfc825de7d68dc272e',
    'luautf8': '1bb70d45208d4033dcc75efee968be70534dd3ab',
}
PROFILES = {
    'angormus-threats': ('defence/06-hcssf-smith-angormus/hour-6.pob.txt', 56, 4, 'ShieldWallPlayer', 1),
    'sheriff-life-cost': ('damage/runes_ssf_titan_sheriff__latest.pob.txt', 97, 12, 'LeapSlamPlayer', 1),
    'atlas-rend-leech': ('damage/ssf_witchhunter_atlas__latest.pob.txt', 87, 3, 'WyvernRendPlayer', 2),
    'atlas-oil-leech-state': ('damage/ssf_witchhunter_atlas__latest.pob.txt', 87, 7, 'OilBarragePlayer', 2),
    'benk-minion-pact': ('damage/runes_ssf_infernalist_benk__latest.pob.txt', 100, 5, 'LightningWarpPlayer', 1),
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def scenarios_for(case):
    if case == 'angormus-threats':
        threats = [('original', 0, None), ('cold-loss-5', 5, None),
                   ('cold-loss-20', 20, None), ('cold-pen-20', 0, 20)]
        result = [{'id':f'{name}-k{int(k)}', 'kitavan':k, 'coldResistanceLoss':loss,
                   'coldPenetrationOverride':pen} for name, loss, pen in threats for k in (True,False)]
        result += [dict(result[4],id='repeat-'+result[4]['id']), dict(result[5],id='repeat-'+result[5]['id'])]
    elif case == 'sheriff-life-cost':
        result = [{'id':f'b{int(b)}a{int(a)}','bloodMagic':b,'atalui':a} for b in (False,True) for a in (False,True)]
        result += [dict(result[3],id='repeat-b1a1'),dict(result[1],id='repeat-b0a1')]
    elif case == 'benk-minion-pact':
        result = [{'id':f'n{int(n)}p{int(p)}','explicitPresenceOne':n,'minionPact':p} for n in (False,True) for p in (False,True)]
        result += [dict(result[1],id='repeat-n0p1'),dict(result[3],id='repeat-n1p1')]
    else:
        flag = 'lifeLeechSupport' if case == 'atlas-rend-leech' else 'leechingCondition'
        result = [{'id':'off',flag:False},{'id':'on',flag:True},
                  {'id':'repeat-off',flag:False},{'id':'repeat-on',flag:True}]
    return result


def make_candidate(case, original, scenario):
    tree = copy.deepcopy(original)
    spec = tree.find('Tree/Spec')
    nodes = {int(n) for n in spec.get('nodes').split(',')}
    if case == 'angormus-threats':
        assert 60913 in nodes and 61039 not in nodes
        if not scenario['kitavan']:
            nodes.remove(60913); nodes.add(61039)
            spec.set('nodes', ','.join(map(str,sorted(nodes))))
        config = tree.find('Config/ConfigSet')
        assert not config.findall('CustomModifierBlock')
        assert not [x for x in config.findall('Input') if x.get('name') in ('customMods','enemyColdPen')]
        if scenario['coldResistanceLoss']:
            block = ET.SubElement(config,'CustomModifierBlock',title='Cold resistance stress',enabled='true')
            block.text = f"-{scenario['coldResistanceLoss']}% to Cold Resistance"
        if scenario['coldPenetrationOverride'] is not None:
            ET.SubElement(config,'Input',name='enemyColdPen',number=str(scenario['coldPenetrationOverride']))
    elif case == 'sheriff-life-cost':
        assert 51749 in nodes and 39083 in nodes
        if not scenario['bloodMagic']:
            nodes.remove(51749)
            spec.set('nodes', ','.join(map(str,sorted(nodes))))
        selected = tree.findall('Skills/SkillSet/Skill')[11]
        assert selected.find('Gem').get('skillId') == 'LeapSlamPlayer'
        gem = next(g for g in selected.findall('Gem') if g.get('skillId')=='SupportAtaluiBloodlettingPlayer')
        assert gem.get('enabled') == 'true'
        gem.set('enabled',str(scenario['atalui']).lower())
    elif case == 'atlas-rend-leech':
        tree.find('Build').set('mainSocketGroup','3')
        next(i for i in tree.findall('Calcs/Input') if i.get('name')=='skill_number').set('number','3')
        selected = tree.findall('Skills/SkillSet/Skill')[2]
        assert selected.find('Gem').get('skillId') == 'WyvernRendPlayer'
        assert selected.get('mainActiveSkill') == selected.get('mainActiveSkillCalcs') == '1'
        gem = next(g for g in selected.findall('Gem') if g.get('skillId')=='SupportLifeLeechPlayerThree')
        assert gem.get('enabled') == 'true'
        gem.set('enabled',str(scenario['lifeLeechSupport']).lower())
    elif case == 'atlas-oil-leech-state':
        config = tree.find('Config/ConfigSet')
        assert not [x for x in config.findall('Input') if x.get('name')=='conditionLeeching']
        ET.SubElement(config,'Input',name='conditionLeeching',boolean=str(scenario['leechingCondition']).lower())
    else:
        selected = tree.findall('Skills/SkillSet/Skill')[4]
        assert selected.find('Gem').get('skillId') == 'LightningWarpPlayer'
        gem = next(g for g in selected.findall('Gem') if g.get('skillId')=='SupportMinionPactPlayer')
        assert gem.get('enabled') == 'true'
        gem.set('enabled',str(scenario['minionPact']).lower())
        config = tree.find('Config/ConfigSet')
        assert not [x for x in config.findall('Input') if x.get('name')=='multiplierMinionsInPresence']
        if scenario['explicitPresenceOne']:
            ET.SubElement(config,'Input',name='multiplierMinionsInPresence',number='1')
    return ET.tostring(tree,encoding='utf-8',xml_declaration=True), nodes


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace',required=True,type=Path)
    parser.add_argument('--case',required=True,choices=PROFILES)
    parser.add_argument('--diagnostic',action='store_true',help='Record one source-context diagnostic in scratch; no accepted report.')
    args=parser.parse_args()
    workspace=args.workspace.resolve(); repo=workspace/'pob-encyclopedia'
    base=repo/'research/build-encyclopedia'
    relative,level,group,skill_id,weapon_set=PROFILES[args.case]
    normalized_group = {'atlas-rend-leech':2,'atlas-oil-leech-state':6,'sheriff-life-cost':11}.get(args.case,group)
    source=base/'collections/2026-12-11-league-closeout/captures'/relative
    probe=Path(__file__).with_suffix('.lua')
    for checkout,expected in PINS.items():
        assert subprocess.check_output(['git','-C',str(workspace/checkout),'rev-parse','HEAD'],text=True).strip()==expected
        subprocess.run(['git','-C',str(workspace/checkout),'diff','--quiet','HEAD','--'],check=True)
    decoder_path=base/'collections/2026-12-11-league-closeout/tools/pob_inventory.py'
    spec=importlib.util.spec_from_file_location('bounded_decoder',decoder_path)
    decoder=importlib.util.module_from_spec(spec); spec.loader.exec_module(decoder)
    raw,code,xml,original=decoder.decode(source)
    assert raw==subprocess.check_output(['git','-C',str(repo),'show',DATA_REVISION+':'+source.relative_to(repo).as_posix()])
    for path in ('Tree/Spec','Items/ItemSet','Skills/SkillSet','Config/ConfigSet'):
        assert len(original.findall(path))==1
    for path,attr in [('Tree','activeSpec'),('Items','activeItemSet'),('Skills','activeSkillSet'),('Config','activeConfigSet')]:
        assert original.find(path).get(attr)=='1'
    source_group=int(original.find('Build').get('mainSocketGroup'))
    assert source_group==(7 if args.case.startswith('atlas-') else group)
    set_nodes={i:{int(n) for n in original.find('Tree/Spec/WeaponSet'+str(i)).get('nodes','').split(',') if n} for i in (1,2)}
    assert not set_nodes[1]&set_nodes[2]
    changed_nodes={60913,61039} if args.case=='angormus-threats' else {51749} if args.case=='sheriff-life-cost' else set()
    assert not changed_nodes & (set_nodes[1]|set_nodes[2])
    if args.case.startswith('atlas-'):
        groups=original.findall('Skills/SkillSet/Skill')
        assert len(groups)==19
        assert [(groups[i-1].find('Gem').get('skillId'),groups[i-1].find('Gem').get('level')) for i in (2,5)]==[('SpearThrowPlayer','19'),('SpearThrowPlayer','1')]
    if args.case=='sheriff-life-cost':
        groups=original.findall('Skills/SkillSet/Skill')
        assert len(groups)==13
        assert [groups[i].find('Gem').get('skillId') for i in (0,1,2,12)]==['MeleeMaceMacePlayer','MeleeMaceMacePlayer','ShieldBlockPlayer','ShieldBlockPlayer']
        assert groups[12].get('source')=='Item:5:The Surrender, Vaal Tower Shield'
    scenarios=scenarios_for(args.case)
    if args.diagnostic:
        diagnostic_id={'angormus-threats':'original-k1','sheriff-life-cost':'b1a1','benk-minion-pact':'n0p1'}.get(args.case,'on')
        scenarios=[next(s for s in scenarios if s['id']==diagnostic_id)]
    records=[]
    for scenario in scenarios:
        candidate_xml,expected_nodes=make_candidate(args.case,original,scenario)
        with tempfile.TemporaryDirectory(prefix='encyclopedia-cycle-',dir=workspace) as tmp:
            directory=Path(tmp); (directory/'input.xml').write_bytes(candidate_xml)
            command=[
                'unshare','--user','--map-root-user','--net','/usr/bin/bwrap',
                '--unshare-pid','--cap-drop','ALL','--die-with-parent','--new-session',
                '--ro-bind','/usr','/usr','--ro-bind','/lib','/lib','--ro-bind','/lib64','/lib64',
                '--proc','/proc','--dev','/dev',
                '--ro-bind',str(workspace/'pob-upstream'),'/engine',
                '--ro-bind',str(workspace/'pob-engine-context'),'/project',
                '--ro-bind',str(workspace/'luajit/src/luajit'),'/luajit',
                '--ro-bind',str(workspace/'native-modules'),'/modules',
                '--ro-bind',str(directory),'/input','--ro-bind',str(probe),'/probe.lua',
                '--tmpfs','/tmp','--clearenv','--setenv','PATH','/usr/bin:/bin',
                '--setenv','HOME','/tmp','--setenv','TMPDIR','/tmp','--setenv','CI','true',
                '--setenv','LUA_INIT','@/project/scripts/lua/headless-compat.lua',
                '--setenv','LUA_PATH','/engine/src/?.lua;/engine/src/?/init.lua;/engine/runtime/lua/?.lua;/engine/runtime/lua/?/init.lua',
                '--setenv','LUA_CPATH','/modules/?.so','--chdir','/engine/src','--','/luajit','/probe.lua']
            started=time.monotonic(); process=subprocess.run(command,capture_output=True,timeout=60)
            assert process.returncode==0,(scenario['id'],process.returncode,process.stderr.decode()[-5000:],process.stdout.decode()[-2000:])
            lines=[line for line in process.stdout.decode().splitlines() if line.startswith('ENCYCLOPEDIA_CYCLE_V1\t')]
            assert len(lines)==1
            result=json.loads(lines[0].split('\t',1)[1])
            diagnostic_dir=workspace/'research-cycle-diagnostics'; diagnostic_dir.mkdir(exist_ok=True)
            diagnostic={'experiment':args.case,'scenario':scenario,'candidateXmlSha256':digest(candidate_xml),'native':result}
            (diagnostic_dir/(args.case+'-'+scenario['id']+'.json')).write_text(json.dumps(diagnostic,ensure_ascii=False,indent=2)+'\n')
            actual_nodes={n['id']:n for n in result['nodes']}
            assert set(actual_nodes)==expected_nodes,('allocated nodes',sorted(set(actual_nodes)-expected_nodes),sorted(expected_nodes-set(actual_nodes)))
            for n in expected_nodes:
                assert actual_nodes[n]['allocMode']==(1 if n in set_nodes[1] else 2 if n in set_nodes[2] else 0)
            assert result['engineVersion']=='0.24.0' and result['targetVersion']=='0_1'
            assert (result['level'],result['mainSocketGroup'],result['skillId'])==(level,normalized_group,skill_id)
            assert (result['context']['weaponSet'],result['context']['statSet'])==(weapon_set,1)
            assert result['context']['itemSetId']==result['context']['skillSetId']==1
            assert not result['context'].get('disableReason') and not result['context']['skillFlags'].get('disable')
            selected=ET.fromstring(candidate_xml).findall('Skills/SkillSet/Skill')[group-1]
            expected_gems=[(g.get('skillId'),int(g.get('level')),int(g.get('quality','0')),g.get('enabled')=='true',
                            int(g.get('corruptLevel')) if (g.get('corruptLevel') or '').isdigit() else 0,g.get('corrupted')=='true') for g in selected.findall('Gem')]
            actual_gems=[(g['skillId'],g['level'],g['quality'],g['enabled'],g['corruptLevel'],g['corrupted']) for g in result['context']['selectedGroupGems']]
            assert actual_gems==expected_gems,('selected gem identity',actual_gems,expected_gems)
            if args.case=='sheriff-life-cost':
                normalized=result['socketGroups']
                assert len(normalized)==12
                assert [g['gems'][0]['skillId'] for g in normalized]==['MeleeMaceMacePlayer','ShieldBlockPlayer','InfernalCryPlayer','AncestralCryPlayer','HeraldOfAshPlayer','TimeOfNeedPlayer','SunderPlayer','ForgeHammerPlayer','ChargeRegulationPlayer','EarthshatterPlayer','LeapSlamPlayer','Melee2HMacePlayer']
                assert normalized[0]['source']=='Default Attack' and normalized[0]['slot']=='Weapon 1'
                assert normalized[1]['source']=='Item:5:The Surrender, Vaal Tower Shield'
                assert normalized[11]['source']=='Default Attack' and normalized[11]['slot']=='Weapon 1 Swap'
            if args.case.startswith('atlas-'):
                normalized=result['socketGroups']
                assert len(normalized)==16
                assert [g['gems'][0]['skillId'] for g in normalized[:6]]==['MeleeSpearOffHandPlayer','WyvernRendPlayer','SorceryWardPlayer','SpearThrowPlayer','PurityOfLightningPlayer','OilBarragePlayer']
                assert len([g for g in normalized if g['gems'][0]['skillId']=='SpearThrowPlayer'])==1
                assert normalized[3]['source']=='Default Attack' and normalized[3]['gems'][0]['level']==19
                assert normalized[4]['source']=='Item:8:Guiding Palm of the Mind, Shrine Sceptre' and normalized[4]['gems'][0]['level']==14
            if args.case=='atlas-oil-leech-state':
                assert result['context']['configInput']['conditionLeeching']==scenario['leechingCondition']
            if args.case=='benk-minion-pact':
                observed=result['context']['configInput'].get('multiplierMinionsInPresence')
                assert observed==(1 if scenario['explicitPresenceOne'] else None)
            if args.case=='angormus-threats':
                assert result['diagnostics']['allocatedConnectedNotables']==2
                blocks=result['context']['customModifierBlocks']
                active_blocks=[b for b in blocks if b.get('enabled') and b.get('text')]
                expected_text=f"-{scenario['coldResistanceLoss']}% to Cold Resistance"
                assert ([b['text'] for b in active_blocks]==[expected_text] if scenario['coldResistanceLoss'] else not active_blocks)
                assert result['values']['ColdEnemyPen']==(scenario['coldPenetrationOverride'] or 3)
            records.append({'id':scenario['id'],'controls':scenario,'candidateXmlSha256':digest(candidate_xml),
                            'elapsedSeconds':round(time.monotonic()-started,4),'native':result})
            print(scenario['id'],json.dumps({k:result['values'].get(k) for k in ('Life','Mana','LifeCost','ManaCost','ColdResist','ColdResistTotal','ColdMaximumHitTaken','CombinedDPS')}),flush=True)
    if args.diagnostic:
        print('DIAGNOSTIC_ONLY_NO_EXPERIMENT_REPORT',args.case,flush=True); return
    by_id={r['id']:r['native'] for r in records}
    for r in records:
        if r['id'].startswith('repeat-'): assert r['native']==by_id[r['id'][7:]]
    assert source.read_bytes()==raw
    for checkout in PINS: subprocess.run(['git','-C',str(workspace/checkout),'diff','--quiet','HEAD','--'],check=True)
    report={
        'status':'NATIVE_READBACK_RECORDED_NOT_WHOLE_BUILD_QUALIFICATION',
        'experiment':args.case,'dataRevision':DATA_REVISION,'pins':PINS,'engineVersion':'0.24.0','treeVersion':'0_5',
        'sourcePath':source.relative_to(base).as_posix(),'sourceFileSha256':digest(raw),'sourceXmlSha256':digest(xml),
        'selection':{'sourceGroup':source_group,'candidateGroup':group,'nativeGroup':normalized_group,'skillId':skill_id,'statSet':1,'weaponSet':weapon_set,
            'normalization':'Atlas uses the source-qualified 19-to-16 legacy/granted group normalization, with exact first-six identities and selected gem bundle. Sheriff has 13-to-12 groups: two Mace Strike and two Raise Shield groups are consolidated and one swap default attack is created; the full effect-ID sequence and exact Leap bundle are checked. Other contexts retain their index.'},
        'nativeRuns':len(records),'checks':{'allocatedNodesExactEveryRun':True,'weaponSetAllocationsExact':True,
            'selectedContextExactEveryRun':True,'freshRepeatsExactCompleteReadback':True,'sourceInputUnchanged':True,'trackedDependenciesUnchanged':True},
        'scope':'Fixed conditional model comparison, not full build qualification, optimality, current game, intent or temporal sustain. Cold loss is a synthetic direct modifier, not a named curse. Enemy penetration is a distinct configured threat. Blood Magic removal does not spend the freed point. Atlas leeching and Benk presence are explicit conditional assumptions, not measured uptime. Other active skills are read for support applicability, not independently numerically calculated. Candidate XML discarded.',
        'containment':'Fresh process, user/network/PID namespaces, dropped capabilities, read-only dependencies and inputs, clean environment, temporary tmpfs, 60-second timeout.',
        'reproduction':{'driverSha256':digest(Path(__file__).read_bytes()),'probeSha256':digest(probe.read_bytes()),'probeFile':probe.name,
            'decoderSha256':digest(decoder_path.read_bytes()),'luaJitBinarySha256':digest((workspace/'luajit/src/luajit').read_bytes()),
            'luaUtf8ModuleSha256':digest((workspace/'native-modules/lua-utf8.so').read_bytes())},'cases':records}
    output=base/'analyses/evidence'/(args.case+'-native.json')
    output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print('RECORDED',output.name,'RUNS',len(records),flush=True)


if __name__=='__main__':
    main()
