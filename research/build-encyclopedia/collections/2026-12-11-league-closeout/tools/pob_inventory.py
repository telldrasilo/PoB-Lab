#!/usr/bin/env python3
"""Offline PoB2 export inventory. No network, PoB execution, or source writes.

  python pob_inventory.py existing CORPUS_DIR --output existing_inventory.json
  python pob_inventory.py batch COLLECTION_DIR --output batch_inventory.json
  python pob_inventory.py file EXPORT.pob.txt --output one_inventory.json

The batch mode reads adjacent NAME.observed.json when present. The output
separates collector selection, actual page observations, and XML-cached stats.
"""
import argparse
import base64
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
import hashlib
import json
import math
from pathlib import Path
import re
from urllib.parse import parse_qs, unquote, urlsplit
import xml.etree.ElementTree as ET
import zlib

MAX_CODE = 512 * 1024
MAX_XML = 8 * 1024 * 1024
CORPUS_REVISION = '457b2320a7602de1f64fcc63c67c0bb930e542bd'
CURRENT_RULES_REVISION = 'b15c5f4a308d25ef04d4189ac593d054d3ee3464'
STAGES = ['latest', 'hour-3', 'hour-6', 'hour-12', 'day-1', 'week-1']
REVIEWED_LEAGUE_LABEL_MODES = {'Forbidden Rites': 'SC trade', 'HC Forbidden Rites': 'HC trade',
                              'SSF Forbidden Rites': 'SSF', 'HC SSF Forbidden Rites': 'HC SSF',
                              'Runes of Aldur': 'SC trade', 'HC Runes of Aldur': 'HC trade',
                              'SSF Runes of Aldur': 'SSF', 'HC SSF Runes of Aldur': 'HC SSF'}
sha = lambda b: hashlib.sha256(b).hexdigest()


def number(raw):
    try:
        value = Decimal(str(raw))
        if value.is_finite() and value.adjusted() <= 308:
            parsed = int(value) if value == value.to_integral() else float(value)
            return parsed if isinstance(parsed, int) or math.isfinite(parsed) else None
    except (InvalidOperation, ValueError, OverflowError):
        pass
    return None


def read_stable(path):
    before = path.stat()
    raw = path.read_bytes()
    after = path.stat()
    if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
        raise ValueError('FILE_CHANGED_DURING_READ')
    return raw


def decode(path):
    raw = read_stable(path)
    if not 0 < len(raw) <= MAX_CODE:
        raise ValueError('EXPORT_SIZE')
    code = raw.strip(b' \t\r\n')
    if not re.fullmatch(rb'[A-Za-z0-9_+/-]+={0,2}', code):
        raise ValueError('EXPORT_NOT_BASE64_CODE')
    compressed = base64.b64decode(code + b'=' * (-len(code) % 4), altchars=b'-_', validate=True)
    stream = zlib.decompressobj()
    xml = stream.decompress(compressed, MAX_XML + 1)
    if len(xml) > MAX_XML or not stream.eof or stream.unconsumed_tail or stream.unused_data:
        raise ValueError('XML_SIZE_OR_ZLIB_TRAILING_DATA')
    if b'\x00' in xml or re.search(rb'<!\s*(DOCTYPE|ENTITY)', xml, re.I):
        raise ValueError('XML_DECLARATION_UNSUPPORTED')
    root = ET.fromstring(xml.decode('utf-8', errors='strict'))
    if root.tag != 'PathOfBuilding2':
        raise ValueError('NOT_PATH_OF_BUILDING_2')
    return raw, code, xml, root


def active_by_id(nodes, wanted):
    matches = [x for x in nodes if x.get('id') == wanted]
    return matches[0] if len(matches) == 1 else None


def item_summary(element):
    text = (element.text or '').strip()
    lines = [x.strip() for x in text.splitlines() if x.strip()]
    rarity = lines[0].removeprefix('Rarity: ').upper() if lines else None
    name = lines[1] if len(lines) > 1 else None
    base = lines[2] if rarity in {'RARE', 'UNIQUE'} and len(lines) > 2 else name if rarity == 'NORMAL' else None
    return {'id': element.get('id'), 'attributes': dict(element.attrib), 'rarity': rarity,
            'name': name, 'base': base, 'uniqueName': name if rarity == 'UNIQUE' else None,
            'corruptedLinePresent': 'Corrupted' in lines, 'mirroredLinePresent': 'Mirrored' in lines,
            'rawItemTextSha256': sha(text.encode()), 'rawItemText': text}


