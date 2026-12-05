"""Extract only the retail card marker from the quoted atlas script; never execute it."""
from pathlib import Path
import base64
import re
import sys

source,output=map(Path,sys.argv[1:3])
match=re.search(r"\bkeyroom:'data:image/png;base64,([a-zA-Z0-9+/=]+)#/PointIconZenkovKey\.png'",source.read_text())
if not match:raise SystemExit('PointIconZenkovKey.png not found')
data=base64.b64decode(match[1],validate=True)
if data[:8]!=b'\x89PNG\r\n\x1a\n' or data[16:24]!=b'\x00\x00\x00\x44\x00\x00\x00\x44':
    raise SystemExit('Unexpected marker format')
output.parent.mkdir(parents=True,exist_ok=True)
output.write_bytes(data)
