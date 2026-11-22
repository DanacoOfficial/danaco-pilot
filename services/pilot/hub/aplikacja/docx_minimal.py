#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Generator DOCX (OOXML, stdlib only).

Obsługuje:
- Style: h1, h2, h3, h4, p, p_bold, p_center, p_right, p_indent, p_petitum, list, ol, spacer
- Inline: **bold**, *italic*, __underline__
- Marginesy strony (mm) i format (A4/Letter/Legal)
- Nagłówek górny i stopka dolna (osobne dla pierwszej strony i kolejnych)
- Numeracja stron "Strona X z Y" od dowolnej strony
- Interlinia (line_spacing) i odstępy akapitów (paragraph_spacing)
- Justowanie (both / left / center / right)

API:
  build_docx(blocks, meta=None, page=None) -> bytes
"""
from __future__ import annotations
import io
import re
import zipfile
from typing import List, Dict, Optional
from xml.sax.saxutils import escape as xml_escape


# ─── DOMYŚLNE USTAWIENIA STRONY ──────────────────────────────────

DEFAULT_PAGE = {
    'format': 'A4',                # A4 | Letter | Legal
    'orientation': 'portrait',
    'margin_top_mm': 25,
    'margin_right_mm': 25,
    'margin_bottom_mm': 25,
    'margin_left_mm': 25,
    'header_text': '',
    'footer_text': '',
    'page_numbering': True,
    'page_number_format': 'Strona {n} z {total}',  # placeholder w stopce
    'page_number_align': 'center',
    'page_number_from': 2,         # pierwsza strona bez numeru
    'line_spacing': 1.5,           # 1.0, 1.15, 1.5, 2.0
    'font_family': 'Times New Roman',
    'font_size_pt': 12,            # 8..16 (krok 0.5)
    'paragraph_spacing_after_pt': 6,
    'justify_default': 'both',     # both | left | center | right
}

PAGE_FORMATS_MM = {
    'A4':     (210, 297),
    'Letter': (216, 279),
    'Legal':  (216, 356),
}


def _mm_to_twip(mm: float) -> int:
    """1 mm = 56.6929 twipów; zaokrąglone."""
    return int(round(mm * 56.6929))


def _pt_to_halfpt(pt: float) -> int:
    """1 pt = 2 half-points (jednostka OOXML rozmiaru tekstu)."""
    return int(round(pt * 2))


def _merge_page(page: Optional[Dict]) -> Dict:
    p = dict(DEFAULT_PAGE)
    if page:
        for k, v in page.items():
            if v is not None:
                p[k] = v
    return p


# ─── INLINE PARSER (bold/italic/underline) ───────────────────────

_RX_INLINE = re.compile(r'(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|__[^_\n]+?__|\\n)')


def _runs_from_text(text: str, base_bold: bool = False) -> str:
    """Zamienia tekst z **bold**, *italic*, __underline__ na listę <w:r>."""
    if text is None:
        return ''
    parts = text.split('\n')
    runs = []
    for i, part in enumerate(parts):
        if i > 0:
            runs.append('<w:r><w:br/></w:r>')
        # Tokenizacja inline
        segs = re.split(r'(\*\*[^*]+?\*\*|\*[^*\n]+?\*|__[^_\n]+?__)', part)
        for seg in segs:
            if not seg:
                continue
            bold = base_bold
            italic = False
            underline = False
            txt = seg
            if seg.startswith('**') and seg.endswith('**') and len(seg) >= 4:
                bold = True
                txt = seg[2:-2]
            elif seg.startswith('__') and seg.endswith('__') and len(seg) >= 4:
                underline = True
                txt = seg[2:-2]
            elif seg.startswith('*') and seg.endswith('*') and len(seg) >= 2:
                italic = True
                txt = seg[1:-1]
            rpr = []
            if bold: rpr.append('<w:b/>')
            if italic: rpr.append('<w:i/>')
            if underline: rpr.append('<w:u w:val="single"/>')
            rpr_xml = f'<w:rPr>{"".join(rpr)}</w:rPr>' if rpr else ''
            runs.append(f'<w:r>{rpr_xml}<w:t xml:space="preserve">{xml_escape(txt)}</w:t></w:r>')
    return ''.join(runs)


# ─── XML BUILDERS ────────────────────────────────────────────────

def _para(text: str, style: str = '', align: str = '', bold: bool = False,
          indent_left: int = 0, spacing_after: Optional[int] = None,
          line_spacing: Optional[float] = None) -> str:
    """Buduje <w:p> dla jednego akapitu."""
    ppr = []
    if style:
        ppr.append(f'<w:pStyle w:val="{style}"/>')
    if align:
        ppr.append(f'<w:jc w:val="{align}"/>')
    if indent_left:
        ppr.append(f'<w:ind w:left="{indent_left}"/>')
    if spacing_after is not None or line_spacing is not None:
        sp_attrs = []
        if spacing_after is not None:
            sp_attrs.append(f'w:after="{spacing_after}"')
        if line_spacing is not None:
            # OOXML line = 240 * line_spacing
            ls = int(round(240 * line_spacing))
            sp_attrs.append(f'w:line="{ls}" w:lineRule="auto"')
        ppr.append(f'<w:spacing {" ".join(sp_attrs)}/>')
    ppr_xml = f'<w:pPr>{"".join(ppr)}</w:pPr>' if ppr else ''
    runs = _runs_from_text(text, base_bold=bold)
    return f'<w:p>{ppr_xml}{runs}</w:p>'


def _render_block(b: Dict) -> str:
    t = b.get('type', 'p')
    text = b.get('text', '')
    if t == 'h1':
        return _para(text, style='Heading1')
    if t == 'h2':
        return _para(text, style='Heading2')
    if t == 'h3':
        return _para(text, style='Heading3')
    if t == 'h4':
        return _para(text, style='Heading4')
    if t == 'p_bold':
        return _para(text, bold=True)
    if t == 'p_center':
        return _para(text, align='center')
    if t == 'p_right':
        return _para(text, align='right')
    if t == 'p_left':
        return _para(text, align='left')
    if t == 'p_justify':
        return _para(text, align='both')
    if t == 'p_petitum':
        return _para(text, style='Petitum', indent_left=360)
    if t == 'p_indent':
        return _para(text, indent_left=360)
    if t == 'list':
        out = []
        for ln in text.split('\n'):
            if ln.strip():
                out.append(_para(ln.strip(), style='ListBullet'))
        return ''.join(out)
    if t == 'ol':
        out = []
        for ln in text.split('\n'):
            if ln.strip():
                out.append(_para(ln.strip(), style='ListNumber'))
        return ''.join(out)
    if t == 'spacer':
        return _para('')
    if t == 'pagebreak':
        return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
    if t == 'hr':
        return ('<w:p><w:pPr><w:pBdr>'
                '<w:bottom w:val="single" w:sz="6" w:space="1" w:color="888888"/>'
                '</w:pBdr></w:pPr></w:p>')
    return _para(text)


# ─── STAŁE PLIKÓW XML ────────────────────────────────────────────

CONTENT_TYPES = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>'''

ROOT_RELS = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>'''

DOC_RELS = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rIdH1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rIdF1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
  <Relationship Id="rIdH2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/>
  <Relationship Id="rIdF2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>
</Relationships>'''


def _styles_xml(font_family: str, font_size_pt: float, line_spacing: float,
                spacing_after_pt: int, justify: str) -> str:
    fs = _pt_to_halfpt(font_size_pt)
    ls = int(round(240 * line_spacing))
    after = int(round(spacing_after_pt * 20))  # twips per pt = 20
    return f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="{font_family}" w:hAnsi="{font_family}" w:cs="{font_family}"/>
        <w:sz w:val="{fs}"/>
        <w:szCs w:val="{fs}"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:before="0" w:after="{after}" w:line="{ls}" w:lineRule="auto"/>
        <w:jc w:val="{justify}"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:spacing w:before="480" w:after="240"/><w:jc w:val="center"/><w:keepNext/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:spacing w:before="360" w:after="180"/><w:keepNext/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="30"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:spacing w:before="240" w:after="120"/><w:keepNext/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="26"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading4">
    <w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:spacing w:before="200" w:after="100"/><w:keepNext/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="24"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Petitum">
    <w:name w:val="Petitum"/><w:basedOn w:val="Normal"/><w:qFormat/>
    <w:pPr><w:spacing w:before="120" w:after="120"/><w:ind w:left="360"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ListBullet">
    <w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="ListNumber">
    <w:name w:val="List Number"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Header">
    <w:name w:val="header"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:jc w:val="center"/></w:pPr>
    <w:rPr><w:sz w:val="20"/><w:color w:val="555555"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Footer">
    <w:name w:val="footer"/><w:basedOn w:val="Normal"/>
    <w:pPr><w:jc w:val="center"/></w:pPr>
    <w:rPr><w:sz w:val="20"/><w:color w:val="555555"/></w:rPr>
  </w:style>
</w:styles>'''


def _header_xml(text: str = '') -> str:
    txt_xml = _runs_from_text(text) if text else '<w:r><w:t xml:space="preserve"></w:t></w:r>'
    return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            f'<w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr>{txt_xml}</w:p>'
            f'</w:hdr>')


def _footer_xml_with_pagenum(text: str = '', page_number_format: str = 'Strona {n} z {total}',
                              align: str = 'center', show_pagenum: bool = True) -> str:
    """Stopka z polami PAGE i NUMPAGES (Word zastąpi je przy renderowaniu)."""
    parts = []
    if text:
        parts.append(_runs_from_text(text))
        parts.append('<w:r><w:br/></w:r>')
    if show_pagenum:
        # Rozbij format na fragmenty: tekst | {n} | tekst | {total} | tekst
        fmt = page_number_format
        # Pattern: zamień {n} → PAGE, {total} → NUMPAGES
        # Generuj XML z fieldami
        last = 0
        tokens = []
        for m in re.finditer(r'\{(n|total)\}', fmt):
            if m.start() > last:
                tokens.append(('t', fmt[last:m.start()]))
            tokens.append(('f', m.group(1)))
            last = m.end()
        if last < len(fmt):
            tokens.append(('t', fmt[last:]))
        run_xml = []
        for kind, val in tokens:
            if kind == 't':
                run_xml.append(f'<w:r><w:t xml:space="preserve">{xml_escape(val)}</w:t></w:r>')
            else:
                fld = 'PAGE' if val == 'n' else 'NUMPAGES'
                run_xml.append(
                    '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
                    f'<w:r><w:instrText xml:space="preserve"> {fld} \\* MERGEFORMAT </w:instrText></w:r>'
                    '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
                    '<w:r><w:t>1</w:t></w:r>'
                    '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
                )
        parts.append(''.join(run_xml))
    body = ''.join(parts) if parts else '<w:r><w:t xml:space="preserve"></w:t></w:r>'
    jc = align if align in ('left', 'center', 'right') else 'center'
    return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            f'<w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="{jc}"/></w:pPr>{body}</w:p>'
            f'</w:ftr>')


def _sect_pr_xml(page: Dict) -> str:
    """Buduje <w:sectPr> z marginesami, formatem, header/footer reference."""
    fmt = page.get('format', 'A4')
    w_mm, h_mm = PAGE_FORMATS_MM.get(fmt, PAGE_FORMATS_MM['A4'])
    if page.get('orientation', 'portrait') == 'landscape':
        w_mm, h_mm = h_mm, w_mm
    pgsz = f'<w:pgSz w:w="{_mm_to_twip(w_mm)}" w:h="{_mm_to_twip(h_mm)}"/>'
    mar = (f'<w:pgMar w:top="{_mm_to_twip(page["margin_top_mm"])}" '
           f'w:right="{_mm_to_twip(page["margin_right_mm"])}" '
           f'w:bottom="{_mm_to_twip(page["margin_bottom_mm"])}" '
           f'w:left="{_mm_to_twip(page["margin_left_mm"])}" '
           f'w:header="567" w:footer="567" w:gutter="0"/>')
    # Title-page = pierwsza strona inna (bez numeru)
    titlepg = ''
    if page.get('page_numbering') and page.get('page_number_from', 1) > 1:
        titlepg = '<w:titlePg/>'
    # Header/footer references
    refs = (
        '<w:headerReference w:type="first" r:id="rIdH1"/>'
        '<w:footerReference w:type="first" r:id="rIdF1"/>'
        '<w:headerReference w:type="default" r:id="rIdH2"/>'
        '<w:footerReference w:type="default" r:id="rIdF2"/>'
    )
    return f'<w:sectPr>{refs}{pgsz}{mar}{titlepg}<w:cols w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>'


def _document_xml(body_xml: str, page: Dict) -> str:
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<w:body>'
            + body_xml +
            _sect_pr_xml(page) +
            '</w:body></w:document>')


# ─── GŁÓWNA FUNKCJA: build_docx ──────────────────────────────────

def build_docx(blocks: List[Dict], meta: Dict = None, page: Optional[Dict] = None) -> bytes:
    """Buduje plik DOCX (bytes).

    blocks: lista dictów {type, text}
    meta:   {'title', 'creator'} (opcjonalnie)
    page:   ustawienia strony (DEFAULT_PAGE jako baza, override dowolnych kluczy)
    """
    p = _merge_page(page)
    if not blocks:
        blocks = [{'type': 'p', 'text': '(pusty dokument)'}]

    body = ''.join(_render_block(b) for b in blocks)
    doc_xml = _document_xml(body, p)

    styles = _styles_xml(
        font_family=p['font_family'],
        font_size_pt=p['font_size_pt'],
        line_spacing=p['line_spacing'],
        spacing_after_pt=p['paragraph_spacing_after_pt'],
        justify=p.get('justify_default', 'both'),
    )

    # Header/footer dla pierwszej strony — puste jeśli page_number_from > 1
    header_first = _header_xml(p.get('header_text', '') if p.get('page_number_from', 1) == 1 else '')
    footer_first = _footer_xml_with_pagenum(
        text=p.get('footer_text', '') if p.get('page_number_from', 1) == 1 else '',
        page_number_format=p.get('page_number_format', 'Strona {n} z {total}'),
        align=p.get('page_number_align', 'center'),
        show_pagenum=bool(p.get('page_numbering')) and p.get('page_number_from', 1) == 1,
    )
    header_def = _header_xml(p.get('header_text', ''))
    footer_def = _footer_xml_with_pagenum(
        text=p.get('footer_text', ''),
        page_number_format=p.get('page_number_format', 'Strona {n} z {total}'),
        align=p.get('page_number_align', 'center'),
        show_pagenum=bool(p.get('page_numbering')),
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', CONTENT_TYPES)
        z.writestr('_rels/.rels', ROOT_RELS)
        z.writestr('word/_rels/document.xml.rels', DOC_RELS)
        z.writestr('word/styles.xml', styles)
        z.writestr('word/header1.xml', header_first)
        z.writestr('word/footer1.xml', footer_first)
        z.writestr('word/header2.xml', header_def)
        z.writestr('word/footer2.xml', footer_def)
        z.writestr('word/document.xml', doc_xml)
    return buf.getvalue()


# ─── KONWERSJA HTML → BLOCKS ─────────────────────────────────────

def html_to_blocks(html: str) -> List[Dict]:
    """Konwersja HTML → lista bloków DOCX.

    Obsługuje: h1..h4, p, strong/b, em/i, u, ul/li, ol/li, hr, br, div,
    text-align: left/center/right/justify.
    """
    if not html:
        return []
    # Wyrzuć skrypty/style
    html = re.sub(r'<(script|style)[^>]*>.*?</\1>', '', html, flags=re.S | re.I)
    html = re.sub(r'<!--.*?-->', '', html, flags=re.S)

    # Pre-process inline: <strong>/<b> → **, <em>/<i> → *, <u> → __
    html = re.sub(r'<(strong|b)\b[^>]*>(.*?)</\1>', r'**\2**', html, flags=re.S | re.I)
    html = re.sub(r'<(em|i)\b[^>]*>(.*?)</\1>', r'*\2*', html, flags=re.S | re.I)
    html = re.sub(r'<u\b[^>]*>(.*?)</u>', r'__\1__', html, flags=re.S | re.I)
    # <br> → \n
    html = re.sub(r'<br\s*/?>', '\n', html, flags=re.I)
    # <a href="X">Y</a> → Y (X)
    html = re.sub(r'<a\b[^>]*href="([^"]+)"[^>]*>(.*?)</a>', r'\2 (\1)', html, flags=re.S | re.I)
    # &nbsp; itp.
    html = (html.replace('&nbsp;', ' ').replace('&amp;', '&')
                 .replace('&lt;', '<').replace('&gt;', '>')
                 .replace('&quot;', '"'))

    blocks: List[Dict] = []

    # Wyszukaj sekwencje block-level (h1..h4, p, div, ul, ol, hr, table)
    pat = re.compile(r'<(h[1-4]|p|div|ul|ol|hr|table)([^>]*)>(.*?)</\1>|<hr\s*/?>', re.S | re.I)
    pos = 0

    def _flush_text(t: str):
        t = re.sub(r'<[^>]+>', '', t)
        t = t.strip()
        if t:
            blocks.append({'type': 'p', 'text': t})

    last = 0
    for m in pat.finditer(html):
        if m.start() > last:
            _flush_text(html[last:m.start()])
        if m.group(0).lower().startswith('<hr'):
            blocks.append({'type': 'hr', 'text': ''})
            last = m.end()
            continue
        tag = m.group(1).lower()
        attrs = m.group(2) or ''
        content = m.group(3) or ''

        if tag in ('ul',):
            items = re.findall(r'<li\b[^>]*>(.*?)</li>', content, flags=re.S | re.I)
            text = '\n'.join(re.sub(r'<[^>]+>', '', it).strip() for it in items if it.strip())
            if text:
                blocks.append({'type': 'list', 'text': text})
        elif tag in ('ol',):
            items = re.findall(r'<li\b[^>]*>(.*?)</li>', content, flags=re.S | re.I)
            text = '\n'.join(re.sub(r'<[^>]+>', '', it).strip() for it in items if it.strip())
            if text:
                blocks.append({'type': 'ol', 'text': text})
        elif tag == 'table':
            # Bardzo prosty render — każda komórka osobnym akapitem (DOCX MVP bez tabel)
            rows = re.findall(r'<tr\b[^>]*>(.*?)</tr>', content, flags=re.S | re.I)
            for row in rows:
                cells = re.findall(r'<t[dh]\b[^>]*>(.*?)</t[dh]>', row, flags=re.S | re.I)
                line = ' | '.join(re.sub(r'<[^>]+>', '', c).strip() for c in cells)
                if line.strip():
                    blocks.append({'type': 'p', 'text': line})
        elif tag in ('h1', 'h2', 'h3', 'h4'):
            clean = re.sub(r'<[^>]+>', '', content).strip()
            if clean:
                blocks.append({'type': tag, 'text': clean})
        else:
            clean = re.sub(r'<[^>]+>', '', content).strip()
            if not clean:
                last = m.end()
                continue
            al = re.search(r'text-align\s*:\s*(\w+)', attrs)
            if al:
                a = al.group(1).lower()
                if a == 'center':
                    blocks.append({'type': 'p_center', 'text': clean})
                elif a == 'right':
                    blocks.append({'type': 'p_right', 'text': clean})
                elif a == 'justify':
                    blocks.append({'type': 'p_justify', 'text': clean})
                else:
                    blocks.append({'type': 'p', 'text': clean})
            elif 'petitum' in attrs.lower():
                blocks.append({'type': 'p_petitum', 'text': clean})
            else:
                blocks.append({'type': 'p', 'text': clean})
        last = m.end()

    if last < len(html):
        _flush_text(html[last:])

    return blocks


# ─── KONWERSJA MARKDOWN → BLOCKS ─────────────────────────────────

def md_to_blocks(md: str) -> List[Dict]:
    if not md:
        return []
    blocks = []
    paragraphs = re.split(r'\n\s*\n', md.strip())
    for para in paragraphs:
        para = para.strip()
        if not para:
            continue
        if para.startswith('#### '):
            blocks.append({'type': 'h4', 'text': para[5:].strip()})
        elif para.startswith('### '):
            blocks.append({'type': 'h3', 'text': para[4:].strip()})
        elif para.startswith('## '):
            blocks.append({'type': 'h2', 'text': para[3:].strip()})
        elif para.startswith('# '):
            blocks.append({'type': 'h1', 'text': para[2:].strip()})
        elif re.match(r'^[-*]\s+', para, re.M):
            items = [ln for ln in para.split('\n') if re.match(r'^[-*]\s+', ln)]
            text = '\n'.join(re.sub(r'^[-*]\s+', '', ln) for ln in items)
            blocks.append({'type': 'list', 'text': text})
        elif re.match(r'^\d+\.\s+', para, re.M):
            items = [ln for ln in para.split('\n') if re.match(r'^\d+\.\s+', ln)]
            text = '\n'.join(re.sub(r'^\d+\.\s+', '', ln) for ln in items)
            blocks.append({'type': 'ol', 'text': text})
        elif re.match(r'^[-=_]{3,}\s*$', para):
            blocks.append({'type': 'hr', 'text': ''})
        else:
            blocks.append({'type': 'p', 'text': para})
    return blocks


# ─── BUDOWANIE KOMPARYCJI Z DANYCH SPRAWY ────────────────────────

def build_komparycja_blocks(case: Dict) -> List[Dict]:
    """Buduje typową komparycję pisma procesowego z danych sprawy."""
    kd = case.get('klient_dane', {}) or {}
    sd = case.get('sprawa_dane', {}) or {}
    klient_imie = kd.get('imie', '') or ''
    klient_nazwisko = kd.get('nazwisko', '') or ''
    klient_firma = kd.get('firma', '') or ''
    if kd.get('typ') == 'firma' and klient_firma:
        klient_pelny = klient_firma
    else:
        klient_pelny = (klient_imie + ' ' + klient_nazwisko).strip() or case.get('klient', '—')
    adres = ', '.join([x for x in [kd.get('adres'), (kd.get('kod_pocztowy', '') + ' ' + kd.get('miasto', '')).strip()] if x and x.strip()])
    ident = kd.get('nip') if kd.get('typ') == 'firma' else kd.get('pesel')

    blocks = []
    blocks.append({'type': 'p_right', 'text': f'Cieszyn, dnia {case.get("ostatnia_czynnosc", "—")}'})
    blocks.append({'type': 'spacer', 'text': ''})
    sad = case.get('sad') or case.get('organ') or '—'
    blocks.append({'type': 'p_bold', 'text': sad})
    if sd.get('wydzial'):
        blocks.append({'type': 'p', 'text': sd['wydzial']})
    blocks.append({'type': 'spacer', 'text': ''})
    blocks.append({'type': 'p', 'text': f'**Sygnatura akt: {case.get("sygnatura", "—")}**'})
    blocks.append({'type': 'spacer', 'text': ''})
    rola = case.get('rola', 'strona')
    blocks.append({'type': 'p', 'text': f'**{rola.capitalize()}:** {klient_pelny}'})
    if adres:
        blocks.append({'type': 'p_indent', 'text': adres})
    if ident:
        ident_lab = 'NIP' if kd.get('typ') == 'firma' else 'PESEL'
        blocks.append({'type': 'p_indent', 'text': f'{ident_lab}: {ident}'})
    if case.get('strona_przeciw'):
        blocks.append({'type': 'spacer', 'text': ''})
        blocks.append({'type': 'p', 'text': f'**Strona przeciwna:** {case["strona_przeciw"]}'})
        if sd.get('pelnomocnik_przeciw'):
            blocks.append({'type': 'p_indent', 'text': f'reprezentowana przez: {sd["pelnomocnik_przeciw"]}'})
    blocks.append({'type': 'spacer', 'text': ''})
    return blocks


# ─── KONWERSJA DOCX → HTML (do importu w edytorze) ───────────────

import xml.etree.ElementTree as _ET

_WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
_REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
_W = '{%s}' % _WORD_NS
_R = '{%s}' % _REL_NS


def docx_to_html(docx_bytes: bytes) -> str:
    """Konwersja DOCX → HTML (oparta na ElementTree, stdlib only).

    Obsługuje:
    - akapity (<w:p>) z poziomem nagłówków (Heading1..4) i justowaniem
    - runi (<w:r>) z bold/italic/underline/strikethrough/sub/sup
    - <w:t> z atrybutem xml:space="preserve", <w:br>, <w:tab>, <w:noBreakHyphen>
    - hiperlinki (<w:hyperlink>)
    - content controls / SDT (<w:sdt>) — wypakowuje zawartość <w:sdtContent>
    - tabele (<w:tbl>) → <table><tr><td>...</td></tr></table>
    - listy (akapity ze stylem ListBullet/ListNumber)
    """
    try:
        with zipfile.ZipFile(io.BytesIO(docx_bytes), 'r') as z:
            xml_bytes = z.read('word/document.xml')
            try:
                rels_bytes = z.read('word/_rels/document.xml.rels')
            except KeyError:
                rels_bytes = b''
    except Exception as e:
        return f'<p>(błąd otwarcia DOCX: {xml_escape(str(e))})</p>'
    try:
        root = _ET.fromstring(xml_bytes)
    except Exception as e:
        return f'<p>(błąd parsowania XML: {xml_escape(str(e))})</p>'

    # Wczytaj relationshipy (dla linków)
    rels = {}
    if rels_bytes:
        try:
            rels_root = _ET.fromstring(rels_bytes)
            for rel in rels_root:
                rid = rel.get('Id')
                target = rel.get('Target')
                if rid and target:
                    rels[rid] = target
        except Exception:
            pass

    body = root.find(_W + 'body')
    if body is None:
        return '<p>(brak elementu body w DOCX)</p>'

    out = []
    _docx_process_block_children(body, out, rels)
    html = '\n'.join(out).strip()
    # Post-process: złącz sąsiadujące <li> w <ul>
    html = re.sub(r'(<li\b[^>]*>.*?</li>\s*)+',
                  lambda m: '<ul>' + m.group(0).strip() + '</ul>',
                  html, flags=re.S)
    # Usuń puste paragrafy <p><br></p> na początku i końcu
    html = re.sub(r'^(\s*<p>\s*<br>\s*</p>\s*)+', '', html)
    html = re.sub(r'(\s*<p>\s*<br>\s*</p>\s*)+$', '', html)
    return html or '<p></p>'


def _docx_local(tag: str) -> str:
    """Wyciągnij localname z tagu z namespace."""
    if '}' in tag:
        return tag.split('}', 1)[1]
    return tag


def _docx_process_block_children(parent, out, rels):
    """Iteruj po blokach: <w:p>, <w:tbl>, <w:sdt> — w kolejności dokumentowej."""
    for child in parent:
        tag = _docx_local(child.tag)
        if tag == 'p':
            out.append(_docx_paragraph_to_html(child, rels))
        elif tag == 'tbl':
            out.append(_docx_table_to_html(child, rels))
        elif tag == 'sdt':
            # Content control — rozwiń zawartość
            sdt_content = child.find(_W + 'sdtContent')
            if sdt_content is not None:
                _docx_process_block_children(sdt_content, out, rels)
        elif tag == 'sectPr':
            continue  # ustawienia sekcji — pomijamy
        else:
            # Nieznany blok — spróbuj zejść głębiej
            _docx_process_block_children(child, out, rels)


def _docx_paragraph_to_html(p_elem, rels) -> str:
    style = ''
    align = ''
    indent_left = 0
    ppr = p_elem.find(_W + 'pPr')
    if ppr is not None:
        pstyle = ppr.find(_W + 'pStyle')
        if pstyle is not None:
            style = pstyle.get(_W + 'val', '')
        jc = ppr.find(_W + 'jc')
        if jc is not None:
            align = jc.get(_W + 'val', '')
        ind = ppr.find(_W + 'ind')
        if ind is not None:
            try:
                indent_left = int(ind.get(_W + 'left', '0') or '0')
            except ValueError:
                indent_left = 0

    runs_html = []
    _docx_collect_inline(p_elem, runs_html, rels)
    inner = ''.join(runs_html).strip()
    if not inner:
        inner = '<br>'

    # Mapowanie stylu akapitu na tag
    tag = 'p'
    style_low = style.lower() if style else ''
    if style.startswith('Heading'):
        lvl = style.replace('Heading', '').strip()
        if lvl in ('1', '2', '3', '4'):
            tag = 'h' + lvl
    elif style_low in ('title',):
        tag = 'h1'
    elif style_low in ('subtitle',):
        tag = 'h2'
    # Listy
    is_list_bullet = style_low in ('listbullet', 'listparagraph') and inner != '<br>' and (ppr is not None and ppr.find(_W + 'numPr') is not None)
    # Czy w pPr jest <w:numPr> — wtedy to lista
    has_num = ppr is not None and ppr.find(_W + 'numPr') is not None

    styles_css = []
    if align in ('center', 'right', 'both', 'left'):
        css_al = 'justify' if align == 'both' else align
        styles_css.append(f'text-align:{css_al}')
    if indent_left:
        # 1 cm ≈ 567 twipów
        styles_css.append(f'margin-left:{indent_left / 567:.2f}cm')
    style_attr = f' style="{";".join(styles_css)}"' if styles_css else ''

    if has_num and tag == 'p':
        # Lista — owiń w <li> (potem łączymy w <ul>/<ol> w post-process'ie)
        return f'<li{style_attr}>{inner}</li>'

    return f'<{tag}{style_attr}>{inner}</{tag}>'


def _docx_collect_inline(parent, out, rels):
    """Rekursywnie zbieraj <w:r>, <w:hyperlink>, <w:sdt> jako HTML inline."""
    for child in parent:
        tag = _docx_local(child.tag)
        if tag == 'r':
            html = _docx_run_to_html(child)
            if html:
                out.append(html)
        elif tag == 'hyperlink':
            inner_parts = []
            _docx_collect_inline(child, inner_parts, rels)
            inner = ''.join(inner_parts).strip()
            if not inner:
                continue
            rid = child.get(_R + 'id', '')
            anchor = child.get(_W + 'anchor', '')
            href = rels.get(rid, '')
            if not href and anchor:
                href = '#' + anchor
            if href:
                out.append(f'<a href="{xml_escape(href)}">{inner}</a>')
            else:
                out.append(inner)
        elif tag == 'sdt':
            sdt_content = child.find(_W + 'sdtContent')
            if sdt_content is not None:
                _docx_collect_inline(sdt_content, out, rels)
        elif tag in ('pPr', 'rPr', 'bookmarkStart', 'bookmarkEnd', 'proofErr',
                     'commentRangeStart', 'commentRangeEnd', 'commentReference',
                     'permStart', 'permEnd', 'lastRenderedPageBreak'):
            continue
        else:
            # Inne nieznane elementy — schodzimy głębiej (np. smartTag, customXmlInsRangeStart)
            _docx_collect_inline(child, out, rels)


def _docx_run_to_html(r_elem) -> str:
    rpr = r_elem.find(_W + 'rPr')
    bold = italic = underline = strike = sub = sup = False
    if rpr is not None:
        if rpr.find(_W + 'b') is not None:
            bv = rpr.find(_W + 'b').get(_W + 'val', '1')
            bold = bv not in ('0', 'false', 'off')
        if rpr.find(_W + 'i') is not None:
            iv = rpr.find(_W + 'i').get(_W + 'val', '1')
            italic = iv not in ('0', 'false', 'off')
        u = rpr.find(_W + 'u')
        if u is not None:
            uv = u.get(_W + 'val', 'single')
            underline = uv not in ('none', '0', 'false')
        if rpr.find(_W + 'strike') is not None or rpr.find(_W + 'dstrike') is not None:
            strike = True
        va = rpr.find(_W + 'vertAlign')
        if va is not None:
            v = va.get(_W + 'val', '')
            if v == 'subscript': sub = True
            elif v == 'superscript': sup = True

    parts = []
    for child in r_elem:
        tag = _docx_local(child.tag)
        if tag == 't':
            parts.append(xml_escape(child.text or ''))
        elif tag == 'br':
            br_type = child.get(_W + 'type', '')
            if br_type == 'page':
                parts.append('<br class="ed-pagebreak" data-pb="1">')
            else:
                parts.append('<br>')
        elif tag == 'tab':
            parts.append('&nbsp;&nbsp;&nbsp;&nbsp;')
        elif tag == 'noBreakHyphen':
            parts.append('&#8209;')
        elif tag == 'softHyphen':
            parts.append('&#173;')
        elif tag == 'sym':
            ch = child.get(_W + 'char', '')
            if ch:
                try:
                    parts.append('&#x' + ch + ';')
                except Exception:
                    pass
        elif tag in ('rPr',):
            continue
    txt = ''.join(parts)
    if not txt:
        return ''
    if sub: txt = f'<sub>{txt}</sub>'
    if sup: txt = f'<sup>{txt}</sup>'
    if strike: txt = f'<s>{txt}</s>'
    if underline: txt = f'<u>{txt}</u>'
    if italic: txt = f'<em>{txt}</em>'
    if bold: txt = f'<strong>{txt}</strong>'
    return txt


def _docx_table_to_html(tbl_elem, rels) -> str:
    rows_html = []
    for tr in tbl_elem.findall(_W + 'tr'):
        cells_html = []
        for tc in tr.findall(_W + 'tc'):
            cell_parts = []
            _docx_process_block_children(tc, cell_parts, rels)
            cell_inner = '\n'.join(cell_parts).strip() or '&nbsp;'
            cells_html.append(f'<td style="border:1px solid #c0bcb4;padding:5pt 8pt;vertical-align:top">{cell_inner}</td>')
        rows_html.append(f'<tr>{"".join(cells_html)}</tr>')
    return ('<table style="border-collapse:collapse;width:100%;margin:10pt 0">'
            '<tbody>' + ''.join(rows_html) + '</tbody></table>')


if __name__ == '__main__':
    # Smoke test
    blocks = [
        {'type': 'h1', 'text': 'APELACJA'},
        {'type': 'p_right', 'text': 'Cieszyn, dnia 20 maja 2026 r.'},
        {'type': 'h2', 'text': 'Petitum'},
        {'type': 'p_petitum', 'text': 'Na podstawie art. 444 KPK **zaskarżam w całości** wyrok SO w B-B z 22.04.2026.'},
        {'type': 'h2', 'text': 'Uzasadnienie'},
        {'type': 'p', 'text': 'To jest test akapitu z **wytłuszczonym** fragmentem i *kursywą*.'},
        {'type': 'list', 'text': 'punkt pierwszy\npunkt drugi\npunkt trzeci'},
        {'type': 'hr', 'text': ''},
        {'type': 'p_right', 'text': '(podpis)'},
    ]
    page = {
        'header_text': 'Apelacja — sygn. II K 1329/25',
        'footer_text': '',
        'page_numbering': True,
        'page_number_from': 2,
        'line_spacing': 1.5,
        'font_size_pt': 12,
    }
    data = build_docx(blocks, page=page)
    with open('test_output.docx', 'wb') as f:
        f.write(data)
    print(f'Zapisano test_output.docx ({len(data)} bajtów)')
