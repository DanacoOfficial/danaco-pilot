#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — konwerter wysokiej wierności (LibreOffice headless).

Tor "tryb wierny" dla DOCX: zamiast strukturalnej ekstrakcji (docx_minimal,
python-docx) dokument konwertowany jest przez `soffice --headless` z pełnym
zachowaniem tabel, ramek formularzy, teł i stylów — kluczowe dla urzędowych
wzorów sądowych (np. oświadczenie o stanie rodzinnym i majątku).

Kierunki:
  DOCX → HTML  filtr 'html:HTML (StarWriter)' — najlepsze tabele + style inline
  HTML → DOCX  filtr 'docx:MS Word 2007 XML'
  HTML → PDF   filtr 'pdf' (writer_web_pdf_Export)

HTML zwracany do edytora jest sanityzowany (bez <script>/<meta>/on*) i
opakowany w <div data-tryb="wierny"> z CSS przescope'owanym do tego
atrybutu — style wzoru nie wyciekają na resztę HUB-a, a działają zarówno
w contenteditable edytora jak i w iframe podglądu (srcdoc).

Cache: _konwersja_cache/{sha256}.html — konwersja soffice trwa 1–2 s.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

BASE = Path(__file__).parent
CACHE_DIR = BASE / '_konwersja_cache'
SOFFICE_TIMEOUT = 90          # s — pojedyncza konwersja
CACHE_MAX_PLIKOW = 300

WIERNY_MARKER = 'data-tryb="wierny"'


# ─── LOKALIZACJA SOFFICE ─────────────────────────────────────────
def find_soffice() -> Optional[str]:
    so = shutil.which('soffice') or shutil.which('libreoffice')
    if so:
        return so
    for cand in (
        r'C:\Program Files\LibreOffice\program\soffice.exe',
        r'C:\Program Files (x86)\LibreOffice\program\soffice.exe',
    ):
        if Path(cand).exists():
            return cand
    return None


def dostepny() -> bool:
    return find_soffice() is not None


# ─── NISKOPOZIOMOWA KONWERSJA ────────────────────────────────────
def _convert_bytes(data: bytes, in_ext: str, filter_spec: str, out_ext: str) -> bytes:
    """Konwertuje bajty przez soffice. Rzuca RuntimeError z czytelnym opisem."""
    soffice = find_soffice()
    if not soffice:
        raise RuntimeError('LibreOffice (soffice) niedostępny na serwerze')
    env = dict(os.environ)
    # Profil LO musi być pisywalny (usługa danaco) — HOME w tmp + dedykowany
    # UserInstallation, inaczej soffice potrafi nie wystartować wcale.
    env['HOME'] = tempfile.gettempdir()
    profile = Path(tempfile.gettempdir()) / 'lo_profile_danaco_hub'
    with tempfile.TemporaryDirectory(prefix='lo_conv_') as td:
        src = Path(td) / ('dokument.' + in_ext.lstrip('.'))
        src.write_bytes(data)
        cmd = [soffice, '--headless',
               '-env:UserInstallation=' + profile.as_uri(),
               '--convert-to', filter_spec, '--outdir', td, str(src)]
        try:
            r = subprocess.run(cmd, timeout=SOFFICE_TIMEOUT, capture_output=True, env=env)
        except subprocess.TimeoutExpired:
            raise RuntimeError(f'Konwersja LibreOffice przekroczyła limit {SOFFICE_TIMEOUT}s')
        out = Path(td) / ('dokument.' + out_ext.lstrip('.'))
        if r.returncode != 0 or not out.exists():
            err = (r.stderr or b'').decode('utf-8', errors='replace').strip()[:400]
            raise RuntimeError(f'Konwersja LibreOffice nieudana ({filter_spec}): {err or "brak pliku wynikowego"}')
        return out.read_bytes()


# ─── CACHE ───────────────────────────────────────────────────────
def _cache_path(data: bytes, wariant: str) -> Path:
    h = hashlib.sha256(data + b'|' + wariant.encode()).hexdigest()
    return CACHE_DIR / f'{h}.html'


def _cache_prune() -> None:
    try:
        pliki = sorted(CACHE_DIR.glob('*.html'), key=lambda p: p.stat().st_mtime)
        for p in pliki[:-CACHE_MAX_PLIKOW]:
            p.unlink(missing_ok=True)
    except Exception:
        pass