def extract_xml(root):
    build, skills, items, tree, config = [root.find(x) for x in ['Build', 'Skills', 'Items', 'Tree', 'Config']]
    if any(x is None for x in [build, skills, items, tree]):
        raise ValueError('REQUIRED_XML_SECTION_MISSING')
    groups = []
    skill_sets = skills.findall('SkillSet')
    for skill_set in skill_sets:
        for index, skill in enumerate(skill_set.findall('Skill'), 1):
            groups.append({'skillSetId': skill_set.get('id'), 'index': index,
                           'attributes': dict(skill.attrib), 'gems': [dict(g.attrib) for g in skill.findall('Gem')]})
    if not skill_sets:
        for index, skill in enumerate(skills.findall('Skill'), 1):
            groups.append({'skillSetId': None, 'index': index, 'attributes': dict(skill.attrib),
                           'gems': [dict(g.attrib) for g in skill.findall('Gem')]})
    selected_groups = [g for g in groups if g['skillSetId'] == skills.get('activeSkillSet')]
    if not skill_sets:
        selected_groups = groups
    selected = next((g for g in selected_groups if g['index'] == number(build.get('mainSocketGroup'))), None)
    all_items = [item_summary(x) for x in items.findall('Item')]
    item_map = {x['id']: x for x in all_items}
    if len(item_map) != len(all_items):
        raise ValueError('DUPLICATE_ITEM_ID')
    item_sets = [{'attributes': dict(s.attrib), 'slots': [dict(x.attrib) for x in s.findall('Slot')]}
                 for s in items.findall('ItemSet')]
    current_item_set = active_by_id(items.findall('ItemSet'), items.get('activeItemSet'))
    if current_item_set is None and not item_sets:
        current_item_set = items
    swap = current_item_set.get('useSecondWeaponSet', items.get('useSecondWeaponSet')) if current_item_set is not None else None
    specs = []
    for index, spec in enumerate(tree.findall('Spec'), 1):
        specs.append({'index': index, 'attributes': dict(spec.attrib),
                      'allocatedNodes': [v for v in spec.get('nodes', '').split(',') if v],
                      'weaponSets': [{'tag': e.tag, 'attributes': dict(e.attrib)} for e in spec if e.tag.startswith('WeaponSet')],
                      'sockets': [dict(e.attrib) for e in spec.findall('Sockets/Socket')],
                      'overrides': [{'tag': e.tag, 'attributes': dict(e.attrib)} for e in spec.findall('Overrides/*')]})
    active_spec = next((s for s in specs if s['index'] == number(tree.get('activeSpec'))), None)
    assignments = []
    if current_item_set is not None:
        for slot in current_item_set.findall('Slot'):
            item_id = slot.get('itemId')
            if item_id in {None, '0'}:
                continue
            name = slot.get('name', '')
            selected_weapon = None
            if re.fullmatch(r'Weapon [12]( Swap)?', name) and swap in {'true', 'false'}:
                selected_weapon = name.endswith(' Swap') == (swap == 'true')
            assignments.append({'kind': 'active-item-set-slot', 'slot': name, 'itemId': item_id,
                                'selectedWeaponContext': selected_weapon, 'slotAttributes': dict(slot.attrib)})
    if active_spec:
        for socket in active_spec['sockets']:
            if socket.get('itemId') not in {None, '0'}:
                assignments.append({'kind': 'active-spec-tree-socket', 'itemId': socket.get('itemId'),
                                    'nodeId': socket.get('nodeId'),
                                    'nodeListedAllocated': socket.get('nodeId') in active_spec['allocatedNodes']})
    for assignment in assignments:
        item = item_map.get(assignment['itemId'])
        assignment.update({'itemExists': item is not None, 'name': item['name'] if item else None,
                           'base': item['base'] if item else None, 'rarity': item['rarity'] if item else None})
    assigned_ids = {a['itemId'] for a in assignments}
    active_ids = {a['itemId'] for a in assignments if
                  (a['kind'] == 'active-item-set-slot' and a['selectedWeaponContext'] is not False) or
                  (a['kind'] == 'active-spec-tree-socket' and a['nodeListedAllocated'])}
    unique_names = lambda ids: sorted({i['uniqueName'] for i in all_items if i['uniqueName'] and i['id'] in ids})
    configs = []
    if config is not None:
        for c in config.findall('ConfigSet') or [config]:
            configs.append({'attributes': dict(c.attrib), 'inputs': [dict(x.attrib) for x in c.findall('Input')],
                            'placeholders': [dict(x.attrib) for x in c.findall('Placeholder')]})
    stats = [{'kind': e.tag, 'attributes': dict(e.attrib), 'value': number(e.get('value')),
              'unit': None, 'evidence': 'XML_CACHED_SOURCE_NOT_RECALCULATED'}
             for e in build if e.tag.endswith('Stat')]
    return {'root': root.tag, 'buildAttributes': dict(build.attrib), 'treeAttributes': dict(tree.attrib),
            'treeSpecs': specs, 'skillsAttributes': dict(skills.attrib), 'skillSets': [dict(s.attrib) for s in skill_sets],
            'gemGroups': groups, 'selectedMainGroup': selected, 'itemsAttributes': dict(items.attrib),
            'itemSets': item_sets, 'items': all_items, 'configuredAssignments': assignments,
            'uniqueNames': {'allInventory': unique_names(set(item_map)),
                            'assignedActiveItemSetOrSpec': unique_names(assigned_ids),
                            'selectedWeaponAndExplicitlyAllocatedTree': unique_names(active_ids),
                            'unassignedToActiveItemSetOrSpec': unique_names(set(item_map) - assigned_ids)},
            'itemIdsUnassignedToActiveItemSetOrSpec': sorted(set(item_map) - assigned_ids),
            'configAttributes': dict(config.attrib) if config is not None else None, 'configSets': configs,
            'calcsInputs': [dict(x.attrib) for x in root.findall('Calcs/Input')], 'cachedStats': stats,
            'legality': 'NOT_CHECKED_BY_NATIVE_ENGINE', 'equippedInterpretation':
            'XML assignments only; inactive weapon slots and socket allocation are separate. No uptime or native legality inferred.'}


def lineage(url):
    parts = urlsplit(url or '')
    values = [unquote(x) for x in parts.path.split('/') if x]
    if parts.hostname not in {'poe.ninja', 'www.poe.ninja'} or len(values) != 6 or values[:2] != ['poe2', 'builds'] or values[3] != 'character':
        return {'id': None, 'status': 'SOURCE_CHARACTER_ID_UNKNOWN'}
    identity = {'leagueSlug': values[2], 'account': values[4], 'character': values[5]}
    identity['id'] = sha(json.dumps(identity, ensure_ascii=False, sort_keys=True).encode())
    return identity


