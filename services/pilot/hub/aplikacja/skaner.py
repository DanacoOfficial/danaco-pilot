#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Moduł Skaner + OCR + Repozytorium dokumentów.

Funkcje:
- Upload PDF/JPG/PNG → repozytorium _skaner_repo/
- OCR (warunkowo):
    Path 1: pdfplumber → tekst dla PDFów z warstwą tekstową (np. e-doręczenia)
    Path 2: pytesseract + Tesseract CLI → OCR obrazów (gdy zainstalowane)
    Path 3: manual paste — operator wkleja tekst (np. po Claude.ai vision)
- Manipulacja PDF (warunkowo, gdy pypdf zainstalowane):
    obrót stron, usuwanie stron, łączenie plików, ekstrakcja stron
- Przypisanie do istniejącej sprawy / utworzenie nowej sprawy
- Eksport tekstu OCR do DOCX / Markdown
- Generowanie promptu do Claude.ai z metadanymi dokumentu

Wymagania:
- stdlib + opcjonalnie: pdfplumber (czytanie text-PDF), Pillow (obrazy),
  pypdf (manipulacja PDF), pytesseract+Tesseract (OCR obrazów).
"""
from __future__ import annotations
import hashlib  # audyt v2 #46: sha256 treści uploadu (dedup-ostrzeżenie)
import io
import json
import os
import re
import shutil
import subprocess
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Optional

# ─── PATHS ───────────────────────────────────────────────────────
BASE = Path(__file__).parent
REPO_DIR = BASE / '_skaner_repo'
REPO_DIR.mkdir(exist_ok=True)
REPO_INDEX = REPO_DIR / 'index.json'
SPRAWY_DIR_DEFAULT = BASE.parent / 'Katalog spraw procesowych'

INDEX_LOCK = Lock()

VALID_EXT = {'.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff', '.bmp', '.webp', '.docx', '.md', '.txt'}

# ─── TESSERACT — auto-detect ścieżki (Windows: typowo poza PATH) ─
TESSERACT_PATHS = [
    r'C:\Program Files\Tesseract-OCR\tesseract.exe',
    r'C:\Program Files (x86)\Tesseract-OCR\tesseract.exe',
    str(Path.home() / 'AppData/Local/Programs/Tesseract-OCR/tesseract.exe'),
    str(Path.home() / 'AppData/Local/Tesseract-OCR/tesseract.exe'),
]


def find_tesseract_exe() -> Optional[str]:
    """Znajdź tesseract.exe — najpierw PATH, potem typowe lokalizacje Windows."""
    t = shutil.which('tesseract')
    if t:
        return t
    for path in TESSERACT_PATHS:
        if os.path.exists(path):
            return path
    return None


def _ensure_pytesseract_configured():
    """Konfiguruje pytesseract.tesseract_cmd na wykrytą ścieżkę (raz na proces)."""
    try:
        import pytesseract
        if not getattr(_ensure_pytesseract_configured, '_done', False):
            t = find_tesseract_exe()
            if t:
                pytesseract.pytesseract.tesseract_cmd = t
            _ensure_pytesseract_configured._done = True
        return True
    except Exception:
        return False


# ─── CAPABILITIES (auto-detect dostępnych bibliotek) ─────────────
def detect_capabilities() -> dict:
    caps = {
        'pdfplumber': False,
        'pillow': False,
        'pypdf': False,
        'pytesseract': False,
        'tesseract_cli': False,
        'tesseract_cli_path': None,
        'tesseract_languages': [],
        'docx_minimal': False,
    }
    try:
        import pdfplumber  # noqa
        caps['pdfplumber'] = True
    except Exception:
        pass
    try:
        from PIL import Image  # noqa
        caps['pillow'] = True
    except Exception:
        pass
    try:
        import pypdf  # noqa
        caps['pypdf'] = True
    except Exception:
        try:
            import PyPDF2  # noqa
            caps['pypdf'] = True
        except Exception:
            pass
    try:
        import pytesseract  # noqa
        caps['pytesseract'] = True
    except Exception:
        pass
    # Tesseract CLI — sprawdzaj PATH + typowe lokalizacje Windows
    t = find_tesseract_exe()
    if t:
        caps['tesseract_cli'] = True
        caps['tesseract_cli_path'] = t
        try:
            out = subprocess.run([t, '--list-langs'], capture_output=True, text=True, timeout=5)
            langs = (out.stdout + out.stderr).splitlines()
            caps['tesseract_languages'] = sorted([L.strip() for L in langs if L.strip() and 'language' not in L.lower() and len(L.strip()) <= 6])
        except Exception:
            pass
        # Skonfiguruj pytesseract automatycznie (raz)
        _ensure_pytesseract_configured()
    try:
        from docx_minimal import build_docx  # noqa
        caps['docx_minimal'] = True
    except Exception:
        pass
    return caps


def install_hints() -> list:
    """Lista podpowiedzi instalacji dla brakujących bibliotek.

    UWAGA: komenda `pip install` ZAWIERA pełną ścieżkę do interpretera Pythona,
    którego aktualnie używa serwer — co eliminuje typowy bug z różnymi instalacjami
    Pythona na tym samym Windowsie (np. `py` vs `python` vs Microsoft Store vs
    embedded `pythoncore`). Skopiuj komendę 1:1.
    """
    caps = detect_capabilities()
    # Pełna ścieżka do tego interpretera Pythona, który uruchamia serwer
    server_python = sys.executable.replace('\\', '\\\\') if os.name == 'nt' else sys.executable
    pip_prefix = f'"{sys.executable}" -m pip install'

    missing_pip_pkgs = []
    if not caps['pdfplumber']: missing_pip_pkgs.append('pdfplumber')
    if not caps['pypdf']:      missing_pip_pkgs.append('pypdf')
    if not caps['pytesseract']: missing_pip_pkgs.append('pytesseract')
    if not caps['pillow']:     missing_pip_pkgs.append('Pillow')

    hints = []
    if missing_pip_pkgs:
        hints.append({
            'capability': 'python_packages',
            'opis': f'Brakujące pakiety Pythona ({", ".join(missing_pip_pkgs)}) — wymagane przez OCR/manipulację PDF',
            'komenda': f'{pip_prefix} {" ".join(missing_pip_pkgs)}'
        })
    if not caps['tesseract_cli']:
        hints.append({
            'capability': 'tesseract',
            'opis': 'Tesseract OCR Engine (oddzielnie, nie przez pip)',
            'komenda': 'Pobierz: https://github.com/UB-Mannheim/tesseract/wiki — instalator Windows + zaznacz "Polish" w językach'
        })
    return hints


# ─── DOSTĘPNE JĘZYKI OCR ─────────────────────────────────────────
def available_ocr_languages() -> list:
    """Zwraca listę dostępnych języków OCR (Tesseract --list-langs)."""
    caps = detect_capabilities()
    return caps.get('tesseract_languages', [])


# ─── INDEKS REPOZYTORIUM ─────────────────────────────────────────
def _load_index() -> dict:
    if not REPO_INDEX.exists():
        return {'_meta': {'wersja': '1.0'}, 'uploads': []}
    try:
        return json.loads(REPO_INDEX.read_text(encoding='utf-8'))
    except Exception:
        return {'_meta': {'wersja': '1.0'}, 'uploads': []}


def _save_index(data: dict) -> None:
    tmp = REPO_INDEX.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(REPO_INDEX)


def list_uploads() -> list:
    with INDEX_LOCK:
        return _load_index().get('uploads', [])


def get_upload(upload_id: str) -> Optional[dict]:
    for u in list_uploads():
        if u.get('id') == upload_id:
            return u
    return None


def save_upload(orig_filename: str, data: bytes, mime: str = '') -> dict:
    ext = Path(orig_filename).suffix.lower()
    if ext not in VALID_EXT:
        raise ValueError(f'Niedozwolone rozszerzenie: {ext}. Dozwolone: {sorted(VALID_EXT)}')
    upload_id = 'U-' + datetime.now().strftime('%Y%m%d-%H%M%S') + '-' + uuid.uuid4().hex[:6]
    # audyt v2 #46: policz sha256 treści — pozwala wykryć identyczny plik (dedup
    # po treści, nie tylko po nazwie). NIE blokujemy duplikatu (kancelaria może
    # chcieć trzymać wersje), tylko OSTRZEGAMY przez pole 'duplikat_of' w wyniku.
    sha256 = hashlib.sha256(data).hexdigest()
    # Bezpieczna nazwa pliku zapisana w repo
    safe_name = re.sub(r'[^A-Za-z0-9._\- ]+', '_', orig_filename)[:120]
    stored_name = f'{upload_id}__{safe_name}'
    stored_path = REPO_DIR / stored_name
    stored_path.write_bytes(data)

    entry = {
        'id': upload_id,
        'oryg_nazwa': orig_filename,
        'plik': stored_name,
        'rozmiar_kb': round(len(data) / 1024, 1),
        'ext': ext,
        'hash': sha256,              # audyt v2 #46: sha256 treści (dedup-ostrzeżenie)
        'mime': mime or '',
        'uploaded_at': datetime.now(timezone.utc).isoformat(),
        'ocr_status': 'pending',     # pending|done|failed|manual
        'ocr_text': '',
        'ocr_method': '',
        'ocr_pages': None,
        'metadane': {
            'nazwa_robocza': Path(orig_filename).stem,
            'kategoria': 'wlasne',     # wlasne|przeciw|sad|protok|bieg|inne
            'organ': '',
            'data_dokumentu': '',
            'sygnatura': '',
            'opis': '',
            'kluczowy': False,
            'tagi': [],
        },
        'przypisanie': None,           # {'sprawa_id': '...', 'folder': '...', 'dokument_id': 'D-XX', 'data': ISO}
        'historia': [],                # log akcji (audit per upload)
        'sesje_claude': [],            # log rozmów z Claude per upload (zanim przypisany do sprawy)
    }
    with INDEX_LOCK:
        idx = _load_index()
        # audyt v2 #46: dedup-ostrzeżenie — jeśli istnieje już upload o tym samym
        # hash treści, zasygnalizuj to (NIE blokuj). Bierzemy pierwszy trafiony.
        for u in idx.get('uploads', []):
            if u.get('hash') == sha256:
                entry['duplikat_of'] = u.get('id')
                break
        idx['uploads'].append(entry)
        _save_index(idx)
    return entry


def update_meta(upload_id: str, patch: dict) -> Optional[dict]:
    with INDEX_LOCK:
        idx = _load_index()
        for u in idx['uploads']:
            if u['id'] == upload_id:
                # Patch płaski — top-level klucze lub 'metadane.*'
                for k, v in patch.items():
                    if k.startswith('metadane.'):
                        u['metadane'][k.split('.', 1)[1]] = v
                    else:
                        u[k] = v
                _save_index(idx)
                return u
    return None


def delete_upload(upload_id: str) -> bool:
    with INDEX_LOCK:
        idx = _load_index()
        keep, removed = [], None
        for u in idx['uploads']:
            if u['id'] == upload_id:
                removed = u
            else:
                keep.append(u)
        if removed:
            idx['uploads'] = keep
            _save_index(idx)
            # Skasuj plik z dysku
            try:
                (REPO_DIR / removed['plik']).unlink(missing_ok=True)
            except Exception:
                pass
            return True
    return False


def upload_path(upload_id: str) -> Optional[Path]:
    u = get_upload(upload_id)
    if not u:
        return None
    p = REPO_DIR / u['plik']
    return p if p.exists() else None


def _log_history(upload_id: str, action: str, detail: str = ''):
    with INDEX_LOCK:
        idx = _load_index()
        for u in idx['uploads']:
            if u['id'] == upload_id:
                u.setdefault('historia', []).append({
                    'data': datetime.now(timezone.utc).isoformat(),
                    'akcja': action,
                    'detail': detail,
                })
                _save_index(idx)
                return


# ─── OCR ─────────────────────────────────────────────────────────
def extract_text_from_file(file_path, lang: str = 'pol+eng') -> dict:
    """Uniwersalny OCR na dowolnym pliku (PDF/JPG/PNG/TIFF) — niezależnie od repo skanera.
    Używane przez vault docs (akta sprawy) — endpoint /api/case/{id}/document/{doc}/ocr.

    Zwraca: {'success': bool, 'text': str, 'method': str, 'pages': int, 'error': str}
    """
    from pathlib import Path as _P
    p = _P(file_path)
    if not p.exists() or not p.is_file():
        return {'success': False, 'text': '', 'method': 'none', 'pages': 0, 'error': f'Plik nie istnieje: {p}'}
    caps = detect_capabilities()
    ext = p.suffix.lower()

    # Path 1: pdfplumber dla text-PDFów (osadzona warstwa tekstowa)
    if ext == '.pdf' and caps['pdfplumber']:
        try:
            import pdfplumber
            chunks = []
            npages = 0
            with pdfplumber.open(str(p)) as pdf:
                npages = len(pdf.pages)
                for page in pdf.pages:
                    t = page.extract_text() or ''
                    chunks.append(t)
            joined = '\n\n'.join(chunks).strip()
            if joined and len(joined) > 30:
                return {'success': True, 'text': joined, 'method': 'pdfplumber (text-PDF)', 'pages': npages, 'error': ''}
            # PDF bez warstwy → spróbuj Tesseract
        except Exception as e:
            # Niefatalne — spróbuj Tesseract
            pass

    # Path 2: pytesseract + Tesseract CLI (skany)
    if caps['pytesseract'] and caps['tesseract_cli']:
        try:
            _ensure_pytesseract_configured()
            import pytesseract
            from PIL import Image
            if ext == '.pdf':
                texts = []
                npages = 0
                try:
                    # Rasteryzacja przez poppler (pdf2image) — niezawodna dla skanów.
                    # pdfplumber.to_image() bywa PUSTY dla skanów (warstwa-obraz strony
                    # nie renderuje się), przez co OCR zwracał "Pusty wynik OCR" mimo
                    # czytelnego dokumentu. Poppler renderuje pełną stronę (w tym skan).
                    from pdf2image import convert_from_path
                    images = convert_from_path(str(p), dpi=300)
                    npages = len(images)
                    for i, pil in enumerate(images, 1):
                        t = pytesseract.image_to_string(pil, lang=lang)
                        texts.append(f'--- Strona {i} ---\n{(t or "").strip()}')
                    text = '\n\n'.join(texts).strip()
                except Exception:
                    # Fallback 1: pdfplumber.to_image (stara droga)
                    try:
                        import pdfplumber
                        texts = []
                        with pdfplumber.open(str(p)) as pdf:
                            npages = len(pdf.pages)
                            for i, page in enumerate(pdf.pages, 1):
                                pil = page.to_image(resolution=300).original
                                t = pytesseract.image_to_string(pil, lang=lang)
                                texts.append(f'--- Strona {i} ---\n{(t or "").strip()}')
                        text = '\n\n'.join(texts).strip()
                    except Exception:
                        # Fallback 2: tesseract bezpośrednio na pliku
                        text = pytesseract.image_to_string(str(p), lang=lang)
                        npages = npages or 1
            else:
                img = Image.open(str(p))
                text = pytesseract.image_to_string(img, lang=lang)
                npages = 1
            text = (text or '').strip()
            if text:
                return {'success': True, 'text': text, 'method': f'tesseract ({lang})', 'pages': npages, 'error': ''}
            return {'success': False, 'text': '', 'method': f'tesseract ({lang})', 'pages': npages, 'error': 'Pusty wynik OCR'}
        except Exception as e:
            return {'success': False, 'text': '', 'method': 'tesseract', 'pages': 0, 'error': f'tesseract: {e}'}

    return {'success': False, 'text': '', 'method': 'none', 'pages': 0,
            'error': 'OCR niedostępne (brak pdfplumber/Tesseract). Wklej tekst ręcznie lub użyj Claude.ai (vision).'}


def ocr_extract(upload_id: str, lang: str = 'pol+eng') -> dict:
    """Próbuje wyciągnąć tekst z dokumentu różnymi ścieżkami.
    Zwraca {'success': bool, 'text': str, 'method': str, 'pages': int, 'error': str}
    """
    p = upload_path(upload_id)
    if not p:
        return {'success': False, 'text': '', 'method': 'none', 'pages': 0, 'error': 'Plik nie znaleziony'}
    caps = detect_capabilities()
    ext = p.suffix.lower()

    # ── Path 1: pdfplumber dla text-PDFów ─────
    if ext == '.pdf' and caps['pdfplumber']:
        try:
            import pdfplumber
            chunks = []
            with pdfplumber.open(str(p)) as pdf:
                npages = len(pdf.pages)
                for page in pdf.pages:
                    t = page.extract_text() or ''
                    chunks.append(t)
            joined = '\n\n'.join(chunks).strip()
            if joined and len(joined) > 30:
                update_meta(upload_id, {
                    'ocr_status': 'done', 'ocr_text': joined,
                    'ocr_method': 'pdfplumber (text-PDF)', 'ocr_pages': npages
                })
                _log_history(upload_id, 'ocr_done', f'pdfplumber/{npages}p')
                return {'success': True, 'text': joined, 'method': 'pdfplumber', 'pages': npages, 'error': ''}
            # PDF bez warstwy tekstowej — przechodzi do Tesseract
        except Exception as e:
            return {'success': False, 'text': '', 'method': 'pdfplumber', 'pages': 0, 'error': f'pdfplumber: {e}'}

    # ── Path 2: pytesseract + tesseract CLI ─────
    if caps['pytesseract'] and caps['tesseract_cli']:
        try:
            _ensure_pytesseract_configured()
            import pytesseract
            from PIL import Image
            if ext == '.pdf':
                # PDF — Tesseract 5.x umie bezpośrednio czytać PDF gdy podajemy ścieżkę.
                # Alternatywa: konwertujemy każdą stronę PDF → obraz przez pdfplumber+Pillow
                # i puszczamy OCR per strona (dokładniejsze dla skanów wielostronicowych).
                npages = 0
                texts = []
                try:
                    import pdfplumber
                    with pdfplumber.open(str(p)) as pdf:
                        npages = len(pdf.pages)
                        for i, page in enumerate(pdf.pages, 1):
                            # Render strony PDF jako obraz (300 DPI)
                            pil = page.to_image(resolution=300).original
                            t = pytesseract.image_to_string(pil, lang=lang)
                            texts.append(f'--- Strona {i} ---\n{(t or "").strip()}')
                    text = '\n\n'.join(texts).strip()
                except Exception:
                    # Fallback: bezpośrednie OCR PDF przez Tesseract CLI
                    text = pytesseract.image_to_string(str(p), lang=lang)
                    npages = 1
            else:
                img = Image.open(str(p))
                text = pytesseract.image_to_string(img, lang=lang)
                npages = 1
            text = (text or '').strip()
            if text:
                update_meta(upload_id, {
                    'ocr_status': 'done', 'ocr_text': text,
                    'ocr_method': f'tesseract ({lang})', 'ocr_pages': npages
                })
                _log_history(upload_id, 'ocr_done', f'tesseract/{lang}/{npages}p')
                return {'success': True, 'text': text, 'method': f'tesseract ({lang})', 'pages': npages, 'error': ''}
        except Exception as e:
            update_meta(upload_id, {'ocr_status': 'failed', 'ocr_method': 'tesseract', 'ocr_text': ''})
            return {'success': False, 'text': '', 'method': 'tesseract', 'pages': 0, 'error': f'tesseract: {e}'}

    # ── Path 3: brak — operator wkleja ręcznie ─────
    update_meta(upload_id, {'ocr_status': 'manual_required'})
    return {
        'success': False, 'text': '', 'method': 'none', 'pages': 0,
        'error': 'Automatyczne OCR niedostępne. Wklej tekst ręcznie lub użyj Claude.ai (vision).'
    }


def set_manual_text(upload_id: str, text: str) -> Optional[dict]:
    """Wpisanie ręczne / wklejenie tekstu (np. po Claude.ai vision)."""
    u = update_meta(upload_id, {
        'ocr_status': 'done',
        'ocr_text': text,
        'ocr_method': 'manual_paste',
    })
    _log_history(upload_id, 'ocr_manual', f'{len(text)} znaków')
    return u


# ─── MANIPULACJA PDF (wymaga pypdf) ──────────────────────────────
def _require_pypdf():
    try:
        import pypdf
        return pypdf
    except Exception:
        try:
            import PyPDF2 as pypdf  # noqa
            return pypdf
        except Exception:
            return None


def pdf_rotate(upload_id: str, page_idx: int, degrees: int) -> dict:
    """Obrót strony PDF (0-indexed page_idx, degrees ∈ {90,180,270,-90})."""
    pypdf = _require_pypdf()
    if not pypdf:
        return {'success': False, 'error': 'Brak biblioteki pypdf — zainstaluj: pip install pypdf'}
    p = upload_path(upload_id)
    if not p:
        return {'success': False, 'error': 'Plik nie znaleziony'}
    if p.suffix.lower() != '.pdf':
        return {'success': False, 'error': 'Obrót dostępny tylko dla PDF'}
    try:
        reader = pypdf.PdfReader(str(p))
        writer = pypdf.PdfWriter()
        for i, page in enumerate(reader.pages):
            if i == page_idx:
                page.rotate(degrees)
            writer.add_page(page)
        with open(p, 'wb') as f:
            writer.write(f)
        _log_history(upload_id, 'pdf_rotate', f'page={page_idx} deg={degrees}')
        return {'success': True, 'pages': len(reader.pages)}
    except Exception as e:
        return {'success': False, 'error': str(e)}


def pdf_rotate_all(upload_id: str, degrees: int) -> dict:
    pypdf = _require_pypdf()
    if not pypdf:
        return {'success': False, 'error': 'Brak biblioteki pypdf — zainstaluj: pip install pypdf'}
    p = upload_path(upload_id)
    if not p:
        return {'success': False, 'error': 'Plik nie znaleziony'}
    if p.suffix.lower() != '.pdf':
        return {'success': False, 'error': 'Obrót dostępny tylko dla PDF'}
    try:
        reader = pypdf.PdfReader(str(p))
        writer = pypdf.PdfWriter()
        for page in reader.pages:
            page.rotate(degrees)
            writer.add_page(page)
        with open(p, 'wb') as f:
            writer.write(f)
        _log_history(upload_id, 'pdf_rotate_all', f'deg={degrees}')
        return {'success': True, 'pages': len(reader.pages)}
    except Exception as e:
        return {'success': False, 'error': str(e)}


def pdf_remove_pages(upload_id: str, pages_to_remove: list) -> dict:
    pypdf = _require_pypdf()
    if not pypdf:
        return {'success': False, 'error': 'Brak biblioteki pypdf — zainstaluj: pip install pypdf'}
    p = upload_path(upload_id)
    if not p or p.suffix.lower() != '.pdf':
        return {'success': False, 'error': 'Plik nie znaleziony lub nie jest PDF'}
    remove_set = set(int(x) for x in pages_to_remove)
    try:
        reader = pypdf.PdfReader(str(p))
        writer = pypdf.PdfWriter()
        kept = 0
        for i, page in enumerate(reader.pages):
            if i not in remove_set:
                writer.add_page(page)
                kept += 1
        if kept == 0:
            return {'success': False, 'error': 'Nie można usunąć wszystkich stron'}
        with open(p, 'wb') as f:
            writer.write(f)
        _log_history(upload_id, 'pdf_remove_pages', f'removed={sorted(remove_set)} kept={kept}')
        return {'success': True, 'pages_after': kept, 'removed': sorted(remove_set)}
    except Exception as e:
        return {'success': False, 'error': str(e)}


def pdf_merge(upload_ids: list, output_name: str = 'merged.pdf') -> dict:
    pypdf = _require_pypdf()
    if not pypdf:
        return {'success': False, 'error': 'Brak biblioteki pypdf — zainstaluj: pip install pypdf'}
    if len(upload_ids) < 2:
        return {'success': False, 'error': 'Łączenie wymaga ≥2 plików'}
    try:
        writer = pypdf.PdfWriter()
        for uid in upload_ids:
            p = upload_path(uid)
            if not p or p.suffix.lower() != '.pdf':
                return {'success': False, 'error': f'Plik {uid} nie znaleziony lub nie jest PDF'}
            reader = pypdf.PdfReader(str(p))
            for page in reader.pages:
                writer.add_page(page)
        buf = io.BytesIO()
        writer.write(buf)
        new_entry = save_upload(output_name, buf.getvalue(), mime='application/pdf')
        _log_history(new_entry['id'], 'pdf_merge', f'sources={upload_ids}')
        return {'success': True, 'new_upload_id': new_entry['id'], 'pages': len(writer.pages)}
    except Exception as e:
        return {'success': False, 'error': str(e)}


def pdf_page_count(upload_id: str) -> Optional[int]:
    p = upload_path(upload_id)
    if not p or p.suffix.lower() != '.pdf':
        return None
    pypdf = _require_pypdf()
    if pypdf:
        try:
            return len(pypdf.PdfReader(str(p)).pages)
        except Exception:
            pass
    try:
        import pdfplumber
        with pdfplumber.open(str(p)) as pdf:
            return len(pdf.pages)
    except Exception:
        return None


# ─── EKSPORTY ────────────────────────────────────────────────────
def export_md(upload_id: str) -> Optional[bytes]:
    u = get_upload(upload_id)
    if not u:
        return None
    m = u.get('metadane', {})
    parts = [
        f"# {m.get('nazwa_robocza') or u.get('oryg_nazwa', '—')}",
        '',
        f"**Plik źródłowy:** {u.get('oryg_nazwa', '—')}",
        f"**Upload ID:** {u.get('id', '—')}",
        f"**Data uploadu:** {u.get('uploaded_at', '—')}",
        f"**Kategoria:** {m.get('kategoria') or '—'}",
        f"**Organ / nadawca:** {m.get('organ') or '—'}",
        f"**Data dokumentu:** {m.get('data_dokumentu') or '—'}",
        f"**Sygnatura:** {m.get('sygnatura') or '—'}",
        f"**OCR — metoda:** {u.get('ocr_method') or '—'}",
        f"**OCR — stron:** {u.get('ocr_pages') or '—'}",
        '',
    ]
    if m.get('opis'):
        parts += ['## Opis', m['opis'], '']
    if u.get('ocr_text'):
        parts += ['## Treść OCR', '```', u['ocr_text'], '```', '']
    return ('\n'.join(parts)).encode('utf-8')


def export_docx(upload_id: str) -> Optional[bytes]:
    try:
        from docx_minimal import build_docx
    except Exception:
        return None
    u = get_upload(upload_id)
    if not u:
        return None
    m = u.get('metadane', {})
    blocks = [
        {'type': 'h1', 'text': m.get('nazwa_robocza') or u.get('oryg_nazwa', '—')},
        {'type': 'p_right', 'text': f"Plik: {u.get('oryg_nazwa', '—')} · ID: {u.get('id', '—')}"},
        {'type': 'spacer', 'text': ''},
        {'type': 'h2', 'text': 'Metadane dokumentu'},
        {'type': 'p', 'text': f"**Kategoria:** {m.get('kategoria') or '—'}"},
        {'type': 'p', 'text': f"**Organ / nadawca:** {m.get('organ') or '—'}"},
        {'type': 'p', 'text': f"**Data dokumentu:** {m.get('data_dokumentu') or '—'}"},
        {'type': 'p', 'text': f"**Sygnatura:** {m.get('sygnatura') or '—'}"},
        {'type': 'p', 'text': f"**OCR:** {u.get('ocr_method') or '—'} ({u.get('ocr_pages') or '?'} stron)"},
    ]
    if m.get('opis'):
        blocks.append({'type': 'h2', 'text': 'Opis'})
        blocks.append({'type': 'p', 'text': m['opis']})
    if u.get('ocr_text'):
        blocks.append({'type': 'h2', 'text': 'Treść OCR'})
        for para in u['ocr_text'].split('\n\n'):
            if para.strip():
                blocks.append({'type': 'p', 'text': para.strip()})
    return build_docx(blocks)


# ─── HOT-FOLDER WATCH — auto-import nowych plików z folderu Windows ──
import threading as _threading
import time as _time

HOTFOLDER_STATE = {
    'enabled': False,
    'path': '',
    'interval_sec': 10,
    'thread': None,
    'stop_flag': False,
    'seen_files': set(),       # nazwy plików już zaimportowane (po ponownym uruchomieniu serwera zaczyna od pustego)
    'last_imported': [],        # historia ostatnich N importów
    'errors': [],
    'auto_assign_case_id': '',  # opcjonalne: case_id do którego auto-przypisać każdy nowy plik
    'auto_ocr': False,          # opcjonalne: auto-OCR po imporcie (jeśli Tesseract dostępny)
    'vault_path': None,
    'sprawy_dir': None,
}


def _hotfolder_loop():
    """Wątek w tle skanujący folder co N sekund i auto-importujący nowe pliki."""
    while not HOTFOLDER_STATE['stop_flag']:
        try:
            path = HOTFOLDER_STATE['path']
            if path and os.path.isdir(path):
                for entry in os.scandir(path):
                    if not entry.is_file():
                        continue
                    name = entry.name
                    if name in HOTFOLDER_STATE['seen_files']:
                        continue
                    ext = os.path.splitext(name)[1].lower()
                    if ext not in VALID_EXT:
                        continue
                    # Sprawdź czy plik jest stabilny (nie jest właśnie zapisywany)
                    try:
                        size1 = entry.stat().st_size
                        _time.sleep(0.5)
                        size2 = os.path.getsize(entry.path)
                        if size1 != size2 or size1 == 0:
                            continue  # plik jeszcze rośnie — następna iteracja
                    except OSError:
                        continue
                    # Zapisz do repo
                    try:
                        with open(entry.path, 'rb') as f:
                            data = f.read()
                        upload = save_upload(name, data, mime='')
                        HOTFOLDER_STATE['seen_files'].add(name)
                        hist_entry = {
                            'name': name, 'upload_id': upload['id'],
                            'time': datetime.now(timezone.utc).isoformat(),
                        }
                        # Auto-OCR jeśli włączone
                        if HOTFOLDER_STATE.get('auto_ocr'):
                            try:
                                r = ocr_extract(upload['id'], 'pol+eng')
                                hist_entry['ocr'] = 'ok' if r.get('success') else 'fail'
                            except Exception:
                                hist_entry['ocr'] = 'error'
                        # Auto-przypisanie do sprawy jeśli włączone
                        auto_case = HOTFOLDER_STATE.get('auto_assign_case_id')
                        vault_p = HOTFOLDER_STATE.get('vault_path')
                        sprawy_d = HOTFOLDER_STATE.get('sprawy_dir')
                        if auto_case and vault_p and sprawy_d:
                            try:
                                r = assign_to_case(upload['id'], auto_case, vault_p, sprawy_d, keep_in_repo=False)
                                if r.get('success'):
                                    hist_entry['assigned_to'] = f"{r.get('folder', '?')} / {r.get('dokument_id', '?')}"
                                else:
                                    hist_entry['assign_error'] = r.get('error', '?')
                            except Exception as e:
                                hist_entry['assign_error'] = str(e)[:120]
                        HOTFOLDER_STATE['last_imported'].append(hist_entry)
                        # Trzymaj tylko ostatnich 50 wpisów historii
                        HOTFOLDER_STATE['last_imported'] = HOTFOLDER_STATE['last_imported'][-50:]
                    except Exception as e:
                        HOTFOLDER_STATE['errors'].append({
                            'name': name, 'error': str(e)[:200],
                            'time': datetime.now(timezone.utc).isoformat(),
                        })
                        HOTFOLDER_STATE['errors'] = HOTFOLDER_STATE['errors'][-20:]
        except Exception:
            pass
        # Sleep ze sprawdzaniem flagi stopu co 1s
        for _ in range(max(1, HOTFOLDER_STATE['interval_sec'])):
            if HOTFOLDER_STATE['stop_flag']:
                break
            _time.sleep(1)


def hotfolder_start(folder_path: str, interval_sec: int = 10,
                    auto_assign_case_id: str = '', auto_ocr: bool = False,
                    vault_path=None, sprawy_dir=None) -> dict:
    """Uruchamia hot-folder watch dla danego folderu.

    Opcje:
    - auto_assign_case_id: jeśli podane, każdy nowy plik automatycznie przypisany do tej sprawy
    - auto_ocr: jeśli True, każdy nowy plik dostaje OCR od razu (wymaga Tesseract)
    - vault_path + sprawy_dir: wymagane dla auto-przypisania
    """
    if HOTFOLDER_STATE['enabled']:
        hotfolder_stop()
    if not folder_path or not os.path.isdir(folder_path):
        return {'success': False, 'error': f'Folder nie istnieje: {folder_path}'}
    # Pre-fill seen_files istniejącymi plikami żeby nie importować historii za pierwszym razem
    HOTFOLDER_STATE['seen_files'] = set(
        f for f in os.listdir(folder_path) if os.path.isfile(os.path.join(folder_path, f))
    )
    HOTFOLDER_STATE['path'] = folder_path
    HOTFOLDER_STATE['interval_sec'] = max(3, int(interval_sec))
    HOTFOLDER_STATE['auto_assign_case_id'] = auto_assign_case_id or ''
    HOTFOLDER_STATE['auto_ocr'] = bool(auto_ocr)
    HOTFOLDER_STATE['vault_path'] = vault_path
    HOTFOLDER_STATE['sprawy_dir'] = sprawy_dir
    HOTFOLDER_STATE['stop_flag'] = False
    HOTFOLDER_STATE['enabled'] = True
    t = _threading.Thread(target=_hotfolder_loop, daemon=True, name='hotfolder_watch')
    t.start()
    HOTFOLDER_STATE['thread'] = t
    return {'success': True, 'path': folder_path, 'interval_sec': HOTFOLDER_STATE['interval_sec'],
            'baseline_files': len(HOTFOLDER_STATE['seen_files']),
            'auto_assign_case_id': auto_assign_case_id,
            'auto_ocr': bool(auto_ocr)}


def hotfolder_stop() -> dict:
    HOTFOLDER_STATE['stop_flag'] = True
    HOTFOLDER_STATE['enabled'] = False
    return {'success': True}


def hotfolder_status() -> dict:
    return {
        'enabled': HOTFOLDER_STATE['enabled'],
        'path': HOTFOLDER_STATE['path'],
        'interval_sec': HOTFOLDER_STATE['interval_sec'],
        'seen_count': len(HOTFOLDER_STATE['seen_files']),
        'last_imported': list(HOTFOLDER_STATE['last_imported'][-10:]),
        'errors': list(HOTFOLDER_STATE['errors'][-5:]),
    }


def export_registry_docx() -> Optional[bytes]:
    """Eksport REJESTRU repo skanera — lista wszystkich uploadów jako DOCX.

    Format: tytuł + tabelka z kolumnami (data, ID, nazwa, kategoria, organ, sygnatura,
    OCR status, przypisanie do sprawy). Może służyć jako rejestr kancelaryjny dokumentów
    przyjętych do obróbki w danym okresie.
    """
    try:
        from docx_minimal import build_docx
    except Exception:
        return None
    uploads = list_uploads()
    blocks = [
        {'type': 'h1', 'text': 'Rejestr repozytorium skanera'},
        {'type': 'p_right', 'text': f'Eksport: {datetime.now().strftime("%Y-%m-%d %H:%M")}'},
        {'type': 'p', 'text': f'**Łącznie dokumentów w repo:** {len(uploads)}'},
        {'type': 'spacer', 'text': ''},
    ]
    # Statystyki
    done = sum(1 for u in uploads if u.get('ocr_status') == 'done')
    assigned = sum(1 for u in uploads if u.get('przypisanie'))
    blocks.append({'type': 'p', 'text': f'**OCR gotowy:** {done}/{len(uploads)} · **Przypisane do spraw:** {assigned}/{len(uploads)}'})
    blocks.append({'type': 'spacer', 'text': ''})

    if not uploads:
        blocks.append({'type': 'p', 'text': '_Repozytorium puste._'})
        return build_docx(blocks)

    # Sortowanie: najnowsze na górze
    uploads_sorted = sorted(uploads, key=lambda u: u.get('uploaded_at', ''), reverse=True)

    blocks.append({'type': 'h2', 'text': 'Lista dokumentów'})
    for i, u in enumerate(uploads_sorted, 1):
        m = u.get('metadane', {})
        nazwa = m.get('nazwa_robocza') or u.get('oryg_nazwa', '—')
        ocr_lab = {'done': 'OCR ✓', 'pending': 'oczekuje', 'manual_required': 'wklej ręcznie', 'failed': 'błąd'}.get(u.get('ocr_status'), '—')
        przyp = u.get('przypisanie')
        przyp_lab = f"sprawa: {przyp.get('folder', '—')} ({przyp.get('dokument_id', '—')})" if przyp else '— nieprzypisany —'
        dt = (u.get('uploaded_at', '') or '').replace('T', ' ').split('.')[0][:16]

        blocks.append({'type': 'h3', 'text': f'{i}. {nazwa}'})
        blocks.append({'type': 'p_indent', 'text': f'**ID:** {u.get("id", "—")}'})
        blocks.append({'type': 'p_indent', 'text': f'**Data uploadu:** {dt}'})
        blocks.append({'type': 'p_indent', 'text': f'**Plik źródłowy:** {u.get("oryg_nazwa", "—")} ({u.get("rozmiar_kb", 0)} KB, {u.get("ext", "—")})'})
        blocks.append({'type': 'p_indent', 'text': f'**Kategoria:** {m.get("kategoria") or "—"}'})
        if m.get('organ'):
            blocks.append({'type': 'p_indent', 'text': f'**Organ:** {m["organ"]}'})
        if m.get('sygnatura'):
            blocks.append({'type': 'p_indent', 'text': f'**Sygnatura:** {m["sygnatura"]}'})
        if m.get('data_dokumentu'):
            blocks.append({'type': 'p_indent', 'text': f'**Data dokumentu:** {m["data_dokumentu"]}'})
        blocks.append({'type': 'p_indent', 'text': f'**OCR:** {ocr_lab} ({u.get("ocr_method") or "—"})'})
        blocks.append({'type': 'p_indent', 'text': f'**Przypisanie:** {przyp_lab}'})
        if m.get('opis'):
            blocks.append({'type': 'p_indent', 'text': f'**Opis:** {m["opis"]}'})
        blocks.append({'type': 'spacer', 'text': ''})
    return build_docx(blocks)


def export_upload_zip(upload_id: str) -> Optional[bytes]:
    """Eksport ZIP zawierający wszystko o uploadzie:
    - oryginalny plik
    - OCR jako .txt
    - metadane.json
    - eksport docx (z metadanymi + OCR)
    - eksport markdown
    """
    u = get_upload(upload_id)
    if not u:
        return None
    src = upload_path(upload_id)
    if not src:
        return None
    import zipfile, io as _io, json as _json
    buf = _io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        # 1. Oryginalny plik
        z.writestr(f'oryginal/{u.get("oryg_nazwa", src.name)}', src.read_bytes())
        # 2. OCR text
        ocr_text = u.get('ocr_text', '') or ''
        if ocr_text:
            z.writestr('ocr.txt', ocr_text)
        # 3. Metadane JSON
        z.writestr('metadane.json', _json.dumps(u, ensure_ascii=False, indent=2))
        # 4. DOCX (z metadanymi)
        try:
            docx_data = export_docx(upload_id)
            if docx_data:
                z.writestr('export.docx', docx_data)
        except Exception:
            pass
        # 5. Markdown
        try:
            md_data = export_md(upload_id)
            if md_data:
                z.writestr('export.md', md_data)
        except Exception:
            pass
        # 6. README
        m = u.get('metadane', {})
        readme = f"""DANACO Hub — Eksport ZIP uploadu skanera