# ─── SANITYZACJA + SCOPING HTML Z LIBREOFFICE ───────────────────
def _scope_css(css: str) -> str:
    """Prefiksuje selektory atrybutem [data-tryb="wierny"] (wrapper importu).
       Reguły @ (np. @page) zostawia bez zmian — dotyczą tylko druku."""
    out = []
    for blok in re.split(r'(?<=\})', css):
        blok = blok.strip()
        if not blok or '{' not in blok:
            continue
        sel, _, decl = blok.partition('{')
        sel = sel.strip()
        if sel.startswith('@'):
            out.append(blok)
            continue
        nowe = []
        for s in sel.split(','):
            s = s.strip()
            if not s:
                continue
            if s in ('body', 'html', 'html body'):
                nowe.append('[data-tryb="wierny"]')
            else:
                nowe.append('[data-tryb="wierny"] ' + s)
        out.append(', '.join(nowe) + ' {' + decl)
    return '\n'.join(out)


def _sanityzuj_lo_html(html: str) -> str:
    """LibreOffice HTML → bezpieczny fragment do contenteditable/iframe."""
    # Style z <head>
    style_txt = '\n'.join(m.group(1) for m in
                          re.finditer(r'<style[^>]*>(.*?)</style>', html, re.S | re.I))
    m = re.search(r'<body[^>]*>(.*)</body>', html, re.S | re.I)
    body = m.group(1) if m else html
    # Bezpieczeństwo: skrypty, iframy, handlery zdarzeń, javascript: w href
    body = re.sub(r'<script\b.*?</script>', '', body, flags=re.S | re.I)
    body = re.sub(r'<(iframe|object|embed|form)\b.*?</\1>', '', body, flags=re.S | re.I)
    body = re.sub(r'\son\w+\s*=\s*"[^"]*"', '', body, flags=re.I)
    body = re.sub(r"\son\w+\s*=\s*'[^']*'", '', body, flags=re.I)
    body = re.sub(r'href\s*=\s*(["\'])\s*javascript:[^"\']*\1', 'href="#"', body, flags=re.I)
    scoped = _scope_css(style_txt)
    return ('<div class="dok-wierny" data-tryb="wierny">'
            + (f'<style>{scoped}</style>' if scoped else '')
            + body + '</div>')


# ─── API WYSOKOPOZIOMOWE ─────────────────────────────────────────
def docx_to_html_wierny(docx_bytes: bytes) -> str:
    """DOCX → sanityzowany HTML wysokiej wierności (z cache po hashu)."""
    CACHE_DIR.mkdir(exist_ok=True)
    cp = _cache_path(docx_bytes, 'html-starwriter-v1')
    if cp.exists():
        try:
            return cp.read_text(encoding='utf-8')
        except Exception:
            pass
    raw = _convert_bytes(docx_bytes, 'docx', 'html:HTML (StarWriter)', 'html')
    html = _sanityzuj_lo_html(raw.decode('utf-8', errors='replace'))
    try:
        cp.write_text(html, encoding='utf-8')
        _cache_prune()
    except Exception:
        pass
    return html


def zloz_pelny_html(fragment: str, tytul: str = '') -> str:
    """Fragment z edytora (z wrapperem data-tryb="wierny") → pełny dokument HTML
       do konwersji zwrotnej. Zdejmuje scoping CSS (selektory wracają do globalnych)."""
    # Wyciągnij style i odscope'uj
    styles = '\n'.join(m.group(1) for m in
                       re.finditer(r'<style[^>]*>(.*?)</style>', fragment, re.S | re.I))
    styles = styles.replace('[data-tryb="wierny"] ', '')
    styles = styles.replace('[data-tryb="wierny"]', 'body')
    tresc = re.sub(r'<style[^>]*>.*?</style>', '', fragment, flags=re.S | re.I)
    return ('<!DOCTYPE html><html><head><meta charset="utf-8">'
            + '<title>' + (tytul or 'pismo') + '</title>'
            + (f'<style>{styles}</style>' if styles.strip() else '')
            + '</head><body>' + tresc + '</body></html>')


def html_to_docx_wierny(full_html: str) -> bytes:
    return _convert_bytes(full_html.encode('utf-8'), 'html',
                          'docx:MS Word 2007 XML', 'docx')


def html_to_pdf_wierny(full_html: str) -> bytes:
    return _convert_bytes(full_html.encode('utf-8'), 'html', 'pdf', 'pdf')


def jest_wierny(html: str) -> bool:
    return bool(html) and WIERNY_MARKER in html