def stage_value(stage):
    if isinstance(stage, dict):
        return (stage.get('value') or 'latest') if 'value' in stage else None
    return stage if isinstance(stage, str) and stage else None


def url_stage(url):
    if not isinstance(url, str) or not url:
        return None
    values = parse_qs(urlsplit(url).query, keep_blank_values=True).get('timemachine', [])
    return 'latest' if not values else (values[0] or 'latest') if len(values) == 1 else None


def parse_page(observed):
    """Conservative AX extraction: unknown units/labels are not invented."""
    page = observed.get('pageObservationAX', observed.get('pageObservation', ''))
    if not isinstance(page, str):
        return {'status': 'PAGE_OBSERVATION_MISSING', 'metrics': [], 'mainSkillDisplays': []}
    lines = page.splitlines()
    texts = [m.group(1) for line in lines if (m := re.search(r'^\s*\d+ text (.*)$', line))]
    labels = {'Effective Health Pool', 'Max Hit', 'Life', 'Mana', 'Energy shield', 'Armour', 'Evasion',
              'Block chance', 'Deflect chance', 'Resistances', 'Life regen', 'Mana regen', 'Energy shield recharge'}
    metrics = []
    for index, text in enumerate(texts[:-1]):
        if text.casefold() in {label.casefold() for label in labels} and re.match(r'^[-+\d]', texts[index + 1]):
            metrics.append({'sourceLabel': text, 'rawDisplay': texts[index + 1], 'unit': None,
                            'evidence': 'ACTUAL_PAGE_SOURCE_REPORTED', 'stage': stage_value(observed.get('stage')),
                            'capturedAt': observed.get('capturedAt')})
    skills = []
    # MAIN SKILLS has both expandable buttons and plain name/container/value
    # rows. Bound both forms to the observed section, never the later gem list.
    indent = lambda line: len(re.match(r'^\s*', line).group(0))
    starts = [i for i, line in enumerate(lines) if re.search(r'\d+ heading MAIN SKILLS(?:,|$)', line)]
    skill_lines, section_indent = [], None
    if len(starts) == 1:
        start = starts[0]
        end = next((i for i in range(start + 1, len(lines)) if
                    re.search(r'\d+ link(?: Description:)? Passive tree(?:,|$)', lines[i])), None)
        if end is not None:
            skill_lines, section_indent = lines[start + 1:end], indent(lines[start])
    display_pattern = r'(?:(AVG|DOT|DPS)\s+)?([\d.,]+\s*[kKmMbB]?)'
    for index, line in enumerate(skill_lines):
        button = re.search(r'button.*Description: Show (.*?) details', line)
        plain = re.search(r'^\s*\d+ text (.+)$', line)
        block, name = [], None
        if button:
            name = button.group(1)
            for following in skill_lines[index + 1:]:
                if re.search(r'^\s*\d+ ', following) and indent(following) <= indent(line):
                    break
                if (text := re.search(r'^\s*\d+ text (.*)$', following)):
                    block.append(text.group(1))
        elif plain and indent(line) == section_indent and plain.group(1) != 'MAIN SKILLS':
            # Accept only a sibling name followed by its own container and
            # exactly one display value; do not infer a skill name from XML.
            if index + 1 >= len(skill_lines):
                continue
            container = skill_lines[index + 1]
            if indent(container) != section_indent or not re.fullmatch(r'\s*\d+ container', container):
                continue
            children = []
            for following in skill_lines[index + 2:]:
                if re.search(r'^\s*\d+ ', following) and indent(following) <= section_indent:
                    break
                if (text := re.search(r'^\s*\d+ text (.*)$', following)):
                    children.append(text.group(1))
            if len(children) != 1 or re.fullmatch(display_pattern, children[0]) is None:
                continue
            name, block = plain.group(1), [plain.group(1), children[0]]
        if name is None:
            continue
        displays = [(v, re.fullmatch(display_pattern, v)) for v in block]
        displays = [(v, parsed) for v, parsed in displays if parsed]
        label = displays[-1][1].group(1) if displays else None
        skills.append({'skill': name, 'rawDisplay': displays[-1][0] if displays else None,
                       'contextText': block, 'metricLabel': label,
                       'unit': 'damage_per_second' if label == 'DPS' else None,
                       'evidence': 'ACTUAL_PAGE_SOURCE_REPORTED' if label else 'ACTUAL_PAGE_SKILL_VALUE_LABEL_UNSPECIFIED',
                       'stage': stage_value(observed.get('stage'))})
    stages = observed.get('stages', [])
    selected = [x for x in stages if x.get('selected')]
    selected_value = (selected[0].get('value') or 'latest') if len(selected) == 1 else None
    requested_stage = stage_value(observed.get('stage'))
    stage_state = 'UNKNOWN' if selected_value is None or requested_stage is None else 'MATCH' if selected_value == requested_stage else 'MISMATCH'
    source_url = observed.get('sourceUrl')
    query_stage = url_stage(source_url)
    header = re.search(r'URL: "([^"]+)"', lines[0]) if lines else None
    header_url = header.group(1) if header else None
    page_stage = url_stage(header_url)
    compare = lambda actual: 'UNKNOWN' if actual is None or requested_stage is None else 'MATCH' if actual == requested_stage else 'MISMATCH'
    source_id, page_id = lineage(source_url).get('id'), lineage(header_url).get('id')
    identity_status = 'UNKNOWN' if source_id is None or page_id is None else 'MATCH' if source_id == page_id else 'MISMATCH'
    character_levels = [re.fullmatch(r'Level (\d+) (.+)', text) for text in texts]
    character_levels = [x for x in character_levels if x]
    page_character = {'level': int(character_levels[0].group(1)), 'classOrAscendancy': character_levels[0].group(2)} if len(character_levels) == 1 else None
    return {'status': 'SOURCE_PAGE_PARSED_NO_RECALCULATION', 'pageObservationSha256': sha(page.encode()),
            'requestedStage': requested_stage, 'selectedStageValue': selected_value,
            'stageSelectionStatus': stage_state, 'sourceQueryStage': query_stage,
            'sourceQueryStageStatus': compare(query_stage), 'pageHeaderUrl': header_url,
            'pageQueryStage': page_stage, 'pageQueryStageStatus': compare(page_stage),
            'pageIdentityStatus': identity_status, 'pageCharacter': page_character,
            'metrics': metrics, 'mainSkillDisplays': skills}