ID: {u.get('id')}
Data uploadu: {u.get('uploaded_at', '—')}
Plik źródłowy: {u.get('oryg_nazwa', '—')}

Metadane:
- Nazwa robocza: {m.get('nazwa_robocza') or '—'}
- Kategoria: {m.get('kategoria') or '—'}
- Organ: {m.get('organ') or '—'}
- Sygnatura: {m.get('sygnatura') or '—'}
- Data dokumentu: {m.get('data_dokumentu') or '—'}

OCR: {u.get('ocr_method') or 'brak'} ({u.get('ocr_pages') or 0} stron)

Zawartość paczki:
- oryginal/  — oryginalny plik (PDF/JPG/...)
- ocr.txt    — surowy tekst OCR
- metadane.json — pełen rekord z bazy
- export.docx — sformatowany DOCX z metadanymi i OCR
- export.md  — wersja Markdown
"""
        z.writestr('README.txt', readme)
    return buf.getvalue()


def export_pdf_searchable(upload_id: str, lang: str = 'pol+eng') -> Optional[bytes]:
    """Generuje PDF z osadzoną warstwą tekstową OCR (searchable PDF).

    Wykorzystuje Tesseract w trybie -c pdf, który tworzy PDF z niewidoczną warstwą
    tekstu nakładaną na obraz strony. Pozwala wyszukiwać Ctrl+F w treści.

    Działa dla:
    - Obrazów (JPG/PNG/TIFF/BMP) — Tesseract na obrazie → PDF
    - PDF — wcześniej renderujemy każdą stronę PDF→obraz przez pdfplumber,
      potem każda strona obraz→searchable PDF, finalnie łączymy w jeden PDF
    """
    u = get_upload(upload_id)
    if not u:
        return None
    p = upload_path(upload_id)
    if not p or not p.exists():
        return None
    caps = detect_capabilities()
    if not caps['pytesseract'] or not caps['tesseract_cli']:
        return None
    ext = p.suffix.lower()

    _ensure_pytesseract_configured()
    try:
        import pytesseract
        from PIL import Image
    except Exception:
        return None
    import io as _io
    import tempfile

    try:
        # ── Path 1: pojedynczy obraz → searchable PDF ──
        if ext in ('.jpg', '.jpeg', '.png', '.bmp', '.tif', '.tiff', '.webp'):
            img = Image.open(str(p))
            if img.mode in ('RGBA', 'P'):
                img = img.convert('RGB')
            # pytesseract.image_to_pdf_or_hocr zwraca PDF bytes z warstwą OCR
            pdf_bytes = pytesseract.image_to_pdf_or_hocr(img, extension='pdf', lang=lang)
            return pdf_bytes

        # ── Path 2: PDF → render stron → OCR per strona → łączymy ──
        if ext == '.pdf':
            try:
                import pdfplumber
            except Exception:
                return None
            try:
                import pypdf
            except Exception:
                pypdf = None
            page_pdfs = []
            with pdfplumber.open(str(p)) as pdf:
                for page in pdf.pages:
                    pil = page.to_image(resolution=300).original
                    if pil.mode in ('RGBA', 'P'):
                        pil = pil.convert('RGB')
                    page_pdf = pytesseract.image_to_pdf_or_hocr(pil, extension='pdf', lang=lang)
                    page_pdfs.append(page_pdf)
            if not page_pdfs:
                return None
            if len(page_pdfs) == 1:
                return page_pdfs[0]
            if pypdf:
                writer = pypdf.PdfWriter()
                for pb in page_pdfs:
                    reader = pypdf.PdfReader(_io.BytesIO(pb))
                    for pg in reader.pages:
                        writer.add_page(pg)
                out = _io.BytesIO()
                writer.write(out)
                return out.getvalue()
            # Fallback bez pypdf: zwracamy tylko pierwszą stronę
            return page_pdfs[0]
        return None
    except Exception as e:
        print(f'[export_pdf_searchable] błąd: {e}')
        return None


def export_pdf(upload_id: str, with_metadata_cover: bool = False) -> Optional[bytes]:
    """Eksport dokumentu do PDF — działa dla każdego typu źródła.

    Strategia per typ pliku:
    - Obraz (JPG/PNG/TIFF/BMP/WEBP) → Pillow `save("PDF")` z osadzeniem obrazu jako strony.
      Jeśli jest OCR tekst, optionalnie dodaje stronę tytułową z metadanymi i tekstem
      (jako tekstowy nagłówek przed obrazem).
    - PDF → kopiuje oryginał. Jeśli `with_metadata_cover=True` — dorzuca stronę tytułową
      z metadanymi i OCR przed oryginałem (przez pypdf).
    - Inne (DOCX, MD, TXT) → generuje prosty PDF z metadanymi i ewentualnym tekstem.

    Zwraca bytes PDFa lub None.
    """
    u = get_upload(upload_id)
    if not u:
        return None
    p = upload_path(upload_id)
    if not p or not p.exists():
        return None
    m = u.get('metadane', {})
    ext = p.suffix.lower()

    try:
        from PIL import Image
    except Exception:
        return None
    import io as _io

    # ── Helper: strona tytułowa z metadanymi jako obraz PIL ──
    def _build_cover_image() -> Optional[object]:
        """Generuje stronę tytułową A4 (jako obraz PIL) z metadanymi + nagłówkiem OCR."""
        try:
            from PIL import Image, ImageDraw, ImageFont
            # A4 w 150 DPI = 1240 x 1754 px (jakość czytelna)
            W, H = 1240, 1754
            cover = Image.new('RGB', (W, H), 'white')
            d = ImageDraw.Draw(cover)
            # Próba pobrania czcionek systemowych
            try:
                f_h1 = ImageFont.truetype('arial.ttf', 38)
                f_h2 = ImageFont.truetype('arial.ttf', 22)
                f_meta = ImageFont.truetype('arial.ttf', 18)
                f_body = ImageFont.truetype('arial.ttf', 16)
            except Exception:
                f_h1 = f_h2 = f_meta = f_body = ImageFont.load_default()

            y = 80
            d.text((100, y), m.get('nazwa_robocza') or u.get('oryg_nazwa', '—'), fill='black', font=f_h1)
            y += 60
            d.line([(100, y), (W - 100, y)], fill=(180, 150, 80), width=2)
            y += 30

            d.text((100, y), 'Metadane dokumentu', fill='black', font=f_h2)
            y += 38
            meta_lines = [
                f"Plik źródłowy: {u.get('oryg_nazwa', '—')}",
                f"ID upload: {u.get('id', '—')}",
                f"Kategoria: {m.get('kategoria') or '—'}",
                f"Organ / nadawca: {m.get('organ') or '—'}",
                f"Data dokumentu: {m.get('data_dokumentu') or '—'}",
                f"Sygnatura na piśmie: {m.get('sygnatura') or '—'}",
                f"OCR — metoda: {u.get('ocr_method') or '—'} (stron: {u.get('ocr_pages') or '?'})",
                f"Eksport: {datetime.now().strftime('%Y-%m-%d %H:%M')}",
            ]
            for line in meta_lines:
                d.text((120, y), line, fill='black', font=f_meta)
                y += 28
            y += 16
            if m.get('opis'):
                d.text((100, y), 'Opis operatora', fill='black', font=f_h2)
                y += 32
                # Zawijanie linii — bardzo proste
                opis = m['opis']
                max_w = W - 200
                line = ''
                for word in opis.split():
                    test = (line + ' ' + word).strip()
                    bbox = d.textbbox((0, 0), test, font=f_body)
                    if bbox[2] - bbox[0] > max_w:
                        d.text((120, y), line, fill='black', font=f_body); y += 24
                        line = word
                    else:
                        line = test
                if line:
                    d.text((120, y), line, fill='black', font=f_body); y += 24
                y += 12
            if u.get('ocr_text'):
                d.text((100, y), 'Treść OCR (pełna w warstwie tekstowej PDF)', fill='black', font=f_h2)
                y += 30
                d.text((120, y), '(podgląd pierwszych linii)', fill=(120, 120, 120), font=f_body)
                y += 24
                preview = u['ocr_text'].strip().split('\n')[:15]
                for ln in preview:
                    if y > H - 100:
                        break
                    d.text((120, y), ln[:120], fill=(60, 60, 60), font=f_body)
                    y += 22
            return cover
        except Exception:
            return None

    # ── Path 1: Obraz → PDF ──
    if ext in ('.jpg', '.jpeg', '.png', '.bmp', '.tif', '.tiff', '.webp'):
        try:
            img = Image.open(str(p))
            if img.mode in ('RGBA', 'P'):
                img = img.convert('RGB')
            buf = _io.BytesIO()
            if with_metadata_cover:
                cover = _build_cover_image()
                if cover:
                    cover.save(buf, 'PDF', resolution=150, save_all=True, append_images=[img])
                else:
                    img.save(buf, 'PDF', resolution=300)
            else:
                img.save(buf, 'PDF', resolution=300)
            return buf.getvalue()
        except Exception:
            return None

    # ── Path 2: PDF → PDF ──
    if ext == '.pdf':
        if not with_metadata_cover:
            # Po prostu kopia oryginału
            return p.read_bytes()
        # Z dodatkową stroną tytułową — wymaga pypdf
        try:
            import pypdf
        except Exception:
            return p.read_bytes()  # fallback: oryginał bez cover
        try:
            cover = _build_cover_image()
            if not cover:
                return p.read_bytes()
            cover_buf = _io.BytesIO()
            cover.save(cover_buf, 'PDF', resolution=150)
            cover_buf.seek(0)

            writer = pypdf.PdfWriter()
            cover_reader = pypdf.PdfReader(cover_buf)
            for pg in cover_reader.pages:
                writer.add_page(pg)
            orig_reader = pypdf.PdfReader(str(p))
            for pg in orig_reader.pages:
                writer.add_page(pg)
            out_buf = _io.BytesIO()
            writer.write(out_buf)
            return out_buf.getvalue()
        except Exception:
            return p.read_bytes()

    # ── Path 3: inny typ (txt/docx/md) → PDF z metadanymi + treścią OCR ──
    try:
        cover = _build_cover_image()
        if cover:
            buf = _io.BytesIO()
            cover.save(buf, 'PDF', resolution=150)
            return buf.getvalue()
    except Exception:
        pass
    return None


# ─── PRZYPISANIE DO SPRAWY ───────────────────────────────────────
def _read_vault(vault_path: Path) -> dict:
    if not vault_path.exists():
        return {'_meta': {}, 'cases': []}
    return json.loads(vault_path.read_text(encoding='utf-8'))


def _write_vault(vault_path: Path, data: dict):
    tmp = vault_path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    tmp.replace(vault_path)


def assign_to_case(upload_id: str, case_id: str, vault_path: Path, sprawy_dir: Path,
                   override_filename: str = '', keep_in_repo: bool = False) -> dict:
    """Kopiuje plik z repo do folderu sprawy i dopisuje wpis do vault.cases[].dokumenty[]."""
    u = get_upload(upload_id)
    if not u:
        return {'success': False, 'error': 'Upload nie znaleziony'}
    src = upload_path(upload_id)
    if not src or not src.exists():
        return {'success': False, 'error': 'Plik źródłowy nie istnieje'}

    vault = _read_vault(vault_path)
    case = None
    for c in vault.get('cases', []):
        if c.get('id') == case_id or c.get('folder') == case_id:
            case = c
            break
    if not case:
        return {'success': False, 'error': f'Sprawa nie znaleziona: {case_id}'}

    case_folder = sprawy_dir / case['folder']
    case_folder.mkdir(parents=True, exist_ok=True)

    target_name = override_filename or u.get('oryg_nazwa') or src.name
    target_name = re.sub(r'[^A-Za-z0-9._\- ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+', '_', target_name)
    target = case_folder / target_name
    # unikalna nazwa jeśli istnieje
    if target.exists():
        stem, ext = target.stem, target.suffix
        n = 2
        while (case_folder / f'{stem} ({n}){ext}').exists():
            n += 1
        target = case_folder / f'{stem} ({n}){ext}'

    if keep_in_repo:
        shutil.copy2(src, target)
    else:
        shutil.move(str(src), str(target))

    # Dopisanie do vault.cases[].dokumenty[]
    docs = case.setdefault('dokumenty', [])
    # FIX: nowe ID = max(istniejących)+1, NIE len(docs)+1.
    # Bez tego: gdy w numeracji jest dziura (np. brak D-01) — len+1 trafia w już zajęty numer
    # → dwa różne pliki dostają to samo D-NN → kliknięcie podglądu pokazuje niewłaściwy plik.
    used_ids = set()
    max_n = 0
    for d in docs:
        did = d.get('id') or ''
        used_ids.add(did)
        if did.startswith('D-'):
            try:
                k = int(did[2:])
                if k > max_n: max_n = k
            except Exception:
                pass
    nxt = max_n + 1
    new_doc_id = f'D-{nxt:02d}'
    while new_doc_id in used_ids:
        nxt += 1
        new_doc_id = f'D-{nxt:02d}'
    m = u.get('metadane', {})
    stat = target.stat()
    new_doc = {
        'id': new_doc_id,
        'nazwa': target.name,
        'sciezka_wzgledna': target.name,
        'rozmiar_kb': round(stat.st_size / 1024, 1),
        'data_modyfikacji': datetime.fromtimestamp(stat.st_mtime).strftime('%Y-%m-%d'),
        'ext': target.suffix.lower(),
        'cat': m.get('kategoria') or 'wlasne',
        'kluczowy': bool(m.get('kluczowy')),
        'streszczenie': (m.get('opis') or '')[:500],
        'org': m.get('organ') or '',
        'karty': '',
        'data_dokumentu': m.get('data_dokumentu') or '',
        'sygnatura_dok': m.get('sygnatura') or '',
        'ocr_method': u.get('ocr_method') or '',
        'ocr_text': u.get('ocr_text', '') or '',   # PRZENIEŚ pełny tekst OCR do sprawy
        'ocr_pages': u.get('ocr_pages'),
        'zrodlo': 'skaner',
        '_skaner_upload_id': upload_id,
        '_skaner_oryg_nazwa': u.get('oryg_nazwa', ''),  # ślad oryginalnej nazwy
    }
    docs.append(new_doc)
    # Przenieś też sesje Claude które były logowane na uploadzie zanim trafił do sprawy
    upload_sessions = u.get('sesje_claude', [])
    if upload_sessions:
        case_sessions = case.setdefault('sesje_claude', [])
        for s in upload_sessions:
            # Dodaj kontekst skanu
            sess = dict(s)
            sess['_from_skaner'] = upload_id
            sess['_dokument_id'] = new_doc_id
            case_sessions.append(sess)
    case['liczba_dokumentow'] = len(docs)
    case['ostatnia_czynnosc'] = datetime.now().strftime('%Y-%m-%d')
    # Auto-dopis do dziennika sprawy: "Dodano dokument przez skaner"
    dz = case.setdefault('dziennik', [])
    dz.append({
        'id': f'DZ-{len(dz) + 1:03d}',
        'data': datetime.now().strftime('%Y-%m-%d'),
        'typ': 'pismo_odebrane' if m.get('kategoria') == 'sad' else 'inne',
        'opis': f"Wczytano dokument: {target.name}",
        'dokument_id': new_doc_id,
        '_created_at': datetime.now(timezone.utc).isoformat(),
    })
    _write_vault(vault_path, vault)

    # Update upload meta — zaznacz jako przypisany
    update_meta(upload_id, {
        'przypisanie': {
            'sprawa_id': case_id,
            'folder': case['folder'],
            'dokument_id': new_doc_id,
            'data': datetime.now(timezone.utc).isoformat(),
        }
    })
    if not keep_in_repo:
        # Usuń wpis z indeksu repo (plik już przeniesiony)
        with INDEX_LOCK:
            idx = _load_index()
            idx['uploads'] = [x for x in idx['uploads'] if x['id'] != upload_id]
            _save_index(idx)
    _log_history(upload_id, 'assigned_to_case', f'{case_id}/{new_doc_id}')
    return {
        'success': True,
        'case_id': case_id,
        'folder': case['folder'],
        'dokument_id': new_doc_id,
        'target_file': str(target.relative_to(sprawy_dir)),
    }


def create_new_case(upload_id: str, klient: str, sygnatura: str = '',
                    rodzaj: str = '', sad: str = '',
                    vault_path: Path = None, sprawy_dir: Path = None) -> dict:
    """Tworzy NOWY folder sprawy w katalogu spraw + dodaje upload jako pierwszy dokument."""
    if not vault_path or not sprawy_dir:
        return {'success': False, 'error': 'Brak ścieżek vault/sprawy_dir'}
    u = get_upload(upload_id)
    if not u:
        return {'success': False, 'error': 'Upload nie znaleziony'}
    # Buduj nazwę folderu wg konwencji: "<Klient> - <sygnatura> - <rodzaj>"
    segs = [klient.strip()]
    if sygnatura.strip():
        segs.append(sygnatura.strip().replace('/', '_'))
    if rodzaj.strip():
        segs.append(rodzaj.strip())
    folder_name = ' - '.join(segs)
    folder_name = re.sub(r'[^A-Za-z0-9._\- ąćęłńóśźżĄĆĘŁŃÓŚŹŻ()]+', ' ', folder_name)[:140]
    folder_name = re.sub(r'\s+', ' ', folder_name).strip()
    sprawy_dir.mkdir(parents=True, exist_ok=True)
    case_folder = sprawy_dir / folder_name
    if case_folder.exists():
        return {'success': False, 'error': f'Folder już istnieje: {folder_name}'}
    case_folder.mkdir(parents=True)

    # Dodaj minimalny wpis do vault
    vault = _read_vault(vault_path)
    case_id = re.sub(r'[^a-zA-Z0-9_]+', '_', folder_name)[:60]
    new_case = {
        'id': case_id,
        'folder': folder_name,
        'klient': klient,
        'sygnatura': sygnatura or '— do uzupełnienia',
        'rodzaj': rodzaj or 'Inna',
        'sad': sad or '— do uzupełnienia',
        'rola': 'powód',
        'rezim': '—',
        'etap': '—',
        'status': 'active',
        'liczba_dokumentow': 0,
        'ostatnia_czynnosc': datetime.now().strftime('%Y-%m-%d'),
        'dokumenty': [],
        'klient_dane': {'typ': 'osoba', 'imie': '', 'nazwisko': '', 'firma': '', 'pesel': '', 'nip': '', 'adres': '', 'kod_pocztowy': '', 'miasto': '', 'edoreczenia': '', 'notatka': ''},
        'sprawa_dane': {'wydzial': '', 'sedzia': '', 'pelnomocnik_przeciw': '', 'wps': '', 'data_wszczecia': '', 'data_zakonczenia': '', 'status_sprawy': 'aktywna', 'rezultat': ''},
        'stan_faktyczny': [], 'zarzuty': [], 'strategia': [], 'ryzyka': [],
        'terminy': [], 'korespondencja': [], 'pisma': [], 'sesje_claude': [],
        'orzecznictwo': [], 'notatki_sprawy': [], 'dziennik': [], 'todo': [],
        '_utworzono_przez_skaner': datetime.now(timezone.utc).isoformat(),
    }
    vault.setdefault('cases', []).append(new_case)
    _write_vault(vault_path, vault)

    # Teraz dopisz upload do tej sprawy
    return assign_to_case(upload_id, case_id, vault_path, sprawy_dir, keep_in_repo=False)


# ─── BUDOWA PROMPTU DO CLAUDE.AI (wg silnika danaco-core-crs) ────
def _load_vault_case(case_id: str) -> Optional[dict]:
    """Helper — wczytaj sprawę z vault.json po jej id/folder."""
    # Ten sam plik co VAULT serwera Huba (dane Huba, nie katalog wydania): po zapisie
    # atomowym podmontowana kopia w katalogu wydania wskazywałaby stary i-węzeł.
    vault_path = Path(os.environ.get('DANACO_VAULT', '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/app/vault.json'))
    if not vault_path.exists():
        return None
    try:
        v = json.loads(vault_path.read_text(encoding='utf-8'))
        for c in v.get('cases', []):
            if c.get('id') == case_id or c.get('folder') == case_id:
                return c
    except Exception:
        return None
    return None


def build_claude_prompt(upload_id: str, dolacz_komparycje: bool = True) -> str:
    """Buduje strukturyzowany prompt dla Claude.ai do analizy zeskanowanego pisma.

    Jeśli upload jest przypisany do sprawy, automatycznie dołącza kontekst sprawy
    (sygnatura, strony, etap procesowy, dotychczasowe zarzuty, ostatnie wpisy
    dziennika). Bez tego Claude analizuje dokument w izolacji.
    """
    u = get_upload(upload_id)
    if not u:
        return ''
    m = u.get('metadane', {})
    nazwa = m.get('nazwa_robocza') or u.get('oryg_nazwa', '—')
    naglowek = f"# ANALIZA DOKUMENTU — {nazwa}\n\n"
    meta = (
        f"**Plik:** {u.get('oryg_nazwa', '—')}\n"
        f"**Kategoria:** {m.get('kategoria') or '—'}\n"
        f"**Organ / nadawca:** {m.get('organ') or '—'}\n"
        f"**Data dokumentu:** {m.get('data_dokumentu') or '—'}\n"
        f"**Sygnatura widoczna na piśmie:** {m.get('sygnatura') or '—'}\n"
        f"**OCR — metoda:** {u.get('ocr_method') or '—'}\n\n"
    )
    if m.get('opis'):
        meta += f"**Opis operatora:** {m['opis']}\n\n"

    # ── KONTEKST SPRAWY (jeśli upload przypisany) ─────
    kontekst_sprawy = ''
    przyp = u.get('przypisanie')
    if przyp and przyp.get('sprawa_id'):
        case = _load_vault_case(przyp['sprawa_id'])
        if case:
            kd = case.get('klient_dane', {}) or {}
            sd = case.get('sprawa_dane', {}) or {}
            kontekst_sprawy = (
                f"## KONTEKST SPRAWY (do której dokument jest przypisany)\n\n"
                f"**Sygnatura sprawy:** {case.get('sygnatura', '—')}\n"
                f"**Sąd / Organ:** {case.get('sad', '—')}\n"
                f"**Wydział:** {sd.get('wydzial', '—')}\n"
                f"**Rodzaj:** {case.get('rodzaj', '—')} ({case.get('rezim', '—')})\n"
                f"**Rola klienta:** {case.get('rola', '—')}\n"
                f"**Strona przeciwna:** {case.get('strona_przeciw', '—')}\n"
                f"**Etap procesowy:** {case.get('etap', '—')}\n"
                f"**WPS:** {sd.get('wps', 'n/d')}\n"
            )
            # Dotychczasowe zarzuty
            zarz = case.get('zarzuty', [])
            if zarz:
                kontekst_sprawy += f"\n**Dotychczasowe zarzuty ({len(zarz)}):**\n"
                for z in zarz[:5]:
                    kontekst_sprawy += f"- {z.get('nr', '?')}. {z.get('podstawa', '')} — {z.get('tresc', '')[:120]}\n"
            # Ostatnie wpisy dziennika
            dz = case.get('dziennik', [])
            if dz:
                kontekst_sprawy += f"\n**Ostatnie czynności w sprawie (z dziennika):**\n"
                ostatnie = sorted(dz, key=lambda x: x.get('data', ''), reverse=True)[:5]
                for d in ostatnie:
                    kontekst_sprawy += f"- {d.get('data', '—')} | {d.get('typ', '—')}: {d.get('opis', '')[:100]}\n"
            # Aktualne terminy
            ter = case.get('terminy', [])
            if ter:
                from datetime import date
                today_str = date.today().isoformat()
                przyszle = [t for t in ter if t.get('data', '9999') >= today_str][:5]
                if przyszle:
                    kontekst_sprawy += f"\n**Najbliższe terminy:**\n"
                    for t in przyszle:
                        kontekst_sprawy += f"- {t.get('data', '—')} | {t.get('rodzaj', t.get('typ', '—'))}: {t.get('opis', t.get('label', ''))[:100]}\n"
            kontekst_sprawy += "\n"

    tresc = ''
    if u.get('ocr_text'):
        tresc = "## TREŚĆ DOKUMENTU (po OCR)\n\n" + u['ocr_text'].strip() + "\n\n"

    protokol = """---

