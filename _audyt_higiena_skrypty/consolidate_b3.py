#!/usr/bin/env python3
"""B3 — konsolidacja katalogów-wariantów artefaktów do typu KANONICZNEGO.

Dla każdej sprawy: podkatalogi _claude/<wariant>/ mapowane przez
artefakty.canonical_type() na jeden z CANONICAL_TYPES. Katalogi tego samego
typu SCALANE do jednego (<typ_kanoniczny>), z:
  • deduplikacją instancji o identycznej treści (sha primary: md>pdf>docx),
  • przenumerowaniem wersji chronologicznie (v1, v2, ... wg znacznika czasu),
  • zachowaniem oryginalnego znacznika czasu w nazwie pliku.

Katalogi, których typu nie rozpoznano (canonical_type=None: synteza, studio,
etap_*, agent-0-orchestrator...) — NIETYKANE.

Bezpieczeństwo: usuwamy tylko instancje-duplikaty, których pliki treści (md/
docx/pdf) są bajt-w-bajt identyczne z instancją zachowaną. Przy konflikcie
nazw docelowych — sprawa POMIJANA (zgłoszona), nic nie ruszamy.

Tryb domyślny: DRY-RUN. Realne działanie: --apply.
"""
import sys, os, re, json, hashlib, shutil
from pathlib import Path
from datetime import datetime

sys.path.insert(0, '/srv/danaco/danaco-hub/aplikacja/aplikacja')
import artefakty as A

SPRAWY = Path('/srv/danaco/danaco-hub/aplikacja/Katalog spraw procesowych')
RAPORTY = Path('/srv/danaco/danaco-hub/aplikacja/_audyt_higiena_raporty')

VER_RE = re.compile(r'^v(\d+)_(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z?)\.(pdf|docx|md|json)$', re.I)
PRIMARY_PREF = ('md', 'pdf', 'docx', 'json')


def sha(fp):
    h = hashlib.sha256()
    with open(fp, 'rb') as f:
        for b in iter(lambda: f.read(65536), b''):
            h.update(b)
    return h.hexdigest()


def ts_key(ts):
    try:
        return datetime.strptime(ts.rstrip('Zz'), '%Y-%m-%dT%H-%M-%S')
    except ValueError:
        return datetime.min


def zbierz_instancje(dirs):
    """Z listy katalogów źródłowych zbiera instancje: base 'vN_ts' -> {ext:path}."""
    inst = []
    for d in dirs:
        grupy = {}
        for f in sorted(d.iterdir()):
            if not f.is_file():
                continue
            m = VER_RE.match(f.name)
            if not m:
                continue
            base = f'v{m.group(1)}_{m.group(2)}'
            grupy.setdefault(base, {'ts': m.group(2), 'files': {}, 'src': d})
            grupy[base]['files'][m.group(3).lower()] = f
        inst.extend(grupy.values())
    return inst


def primary_sig(files):
    for ext in PRIMARY_PREF:
        if ext in files:
            return (ext, sha(files[ext]))
    return None


def planuj_sprawe(case_dir):
    """Zwraca plan konsolidacji dla jednej sprawy (bez modyfikacji dysku)."""
    base = case_dir / '_claude'
    if not base.exists():
        return None
    # grupuj katalogi wg typu kanonicznego
    grupy = {}
    for agent_dir in sorted(base.iterdir()):
        if not agent_dir.is_dir():
            continue
        t = A.canonical_type(agent_dir.name)
        if not t:
            continue  # NIETYKANE
        grupy.setdefault(t, []).append(agent_dir)
    plan = {'case': case_dir.name, 'typy': [], 'konflikt': False}
    for typ, dirs in sorted(grupy.items()):
        target = base / typ
        # czy w ogóle jest co robić? (wiele katalogów lub jedyny != kanoniczny)
        potrzeba = len(dirs) > 1 or dirs[0].name != typ
        inst = zbierz_instancje(dirs)
        if not inst:
            continue
        # dedup po primary sig
        by_sig = {}
        for it in inst:
            sig = primary_sig(it['files'])
            by_sig.setdefault(sig, []).append(it)
        keep, dups = [], []
        typ_konflikt = False
        for sig, grupa in by_sig.items():
            grupa.sort(key=lambda it: (len(it['files']), it['ts'] and it['ts'].endswith('Z'),
                                       -ts_key(it['ts']).timestamp()), reverse=True)
            keep.append(grupa[0])
            dups.extend(grupa[1:])
        # weryfikacja treści duplikatów względem zachowanego z tej samej sig-grupy:
        # jeśli któryś inny format (docx/pdf) różni się mimo identycznego primary,
        # to NIE jest czysty duplikat — oznacz konflikt typu (pomijamy ten typ).
        for sig, grupa in by_sig.items():
            rep = grupa[0]
            rep_content = {e for e in ('md', 'docx', 'pdf') if e in rep['files']}
            for d in grupa[1:]:
                d_content = {e for e in ('md', 'docx', 'pdf') if e in d['files']}
                # (a) zachowywany MUSI zawierać wszystkie formaty treści duplikatu
                #     (inaczej usunięcie duplikatu zgubiłoby unikatowy format)
                if not d_content <= rep_content:
                    typ_konflikt = True
                    plan['konflikt'] = True
                # (b) współdzielone formaty muszą mieć identyczną treść
                for ext in d_content & rep_content:
                    if sha(d['files'][ext]) != sha(rep['files'][ext]):
                        typ_konflikt = True
                        plan['konflikt'] = True
        # renumeracja keep chronologicznie
        keep.sort(key=lambda it: ts_key(it['ts']))
        renum = []
        planned_targets = set()
        for newv, it in enumerate(keep, 1):
            for ext, fp in it['files'].items():
                dst = target / f'v{newv}_{it["ts"]}.{ext}'
                if str(dst) in planned_targets:
                    typ_konflikt = True
                    plan['konflikt'] = True
                planned_targets.add(str(dst))
                renum.append({'src': str(fp), 'dst': str(dst),
                              'zmiana': fp.name != dst.name or fp.parent != target})
        plan['typy'].append({
            'typ': typ, 'target': str(target), 'potrzeba': potrzeba, 'konflikt': typ_konflikt,
            'katalogi_zrodlowe': [d.name for d in dirs],
            'instancji': len(inst), 'zachowanych': len(keep), 'duplikatow': len(dups),
            'ruchy': renum,
            'duplikaty_do_usuniecia': [str(p) for d in dups for p in d['files'].values()],
        })
    return plan


