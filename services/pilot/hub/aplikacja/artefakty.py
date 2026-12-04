# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO HUB — moduł ARTEFAKTY (artefakty wygenerowane przez Claude.ai z silnikiem CRS).

Storage: każda sprawa ma swój folder _claude/ wewnątrz katalogu sprawy w SPRAWY_DIR.
Wewnątrz subfoldery per agent (preset key z hub-protokol.js):
    SPRAWY_DIR/
      <sprawa>/
        _claude/
          agent-1-mapa/
            v1_2026-05-25T22-30-15.md
            v1_2026-05-25T22-30-15.docx
            v1_2026-05-25T22-30-15.json
            v2_2026-05-26T09-12-00.md
            v2_2026-05-26T09-12-00.docx
          agent-1-karta/
            ...
          ...

Indeks artefaktów per sprawa jest też w vault.cases[].artefakty[] (lista dict-ów z metadanymi).

Każdy artefakt ma 3 możliwe formaty (wszystkie generowane przy zapisie):
- .md     — pełna odpowiedź Claude (Markdown z sekcjami ## SEKCJA_X)
- .docx   — wersja sformatowana do druku (przez docx_minimal.py)
- .json   — strukturyzowane sekcje wyparsowane z odpowiedzi (do importu w aplikacji)
"""

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

# Skonfigurowane przez serwer (set_root)
_SPRAWY_DIR: Optional[Path] = None


def set_root(sprawy_dir: Path):
    global _SPRAWY_DIR
    _SPRAWY_DIR = Path(sprawy_dir)


def _case_dir(case_folder: str) -> Optional[Path]:
    if not _SPRAWY_DIR:
        return None
    d = _SPRAWY_DIR / case_folder
    return d if d.exists() and d.is_dir() else None


def _claude_dir(case_folder: str, agent_key: Optional[str] = None) -> Optional[Path]:
    """Zwraca SPRAWY_DIR/<case_folder>/_claude/[<agent_key>/], tworząc po drodze."""
    cdir = _case_dir(case_folder)
    if not cdir:
        return None
    out = cdir / '_claude'
    out.mkdir(exist_ok=True)
    if agent_key:
        safe = _safe(agent_key, 80)
        out = out / safe
        out.mkdir(exist_ok=True)
    return out


# ─── B3: transliteracja diakrytyków + slugifikacja (bez WYCINANIA znaków) ──
# Tablica transliteracji polskich znaków na ASCII. Kluczowe: NIE wycinamy
# diakrytyków (co dawało slugi typu „...cie_ki_zaskar_enia"), tylko zamieniamy
# je na odpowiedniki łacińskie.
_TRANSLIT_PL = {
    'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o',
    'ś': 's', 'ż': 'z', 'ź': 'z',
    'Ą': 'A', 'Ć': 'C', 'Ę': 'E', 'Ł': 'L', 'Ń': 'N', 'Ó': 'O',
    'Ś': 'S', 'Ż': 'Z', 'Ź': 'Z',
}


def translit_pl(s: str) -> str:
    """Transliteruje polskie diakrytyki na ASCII (ą→a, ć→c, ę→e, ł→l, ń→n,
    ó→o, ś→s, ż→z, ź→z oraz wielkie litery). Reszta znaków bez zmian."""
    return ''.join(_TRANSLIT_PL.get(ch, ch) for ch in (s or ''))


def slugify(s: str, n: int = 80) -> str:
    """Slug ASCII bez wycinania polskich znaków — najpierw TRANSLITERACJA
    diakrytyków, potem sprowadzenie do [a-z0-9_]. Separatory (spacje, myślniki,
    interpunkcja) → pojedyncze '_'.

    Przykład: „Ścieżki zaskarżenia" → „sciezki_zaskarzenia"
             (a NIE „cie_ki_zaskar_enia" jak przy naiwnym wycinaniu).
    """
    s = translit_pl(s or '')
    s = s.lower()
    s = re.sub(r'[^a-z0-9]+', '_', s)
    s = re.sub(r'_+', '_', s).strip('_')
    return s[:n].rstrip('_') or 'artefakt'


def _safe(s: str, n: int = 80) -> str:
    """Odkaża nazwę na potrzeby ścieżki na dysku. Zachowuje '.', '-', '_'
    (agent_key typu „agent-1-mapa" pozostaje bez zmian), ale NAJPIERW
    transliteruje polskie diakrytyki — dzięki temu etykiety typu
    „Streszczenia dokumentów" dają „Streszczenia_dokumentow" zamiast
    okaleczonego „Streszczenia_dokument_w" (B3: koniec wycinanych znaków)."""
    s = translit_pl(s or '')
    return re.sub(r'[^A-Za-z0-9._\-]+', '_', s)[:n]


# ─── B3: kanoniczny słownik typów artefaktów (snake_case ASCII) ──────────
# Jedno źródło prawdy dla typów opracowań CRS. Konsolidacja katalogów-wariantów
# i walidacja mapy katalogów (integralnosc) opierają się o tę stałą.
CANONICAL_TYPES = (
    'stan_sprawy',
    'streszczenia',
    'metadane',
    'mapa_sprawy',
    'karta_kontrolna',
    'dossier',
    'analiza_prawna',
    'pismo_procesowe',
)

# Aliasy (po slugify) → typ kanoniczny. Obejmuje warianty snake_case, agent_key
# (myślniki stają się '_' po slugify: „agent-1-mapa" → „agent_1_mapa"), etykiety
# polskie oraz stare nazwy eksportów. Dopasowania po prefiksie i tokenach —
# w canonical_type() poniżej.
_TYPE_ALIASES = {
    'stan_sprawy': 'stan_sprawy', 'stan': 'stan_sprawy',
    'streszczenia': 'streszczenia', 'streszczenia_dokumentow': 'streszczenia',
    'metadane': 'metadane', 'metadane_sprawy': 'metadane',
    'mapa_sprawy': 'mapa_sprawy', 'mapa': 'mapa_sprawy', 'agent_1_mapa': 'mapa_sprawy',
    'karta_kontrolna': 'karta_kontrolna', 'karta': 'karta_kontrolna', 'agent_1_karta': 'karta_kontrolna',
    'dossier': 'dossier', 'dossier_sprawy': 'dossier', 'memorandum': 'dossier', 'agent_0_dossier': 'dossier',
    'analiza_prawna': 'analiza_prawna', 'analiza': 'analiza_prawna', 'agent_3_lex': 'analiza_prawna',
    'pismo_procesowe': 'pismo_procesowe', 'agent_8_redaktor': 'pismo_procesowe',
    'pismo': 'pismo_procesowe', 'pismo_brief': 'pismo_procesowe', 'brief': 'pismo_procesowe',
}


def canonical_type(name: str) -> Optional[str]:
    """Mapuje nazwę katalogu-wariantu / agent_key / etykietę na typ kanoniczny
    z CANONICAL_TYPES. Zwraca None, gdy nie rozpoznano (typ pozostaje osobny —
    NIE scalamy na siłę, np. „synteza"/„studio"/„etap_*").

    Kolejność: (1) dokładny alias po slugify, (2) prefiks aliasu (warianty
    z dopiętą sygnaturą: „mapa_sprawy_i_c_136_26"), (3) token kanoniczny
    zawarty w slugu („danaco_core_analiza_prawna_...")."""
    if not name:
        return None
    sl = slugify(name)
    if sl in _TYPE_ALIASES:
        return _TYPE_ALIASES[sl]
    # (2) prefiks — warianty „<typ>_<sygnatura>"
    for alias, canon in _TYPE_ALIASES.items():
        if sl.startswith(alias + '_'):
            return canon
    # (3) token kanoniczny w środku sluga (kolejność: najdłuższe najpierw)
    for canon in sorted(CANONICAL_TYPES, key=len, reverse=True):
        if canon in sl:
            return canon
    return None


def resolve_rel(base: Path, plik_rel: str) -> Optional[Path]:
    """Rozwiązuje ścieżkę względną artefaktu względem katalogu _claude/.

    Zapis artefaktu odkaża nazwę podkatalogu agenta funkcją _safe()
    („Stan sprawy" → „Stan_sprawy"), ale starsze refy w vault.cases[].artefakty[]
    przechowują nazwę ORYGINALNĄ. Dlatego: najpierw próba literalna,
    fallback — pierwszy segment ścieżki przez to samo _safe().
    Zwraca istniejącą ścieżkę lub None. NIE zmienia nic na dysku.
    """
    if not plik_rel:
        return None
    rel = plik_rel.replace('\\', '/')
    p = base / rel
    if p.exists():
        return p
    parts = rel.split('/')
    if len(parts) >= 2:
        alt = base / _safe(parts[0], 80) / '/'.join(parts[1:])
        if alt.exists():
            return alt
    return None


def _ts_now() -> str:
    """Znacznik czasu artefaktu — ZAWSZE UTC z sufiksem 'Z' (B2: jedna strefa).
    Wcześniej datetime.now() (lokalny), co przy równoległym zapisie UTC dawało
    pary plików tej samej wersji przesunięte o strefę (+2h). Format nazwy:
    v{N}_YYYY-MM-DDTHH-MM-SSZ.<ext>. Parsery akceptują też stare nazwy bez 'Z'."""
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H-%M-%SZ')


def _next_version(folder: Path) -> int:
    """v1, v2, v3... — kolejny numer wersji w folderze agenta."""
    if not folder.exists():
        return 1
    vs = []
    for f in folder.iterdir():
        m = re.match(r'^v(\d+)_', f.name)
        if m:
            vs.append(int(m.group(1)))
    return (max(vs) + 1) if vs else 1


# ─── Konwersja MD → DOCX (używa docx_minimal) ────────────────────
def _md_to_docx_bytes(md_text: str, title: str = '') -> bytes:
    """Konwertuje Markdown na DOCX używając docx_minimal.build_docx.
       Parsuje nagłówki (#/##/###), listy (-, 1.), cytaty (>) i akapity."""
    try:
        import docx_minimal
    except Exception:
        return b''

    blocks = []
    if title:
        blocks.append({'type': 'h1', 'text': title})

    lines = (md_text or '').split('\n')
    i = 0
    # docx_minimal obsługuje typ 'list' (BULLET) i 'ol' (NUMERED), pole 'text' = wiersze split('\n')
    bullet_buf = []
    # D-06: ciągłość numeracji ol. Styl ListNumber w Wordzie kontynuuje numerację
    # między KOLEJNYMI akapitami listy (ten sam numId); reset następuje, gdy
    # między elementami pojawi się akapit innego stylu (bullet/normal) lub pusta
    # linia. Aby przeplatane bullet/numbered NIE resetowały numeracji, każdy
    # element numerowany jest scalany z poprzednim blokiem 'ol' tej samej sekcji
    # (pomijając wstawione pomiędzy bloki 'list'/bullet), o ile nie rozdziela ich
    # twardy separator: pusta linia, nagłówek, cytat, hr lub akapit.
    # 'ol_continues' = True tylko bezpośrednio po elemencie numerowanym lub po
    # bulletcie, który sam nastąpił bez twardego separatora od listy numerowanej.
    ol_continues = False

    def flush_bullets():
        nonlocal bullet_buf
        if bullet_buf:
            blocks.append({'type': 'list', 'text': '\n'.join(bullet_buf)})
            bullet_buf = []

    def emit_ol_item(text):
        # Scal z poprzednim blokiem 'ol', jeśli numeracja jest kontynuowana
        # (brak twardego separatora), pomijając wstecz bloki 'list' (bullet).
        nonlocal blocks
        if ol_continues:
            for b in reversed(blocks):
                if b.get('type') == 'ol':
                    b['text'] = b['text'] + '\n' + text
                    return
                if b.get('type') == 'list':
                    continue  # bullet pomiędzy — nie przerywa ciągłości
                break
        blocks.append({'type': 'ol', 'text': text})

    while i < len(lines):
        line = lines[i].rstrip()
        # Nagłówki #..####
        m = re.match(r'^(#{1,4})\s+(.+)$', line)
        if m:
            flush_bullets()
            lvl = len(m.group(1))
            blocks.append({'type': f'h{min(lvl,4)}', 'text': m.group(2)})
            ol_continues = False  # nagłówek = twardy separator sekcji
            i += 1
            continue
        # Bullet list (- / *)
        m = re.match(r'^[\-\*]\s+(.+)$', line)
        if m:
            bullet_buf.append(m.group(1))
            # bullet nie resetuje numeracji — ol_continues pozostaje bez zmian
            i += 1
            continue
        # Numbered list (1. / 2. ...)
        m = re.match(r'^\d+\.\s+(.+)$', line)
        if m:
            flush_bullets()
            emit_ol_item(m.group(1))
            ol_continues = True
            i += 1
            continue
        # Cytat (>)
        if line.startswith('>'):
            flush_bullets()
            blocks.append({'type': 'p_indent', 'text': '„' + line.lstrip('> ').rstrip() + '"'})
            ol_continues = False  # cytat = twardy separator
            i += 1
            continue
        # Linia pozioma
        if re.match(r'^---+\s*$', line):
            flush_bullets()
            blocks.append({'type': 'hr', 'text': ''})
            ol_continues = False
            i += 1
            continue
        # Pusta linia — kończy listy, dodaje spacer
        if not line.strip():
            flush_bullets()
            ol_continues = False  # pusta linia = twardy separator numeracji
            i += 1
            continue
        # Zwykły akapit (skleja kolejne nie-puste linie w jeden akapit)
        flush_bullets()
        para_lines = [line]
        i += 1
        while i < len(lines) and lines[i].strip() and not re.match(r'^(#{1,4})\s+', lines[i]) and not re.match(r'^[\-\*]\s+', lines[i]) and not re.match(r'^\d+\.\s+', lines[i]) and not lines[i].startswith('>'):
            para_lines.append(lines[i].rstrip())
            i += 1
        blocks.append({'type': 'p', 'text': ' '.join(para_lines)})
        # Akapit = twardy separator (jak nagłówek/cytat): kolejny element 'ol'
        # startuje nową numerację i NIE jest przenoszony przed akapit
        # (zachowanie kolejności treści). Zob. uwaga D-06.
        ol_continues = False
    flush_bullets()

    try:
        return docx_minimal.build_docx(blocks)
    except Exception as e:
        # Fallback: pusty docx z surowym tekstem
        try:
            return docx_minimal.build_docx([{'type': 'p', 'text': md_text or '(pusta odpowiedź)'}])
        except Exception:
            return b''


# ─── Ekstrakcja tekstu z DOCX → Markdown (do upload od użytkownika) ──
# Claude.ai potrafi wygenerować artefakt jako DOCX (np. „Mapa sprawy" z pełnymi
# nagłówkami Heading1/Heading2). Funkcja rekonstruuje Markdown z `##` przed
# nagłówkami z Heading1 (sekcje silnika) i `###` z Heading2 — wynik trafia do
# tego samego parsera sekcji co MD pobrany ze schowka.
def docx_to_md(docx_bytes: bytes) -> str:
    """Wyciąga tekst z DOCX (zipfile + parser XML stdlib) i rekonstruuje Markdown.
       Heading1 → `## NAZWA`, Heading2 → `### Nazwa`, akapity → tekst.
       Listy bullet zachowane jako `- punkt`, numerowane jako `1. punkt`.
       Tabele → wiersze pipe-separated (nagłówek + separator).
    """
    if not docx_bytes:
        return ''
    import zipfile, io
    import xml.etree.ElementTree as ET

    W_NS = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'

    try:
        with zipfile.ZipFile(io.BytesIO(docx_bytes)) as zf:
            try:
                xml_bytes = zf.read('word/document.xml')
            except KeyError:
                return ''
    except Exception:
        return ''

    try:
        root = ET.fromstring(xml_bytes)
    except Exception:
        return ''

    body = root.find(W_NS + 'body')
    if body is None:
        return ''

    lines = []

    def para_text(p_elem) -> str:
        """Zbiera cały tekst z <w:p> łącząc <w:t> w jeden string."""
        parts = []
        for t in p_elem.iter(W_NS + 't'):
            if t.text:
                parts.append(t.text)
        return ''.join(parts).strip()

    def para_style(p_elem) -> str:
        pPr = p_elem.find(W_NS + 'pPr')
        if pPr is None:
            return ''
        pStyle = pPr.find(W_NS + 'pStyle')
        if pStyle is None:
            return ''
        return pStyle.get(W_NS + 'val') or ''

    def is_list_item(p_elem) -> Optional[str]:
        """Zwraca 'bullet' / 'number' / None na bazie numPr/listy."""
        pPr = p_elem.find(W_NS + 'pPr')
        if pPr is None:
            return None
        numPr = pPr.find(W_NS + 'numPr')
        if numPr is None:
            return None
        # numId obecne — to jest item listy; heurystyka: szukaj słowa 'bullet' w style/numId
        style = para_style(p_elem).lower()
        if 'bullet' in style or 'wypunkt' in style:
            return 'bullet'
        if 'number' in style or 'numer' in style:
            return 'number'
        # Domyślnie traktuj jako bullet (Claude/Word czesto bez explicit oznaczenia)
        return 'bullet'

    for child in body:
        tag = child.tag
        # Paragraf
        if tag == W_NS + 'p':
            txt = para_text(child)
            if not txt:
                # Pusty paragraf = separator
                if lines and lines[-1] != '':
                    lines.append('')
                continue
            style = para_style(child)
            li = is_list_item(child)
            if style.startswith('Heading') or style in ('Tytul', 'Title'):
                # Heading1 → ## (sekcja silnika), Heading2 → ###, Heading3 → ####
                lvl = 2
                try:
                    n = int(re.search(r'\d+', style).group())
                    lvl = max(2, min(4, n + 1))  # Heading1→h2(##), Heading2→h3(###)
                except Exception:
                    pass
                if style in ('Tytul', 'Title'):
                    lvl = 1
                lines.append('#' * lvl + ' ' + txt)
            elif li == 'bullet':
                lines.append('- ' + txt)
            elif li == 'number':
                lines.append('1. ' + txt)
            else:
                lines.append(txt)
        # Tabela
        elif tag == W_NS + 'tbl':
            rows = []
            for tr in child.findall(W_NS + 'tr'):
                cells = []
                for tc in tr.findall(W_NS + 'tc'):
                    cell_parts = []
                    for p in tc.findall(W_NS + 'p'):
                        t = para_text(p)
                        if t:
                            cell_parts.append(t)
                    cells.append(' '.join(cell_parts).replace('|', '\\|'))
                if cells:
                    rows.append('| ' + ' | '.join(cells) + ' |')
            if rows:
                if lines and lines[-1] != '':
                    lines.append('')
                # Markdown table — pierwszy wiersz traktujemy jako header
                if len(rows) >= 1:
                    lines.append(rows[0])
                    # Separator nagłówka tabeli
                    header_cells_n = rows[0].count('|') - 1
                    lines.append('|' + ' --- |' * header_cells_n)
                    for r in rows[1:]:
                        lines.append(r)
                lines.append('')

    md = '\n'.join(lines).strip()
    # Ścieśnij wielokrotne puste linie
    md = re.sub(r'\n{3,}', '\n\n', md)
    return md


# ─── Heurystyka: powiązanie tytułu/sekcji artefaktu z agent_key silnika ──
# Gdy użytkownik wgrywa DOCX/MD bez wskazania, do którego agenta należy,
# rozpoznajemy po układzie sekcji.
_AGENT_KEY_HINTS = (
    # (agent_key, lista wymaganych sekcji — minimum 1 zgodność)
    ('agent-1-mapa',                  {'IDENTYFIKACJA', 'STAN_FAKTYCZNY', 'KALENDARIUM', 'ENTITY_TRACKING', 'TIMELINE_AS_PROOF'}),
    ('agent-1-karta',                 {'KARTA_KOMPLETNOSC', 'BRAKI_AKT', 'DOWODY_ZABEZPIECZONE', 'PISMA_W_DRODZE', 'REKOMENDACJA_AKT'}),
    ('agent-2-dekonstrukcja',         {'DEKONSTRUKCJA', 'SPRZECZNOSCI_INTER_DICTA', 'PRZEMILCZENIA', 'ATAK_NORMATYWNY'}),
    ('agent-3-lex',                   {'PRZEPISY_BAZOWE', 'ORZECZNICTWO', 'LINIE_ORZECZNICZE', 'LEX_TRACE'}),
    ('agent-4-subsumpcja-klasyczna',  {'SUBSUMPCJA_KOTWICE', 'WARIANT_A', 'WARIANT_B', 'WARIANT_C', 'KANDYDACI_ARMATY'}),
    ('agent-5-subsumpcja-kreatywna',  {'LEX_SPECIALIS_UKRYTA', 'KLAUZULE_GENERALNE', 'SYNTEZA_MIEDZYGALEZIOWA', 'WYKLADNIA_KONSTYTUCYJNA', 'ARGUMENT_Z_ZASAD'}),
    ('agent-6-contra',                {'ATAK_NA_FAKTY', 'ATAK_NA_DOWODY', 'ATAK_NA_NORME', 'PLAN_OBRONY'}),
    ('agent-7-brief',                 {'BRIEF_PETITUM', 'BRIEF_ZARZUTY', 'BRIEF_DOWODY'}),
    ('agent-8-redaktor',              {'PISMO_KOMPARYCJA', 'PISMO_PETITUM', 'PISMO_UZASADNIENIE'}),
    ('agent-9-audyt',                 {'GATE_0', 'GATE_1', 'GATE_2', 'GATE_3', 'GATE_4', 'GATE_5', 'GATE_6', 'KONKLUZJA_AUDYTU'}),
    ('agent-0-orchestrator',          {'SYNTEZA_STRATEGICZNA', 'ARMATA_GLOWNA', 'ARMATA_ZAPASOWA', 'DECYZJA_OPERATORA'}),
    # Dossier (memorandum na rozprawę) — osobny agent_key, osobna teczka w _claude/.
    # Dzięki temu pliki Memorandum NIE mieszają się z plikami Syntezy w Analizie prawnej.
    ('agent-0-dossier',               {'METRYKA', 'STAN_FAKTYCZNY_W_PIGULCE', 'MAPA_DOWODOW', 'AMUNICJA_PROCESOWA', 'LINIA_PRZECIWNIKA_I_RIPOSTY', 'PYTANIA_I_WNIOSKI', 'CHECKLISTA_NA_ROZPRAWE'}),
    ('danaco-strategia',              {'MAPA_DECYZYJNA', 'TIMELINE_KLIENTA', 'LISTA_PISM', 'KOSZTORYS', 'KAMIENIE_MILOWE'}),
    ('danaco-proc',                   {'WLASCIWOSC', 'DOPUSZCZALNOSC', 'TERMINY', 'OPLATY', 'MAPA_FORUM', 'BLOKADY'}),
    ('danaco-render',                 {'WERSJA_SAD', 'WERSJA_KLIENT', 'UWAGI_FORMATOWANIE'}),
    ('danaco-zarzuty',                {'ZARZUTY_MATERIALNE', 'ZARZUTY_PROCESOWE', 'HIERARCHIA_ZARZUTOW', 'GRANICE_ZASKARZENIA'}),
    ('danaco-mowa',                   {'PLAN_PRZESLUCHANIA_WLASNY', 'PLAN_PRZESLUCHANIA_OBCY', 'ANTI_CROSS', 'MOWA_KONCOWA'}),
    ('danaco-egzekucja',              {'WNIOSEK_KLAUZULA', 'WNIOSEK_EGZEKUCYJNY', 'SPOSOBY_EGZEKUCJI', 'SKARGA_767', 'KOSZTY_KOMORNICZE'}),
    ('danaco-koszty',                 {'OPLATA_SADOWA', 'TAKSA_ADWOKACKA', 'KOSZTY_BIEGLYCH', 'OPLATY_KANCELARYJNE', 'RAZEM_KOSZTY'}),
)

def detect_agent_key(sekcje_keys: list) -> Optional[str]:
    """Zwraca najlepiej pasujący agent_key dla listy sekcji (## NAZWA) z artefaktu.
       Wybór: agent z największą liczbą trafień >= 2 (lub 1 jeśli unikalne dla niego).
       None gdy żaden próg nie spełniony."""
    if not sekcje_keys:
        return None
    s = set(sekcje_keys)
    best_key, best_hits = None, 0
    for ak, hints in _AGENT_KEY_HINTS:
        hits = len(s & hints)
        if hits > best_hits:
            best_key, best_hits = ak, hits
    return best_key if best_hits >= 2 else (best_key if best_hits == 1 and len(s) <= 3 else None)


# ─── Parser sekcji Markdown (## NAZWA_SEKCJI ...) ────────────────
SECTION_RE = re.compile(r'^##\s+([A-Z_]+)\s*$', re.MULTILINE)


def parse_sections(md_text: str) -> dict:
    """Dziel odpowiedź Claude po nagłówkach `## NAZWA_SEKCJI`.
       Zwraca dict {nazwa: tekst}."""
    if not md_text:
        return {}
    out = {}
    matches = list(SECTION_RE.finditer(md_text))
    if not matches:
        return {'_RAW': md_text}
    for i, m in enumerate(matches):
        name = m.group(1)
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(md_text)
        out[name] = md_text[start:end].strip()
    return out


# ─── Zapis nowego artefaktu ──────────────────────────────────────
# Mapowanie agent_key → przyjazna nazwa pliku w głównym folderze sprawy.
# Dzięki temu pliki opracowań są widoczne dla Claude'a (i innych narzędzi)
# w głównym katalogu sprawy, nie tylko schowane w _claude/<agent>/.
# Wersje są sufiksowane jako _v{N} (np. Mapa_sprawy_v1.pdf, Mapa_sprawy_v2.pdf).
FRIENDLY_NAMES = {
    'agent-1-mapa':                  'Mapa_sprawy',
    'agent-1-karta':                 'Karta_kontrolna',
    'agent-0-orchestrator':          'Synteza_strategiczna',
    'agent-0-dossier':               'Dossier_sprawy',     # Memorandum
    'agent-2-dekonstrukcja':         'Analiza_2_Dekonstrukcja',
    'agent-3-lex':                   'Analiza_3_LEX',
    'agent-4-subsumpcja-klasyczna':  'Analiza_4_Subsumpcja_klasyczna',
    'agent-5-subsumpcja-kreatywna':  'Analiza_5_Subsumpcja_kreatywna',
    'agent-6-contra':                'Analiza_6_Contra',
    'agent-7-brief':                 'Pismo_brief',
    'agent-8-redaktor':              'Pismo_procesowe',
    'agent-9-audyt':                 'Audyt_pisma',
}


def _friendly_log(msg: str) -> None:
    """Loguje ostrzeżenie o przyjaznych kopiach — przez logger jeśli jest
    skonfigurowany, w przeciwnym wypadku print (zachowanie dotychczasowe)."""
    try:
        import logging
        logger = logging.getLogger('danaco.artefakty')
        if logger.handlers or logging.getLogger().handlers:
            logger.warning(msg)
            return
    except Exception:
        pass
    print(msg)


def _save_friendly_copies(case_folder: str, agent_key: str, ver: int,
                          docx_bytes: Optional[bytes],
                          pdf_bytes: Optional[bytes],
                          md_content: str) -> tuple:
    """Zapisuje "przyjazne" kopie opracowania w GŁÓWNYM folderze sprawy (nie w _claude/).
    Dzięki temu Claude / Eksplorator widzi pliki bez wchodzenia w podfolder _claude/.
    Zwraca krotkę (saved, errors):
      saved  — lista zapisanych ścieżek (relatywnych do folderu sprawy),
      errors — lista dict-ów {format, error} dla kopii, których nie udało się zapisać
               (D-05: aby HUB mógł pokazać ostrzeżenie zamiast cichego połknięcia)."""
    cdir = _case_dir(case_folder)
    if not cdir:
        return [], [{'format': 'all', 'error': 'Folder sprawy nie znaleziony'}]
    # Opracowania CRS (mapa/karta/analiza/memorandum) trafiają do podfolderu
    # "Danaco Artefakt" (czytelne dla operatora; wykluczone ze skanu akt).
    adir = cdir / 'Danaco Artefakt'
    errors = []
    try:
        adir.mkdir(exist_ok=True)
    except Exception as e:
        _friendly_log(f'[friendly_copy] mkdir Danaco Artefakt fail: {e}')
        errors.append({'format': 'mkdir', 'error': str(e)})
        adir = cdir
    sub = 'Danaco Artefakt/' if adir != cdir else ''
    friendly = FRIENDLY_NAMES.get(agent_key)
    if not friendly:
        # Nieznany agent — używamy klucza jako nazwy (sanityzacja)
        friendly = re.sub(r'[^A-Za-z0-9_-]+', '_', agent_key)
    base_name = f'{friendly}_v{ver}'
    saved = []
    # PDF (priorytet — najlepszy dla podglądu i druku)
    if pdf_bytes:
        try:
            p = adir / f'{base_name}.pdf'
            p.write_bytes(pdf_bytes)
            saved.append(f'{sub}{p.name}')
        except Exception as e:
            _friendly_log(f'[friendly_copy] PDF fail: {e}')
            errors.append({'format': 'pdf', 'error': str(e)})
    # DOCX (edytowalny, branding Danaco gdy oryginalny)
    if docx_bytes:
        try:
            p = adir / f'{base_name}.docx'
            p.write_bytes(docx_bytes)
            saved.append(f'{sub}{p.name}')
        except Exception as e:
            _friendly_log(f'[friendly_copy] DOCX fail: {e}')
            errors.append({'format': 'docx', 'error': str(e)})
    # MD (surowa treść — pomocna dla Claude do dalszej analizy)
    if md_content:
        try:
            p = adir / f'{base_name}.md'
            p.write_text(md_content, encoding='utf-8')
            saved.append(f'{sub}{p.name}')
        except Exception as e:
            _friendly_log(f'[friendly_copy] MD fail: {e}')
            errors.append({'format': 'md', 'error': str(e)})
    return saved, errors


def rebuild_manifest(case_folder: str) -> Optional[dict]:
    """Buduje/odświeża <sprawa>/_claude/manifest.json — indeks wersji per typ
    kanoniczny. Skanuje wszystkie podkatalogi agentów, mapuje je przez
    canonical_type(), zlicza wersje (vN) i najnowszą. Zwraca dict manifestu
    lub None, gdy brak katalogu _claude. Best-effort, nie rzuca."""
    cdir = _case_dir(case_folder)
    if not cdir:
        return None
    base = cdir / '_claude'
    if not base.exists():
        return None
    typy: dict = {}
    for agent_dir in sorted(base.iterdir()):
        if not agent_dir.is_dir():
            continue
        canon = canonical_type(agent_dir.name) or agent_dir.name
        vers = set()
        for f in agent_dir.iterdir():
            if not f.is_file():
                continue
            m = re.match(r'^v(\d+)_', f.name)
            if m:
                vers.add(int(m.group(1)))
        if not vers:
            continue
        rec = typy.setdefault(canon, {'wersje': set(), 'katalogi': set()})
        rec['wersje'] |= vers
        rec['katalogi'].add(agent_dir.name)
    manifest = {
        'case_folder': case_folder,
        'zaktualizowano': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
        'typy': {
            k: {
                'wersje': sorted(v['wersje']),
                'najnowsza': max(v['wersje']),
                'katalogi': sorted(v['katalogi']),
            } for k, v in sorted(typy.items())
        },
    }
    try:
        mp = base / 'manifest.json'
        tmp = base / 'manifest.json.tmp'
        tmp.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
        tmp.replace(mp)
    except Exception as e:
        _friendly_log(f'[manifest] zapis nieudany: {e}')
    return manifest


def save_artefakt(case_folder: str, agent_key: str, md_content: str,
                  format_in: str = 'md', preset_label: str = '', title: str = '',
                  original_docx_bytes: bytes = None,
                  original_pdf_bytes: bytes = None) -> dict:
    """Zapisuje artefakt — MD + DOCX + PDF + JSON (sekcje) — w SPRAWY_DIR/<sprawa>/_claude/<agent>/.
       DODATKOWO kopiuje "przyjazne" wersje (PDF/DOCX/MD) do GŁÓWNEGO folderu sprawy
       z nazwą typu Mapa_sprawy_v1.pdf — dzięki temu Claude i inne narzędzia widzą
       opracowania bez wchodzenia w techniczny podfolder _claude/.

       Args:
         original_docx_bytes — gdy operator wgrywa gotowy DOCX (np. z Danaco LexAI Pro
           który ma branding, logo, tabele, fonty) — zapisz go BEZ REGENERACJI.
           W przeciwnym wypadku (gdy Claude zwrócił tylko MD) DOCX jest generowany
           przez _md_to_docx_bytes (uproszczona wersja bez brandingu).
         original_pdf_bytes — gdy operator wgrywa PDF (preferowany format dla
           podglądu — natywny iframe w przeglądarce, branding gwarantowany).
           PDF jest preferowanym formatem dla artefaktów Danaco HUB.
    """
    folder = _claude_dir(case_folder, agent_key)
    if not folder:
        raise ValueError(f'Sprawa nie znaleziona: {case_folder}')
    # Nazwa katalogu NA DYSKU (po _safe) — refy zwracane do vault muszą wskazywać
    # realny katalog, inaczej skan spójności raportuje fałszywe broken refs.
    dir_key = folder.name

    ver = _next_version(folder)
    ts = _ts_now()
    base = f'v{ver}_{ts}'
    aid = f'A-{ver}-{datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")}'

    # 1) MD — surowa odpowiedź Claude
    md_path = folder / f'{base}.md'
    md_path.write_text(md_content or '', encoding='utf-8')

    # 2) JSON — strukturyzowane sekcje (do importu i quick-view w UI)
    sekcje = parse_sections(md_content or '')
    json_meta = {
        'id': aid,
        'wersja': ver,
        'agent': agent_key,
        'preset_label': preset_label,
        'data_utworzenia': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
        'case_folder': case_folder,
        'title': title or preset_label or agent_key,
        'sekcje_klucze': list(sekcje.keys()),
        'rozmiar_md_zn': len(md_content or ''),
        'docx_source': 'original' if original_docx_bytes else 'generated_from_md',
        'has_pdf': bool(original_pdf_bytes),
    }
    json_path = folder / f'{base}.json'
    json_path.write_text(json.dumps({
        'meta': json_meta,
        'sekcje': sekcje,
    }, ensure_ascii=False, indent=2), encoding='utf-8')

    # 3) DOCX — preferuj ORYGINALNY plik wgrany przez operatora
    # (zachowuje branding Danaco HUB: logo, fonty, tabele, marginesy, nagłówki/stopki).
    # Fallback do _md_to_docx_bytes tylko gdy nie podano oryginału.
    docx_path = folder / f'{base}.docx'
    docx_bytes = None
    if original_docx_bytes:
        try:
            docx_path.write_bytes(original_docx_bytes)
            docx_bytes = original_docx_bytes
        except Exception as e:
            print(f'[save_artefakt] błąd zapisu oryginalnego DOCX: {e}, fallback do generowanego')
    if not docx_bytes:
        docx_bytes = _md_to_docx_bytes(md_content or '', title=title or preset_label or agent_key)
        if docx_bytes:
            docx_path.write_bytes(docx_bytes)

    # 4) PDF — preferowany format dla podglądu (natywny iframe, gwarantowany branding)
    # Zapisujemy gdy wgrany przez operatora; w przeciwnym wypadku trzeba użyć LibreOffice
    # (endpoint /api/case/.../artefakt-pdf konwertuje DOCX→PDF on-demand).
    pdf_path = folder / f'{base}.pdf'
    pdf_saved = False
    if original_pdf_bytes:
        try:
            pdf_path.write_bytes(original_pdf_bytes)
            pdf_saved = True
        except Exception as e:
            print(f'[save_artefakt] błąd zapisu oryginalnego PDF: {e}')

    # 5) PRZYJAZNE KOPIE w głównym folderze sprawy — dla Claude'a i innych narzędzi
    # które przeglądają katalog spraw. Plik w _claude/ pozostaje (historia wersji + JSON
    # sekcji), a w głównym folderze pojawia się Mapa_sprawy_v1.pdf, Karta_kontrolna_v1.pdf itd.
    friendly_files = []
    friendly_errors = []
    try:
        friendly_files, friendly_errors = _save_friendly_copies(
            case_folder, agent_key, ver,
            docx_bytes=docx_bytes,
            pdf_bytes=original_pdf_bytes if pdf_saved else None,
            md_content=md_content or '')
    except Exception as e:
        _friendly_log(f'[save_artefakt] friendly copies fail: {e}')
        friendly_errors = [{'format': 'all', 'error': str(e)}]

    # 6) MANIFEST — odśwież indeks wersji per typ kanoniczny (automatyzacja).
    try:
        rebuild_manifest(case_folder)
    except Exception as e:
        _friendly_log(f'[save_artefakt] manifest fail: {e}')

    return {
        'id': aid,
        'wersja': ver,
        'agent': agent_key,
        'preset_label': preset_label,
        'data_utworzenia': json_meta['data_utworzenia'],
        'title': json_meta['title'],
        'sekcje_klucze': json_meta['sekcje_klucze'],
        'rozmiar_md_zn': json_meta['rozmiar_md_zn'],
        # Ścieżki względne do _claude/<agent>/ — z nazwą katalogu PO _safe()
        'plik_md':   f'{dir_key}/{base}.md',
        'plik_json': f'{dir_key}/{base}.json',
        'plik_docx': f'{dir_key}/{base}.docx' if docx_bytes else None,
        'plik_pdf':  f'{dir_key}/{base}.pdf' if pdf_saved else None,
        # Lista nazw przyjaznych kopii zapisanych w głównym folderze sprawy
        # (relatywnych do SPRAWY_DIR/<sprawa>/). Claude widzi te pliki bezpośrednio.
        'friendly_copies': friendly_files,
        # D-05: lista nieudanych kopii {format, error} — pusta gdy wszystko OK.
        # HUB może pokazać ostrzeżenie, gdy lista jest niepusta.
        'friendly_errors': friendly_errors,
    }


def list_artefakty(case_folder: str) -> list:
    """Skanuje folder _claude/* i zwraca wszystkie artefakty per sprawa."""
    cdir = _case_dir(case_folder)
    if not cdir:
        return []
    base = cdir / '_claude'
    if not base.exists():
        return []
    out = []
    for agent_dir in sorted(base.iterdir()):
        if not agent_dir.is_dir():
            continue
        agent_key = agent_dir.name
        # Grupuj pliki po base name (bez rozszerzenia)
        groups = {}
        for f in agent_dir.iterdir():
            if not f.is_file():
                continue
            m = re.match(r'^(v\d+_\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z?)\.(md|docx|json|pdf)$', f.name)
            if not m:
                continue
            base_name = m.group(1)
            ext = m.group(2)
            groups.setdefault(base_name, {})[ext] = f.name
        for base_name, files in sorted(groups.items(), reverse=True):
            # Wczytaj meta z JSON jeśli jest
            meta = {}
            if 'json' in files:
                try:
                    j = json.loads((agent_dir / files['json']).read_text(encoding='utf-8'))
                    meta = j.get('meta', {})
                except Exception:
                    pass
            # Wyciągnij wersję z base_name
            m = re.match(r'^v(\d+)_(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z?)$', base_name)
            ver = int(m.group(1)) if m else 0
            ts = m.group(2) if m else ''
            out.append({
                'id':              meta.get('id') or f'{agent_key}__{base_name}',
                'wersja':          ver,
                'agent':           agent_key,
                'preset_label':    meta.get('preset_label') or agent_key,
                'data_utworzenia': meta.get('data_utworzenia') or ts.replace('T', ' '),
                'title':           meta.get('title') or agent_key,
                'sekcje_klucze':   meta.get('sekcje_klucze', []),
                'rozmiar_md_zn':   meta.get('rozmiar_md_zn', 0),
                'plik_md':   f'{agent_key}/{files["md"]}'   if 'md'   in files else None,
                'plik_json': f'{agent_key}/{files["json"]}' if 'json' in files else None,
                'plik_docx': f'{agent_key}/{files["docx"]}' if 'docx' in files else None,
                'plik_pdf':  f'{agent_key}/{files["pdf"]}'  if 'pdf'  in files else None,
            })
    # Sortowanie: po dacie utworzenia DESC
    out.sort(key=lambda a: a.get('data_utworzenia', ''), reverse=True)
    return out


# ─── Eksporty silnika (danaco-canvas/) → rekord artefaktu HUB ────
# Silnik (studio.generuj) zapisuje PDF-y do <sprawa>/danaco-canvas/ i rejestruje je
# w vault.cases[].artefakty[] jako {typ, format, sciezka, sha256, wersja} (projekcja
# z danaco_most/skrzynka.py). Te wpisy NIE mają plik_md/title/agent, więc były
# niewidoczne na liście artefaktów (która do tej pory czytała wyłącznie _claude/).
# Poniższe mapowania pozwalają wyemitować dla nich rekord, którego oczekuje frontend
# (title + agent — do filtrowania per sekcja przez __artMatchSection/agent_key).
#
# typ eksportu (skrzynka.py: 'mapa_sprawy','karta_kontrolna','analiza_prawna',
# 'memorandum'/'dossier', 'pismo_*') → agent_key sekcji HUB.
_CANVAS_TYP_AGENT = {
    'mapa_sprawy':       'agent-1-mapa',
    'mapa':              'agent-1-mapa',
    'karta_kontrolna':   'agent-1-karta',
    'karta':             'agent-1-karta',
    'analiza_prawna':    'agent-3-lex',
    'analiza':           'agent-3-lex',
    'synteza':           'agent-0-orchestrator',
    'memorandum':        'agent-0-dossier',
    'dossier':           'agent-0-dossier',
    # TYPE 5 — Draft pisma (konspekt A–G nowego modelu); domyka R-8 (był gubiony).
    'draft_pisma':       'agent-8-redaktor',
    'draft':             'agent-8-redaktor',
}

_CANVAS_TYP_TITLE = {
    'mapa_sprawy':       'Mapa sprawy',
    'mapa':              'Mapa sprawy',
    'karta_kontrolna':   'Karta kontrolna',
    'karta':             'Karta kontrolna',
    'analiza_prawna':    'Analiza prawna',
    'analiza':           'Analiza prawna',
    'synteza':           'Synteza strategiczna',
    'memorandum':        'Memorandum / Dossier sprawy',
    'dossier':           'Memorandum / Dossier sprawy',
    'draft_pisma':       'Draft pisma',
    'draft':             'Draft pisma',
}


def _canvas_typ_agent(typ: str) -> str:
    """Mapuje typ eksportu silnika na agent_key sekcji HUB.
    Dla 'pismo_*' (np. 'pismo_apelacja') → agent-8-redaktor. Nieznane typy
    przepuszcza jako-jest (frontend dopasuje aliasowo lub pokaże poza sekcjami)."""
    t = str(typ or '').strip().lower()
    if t in _CANVAS_TYP_AGENT:
        return _CANVAS_TYP_AGENT[t]
    if t.startswith('pismo'):
        return 'agent-8-redaktor'
    return t


def _canvas_typ_title(typ: str) -> str:
    t = str(typ or '').strip().lower()
    if t in _CANVAS_TYP_TITLE:
        return _CANVAS_TYP_TITLE[t]
    if t.startswith('pismo'):
        return 'Pismo procesowe'
    # Ładny tytuł z surowego typu: 'pismo_apelacja' → 'Pismo apelacja'
    return (str(typ or 'Artefakt').replace('_', ' ').strip().capitalize()) or 'Artefakt'


def _eksport_na_rekord(e: dict) -> Optional[dict]:
    """Konwertuje wpis vault.cases[].artefakty[] (eksport silnika z danaco-canvas/)
    na rekord w formacie listy artefaktów HUB. Zwraca None, gdy brak ścieżki."""
    if not isinstance(e, dict):
        return None
    sciezka = e.get('sciezka') or ''
    fname = str(sciezka).replace('\\', '/').split('/')[-1] if sciezka else ''
    if not fname:
        return None
    typ = e.get('typ') or ''
    ver = e.get('wersja')
    try:
        ver = int(ver)
    except (TypeError, ValueError):
        ver = 0
    agent = _canvas_typ_agent(typ)
    return {
        'id':              f'canvas__{agent}__v{ver}__{fname}',
        'wersja':          ver,
        'agent':           agent,
        'typ':             typ,
        'preset_label':    _canvas_typ_title(typ),
        'data_utworzenia': e.get('data') or e.get('data_utworzenia') or '',
        'title':           _canvas_typ_title(typ),
        'sekcje_klucze':   [],
        'rozmiar_md_zn':   0,
        # .md zapisany przez silnik OBOK PDF (studio.generuj → eksport.plik_md) —
        # domyka R-4: HUB renderuje treść artefaktu w oknie. Sama nazwa pliku;
        # serwowany z danaco-canvas/ przez /api/case/{id}/canvas-file?f=<nazwa>.
        'plik_md':   (str(e.get('plik_md')).replace('\\', '/').split('/')[-1] if e.get('plik_md') else None),
        'plik_json': None,
        'plik_docx': None,
        'plik_pdf':  None,
        # Pełna ścieżka eksportu; frontend wyciąga z niej nazwę pliku i woła
        # /api/case/{id}/canvas-file?f=<nazwa>. sha256/format zachowane do podglądu.
        'sciezka':   sciezka,
        'format':    (e.get('format') or fname.split('.')[-1] if '.' in fname else ''),
        'sha256':    e.get('sha256'),
        '_zrodlo':   'silnik',
    }


def list_artefakty_polaczone(case_folder: str, vault_case: Optional[dict] = None) -> list:
    """Łączy artefakty z _claude/ (list_artefakty) z eksportami silnika zapisanymi
    w vault.cases[].artefakty[] (PDF-y z danaco-canvas/). Dzięki temu panel
    artefaktów pokazuje KOMPLET wytworzonych dokumentów, nie tylko te wklejone
    ręcznie z czatu Claude.

    Deduplikacja: gdy ten sam dokument istnieje równolegle w _claude/ i jako eksport
    silnika (ten sam agent + wersja), preferowany jest rekord _claude/ (ma plik_md/
    sekcje/podgląd), a eksport silnika jest pomijany.
    """
    claude = list_artefakty(case_folder)
    eksporty = (vault_case or {}).get('artefakty') if isinstance(vault_case, dict) else None
    if not isinstance(eksporty, list) or not eksporty:
        return claude
    # Klucze (agent, wersja) już obecne z _claude/ — by nie dublować.
    seen = {(str(a.get('agent') or '').lower(), a.get('wersja')) for a in claude}
    out = list(claude)
    for e in eksporty:
        rek = _eksport_na_rekord(e)
        if not rek:
            continue
        if (str(rek.get('agent') or '').lower(), rek.get('wersja')) in seen:
            continue
        out.append(rek)
    out.sort(key=lambda a: a.get('data_utworzenia', ''), reverse=True)
    return out


def get_canvas_file_path(case_folder: str, fname: str) -> Optional[Path]:
    """Pobiera ścieżkę do pliku eksportu silnika z <sprawa>/danaco-canvas/.
    Sanityzacja: dozwolona TYLKO sama nazwa pliku (bez separatorów/.. ucieczek);
    wynik musi mieścić się w katalogu danaco-canvas/ sprawy."""
    cdir = _case_dir(case_folder)
    if not cdir:
        return None
    if not fname:
        return None
    # Tylko nazwa pliku — żadnych ścieżek, separatorów ani ucieczek ../
    # (NUL i znaki sterujące także odrzucamy). Bariera bezpieczeństwa to
    # dodatkowo containment po resolve() poniżej.
    if ('..' in fname or '/' in fname or '\\' in fname
            or fname.startswith('.') or '\x00' in fname
            or any(ord(ch) < 32 for ch in fname)):
        return None
    base = cdir / 'danaco-canvas'
    fp = base / fname
    try:
        base_r = base.resolve()
        fp = fp.resolve()
        if fp.parent != base_r and base_r not in fp.parents:
            return None
    except Exception:
        return None
    return fp if fp.exists() and fp.is_file() else None


def get_artefakt_path(case_folder: str, plik_rel: str) -> Optional[Path]:
    """Pobiera ścieżkę do pliku artefaktu (sanityzacja po względem _claude/)."""
    cdir = _case_dir(case_folder)
    if not cdir:
        return None
    base = cdir / '_claude'
    # Nie pozwól na .. ucieczki
    if '..' in plik_rel or plik_rel.startswith('/') or plik_rel.startswith('\\'):
        return None
    fp = resolve_rel(base, plik_rel)
    if not fp:
        return None
    try:
        fp = fp.resolve()
        if base.resolve() not in fp.parents:
            return None
    except Exception:
        return None
    return fp if fp.exists() and fp.is_file() else None


def delete_artefakt(case_folder: str, plik_rel: str) -> bool:
    """Usuwa cały zestaw plików artefaktu (md + json + docx) na podstawie jednego z plików.
       GRACEFUL: jeśli plik nie istnieje, zwraca True (vault entry będzie i tak usunięty)."""
    cdir = _case_dir(case_folder)
    if not cdir:
        return False
    base = cdir / '_claude'
    if '..' in plik_rel:
        return False
    # Wytnij base name (bez rozszerzenia) — rozwiązywanie z fallbackiem _safe()
    p = resolve_rel(base, plik_rel)
    if not p:
        # GRACEFUL: plik nie znaleziony na dysku, ale to OK — vault entry będzie usunięty
        # (może być stara wersja artefaktu, starych plików, albo zaśmieciło się)
        return True
    stem = p.stem
    parent = p.parent
    deleted = 0
    for ext in ('md', 'json', 'docx', 'pdf'):
        f = parent / f'{stem}.{ext}'
        if f.exists():
            try:
                f.unlink()
                deleted += 1
            except Exception:
                pass
    # Zwrócj True nawet jeśli deleted==0 (graceful cleanup vault entry)
    return True


# ─── Konwersja DOCX → PDF (LibreOffice headless jeśli dostępny) ──
def docx_to_pdf(docx_path: Path) -> Optional[bytes]:
    """Konwertuje DOCX na PDF używając LibreOffice headless (`soffice --convert-to pdf`).
       Zwraca bytes PDF lub None jeśli LibreOffice niedostępne (frontend zrobi fallback `window.print`)."""
    if not docx_path or not docx_path.exists():
        return None
    import subprocess
    import tempfile
    import shutil

    # Sprawdź czy soffice jest dostępne
    soffice = shutil.which('soffice') or shutil.which('libreoffice')
    if not soffice:
        # Sprawdź typowe ścieżki Windows
        for cand in [
            r'C:\Program Files\LibreOffice\program\soffice.exe',
            r'C:\Program Files (x86)\LibreOffice\program\soffice.exe',
        ]:
            if Path(cand).exists():
                soffice = cand
                break
    if not soffice:
        return None

    with tempfile.TemporaryDirectory() as tmp:
        try:
            subprocess.run(
                [soffice, '--headless', '--convert-to', 'pdf', '--outdir', tmp, str(docx_path)],
                check=True, timeout=60, capture_output=True
            )
            pdf_path = Path(tmp) / (docx_path.stem + '.pdf')
            if pdf_path.exists():
                return pdf_path.read_bytes()
        except Exception:
            return None
    return None