## PROTOKÓŁ ODPOWIEDZI (OBOWIĄZKOWY)

Aplikacja kancelaryjna automatycznie sparsuje Twoją odpowiedź. Odpowiedz w formacie markdown
z sekcjami `## NAZWA_SEKCJI` (wielkie litery, podkreślenia zamiast spacji).

**Oczekiwane sekcje dla analizy zeskanowanego dokumentu:**

## KLASYFIKACJA
- Rodzaj pisma (np. postanowienie / wezwanie / odpowiedź pozwanego / opinia biegłego / wyrok)
- Nadawca (sąd / strona przeciwna / organ)
- Adresat
- Sygnatura (jeśli widoczna)
- Data sporządzenia
- Data doręczenia (jeśli ustalona)

## STRESZCZENIE
Zwięzłe streszczenie treści (max 5 zdań). Co dokument robi / co stwierdza / czego żąda.

## WYWOLANE_TERMINY
Lista terminów uruchamianych przez ten dokument:
- YYYY-MM-DD | rodzaj_terminu | opis | podstawa prawna

Jeśli to doręczenie wyroku z uzasadnieniem, rozpoznaj typ pisma do złożenia i policz termin
(np. apelacja KPK 14 dni, KPC 14 dni, skarga WSA 30 dni). Uwzględnij art. 165 § 1 KPC /
art. 122 § 5 KPK / art. 83 PPSA (przesunięcie na pierwszy dzień roboczy).

