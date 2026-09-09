#!/usr/bin/env python3
"""Snapshot zbioru sum kontrolnych treści (md/docx/pdf) w _claude/ wszystkich spraw.
Służy do weryfikacji, że operacje higieny NIE gubią żadnej unikatowej treści."""
import sys, hashlib
from pathlib import Path
SPRAWY = Path("/srv/danaco/danaco-hub/aplikacja/Katalog spraw procesowych")
def sha(fp):
    h=hashlib.sha256()
    with open(fp,"rb") as f:
        for b in iter(lambda:f.read(65536),b""): h.update(b)
    return h.hexdigest()
shas=set(); n=0
for case in SPRAWY.iterdir():
    if not case.is_dir() or case.name.startswith(("_",".")): continue
    base=case/"_claude"
    if not base.exists(): continue
    for fp in base.rglob("*"):
        if fp.is_file() and fp.suffix.lower() in (".md",".docx",".pdf"):
            shas.add(sha(fp)); n+=1
print(f"plikow_tresci={n} unikatowych_sha={len(shas)}")
Path(sys.argv[1]).write_text("\n".join(sorted(shas)))
