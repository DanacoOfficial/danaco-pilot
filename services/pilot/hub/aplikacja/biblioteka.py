#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Moduł Biblioteka (Wzory pism + Materiały pomocnicze).

Trwałe repozytorium plików biblioteki kancelarii na DYSKU (nie localStorage),
dzięki czemu pliki mają: podgląd, edycję (DOCX↔HTML), zapis do PDF, druk,
pobranie i dołączenie do sprawy jako załącznik — analogicznie do akt sprawy.

Storage:
  _biblioteka/
    index.json            — metadane wszystkich pozycji
    {id}__{safe_name}     — surowe bajty pliku

Kategorie (kind):
  - 'wzory'     → Wzory pism procesowych
  - 'materialy' → Materiały pomocnicze

API modułu:
  list_items(kind=None)              → lista metadanych
  get_item(item_id)                  → metadane jednej pozycji
  item_path(item_id)                 → Path do pliku na dysku
  save_item(kind, filename, data, kategoria='', mime='')  → zapis nowego pliku
  save_text_item(kind, nazwa, html, kategoria='')         → zapis pozycji tekstowej (HTML→DOCX)
  update_meta(item_id, patch)        → zmiana metadanych (nazwa, kategoria)
  overwrite_html(item_id, html)      → nadpisz DOCX nową treścią (edycja)
  delete_item(item_id)               → usuń pozycję + plik
  attach_to_case(item_id, case_id, vault_path, sprawy_dir)  → kopia do sprawy + wpis w vault