def wykonaj_plan(plan):
    """Wykonuje plan jednej sprawy. Typy oznaczone konfliktem POMIJA (nie rusza
    ich katalogów źródłowych). Zwraca dict statystyk."""
    st = {'przeniesiono': 0, 'usunieto_dup': 0, 'katalogi_usuniete': 0, 'typy_pominiete': 0}
    case_base = SPRAWY / plan['case'] / '_claude'
    czyste = [t for t in plan['typy'] if not t.get('konflikt')]
    st['typy_pominiete'] = sum(1 for t in plan['typy'] if t.get('konflikt'))
    # katalogi źródłowe typów pominiętych — chronione przed usunięciem
    chronione = {zr for t in plan['typy'] if t.get('konflikt') for zr in t['katalogi_zrodlowe']}
    for typ in czyste:
        Path(typ['target']).mkdir(parents=True, exist_ok=True)
        # 1) usuń duplikaty (treść identyczna z zachowaną)
        for p in typ['duplikaty_do_usuniecia']:
            try:
                os.remove(p); st['usunieto_dup'] += 1
            except OSError:
                pass
        # 2) przenieś/renumeruj zachowane (dwufazowo: przez tmp, by uniknąć kolizji)
        ruchy = [r for r in typ['ruchy'] if r['zmiana']]
        tmp_map = []
        for i, r in enumerate(ruchy):
            src = Path(r['src'])
            if not src.exists():
                continue
            tmp = Path(typ['target']) / f'.__mv_{i}_{src.name}'
            shutil.move(str(src), str(tmp))
            tmp_map.append((tmp, Path(r['dst'])))
        for tmp, dst in tmp_map:
            shutil.move(str(tmp), str(dst)); st['przeniesiono'] += 1
    # 3) usuń puste katalogi źródłowe (poza targetami i chronionymi)
    targets = {t['target'] for t in czyste}
    for typ in czyste:
        for zr in typ['katalogi_zrodlowe']:
            d = case_base / zr
            if str(d) in targets or zr in chronione:
                continue
            try:
                if d.is_dir() and not any(d.iterdir()):
                    d.rmdir(); st['katalogi_usuniete'] += 1
            except OSError:
                pass
    return st


def main():
    apply = '--apply' in sys.argv
    RAPORTY.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    tryb = 'APPLY' if apply else 'DRYRUN'
    plany = []
    tot = {'spraw_dotknietych': 0, 'katalogow_scalonych': 0, 'duplikatow': 0,
           'ruchow_zmieniajacych': 0, 'konfliktow': 0}
    for case_dir in sorted(SPRAWY.iterdir()):
        if not case_dir.is_dir() or case_dir.name.startswith(('_', '.')):
            continue
        plan = planuj_sprawe(case_dir)
        if not plan or not plan['typy']:
            continue
        aktywne = [t for t in plan['typy'] if t['potrzeba'] or t['duplikatow'] or
                   any(r['zmiana'] for r in t['ruchy'])]
        if not aktywne:
            continue
        tot['spraw_dotknietych'] += 1
        if plan['konflikt']:
            tot['konfliktow'] += 1
        for t in plan['typy']:
            if len(t['katalogi_zrodlowe']) > 1 or t['katalogi_zrodlowe'][0] != t['typ']:
                tot['katalogow_scalonych'] += max(0, len(t['katalogi_zrodlowe']) -
                                                  (1 if t['typ'] in t['katalogi_zrodlowe'] else 0))
            tot['duplikatow'] += t['duplikatow']
            tot['ruchow_zmieniajacych'] += sum(1 for r in t['ruchy'] if r['zmiana'])
        if apply:
            plan['wynik'] = wykonaj_plan(plan)
        plany.append(plan)
    raport = {'tryb': tryb, 'czas': stamp, 'podsumowanie': tot, 'plany': plany}
    out = RAPORTY / f'B3_konsolidacja_{tryb}_{stamp}.json'
    out.write_text(json.dumps(raport, ensure_ascii=False, indent=2, default=str), encoding='utf-8')
    print(f'[B3 {tryb}] spraw: {tot["spraw_dotknietych"]} | katalogow scalonych: {tot["katalogow_scalonych"]}'
          f' | duplikatow: {tot["duplikatow"]} | ruchow: {tot["ruchow_zmieniajacych"]}'
          f' | konfliktow(pominietych): {tot["konfliktow"]}')
    print(f'raport: {out}')


if __name__ == '__main__':
    main()