def inventory_file(path, relative_to, references=None, observed=None):
    raw, code, xml, root = decode(path)
    parsed = extract_xml(root)
    checks = []
    legacy_code = raw[:-1] if raw.endswith(b'\n') else raw
    for ref in references or []:
        expected = ref.get('sha256CodeExcludingFinalLF')
        expected_xml = ref.get('sha256DecodedXml')
        checks.append({'lineage': ref.get('build', ref.get('id')), 'stage': ref.get('stage', 'latest'),
                       'code': 'PASS' if expected == sha(legacy_code) else 'NOT_RECORDED' if expected is None else 'FAIL',
                       'xml': 'PASS' if expected_xml == sha(xml) else 'NOT_RECORDED' if expected_xml is None else 'FAIL'})
    record = {'path': path.relative_to(relative_to).as_posix(), 'recordStatus': 'COLLECTED_CANDIDATE',
              'hashes': {'rawFileSha256': sha(raw), 'codePayloadSha256': sha(code), 'decodedXmlSha256': sha(xml)},
              'sizes': {'rawFileBytes': len(raw), 'codePayloadBytes': len(code), 'decodedXmlBytes': len(xml)},
              'codeNormalization': 'TRIM_BOUNDARY_ASCII_WHITESPACE_ONLY', 'recordedHashChecks': checks,
              'references': references or [], 'parsed': parsed,
              'sourceReportedUiMetrics': [], 'nativeEvidence': 'NOT_RUN'}
    if observed is not None:
        record['provenance'] = {'sourceUrl': observed.get('sourceUrl'), 'capturedAt': observed.get('capturedAt'),
                                'stage': stage_value(observed.get('stage')), 'stageRaw': observed.get('stage'),
                                'availableStages': observed.get('stages', []), 'league': observed.get('league'),
                                'mode': observed.get('mode'), 'leagueEvidence': observed.get('leagueEvidence'),
                                'discoveryUrl': observed.get('discoveryUrl')}
        record['lineage'] = lineage(observed.get('sourceUrl'))
        record['selectionObservation'] = {'scope': 'SELECTION_CONTEXT_ONLY_DO_NOT_PROPAGATE_TO_HISTORICAL_STAGE',
                                          'record': observed.get('selection', {})}
        selection = observed.get('selection', {})
        selection_url = observed.get('discoveryUrl') or selection.get('selectionUrl') or selection.get('sourceListUrl')
        record['selectionObservation'].update({'sourceListUrl': selection_url,
            'sourceStageDeclared': selection.get('sourceStage'), 'sourceStageFromListQuery': url_stage(selection_url)})
        record['actualPageObservation'] = parse_page(observed)
        page_character = record['actualPageObservation'].get('pageCharacter')
        build = parsed['buildAttributes']
        expected_class = build.get('ascendClassName')
        if expected_class in {None, '', 'None', 'none', 'nil'}:
            expected_class = build.get('className')
        record['actualPageObservation']['xmlLevelStatus'] = 'UNKNOWN' if page_character is None else 'MATCH' if page_character['level'] == number(build.get('level')) else 'MISMATCH'
        record['actualPageObservation']['xmlClassOrAscendancyStatus'] = 'UNKNOWN' if page_character is None else 'MATCH' if page_character['classOrAscendancy'] == expected_class else 'MISMATCH'
        record['sourceReportedUiMetrics'] = record['actualPageObservation']['metrics']
        record['sourceObservationDiscrepancies'] = source_discrepancies(record)
    return record


def source_discrepancies(record):
    selection = record.get('selectionObservation', {})
    selected_stage = selection.get('sourceStageDeclared') or selection.get('sourceStageFromListQuery')
    if selected_stage is None or selected_stage != record.get('provenance', {}).get('stage'):
        return []
    selected = selection.get('record', {})
    page = record.get('actualPageObservation', {})
    issues = []
    ehp = [x['rawDisplay'] for x in page.get('metrics', []) if x['sourceLabel'] == 'Effective Health Pool']
    if len(ehp) == 1 and selected.get('sourceEhpDisplay') is not None and selected['sourceEhpDisplay'] != ehp[0]:
        issues.append({'kind': 'SELECTION_VS_DETAIL_EHP_DISPLAY_DIFFERS', 'selectionDisplay': selected['sourceEhpDisplay'],
                       'detailDisplay': ehp[0], 'stage': selected_stage, 'interpretation': 'Source observations differ; no native adjudication.'})
    matching = [s for s in page.get('mainSkillDisplays', []) if s['skill'] == selected.get('skill')]
    if len(matching) == 1:
        detail = matching[0]
        if detail.get('metricLabel') == 'AVG':
            issues.append({'kind': 'SELECTION_DPS_COLUMN_VS_DETAIL_AVG_LABEL', 'skill': selected.get('skill'),
                           'selectionDisplay': selected.get('sourceDpsDisplay'), 'detailDisplay': detail.get('rawDisplay'), 'stage': selected_stage})
        elif selected.get('sourceDpsDisplay') is not None and detail.get('rawDisplay') is not None and selected['sourceDpsDisplay'] != detail['rawDisplay']:
            issues.append({'kind': 'SELECTION_VS_DETAIL_SKILL_DISPLAY_DIFFERS', 'skill': selected.get('skill'),
                           'selectionDisplay': selected['sourceDpsDisplay'], 'detailDisplay': detail['rawDisplay'],
                           'detailMetricLabel': detail.get('metricLabel'), 'stage': selected_stage})
    elif not matching and selected.get('skill'):
        issues.append({'kind': 'SELECTION_SKILL_NOT_PARSED_IN_DETAIL_MAIN_SKILL_DISPLAYS',
                       'selectionSkill': selected['skill'], 'stage': selected_stage,
                       'interpretation': 'May reflect a minion or another UI context; not a native unsupported-skill finding.'})
    return issues