"""
from __future__ import annotations
import json
import re
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Optional

BASE = Path(__file__).parent
BIB_DIR = BASE / '_biblioteka'
BIB_DIR.mkdir(exist_ok=True)
BIB_INDEX = BIB_DIR / 'index.json'
LOCK = Lock()

VALID_EXT = {'.docx', '.doc', '.pdf', '.html', '.htm', '.txt', '.md', '.rtf', '.odt',
             '.jpg', '.jpeg', '.png', '.webp', '.gif'}
VALID_KINDS = {'wzory', 'materialy'}

# Opcjonalne helpery konwersji (docx_minimal + artefakty)
try:
    import docx_minimal as _dm
except Exception:
    _dm = None
try:
    import artefakty as _art
except Exception:
    _art = None
try:
    import konwerter_lo as _klo
except Exception:
    _klo = None


# ─── INDEKS ──────────────────────────────────────────────────────
def _load() -> dict:
    if not BIB_INDEX.exists():
        return {'_meta': {'wersja': '1.0'}, 'items': []}
    try:
        return json.loads(BIB_INDEX.read_text(encoding='utf-8'))
    except Exception:
        return {'_meta': {'wersja': '1.0'}, 'items': []}


def _save(data: dict) -> None:
    tmp = BIB_INDEX.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(BIB_INDEX)


def _safe(name: str) -> str:
    return re.sub(r'[^A-Za-z0-9._\- ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+', '_', name or '')[:120]


# ─── ODCZYT ──────────────────────────────────────────────────────
def list_items(kind: Optional[str] = None) -> list:
    with LOCK:
        items = _load().get('items', [])
    if kind:
        items = [it for it in items if it.get('kind') == kind]
    # najnowsze pierwsze
    return sorted(items, key=lambda x: x.get('uploaded_at', ''), reverse=True)


def get_item(item_id: str) -> Optional[dict]:
    with LOCK:
        for it in _load().get('items', []):
            if it.get('id') == item_id:
                return it
    return None


def item_path(item_id: str) -> Optional[Path]:
    it = get_item(item_id)
    if not it:
        return None
    p = BIB_DIR / it.get('plik', '')
    return p if p.exists() else None


# ─── ZAPIS ───────────────────────────────────────────────────────
def _new_id() -> str:
    return 'B-' + datetime.now().strftime('%Y%m%d-%H%M%S') + '-' + uuid.uuid4().hex[:6]


def _entry(item_id, kind, orig_name, stored_name, ext, size, kategoria, mime='', zrodlo='upload'):
    return {
        'id': item_id,
        'kind': kind if kind in VALID_KINDS else 'materialy',
        'nazwa': Path(orig_name).stem,
        'oryg_nazwa': orig_name,
        'plik': stored_name,
        'ext': ext,
        'rozmiar_kb': round(size / 1024, 1),
        'kategoria': kategoria or '',
        'mime': mime or '',
        'zrodlo': zrodlo,
        'opis': '',
        'streszczenie': '',
        'cases': [],          # foldery spraw, do których pozycja została dołączona (lewy nawigator)
        'uploaded_at': datetime.now(timezone.utc).isoformat(),
        'updated_at': datetime.now(timezone.utc).isoformat(),
    }


def save_item(kind: str, filename: str, data: bytes, kategoria: str = '', mime: str = '') -> dict:
    ext = Path(filename).suffix.lower()
    if ext not in VALID_EXT:
        raise ValueError(f'Niedozwolone rozszerzenie: {ext}. Dozwolone: {sorted(VALID_EXT)}')
    if not data:
        raise ValueError('Pusty plik')
    item_id = _new_id()
    stored_name = f'{item_id}__{_safe(filename)}'
    (BIB_DIR / stored_name).write_bytes(data)
    entry = _entry(item_id, kind, filename, stored_name, ext, len(data), kategoria, mime)
    with LOCK:
        idx = _load()
        idx['items'].append(entry)
        _save(idx)
    return entry


def save_text_item(kind: str, nazwa: str, html: str, kategoria: str = '') -> dict:
    """Tworzy pozycję tekstową — buduje DOCX z HTML (jeśli docx_minimal dostępny),
       w przeciwnym razie zapisuje jako .html."""
    nazwa = (nazwa or 'Nowy dokument').strip()
    html = html or f'<h2>{nazwa}</h2><p>[treść]</p>'
    item_id = _new_id()
    if _dm and getattr(_dm, 'build_docx', None) and getattr(_dm, 'html_to_blocks', None):
        try:
            blocks = _dm.html_to_blocks(html)
            docx_bytes = _dm.build_docx(blocks, meta={'tytul': nazwa})
            stored_name = f'{item_id}__{_safe(nazwa)}.docx'
            (BIB_DIR / stored_name).write_bytes(docx_bytes)
            entry = _entry(item_id, kind, nazwa + '.docx', stored_name, '.docx', len(docx_bytes), kategoria, zrodlo='text')
            with LOCK:
                idx = _load(); idx['items'].append(entry); _save(idx)
            return entry
        except Exception:
            pass
    # fallback: html
    stored_name = f'{item_id}__{_safe(nazwa)}.html'
    (BIB_DIR / stored_name).write_bytes(html.encode('utf-8'))
    entry = _entry(item_id, kind, nazwa + '.html', stored_name, '.html', len(html), kategoria, zrodlo='text')
    with LOCK:
        idx = _load(); idx['items'].append(entry); _save(idx)
    return entry


def update_meta(item_id: str, patch: dict) -> Optional[dict]:
    with LOCK:
        idx = _load()
        for it in idx['items']:
            if it['id'] == item_id:
                for k in ('nazwa', 'kategoria', 'kind', 'opis', 'streszczenie'):
                    if k in patch and patch[k] is not None:
                        it[k] = patch[k]
                it['updated_at'] = datetime.now(timezone.utc).isoformat()
                _save(idx)
                return it
    return None


def get_html(item_id: str) -> Optional[str]:
    """Zwraca treść pozycji jako HTML (do edytora). DOCX→HTML, HTML/TXT bezpośrednio."""
    it = get_item(item_id)
    p = item_path(item_id)
    if not it or not p:
        return None
    ext = it.get('ext', '')
    if ext in ('.html', '.htm'):
        try:
            return p.read_text(encoding='utf-8', errors='replace')
        except Exception:
            return None
    if ext == '.txt':
        try:
            txt = p.read_text(encoding='utf-8', errors='replace')
            return '<pre>' + txt.replace('&', '&amp;').replace('<', '&lt;') + '</pre>'
        except Exception:
            return None
    if ext == '.md' and _dm and getattr(_dm, 'md_to_blocks', None):
        try:
            return p.read_text(encoding='utf-8', errors='replace')  # edytuj jako markdown-tekst
        except Exception:
            return None
    if ext == '.docx' and _dm and getattr(_dm, 'docx_to_html', None):
        try:
            return _dm.docx_to_html(p.read_bytes())
        except Exception:
            return None
    return None   # pdf/obrazy — nieedytowalne, frontend pokaże tylko podgląd


def overwrite_html(item_id: str, html: str) -> Optional[dict]:
    """Nadpisuje plik pozycji nową treścią HTML.
       DOCX → przebudowa przez docx_minimal; HTML → zapis wprost."""
    with LOCK:
        idx = _load()
        it = next((x for x in idx['items'] if x['id'] == item_id), None)
        if not it:
            return None
        p = BIB_DIR / it.get('plik', '')
        ext = it.get('ext', '')
        try:
            if (ext == '.docx' and _klo and _klo.jest_wierny(html or '')
                    and _klo.dostepny()):
                # Treść w trybie wiernym (import LibreOffice) — przebuduj DOCX
                # przez soffice, NIE przez ekstrakcję blokową (utrata tabel).
                full = _klo.zloz_pelny_html(html or '', it.get('nazwa', ''))
                docx_bytes = _klo.html_to_docx_wierny(full)
                p.write_bytes(docx_bytes)
                it['rozmiar_kb'] = round(len(docx_bytes) / 1024, 1)
            elif ext == '.docx' and _dm and getattr(_dm, 'build_docx', None):
                blocks = _dm.html_to_blocks(html or '')
                docx_bytes = _dm.build_docx(blocks, meta={'tytul': it.get('nazwa', '')})
                p.write_bytes(docx_bytes)
                it['rozmiar_kb'] = round(len(docx_bytes) / 1024, 1)
            else:
                # html/htm/txt → zapis jako html
                if ext not in ('.html', '.htm', '.txt'):
                    return None
                p.write_text(html or '', encoding='utf-8')
                it['rozmiar_kb'] = round(len((html or '').encode('utf-8')) / 1024, 1)
            it['updated_at'] = datetime.now(timezone.utc).isoformat()
            _save(idx)
            return it
        except Exception:
            return None


def to_pdf_bytes(item_id: str) -> Optional[bytes]:
    """Zwraca bajty PDF dla pozycji. DOCX→PDF (LibreOffice). PDF→sam siebie."""
    it = get_item(item_id)
    p = item_path(item_id)
    if not it or not p:
        return None
    ext = it.get('ext', '')
    if ext == '.pdf':
        return p.read_bytes()
    if ext == '.docx' and _art and getattr(_art, 'docx_to_pdf', None):
        return _art.docx_to_pdf(p)
    return None


def save_pdf_copy(item_id: str) -> Optional[dict]:
    """Tworzy w bibliotece NOWĄ pozycję PDF z bieżącej (konwersja DOCX→PDF)."""
    it = get_item(item_id)
    if not it:
        return None
    pdf = to_pdf_bytes(item_id)
    if not pdf:
        return None
    nazwa = it.get('nazwa', 'dokument')
    return save_item(it.get('kind', 'materialy'), nazwa + '.pdf', pdf,
                     kategoria=it.get('kategoria', ''), mime='application/pdf')


def delete_item(item_id: str) -> bool:
    with LOCK:
        idx = _load()
        it = next((x for x in idx['items'] if x['id'] == item_id), None)
        if not it:
            return False
        try:
            (BIB_DIR / it.get('plik', '')).unlink(missing_ok=True)
        except Exception:
            pass
        idx['items'] = [x for x in idx['items'] if x['id'] != item_id]
        _save(idx)
        return True


# ─── DOŁĄCZENIE DO SPRAWY ────────────────────────────────────────
def _read_vault(vault_path: Path) -> dict:
    try:
        return json.loads(Path(vault_path).read_text(encoding='utf-8'))
    except Exception:
        return {'cases': []}


def attach_to_case(item_id: str, case_id: str, vault_path: Path, sprawy_dir: Path,
                   as_pdf: bool = False) -> dict:
    """Kopiuje plik biblioteki do folderu sprawy i dopisuje do vault.cases[].dokumenty[].
       as_pdf=True → najpierw konwertuje DOCX→PDF i dołącza PDF."""
    it = get_item(item_id)
    if not it:
        return {'success': False, 'error': 'Pozycja nie znaleziona'}
    src = item_path(item_id)
    if not src:
        return {'success': False, 'error': 'Plik źródłowy nie istnieje'}

    vault_path = Path(vault_path)
    vault = _read_vault(vault_path)
    case = None
    for c in vault.get('cases', []):
        if c.get('id') == case_id or c.get('folder') == case_id:
            case = c
            break
    if not case:
        return {'success': False, 'error': f'Sprawa nie znaleziona: {case_id}'}

    case_folder = Path(sprawy_dir) / case['folder']
    case_folder.mkdir(parents=True, exist_ok=True)

    # Zawartość do zapisania
    nazwa_baz = it.get('nazwa') or src.stem
    if as_pdf:
        pdf = to_pdf_bytes(item_id)
        if not pdf:
            return {'success': False, 'error': 'Konwersja do PDF nieudana (brak LibreOffice?)'}
        target_name = _safe(nazwa_baz) + '.pdf'
        payload = pdf
        ext = '.pdf'
    else:
        target_name = _safe(it.get('oryg_nazwa') or src.name)
        payload = src.read_bytes()
        ext = it.get('ext', src.suffix.lower())

    target = case_folder / target_name
    if target.exists():
        stem, sfx = target.stem, target.suffix
        n = 2
        while (case_folder / f'{stem} ({n}){sfx}').exists():
            n += 1
        target = case_folder / f'{stem} ({n}){sfx}'
    target.write_bytes(payload)

    # Dopisz do vault — ID = max(D-NN)+1 z gwarancją unikalności (jak w skaner.assign_to_case)
    docs = case.setdefault('dokumenty', [])
    used = set()
    max_n = 0
    for d in docs:
        did = d.get('id') or ''
        used.add(did)
        if did.startswith('D-'):
            try:
                k = int(did[2:])
                if k > max_n:
                    max_n = k
            except Exception:
                pass
    nxt = max_n + 1
    new_id = f'D-{nxt:02d}'
    while new_id in used:
        nxt += 1
        new_id = f'D-{nxt:02d}'

    stat = target.stat()
    new_doc = {
        'id': new_id,
        'nazwa': target.name,
        'sciezka_wzgledna': target.name,
        'rozmiar_kb': round(stat.st_size / 1024, 1),
        'data_modyfikacji': datetime.now().strftime('%Y-%m-%d'),
        'ext': target.suffix.lower(),
        'cat': 'wlasne',
        'kluczowy': False,
        'streszczenie': f'Dołączono z biblioteki ({it.get("kind")}): {it.get("nazwa","")}',
        'zrodlo': 'biblioteka',
        '_biblioteka_id': item_id,
    }
    docs.append(new_doc)
    case['liczba_dokumentow'] = len(docs)
    case['_updated_at'] = datetime.now(timezone.utc).isoformat()

    # Zapis vault (atomowo)
    tmp = vault_path.with_suffix('.tmp')
    tmp.write_text(json.dumps(vault, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(vault_path)

    # Zapisz folder sprawy w pozycji biblioteki (lewy nawigator „wg spraw")
    with LOCK:
        idx = _load()
        for x in idx['items']:
            if x['id'] == item_id:
                cs = x.setdefault('cases', [])
                if case['folder'] not in cs:
                    cs.append(case['folder'])
                x['updated_at'] = datetime.now(timezone.utc).isoformat()
                break
        _save(idx)

    return {
        'success': True,
        'case_id': case.get('id') or case.get('folder'),
        'case_folder': case.get('folder'),
        'dokument_id': new_id,
        'nazwa': target.name,
    }
