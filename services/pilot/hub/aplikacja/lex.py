# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO HUB — moduł LEX (biblioteka materiałów prawnych).
Storage analogiczny do skaner.py: folder _lex/ + plik _lex/index.json.

Każdy item:
{
  "id": "L-YYYYMMDD-HHMMSS-XXXXXX",
  "nazwa": "Wróbel/Zoll KK Tom II — art. 286",        # tytuł wyświetlany
  "format": "file" | "text",                          # 'file' = oryginał na dysku, 'text' = tylko treść
  "ext": ".pdf",                                       # tylko dla format=file
  "filename": "L-...__wrobel-zoll.pdf",                # tylko dla format=file (bezpieczna nazwa)
  "tresc": "...",                                      # tylko dla format=text (lub markdown)
  "kategoria": "KK",                                   # KK/KPK/KPC/KPA/UKSC/Orzecznictwo/Inne
  "rozmiar_kb": 1234,
  "data_wgrania": "2026-05-25T20:00:00+00:00",
  "opis": "",                                          # opcjonalny krótki opis / źródło
  "cases": ["folder_sprawy_1", "folder_sprawy_2"]      # przypisane sprawy (folder names)
}
"""

import json
import re
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Optional

# Skonfigurowane przez serwer (set_root)
_ROOT: Optional[Path] = None
_LEX_DIR: Optional[Path] = None
_INDEX_FILE: Optional[Path] = None
_INDEX_LOCK = Lock()

VALID_EXT = {'.pdf', '.docx', '.doc', '.md', '.markdown', '.txt', '.html', '.htm', '.rtf', '.odt'}
KATEGORIE = ('KK', 'KPK', 'KPC', 'KPA', 'UKSC', 'Orzecznictwo', 'Doktryna', 'Inne')


def set_root(root: Path):
    """Ustaw katalog Hub-a (gdzie żyje _lex/). Wywoływane raz przy starcie serwera."""
    global _ROOT, _LEX_DIR, _INDEX_FILE
    _ROOT = Path(root)
    _LEX_DIR = _ROOT / '_lex'
    _LEX_DIR.mkdir(exist_ok=True)
    _INDEX_FILE = _LEX_DIR / 'index.json'
    if not _INDEX_FILE.exists():
        _INDEX_FILE.write_text(json.dumps({'items': []}, ensure_ascii=False, indent=2), encoding='utf-8')


def _load_index() -> dict:
    if not _INDEX_FILE or not _INDEX_FILE.exists():
        return {'items': []}
    try:
        return json.loads(_INDEX_FILE.read_text(encoding='utf-8'))
    except Exception:
        return {'items': []}


def _save_index(data: dict):
    if not _INDEX_FILE:
        return
    tmp = _INDEX_FILE.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(_INDEX_FILE)


def list_items() -> list:
    with _INDEX_LOCK:
        return _load_index().get('items', [])


def get_item(item_id: str) -> Optional[dict]:
    for it in list_items():
        if it.get('id') == item_id:
            return it
    return None


def _new_id() -> str:
    return 'L-' + datetime.now().strftime('%Y%m%d-%H%M%S') + '-' + uuid.uuid4().hex[:6]


def _safe_name(s: str, max_len: int = 80) -> str:
    return re.sub(r'[^A-Za-z0-9._\- ąĄćĆęĘłŁńŃóÓśŚźŹżŻ]+', '_', s)[:max_len]


def save_file_item(orig_filename: str, data: bytes, opis: str = '', kategoria: str = 'Inne', mime: str = '') -> dict:
    """Wgrywa plik binarny do _lex/ + dopisuje do indexu."""
    ext = Path(orig_filename).suffix.lower()
    if ext not in VALID_EXT:
        raise ValueError(f'Niedozwolone rozszerzenie: {ext}. Dozwolone: {sorted(VALID_EXT)}')

    item_id = _new_id()
    safe = _safe_name(orig_filename, 120)
    stored = f'{item_id}__{safe}'
    fp = _LEX_DIR / stored
    fp.write_bytes(data)

    nazwa_robocza = Path(orig_filename).stem
    item = {
        'id': item_id,
        'nazwa': nazwa_robocza,
        'format': 'file',
        'ext': ext,
        'filename': stored,
        'kategoria': kategoria if kategoria in KATEGORIE else 'Inne',
        'rozmiar_kb': round(len(data) / 1024, 1),
        'data_wgrania': datetime.now(timezone.utc).isoformat(),
        'opis': opis or '',
        'streszczenie': '',
        'cases': [],
        '_mime': mime,
    }
    with _INDEX_LOCK:
        idx = _load_index()
        idx.setdefault('items', []).insert(0, item)
        _save_index(idx)
    return item


def save_text_item(nazwa: str, tresc: str, opis: str = '', kategoria: str = 'Inne', streszczenie: str = '') -> dict:
    """Zapisuje materiał tekstowy (Markdown/zwykły tekst) bez pliku binarnego."""
    if not (nazwa or '').strip():
        raise ValueError('Nazwa wymagana')
    if not (tresc or '').strip():
        raise ValueError('Treść wymagana')

    item_id = _new_id()
    item = {
        'id': item_id,
        'nazwa': nazwa.strip(),
        'format': 'text',
        'tresc': tresc,
        'kategoria': kategoria if kategoria in KATEGORIE else 'Inne',
        'rozmiar_kb': round(len(tresc.encode('utf-8')) / 1024, 2),
        'data_wgrania': datetime.now(timezone.utc).isoformat(),
        'opis': opis or '',
        'streszczenie': (streszczenie or '').strip(),
        'cases': [],
    }
    with _INDEX_LOCK:
        idx = _load_index()
        idx.setdefault('items', []).insert(0, item)
        _save_index(idx)
    return item


def update_meta(item_id: str, patch: dict) -> Optional[dict]:
    """Aktualizuje pola: nazwa, opis, streszczenie, kategoria, cases, tresc (dla text). NIE zmienia id/filename/format."""
    PROTECTED = {'id', 'filename', 'format', 'ext', 'data_wgrania', 'rozmiar_kb'}
    with _INDEX_LOCK:
        idx = _load_index()
        items = idx.get('items', [])
        target = None
        for it in items:
            if it.get('id') == item_id:
                target = it
                break
        if not target:
            return None
        for k, v in (patch or {}).items():
            if k in PROTECTED:
                continue
            if k == 'kategoria' and v not in KATEGORIE:
                continue
            if k == 'cases':
                if not isinstance(v, list):
                    continue
                # Sanityzacja: tylko stringi, dedupe
                target['cases'] = sorted(set(str(x) for x in v if x))
                continue
            if k == 'tresc' and target.get('format') == 'text':
                target['tresc'] = str(v or '')
                target['rozmiar_kb'] = round(len(target['tresc'].encode('utf-8')) / 1024, 2)
                continue
            if k in ('nazwa', 'opis', 'streszczenie'):
                target[k] = str(v or '').strip()
                continue
        _save_index(idx)
    return target


def delete_item(item_id: str) -> bool:
    """Usuwa item z indexu + plik fizyczny (jeśli był)."""
    with _INDEX_LOCK:
        idx = _load_index()
        items = idx.get('items', [])
        target = next((it for it in items if it.get('id') == item_id), None)
        if not target:
            return False
        # Usuń plik (jeśli był)
        if target.get('format') == 'file' and target.get('filename'):
            fp = _LEX_DIR / target['filename']
            if fp.exists():
                try:
                    fp.unlink()
                except Exception:
                    pass
        idx['items'] = [it for it in items if it.get('id') != item_id]
        _save_index(idx)
    return True


def get_file_path(item_id: str) -> Optional[Path]:
    it = get_item(item_id)
    if not it or it.get('format') != 'file' or not it.get('filename'):
        return None
    fp = _LEX_DIR / it['filename']
    return fp if fp.exists() else None
