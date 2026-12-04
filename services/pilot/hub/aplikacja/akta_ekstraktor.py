#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO HUB — Ekstraktor treści akt sprawy do plain text/markdown.

KLUCZOWE dla wywołań Claude.ai z silnikiem danaco-core-crs:
Claude potrzebuje TREŚCI dokumentów (nie tylko metadanych), żeby uczciwie
wykonać Agent-1 (Mapa sprawy) i podać pinpointy `k.NN`.

Strategie ekstrakcji:
  - DOCX  → python-docx; zachowanie kolejności paragraphs+tables (XML order),
            nagłówki sekcji jako H2/H3, tabele jako markdown, page breaks → k.NN
  - PDF   → pdfplumber (preferowane, lepsza jakość) z fallback'iem na pypdf;
            per strona z markerem `--- k. NN ---`; wykrywanie skanów (pusty tekst)
  - TXT/MD→ raw read
  - OCR   → fallback dla skanów PDF bez warstwy tekstowej: pdf2image (poppler)
            → pytesseract (wymaga Tesseract w PATH; lang=pol+eng)

Każdy dokument zwraca dict:
  {
    'tekst':      str,         # zekstraktowany text/markdown
    'status':     str,         # 'ok' | 'ok_uciety' | 'pusty' | 'skan_brak_ocr' | 'brak_modulu_X' | 'blad_X'
    'liczba_kart':int,         # ile "stron" / page breaks
    'znakow':     int,
    'metoda':     str,         # 'python-docx' | 'pdfplumber' | 'pypdf' | 'tesseract'
    'uwagi':      list[str],   # ostrzeżenia (np. 'PDF prawdopodobnie skan — brak warstwy tekstowej')
  }