def validate_collector_journals(root, records):
    checks = []
    for path in sorted(root.glob('*/summary.json')):
        raw = read_stable(path)
        document = json.loads(raw)
        cohort = [r for r in records if r['path'].startswith(path.parent.name + '/')]
        entries = document.get('characters', document.get('lineages', []))
        expected_count = document.get('codeCount', document.get('snapshotCount'))
        expected_lineages = document.get('characterCount', document.get('lineageCount'))
        snapshots = []
        for entry in entries:
            for snap in entry.get('snapshots', []):
                raw_path = snap.get('codeFile', snap.get('codePath', ''))
                matching = [r for r in cohort if raw_path == r['path'] or raw_path.endswith('/' + r['path'])]
                if len(matching) != 1:
                    snapshots.append({'sourcePath': raw_path, 'status': 'ARTIFACT_REFERENCE_UNRESOLVED'})
                    continue
                row = matching[0]
                digest = snap.get('sha256')
                matched = [k for k, v in row['hashes'].items() if v == digest] if digest else []
                length = snap.get('codeLength', snap.get('codeCharacters'))
                snapshots.append({'path': row['path'], 'hashStatus': 'NOT_RECORDED' if digest is None else 'PASS' if matched else 'FAIL',
                    'hashMatchedKinds': matched, 'lengthStatus': 'NOT_RECORDED' if length is None else 'PASS' if length == row['sizes']['codePayloadBytes'] else 'FAIL',
                    'sourceUrlStatus': 'NOT_RECORDED' if snap.get('sourceUrl') is None else 'PASS' if snap['sourceUrl'] == row.get('provenance', {}).get('sourceUrl') else 'FAIL'})
        observed_lineages = len({r.get('lineage', {}).get('id') for r in cohort})
        checks.append({'path': path.relative_to(root).as_posix(), 'sha256': sha(raw),
                       'reportedSnapshots': expected_count, 'foundSnapshots': len(cohort),
                       'snapshotCountStatus': 'NOT_RECORDED' if expected_count is None else 'PASS' if expected_count == len(cohort) else 'FAIL',
                       'reportedLineages': expected_lineages, 'foundLineages': observed_lineages,
                       'lineageCountStatus': 'NOT_RECORDED' if expected_lineages is None else 'PASS' if expected_lineages == observed_lineages else 'FAIL',
                       'snapshotChecks': snapshots})
    return checks


def nonfinite_stats(stats):
    result = []
    for row in stats:
        attrs = row['attributes']
        raw = attrs.get('value')
        try:
            nonfinite = not Decimal(str(raw)).is_finite()
        except InvalidOperation:
            nonfinite = False
        if nonfinite:
            name = attrs.get('stat', '')
            offensive = 'DPS' in name or name in {'AverageDamage', 'AverageBurstDamage', 'TotalDot', 'Speed', 'HitSpeed', 'CritChance', 'CritMultiplier', 'HitChance'}
            result.append({'kind': row['kind'], 'name': name, 'rawValue': raw,
                           'classification': 'OFFENSIVE_DIAGNOSTIC_OUTLIER_NOT_FINITE_BENCHMARK' if offensive else 'SOURCE_NONFINITE_NOT_NATIVE_VERIFIED'})
    return result


def stage_order(stage):
    if stage == 'latest':
        return 10 ** 9
    match = re.fullmatch(r'(hour|day|week)-(\d+)', stage or '')
    return int(match.group(2)) * {'hour': 1, 'day': 24, 'week': 168}[match.group(1)] if match else -1


