#!/usr/bin/env python3
"""Higiena C1 — sprzątanie pozostałości roboczych w Katalogu spraw procesowych.

Usuwa jednoznaczne śmieci: *.tmp, .~lock.*# (LibreOffice), desktop.ini,
Thumbs.db, .DS_Store. Pliki niejednoznaczne (_INFO_*) → KWARANTANNA
(_kwarantanna_audyt/), nie kasowanie. NIGDY nie rusza akt (PDF) ani
artefaktów-wersji.

Tryb domyślny: DRY-RUN (liczy i pokazuje). Realne: --apply.
"""
import sys, os, re, json, shutil
from pathlib import Path
from datetime import datetime

SPRAWY = Path('/srv/danaco/danaco-hub/aplikacja/Katalog spraw procesowych')
RAPORTY = Path('/srv/danaco/danaco-hub/aplikacja/_audyt_higiena_raporty')
KWAR = SPRAWY / '_kwarantanna_audyt'

USUN_NAZWY = {'desktop.ini', 'thumbs.db', '.ds_store'}
USUN_RE = [
    re.compile(r'.*\.tmp$', re.I),
    re.compile(r'^\.~lock\..*#$'),
]
KWAR_RE = [re.compile(r'^_INFO_.*', re.I)]


def klasyfikuj(fp):
    n = fp.name
    if n.lower() in USUN_NAZWY:
        return 'usun'
    for rx in USUN_RE:
        if rx.match(n):
            return 'usun'
    for rx in KWAR_RE:
        if rx.match(n):
            return 'kwarantanna'
    return None


def main():
    apply = '--apply' in sys.argv
    do_usun, do_kwar = [], []
    for fp in SPRAWY.rglob('*'):
        if not fp.is_file():
            continue
        if '_kwarantanna_audyt' in fp.parts:
            continue
        k = klasyfikuj(fp)
        if k == 'usun':
            do_usun.append(fp)
        elif k == 'kwarantanna':
            do_kwar.append(fp)
    tryb = 'APPLY' if apply else 'DRYRUN'
    from collections import Counter
    licz = Counter()
    for fp in do_usun:
        ext = 'desktop.ini' if fp.name.lower() == 'desktop.ini' else \
              ('lock' if fp.name.startswith('.~lock') else fp.suffix.lower() or fp.name.lower())
        licz[ext] += 1
    print(f'[C1 {tryb}] do usuniecia: {len(do_usun)} {dict(licz)} | do kwarantanny (_INFO_): {len(do_kwar)}')
    for fp in do_usun[:30]:
        print('   USUN', str(fp).replace(str(SPRAWY) + '/', ''))
    for fp in do_kwar:
        print('   KWAR', str(fp).replace(str(SPRAWY) + '/', ''))
    raport = {'tryb': tryb, 'czas': datetime.now().strftime('%Y%m%d-%H%M%S'),
              'usun': [str(p) for p in do_usun], 'kwarantanna': [str(p) for p in do_kwar],
              'licznik': dict(licz)}
    if apply:
        u = 0
        for fp in do_usun:
            try:
                fp.unlink(); u += 1
            except OSError:
                pass
        kw = 0
        for fp in do_kwar:
            try:
                rel = fp.relative_to(SPRAWY)
                dst = KWAR / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(fp), str(dst)); kw += 1
            except OSError:
                pass
        raport['faktycznie_usunieto'] = u
        raport['faktycznie_kwarantanna'] = kw
        print(f'[C1 APPLY] usunieto {u}, do kwarantanny przeniesiono {kw}')
    RAPORTY.mkdir(parents=True, exist_ok=True)
    out = RAPORTY / f'C1_smieci_{tryb}_{raport["czas"]}.json'
    out.write_text(json.dumps(raport, ensure_ascii=False, indent=2), encoding='utf-8')
    print('raport:', out)


if __name__ == '__main__':
    main()
