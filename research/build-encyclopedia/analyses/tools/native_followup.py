#!/usr/bin/env python3
"""Fixed public-build follow-ups. See analyses/SECOND_PASS_REVIEW.md for scope.

No input exports, owner data, runtime changes or network execution. Candidate XML
exists only in a temporary directory. This is a research runner, not a build editor.
"""
import argparse
import copy
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

sys.dont_write_bytecode = True
DATA_REVISION = 'c63858ad849ea243fdc53e2c5fbb4b573c55b7c7'
PINS = {
    'pob-upstream': '473b801a0c64ab8d735f92077334e49134c4c8c5',
    'pob-engine-context': 'b15c5f4a308d25ef04d4189ac593d054d3ee3464',
    'luajit': '2460b3ff93a1c955de3d62cfc825de7d68dc272e',
    'luautf8': '1bb70d45208d4033dcc75efee968be70534dd3ab',
}
PROFILES = {
    'xeb-radius': ('root/runes-pathfinder-xeb-latest.pob.txt', 99, 12, 'Ice Shot', 'native_node_properties.lua', 'ENCYCLOPEDIA_NODE_PROPERTIES_V1'),
    'xeb-rage': ('root/runes-pathfinder-xeb-latest.pob.txt', 99, 12, 'Ice Shot', 'native_node_properties.lua', 'ENCYCLOPEDIA_NODE_PROPERTIES_V1'),
    'lullaby-eb': ('damage/chronomancer_lullaby__latest.pob.txt', 100, 13, 'Comet', 'native_resource_pools.lua', 'ENCYCLOPEDIA_RESOURCE_POOLS_V1'),
    'ctx-hulking': ('defence/04-hc-varashta-spiritualoverflow/day-1.pob.txt', 77, 1, 'Kelari, the Tainted Sands', 'native_minion_roles.lua', 'ENCYCLOPEDIA_MINION_ROLES_V1'),
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace', required=True, type=Path)
    parser.add_argument('--case', required=True, choices=PROFILES)
    parser.add_argument('--diagnostic', action='store_true', help='Run only the unchanged baseline, save its readback in workspace diagnostics, and do not publish experiment evidence.')
    args = parser.parse_args()
    workspace = args.workspace.resolve()
    repo = workspace / 'pob-encyclopedia'
    base = repo / 'research/build-encyclopedia'
    relative, level, group, skill, probe_name, marker = PROFILES[args.case]
    source = base / 'collections/2026-12-11-league-closeout/captures' / relative
    probe = Path(__file__).with_name(probe_name)
    for checkout, expected in PINS.items():
        actual = subprocess.check_output(['git', '-C', str(workspace / checkout), 'rev-parse', 'HEAD'], text=True).strip()
        assert actual == expected, (checkout, actual)
        subprocess.run(['git', '-C', str(workspace / checkout), 'diff', '--quiet', 'HEAD', '--'], check=True)
    decoder_path = base / 'collections/2026-12-11-league-closeout/tools/pob_inventory.py'
    spec = importlib.util.spec_from_file_location('existing_bounded_decoder', decoder_path)
    decoder = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(decoder)
    raw, code, xml, original = decoder.decode(source)
    assert subprocess.check_output(['git', '-C', str(repo), 'show', DATA_REVISION + ':' + source.relative_to(repo).as_posix()]) == raw
    assert len(original.findall('Tree/Spec')) == len(original.findall('Config/ConfigSet')) == 1
    assert original.find('Tree').get('activeSpec') == '1'
    assert original.find('Skills').get('activeSkillSet') == original.find('Items').get('activeItemSet') == original.find('Config').get('activeConfigSet') == '1'
    original_nodes = {int(n) for n in original.find('Tree/Spec').get('nodes').split(',')}
    # Model-derived sockets are deliberately absent from exported paid-node lists.
    # Resolve only the exact observed equipped grants, against the pinned tree;
    # then require their free/granted flags in every native readback. This does
    # not permit arbitrary extra or missing nodes.
    granted_sockets = []
    if args.case != 'ctx-hulking':
        source_tree = json.loads((workspace / 'pob-upstream/src/TreeData/0_5/tree.json').read_text())
        items = {item.get('id'): item for item in original.findall('Items/Item')}
        helmet_slot = next(slot for slot in original.findall('Items/ItemSet/Slot') if slot.get('name') == 'Helmet')
        helmet_id = helmet_slot.get('itemId')
        assert "Allocates Zarokh's Gift" in items[helmet_id].text
        zarokh = source_tree['nodes']['11184']
        assert zarokh['name'] == "Zarokh's Gift" and zarokh['isJewelSocket'] and zarokh['sinister']
        granted_sockets.append({'nodeId': 11184, 'itemId': helmet_id, 'equippedSlot': 'Helmet', 'text': "Allocates Zarokh's Gift", 'alias': zarokh['aliasPassiveSocket']})
        voices = [item for item in items.values() if 'Voices' in [line.strip() for line in item.text.splitlines()]]
        assert len(voices) == 1 and 'Allocates 2 Sinister Jewel sockets' in voices[0].text
        voices_id = voices[0].get('id')
        voices_sockets = [socket for socket in original.findall('Tree/Spec/Sockets/Socket') if socket.get('itemId') == voices_id]
        assert len(voices_sockets) == 1 and int(voices_sockets[0].get('nodeId')) in original_nodes
        for alias in ('voices_jewel_slot1', 'voices_jewel_slot2'):
            matches = [node for node in source_tree['nodes'].values() if node.get('aliasPassiveSocket') == alias]
            assert len(matches) == 1 and matches[0]['isJewelSocket'] and matches[0]['sinister']
            granted_sockets.append({'nodeId': matches[0]['skill'], 'itemId': voices_id, 'equippedSocket': int(voices_sockets[0].get('nodeId')), 'text': 'Allocates 2 Sinister Jewel sockets', 'alias': alias})
    grant_ids = {entry['nodeId'] for entry in granted_sockets}
    assert not original_nodes & grant_ids

    if args.case == 'xeb-radius':
        scenarios = [
            {'id': f'j{int(j)}s{int(s)}e{int(e)}', 'glyphBonuses': j, 'spellblade': s, 'eventHorizon': e}
            for j in (False, True) for s in (False, True) for e in (False, True)
        ]
        scenarios += [dict(scenarios[3], id='repeat-j0s1e1'), dict(scenarios[7], id='repeat-j1s1e1')]
    elif args.case == 'xeb-rage':
        scenarios = [{'id': f's{int(s)}r{r}', 'rageforged': s, 'rage': r} for s in (False, True) for r in (0, 30)]
        scenarios += [dict(scenarios[3], id='repeat-s1r30')]
    else:
        flag = 'eldritchBattery' if args.case == 'lullaby-eb' else 'hulkingMinions'
        scenarios = [{'id': 'enabled', flag: True}, {'id': 'disabled', flag: False}, {'id': 'repeat-enabled', flag: True}, {'id': 'repeat-disabled', flag: False}]
    if args.diagnostic:
        baseline_id = {'xeb-radius': 'j1s1e1', 'xeb-rage': 's1r30'}.get(args.case, 'enabled')
        scenarios = [s for s in scenarios if s['id'] == baseline_id]

    def candidate(scenario):
        tree = copy.deepcopy(original)
        removed = set()
        if args.case == 'xeb-radius':
            if not scenario['spellblade']:
                removed.add(49984)
            if not scenario['eventHorizon']:
                removed.add(52191)
            socket = next(s for s in tree.findall('Tree/Spec/Sockets/Socket') if s.get('nodeId') == '61834')
            assert socket.get('itemId') == '11'
            item = next(i for i in tree.findall('Items/Item') if i.get('id') == '11')
            lines = item.text.splitlines(keepends=True)
            effect_lines = [line for line in lines if line.strip().startswith('Notable Passive Skills in Radius also grant ')]
            assert len(effect_lines) == 4 and 'Glyph Creed' in item.text and 'Radius: Very Large' in item.text
            if not scenario['glyphBonuses']:
                item.text = ''.join(line for line in lines if line not in effect_lines)
                assert 'Upgrades Radius to Very Large' in item.text
        elif args.case == 'xeb-rage':
            selected = tree.findall('Skills/SkillSet/Skill')[11]
            support = next(g for g in selected.findall('Gem') if g.get('skillId') == 'SupportRageforgedPlayerTwo')
            support.set('enabled', str(scenario['rageforged']).lower())
            rage = next(i for i in tree.findall('Config/ConfigSet/Input') if i.get('name') == 'multiplierRage')
            rage.set('number', str(scenario['rage']))
        elif args.case == 'lullaby-eb':
            assert 57513 in original_nodes
            if not scenario['eldritchBattery']:
                removed.add(57513)
        elif args.case == 'ctx-hulking':
            tree.find('Build').set('mainSocketGroup', '1')
            calc_selection = next(i for i in tree.findall('Calcs/Input') if i.get('name') == 'skill_number')
            calc_selection.set('number', '1')
            selected = tree.findall('Skills/SkillSet/Skill')[0]
            assert selected.find('Gem').get('skillId') == 'SummonSandDjinnPlayer'
            support = next(g for g in selected.findall('Gem') if g.get('skillId') == 'SupportHulkingMinionsPlayer')
            support.set('enabled', str(scenario['hulkingMinions']).lower())
        declared_nodes = original_nodes - removed
        if removed:
            tree.find('Tree/Spec').set('nodes', ','.join(str(n) for n in sorted(declared_nodes)))
        return ET.tostring(tree, encoding='utf-8', xml_declaration=True), declared_nodes | grant_ids

    def run(scenario):
        candidate_xml, expected_nodes = candidate(scenario)
        with tempfile.TemporaryDirectory(prefix='encyclopedia-followup-', dir=workspace) as temporary:
            directory = Path(temporary)
            (directory / 'input.xml').write_bytes(candidate_xml)
            command = [
                'unshare', '--user', '--map-root-user', '--net', '/usr/bin/bwrap',
                '--unshare-pid', '--cap-drop', 'ALL', '--die-with-parent', '--new-session',
                '--ro-bind', '/usr', '/usr', '--ro-bind', '/lib', '/lib', '--ro-bind', '/lib64', '/lib64',
                '--proc', '/proc', '--dev', '/dev',
                '--ro-bind', str(workspace / 'pob-upstream'), '/engine',
                '--ro-bind', str(workspace / 'pob-engine-context'), '/project',
                '--ro-bind', str(workspace / 'luajit/src/luajit'), '/luajit',
                '--ro-bind', str(workspace / 'native-modules'), '/modules',
                '--ro-bind', str(directory), '/input', '--ro-bind', str(probe), '/probe.lua',
                '--tmpfs', '/tmp', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
                '--setenv', 'HOME', '/tmp', '--setenv', 'TMPDIR', '/tmp', '--setenv', 'CI', 'true',
                '--setenv', 'LUA_INIT', '@/project/scripts/lua/headless-compat.lua',
                '--setenv', 'LUA_PATH', '/engine/src/?.lua;/engine/src/?/init.lua;/engine/runtime/lua/?.lua;/engine/runtime/lua/?/init.lua',
                '--setenv', 'LUA_CPATH', '/modules/?.so', '--chdir', '/engine/src', '--', '/luajit', '/probe.lua',
            ]
            started = time.monotonic()
            process = subprocess.run(command, capture_output=True, timeout=60)
            if process.returncode:
                raise RuntimeError((scenario['id'], process.returncode, process.stderr.decode()[-5000:], process.stdout.decode()[-3000:]))
            lines = [line for line in process.stdout.decode().splitlines() if line.startswith(marker + '\t')]
            assert len(lines) == 1, (scenario['id'], 'missing or duplicate marker')
            result = json.loads(lines[0].split('\t', 1)[1])
            actual_nodes = {node['id'] for node in result['nodes']}
            if args.diagnostic or actual_nodes != expected_nodes:
                diagnostic = {'experiment': args.case, 'scenario': scenario, 'sourceFileSha256': digest(raw), 'candidateXmlSha256': digest(candidate_xml), 'sourceDeclaredNodes': sorted(expected_nodes - grant_ids), 'expectedModelGrantedSockets': granted_sockets, 'actualOnlyNodes': sorted(actual_nodes - expected_nodes), 'sourceOnlyNodes': sorted(expected_nodes - actual_nodes), 'native': result}
                diagnostic_dir = workspace / 'research-followup-diagnostics'
                diagnostic_dir.mkdir(exist_ok=True)
                (diagnostic_dir / (args.case + '-' + scenario['id'] + '.json')).write_text(json.dumps(diagnostic, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
            assert actual_nodes == expected_nodes, (scenario['id'], 'allocated node mismatch', 'actual-only', sorted(actual_nodes - expected_nodes), 'source-only', sorted(expected_nodes - actual_nodes))
            for node in result['nodes']:
                if node['id'] in grant_ids:
                    assert node.get('isGrantedPassive') is True and node.get('isFreeAllocate') is True, (scenario['id'], node['id'], 'unproven socket grant')
            assert result['level'] == level and result['mainSocketGroup'] == group and result['skillName'] == skill, (scenario['id'], 'selected context mismatch')
            assert result['engineVersion'] == '0.24.0', (scenario['id'], 'engine version mismatch')
            return {'id': scenario['id'], 'controls': scenario, 'candidateXmlSha256': digest(candidate_xml), 'elapsedSeconds': round(time.monotonic() - started, 4), 'allocatedNodeSetExact': True, 'native': result}

    records = []
    with ThreadPoolExecutor(max_workers=2) as pool:
        for record in pool.map(run, scenarios):
            records.append(record)
            print(record['id'], json.dumps({k: record['native']['values'].get(k) for k in ('Mana', 'EnergyShield', 'ManaCost', 'RageCost', 'CombinedDPS', 'SpiritUnreserved')}, ensure_ascii=False), flush=True)
    by_id = {record['id']: record for record in records}
    for record in records:
        if record['id'].startswith('repeat-'):
            original_result = by_id[record['id'][7:]]['native']
            assert original_result == record['native'], (record['id'], 'fresh-process readback differs')
    assert source.read_bytes() == raw
    if args.diagnostic:
        print('DIAGNOSTIC_ONLY_NO_EXPERIMENT_REPORT', args.case, flush=True)
        return
    for checkout in PINS:
        subprocess.run(['git', '-C', str(workspace / checkout), 'diff', '--quiet', 'HEAD', '--'], check=True)
    report = {
        'status': 'NATIVE_READBACK_RECORDED_NOT_WHOLE_BUILD_QUALIFICATION',
        'experiment': args.case,
        'dataRevision': DATA_REVISION,
        'pins': PINS,
        'engineVersion': '0.24.0',
        'treeVersion': '0_5',
        'sourcePath': source.relative_to(base).as_posix(),
        'sourceFileSha256': digest(raw),
        'sourceXmlSha256': digest(xml),
        'modelGrantedSockets': granted_sockets,
        'nativeRuns': len(records),
        'checks': {'allocatedNodesExactEveryRun': True, 'selectedContextExactEveryRun': True, 'freshProcessRepeatsExactCompleteReadback': True, 'sourceInputUnchanged': True, 'trackedDependencySourcesUnchanged': True},
        'scope': 'Controlled historical model ablation. No freed-point reinvestment, legal replacement build, optimality, temporal resource simulation, game/GUI/current-patch qualification or player-intent claim. Candidate XML discarded.',
        'containment': 'Fresh process per case; isolated user/network and PID namespaces, all capabilities dropped, read-only inputs/engine/bootstrap/runtime, clean environment, temporary tmpfs, 60-second per-process timeout.',
        'reproduction': {'driverSha256': digest(Path(__file__).read_bytes()), 'probeFile': probe.name, 'probeSha256': digest(probe.read_bytes()), 'decoderSha256': digest(decoder_path.read_bytes()), 'luaJitBinarySha256': digest((workspace / 'luajit/src/luajit').read_bytes()), 'luaUtf8ModuleSha256': digest((workspace / 'native-modules/lua-utf8.so').read_bytes())},
        'cases': records,
    }
    output = base / 'analyses/evidence' / (args.case + '-native.json')
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('RECORDED', output.name, 'RUNS', len(records), flush=True)


if __name__ == '__main__':
    main()
