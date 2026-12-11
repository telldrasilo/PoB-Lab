#!/usr/bin/env python3
"""Fixed public SSF/HC SSF research controls; no saved candidate builds."""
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
DATA_REVISION = '079e2c40b5bf3d9d1b616eaafd896d78af12e94c'
PINS = {
    'pob-upstream': '473b801a0c64ab8d735f92077334e49134c4c8c5',
    'pob-engine-context': 'b15c5f4a308d25ef04d4189ac593d054d3ee3464',
    'luajit': '2460b3ff93a1c955de3d62cfc825de7d68dc272e',
    'luautf8': '1bb70d45208d4033dcc75efee968be70534dd3ab',
}
PROFILES = {
    'atlas-andvarius': ('damage/ssf_witchhunter_atlas__latest.pob.txt', 87, 7, 'OilBarragePlayer', 2),
    'angormus-resistance': ('defence/06-hcssf-smith-angormus/hour-6.pob.txt', 56, 4, 'ShieldWallPlayer', 1),
    'sheriff-wind': ('damage/runes_ssf_titan_sheriff__week-1.pob.txt', 93, 6, 'TriggeredWindDancerPlayer', 2),
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace', required=True, type=Path)
    parser.add_argument('--case', required=True, choices=PROFILES)
    parser.add_argument('--diagnostic', action='store_true', help='Only record baseline diagnostics outside the repository; no accepted experiment report.')
    args = parser.parse_args()
    workspace = args.workspace.resolve()
    repo = workspace / 'pob-encyclopedia'
    base = repo / 'research/build-encyclopedia'
    relative, level, group, skill_id, weapon_set = PROFILES[args.case]
    source = base / 'collections/2026-12-11-league-closeout/captures' / relative
    probe = Path(__file__).with_suffix('.lua')
    for checkout, expected in PINS.items():
        assert subprocess.check_output(['git','-C',str(workspace/checkout),'rev-parse','HEAD'], text=True).strip() == expected
        subprocess.run(['git','-C',str(workspace/checkout),'diff','--quiet','HEAD','--'],check=True)
    decoder_path = base / 'collections/2026-12-11-league-closeout/tools/pob_inventory.py'
    spec = importlib.util.spec_from_file_location('bounded_decoder', decoder_path)
    decoder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(decoder)
    raw, code, xml, original = decoder.decode(source)
    assert raw == subprocess.check_output(['git','-C',str(repo),'show',DATA_REVISION+':'+source.relative_to(repo).as_posix()])
    for path in ('Tree/Spec','Items/ItemSet','Skills/SkillSet','Config/ConfigSet'):
        assert len(original.findall(path)) == 1
    for path, attr in [('Tree','activeSpec'),('Items','activeItemSet'),('Skills','activeSkillSet'),('Config','activeConfigSet')]:
        assert original.find(path).get(attr) == '1'
    source_nodes = {int(n) for n in original.find('Tree/Spec').get('nodes').split(',')}
    set_nodes = {i:{int(n) for n in original.find('Tree/Spec/WeaponSet'+str(i)).get('nodes','').split(',') if n} for i in (1,2)}
    source_group = int(original.find('Build').get('mainSocketGroup'))
    normalized_group = 6 if args.case == 'atlas-andvarius' else group
    if args.case == 'atlas-andvarius':
        groups = original.findall('Skills/SkillSet/Skill')
        assert source_group == 7 and len(groups) == 19
        assert [groups[i-1].find('Gem').get('skillId') for i in (2,5)] == ['SpearThrowPlayer','SpearThrowPlayer']
        assert [groups[i-1].find('Gem').get('level') for i in (2,5)] == ['19','1']
    if args.case == 'sheriff-wind':
        scenarios = [{'id':f'b{int(b)}p{int(p)}','brutality':b,'poison':p} for b in (False,True) for p in (False,True)]
        scenarios += [dict(scenarios[3],id='repeat-b1p1'),dict(scenarios[1],id='repeat-b0p1')]
    else:
        flag = 'resistancePenalty' if args.case == 'atlas-andvarius' else 'kitavanEngraving'
        scenarios = [{'id':'baseline',flag:True},{'id':'control',flag:False},
                     {'id':'repeat-baseline',flag:True},{'id':'repeat-control',flag:False}]
    if args.diagnostic:
        scenarios = [next(s for s in scenarios if s['id'] == ('b1p1' if args.case == 'sheriff-wind' else 'baseline'))]

    def candidate(scenario):
        tree = copy.deepcopy(original)
        expected_nodes = set(source_nodes)
        if args.case == 'atlas-andvarius':
            slot = next(s for s in tree.findall('Items/ItemSet/Slot') if s.get('name')=='Ring 2')
            assert slot.get('itemId') == '17'
            item = next(i for i in tree.findall('Items/Item') if i.get('id')=='17')
            assert 'Andvarius' in item.text
            lines = item.text.splitlines(keepends=True)
            target = [line for line in lines if line.strip()=='-20% to all Elemental Resistances']
            assert len(target)==1
            if not scenario['resistancePenalty']:
                item.text = ''.join(line for line in lines if line not in target)
        elif args.case == 'angormus-resistance':
            assert 60913 in source_nodes and 61039 not in source_nodes
            assert not {60913,61039} & (set_nodes[1] | set_nodes[2])
            if not scenario['kitavanEngraving']:
                expected_nodes.remove(60913); expected_nodes.add(61039)
                tree.find('Tree/Spec').set('nodes',','.join(map(str,sorted(expected_nodes))))
        else:
            tree.find('Build').set('mainSocketGroup','6')
            next(i for i in tree.findall('Calcs/Input') if i.get('name')=='skill_number').set('number','6')
            selected = tree.findall('Skills/SkillSet/Skill')[5]
            assert selected.find('Gem').get('skillId')=='WindDancerPlayer'
            selected.set('mainActiveSkill','2'); selected.set('mainActiveSkillCalcs','2')
            config = tree.find('Config/ConfigSet')
            assert not [i for i in config.findall('Input') if i.get('name')=='windDancerStacks']
            ET.SubElement(config,'Input',name='windDancerStacks',number='1')
            for sid, enabled in [('SupportBrutalityPlayerThree',scenario['brutality']),('SupportPoisonPlayerThree',scenario['poison'])]:
                next(g for g in selected.findall('Gem') if g.get('skillId')==sid).set('enabled',str(enabled).lower())
        return ET.tostring(tree,encoding='utf-8',xml_declaration=True), expected_nodes

    records = []
    for scenario in scenarios:
        candidate_xml, expected_nodes = candidate(scenario)
        with tempfile.TemporaryDirectory(prefix='encyclopedia-progression-',dir=workspace) as tmp:
            directory = Path(tmp)
            (directory/'input.xml').write_bytes(candidate_xml)
            command = [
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
            started = time.monotonic()
            process = subprocess.run(command,capture_output=True,timeout=60)
            assert process.returncode==0, (scenario['id'],process.returncode,process.stderr.decode()[-5000:],process.stdout.decode()[-2000:])
            lines = [line for line in process.stdout.decode().splitlines() if line.startswith('ENCYCLOPEDIA_PROGRESSION_V1\t')]
            assert len(lines)==1
            result = json.loads(lines[0].split('\t',1)[1])
            diagnostic = {'experiment':args.case,'scenario':scenario,'candidateXmlSha256':digest(candidate_xml),'native':result}
            diagnostic_dir = workspace/'research-progression-diagnostics'
            diagnostic_dir.mkdir(exist_ok=True)
            (diagnostic_dir/(args.case+'-'+scenario['id']+'.json')).write_text(json.dumps(diagnostic,ensure_ascii=False,indent=2)+'\n')
            actual_nodes = {n['id']:n for n in result['nodes']}
            assert set(actual_nodes)==expected_nodes, ('allocated nodes',sorted(set(actual_nodes)-expected_nodes),sorted(expected_nodes-set(actual_nodes)))
            for i in (1,2):
                assert all(actual_nodes[n]['allocMode']==i for n in set_nodes[i])
            assert result['engineVersion']=='0.24.0' and result['targetVersion']=='0_1'
            assert (result['level'],result['mainSocketGroup'],result['skillId'])==(level,normalized_group,skill_id)
            assert (result['context']['weaponSet'],result['context']['statSet'])==(weapon_set,1)
            assert result['context']['itemSetId']==result['context']['skillSetId']==1
            assert not result['context'].get('disableReason')
            assert not result['context']['skillFlags'].get('disable')
            candidate_root = ET.fromstring(candidate_xml)
            selected = candidate_root.findall('Skills/SkillSet/Skill')[group-1]
            expected_gems = [(g.get('skillId'),int(g.get('level')),int(g.get('quality','0')),g.get('enabled')=='true') for g in selected.findall('Gem')]
            actual_gems = [(g['skillId'],g['level'],g['quality'],g['enabled']) for g in result['context']['selectedGroupGems']]
            assert actual_gems == expected_gems, ('selected gem identity',actual_gems,expected_gems)
            if args.case == 'atlas-andvarius':
                # CalcSetup 1867-1968 merges legacy/item-granted groups; 2086-2120
                # removes the merged group and preserves the selected object.
                # Its position changes, not the selected Oil Barrage gem bundle.
                normalized = result['socketGroups']
                assert len(normalized) == 16
                assert [g['gems'][0]['skillId'] for g in normalized[:6]] == ['MeleeSpearOffHandPlayer','WyvernRendPlayer','SorceryWardPlayer','SpearThrowPlayer','PurityOfLightningPlayer','OilBarragePlayer']
                assert len([g for g in normalized if g['gems'][0]['skillId']=='SpearThrowPlayer']) == 1
                assert normalized[3]['source']=='Default Attack' and normalized[3]['gems'][0]['level']==19
                assert normalized[4]['source']=='Item:8:Guiding Palm of the Mind, Shrine Sceptre'
                assert normalized[4]['gems'][0]['level']==14
            if args.case=='angormus-resistance': assert result['diagnostics']['allocatedConnectedNotables']==2
            if args.case=='sheriff-wind': assert result['diagnostics']['windDancerStacks']==1
            records.append({'id':scenario['id'],'controls':scenario,'candidateXmlSha256':digest(candidate_xml),
                            'elapsedSeconds':round(time.monotonic()-started,4),'native':result})
            print(scenario['id'],json.dumps({k:result['values'].get(k) for k in ('Life','Armour','Evasion','FireResistTotal','ColdResistTotal','LightningResistTotal','CombinedDPS','PoisonDPS','BleedDPS')}),flush=True)
    if args.diagnostic:
        print('DIAGNOSTIC_ONLY_NO_EXPERIMENT_REPORT',args.case,flush=True)
        return
    by_id = {r['id']:r['native'] for r in records}
    for r in records:
        if r['id'].startswith('repeat-'): assert r['native']==by_id[r['id'][7:]]
    assert source.read_bytes()==raw
    for checkout in PINS:
        subprocess.run(['git','-C',str(workspace/checkout),'diff','--quiet','HEAD','--'],check=True)
    report = {
        'status':'NATIVE_READBACK_RECORDED_NOT_WHOLE_BUILD_QUALIFICATION',
        'experiment':args.case,'dataRevision':DATA_REVISION,'pins':PINS,'engineVersion':'0.24.0','treeVersion':'0_5',
        'sourcePath':source.relative_to(base).as_posix(),'sourceFileSha256':digest(raw),'sourceXmlSha256':digest(xml),
        'selection':{'sourceGroup':source_group,'candidateGroup':group,'nativeGroup':normalized_group,
            'skillId':skill_id,'statSet':1,'weaponSet':weapon_set,
            'normalization':'Atlas legacy/granted groups are merged by pinned CalcSetup; exact Oil Barrage gem bundle retained, source group7 becomes native group6. Sheriff common selection is Gale Force/index2 with one Wind Dancer stage. Other selected contexts retained.'},
        'nativeRuns':len(records),'checks':{'allocatedNodesExactEveryRun':True,'weaponSetAllocationsExact':True,
            'selectedContextExactEveryRun':True,'freshRepeatsExactCompleteReadback':True,'sourceInputUnchanged':True,'trackedDependenciesUnchanged':True},
        'scope':'Fixed conditional model comparison, not full build qualification, optimality, current game, intent or temporal sustain. Andvarius control removes a drawback without proposing a legal replacement. Sheriff commonly selects Gale Force with one stage before varying supports. Candidate XML discarded.',
        'containment':'Fresh process, user/network/PID namespaces, dropped capabilities, read-only dependencies and inputs, clean environment, temporary tmpfs, 60-second timeout.',
        'reproduction':{'driverSha256':digest(Path(__file__).read_bytes()),'probeSha256':digest(probe.read_bytes()),'probeFile':probe.name,
            'decoderSha256':digest(decoder_path.read_bytes()),'luaJitBinarySha256':digest((workspace/'luajit/src/luajit').read_bytes()),
            'luaUtf8ModuleSha256':digest((workspace/'native-modules/lua-utf8.so').read_bytes())},'cases':records}
    output = base/'analyses/evidence'/(args.case+'-native.json')
    output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print('RECORDED',output.name,'RUNS',len(records),flush=True)


if __name__=='__main__':
    main()
