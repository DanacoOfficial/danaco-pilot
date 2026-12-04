#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Most: artefakty silnika z danaco-canvas -> format wyswietlany przez HUB (_claude/<typ>/v{N}_<ts>.<ext>).
Zrodla canvas: (a) <folder_akt>/danaco-canvas/  (b) /srv/danaco/mcp/<slug>/danaco-canvas/ (mapowanie slug->sygnatura).
Idempotentny: kopiuje tylko brakujace. Log do _canvas_bridge.log."""
import os, re, json, shutil, time
import os as _os
# Ścieżki wyłącznie ze zmiennych środowiskowych (układ nowego serwera:
# repertorium /danaco-server/danaco-projects/danaco-pilot/environments/production/data/repertorium/sprawy, magazyn spraw Hub).
SPRAWY = _os.environ.get("DANACO_HUB_SPRAWY",
                         "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/repertorium/sprawy")
MCP = _os.environ.get("DANACO_REPERTORIUM", "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/repertorium") + "/sprawy"
VAULT = _os.environ.get("DANACO_HUB_MAGAZYN",
                        "/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/magazyn-spraw.json")
RX = re.compile(r'^(.+?)_v(\d+)\.(pdf|md|docx)$')
def log(m): print(time.strftime("%Y-%m-%dT%H:%M:%S")+" | "+m, flush=True)
def slug(syg): return (syg or "").strip().replace(" ", "_").replace("/", "-")
# mapa slug -> folder akt (z vault)
slug2folder = {}
try:
    v = json.load(open(VAULT, encoding="utf-8"))
    for c in v.get("cases", []):
        s = slug(c.get("sygnatura", ""))
        if s and c.get("folder"): slug2folder[s] = c["folder"]
except Exception as e:
    log("vault blad: "+str(e))
def hub_folder_for(canvas_parent_base, dname):
    if canvas_parent_base == SPRAWY:
        return os.path.join(SPRAWY, dname)            # canvas juz w folderze akt
    # MCP slug-folder -> folder akt po sygnaturze-slug
    f = slug2folder.get(dname)
    return os.path.join(SPRAWY, f) if f else None
skopiowano = 0
for base in (SPRAWY, MCP):
    if not os.path.isdir(base): continue
    for dname in os.listdir(base):
        cv = os.path.join(base, dname, "danaco-canvas")
        if not os.path.isdir(cv): continue
        hub = hub_folder_for(base, dname)
        if not hub or not os.path.isdir(hub):
            log("pomijam (brak folderu akt dla '%s')" % dname); continue
        for fn in os.listdir(cv):
            m = RX.match(fn)
            if not m: continue
            typ, ver, ext = m.group(1), m.group(2), m.group(3)
            src = os.path.join(cv, fn)
            # B2: znacznik czasu ZAWSZE w UTC z sufiksem 'Z' (gmtime, nie localtime),
            # spójnie z artefakty._ts_now — inaczej powstają dublety vN przesunięte o strefę.
            ts = time.strftime("%Y-%m-%dT%H-%M-%SZ", time.gmtime(os.path.getmtime(src)))
            agdir = os.path.join(hub, "_claude", typ)
            os.makedirs(agdir, exist_ok=True)
            dst = os.path.join(agdir, "v%s_%s.%s" % (ver, ts, ext))
            if os.path.exists(dst) and os.path.getsize(dst) == os.path.getsize(src):
                continue
            shutil.copy2(src, dst); os.chmod(dst, 0o644)
            skopiowano += 1
            log("kopia: %s/%s -> _claude/%s/v%s_%s.%s" % (dname, fn, typ, ver, ts, ext))
log("GOTOWE: skopiowano %d artefaktow" % skopiowano)