def compact_batch(full):
    snapshots, rows_by_lineage = [], defaultdict(list)
    validation_keys = ['stageSelectionStatus', 'sourceQueryStageStatus', 'pageQueryStageStatus',
                       'pageIdentityStatus', 'xmlLevelStatus', 'xmlClassOrAscendancyStatus']
    for row in full['records']:
        p = row['parsed']
        provenance = row.get('provenance', {})
        identifier = sha(json.dumps([row.get('lineage', {}).get('id'), provenance.get('stage'),
                                    provenance.get('capturedAt'), row['hashes']['rawFileSha256'], row['path']]).encode())
        page = row.get('actualPageObservation', {})
        snapshot = {'id': identifier, 'lineageId': row.get('lineage', {}).get('id'), 'stage': provenance.get('stage'),
                    'recordStatus': 'COLLECTED_CANDIDATE', 'artifact': {'path': row['path'], **row['hashes'], **row['sizes']},
                    'source': {key: provenance.get(key) for key in ['sourceUrl', 'capturedAt', 'observationPath', 'observationFileSha256']},
                    'sourceLeague': row.get('sourceLeague'), 'selectionContext': row.get('selectionObservation'),
                    'sourcePageMetrics': page.get('metrics', []), 'sourcePageSkillDisplays': page.get('mainSkillDisplays', []),
                    'sourceObservationDiscrepancies': row.get('sourceObservationDiscrepancies', []),
                    'xml': {'build': p['buildAttributes'], 'tree': p['treeAttributes'], 'treeSpecs': p['treeSpecs'],
                            'skills': p['skillsAttributes'], 'gemGroups': [], 'items': p['itemsAttributes'],
                            'itemSets': p['itemSets'], 'configuredItemAssignments': p['configuredAssignments'],
                            'inventoryItems': [{k: item[k] for k in ['id', 'rarity', 'name', 'base', 'uniqueName', 'corruptedLinePresent', 'mirroredLinePresent', 'rawItemTextSha256']} for item in p['items']],
                            'uniqueNames': p['uniqueNames'], 'config': p['configAttributes'],
                            'configSets': p['configSets'], 'calcsInputs': p['calcsInputs'],
                            'cachedStats': [{'kind': s['kind'], **s['attributes']} for s in p['cachedStats']]},
                    'nonFiniteCachedStats': nonfinite_stats(p['cachedStats']),
                    'validation': {key: page.get(key, 'UNKNOWN') for key in validation_keys}, 'nativeStatus': 'NOT_RUN'}
        for group in p['gemGroups']:
            snapshot['xml']['gemGroups'].append({'setId': group['skillSetId'], 'index': group['index'],
                'attributes': group['attributes'], 'gems': [{k: g[k] for k in ['skillId', 'nameSpec', 'level', 'quality', 'enabled', 'enableGlobal1', 'enableGlobal2'] if k in g} for g in group['gems']]})
        snapshots.append(snapshot)
        rows_by_lineage[snapshot['lineageId']].append((row, snapshot))
    lineages, disabled, available, unknown, conflicts = [], [], [], [], []
    latest_rows, last_captured_rows = [], []
    for identity, pairs in sorted(rows_by_lineage.items(), key=lambda x: x[0] or ''):
        rows = [p[0] for p in pairs]
        entries = sorted([p[1] for p in pairs], key=lambda x: (stage_order(x['stage']), x['source'].get('capturedAt') or '', x['artifact']['path']))
        coverage = {}
        for stage in STAGES:
            captures = [s['id'] for s in entries if s['stage'] == stage]
            evidence = []
            for row in rows:
                for option in row.get('provenance', {}).get('availableStages', []):
                    if (option.get('value') or 'latest') == stage:
                        evidence.append({'observationPath': row['provenance'].get('observationPath'),
                                         'disabled': option.get('disabled'), 'selected': option.get('selected')})
            is_disabled = any(e['disabled'] is True for e in evidence)
            is_enabled = any(e['disabled'] is False for e in evidence)
            if captures:
                status = 'CAPTURED'
            elif is_enabled and is_disabled:
                status = 'CONFLICTING_SOURCE_OPTIONS'
            elif is_enabled:
                status = 'AVAILABLE_NOT_COLLECTED'
            elif is_disabled:
                status = 'SOURCE_OPTION_DISABLED'
            else:
                status = 'UNKNOWN_NOT_OBSERVED'
            coverage[stage] = {'status': status, 'snapshotIds': captures, 'observedDisabled': is_disabled,
                               'observedEnabled': is_enabled, 'evidence': evidence}
            issue = {'lineageId': identity, 'character': rows[0].get('lineage', {}).get('character'), 'stage': stage}
            if status == 'SOURCE_OPTION_DISABLED':
                disabled.append(issue)
            elif status == 'AVAILABLE_NOT_COLLECTED':
                available.append(issue)
            elif status == 'UNKNOWN_NOT_OBSERVED':
                unknown.append(issue)
            elif status == 'CONFLICTING_SOURCE_OPTIONS':
                conflicts.append(issue)
        latest = [s for s in entries if s['stage'] == 'latest']
        if latest:
            latest_rows.append(latest[-1])
        last_captured_rows.append(entries[-1])
        lineages.append({'identity': rows[0].get('lineage'), 'sourceLeague': rows[0].get('sourceLeague'),
                         'snapshotIds': [s['id'] for s in entries], 'latestSnapshotId': latest[-1]['id'] if latest else None,
                         'latestCapturedSnapshotId': entries[-1]['id'], 'requestedStageCoverage': coverage,
                         'classesAcrossStages': sorted({s['xml']['build'].get('className') for s in entries}),
                         'ascendanciesAcrossStages': sorted({s['xml']['build'].get('ascendClassName', 'UNKNOWN') for s in entries}),
                         'offensiveDiagnosticOutlier': any(any(f['classification'].startswith('OFFENSIVE_') for f in s['nonFiniteCachedStats']) for s in entries)})
    cohorts = defaultdict(lambda: {'lineageIds': set(), 'snapshots': 0, 'latestSnapshots': 0})
    for s in snapshots:
        source_league = s.get('sourceLeague') or {}
        key = (source_league.get('slug'), source_league.get('uiLabel'), source_league.get('mode'))
        cohorts[key]['lineageIds'].add(s['lineageId'])
        cohorts[key]['snapshots'] += 1
        cohorts[key]['latestSnapshots'] += s['stage'] == 'latest'
    count_field = lambda entries, field: dict(sorted(Counter(s['xml']['build'].get(field, 'UNKNOWN') for s in entries).items()))
    summary = {'physicalCodeFiles': len(full['records']), 'logicalSnapshots': len(snapshots), 'lineages': len(lineages),
               'uniqueRawFiles': len({s['artifact']['rawFileSha256'] for s in snapshots}),
               'uniqueCodePayloads': len({s['artifact']['codePayloadSha256'] for s in snapshots}),
               'uniqueDecodedXml': len({s['artifact']['decodedXmlSha256'] for s in snapshots}),
               'leagueModeTotals': [{'leagueSlug': k[0], 'uiLabel': k[1], 'mode': k[2], 'lineages': len(v['lineageIds']),
                                     'snapshots': v['snapshots'], 'latestSnapshots': v['latestSnapshots']} for k, v in sorted(cohorts.items(), key=lambda x: str(x[0]))],
               'latestSnapshotsCaptured': len(latest_rows),
               'classCountsLatestOnly': count_field(latest_rows, 'className'),
               'ascendancyCountsLatestOnly': count_field(latest_rows, 'ascendClassName'),
               'classCountsLatestCapturedPerLineage': count_field(last_captured_rows, 'className'),
               'ascendancyCountsLatestCapturedPerLineage': count_field(last_captured_rows, 'ascendClassName'),
               'classPresenceAcrossStages': dict(sorted(Counter(c for l in lineages for c in l['classesAcrossStages']).items())),
               'ascendancyPresenceAcrossStages': dict(sorted(Counter(c for l in lineages for c in l['ascendanciesAcrossStages']).items())),
               'sourceOptionDisabledRequestedStages': len(disabled), 'availableNotCollectedRequestedStages': len(available),
               'unknownRequestedStages': len(unknown), 'conflictingRequestedStages': len(conflicts),
               'snapshotsWithNonFiniteCachedStats': sum(bool(s['nonFiniteCachedStats']) for s in snapshots),
               'snapshotsWithSourceObservationDiscrepancies': sum(bool(s['sourceObservationDiscrepancies']) for s in snapshots),
               'offensiveDiagnosticOutlierLineages': sum(l['offensiveDiagnosticOutlier'] for l in lineages), 'nativeRuns': 0}
    compact = {'schemaVersion': 1, 'type': 'PUBLIC_POE2_COLLECTION_DERIVED_INVENTORY', 'summary': summary,
               'lineages': lineages, 'snapshots': snapshots, 'duplicates': full['duplicates'],
               'interpretation': ['Raw code and observation files remain canonical; hashes identify their unchanged bytes.',
                'Selection context figures are not copied onto other historical stages.',
                'XML cached values and page displays are source-reported, not native calculations.',
                'AVG labels are retained; unlabelled skill values are not automatically DPS.',
                'Configured assignments distinguish inventory, weapon context and listed tree allocation, without legality claims.',
                'Non-finite offensive cached values are diagnostic outliers, not finite benchmarks; defensive infinity is preserved as source data.']}
    report = {'schemaVersion': 1, 'type': 'OFFLINE_COLLECTION_CROSSVALIDATION', 'summary': summary,
              'parserSummary': full['summary'], 'validationCounts': {key: dict(Counter(s['validation'][key] for s in snapshots)) for key in validation_keys},
              'disabledRequestedStages': disabled, 'availableNotCollectedRequestedStages': available,
              'unknownRequestedStages': unknown, 'conflictingRequestedStages': conflicts,
              'nonFiniteCachedStats': [{'snapshotId': s['id'], 'path': s['artifact']['path'], 'fields': s['nonFiniteCachedStats']} for s in snapshots if s['nonFiniteCachedStats']],
              'sourceObservationDiscrepancies': [{'snapshotId': s['id'], 'path': s['artifact']['path'], 'findings': s['sourceObservationDiscrepancies']} for s in snapshots if s['sourceObservationDiscrepancies']],
              'collectorJournalChecks': full.get('collectorJournalChecks', []),
              'duplicateGroups': full['duplicates'], 'errors': full['errors'], 'nativeStatus': 'NOT_RUN'}
    return compact, report