## WPIS_DO_DZIENNIKA
- data | typ | opis
Jednym wpisem opisz to zdarzenie procesowe.

## REKOMENDOWANE_DZIALANIA
- Lista kroków: co teraz zrobić (np. sporządzić apelację, złożyć wniosek o uzupełnienie opinii,
  wnieść zażalenie). Każdy punkt: krótki tytuł + deadline + priorytet (wysoki/średni/niski).

## RYZYKA
- [poziom: wysokie|średnie|niskie] opis ryzyka procesowego wynikającego z tego dokumentu

## ARGUMENTY_OBRONY
- Argumenty wynikające z tego dokumentu (atak na uzasadnienie, sprzeczności z innymi
  pismami, błędy proceduralne, niedostateczne udowodnienie tez przeciwnika).

## ORZECZNICTWO
- SYGNATURA | sąd | data | teza  (linia orzecznicza relewantna do tego pisma)

**Nie używaj** `# H1` ani innych pomocniczych nagłówków — tylko `## H2` dla głównych sekcji.
Bądź konkretny — cytuj fragmenty pisma jeśli to istotne.
"""
    return naglowek + meta + kontekst_sprawy + tresc + protokol


# ─── SMOKE TEST ──────────────────────────────────────────────────
if __name__ == '__main__':
    caps = detect_capabilities()
    print('Capabilities:')
    for k, v in caps.items():
        print(f'  {k}: {v}')
    print('\nHints:')
    for h in install_hints():
        print(f'  • {h["opis"]} — {h["komenda"]}')
