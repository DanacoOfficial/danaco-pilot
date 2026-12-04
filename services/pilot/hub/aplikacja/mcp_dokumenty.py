# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Serwer MCP (stdio) „hub-dokumenty” — tekst dokumentów biurowych z akt dla czatu Huba.

AUDYT 15.09.2026: w realnej rozmowie Operatora model trafił w aktach na DOCX i narzędzie
Read odmówiło („cannot read binary files”). W katalogach spraw leży ok. 700 plików
DOCX/DOC/RTF, a pliki `.txt` obok ma tylko to, co Operator przesłał spinaczem. Silnik
LexAI Pro ma `dokument_docx_na_pdf`, ale to narzędzie ZAPISUJE PDF (w trybach tylko do
odczytu jest zablokowane, w pozostałych wymaga zgody Operatora na zapis do akt).

Ten serwer daje jedno narzędzie tylko do odczytu, `dokument_tekst`: wyciąga tekst
w pamięci, niczego nie zapisuje w aktach i działa wyłącznie w dozwolonych korzeniach
(katalog spraw Huba, repozytorium akt silnika, załączniki czatu). Długie dokumenty
oddaje fragmentami (`od_znaku`, `limit_znakow`).

Uruchamia go Claude Code CLI z konfiguracji `konfiguracja/mcp-lexai.json` interpreterem
Huba (`.venv-ocr`, ma python-docx i pypdf). Protokół: JSON-RPC 2.0, jedna wiadomość
na wiersz (MCP stdio). Bez zależności od pakietu `mcp`.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

WERSJA = '1.0.0'
DOMYSLNE_KORZENIE = os.pathsep.join([
    '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/Katalog spraw procesowych',
    '/danaco-server/danaco-projects/danaco-akta/environments/production/data/akta/cases/repozytorium-akt',
    '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec/_zalaczniki',
])
KORZENIE = [Path(p).resolve() for p in
            os.environ.get('HUB_DOKUMENTY_KORZENIE', DOMYSLNE_KORZENIE).split(os.pathsep) if p]
ROZSZERZENIA = {'.docx', '.doc', '.odt', '.rtf', '.xlsx', '.xls', '.ods', '.pptx', '.odp'}
MAKS_BAJTOW = 50 * 1024 * 1024
LIMIT_DOMYSLNY = 40_000
LIMIT_MAKS = 150_000
_PAMIEC: dict[tuple, str] = {}

NARZEDZIE = {
    'name': 'dokument_tekst',
    'description': (
        'Tekst dokumentu biurowego z akt (DOCX, DOC, ODT, RTF, XLSX, XLS, ODS, PPTX, ODP) — '
        'tylko odczyt, nic nie zapisuje. Używaj zamiast Read, który nie czyta tych plików. '
        'Dozwolone katalogi: katalog spraw procesowych Huba, repozytorium akt silnika, '
        'załączniki czatu. Długi dokument oddawany jest fragmentami: gdy wynik kończy się '
        'znacznikiem [DALSZA CZĘŚĆ], wywołaj ponownie z podanym od_znaku. '
        'PDF czytaj narzędziem Read albo dokument_tekst_pdf silnika.'),
    'inputSchema': {
        'type': 'object',
        'properties': {
            'sciezka': {'type': 'string', 'description': 'Ścieżka bezwzględna pliku.'},
            'od_znaku': {'type': 'integer', 'minimum': 0,
                         'description': 'Początek fragmentu (domyślnie 0).'},
            'limit_znakow': {'type': 'integer', 'minimum': 1000, 'maximum': LIMIT_MAKS,
                             'description': f'Długość fragmentu (domyślnie {LIMIT_DOMYSLNY}).'},
        },
        'required': ['sciezka'],
        'additionalProperties': False,
    },
    'annotations': {'title': 'Tekst dokumentu z akt', 'readOnlyHint': True,
                    'destructiveHint': False, 'openWorldHint': False},
}


class BladOdczytu(Exception):
    pass


def _log(tekst: str) -> None:
    print(f'[hub-dokumenty] {tekst}', file=sys.stderr, flush=True)