def compact_json_lines(value):
    # One logical record per line keeps immutable research data compact while
    # retaining record-level Git diffs. The crossvalidation report is pretty.
    encode = lambda obj: json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    fields = []
    for key, item in value.items():
        encoded = '[\n' + ',\n'.join('    ' + encode(row) for row in item) + '\n  ]' if key in {'lineages', 'snapshots'} else encode(item)
        fields.append('  ' + encode(key) + ': ' + encoded)
    return '{\n' + ',\n'.join(fields) + '\n}\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['existing', 'batch', 'file'])
    parser.add_argument('path', type=Path)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--compact-output', type=Path)
    parser.add_argument('--report-output', type=Path)
    args = parser.parse_args()
    if args.mode != 'batch' and (args.compact_output or args.report_output):
        raise ValueError('COMPACT_AND_REPORT_REQUIRE_BATCH_MODE')
    root = args.path.resolve() if args.mode != 'file' else args.path.resolve().parent
    references, header = defaultdict(list), {}
    if args.mode == 'existing':
        catalog = json.loads((root / 'catalog.json').read_text())
        timeline = json.loads((root / 'timeline/manifest.json').read_text())
        for entry in catalog['builds']:
            references[(root / entry['pob']).resolve()].append({**entry, 'stage': 'latest', 'captureDate': catalog['captureDate']})
        for entry in timeline['snapshots']:
            references[(root / 'timeline' / entry['pob']).resolve()].append({**entry, 'captureDate': timeline['captureDate']})
        header = {'sourceRevision': CORPUS_REVISION, 'catalog': {k: v for k, v in catalog.items() if k != 'builds'},
                  'absentHistoricalStages': timeline.get('absent', []), 'expectedLogicalSnapshotCount': sum(map(len, references.values()))}
    paths = [args.path.resolve()] if args.mode == 'file' else sorted(root.rglob('*.pob.txt'))
    league_evidence = defaultdict(list)
    for evidence_path in sorted(root.rglob('league-options.observed.json')) if args.mode == 'batch' else []:
        raw = read_stable(evidence_path)
        document = json.loads(raw)
        for option in document.get('options', []):
            if option.get('value') and option.get('label'):
                league_evidence[option['value']].append({'option': option,
                    'sourceUrl': document.get('sourceUrl'), 'capturedAt': document.get('capturedAt'),
                    'path': evidence_path.relative_to(root).as_posix(), 'sha256': sha(raw)})
    inputs = set(paths) | {root / 'catalog.json', root / 'timeline/manifest.json'}
    inputs |= {p.with_name(p.name.removesuffix('.pob.txt') + '.observed.json') for p in paths}
    destinations = [p.resolve() for p in [args.output, args.compact_output, args.report_output] if p is not None]
    if len(set(destinations)) != len(destinations) or any(p in {q.resolve() for q in inputs} for p in destinations):
        raise ValueError('OUTPUT_MUST_NOT_REPLACE_SOURCE')
    records, errors = [], []
    for path in paths:
        try:
            observed_path = path.with_name(path.name.removesuffix('.pob.txt') + '.observed.json')
            observed_bytes = read_stable(observed_path) if observed_path.exists() else None
            observed = json.loads(observed_bytes) if observed_bytes is not None else None
            row = inventory_file(path, root, references[path], observed)
            if observed is not None:
                slug = row.get('lineage', {}).get('leagueSlug')
                row['sourceLeagueOptionsEvidence'] = league_evidence.get(slug, [])
                labels = {e['option']['label'] for e in row['sourceLeagueOptionsEvidence']}
                label = next(iter(labels)) if len(labels) == 1 else None
                row['sourceLeague'] = {'slug': slug, 'uiLabel': label,
                                      'mode': REVIEWED_LEAGUE_LABEL_MODES.get(label),
                                      'modeEvidence': 'REVIEWED_OBSERVED_UI_LABEL' if label in REVIEWED_LEAGUE_LABEL_MODES else 'UNKNOWN',
                                      'collectorDeclaredMode': observed.get('mode')}
            if observed_path.exists():
                row['provenance']['observationPath'] = observed_path.relative_to(root).as_posix()
                row['provenance']['observationFileSha256'] = sha(observed_bytes)
            records.append(row)
        except Exception as error:
            errors.append({'path': path.relative_to(root).as_posix(), 'error': str(error)[:300]})
    duplicates = {}
    for kind in ['rawFileSha256', 'codePayloadSha256', 'decodedXmlSha256']:
        groups = defaultdict(list)
        for row in records:
            groups[row['hashes'][kind]].append({'path': row['path'], 'lineage': row.get('lineage'),
                                              'stage': row.get('provenance', {}).get('stage')})
        duplicates[kind] = [{'sha256': digest, 'records': rows} for digest, rows in groups.items() if len(rows) > 1]
    bad_hashes = [row['path'] for row in records if any('FAIL' in (x['code'], x['xml']) for x in row['recordedHashChecks'])]
    missing_observations = [row['path'] for row in records if args.mode == 'batch' and 'provenance' not in row]
    stage_keys = ['stageSelectionStatus', 'sourceQueryStageStatus', 'pageQueryStageStatus', 'pageIdentityStatus',
                  'xmlLevelStatus', 'xmlClassOrAscendancyStatus']
    stage_mismatches = [row['path'] for row in records if any(row.get('actualPageObservation', {}).get(k) == 'MISMATCH' for k in stage_keys)]
    journal_checks = validate_collector_journals(root, records) if args.mode == 'batch' else []
    journal_failures = [j['path'] for j in journal_checks if 'FAIL' in [j['snapshotCountStatus'], j['lineageCountStatus']] or
                        any('FAIL' in s.values() or s.get('status') == 'ARTIFACT_REFERENCE_UNRESOLVED' for s in j['snapshotChecks'])]
    output = {'schemaVersion': 1, 'operation': 'OFFLINE_PUBLIC_EXPORT_INVENTORY', 'currentRulesRevision': CURRENT_RULES_REVISION,
              **header, 'summary': {'filesFound': len(paths), 'filesDecoded': len(records), 'parseErrors': len(errors),
                                    'recordedHashFailures': bad_hashes, 'missingObservations': missing_observations,
                                    'sourceStageMismatches': stage_mismatches, 'collectorJournalFailures': journal_failures, 'nativeRuns': 0},
              'records': records, 'duplicates': duplicates, 'errors': errors,
              'collectorJournalChecks': journal_checks,
              'limits': ['Cached XML stats and page figures are source-reported, not new calculations.',
                         'Selection axis does not attest author intent, survivability, or global extremeness.',
                         'Unknown and absent values stay null or absent; explicit source zeros are preserved.',
                         'Duplicate identities are listed; no raw file is deleted or rewritten.']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')
    if args.compact_output or args.report_output:
        compact, report = compact_batch(output)
        for target, value in [(args.compact_output, compact), (args.report_output, report)]:
            if target is not None:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(compact_json_lines(value) if target == args.compact_output else json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(output['summary']))
    return 1 if errors or bad_hashes or missing_observations or stage_mismatches or journal_failures else 0


if __name__ == '__main__':
    raise SystemExit(main())