"""
from __future__ import annotations
from pathlib import Path
import re

# ─── Lazy imports ────────────────────────────────────────────────
try:
    import docx as _docx
    from docx.oxml.ns import qn as _qn
    _HAS_DOCX = True
except ImportError:
    _docx = None
    _qn = None
    _HAS_DOCX = False

try:
    import pdfplumber as _pdfplumber
    _HAS_PDFPLUMBER = True
except ImportError:
    _pdfplumber = None
    _HAS_PDFPLUMBER = False

try:
    import pypdf as _pypdf
    _HAS_PYPDF = True
except ImportError:
    _pypdf = None
    _HAS_PYPDF = False

try:
    import pytesseract as _pytesseract
    _HAS_PYTESSERACT = True
except ImportError:
    _pytesseract = None
    _HAS_PYTESSERACT = False

try:
    from PIL import Image as _PILImage
    _HAS_PIL = True
except ImportError:
    _PILImage = None
    _HAS_PIL = False

try:
    from pdf2image import convert_from_path as _pdf2image_convert
    _HAS_PDF2IMAGE = True
except ImportError:
    _pdf2image_convert = None
    _HAS_PDF2IMAGE = False


def _extract_docx_table_md(table) -> str:
    """Zamień docx Table na markdown table."""
    rows = []
    for row in table.rows:
        cells = []
        for cell in row.cells:
            txt = ' '.join((p.text or '').strip() for p in cell.paragraphs if p.text)
            txt = re.sub(r'\s+', ' ', txt).strip()
            cells.append(txt.replace('|', '\\|') or '—')
        rows.append('| ' + ' | '.join(cells) + ' |')
    if not rows:
        return ''
    # Dodaj separator po pierwszym rzędzie (markdown table format)
    if len(rows) >= 1:
        n_cols = rows[0].count('|') - 1
        sep = '| ' + ' | '.join(['---'] * n_cols) + ' |'
        rows.insert(1, sep)
    return '\n'.join(rows)


def extract_docx(fp: Path, max_chars: int = 200000) -> dict:
    """
    Ekstrakcja DOCX z zachowaniem struktury (paragraphs + tables w kolejności XML),
    nagłówków sekcji jako markdown H2/H3, page breaks jako markery `--- k. N ---`.
    """
    out = {'tekst':'', 'status':'pusty', 'liczba_kart':1, 'znakow':0,
           'metoda':'python-docx', 'uwagi':[]}
    if not _HAS_DOCX:
        out['status'] = 'brak_modulu_python-docx'
        out['uwagi'].append('Zainstaluj: pip install python-docx')
        return out
    try:
        doc = _docx.Document(str(fp))
    except Exception as e:
        out['status'] = f'blad_otwarcia:{type(e).__name__}'
        out['uwagi'].append(str(e)[:200])
        return out

    parts = ['--- k. 1 ---']
    karta = 1
    total = 0
    body = doc.element.body  # <w:body> — iteruj children w oryginalnej kolejności

    def _para_text_with_breaks(p):
        """Zwraca tekst paragrafu + wykrywa page break w runach."""
        nonlocal karta, parts, total
        # Wykryj page break w paragrafie
        has_pb = False
        for run in p.runs:
            for br in run.element.iter(_qn('w:br')):
                if br.get(_qn('w:type')) == 'page':
                    has_pb = True
                    break
            if has_pb:
                break
        # Styl — nagłówek?
        style = (p.style.name if p.style and p.style.name else '') or ''
        text = (p.text or '').strip()
        if not text:
            return False
        # Mapowanie stylów na markdown
        if 'Heading 1' in style or style.startswith('H1'):
            line = f'\n## {text}\n'
        elif 'Heading 2' in style or style.startswith('H2'):
            line = f'\n### {text}\n'
        elif 'Heading 3' in style or 'Heading 4' in style:
            line = f'\n#### {text}\n'
        elif 'Title' in style:
            line = f'\n# {text}\n'
        elif 'List' in style or 'Bullet' in style:
            line = f'- {text}'
        else:
            line = text
        parts.append(line)
        total += len(line) + 1
        if has_pb:
            karta += 1
            parts.append(f'\n--- k. {karta} ---')
        return True

    # Iteruj XML body
    last_was_table = False
    for child in body.iterchildren():
        tag = child.tag.split('}')[-1] if '}' in child.tag else child.tag
        if tag == 'p':
            # Znajdź paragraf w doc.paragraphs po elemencie
            for p in doc.paragraphs:
                if p._element is child:
                    _para_text_with_breaks(p)
                    break
            last_was_table = False
        elif tag == 'tbl':
            for t in doc.tables:
                if t._element is child:
                    md = _extract_docx_table_md(t)
                    if md:
                        parts.append('')
                        parts.append(md)
                        parts.append('')
                        total += len(md) + 2
                    break
            last_was_table = True
        elif tag == 'sectPr':
            # sekcja zakończona — często równoznaczne z końcem strony
            pass
        if total > max_chars:
            parts.append(f'\n_[... ucięto po {max_chars} znakach — pełna treść w pliku źródłowym ...]_')
            out['status'] = 'ok_uciety'
            out['liczba_kart'] = karta
            out['znakow'] = total
            out['tekst'] = '\n'.join(parts)
            return out

    # Dolicz tabele które nie zostały dopasowane via body iter (rzadko)
    # (paragraphs i tables są też w doc.element.body, więc nie duplikujemy)

    text = '\n'.join(parts).strip()
    if not text or text == f'--- k. 1 ---':
        out['status'] = 'pusty'
        out['uwagi'].append('Brak tekstu w DOCX — może być wyłącznie obrazami lub plik uszkodzony.')
        return out

    out['tekst'] = text
    out['status'] = 'ok' if out['status'] != 'ok_uciety' else 'ok_uciety'
    if out['status'] == 'pusty':
        out['status'] = 'ok'
    out['liczba_kart'] = karta
    out['znakow'] = len(text)
    return out


def extract_pdf_pdfplumber(fp: Path, max_chars: int = 200000) -> dict:
    """Ekstrakcja PDF z pdfplumber. Per strona, z markerami `--- k. N ---`."""
    out = {'tekst':'', 'status':'pusty', 'liczba_kart':0, 'znakow':0,
           'metoda':'pdfplumber', 'uwagi':[]}
    if not _HAS_PDFPLUMBER:
        out['status'] = 'brak_modulu_pdfplumber'
        out['uwagi'].append('Zainstaluj: pip install pdfplumber')
        return out
    parts = []
    total = 0
    pusty_count = 0
    try:
        with _pdfplumber.open(str(fp)) as pdf:
            out['liczba_kart'] = len(pdf.pages)
            for i, page in enumerate(pdf.pages):
                karta_nr = i + 1
                try:
                    # layout=True zachowuje strukturę kolumn (lepsze dla pism procesowych)
                    t = page.extract_text(layout=True) or page.extract_text() or ''
                except Exception:
                    t = ''
                t = t.rstrip()
                if not t.strip():
                    pusty_count += 1
                    parts.append(f'\n--- k. {karta_nr} ---\n_[BRAK TEKSTU — strona jest prawdopodobnie skanem (obraz). Wymaga OCR.]_')
                    continue
                parts.append(f'\n--- k. {karta_nr} ---\n{t}')
                total += len(t) + 32
                if total > max_chars:
                    parts.append(f'\n_[... ucięto po {max_chars} znakach (str. {karta_nr}/{len(pdf.pages)}) ...]_')
                    out['status'] = 'ok_uciety'
                    out['znakow'] = total
                    out['tekst'] = '\n'.join(parts).strip()
                    return out
    except Exception as e:
        out['status'] = f'blad_otwarcia:{type(e).__name__}'
        out['uwagi'].append(str(e)[:200])
        return out

    if pusty_count == out['liczba_kart'] and out['liczba_kart'] > 0:
        out['status'] = 'skan_brak_ocr'
        out['uwagi'].append(f'Wszystkie {out["liczba_kart"]} strony bez warstwy tekstowej — PDF jest skanem. Wymaga OCR (Tesseract).')
    elif pusty_count > 0:
        out['status'] = 'ok_czesciowo'
        out['uwagi'].append(f'{pusty_count}/{out["liczba_kart"]} stron bez warstwy tekstowej (skan?).')
    else:
        out['status'] = 'ok'

    text = '\n'.join(parts).strip()
    out['tekst'] = text
    out['znakow'] = len(text)
    return out


def extract_pdf_pypdf(fp: Path, max_chars: int = 200000) -> dict:
    """Fallback: ekstrakcja PDF z pypdf (gdy pdfplumber padnie)."""
    out = {'tekst':'', 'status':'pusty', 'liczba_kart':0, 'znakow':0,
           'metoda':'pypdf', 'uwagi':[]}
    if not _HAS_PYPDF:
        out['status'] = 'brak_modulu_pypdf'
        return out
    parts = []
    total = 0
    pusty_count = 0
    try:
        reader = _pypdf.PdfReader(str(fp))
        out['liczba_kart'] = len(reader.pages)
        for i, page in enumerate(reader.pages):
            karta_nr = i + 1
            try:
                t = page.extract_text() or ''
            except Exception:
                t = ''
            t = t.rstrip()
            if not t.strip():
                pusty_count += 1
                parts.append(f'\n--- k. {karta_nr} ---\n_[BRAK TEKSTU — skan?]_')
                continue
            parts.append(f'\n--- k. {karta_nr} ---\n{t}')
            total += len(t) + 32
            if total > max_chars:
                parts.append(f'\n_[... ucięto po {max_chars} znakach ...]_')
                out['status'] = 'ok_uciety'
                out['znakow'] = total
                out['tekst'] = '\n'.join(parts).strip()
                return out
    except Exception as e:
        out['status'] = f'blad_otwarcia:{type(e).__name__}'
        out['uwagi'].append(str(e)[:200])
        return out

    if pusty_count == out['liczba_kart'] and out['liczba_kart'] > 0:
        out['status'] = 'skan_brak_ocr'
        out['uwagi'].append('Wszystkie strony bez tekstu — PDF jest skanem.')
    elif pusty_count > 0:
        out['status'] = 'ok_czesciowo'
    else:
        out['status'] = 'ok'

    text = '\n'.join(parts).strip()
    out['tekst'] = text
    out['znakow'] = len(text)
    return out


def extract_pdf_tesseract(fp: Path, max_chars: int = 200000,
                          dpi: int = 300, lang: str = 'pol+eng') -> dict:
    """OCR skanu PDF: pdf2image (poppler/pdftoppm) → pytesseract.
    Fallback wywoływany, gdy PDF nie ma warstwy tekstowej ('skan_brak_ocr').
    Utwardzenie (rewizja 16.07): konwersja PARTIAMI + twardy limit stron
    + timeout per strona — render całego PDF naraz przy dpi=300 to ~26 MB
    RAM na stronę, więc długi skan groził OOM-killem całego huba."""
    import shutil
    out = {'tekst':'', 'status':'pusty', 'liczba_kart':0, 'znakow':0,
           'metoda':'tesseract', 'uwagi':[]}
    if not (_HAS_PYTESSERACT and shutil.which('tesseract')):
        out['status'] = 'skan_brak_ocr'
        out['uwagi'].append('Brak pytesseract lub binarki Tesseract w PATH — OCR niedostępny.')
        return out
    if not _HAS_PDF2IMAGE:
        out['status'] = 'brak_modulu_pdf2image'
        out['uwagi'].append('Brak pdf2image (pip install pdf2image; wymaga poppler-utils).')
        return out
    LIMIT_STRON_OCR = 50
    PARTIA_STRON = 5
    parts = []
    total = 0
    pusty_count = 0
    karta_nr = 0
    liczba_stron = 0
    try:
        try:
            from pdf2image.pdf2image import pdfinfo_from_path
            liczba_stron = int(pdfinfo_from_path(str(fp)).get('Pages') or 0)
        except Exception:
            liczba_stron = 0
        out['liczba_kart'] = liczba_stron
        granica = min(LIMIT_STRON_OCR, liczba_stron) if liczba_stron else LIMIT_STRON_OCR
        while karta_nr < granica:
            pages = _pdf2image_convert(str(fp), dpi=dpi,
                                       first_page=karta_nr + 1,
                                       last_page=min(karta_nr + PARTIA_STRON,
                                                     granica))
            if not pages:
                break
            partia_pelna = len(pages) == min(PARTIA_STRON,
                                             granica - karta_nr)
            for img in pages:
                karta_nr += 1
                try:
                    t = _pytesseract.image_to_string(img, lang=lang,
                                                     timeout=120)
                except Exception as e:
                    t = ''
                    out['uwagi'].append(f'k. {karta_nr}: błąd OCR — {type(e).__name__}: {str(e)[:120]}')
                t = (t or '').rstrip()
                if not t.strip():
                    pusty_count += 1
                    parts.append(f'\n--- k. {karta_nr} ---\n_[OCR nie rozpoznał tekstu na stronie]_')
                    continue
                parts.append(f'\n--- k. {karta_nr} ---\n{t}')
                total += len(t) + 32
                if total > max_chars:
                    parts.append(f'\n_[... ucięto po {max_chars} znakach (str. {karta_nr}/{liczba_stron or karta_nr}) ...]_')
                    out['status'] = 'ok_uciety'
                    out['znakow'] = total
                    out['tekst'] = '\n'.join(parts).strip()
                    out['uwagi'].append(f'OCR Tesseract (lang={lang}, dpi={dpi}).')
                    return out
            del pages
            if not partia_pelna:
                break
        if not out['liczba_kart']:
            out['liczba_kart'] = karta_nr
        if liczba_stron > LIMIT_STRON_OCR or (not liczba_stron and karta_nr >= LIMIT_STRON_OCR):
            out['uwagi'].append(f'OCR ograniczony do pierwszych {LIMIT_STRON_OCR} stron (ochrona zasobów huba).')
    except Exception as e:
        out['status'] = f'blad_ocr:{type(e).__name__}'
        out['uwagi'].append(str(e)[:200])
        return out

    if karta_nr > 0 and pusty_count == karta_nr:
        out['status'] = 'pusty'
        out['uwagi'].append('OCR nie rozpoznał tekstu na żadnej stronie.')
    else:
        out['status'] = 'ok'
    text = '\n'.join(parts).strip()
    out['tekst'] = text
    out['znakow'] = len(text)
    out['uwagi'].append(f'OCR Tesseract (lang={lang}, dpi={dpi}).')
    return out

def extract_pdf(fp: Path, max_chars: int = 200000) -> dict:
    """Główny ekstraktor PDF — pdfplumber preferowany, pypdf jako fallback;
    dla skanów bez warstwy tekstowej fallback OCR (Tesseract)."""
    if _HAS_PDFPLUMBER:
        r = extract_pdf_pdfplumber(fp, max_chars)
        # Jeśli pdfplumber się wywalił, spróbuj pypdf
        if r['status'].startswith('blad_') and _HAS_PYPDF:
            r = extract_pdf_pypdf(fp, max_chars)
            r['uwagi'].insert(0, 'pdfplumber padł — użyto pypdf jako fallback')
    elif _HAS_PYPDF:
        r = extract_pdf_pypdf(fp, max_chars)
    else:
        return {'tekst':'', 'status':'brak_modulu_pdf',
                'liczba_kart':0, 'znakow':0, 'metoda':'—',
                'uwagi':['Brak pdfplumber i pypdf — zainstaluj jedno z nich: pip install pdfplumber']}
    # PDF jest skanem bez warstwy tekstowej → spróbuj OCR
    if r['status'] == 'skan_brak_ocr':
        r_ocr = extract_pdf_tesseract(fp, max_chars)
        if r_ocr['status'] in ('ok', 'ok_uciety'):
            r_ocr['uwagi'].insert(0, 'Skan bez warstwy tekstowej — treść odzyskana przez OCR.')
            return r_ocr
        # OCR nieudany/niedostępny — zostaje skan_brak_ocr z dopisanym powodem
        r['uwagi'].extend(r_ocr['uwagi'])
    return r


def extract_txt(fp: Path, max_chars: int = 200000) -> dict:
    """Plain text / markdown."""
    out = {'tekst':'', 'status':'pusty', 'liczba_kart':1, 'znakow':0,
           'metoda':'raw_read', 'uwagi':[]}
    try:
        text = fp.read_text(encoding='utf-8', errors='replace')
        if len(text) > max_chars:
            text = text[:max_chars] + f'\n_[... ucięto po {max_chars} znakach ...]_'
            out['status'] = 'ok_uciety'
        else:
            out['status'] = 'ok' if text.strip() else 'pusty'
        out['tekst'] = text
        out['znakow'] = len(text)
        # Liczba kart ≈ liczba page-breaków lub szac. 1 strona = ~3000 znaków
        out['liczba_kart'] = max(1, len(text) // 3000)
    except Exception as e:
        out['status'] = f'blad_odczytu:{type(e).__name__}'
        out['uwagi'].append(str(e)[:200])
    return out


def extract_any(fp: Path, max_chars: int = 200000) -> dict:
    """Routing po rozszerzeniu pliku."""
    ext = fp.suffix.lower()
    if ext == '.docx':
        return extract_docx(fp, max_chars)
    if ext == '.pdf':
        return extract_pdf(fp, max_chars)
    if ext in ('.txt', '.md', '.markdown'):
        return extract_txt(fp, max_chars)
    return {'tekst':'', 'status':f'nieobslugiwany:{ext}',
            'liczba_kart':0, 'znakow':0, 'metoda':'—',
            'uwagi':[f'Format {ext} nie jest wspierany. Konwertuj do DOCX/PDF/TXT.']}


def diagnose() -> dict:
    """Zwraca status modułów do diagnostyki."""
    import shutil
    return {
        'python-docx': '1.x OK' if _HAS_DOCX else '— BRAK (pip install python-docx)',
        'pdfplumber':  '0.11+ OK' if _HAS_PDFPLUMBER else '— BRAK (pip install pdfplumber)',
        'pypdf':       '6.x OK (fallback)' if _HAS_PYPDF else '— brak',
        'pytesseract': 'OK' if _HAS_PYTESSERACT else '— brak (pip install pytesseract)',
        'Tesseract binary': 'OK w PATH' if shutil.which('tesseract') else '— BRAK (zainstaluj Tesseract OCR + dodaj do PATH)',
        'pdf2image':   'OK' if _HAS_PDF2IMAGE else '— brak (pip install pdf2image; wymaga poppler-utils)',
        'PIL/Pillow':  'OK' if _HAS_PIL else '— brak',
    }


if __name__ == '__main__':
    import sys
    # Wymuszenie UTF-8 dla CLI (Windows cp1250 by się wywaliło na polskich znakach z PDF/DOCX)
    try: sys.stdout.reconfigure(encoding='utf-8')
    except Exception: pass
    if len(sys.argv) < 2:
        print('Użycie: python akta_ekstraktor.py <plik>')
        print()
        print('DIAGNOSTYKA MODUŁÓW:')
        for k, v in diagnose().items():
            print(f'  {k:20s} {v}')
        sys.exit(0)
    fp = Path(sys.argv[1])
    r = extract_any(fp)
    print(f'# {fp.name}')
    print(f'_status:_ `{r["status"]}` · _metoda:_ `{r["metoda"]}` · _kart:_ {r["liczba_kart"]} · _znaków:_ {r["znakow"]}')
    if r['uwagi']:
        print('_Uwagi:_ ' + ' · '.join(r['uwagi']))
    print()
    print(r['tekst'])
