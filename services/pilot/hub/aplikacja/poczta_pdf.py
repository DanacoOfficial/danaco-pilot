# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Poczta — eksport wiadomości do PDF (fpdf2 + DejaVu Sans, pełne PL znaki).

Funkcje:
- export_message_pdf(acct, folder, uid)        — pojedyncza wiadomość
- export_folder_pdf(acct, folder, limit, uids) — cała historia folderu / wybrane
- export_thread_pdf(acct, folder, message_id)  — wątek konwersacji

Late import `poczta` wewnątrz funkcji (unika circular import).
"""
from __future__ import annotations
import re
import html as _html_module
from datetime import datetime
from pathlib import Path
from typing import Optional

BASE = Path(__file__).parent
_FONT_DIR = BASE / 'assets' / 'fonts'
_PDF_FONT_REGULAR = _FONT_DIR / 'DejaVuSans.ttf'
_PDF_FONT_BOLD = _FONT_DIR / 'DejaVuSans-Bold.ttf'


def _html_to_plain(html: str) -> str:
    """HTML maila → czytelny tekst z zachowaniem struktury (akapity, listy, linki)."""
    if not html:
        return ''
    s = html
    s = re.sub(r'<(script|style|head)[^>]*>.*?</\1>', '', s, flags=re.DOTALL | re.IGNORECASE)

    def _link(m):
        href = (m.group(1) or '').strip()
        text = re.sub(r'<[^>]+>', '', m.group(2) or '').strip()
        if href and href not in text and not href.startswith('mailto:') and href != text:
            return f'{text} ({href})'
        return text
    s = re.sub(r'<a\s+[^>]*href=["\']([^"\']*)["\'][^>]*>(.*?)</a>', _link, s, flags=re.DOTALL | re.IGNORECASE)
    s = re.sub(r'<li[^>]*>', '\n  - ', s, flags=re.IGNORECASE)
    s = re.sub(r'</(p|div|h[1-6]|tr|table|ul|ol|blockquote)>', '\n\n', s, flags=re.IGNORECASE)
    s = re.sub(r'<(br|hr)\s*/?>', '\n', s, flags=re.IGNORECASE)
    s = re.sub(r'</(td|th)>', '   ', s, flags=re.IGNORECASE)
    s = re.sub(r'<[^>]+>', '', s)
    s = _html_module.unescape(s)
    s = re.sub(r'[ \t]+', ' ', s)
    s = re.sub(r'\n[ \t]+', '\n', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    return s.strip()


def _pdf_sanitize(text: str) -> str:
    """Usuwa znaki kontrolne psujące render fpdf2. Tab → 4 spacje (DejaVu nie ma glifu \\t)."""
    if not text:
        return ''
    text = text.replace('\t', '    ')
    return ''.join(ch for ch in text if ch == '\n' or ord(ch) >= 32)


def _new_pdf():
    """FPDF z fontem DejaVu (Unicode) + stopką brandingową."""
    from fpdf import FPDF

    class DanacoPDF(FPDF):
        def footer(self):
            self.set_y(-15)
            try:
                self.set_font(getattr(self, '_danaco_font', 'Helvetica'), '', 7.5)
            except Exception:
                self.set_font('Helvetica', '', 7.5)
            self.set_text_color(150, 150, 150)
            stamp = 'Danaco Poczta - eksport ' + datetime.now().strftime('%Y-%m-%d %H:%M')
            self.cell(0, 6, stamp, align='L')
            self.cell(0, 6, f'Strona {self.page_no()}', align='R')

    pdf = DanacoPDF(orientation='P', unit='mm', format='A4')
    pdf.set_auto_page_break(auto=True, margin=18)
    try:
        pdf.add_font('DejaVu', '', str(_PDF_FONT_REGULAR))
        pdf.add_font('DejaVu', 'B', str(_PDF_FONT_BOLD))
        pdf._danaco_font = 'DejaVu'
    except Exception as e:
        print(f'[pdf] font fallback: {e}')
        pdf._danaco_font = 'Helvetica'
    return pdf


def _render_message(pdf, m: dict):
    """Renderuje jeden mail (pasek tematu + meta + treść) do otwartego PDF."""
    font = getattr(pdf, '_danaco_font', 'Helvetica')
    GOLD = (138, 122, 88)
    FOREST = (12, 31, 20)
    DARK = (26, 26, 36)

    # Pasek tematu
    pdf.set_fill_color(*FOREST)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font(font, 'B', 13)
    subj = _pdf_sanitize(m.get('subject') or '(bez tematu)')
    pdf.multi_cell(0, 8, subj, fill=True, new_x='LMARGIN', new_y='NEXT')
    pdf.ln(2)

    def meta_row(label, value):
        if not value:
            return
        pdf.set_font(font, 'B', 9)
        pdf.set_text_color(*GOLD)
        pdf.cell(24, 5.5, label, new_x='RIGHT', new_y='TOP')
        pdf.set_font(font, '', 9)
        pdf.set_text_color(*DARK)
        pdf.multi_cell(0, 5.5, _pdf_sanitize(value), new_x='LMARGIN', new_y='NEXT')

    meta_row('Od:', m.get('from') or m.get('from_'))
    meta_row('Do:', m.get('to'))
    meta_row('DW:', m.get('cc'))
    d = m.get('date') or m.get('date_iso') or ''
    if d:
        try:
            dt = datetime.fromisoformat(str(d).replace('Z', '+00:00'))
            d = dt.strftime('%Y-%m-%d %H:%M')
        except Exception:
            pass
    meta_row('Data:', d)
    atts = m.get('attachments') or []
    if atts:
        names = ', '.join(a.get('filename', '?') for a in atts)
        meta_row('Zalaczniki:', f'{len(atts)} - {names}')

    # Linia
    pdf.ln(2)
    pdf.set_draw_color(*GOLD)
    pdf.set_line_width(0.4)
    y = pdf.get_y()
    pdf.line(pdf.l_margin, y, pdf.w - pdf.r_margin, y)
    pdf.ln(4)

    # Treść
    pdf.set_font(font, '', 10)
    pdf.set_text_color(*DARK)
    body = m.get('body_text') or ''
    if not body and m.get('body_html'):
        body = _html_to_plain(m['body_html'])
    body = _pdf_sanitize(body) or '(pusta tresc)'
    for para in body.split('\n'):
        if para.strip() == '':
            pdf.ln(3)
        else:
            pdf.multi_cell(0, 5.2, para, new_x='LMARGIN', new_y='NEXT')


def export_message_pdf(acct_id: str, folder: str, uid: str) -> Optional[bytes]:
    import poczta as P
    m = P.fetch_message(acct_id, folder, uid)
    if not m or m.get('error'):
        return None
    pdf = _new_pdf()
    pdf.add_page()
    _render_message(pdf, m)
    return bytes(pdf.output())


def export_folder_pdf(acct_id: str, folder: str, limit: int = 200,
                      uids: list = None) -> Optional[bytes]:
    import poczta as P
    acct = P._get_konto(acct_id)
    if not acct:
        return None
    if uids:
        target = list(uids)
    else:
        listing = P.fetch_folder(acct_id, folder, limit=limit, offset=0)
        target = [m['uid'] for m in listing.get('messages', [])]
    if not target:
        return None

    pdf = _new_pdf()
    font = getattr(pdf, '_danaco_font', 'Helvetica')

    # Strona tytułowa
    pdf.add_page()
    pdf.ln(40)
    pdf.set_font(font, 'B', 22); pdf.set_text_color(12, 31, 20)
    pdf.multi_cell(0, 12, 'Danaco Poczta', align='C', new_x='LMARGIN', new_y='NEXT')
    pdf.set_font(font, 'B', 15); pdf.set_text_color(138, 122, 88)
    pdf.multi_cell(0, 9, 'Eksport korespondencji', align='C', new_x='LMARGIN', new_y='NEXT')
    pdf.ln(8)
    pdf.set_font(font, '', 11); pdf.set_text_color(60, 60, 70)
    try:
        folder_disp = next((f.get('display_name', folder) for f in P.list_folders(acct_id) if f['name'] == folder), folder)
    except Exception:
        folder_disp = folder
    for line in [
        f'Konto: {acct.get("email", "")}',
        f'Folder: {folder_disp}',
        f'Liczba wiadomosci: {len(target)}',
        f'Data eksportu: {datetime.now().strftime("%Y-%m-%d %H:%M")}',
    ]:
        pdf.multi_cell(0, 7, line, align='C', new_x='LMARGIN', new_y='NEXT')

    rendered = 0
    for uid in target:
        try:
            m = P.fetch_message(acct_id, folder, uid)
            if not m or m.get('error'):
                continue
            pdf.add_page()
            _render_message(pdf, m)
            rendered += 1
        except Exception as e:
            print(f'[export_folder_pdf] uid {uid}: {e}')
            continue
    if rendered == 0:
        return None
    return bytes(pdf.output())


def export_thread_pdf(acct_id: str, folder: str, message_id: str) -> Optional[bytes]:
    import poczta as P
    thread = P.fetch_thread(acct_id, folder, message_id)
    if not thread:
        return None
    uids = [t['uid'] for t in thread if t.get('uid')]
    if not uids:
        return None
    return export_folder_pdf(acct_id, folder, uids=uids)
