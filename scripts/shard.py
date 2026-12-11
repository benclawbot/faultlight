"""Shard a downloaded Faultlight events.json into the buildless site data directory."""
import json
from pathlib import Path
import sys

def main():
    data = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else Path('dist/data')
    target.mkdir(exist_ok=True, parents=True)
    rows = data.pop('events')
    data['eventCount'] = len(rows)
    data['shards'] = []
    for idx, offset in enumerate(range(0, len(rows), 1700), 1):
        name = f'events-{idx:02}.json'
        data['shards'].append(name)
        (target / name).write_text(json.dumps(rows[offset:offset+1700], ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (target / 'catalog.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

if __name__ == '__main__':
    main()
