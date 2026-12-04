#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Audyt spójności danych.

Wykrywa problemy:
1. Dokumenty w vault.json bez pliku na dysku (broken references)
2. Pliki na dysku bez wpisu w vault.json (sieroty — orphan files)
3. Linki dokument→dokument wskazujące na usunięte dokumenty (broken links)
4. LEX items z przypisaniami do nieistniejących spraw (orphan assignments)
5. LEX items bez pliku (text-only OK, ale file=true bez pliku = błąd)
6. Artefakty w vault.cases[].artefakty[] bez plików w _claude/

Każdy problem można naprawić automatycznie (autofix).
"""
from __future__ import annotations
import json
from pathlib import Path
from typing import Optional


# Foldery TECHNICZNE pomijane przy skanie sierot (nie są aktami sprawy)
TECH_FOLDERS = {'_claude', '_backups', '_skaner_tmp', '__pycache__', '.git'}

# Rozszerzenia uznawane za dokumenty (resztę ignorujemy)
DOC_EXTS = {'.pdf', '.docx', '.doc', '.xlsx', '.xls', '.jpg', '.jpeg', '.png',
            '.tif', '.tiff', '.gif', '.webp', '.txt', '.md', '.html', '.htm',
            '.rtf', '.odt', '.zip'}

# Sidecary — pliki które są LEGITYMNIE związane z innym (parent) plikiem.
# Wzorzec: <nazwa_pliku>.<suffix>  →  zignoruj jeśli istnieje <nazwa_pliku> w tym folderze.
# Tesseract OCR tworzy .ocr.txt, niektóre narzędzia .thumb.jpg, .meta.json itp.
SIDECAR_SUFFIXES = ('.ocr.txt', '.ocr.json', '.thumb.jpg', '.thumb.png',
                    '.meta.json', '.preview.jpg', '.preview.png')

# Wzorce „friendly copies" generowanych przez Danaco z artefaktów Claude.
# Tutaj akceptujemy 2 warianty nazw:
#   1) Mapa_sprawy_v1.pdf                  (prefix + _vN)
#   2) Mapa_sprawy_I_C_136_26_v1.pdf       (prefix + _<sygnatura>_vN — generowane przez Claude)
# Oraz Analiza_prawna_..., Dossier_..., Karta_kontrolna_..., itp.
FRIENDLY_COPY_BASES = (
    'Mapa_sprawy', 'Karta_kontrolna', 'Synteza_strategiczna',
    'Dossier_sprawy', 'Dossier',
    'Analiza_prawna', 'Analiza_2_', 'Analiza_3_', 'Analiza_4_',
    'Analiza_5_', 'Analiza_6_',
    'Pismo_brief', 'Pismo_procesowe', 'Audyt_pisma',
    'Brief_pisma',
    # Stare nazwy eksportów Claude (legacy)
    'danaco_',
)

# Wzorzec wersji artefaktu z _claude/ (np. „v1_2026-05-26T13-58-43.pdf"
# oraz nowy wariant UTC z sufiksem 'Z': „v1_2026-05-26T13-58-43Z.pdf").
import re as _re
_VERSION_FILE_RE = _re.compile(r'^v\d+_\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z?\.(pdf|docx|md|json)$', _re.IGNORECASE)
# Rozbicie nazwy pliku wersji na (numer, znacznik, rozszerzenie).
_VERSION_PARTS_RE = _re.compile(
    r'^v(\d+)_(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z?)\.(pdf|docx|md|json)$', _re.IGNORECASE)


def _resolve_artefakt_file(claude_dir: Path, plik_rel: str) -> Optional[Path]:
    """Rozwiązuje ref artefaktu z fallbackiem _safe() (artefakty.resolve_rel).

    Refy w vault mogą zawierać ORYGINALNĄ nazwę katalogu agenta („Stan sprawy/..."),
    podczas gdy zapis odkaża ją do „Stan_sprawy/...". Bez fallbacku skan raportował
    fałszywe „brak plik_md/json/docx" mimo że pliki istnieją.
    """
    if not claude_dir or not plik_rel:
        return None
    try:
        import artefakty
        return artefakty.resolve_rel(claude_dir, plik_rel)
    except Exception:
        fp = claude_dir / plik_rel
        return fp if fp.exists() else None


def _is_sidecar(fp, all_files_in_dir):
    """Sprawdza czy plik jest sidecarem (ma parent w tym samym folderze)."""
    name = fp.name
    for suffix in SIDECAR_SUFFIXES:
        if name.endswith(suffix):
            # Parent name: usuń sidecar suffix
            parent_name = name[:-len(suffix)]
            if parent_name in all_files_in_dir:
                return True
    # Sidecar może być też w innym folderze — sprawdź globalnie
    # (np. .ocr.txt obok PDF ale pomylony przez Windows search)
    # Tu pomijamy — wymagałoby globalnego indexu
    return False


def _is_friendly_copy(fp):
    """Sprawdza czy nazwa pasuje do wzorca friendly copy z artefaktu Claude.
    Akceptuje warianty: Mapa_sprawy_v1.pdf, Mapa_sprawy_I_C_136_26_v1.pdf, itd."""
    name = fp.name
    # Sprawdź każdy bazowy prefix
    for base in FRIENDLY_COPY_BASES:
        if name.startswith(base):
            return True
    # Pliki z wersją z _claude/ wyciekły do głównego folderu
    if _VERSION_FILE_RE.match(name):
        return True
    return False


def scan_integrity(vault_path: Path, sprawy_dir: Path, lex_dir: Optional[Path] = None) -> dict:
    """Główny skan spójności. Zwraca dict z 6 kategoriami problemów."""
    result = {
        'broken_doc_refs': [],          # docs w vault BEZ pliku na dysku
        'orphan_files': [],              # pliki BEZ wpisu w vault
        'broken_links': [],              # linki do usuniętych docs
        'orphan_lex_cases': [],          # LEX cases do nieistniejących spraw
        'lex_missing_files': [],         # LEX z format=file bez pliku
        'broken_artefakt_refs': [],     # artefakty bez plików w _claude/
        'summary': {},
    }
    if not vault_path.exists():
        result['summary']['error'] = 'vault.json nie istnieje'
        return result

    try:
        v = json.loads(vault_path.read_text(encoding='utf-8'))
    except Exception as e:
        result['summary']['error'] = f'vault.json uszkodzony: {e}'
        return result

    cases = v.get('cases', [])

    # ───────────────────────────────────────────────────
    # 1) Broken doc refs — dokumenty w vault bez plików na dysku
    # ───────────────────────────────────────────────────
    for c in cases:
        if c.get('_deleted'):
            continue
        folder = c.get('folder', '')
        case_dir = sprawy_dir / folder if folder else None
        for d in c.get('dokumenty', []):
            if d.get('_deleted'):
                continue
            rel = d.get('sciezka_wzgledna', '')
            if not rel:
                continue
            fp = (case_dir / rel) if case_dir else None
            if not fp or not fp.exists():
                result['broken_doc_refs'].append({
                    'case_folder': folder,
                    'case_sygnatura': c.get('sygnatura', ''),
                    'doc_id': d.get('id', ''),
                    'doc_nazwa': d.get('nazwa', ''),
                    'sciezka_wzgledna': rel,
                    'oczekiwana_sciezka': str(fp) if fp else 'N/A',
                })

    # ───────────────────────────────────────────────────
    # 2) Orphan files — pliki w katalogach spraw BEZ wpisu w vault
    # ───────────────────────────────────────────────────
    # Buduj zbiór wszystkich znanych ścieżek
    known_paths = set()
    for c in cases:
        folder = c.get('folder', '')
        if not folder:
            continue
        for d in c.get('dokumenty', []):
            rel = d.get('sciezka_wzgledna', '')
            if rel:
                full = (sprawy_dir / folder / rel).resolve()
                known_paths.add(str(full).lower())
        # Artefakty Claude — też znane (literalnie + po rozwiązaniu fallbackiem _safe)
        for art in c.get('artefakty', []):
            for key in ('plik_pdf', 'plik_docx', 'plik_md', 'plik_json'):
                p = art.get(key)
                if p:
                    full = (sprawy_dir / folder / '_claude' / p).resolve()
                    known_paths.add(str(full).lower())
                    rp = _resolve_artefakt_file(sprawy_dir / folder / '_claude', p)
                    if rp:
                        try:
                            known_paths.add(str(rp.resolve()).lower())
                        except Exception:
                            pass
    # Friendly copies (Mapa_sprawy_v1.pdf itp.) — też ignorujemy jako "znane"
    # bo są generowane automatycznie z artefaktów

    # Skan dysku
    if sprawy_dir.exists():
        for case_dir in sprawy_dir.iterdir():
            if not case_dir.is_dir():
                continue
            case_folder = case_dir.name
            # Foldery systemowe (_inbox, _outbox, _backups, .danaco-rejestr itp.)
            # — reindeks je pomija, więc skan spójności też nie może ich
            # raportować jako "sprawa bez wpisu w vault" (false positive).
            if case_folder.startswith('_') or case_folder.startswith('.'):
                continue
            # Czy sprawa istnieje w vault?
            case_exists = any(c.get('folder') == case_folder for c in cases)
            if not case_exists:
                # Cała sprawa = sierota
                file_count = 0
                size_b = 0
                for fp in case_dir.rglob('*'):
                    if fp.is_file():
                        file_count += 1
                        try:
                            size_b += fp.stat().st_size
                        except Exception:
                            pass
                result['orphan_files'].append({
                    'typ': 'caly_folder_sprawy',
                    'folder': case_folder,
                    'liczba_plikow': file_count,
                    'rozmiar_mb': round(size_b / (1024*1024), 2),
                })
                continue
            # Skan plików w folderze sprawy
            # Najpierw zbierz wszystkie nazwy plików w tym folderze (do detekcji sidecarów)
            all_files_in_dir = {f.name for f in case_dir.iterdir() if f.is_file()}
            for fp in case_dir.iterdir():
                if not fp.is_file():
                    continue
                # Pomijaj sidecary OCR/thumb/meta — to nie sieroty, tylko pomocnicze
                # pliki "doczepione" do parent dokumentu (np. wezwanie.pdf.ocr.txt obok wezwanie.pdf)
                if _is_sidecar(fp, all_files_in_dir):
                    continue
                # Pomijaj friendly copies artefaktów Claude (Mapa_sprawy_v1.pdf itp.)
                if _is_friendly_copy(fp):
                    continue
                if fp.suffix.lower() not in DOC_EXTS:
                    continue
                full = str(fp.resolve()).lower()
                if full not in known_paths:
                    try:
                        size_b = fp.stat().st_size
                    except Exception:
                        size_b = 0
                    result['orphan_files'].append({
                        'typ': 'plik',
                        'case_folder': case_folder,
                        'plik': fp.name,
                        'sciezka_pelna': str(fp),
                        'rozmiar_kb': round(size_b / 1024, 1),
                    })

    # ───────────────────────────────────────────────────
    # 3) Broken links — odniesienia do nieistniejących dokumentów
    # ───────────────────────────────────────────────────
    for c in cases:
        if c.get('_deleted'):
            continue
        known_doc_ids = {d.get('id') for d in c.get('dokumenty', []) if not d.get('_deleted')}
        for d in c.get('dokumenty', []):
            if d.get('_deleted'):
                continue
            for link in d.get('linki', []):
                lid = link.get('id') if isinstance(link, dict) else link
                if lid and lid not in known_doc_ids:
                    result['broken_links'].append({
                        'case_folder': c.get('folder', ''),
                        'src_doc_id': d.get('id', ''),
                        'src_doc_nazwa': d.get('nazwa', ''),
                        'broken_target_id': lid,
                        'typ_powiazania': link.get('typ', 'zwiazany') if isinstance(link, dict) else 'zwiazany',
                    })

    # ───────────────────────────────────────────────────
    # 4 + 5) LEX integrity
    # ───────────────────────────────────────────────────
    if lex_dir and lex_dir.exists():
        idx_path = lex_dir / 'index.json'
        if idx_path.exists():
            try:
                lex_idx = json.loads(idx_path.read_text(encoding='utf-8'))
                lex_items = lex_idx.get('items', [])
                known_case_folders = {c.get('folder') for c in cases if not c.get('_deleted')}
                for item in lex_items:
                    item_id = item.get('id', '')
                    item_nazwa = item.get('nazwa', '')
                    # 4) LEX cases — przypisania do nieistniejących spraw
                    for assigned_case in item.get('cases', []):
                        if assigned_case not in known_case_folders:
                            result['orphan_lex_cases'].append({
                                'lex_id': item_id,
                                'lex_nazwa': item_nazwa,
                                'broken_case_folder': assigned_case,
                            })
                    # 5) LEX format=file bez pliku
                    if item.get('format') == 'file':
                        filename = item.get('filename', '')
                        if filename:
                            fp = lex_dir / filename
                            if not fp.exists():
                                result['lex_missing_files'].append({
                                    'lex_id': item_id,
                                    'lex_nazwa': item_nazwa,
                                    'filename': filename,
                                    'oczekiwana_sciezka': str(fp),
                                })
            except Exception as e:
                result['summary']['lex_error'] = str(e)

    # ───────────────────────────────────────────────────
    # 6) Broken artefakt refs
    # ───────────────────────────────────────────────────
    for c in cases:
        if c.get('_deleted'):
            continue
        folder = c.get('folder', '')
        claude_dir = sprawy_dir / folder / '_claude' if folder else None
        for art in c.get('artefakty', []):
            for key in ('plik_pdf', 'plik_docx', 'plik_md', 'plik_json'):
                p = art.get(key)
                if not p:
                    continue
                # Rozwiązywanie z fallbackiem _safe() — refy z oryginalną nazwą
                # katalogu agenta („Stan sprawy/...") NIE są broken, jeśli plik
                # istnieje w katalogu odkażonym („Stan_sprawy/...").
                full = _resolve_artefakt_file(claude_dir, p)
                if not full:
                    result['broken_artefakt_refs'].append({
                        'case_folder': folder,
                        'artefakt_id': art.get('id', ''),
                        'agent': art.get('agent', ''),
                        'wersja': art.get('wersja', ''),
                        'plik_typ': key,
                        'sciezka': p,
                    })

    # ───────────────────────────────────────────────────
    # Summary
    # ───────────────────────────────────────────────────
    result['summary'] = {
        'broken_doc_refs_count': len(result['broken_doc_refs']),
        'orphan_files_count': len(result['orphan_files']),
        'broken_links_count': len(result['broken_links']),
        'orphan_lex_cases_count': len(result['orphan_lex_cases']),
        'lex_missing_files_count': len(result['lex_missing_files']),
        'broken_artefakt_refs_count': len(result['broken_artefakt_refs']),
        'total_problems': (
            len(result['broken_doc_refs']) +
            len(result['orphan_files']) +
            len(result['broken_links']) +
            len(result['orphan_lex_cases']) +
            len(result['lex_missing_files']) +
            len(result['broken_artefakt_refs'])
        ),
        'status_ogolny': 'OK' if (
            len(result['broken_doc_refs']) == 0 and
            len(result['orphan_files']) == 0 and
            len(result['broken_links']) == 0 and
            len(result['orphan_lex_cases']) == 0 and
            len(result['lex_missing_files']) == 0 and
            len(result['broken_artefakt_refs']) == 0
        ) else 'PROBLEMY',
    }
    return result


def autofix_integrity(vault_path: Path, sprawy_dir: Path, lex_dir: Optional[Path],
                      problems: dict, fixes: list) -> dict:
    """Naprawia wybrane kategorie problemów.

    Args:
        problems — dict zwrócony przez scan_integrity
        fixes — lista akcji do wykonania:
          'remove_broken_doc_refs' — usuń wpisy dokumentów których pliki nie istnieją
          'remove_broken_links'     — usuń linki do usuniętych dokumentów
          'remove_orphan_lex_cases' — usuń przypisania LEX do nieistniejących spraw
          'remove_broken_artefakt_refs' — usuń wpisy artefaktów bez plików
          (orphan_files i lex_missing_files NIE są autofixowane —
           wymagają manualnej decyzji operatora)
    """
    if not vault_path.exists():
        return {'fixed': 0, 'error': 'vault.json nie istnieje'}
    v = json.loads(vault_path.read_text(encoding='utf-8'))
    fixed_count = 0
    detail = []

    cases = v.get('cases', [])

    if 'remove_broken_doc_refs' in fixes:
        broken_ids = {(p['case_folder'], p['doc_id']) for p in problems.get('broken_doc_refs', [])}
        for c in cases:
            folder = c.get('folder', '')
            new_docs = []
            for d in c.get('dokumenty', []):
                if (folder, d.get('id')) in broken_ids:
                    detail.append(f"Usunięto broken doc {d.get('id')} w sprawie {folder}")
                    fixed_count += 1
                else:
                    new_docs.append(d)
            c['dokumenty'] = new_docs

    if 'remove_broken_links' in fixes:
        broken = problems.get('broken_links', [])
        broken_set = {(p['case_folder'], p['src_doc_id'], p['broken_target_id']) for p in broken}
        for c in cases:
            folder = c.get('folder', '')
            for d in c.get('dokumenty', []):
                new_linki = []
                for link in d.get('linki', []):
                    lid = link.get('id') if isinstance(link, dict) else link
                    if (folder, d.get('id'), lid) in broken_set:
                        detail.append(f"Usunięto broken link {d.get('id')}→{lid} ({folder})")
                        fixed_count += 1
                    else:
                        new_linki.append(link)
                d['linki'] = new_linki

    if 'remove_broken_artefakt_refs' in fixes:
        broken = problems.get('broken_artefakt_refs', [])
        # Zbiór martwych odnośników: (folder, artefakt_id, plik_typ).
        # NIE usuwamy całego wpisu artefaktu, jeśli ma choć jeden istniejący plik
        # (typowy przypadek: jest .md ze stanem sprawy, brakuje tylko .docx/.json
        # — skasowanie wpisu zabrałoby działający brief z pulpitu).
        broken_keys = {(p['case_folder'], p['artefakt_id'], p['plik_typ']) for p in broken}
        for c in cases:
            folder = c.get('folder', '')
            new_artefakty = []
            for art in c.get('artefakty', []):
                file_keys = ('plik_pdf', 'plik_docx', 'plik_md', 'plik_json')
                dead = [k for k in file_keys if (folder, art.get('id'), k) in broken_keys]
                alive = [k for k in file_keys if art.get(k) and k not in dead]
                if dead and not alive:
                    # Żaden plik nie istnieje → wpis jest całkowicie martwy, usuń
                    detail.append(f"Usunięto martwy artefakt {art.get('id')} ({folder}) — brak wszystkich plików")
                    fixed_count += 1
                    continue
                if dead:
                    # Wyczyść tylko martwe odnośniki, zachowaj wpis z żywymi plikami
                    for k in dead:
                        art[k] = None
                    detail.append(f"Wyczyszczono martwe odnośniki {','.join(dead)} w artefakcie {art.get('id')} ({folder})")
                    fixed_count += 1
                new_artefakty.append(art)
            c['artefakty'] = new_artefakty
            c['liczba_artefaktow'] = len(c['artefakty'])

    # Zapisz vault
    if fixed_count > 0:
        tmp = vault_path.with_suffix('.tmp')
        tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
        tmp.replace(vault_path)

    # LEX fixes (osobny plik)
    if 'remove_orphan_lex_cases' in fixes and lex_dir:
        idx_path = lex_dir / 'index.json'
        if idx_path.exists():
            try:
                lex_idx = json.loads(idx_path.read_text(encoding='utf-8'))
                orphan_set = {(p['lex_id'], p['broken_case_folder']) for p in problems.get('orphan_lex_cases', [])}
                lex_fixed = 0
                for item in lex_idx.get('items', []):
                    item_id = item.get('id', '')
                    orig_cases = item.get('cases', [])
                    new_cases = [cf for cf in orig_cases if (item_id, cf) not in orphan_set]
                    if len(new_cases) != len(orig_cases):
                        item['cases'] = new_cases
                        lex_fixed += (len(orig_cases) - len(new_cases))
                if lex_fixed > 0:
                    tmp = idx_path.with_suffix('.tmp')
                    tmp.write_text(json.dumps(lex_idx, ensure_ascii=False, indent=2), encoding='utf-8')
                    tmp.replace(idx_path)
                    detail.append(f"Usunięto {lex_fixed} orphan LEX assignments")
                    fixed_count += lex_fixed
            except Exception as e:
                detail.append(f"LEX fix error: {e}")

    return {'fixed': fixed_count, 'fixes_applied': fixes, 'detail': detail}


# ═══════════════════════════════════════════════════════════════════════
# HIGIENA ARTEFAKTÓW — walidatory B2/B3 + twarda mapa katalogów
# ═══════════════════════════════════════════════════════════════════════
from datetime import datetime as _dt


def _parse_ts(ts: str):
    """'2026-06-11T08-05-58' lub '...Z' → datetime (naiwny UTC) albo None."""
    try:
        return _dt.strptime(ts.rstrip('Zz'), '%Y-%m-%dT%H-%M-%S')
    except ValueError:
        return None


def waliduj_komplety_wersji(sprawy_dir: Path) -> dict:
    """B2: dla każdego _claude/<agent>/ sprawdza, że wersja vN ma DOKŁADNIE
    jeden znacznik czasu. Dwa znaczniki tej samej wersji = dublet (typowo
    para przesunięta o ~2h: UTC vs czas lokalny). Zwraca listę anomalii."""
    anomalie = []
    if not sprawy_dir.exists():
        return {'anomalie': anomalie, 'liczba': 0}
    for case_dir in sorted(sprawy_dir.iterdir()):
        if not case_dir.is_dir() or case_dir.name.startswith(('_', '.')):
            continue
        base = case_dir / '_claude'
        if not base.exists():
            continue
        for agent_dir in sorted(base.iterdir()):
            if not agent_dir.is_dir():
                continue
            ver_ts = {}
            for f in agent_dir.iterdir():
                if not f.is_file():
                    continue
                m = _VERSION_PARTS_RE.match(f.name)
                if not m:
                    continue
                ver_ts.setdefault(int(m.group(1)), set()).add(m.group(2))
            for ver, tss in ver_ts.items():
                if len(tss) <= 1:
                    continue
                para_2h = False
                dts = [_parse_ts(t) for t in tss]
                for i in range(len(dts)):
                    for j in range(i + 1, len(dts)):
                        if dts[i] and dts[j] and abs((dts[i] - dts[j]).total_seconds()) == 7200:
                            para_2h = True
                anomalie.append({
                    'case_folder': case_dir.name,
                    'agent': agent_dir.name,
                    'wersja': ver,
                    'znaczniki': sorted(tss),
                    'para_2h': para_2h,
                })
    return {'anomalie': anomalie, 'liczba': len(anomalie)}


def waliduj_typy_katalogow(sprawy_dir: Path) -> dict:
    """B3: w żadnej sprawie nie może być DWÓCH katalogów tego samego typu
    kanonicznego (artefakty.canonical_type). Zwraca listę kolizji."""
    try:
        import artefakty
        canon = artefakty.canonical_type
    except Exception:
        def canon(_x):
            return None
    kolizje = []
    if not sprawy_dir.exists():
        return {'kolizje': kolizje, 'liczba': 0}
    for case_dir in sorted(sprawy_dir.iterdir()):
        if not case_dir.is_dir() or case_dir.name.startswith(('_', '.')):
            continue
        base = case_dir / '_claude'
        if not base.exists():
            continue
        typ_map = {}
        for agent_dir in sorted(base.iterdir()):
            if not agent_dir.is_dir():
                continue
            t = canon(agent_dir.name)
            if t:
                typ_map.setdefault(t, []).append(agent_dir.name)
        for t, dirs in typ_map.items():
            if len(dirs) > 1:
                kolizje.append({'case_folder': case_dir.name, 'typ': t,
                                'katalogi': sorted(dirs)})
    return {'kolizje': kolizje, 'liczba': len(kolizje)}


def waliduj_mape_katalogow(sprawy_dir: Path) -> dict:
    """Twarda mapa artefakt→katalog: referaty CRS (pliki-wersje vN_<ts>) mają
    mieszkać WYŁĄCZNIE w _claude/. Zgłasza pliki-wersje, które wyciekły poza
    _claude/ (do katalogu głównego sprawy, „akta sprawy/" itd.)."""
    naruszenia = []
    if not sprawy_dir.exists():
        return {'naruszenia': naruszenia, 'liczba': 0}
    for case_dir in sorted(sprawy_dir.iterdir()):
        if not case_dir.is_dir() or case_dir.name.startswith(('_', '.')):
            continue
        for fp in case_dir.rglob('*'):
            if not fp.is_file() or '_claude' in fp.parts:
                continue
            if _VERSION_FILE_RE.match(fp.name):
                naruszenia.append({
                    'case_folder': case_dir.name,
                    'plik': fp.name,
                    'katalog': str(fp.parent.relative_to(case_dir)),
                    'oczekiwano': '_claude/<typ>/',
                })
    return {'naruszenia': naruszenia, 'liczba': len(naruszenia)}


def waliduj_higiene_artefaktow(sprawy_dir: Path) -> dict:
    """Zbiorczy walidator higieny artefaktów (B2 + B3 + mapa katalogów)."""
    sprawy_dir = Path(sprawy_dir)
    komplety = waliduj_komplety_wersji(sprawy_dir)
    typy = waliduj_typy_katalogow(sprawy_dir)
    mapa = waliduj_mape_katalogow(sprawy_dir)
    return {
        'komplety_wersji': komplety,
        'typy_katalogow': typy,
        'mapa_katalogow': mapa,
        'status': 'OK' if (komplety['liczba'] == 0 and typy['liczba'] == 0
                           and mapa['liczba'] == 0) else 'PROBLEMY',
    }