def _sprawdz_sciezke(surowa: str) -> Path:
    if not isinstance(surowa, str) or not surowa.strip():
        raise BladOdczytu('Brak ścieżki pliku.')
    p = Path(surowa.strip())
    if not p.is_absolute():
        raise BladOdczytu('Podaj ścieżkę bezwzględną (zaczynającą się od /).')
    try:
        r = p.resolve(strict=True)
    except (FileNotFoundError, RuntimeError, OSError):
        raise BladOdczytu(f'Plik nie istnieje: {p}')
    if not any(r == k or k in r.parents for k in KORZENIE):
        raise BladOdczytu('Plik leży poza dozwolonymi katalogami akt: '
                          + '; '.join(str(k) for k in KORZENIE))
    if any(cz.startswith('.') for cz in r.relative_to(next(k for k in KORZENIE
                                                         if r == k or k in r.parents)).parts):
        raise BladOdczytu('Pliki i katalogi ukryte (z kropką) nie są udostępniane.')
    if not r.is_file():
        raise BladOdczytu(f'To nie jest plik: {r}')
    if r.suffix.lower() not in ROZSZERZENIA:
        raise BladOdczytu(f'Nieobsługiwany typ „{r.suffix or "brak"}”. Obsługiwane: '
                          + ', '.join(sorted(x.lstrip(".") for x in ROZSZERZENIA))
                          + '. PDF i pliki tekstowe czytaj narzędziem Read.')
    if r.stat().st_size > MAKS_BAJTOW:
        raise BladOdczytu('Plik jest większy niż 50 MB.')
    return r


def _docx_w_kolejnosci(sciezka: Path) -> str:
    import docx  # python-docx
    from docx.table import Table
    from docx.text.paragraph import Paragraph
    d = docx.Document(str(sciezka))
    czesci: list[str] = []
    try:
        naglowek = '\n'.join(a.text for a in d.sections[0].header.paragraphs if a.text.strip())
        if naglowek:
            czesci.append(f'[NAGŁÓWEK]\n{naglowek}\n[/NAGŁÓWEK]')
    except Exception:  # noqa: BLE001 — nagłówek jest dodatkiem
        pass
    for el in d.element.body.iterchildren():
        znacznik = el.tag.rsplit('}', 1)[-1]
        if znacznik == 'p':
            czesci.append(Paragraph(el, d).text)
        elif znacznik == 'tbl':
            for wiersz in Table(el, d).rows:
                komorki = []
                for k in wiersz.cells:
                    t = k.text.strip().replace('\n', ' ')
                    if not komorki or komorki[-1] != t:   # scalone komórki powtarzają tekst
                        komorki.append(t)
                czesci.append('| ' + ' | '.join(komorki) + ' |')
    try:
        stopka = '\n'.join(a.text for a in d.sections[-1].footer.paragraphs if a.text.strip())
        if stopka:
            czesci.append(f'[STOPKA]\n{stopka}\n[/STOPKA]')
    except Exception:  # noqa: BLE001
        pass
    return '\n'.join(czesci)


def _soffice(sciezka: Path) -> str:
    soffice = shutil.which('soffice') or shutil.which('libreoffice')
    if not soffice:
        raise BladOdczytu('Brak LibreOffice na serwerze — nie da się odczytać tego typu pliku.')
    roz = sciezka.suffix.lower()
    cel = {'.xlsx': 'csv:Text - txt - csv (StarCalc):44,34,76,1',
           '.xls': 'csv:Text - txt - csv (StarCalc):44,34,76,1',
           '.ods': 'csv:Text - txt - csv (StarCalc):44,34,76,1',
           '.pptx': 'pdf', '.odp': 'pdf'}.get(roz, 'txt:Text (encoded):UTF8')
    with tempfile.TemporaryDirectory(prefix='hub-dokumenty-') as tmp:
        profil = Path(tmp) / 'profil'
        wynik = subprocess.run(
            [soffice, f'-env:UserInstallation=file://{profil}', '--headless',
             '--convert-to', cel, '--outdir', tmp, str(sciezka)],
            capture_output=True, timeout=120)
        pliki = [x for x in Path(tmp).iterdir() if x.is_file()]
        if not pliki:
            _log(f'soffice bez wyniku ({wynik.returncode}): {wynik.stderr[-300:]!r}')
            raise BladOdczytu('LibreOffice nie przetworzył pliku (uszkodzony albo zabezpieczony hasłem?).')
        plik = pliki[0]
        if plik.suffix.lower() == '.pdf':
            from pypdf import PdfReader
            return '\n\n'.join(f'[SLAJD {i}]\n{(s.extract_text() or "").strip()}'
                               for i, s in enumerate(PdfReader(str(plik)).pages, 1))
        return plik.read_text(encoding='utf-8', errors='replace')


def _tekst(sciezka: Path) -> str:
    st = sciezka.stat()
    klucz = (str(sciezka), st.st_mtime_ns, st.st_size)
    if klucz in _PAMIEC:
        return _PAMIEC[klucz]
    tekst = None
    if sciezka.suffix.lower() == '.docx':
        try:
            tekst = _docx_w_kolejnosci(sciezka)
        except Exception as blad:  # noqa: BLE001 — np. Strict OOXML: próba przez LibreOffice
            _log(f'python-docx {sciezka.name}: {type(blad).__name__}: {blad}')
    if tekst is None:
        tekst = _soffice(sciezka)
    tekst = tekst.lstrip('﻿').replace('\r\n', '\n').replace('\x00', '')
    probka = tekst[:20_000]
    smieci = sum(1 for z in probka if z == '�' or (ord(z) < 32 and z not in '\n\t\f'))
    if probka and smieci > len(probka) * 0.05:
        raise BladOdczytu('Plik wygląda na uszkodzony — wyciągnięty tekst jest nieczytelny.')
    if len(_PAMIEC) > 64:
        _PAMIEC.clear()
    _PAMIEC[klucz] = tekst
    return tekst


