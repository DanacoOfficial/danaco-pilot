# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO HUB — Pismo Studio: eksport pisma przez szablony DOCX pluginu.

Źródło szablonów: danaco_studio/szablony_docx pluginu Danaco Core CRS
("szablon pism.docx" — obszerne A–J, "szablon pism krótkich.docx").

Tor eksportu:
- python-docx dostępny + szablon znaleziony → treść pisma jest wstrzykiwana
  do KOPII szablonu: zachowane nagłówki/stopki (logo Danaco), style, sekcja
  strony. Body szablonu jest podmieniane na bloki pisma.
- fallback (brak python-docx lub szablonu) → docx_minimal.build_docx (stdlib),
  pismo bez brandingu szablonu. Endpoint raportuje 'szablon_uzyty': false.

PDF: konwersja przez LibreOffice (artefakty.docx_to_pdf) po stronie endpointu.
"""
from __future__ import annotations

import io
import os
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple

WARIANTY = {
    'pelny': 'szablon pism.docx',
    'krotki': 'szablon pism krótkich.docx',
}

# Audyt 07.10.2026: w szablony_docx serwera leżą pliki pod nazwami
# szablon-pisma-procesowego-{obszerne,krotkie}.docx — dawne nazwy pluginu
# nie istniały, więc eksport szablonowy i /api/pismo/szablon-tresc zwracały 404.
# Pierwsza istniejąca nazwa z listy wygrywa.
WARIANTY_ALIASY = {
    'pelny': ['szablon pism.docx', 'szablon-pisma-procesowego-obszerne.docx'],
    'krotki': ['szablon pism krótkich.docx', 'szablon-pisma-procesowego-krotkie.docx'],
}


def _plik_wariantu(d: Optional[Path], wariant: str) -> Tuple[Optional[str], Optional[Path]]:
    nazwy = WARIANTY_ALIASY.get(wariant or 'pelny') or []
    for nazwa in nazwy:
        if d and (d / nazwa).is_file():
            return nazwa, d / nazwa
    return (nazwy[0] if nazwy else None), None

_BASE = Path(__file__).resolve().parent

# Kandydaci na katalog z szablonami DOCX (pierwszy istniejący wygrywa).
# Ścieżki wyłącznie ze zmiennych środowiskowych i lokalne względem aplikacji;
# układ nowego serwera: szablony pisma serwera MCP w serwer/generatory/szablony.
_KANDYDACI = [
    os.environ.get('DANACO_SZABLONY_DOCX', ''),
    os.environ.get('DANACO_SERWER_SZABLONY',
                   '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja/szablony_docx'),
    str(_BASE / 'szablony_docx'),
    str(_BASE / 'szablony'),
]


def szablony_dir() -> Optional[Path]:
    for kand in _KANDYDACI:
        if not kand:
            continue
        p = Path(kand)
        if p.is_dir():
            return p
    return None


def szablon_path(wariant: str) -> Optional[Path]:
    d = szablony_dir()
    if not d:
        return None
    _nazwa, fp = _plik_wariantu(d, wariant)
    return fp


def _python_docx_ok() -> bool:
    try:
        import docx  # noqa: F401
        return True
    except Exception:
        return False


def szablony_info() -> Dict:
    d = szablony_dir()
    out = {
        'katalog': str(d) if d else None,
        'python_docx': _python_docx_ok(),
        'warianty': {},
    }
    for w in WARIANTY:
        nazwa, fp = _plik_wariantu(d, w)
        out['warianty'][w] = {
            'plik': nazwa,
            'dostepny': bool(fp and fp.is_file()),
            'rozmiar': fp.stat().st_size if (fp and fp.is_file()) else 0,
        }
    out['eksport_szablonowy'] = out['python_docx'] and any(
        v['dostepny'] for v in out['warianty'].values())
    return out


# ─── Inline: **bold**, *italic*, __underline__ → runy python-docx ───────────

_RX_INLINE = re.compile(r'(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|__[^_\n]+?__)')


def _dodaj_runy(par, text: str, bold: bool = False, size_pt: Optional[float] = None):
    from docx.shared import Pt
    for czesc in _RX_INLINE.split(text or ''):
        if not czesc:
            continue
        b, i, u = bold, False, False
        t = czesc
        if czesc.startswith('**') and czesc.endswith('**'):
            t, b = czesc[2:-2], True
        elif czesc.startswith('__') and czesc.endswith('__'):
            t, u = czesc[2:-2], True
        elif czesc.startswith('*') and czesc.endswith('*'):
            t, i = czesc[1:-1], True
        for j, linia in enumerate(t.split('\n')):
            if j:
                par.add_run().add_break()
            r = par.add_run(linia)
            r.bold = b or None
            r.italic = i or None
            r.underline = u or None
            if size_pt:
                r.font.size = Pt(size_pt)
    return par


def _wyczysc_body(doc):
    """Usuwa całą treść body szablonu, zostawiając sectPr (nagłówki/stopki/strona)."""
    body = doc.element.body
    for el in list(body):
        if el.tag.endswith('}sectPr'):
            continue
        body.remove(el)


def _eksport_python_docx(blocks: List[Dict], meta: Dict, wariant: str) -> bytes:
    from docx import Document
    from docx.shared import Pt
    from docx.enum.text import WD_ALIGN_PARAGRAPH

    tpl = szablon_path(wariant)
    doc = Document(str(tpl))
    _wyczysc_body(doc)

    AL = WD_ALIGN_PARAGRAPH
    rozmiary_h = {'h1': 15, 'h2': 13, 'h3': 12, 'h4': 11}

    for b in (blocks or [{'type': 'p', 'text': '(pusty dokument)'}]):
        typ = b.get('type', 'p')
        txt = b.get('text', '') or ''
        if typ == 'hr':
            p = doc.add_paragraph()
            p.alignment = AL.CENTER
            p.add_run('—' * 24)
            continue
        if typ == 'spacer':
            doc.add_paragraph()
            continue
        if typ in ('list', 'ol'):
            for linia in [x for x in txt.split('\n') if x.strip()]:
                p = doc.add_paragraph()
                try:
                    p.style = doc.styles['List Bullet' if typ == 'list' else 'List Number']
                except Exception:
                    p.paragraph_format.left_indent = Pt(18)
                    linia = ('• ' if typ == 'list' else '– ') + linia
                _dodaj_runy(p, linia)
            continue
        p = doc.add_paragraph()
        if typ in rozmiary_h:
            p.paragraph_format.space_before = Pt(10)
            p.paragraph_format.space_after = Pt(4)
            _dodaj_runy(p, txt, bold=True, size_pt=rozmiary_h[typ])
            continue
        if typ == 'p_center':
            p.alignment = AL.CENTER
        elif typ == 'p_right':
            p.alignment = AL.RIGHT
        elif typ in ('p_justify', 'p'):
            p.alignment = AL.JUSTIFY
        elif typ == 'p_indent':
            p.paragraph_format.left_indent = Pt(24)
        _dodaj_runy(p, txt, bold=(typ == 'p_bold'))

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def eksport_docx(blocks: List[Dict], meta: Optional[Dict] = None,
                 page: Optional[Dict] = None, wariant: str = 'pelny') -> Tuple[bytes, bool]:
    """Zwraca (bytes_docx, szablon_uzyty)."""
    meta = meta or {}
    if _python_docx_ok() and szablon_path(wariant):
        try:
            return _eksport_python_docx(blocks, meta, wariant), True
        except Exception:
            pass  # fallback poniżej
    import docx_minimal
    return docx_minimal.build_docx(blocks, meta=meta, page=page), False
