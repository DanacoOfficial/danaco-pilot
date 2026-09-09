#!/usr/bin/env python3
"""Higiena C2 — relokacja backupów z katalogu KODU do archiwum poza kodem.

- aplikacja/_backups/  →  /srv/danaco/danaco-hub/aplikacja/_backups_archiwum/
- konwencja nazwy w archiwum: <logiczna_nazwa>.YYYYMMDD-HHMMSS[.etykieta]
- retencja: w KODZIE zostaje N_KOD najnowszych per plik (szybki rollback usługi),
  w archiwum root N_ARCH najnowszych per plik, starsze → archiwum/stare/.
- vault*.json (PII klienta + rozmiar): przenoszone do archiwum agresywnie
  (w kodzie zostaje tylko 1 najnowszy) — poza katalog serwowany.

Dodatkowo relokuje z katalogu kodu (do archiwum/stare/, NIE kasuje):
  *.legacy.js (potwierdzone martwe), *.bat (Windows), integracja/_backup_*.py,
  integracja/_backup_*/  — oraz USUWA regenerowalne __pycache__.

Tryb domyślny: DRY-RUN. Realne: --apply.
"""
import sys, os, re, json, shutil
from pathlib import Path
from datetime import datetime

APLIKACJA = Path('/srv/danaco/danaco-hub/aplikacja/aplikacja')
INTEGRACJA = Path('/srv/danaco/danaco-hub/aplikacja/integracja')
BACKUPS = APLIKACJA / '_backups'
ARCH = Path('/srv/danaco/danaco-hub/aplikacja/_backups_archiwum')
STARE = ARCH / 'stare'
RAPORTY = Path('/srv/danaco/danaco-hub/aplikacja/_audyt_higiena_raporty')

N_KOD = 3
N_ARCH = 10
N_KOD_VAULT = 1

TS_RE = re.compile(r'(\d{8})[-_](\d{6})')


def rozbij(nazwa):
    """(logiczna_nazwa, ts_str, etykieta) z nazwy backupu."""
    m = TS_RE.search(nazwa)
    ts = None
    if m:
        ts = m.group(1) + '-' + m.group(2)
    # logiczna nazwa = przed znacznikiem czasu, po usunięciu separatorów końcowych
    if m:
        przed = nazwa[:m.start()].rstrip('._-')
        po = nazwa[m.end():]
    else:
        przed, po = nazwa, ''
    etykieta = po.lstrip('._-')
    logiczna = przed or nazwa
    return logiczna, ts, etykieta


def norm_nazwa(logiczna, ts, etykieta):
    ts_fmt = ts if ts else datetime.now().strftime('%Y%m%d-%H%M%S')
    baza = f'{logiczna}.{ts_fmt}'
    if etykieta:
        baza += '.' + etykieta.strip('.')
    return baza


def plan_backupy():
    """Zwraca listę akcji (src, dst, typ)."""
    akcje = []
    if not BACKUPS.exists():
        return akcje
    grupy = {}
    for f in BACKUPS.iterdir():
        if not f.is_file():
            continue
        logiczna, ts, etykieta = rozbij(f.name)
        klucz = 'vault' if logiczna.lower().startswith('vault') else logiczna
        grupy.setdefault(klucz, []).append((f, ts, etykieta, logiczna))
    for klucz, lst in grupy.items():
        # sortuj malejąco po ts (None na koniec)
        lst.sort(key=lambda t: t[1] or '', reverse=True)
        is_vault = (klucz == 'vault')
        n_kod = N_KOD_VAULT if is_vault else N_KOD
        for i, (f, ts, etykieta, logiczna) in enumerate(lst):
            if i < n_kod:
                continue  # zostaje w kodzie (najnowsze)
            # do archiwum; poza N_ARCH najnowszych → stare/
            cel_dir = ARCH if i < n_kod + N_ARCH else STARE
            dst = cel_dir / norm_nazwa(logiczna, ts, etykieta)
            akcje.append({'src': str(f), 'dst': str(dst),
                          'typ': 'vault->archiwum' if is_vault else 'backup->archiwum',
                          'do_stare': cel_dir == STARE})
    return akcje


def plan_legacy():
    akcje = []
    kod_legacy = ARCH / 'stare' / 'kod-legacy'
    win_bat = ARCH / 'stare' / 'windows-bat'
    for name in ('hub-docs.legacy.js', 'hub-pulpit.legacy.js'):
        f = APLIKACJA / name
        if f.exists():
            akcje.append({'src': str(f), 'dst': str(kod_legacy / name), 'typ': 'legacy.js->stare'})
    for f in APLIKACJA.glob('*.bat'):
        akcje.append({'src': str(f), 'dst': str(win_bat / f.name), 'typ': 'bat->stare'})
    # UWAGA: katalog integracja/ jest obszarem sąsiedniego agenta (Faza A —
    # obserwator_zlecen.py + świeże _backup_fazaA_*). NIE ruszamy go w ogóle,
    # by nie kolidować z jego bieżącą pracą.
    return akcje


def plan_pycache():
    """__pycache__ do USUNIĘCIA (regenerowalne). Tylko aplikacja/ — integracja/
    pomijamy (obszar sąsiedniego agenta Faza A)."""
    usun = []
    pc = APLIKACJA / '__pycache__'
    if pc.is_dir():
        usun.append(str(pc))
    return usun


def main():
    apply = '--apply' in sys.argv
    ab = plan_backupy()
    al = plan_legacy()
    pc = plan_pycache()
    tryb = 'APPLY' if apply else 'DRYRUN'
    print(f'[C2 {tryb}] backupy->archiwum: {len(ab)} (w tym stare/: {sum(1 for a in ab if a.get("do_stare"))})'
          f' | legacy/bat/integracja->archiwum: {len(al)} | __pycache__ do usuniecia: {len(pc)}')
    for a in al:
        print('   ', a['typ'], os.path.basename(a['src']))
    if apply:
        for d in (ARCH, STARE, ARCH / 'stare' / 'kod-legacy', ARCH / 'stare' / 'windows-bat', ARCH / 'integracja'):
            d.mkdir(parents=True, exist_ok=True)
        moved = 0
        for a in ab + al:
            src, dst = Path(a['src']), Path(a['dst'])
            if not src.exists():
                continue
            dst.parent.mkdir(parents=True, exist_ok=True)
            if dst.exists():
                dst = dst.with_name(dst.name + '.dup')
            shutil.move(str(src), str(dst)); moved += 1
        rmd = 0
        for p in pc:
            try:
                shutil.rmtree(p); rmd += 1
            except OSError:
                pass
        print(f'[C2 APPLY] przeniesiono {moved}, usunieto __pycache__ {rmd}')
    RAPORTY.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    raport = {'tryb': tryb, 'czas': stamp, 'backupy': ab, 'legacy': al, 'pycache_usun': pc}
    out = RAPORTY / f'C2_backupy_{tryb}_{stamp}.json'
    out.write_text(json.dumps(raport, ensure_ascii=False, indent=2), encoding='utf-8')
    print('raport:', out)


if __name__ == '__main__':
    main()
