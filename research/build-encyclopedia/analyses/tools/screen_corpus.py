#!/usr/bin/env python3
"""Read-only research screening of the existing public PoB corpus.

Reuse the bounded decoder. Cached anomalies are research leads, never an
assertion of in-game illegality. No engine, network or source writes.
Run from anywhere: python screen_corpus.py --output /tmp/corpus-screen.json
"""
import argparse
from collections import Counter
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
BASE = Path(__file__).resolve().parents[2]
PARSER = BASE / 'collections/2026-12-11-league-closeout/tools/pob_inventory.py'
spec = importlib.util.spec_from_file_location('pob_inventory_existing', PARSER)
inventory = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inventory)


def screen():
    rows = []
    for path in sorted(BASE.rglob('*.pob.txt')):
        raw, code, xml, root = inventory.decode(path)
        parsed = inventory.extract_xml(root)
        stats = {}
        for row in parsed['cachedStats']:
            if row['kind'] == 'PlayerStat':
                name = row['attributes'].get('stat')
                stats.setdefault(name, []).append(row['value'])
        def one(name):
            values = stats.get(name, [])
            return values[0] if len(values) == 1 else None
        spec_index = int(parsed['treeAttributes'].get('activeSpec', '1'))
        selected_spec = next((s for s in parsed['treeSpecs'] if s['index'] == spec_index), None)
        nodes = set(selected_spec['allocatedNodes']) if selected_spec else set()
        gaps = []
        for attr in ('Str', 'Dex', 'Int'):
            actual, required = one(attr), one('Req' + attr)
            if actual is not None and required is not None and actual < required:
                gaps.append({'attribute': attr, 'cachedActual': actual, 'cachedRequired': required})
        group = parsed['selectedMainGroup']
        rows.append({
            'path': path.relative_to(BASE).as_posix(),
            'sourceFileSha256': hashlib.sha256(raw).hexdigest(),
            'decodedXmlSha256': hashlib.sha256(xml).hexdigest(),
            'build': parsed['buildAttributes'],
            'selectedMainGroupGems': [g.get('nameSpec') for g in group['gems']] if group else None,
            'selectedMainGroupAttributes': group['attributes'] if group else None,
            'explicitlyAllocatedConditionalPair': sorted(nodes & {'5227', '17955'}),
            'cachedAttributeGaps': gaps,
            'cachedSpiritUnreserved': one('SpiritUnreserved'),
            'cachedNegativeSpirit': one('SpiritUnreserved') is not None and one('SpiritUnreserved') < 0,
            'snapshotHasBeenRecalculatedByThisScreen': False,
        })
        if path.read_bytes() != raw:
            raise RuntimeError('SOURCE_CHANGED_DURING_SCREEN')
    unique = {r['decodedXmlSha256']: r for r in rows}
    return {
        'dataRevision': '9ed75b79767f4005a4f23b9d210de1ec4e269972',
        'status': 'SOURCE_STRUCTURE_SCREEN_ONLY',
        'counts': {
            'physicalFiles': len(rows), 'distinctXml': len(unique),
            'filesWithConditionalPair': sum(len(r['explicitlyAllocatedConditionalPair']) == 2 for r in rows),
            'distinctXmlWithConditionalPair': sum(len(r['explicitlyAllocatedConditionalPair']) == 2 for r in unique.values()),
            'filesWithCachedAttributeGap': sum(bool(r['cachedAttributeGaps']) for r in rows),
            'distinctXmlWithCachedAttributeGap': sum(bool(r['cachedAttributeGaps']) for r in unique.values()),
            'filesWithCachedNegativeSpirit': sum(r['cachedNegativeSpirit'] for r in rows),
            'distinctXmlWithCachedNegativeSpirit': sum(r['cachedNegativeSpirit'] for r in unique.values()),
        },
        'interpretation': 'Screening leads in selected XML declarations/cached outputs. Not a representative sample, a failure rate, a legal-build verdict, or validation of simultaneous active conditions. Pair node presence does not establish native effect for every build/jewel/weapon context.',
        'records': rows,
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    report = screen()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report['counts'], ensure_ascii=False))
