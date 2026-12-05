"""Extract named retail map markers from the quoted reference atlas; never execute it."""
from pathlib import Path
import base64
import re
import sys

source, output = map(Path, sys.argv[1:3])
atlas = source.read_text()
output.mkdir(parents=True, exist_ok=True)
for key, filename in {
    'keyroom': 'PointIconZenkovKey.png',
    'exit': 'PointIconEvacuate.png',
    'encounterExit': 'Zenkov_MapIcon33.png',
    'finalBattlePortal': 'PointIconBoss03.png',
}.items():
    match = re.search(rf"\b{key}:'data:image/png;base64,([a-zA-Z0-9+/=]+)#/{re.escape(filename)}'", atlas)
    if not match:
        raise SystemExit(f'{filename} not found')
    data = base64.b64decode(match[1], validate=True)
    if data[:8] != b'\x89PNG\r\n\x1a\n' or data[16:24] != b'\x00\x00\x00\x44\x00\x00\x00\x44':
        raise SystemExit(f'Unexpected marker format: {filename}')
    (output / filename).write_bytes(data)
