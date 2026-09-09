#!/usr/bin/env python3
"""B2 — deduplikacja dubli artefaktów przesuniętych o ~2h (UTC vs czas lokalny).

Zakres: w OBRĘBIE jednego katalogu _claude/<agent>/, gdy wersja vN ma dwa
znaczniki czasu różniące się o dokładnie 7200 s (2h). Dla plików o IDENTYCZNEJ
treści (sha256) zachowujemy JEDEN egzemplarz, drugi usuwamy.

Reguła wyboru zachowywanego znacznika:
  1) najbardziej KOMPLETNY zestaw rozszerzeń (md/docx/pdf/json),
  2) przy remisie — UTC (wcześniejszy znacznik / z sufiksem 'Z').
Usuwamy TYLKO pliki, których treść jest bajt-w-bajt identyczna z plikiem
zachowywanym. Pliki o unikalnej treści NIGDY nie są usuwane (brak utraty danych).
Wersje z >1 znacznikiem NIE-2h albo z różniącą się treścią → tylko RAPORT.

Tryb domyślny: DRY-RUN. Realne kasowanie: --apply.
"""
import sys, os, re, json, hashlib
from pathlib import Path
from datetime import datetime

SPRAWY = Path('/srv/danaco/danaco-hub/aplikacja/Katalog spraw procesowych')
RAPORTY = Path('/srv/danaco/danaco-hub/aplikacja/_audyt_higiena_raporty')
KWARANTANNA = Path('/srv/danaco/danaco-hub/aplikacja/Katalog spraw procesowych/_kwarantanna_audyt')

VER_RE = re.compile(r'^v(\d+)_(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z?)\.(pdf|docx|md|json)$', re.I)


def sha(fp):
    h = hashlib.sha256()
    with open(fp, 'rb') as f:
        for b in iter(lambda: f.read(65536), b''):
            h.update(b)
    return h.hexdigest()


def parse_ts(ts):
    try:
        return datetime.strptime(ts.rstrip('Zz'), '%Y-%m-%dT%H-%M-%S')
    except ValueError:
        return None


def analizuj():
    """Zwraca (do_usuniecia, raport_wersji, ambiguous)."""
    do_usuniecia = []      # list of (path, powod, zachowany)
    ambiguous = []
    par_2h = 0
    if not SPRAWY.exists():
        return do_usuniecia, ambiguous, par_2h
    for case_dir in sorted(SPRAWY.iterdir()):
        if not case_dir.is_dir() or case_dir.name.startswith(('_', '.')):
            continue
        base = case_dir / '_claude'
        if not base.exists():
            continue
        for agent_dir in sorted(base.iterdir()):
            if not agent_dir.is_dir():
                continue
            # version -> ts -> {ext: path}
            vers = {}
            for f in agent_dir.iterdir():
                if not f.is_file():
                    continue
                m = VER_RE.match(f.name)
                if not m:
                    continue
                v = int(m.group(1)); ts = m.group(2); ext = m.group(3).lower()
                vers.setdefault(v, {}).setdefault(ts, {})[ext] = f
            for v, ts_map in vers.items():
                if len(ts_map) < 2:
                    continue
                tss = sorted(ts_map.keys())
                juz_do_usuniecia = set()  # ścieżki zaplanowane do usunięcia w tej wersji
                znaleziono_pare = False
                # iteruj po WSZYSTKICH parach znaczników odległych dokładnie o 2h
                for i in range(len(tss)):
                    for j in range(i + 1, len(tss)):
                        a, b = parse_ts(tss[i]), parse_ts(tss[j])
                        if not (a and b and abs((a - b).total_seconds()) == 7200):
                            continue
                        znaleziono_pare = True
                        par_2h += 1
                        # zachowaj bardziej kompletny (remis → wcześniejszy = UTC)
                        def klucz(ts):
                            return (len(ts_map[ts]), -parse_ts(ts).timestamp())
                        keep_ts = max((tss[i], tss[j]), key=klucz)
                        drop_ts = tss[j] if keep_ts == tss[i] else tss[i]
                        keep_files = ts_map[keep_ts]
                        drop_files = ts_map[drop_ts]
                        content_conflict = False
                        for ext, fp in drop_files.items():
                            if str(fp) in juz_do_usuniecia:
                                continue
                            if ext in keep_files and str(keep_files[ext]) not in juz_do_usuniecia:
                                if sha(fp) == sha(keep_files[ext]):
                                    juz_do_usuniecia.add(str(fp))
                                    do_usuniecia.append({
                                        'plik': str(fp), 'ext': ext, 'wersja': v,
                                        'case': case_dir.name, 'agent': agent_dir.name,
                                        'zachowany': str(keep_files[ext]),
                                        'drop_ts': drop_ts, 'keep_ts': keep_ts,
                                    })
                                else:
                                    content_conflict = True
                        if content_conflict:
                            ambiguous.append({'case': case_dir.name, 'agent': agent_dir.name,
                                              'wersja': v, 'znaczniki': sorted(tss),
                                              'powod': 'rozna_tresc_w_parze_2h'})
                if not znaleziono_pare:
                    ambiguous.append({'case': case_dir.name, 'agent': agent_dir.name,
                                      'wersja': v, 'znaczniki': sorted(tss),
                                      'powod': 'brak_pary_2h'})
    return do_usuniecia, ambiguous, par_2h


def main():
    apply = '--apply' in sys.argv
    do_usuniecia, ambiguous, par_2h = analizuj()
    RAPORTY.mkdir(parents=True, exist_ok=True)
    stamp = datetime.utcnow().strftime('%Y%m%d-%H%M%S')
    tryb = 'APPLY' if apply else 'DRYRUN'
    raport = {
        'tryb': tryb, 'czas_utc': stamp,
        'par_2h_wersji': par_2h,
        'plikow_do_usuniecia': len(do_usuniecia),
        'wersje_ambiguous': len(ambiguous),
        'usuniecia': do_usuniecia,
        'ambiguous': ambiguous,
    }
    if apply:
        usun = 0
        for d in do_usuniecia:
            try:
                os.remove(d['plik']); usun += 1
            except OSError as e:
                d['blad'] = str(e)
        raport['faktycznie_usunieto'] = usun
    out = RAPORTY / f'B2_dedup_{tryb}_{stamp}.json'
    out.write_text(json.dumps(raport, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'[B2 {tryb}] par 2h (wersji): {par_2h} | plikow do usuniecia: {len(do_usuniecia)}'
          f' | ambiguous: {len(ambiguous)}')
    if apply:
        print(f'[B2 APPLY] faktycznie usunieto: {raport.get("faktycznie_usunieto")}')
    print(f'raport: {out}')


if __name__ == '__main__':
    main()