def dokument_tekst(argumenty: dict) -> str:
    sciezka = _sprawdz_sciezke(argumenty.get('sciezka'))
    try:
        od = max(0, int(argumenty.get('od_znaku') or 0))
        limit = int(argumenty.get('limit_znakow') or LIMIT_DOMYSLNY)
    except (TypeError, ValueError):
        raise BladOdczytu('od_znaku i limit_znakow muszą być liczbami całkowitymi.')
    limit = min(max(limit, 1000), LIMIT_MAKS)
    try:
        tekst = _tekst(sciezka)
    except subprocess.TimeoutExpired:
        raise BladOdczytu('Przekroczony czas odczytu pliku (120 s).')
    calosc = len(tekst)
    if calosc == 0 or not tekst.strip():
        return (f'[dokument_tekst] {sciezka}\nDokument nie zawiera tekstu do wyciągnięcia '
                '(np. sam obraz albo skan). Powiedz o tym Operatorowi.')
    if od >= calosc:
        raise BladOdczytu(f'od_znaku={od} jest poza dokumentem (długość {calosc} znaków).')
    do = min(calosc, od + limit)
    if do < calosc:
        nl = tekst.rfind('\n', od + limit // 2, do)   # nie tnij w pół akapitu
        if nl > od:
            do = nl + 1
    naglowek = f'[dokument_tekst] {sciezka} · znaki {od}–{do} z {calosc}'
    stopka = (f'\n[DALSZA CZĘŚĆ: wywołaj dokument_tekst z od_znaku={do}]' if do < calosc
              else '\n[KONIEC DOKUMENTU]')
    return f'{naglowek}\n\n{tekst[od:do]}{stopka}'


def _odpowiedz(id_, wynik=None, blad=None) -> None:
    w = {'jsonrpc': '2.0', 'id': id_}
    if blad is not None:
        w['error'] = blad
    else:
        w['result'] = wynik
    sys.stdout.write(json.dumps(w, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def _obsluz(wiad: dict) -> None:
    metoda = wiad.get('method')
    id_ = wiad.get('id')
    parametry = wiad.get('params') or {}
    if id_ is None:              # powiadomienie (np. notifications/initialized) — bez odpowiedzi
        return
    if metoda == 'initialize':
        _odpowiedz(id_, {
            'protocolVersion': parametry.get('protocolVersion') or '2025-06-18',
            'capabilities': {'tools': {'listChanged': False}},
            'serverInfo': {'name': 'hub-dokumenty', 'version': WERSJA},
            'instructions': ('Tekst dokumentów biurowych z akt (DOCX, DOC, ODT, RTF, arkusze, '
                             'prezentacje) — tylko odczyt. Narzędzie dokument_tekst.'),
        })
    elif metoda == 'ping':
        _odpowiedz(id_, {})
    elif metoda == 'tools/list':
        _odpowiedz(id_, {'tools': [NARZEDZIE]})
    elif metoda == 'tools/call':
        nazwa = parametry.get('name')
        if nazwa != NARZEDZIE['name']:
            _odpowiedz(id_, blad={'code': -32602, 'message': f'Nieznane narzędzie: {nazwa}'})
            return
        try:
            tekst = dokument_tekst(parametry.get('arguments') or {})
            _odpowiedz(id_, {'content': [{'type': 'text', 'text': tekst}], 'isError': False})
        except BladOdczytu as b:
            _odpowiedz(id_, {'content': [{'type': 'text', 'text': f'Błąd: {b}'}], 'isError': True})
        except Exception as b:  # noqa: BLE001
            _log(f'wyjątek: {type(b).__name__}: {b}')
            _odpowiedz(id_, {'content': [{'type': 'text',
                                          'text': f'Błąd odczytu: {type(b).__name__}'}],
                             'isError': True})
    elif metoda in ('resources/list', 'prompts/list'):
        _odpowiedz(id_, {metoda.split('/')[0]: []})
    else:
        _odpowiedz(id_, blad={'code': -32601, 'message': f'Metoda nieobsługiwana: {metoda}'})


def main() -> None:
    for linia in sys.stdin:
        linia = linia.strip()
        if not linia:
            continue
        try:
            wiad = json.loads(linia)
        except json.JSONDecodeError:
            _odpowiedz(None, blad={'code': -32700, 'message': 'Niepoprawny JSON'})
            continue
        for w in (wiad if isinstance(wiad, list) else [wiad]):
            if isinstance(w, dict):
                _obsluz(w)


if __name__ == '__main__':
    main()
