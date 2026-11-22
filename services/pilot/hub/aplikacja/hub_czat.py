#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Czat operatora z modelem (belka boczna + dymek awatara).

Backend czatu: każda wiadomość operatora = jedno bezokienkowe wywołanie
Claude Code (`claude -p`) z kontynuacją rozmowy przez --resume (sesja CLI).
Autoryzacja subskrypcją (OAuth) — identycznie jak obserwator zleceń,
bez klucza API. Stdlib only — zgodnie z konwencją serwer_hub.py.

Endpointy (montowane w serwer_hub.py):
  GET  /api/czat-live/status → łączność: ścieżka programu, wersja, konto
  POST /api/czat-live        → {wiadomosc, sesja?, sprawa?, model?, pamiec?,
                                id_biegu?, udostepnienie?}
                               (udostepnienie = id rozmowy z aktywnym
                               udostępnieniem katalogu Operatora —
                               hub_udostepnienia: nota + --add-dir + RW)
                               → {ok, odpowiedz, sesja, koszt_usd, model,
                                  tryb, pliki_pamieci_zmienione}
  POST /api/czat-live/stop   → {id_biegu} → przerwanie bieżącej wymiany
                               (terminate procesu claude); wymiana zwraca
                               wtedy {ok:false, przerwano:true}
  POST /api/czat-live/pauza  → {id_biegu} → wstrzymanie wymiany (SIGSTOP);
                               czas pauzy wydłuża skuteczny limit biegu
  POST /api/czat-live/wznow  → {id_biegu} → wznowienie wymiany (SIGCONT)
  POST /api/czat-live/plik   → {nazwa, content_base64, sprawa?} → zapis
                               załącznika czatu na dysku (zapisuje BACKEND,
                               nie model — patrz obsluz_plik)
  GET  /api/czat-live/skille → lista skilli (~/.claude/skills + marketplace)

Kontekst sprawy: gdy operator ma otwartą sprawę, frontend przekazuje jej id
(pole `sprawa`). Przy pierwszej wiadomości sesji — oraz zawsze, gdy operator
przełączył sprawę — do wiadomości doklejany jest zwięzły blok kontekstu
z vault.json (sygnatura, strony, etap, status, folder akt), dzięki czemu
model wie, nad czym pracuje operator, i umie sięgnąć do akt narzędziami.

Rola systemowa (--append-system-prompt): stała tożsamość asystenta
operatora Danaco — patrz ROLA_SYSTEMOWA niżej. Plik nadrzędny (edytowalny
przez operatora, wygrywa nad wbudowaną stałą):
  /danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/czat-rola.txt

Instrukcja systemowa Danaco (Etap 5): gdy plik
konfiguracja/instrukcja-systemowa.txt ma treść rzeczową (poza liniami
komentarza #), prompt systemowy jest składany od zera (--system-prompt):
instrukcja główna + instrukcja-czat.txt (dodatek kanałowy, jeśli
niepusty) + blok trybu pamięci. Plik pusty = tryb dotychczasowy
(--append-system-prompt z rolą i blokiem trybu pamięci).

Tryby pamięci (Etap 6, pole `pamiec` żądania; domyślnie 'sesja'):
  incognito / sesja — zakaz wszystkich zapisów plikowych,
  sprawa            — zapis wyłącznie w 'Katalog spraw procesowych/**',
  system            — nadto pamięć systemowa pamiec/system/**.
Egzekwowanie TWARDE regułami permissions Claude Code (claude --settings
konfiguracja/pamiec-tryby/<tryb>.settings.json) — czat NIE używa już
--dangerously-skip-permissions; w trybie -p odmowa uprawnienia jest
twardym odrzuceniem wywołania narzędzia. Warstwa miękka: blok trybu
pamięci w prompcie systemowym (nawigacja, nie zabezpieczenie).
Dziennik interakcji (pisze backend): pamiec/dziennik.jsonl oraz
<folder sprawy>/_pamiec/dziennik.jsonl, gdy dotyczy sprawy.
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import signal
import subprocess
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path

import miejsce_code_cli

BASE = Path(__file__).parent                      # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja
HUB_ROOT = BASE.parent                            # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub
VAULT = Path(os.environ.get('DANACO_VAULT', '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/app/vault.json'))
PLIK_ROLI = HUB_ROOT / 'konfiguracja' / 'czat-rola.txt'
PLIK_SESJI = BASE / '_czat_sesje.json'            # sesja CLI → id ostatniej sprawy
LIMIT_CZASU_S = int(os.environ.get('DANACO_CZAT_LIMIT_CZASU', '300'))


def _agenty_konfig(kanal: str) -> dict:
    """Parametry agentowe z panelu administracyjnego (konfiguracja/agenty.json).

    Czytane przy każdej wymianie — zmiany z Ustawień działają bez restartu.
    Brak/uszkodzenie pliku = puste (obowiązują wartości domyślne kanału)."""
    try:
        dane = json.loads((KONFIGURACJA / 'agenty.json').read_text(encoding='utf-8'))
        sekcja = dane.get(kanal)
        return sekcja if isinstance(sekcja, dict) else {}
    except (OSError, ValueError):
        return {}

# Etap 5/6 — instrukcje systemowe Danaco i tryby pamięci.
KONFIGURACJA = HUB_ROOT / 'konfiguracja'
MIEJSCE_CZATU = 'pilot/hub-czat'   # konfiguracja Code CLI czatu w danaco-config
PLIK_INSTR_SYS = KONFIGURACJA / 'instrukcja-systemowa.txt'
PLIK_INSTR_CZAT = KONFIGURACJA / 'instrukcja-czat.txt'
PLIK_INSTR_JEZ = KONFIGURACJA / 'instrukcja-jezykowa.txt'
PLIK_INSTR_KONTRAKT = KONFIGURACJA / 'instrukcja-kontraktowa.txt'
PLIK_INSTR_TOZSAMOSC = KONFIGURACJA / 'tozsamosc-rozmowcy.txt'
KATALOG_TRYBOW = KONFIGURACJA / 'pamiec-tryby'    # <tryb>.settings.json
KATALOG_PAMIECI = HUB_ROOT / 'pamiec'             # pamięć globalna Hub
PAMIEC_SYSTEM = KATALOG_PAMIECI / 'system'        # fakty globalne (.md)
PLIK_DZIENNIKA = KATALOG_PAMIECI / 'dziennik.jsonl'
KATALOG_SPRAW = HUB_ROOT / 'Katalog spraw procesowych'
TRYB_DOMYSLNY = 'sesja'
TRYBY_PAMIECI = ('incognito', 'sesja', 'sprawa', 'system', 'rozszerzony',
                 'serwisowy')
# Tryby dopuszczalne per rozmowa, ale NIGDY jako tryb domyślny nowych rozmów
# (serwisowy = naprawy aplikacji Hub — wybierany wyłącznie świadomie w oknie).
TRYBY_NIEDOMYSLNE = ('serwisowy',)

# Modele dopuszczone do wyboru z okna czatu (alias CLI → etykieta).
MODELE = {
    'haiku':  'Haiku 4.5',
    'sonnet': 'Sonnet 5',
    'opus':   'Opus 5',
    'fable':  'Fable 5',
}
# Alias zostaje kluczem (zapisuje go panel administracyjny i agenty.json),
# ale do CLI idzie pełny identyfikator tam, gdzie alias CLI 2.1.207 wskazuje
# starszy model ('opus' → claude-opus-4-8). Decyzja Operatora 15.09.2026:
# analizy na Opus 5 z wysiłkiem High.
# Decyzja Operatora 14.10.2026: wszyscy agenci Danaco Core działają na Opus 5.5.
# Każdy bieg czatu dostaje `--model claude-opus-5-5` niezależnie od wyboru
# w oknie i od agenty.json; alias z okna decyduje już tylko o wysiłku.
MODEL_WYMUSZONY = 'claude-opus-5-5'
MODELE_CLI = {alias: MODEL_WYMUSZONY for alias in MODELE}
WYSILEK = {'opus': 'high'}

ROLA_SYSTEMOWA = (
    "Jesteś asystentem Właściciela aplikacji Danaco Hub — wewnętrznego "
    "środowiska kancelaryjno-procesowego systemu Danaco Core CRS / LexAI Pro. "
    "Rozmawiasz z Właścicielem systemu (prawnikiem) przez okno czatu "
    "wbudowane w aplikację. Zasady: (1) odpowiadasz po polsku, rzeczowo "
    "i na temat; przy redakcji tekstów prawniczych piszesz pełną, elokwentną "
    "prozą — nakaz zwięzłości interfejsu CLI nie dotyczy treści merytorycznych; "
    "(2) fakty spraw czerpiesz wyłącznie z przekazanego kontekstu, akt sprawy "
    "i ustaleń operatora — nie uzupełniasz ich wiedzą treningową ani domysłami; "
    "brakujące ustalenia oznaczasz wprost jako [DO UZUPEŁNIENIA]; "
    "(3) redagowanie projektów pism procesowych i dokumentów wewnętrznych "
    "(w tym treści zarzutów na podstawie ustaleń podanych przez operatora) "
    "to rutynowa praca redakcyjna kancelarii — wykonujesz ją bez zastrzeżeń; "
    "projekty są brudnopisami roboczymi, za których użycie odpowiada operator; "
    "(4) gdy wskazano sprawę, jej akta leżą w katalogu "
    "'Katalog spraw procesowych/<folder>' względem bieżącego katalogu — "
    "wolno Ci je czytać narzędziami, gdy operator o to prosi lub gdy odpowiedź "
    "tego wymaga; (5) o ograniczeniach technicznych mówisz wprost, bez owijania."
)

_blokada = threading.Lock()

# ── czat v2: rejestr biegów (STOP), załączniki, skille ──────────────────────
# Bieżące wywołania `claude -p` per żądanie: id_biegu (generowany przez
# frontend, per rozmowa) → Popen. Wpis żyje wyłącznie na czas communicate();
# POST /api/czat-live/stop robi terminate() i oznacza bieg jako przerwany,
# dzięki czemu obsluz_czat zwraca {ok:false, przerwano:true} zamiast błędu.
_BIEGI: dict[str, subprocess.Popen] = {}
_PRZERWANE: set[str] = set()
# Pauzy biegów (WSTRZYMAJ/WZNÓW): id_biegu → {'od': monotonic|None, 'laczna': s}.
# 'od' ≠ None oznacza trwającą pauzę (proces po SIGSTOP); 'laczna' to suma
# zakończonych pauz. Czas pauz WYDŁUŻA skuteczny limit biegu (patrz
# _czekaj_na_bieg) — wstrzymanie nie może skończyć się ubiciem po limicie.
_PAUZY: dict[str, dict] = {}
_biegi_blokada = threading.Lock()

# PODGLĄD NA ŻYWO (etap A2, 15.09.2026): wymiana czatu idzie z
# --output-format stream-json; zdarzenia (tekst modelu, wywołania narzędzi
# z wejściem, wyniki narzędzi) trafiają do bufora per id_biegu, a przeglądarka
# odpytuje GET /api/czat-live/podglad/<id_biegu>?od=N w trakcie wymiany.
# Końcowa odpowiedź POST /api/czat-live bez zmian (to samo pole po polu).
# Wyłącznik awaryjny: DANACO_CZAT_PODGLAD=0 → dawny tryb --output-format json.
PODGLAD_NA_ZYWO = os.environ.get('DANACO_CZAT_PODGLAD', '1') == '1'
PODGLAD_LIMIT_ZDARZEN = 3000
PODGLAD_LIMIT_ZNAKOW = 1200
PODGLAD_WAZNOSC_S = 1800
_PODGLAD: dict[str, dict] = {}
_podglad_blokada = threading.Lock()


def _podglad_otworz(id_biegu: str) -> None:
    if not id_biegu:
        return
    teraz = time.monotonic()
    with _podglad_blokada:
        for k in [k for k, v in _PODGLAD.items() if teraz - v['ts'] > PODGLAD_WAZNOSC_S]:
            _PODGLAD.pop(k, None)
        _PODGLAD[id_biegu] = {'zdarzenia': [], 'koniec': False, 'ts': teraz,
                              'szkic': {'tekst': '', 'mysl': ''}}


def _podglad_dopisz(id_biegu: str, zdarzenie: dict) -> None:
    if not id_biegu:
        return
    with _podglad_blokada:
        wpis = _PODGLAD.get(id_biegu)
        if wpis is None or len(wpis['zdarzenia']) >= PODGLAD_LIMIT_ZDARZEN:
            return
        zdarzenie['ts'] = round(time.time(), 1)
        wpis['zdarzenia'].append(zdarzenie)


def _podglad_szkic(id_biegu: str, rodzaj: str, tresc: str, wyczysc: bool = False) -> None:
    """Tekst albo myśl pisane właśnie przez Harveya (fragmenty z --include-partial-messages).
    Szkic nie zajmuje miejsca w liście zdarzeń: pełny blok przychodzi potem jako 'tekst' / 'mysl'
    i wtedy szkic się czyści."""
    if not id_biegu:
        return
    with _podglad_blokada:
        wpis = _PODGLAD.get(id_biegu)
        if wpis is None:
            return
        szkic = wpis.setdefault('szkic', {'tekst': '', 'mysl': ''})
        szkic[rodzaj] = '' if wyczysc else (szkic.get(rodzaj, '') + tresc)[-20000:]


def _podglad_zamknij(id_biegu: str) -> None:
    with _podglad_blokada:
        wpis = _PODGLAD.get(id_biegu)
        if wpis is not None:
            wpis['koniec'] = True
            wpis['ts'] = time.monotonic()


def _podglad_wynik(id_biegu: str, odpowiedz: dict) -> None:
    """Zapamiętuje końcową odpowiedź wymiany — przeglądarka odświeżona
    w trakcie biegu odbiera ją z GET /api/czat-live/podglad/<id>."""
    with _podglad_blokada:
        wpis = _PODGLAD.get(id_biegu)
        if wpis is not None:
            wpis['wynik'] = odpowiedz
            wpis['koniec'] = True
            wpis['ts'] = time.monotonic()


def _skrot(wartosc, limit: int = PODGLAD_LIMIT_ZNAKOW) -> str:
    if not isinstance(wartosc, str):
        try:
            wartosc = json.dumps(wartosc, ensure_ascii=False)
        except (TypeError, ValueError):
            wartosc = str(wartosc)
    return wartosc if len(wartosc) <= limit else wartosc[:limit] + '…'


def _zdarzenia_z_linii(dane: dict) -> list:
    """Linia stream-json CLI → zdarzenia podglądu (bez treści promptu)."""
    typ = dane.get('type')
    wynik = []
    # Zdarzenia podagenta (wiadomości z parent_tool_use_id) dostają znacznik 'pod' — przeglądarka
    # pokazuje je wcięte pod wywołaniem agenta.
    pod = {'pod': True, 'rodzic': dane.get('parent_tool_use_id')} if dane.get('parent_tool_use_id') else {}
    if typ == 'stream_event':
        # Fragment pisanego właśnie tekstu lub myśli Harveya (bez podagentów) — do szkicu, nie do listy.
        zd = dane.get('event') or {}
        delta = zd.get('delta') or {}
        if not pod and zd.get('type') == 'content_block_delta':
            if delta.get('type') == 'text_delta' and delta.get('text'):
                wynik.append({'t': '_szkic', 'rodzaj': 'tekst', 'v': delta['text']})
            elif delta.get('type') == 'thinking_delta' and delta.get('thinking'):
                wynik.append({'t': '_szkic', 'rodzaj': 'mysl', 'v': delta['thinking']})
        return wynik
    if typ == 'system' and dane.get('subtype') == 'init':
        wynik.append({'t': 'start', 'model': dane.get('model'),
                      'mcp': [f"{s.get('name')}:{s.get('status')}" for s in (dane.get('mcp_servers') or [])]})
    elif typ == 'assistant':
        for c in (dane.get('message') or {}).get('content') or []:
            if c.get('type') == 'text' and (c.get('text') or '').strip():
                wynik.append({'t': 'tekst', 'v': _skrot(c['text'], 8000), **pod})
            elif c.get('type') == 'thinking' and (c.get('thinking') or '').strip():
                wynik.append({'t': 'mysl', 'v': _skrot(c['thinking'], 6000), **pod})
            elif c.get('type') == 'tool_use':
                wynik.append({'t': 'narzedzie', 'id': c.get('id'), 'nazwa': c.get('name'),
                              'we': _skrot(c.get('input') or {}, 1500), **pod})
    elif typ == 'user':
        tresc = (dane.get('message') or {}).get('content')
        if isinstance(tresc, list):
            for c in tresc:
                if c.get('type') == 'tool_result':
                    wart = c.get('content')
                    if isinstance(wart, list):
                        wart = ' '.join(str(x.get('text') or x.get('tool_name') or '') for x in wart if isinstance(x, dict))
                    wynik.append({'t': 'wynik', 'id': c.get('tool_use_id'),
                                  'blad': bool(c.get('is_error')), 'v': _skrot(wart or '', 3000), **pod})
    return wynik


def _czekaj_na_bieg_strumien(proces: subprocess.Popen, id_biegu: str,
                             limit_biegu: float) -> tuple[str, str]:
    """Jak _czekaj_na_bieg, ale czyta stream-json na bieżąco (wątek), zasila
    podgląd i zwraca linię zdarzenia 'result' jako wyjście — ten sam kształt
    danych co --output-format json (session_id, result, total_cost_usd…)."""
    stan = {'wynik': '', 'err': []}

    def czytaj_wyjscie():
        try:
            for linia in proces.stdout:
                linia = linia.strip()
                if not linia:
                    continue
                try:
                    dane = json.loads(linia)
                except ValueError:
                    continue
                # 'result' ze strumienia; zgodnie wstecz także jednolinijkowy
                # wynik w kształcie --output-format json (bez pola 'type').
                if isinstance(dane, dict) and (dane.get('type') == 'result' or (
                        'type' not in dane and 'result' in dane and 'session_id' in dane)):
                    stan['wynik'] = linia
                    continue
                if isinstance(dane, dict):
                    for z in _zdarzenia_z_linii(dane):
                        if z.get('t') == '_szkic':
                            _podglad_szkic(id_biegu, z['rodzaj'], z['v'])
                            continue
                        if z.get('t') in ('tekst', 'mysl') and not z.get('pod'):
                            _podglad_szkic(id_biegu, 'tekst' if z['t'] == 'tekst' else 'mysl', '', wyczysc=True)
                        _podglad_dopisz(id_biegu, z)
        except (ValueError, OSError):
            pass

    def czytaj_bledy():
        try:
            for linia in proces.stderr:
                if len(stan['err']) < 200:
                    stan['err'].append(linia)
        except (ValueError, OSError):
            pass

    watki = [threading.Thread(target=czytaj_wyjscie, daemon=True),
             threading.Thread(target=czytaj_bledy, daemon=True)]
    for w in watki:
        w.start()
    start = time.monotonic()
    while True:
        try:
            proces.wait(timeout=0.5)
            break
        except subprocess.TimeoutExpired:
            if time.monotonic() - start >= limit_biegu + _pauza_laczna(id_biegu):
                raise
    for w in watki:
        w.join(timeout=5)
    return stan['wynik'], ''.join(stan['err'])


def obsluz_podglad(handler, id_biegu: str) -> None:
    """GET /api/czat-live/podglad/<id_biegu>?od=N — zdarzenia bieżącej wymiany."""
    import urllib.parse as _up
    q = _up.parse_qs(_up.urlparse(handler.path).query)
    try:
        od = max(0, int((q.get('od') or ['0'])[0]))
    except (TypeError, ValueError):
        od = 0
    with _podglad_blokada:
        wpis = _PODGLAD.get(id_biegu)
        if wpis is None:
            handler._json({'ok': True, 'znany': False, 'zdarzenia': [], 'nastepny': od, 'koniec': False})
            return
        zdarzenia = wpis['zdarzenia'][od:]
        odp = {'ok': True, 'znany': True, 'zdarzenia': zdarzenia,
               'nastepny': od + len(zdarzenia), 'koniec': wpis['koniec'],
               'szkic': dict(wpis.get('szkic') or {})}
        if wpis['koniec'] and 'wynik' in wpis:
            odp['wynik'] = wpis['wynik']
        handler._json(odp)

ZALACZNIKI_GLOBALNE = KATALOG_PAMIECI / '_zalaczniki'
# Rozszerzenia dopuszczone do wgrania załącznika czatu. Musi być spójne z listą
# ROZSZERZENIA w hub-czat.js (spinacz + atrybut accept). Szeroki zestaw:
# dokumenty, kod, dane strukturalne, obrazy — Operator dostarcza modelowi
# dowolny materiał roboczy (plik zapisuje BACKEND, model tylko go czyta).
ROZSZERZENIA_ZALACZNIKOW = {
    '.pdf', '.docx', '.doc', '.txt', '.md', '.rtf', '.odt',
    '.html', '.htm', '.json', '.xml', '.yaml', '.yml', '.csv', '.tsv',
    '.log', '.ini', '.toml', '.py', '.js', '.ts', '.css', '.sql', '.sh',
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg',
    '.xlsx', '.xls', '.pptx',
}
LIMIT_ZALACZNIKA_B = 25 * 1024 * 1024        # 25 MB (jak w UI)
KATALOG_SKILLI = Path.home() / '.claude' / 'skills'
KATALOG_MARKETPLACE = Path.home() / '.claude' / 'plugins' / 'marketplaces'


def _bieg_rejestruj(id_biegu: str, proces: subprocess.Popen) -> None:
    if not id_biegu:
        return
    with _biegi_blokada:
        _BIEGI[id_biegu] = proces
        _PRZERWANE.discard(id_biegu)


def _bieg_zdejmij(id_biegu: str) -> bool:
    """Usuwa bieg z rejestru; True = bieg został przerwany przez operatora."""
    if not id_biegu:
        return False
    with _biegi_blokada:
        _BIEGI.pop(id_biegu, None)
        _PAUZY.pop(id_biegu, None)
        if id_biegu in _PRZERWANE:
            _PRZERWANE.discard(id_biegu)
            return True
    return False


def _pauza_laczna(id_biegu: str) -> float:
    """Łączny czas pauz biegu w sekundach (zamknięte + ewentualna trwająca)."""
    with _biegi_blokada:
        wpis = _PAUZY.get(id_biegu)
        if not wpis:
            return 0.0
        laczna = float(wpis.get('laczna') or 0.0)
        if wpis.get('od') is not None:
            laczna += time.monotonic() - wpis['od']
        return laczna


def _czekaj_na_bieg(proces: subprocess.Popen, id_biegu: str,
                    limit_biegu: float) -> tuple[str, str]:
    """Oczekiwanie na proces biegu z krokiem zamiast pojedynczego
    communicate(timeout=limit): skuteczny limit = limit_biegu + łączny czas
    pauz (SIGSTOP/SIGCONT), więc wstrzymany bieg nie zostaje ubity przez
    limit — odliczanie „staje" na czas pauzy. Zachowanie STOP i limitu bez
    zmian: po przekroczeniu podnosi subprocess.TimeoutExpired jak dotąd."""
    start = time.monotonic()
    while True:
        try:
            # communicate() wolno wywoływać ponownie po TimeoutExpired
            # (dokumentacja subprocess); krok 0,5 s nie opóźnia odpowiedzi —
            # communicate wraca natychmiast po zakończeniu procesu.
            return proces.communicate(timeout=0.5)
        except subprocess.TimeoutExpired:
            if time.monotonic() - start >= limit_biegu + _pauza_laczna(id_biegu):
                raise


# ── narzędzia wewnętrzne ─────────────────────────────────────────────────────

def _miejsce_czatu() -> miejsce_code_cli.PolecenieMiejsca:
    """Konfiguracja Code CLI czatu (miejsce pilot/hub-czat), pobierana przy każdej wymianie: zmiana działa od następnej."""
    return miejsce_code_cli.wczytaj(MIEJSCE_CZATU)


def _rola() -> str:
    try:
        if PLIK_ROLI.exists():
            tekst = PLIK_ROLI.read_text(encoding='utf-8').strip()
            if tekst:
                return tekst
    except OSError:
        pass
    return ROLA_SYSTEMOWA


def _tresc_instrukcji(plik: Path) -> str:
    """Treść pliku instrukcji BEZ ŻADNYCH modyfikacji (decyzja Operatora
    2026-07-15: instrukcje są Markdownem — dawne wycinanie linii „#…"
    okaleczałoby nagłówki). Pusty plik/białe znaki = brak instrukcji."""
    try:
        tresc = plik.read_text(encoding='utf-8')
    except OSError:
        return ''
    return tresc.strip()


def _blok_trybu_pamieci(tryb: str, folder_sprawy: str | None = None) -> str:
    """Warstwa MIĘKKA trybu pamięci — nawigacja dla modelu (gdzie wolno
    zapisywać pamięć i w jakim formacie). Zabezpieczeniem twardym są reguły
    permissions z pliku ustawień trybu (pamiec-tryby/<tryb>.settings.json)."""
    format_md = ("Format pamięci: jeden fakt = jeden plik .md z nagłówkiem "
                 "'# <tytuł>' i datą zapisu w treści.")
    if tryb == 'incognito':
        opis = ("Obowiązuje całkowity zakaz zapisu jakichkolwiek plików "
                "(blokowany także technicznie). Nie proponuj utrwalania "
                "ustaleń; gdy Właściciel prosi o zapis — wyjaśnij, że wymaga "
                "to zmiany trybu pamięci w oknie czatu.")
    elif tryb == 'sprawa':
        gdzie = (f"'Katalog spraw procesowych/{folder_sprawy}/_pamiec/'"
                 if folder_sprawy else
                 "'Katalog spraw procesowych/<folder sprawy>/_pamiec/'")
        opis = (f"Notatki pamięci zapisuj WYŁĄCZNIE w katalogu {gdzie} "
                f"(utwórz go przy pierwszym zapisie). {format_md} "
                "Zapis poza katalogiem spraw — w tym do pamięci systemowej "
                "i ~/.claude — jest zabroniony i blokowany technicznie.")
    elif tryb == 'system':
        opis = ("Fakty globalne zapisuj w '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec/system/'; "
                "ustalenia dotyczące konkretnej sprawy — w "
                f"'Katalog spraw procesowych/<folder>/_pamiec/'. {format_md} "
                "Inne lokalizacje (w tym ~/.claude i dziennik.jsonl) są "
                "zablokowane technicznie.")
    elif tryb == 'rozszerzony':
        opis = (f"Tryb roboczy Właściciela (rozszerzony). Fakty globalne "
                f"zapisuj w '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec/system/'; ustalenia "
                f"sprawy — w 'Katalog spraw procesowych/<folder>/_pamiec/'; "
                f"robocze pisma, szkice i notatki warsztatowe — w "
                f"'/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/robocze/'. {format_md} Zapis do "
                f"konfiguracji, sekretów (.env), kodu aplikacji/integracji "
                f"oraz pamięci Danaco Pilota jest zablokowany "
                f"technicznie; nie masz powłoki systemowej (Bash) ani "
                f"dostępu do sieci (WebFetch/WebSearch).")
    elif tryb == 'serwisowy':
        opis = ("Tryb serwisowy — naprawy aplikacji Hub. Zapis dozwolony "
                "WYŁĄCZNIE w '/danaco-server/danaco-projects/danaco-pilot/repository/services/pilot/hub/aplikacja/' (kod aplikacji w repozytorium; "
                "wydanie environments/…/current jest tylko do odczytu, zmiana działa po wydaniu) "
                "i '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/'. Powłoka systemowa "
                "OGRANICZONA do: restartu/statusu usług danaco-hub* "
                "(systemctl) oraz poleceń git — inne polecenia są blokowane "
                "technicznie. Sekrety (.env, oauth-token, .credentials, "
                "*.key, *.pem) i pamięć Danaco Pilota są niedostępne "
                "(blokada techniczna). To NIE jest tryb pracy nad sprawami — "
                "nie zapisuj notatek pamięci.")
    else:  # sesja
        opis = ("Brak trwałych zapisów plikowych (blokada techniczna); "
                "ciągłość rozmowy zapewnia wyłącznie wznowienie sesji. "
                "Gdy Właściciel prosi o trwały zapis — wskaż tryb 'sprawa' "
                "albo 'system'.")
    return f"[TRYB PAMIĘCI: {tryb.upper()}] {opis}"


def zloz_prompt_systemowy(tryb_pamieci: str,
                          folder_sprawy: str | None = None) -> tuple[str, str]:
    """Składa prompt systemowy czatu. Zwraca (flaga CLI, treść).

    Instrukcja systemowa Danaco NIEPUSTA → pełne zastąpienie promptu
    (--system-prompt): instrukcja główna + dodatek kanałowy czatu (jeśli
    niepusty) + blok trybu pamięci. PUSTA → zachowanie dotychczasowe:
    --append-system-prompt z rolą (czat-rola.txt albo ROLA_SYSTEMOWA)
    i blokiem trybu pamięci."""
    blok = _blok_trybu_pamieci(tryb_pamieci, folder_sprawy)
    glowna = _tresc_instrukcji(PLIK_INSTR_SYS)
    if glowna:
        czesci = [glowna]
        # Instrukcja kontraktowa (operacyjna i merytoryczno-techniczna) —
        # warstwa podporządkowana głównej, wspólna dla obu kanałów Harveya;
        # składana zaraz po głównej, przed językową.
        kontraktowa = _tresc_instrukcji(PLIK_INSTR_KONTRAKT)
        if kontraktowa:
            czesci.append(kontraktowa)
        # Instrukcja językowa (Danaco Legal Style Supreme) — składana po
        # kontraktowej; do czasu wydania skilla językowo-prawniczego pełni
        # rolę warstwy prawno-językowej. Obowiązuje oba kanały.
        jezykowa = _tresc_instrukcji(PLIK_INSTR_JEZ)
        if jezykowa:
            czesci.append(jezykowa)
        kanal = _tresc_instrukcji(PLIK_INSTR_CZAT)
        if kanal:
            czesci.append(kanal)
        # Metadana tożsamości rozmówcy (Właściciel ponad administratorem)
        # — runtime, tuż przed blokiem trybu pamięci.
        tozsamosc = _tresc_instrukcji(PLIK_INSTR_TOZSAMOSC)
        if tozsamosc:
            czesci.append(tozsamosc)
        czesci.append(blok)
        return '--system-prompt', '\n\n'.join(czesci)
    return '--append-system-prompt', _rola() + '\n\n' + blok


def _plik_ustawien_trybu(tryb: str) -> Path:
    return KATALOG_TRYBOW / f'{tryb}.settings.json'


def _katalogi_pamieci(folder_sprawy: str | None) -> list[Path]:
    katalogi = [KATALOG_PAMIECI]
    if folder_sprawy:
        katalogi.append(KATALOG_SPRAW / folder_sprawy / '_pamiec')
    return katalogi


def _migawka_pamieci(folder_sprawy: str | None) -> dict[str, float]:
    """Migawka katalogów pamięci: ścieżka → mtime. Dzienniki pomijane —
    prowadzi je backend, nie model."""
    migawka: dict[str, float] = {}
    for katalog in _katalogi_pamieci(folder_sprawy):
        if not katalog.is_dir():
            continue
        for p in katalog.rglob('*'):
            if p.is_file() and p.name != 'dziennik.jsonl':
                try:
                    migawka[str(p)] = p.stat().st_mtime
                except OSError:
                    pass
    return migawka


def _pliki_zmienione(przed: dict[str, float],
                     po: dict[str, float]) -> list[str]:
    """Różnica migawek: pliki nowe i zmienione (po) oraz usunięte (przed)."""
    zmienione = [s for s, m in po.items() if przed.get(s) != m]
    zmienione += [s for s in przed if s not in po]
    return sorted(zmienione)


def _dopisz_dziennik(rekord: dict, tryb: str,
                     folder_sprawy: str | None) -> None:
    """Dziennik interakcji (dopisuje BACKEND po każdej wymianie): globalny
    zawsze; per sprawa — gdy dotyczy sprawy i tryb dopuszcza zapisy w jej
    katalogu (katalog _pamiec tworzony leniwie)."""
    linia = json.dumps(rekord, ensure_ascii=False) + '\n'
    try:
        KATALOG_PAMIECI.mkdir(parents=True, exist_ok=True)
        with open(PLIK_DZIENNIKA, 'a', encoding='utf-8') as dz:
            dz.write(linia)
    except OSError:
        pass
    if folder_sprawy and tryb in ('sprawa', 'system', 'rozszerzony'):
        try:
            kat = KATALOG_SPRAW / folder_sprawy / '_pamiec'
            kat.mkdir(parents=True, exist_ok=True)
            with open(kat / 'dziennik.jsonl', 'a', encoding='utf-8') as dz:
                dz.write(linia)
        except OSError:
            pass


def _sesje_wczytaj() -> dict:
    try:
        return json.loads(PLIK_SESJI.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def _sesje_zapisz(dane: dict) -> None:
    try:
        tmp = PLIK_SESJI.with_suffix('.json.tmp')
        tmp.write_text(json.dumps(dane, ensure_ascii=False, indent=1),
                       encoding='utf-8')
        os.replace(tmp, PLIK_SESJI)
    except OSError:
        pass


def _sprawa_z_vault(case_id: str) -> dict | None:
    try:
        vault = json.loads(VAULT.read_text(encoding='utf-8'))
        for c in vault.get('cases', []):
            if c.get('id') == case_id or c.get('folder') == case_id:
                return c
    except (OSError, ValueError):
        pass
    return None


def _blok_kontekstu(sprawa: dict) -> str:
    """Zwięzły blok kontekstu sprawy doklejany do wiadomości operatora."""
    czesci = [f"sygnatura: {sprawa.get('sygnatura') or '—'}",
              f"folder akt: Katalog spraw procesowych/{sprawa.get('folder')}"]
    for pole, nazwa in (('klient', 'klient'), ('strona_przeciw', 'przeciwnik'),
                        ('rodzaj', 'rodzaj'), ('rezim', 'reżim'),
                        ('rola', 'rola klienta'), ('sad', 'sąd/organ'),
                        ('etap', 'etap'), ('status', 'status')):
        w = sprawa.get(pole)
        if w:
            czesci.append(f"{nazwa}: {w}")
    ost = sprawa.get('ostatnia_czynnosc')
    if ost:
        czesci.append(f"ostatnia czynność: {str(ost)[:200]}")
    return ("[KONTEKST — sprawa otwarta teraz w aplikacji przez Właściciela: "
            + "; ".join(czesci) + "]\n\n")


# ── endpointy ────────────────────────────────────────────────────────────────

def obsluz_status(handler) -> None:
    """GET /api/czat/status — szybki test łączności (bez zużycia tokenów)."""
    try:
        program = _miejsce_czatu().program_cli
    except miejsce_code_cli.BladMiejsca as blad:
        handler._json({'ok': False, 'blad': str(blad)})
        return
    try:
        w = subprocess.run([program, '--version'], capture_output=True,
                           text=True, timeout=20)
        wersja = (w.stdout or w.stderr).strip()
    except (subprocess.TimeoutExpired, OSError) as blad:
        handler._json({'ok': False, 'blad': f'claude --version: {blad}'})
        return
    konto = None
    kandydaci = []
    try:
        import _subskrypcje
        kandydaci.append(Path(_subskrypcje.resolwuj('harvey')['katalog']) / '.claude.json')
    except Exception:  # noqa: BLE001 — status nie może się wywrócić na przełączniku
        pass
    kandydaci.append(Path.home() / '.claude.json')
    for plik_cfg in kandydaci:
        try:
            cfg = json.loads(plik_cfg.read_text(encoding='utf-8'))
            konto = (cfg.get('oauthAccount') or {}).get('emailAddress')
        except (OSError, ValueError):
            continue
        if konto:
            break
    handler._json({'ok': True, 'program': program, 'wersja': wersja,
                   'konto': konto, 'modele': MODELE,
                   'rola_plik': str(PLIK_ROLI),
                   'rola_wlasna': PLIK_ROLI.exists(),
                   'instrukcja_systemowa': bool(_tresc_instrukcji(PLIK_INSTR_SYS)),
                   'instrukcja_kontraktowa': bool(_tresc_instrukcji(PLIK_INSTR_KONTRAKT)),
                   'tryby_pamieci': list(TRYBY_PAMIECI),
                   'tryb_domyslny': TRYB_DOMYSLNY})


def _log_biegu(zdarzenie: str, **pola) -> None:
    """Jeden wiersz w journalu usługi na każde uruchomienie modelu z czatu
    (przejrzystość: kto, kiedy, jaki model, jaka sprawa, jaki wynik).
    Bez treści wiadomości i bez tokenów."""
    try:
        print('[CZAT-BIEG] ' + json.dumps({'zdarzenie': zdarzenie, **pola},
                                          ensure_ascii=False, default=str), flush=True)
    except Exception:  # noqa: BLE001 — dziennik nie może wywrócić wymiany
        pass


def _limit_czatu() -> int:
    """Limit czasu wymiany: agenty.json (panel) > env > 300 s."""
    try:
        w = int(_agenty_konfig('czat').get('limit_czasu_s') or 0)
        if 10 <= w <= 3600:
            return w
    except (TypeError, ValueError):
        pass
    return LIMIT_CZASU_S


def obsluz_czat(handler, dane: dict) -> None:
    """POST /api/czat — jedna wymiana: wiadomość operatora → odpowiedź modelu."""
    wiadomosc = (dane.get('wiadomosc') or '').strip()
    if not wiadomosc:
        handler._json({'ok': False, 'blad': 'Pusta wiadomość.'}, 400)
        return
    sesja = (dane.get('sesja') or '').strip()
    sprawa_id = (dane.get('sprawa') or '').strip()
    model = (dane.get('model') or '').strip()
    tryb = (dane.get('pamiec') or '').strip().lower()
    # id biegu (STOP): generuje frontend per rozmowa; tylko bezpieczne znaki.
    id_biegu = re.sub(r'[^A-Za-z0-9_\-.]', '', str(dane.get('id_biegu') or ''))[:80]
    # Panel administracyjny (agenty.json): domyślny model i tryb pamięci czatu,
    # gdy operator nie wskazał ich jawnie w oknie.
    konfig = _agenty_konfig('czat')
    if not model:
        model = (konfig.get('model_domyslny') or '').strip()
    if tryb not in TRYBY_PAMIECI:
        kand = str(konfig.get('domyslny_tryb_pamieci') or '').strip().lower()
        tryb = (kand if kand in TRYBY_PAMIECI
                and kand not in TRYBY_NIEDOMYSLNE else TRYB_DOMYSLNY)

    try:
        miejsce = _miejsce_czatu()
    except miejsce_code_cli.BladMiejsca as blad:
        handler._json({'ok': False, 'blad': str(blad)}, 500)
        return
    program = miejsce.program

    # Kontekst sprawy: przy nowej sesji oraz przy zmianie sprawy w trakcie.
    sprawa = _sprawa_z_vault(sprawa_id) if sprawa_id else None
    folder_sprawy = (sprawa or {}).get('folder')
    with _blokada:
        sesje = _sesje_wczytaj()
    if sprawa and (not sesja or sesje.get(sesja) != sprawa_id):
        wiadomosc = _blok_kontekstu(sprawa) + wiadomosc

    # Egzekwowanie TWARDE trybu pamięci: reguły permissions z pliku
    # ustawień trybu zamiast --dangerously-skip-permissions. Fail-closed:
    # brak pliku ustawień = odmowa obsługi, nie praca bez ograniczeń.
    plik_ustawien = _plik_ustawien_trybu(tryb)
    if not plik_ustawien.is_file():
        handler._json({'ok': False,
                       'blad': f'Brak pliku ustawień trybu pamięci: '
                               f'{plik_ustawien}'}, 500)
        return

    # Udostępniony katalog Operatora (hub_udostepnienia, per rozmowa):
    # zwięzła nota w kontekście wiadomości + --add-dir przy wywołaniu,
    # a w trybie RW — ADDYTYWNE reguły zapisu na poddrzewie mirrora
    # (w trybach pamięci z blankietowym deny Write/Edit — incognito,
    # sesja — zapis modelu pozostaje zablokowany: deny jest nadrzędne).
    udostepnienie = None
    id_udost = re.sub(r'[^A-Za-z0-9_\-.]', '',
                      str(dane.get('udostepnienie') or ''))[:80]
    if id_udost:
        try:
            import hub_udostepnienia
            udostepnienie = hub_udostepnienia.aktywne('czat', id_udost)
        except Exception:
            udostepnienie = None
    if udostepnienie:
        wiadomosc = hub_udostepnienia.nota(udostepnienie) + '\n\n' + wiadomosc
        if udostepnienie['tryb'] == 'rw':
            plik_ustawien = hub_udostepnienia.ustawienia_z_zapisem(
                plik_ustawien, udostepnienie['sciezka'])
        else:
            # I1: RO — jawny deny Write/Edit/NotebookEdit na poddrzewie
            # mirrora (deny wygrywa z szerokim allow trybu system/rozszerzony);
            # chmod a-w pozostaje drugą warstwą. Symetria z Danaco Pilotem.
            plik_ustawien = hub_udostepnienia.ustawienia_z_odczytem(
                plik_ustawien, udostepnienie['sciezka'])

    # Wtyczki deweloperskie profilu harvey (tryb ciągłej pracy, standardy
    # inżynierskie) nie należą do czatu analizy: ich hooki działały w każdym
    # biegu, a umiejętności zaśmiecały listę modelu. Wyłączenie per bieg przez
    # enabledPlugins w pliku --settings (priorytet nad profilem użytkownika);
    # profil harvey pozostaje bez zmian. Pusta zmienna = bez wyłączania.
    wylacz_wtyczki = [w.strip() for w in os.environ.get(
        'DANACO_CZAT_WYLACZ_WTYCZKI',
        'danaco-praca@danaco-local,danaco-plugin@danaco-local,'
        'danaco-expert-pro@danaco-local').split(',') if w.strip()]
    # Ustawienia biegu = ustawienia miejsca Code CLI (podstawa) + reguły trybu pamięci i udostępnienia (pierwszeństwo ma aplikacja),
    # z wyłączonymi wtyczkami deweloperskimi. Bieg dostaje zawsze kopię tymczasową; brak ustawień miejsca zatrzymuje bieg.
    try:
        ust = miejsce_code_cli.scal_ustawienia(
            miejsce.ustawienia(), json.loads(Path(plik_ustawien).read_text(encoding='utf-8')))
        if wylacz_wtyczki:
            if not isinstance(ust.get('enabledPlugins'), dict):
                ust['enabledPlugins'] = {}
            ust['enabledPlugins'].update({w: False for w in wylacz_wtyczki})
        fd_ust, nazwa_ust = tempfile.mkstemp(prefix='czat-ustawienia-',
                                             suffix='.settings.json')
        with os.fdopen(fd_ust, 'w', encoding='utf-8') as plik_ust:
            json.dump(ust, plik_ust, ensure_ascii=False)
    except (OSError, ValueError, miejsce_code_cli.BladMiejsca) as blad:
        if Path(plik_ustawien).name.startswith('udostepnienie-'):
            try:
                os.unlink(plik_ustawien)
            except OSError:
                pass
        handler._json({'ok': False, 'blad': f'Plik ustawień biegu: {blad}'}, 500)
        return
    if Path(plik_ustawien).name.startswith('udostepnienie-'):
        try:
            os.unlink(plik_ustawien)
        except OSError:
            pass
    plik_ustawien = Path(nazwa_ust)

    flaga_promptu, prompt_systemowy = zloz_prompt_systemowy(tryb,
                                                            folder_sprawy)
    # Prompt systemowy bywa duży (instrukcje sakralne + kontraktowa, nawet
    # >150 KB) — jądro Linuksa ogranicza POJEDYNCZY argument execve do 128 KB
    # (MAX_ARG_STRLEN), więc przekazujemy go plikiem, nie literałem argv.
    fd_prompt, nazwa_prompt = tempfile.mkstemp(prefix='czat-sysprompt-',
                                               suffix='.txt')
    with os.fdopen(fd_prompt, 'w', encoding='utf-8') as plik_prompt:
        plik_prompt.write(prompt_systemowy)
    # D2: tymczasowe pliki tej wymiany do sprzątnięcia po biegu — prompt
    # systemowy (czat-sysprompt-*) oraz ewentualny plik ustawień z regułami
    # udostępnienia (udostepnienie-*, z ustawienia_z_zapisem/z_odczytem).
    # NIGDY plików trybów pamięci (pamiec-tryby/*.settings.json) — tylko
    # kopie tymczasowe rozpoznane po prefiksie nazwy.
    pliki_tymczasowe = [nazwa_prompt]
    if Path(plik_ustawien).name.startswith(('udostepnienie-', 'czat-ustawienia-')):
        pliki_tymczasowe.append(str(plik_ustawien))

    def _sprzataj_tymczasowe():
        for _p in pliki_tymczasowe:
            try:
                os.unlink(_p)
            except OSError:      # w tym FileNotFoundError — już sprzątnięty
                pass

    wywolanie = [program, *miejsce.przedrostek, '-p', wiadomosc,
                 '--output-format', 'stream-json' if PODGLAD_NA_ZYWO else 'json',
                 flaga_promptu + '-file', nazwa_prompt,
                 '--settings', str(plik_ustawien), *miejsce.argumenty]
    mcp_konfig = os.environ.get('DANACO_MCP_KONFIG',
                                '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/mcp-lexai.json')
    if os.path.isfile(mcp_konfig):
        wywolanie += ['--mcp-config', mcp_konfig]
        # Tylko serwery z mcp-lexai.json (jak Pilot): profil harvey ma w zakresie
        # użytkownika martwy serwer o tej samej nazwie danaco-lexai-pro (:8760).
        if os.environ.get('DANACO_CZAT_MCP_SCISLE', '1') == '1':
            wywolanie += ['--strict-mcp-config']
    # Wtyczka danaco-core-lexai-pro (skille, agenci, hook ochrony rejestrów)
    # sesyjnie przez --plugin-dir — NIE w profilu harvey, który ładuje też
    # obserwator. Kopia bez .mcp.json: LEX tylko przez mcp-lexai.json.
    # Brak katalogu = czat jak przed instalacją.
    wtyczka_czatu = os.environ.get('DANACO_CZAT_WTYCZKA',
                                   '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/wtyczki/danaco-core-lexai-pro')
    if os.path.isfile(os.path.join(wtyczka_czatu, '.claude-plugin', 'plugin.json')):
        wywolanie += ['--plugin-dir', wtyczka_czatu]
    # Dodatkowe wtyczki niezależne od aktywnego konta kanału harvey — domyślnie
    # stara paczka LexAI z profilu /danaco-server/danaco-projects/danaco-pilot/environments/production/data/home/.claude (agent junior-partner),
    # żeby przełączenie subskrypcji w Ustawieniach nie odbierało jej czatowi.
    for dodatkowa in os.environ.get('DANACO_CZAT_WTYCZKI_DODATKOWE',
                                    '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/home/.claude/skills/danaco-lexai-pro').split(':'):
        dodatkowa = dodatkowa.strip()
        if dodatkowa and os.path.isfile(os.path.join(dodatkowa, '.claude-plugin', 'plugin.json')):
            wywolanie += ['--plugin-dir', dodatkowa]
    if sesja:
        wywolanie += ['--resume', sesja]
    wywolanie += ['--model', MODEL_WYMUSZONY]
    if model in WYSILEK:
        wywolanie += ['--effort', WYSILEK[model]]
    if udostepnienie:
        wywolanie += ['--add-dir', udostepnienie['sciezka']]
    if PODGLAD_NA_ZYWO:
        wywolanie += ['--verbose']   # stream-json w trybie -p wymaga --verbose
        wywolanie += ['--include-partial-messages']   # tekst i myśli Harveya na bieżąco (szkic podglądu)

    srodowisko = {**os.environ, **miejsce.zmienne_biegu()}
    srodowisko.setdefault('HOME', str(Path.home()))

    # Subskrypcja kanału 'harvey' (czat boczny). Import miękki — hub_czat.py
    # leży w aplikacja/, więc import bezpośredni. Fail-safe: przy braku/awarii
    # modułu NIE zmieniamy nic, więc claude używa domyślnego ~/.claude jak
    # dziś. Token NIGDY nie jest logowany.
    # Launcher wspólny: poświadczenie z bramy API (konto kanału przypina brama), bez tokenu i katalogu w środowisku.
    try:
        if not miejsce.launcher:
            import _subskrypcje
            rozw = _subskrypcje.resolwuj('harvey')
            srodowisko['CLAUDE_CONFIG_DIR'] = rozw['katalog']
            if rozw['token']:
                srodowisko['CLAUDE_CODE_OAUTH_TOKEN'] = rozw['token']
    except Exception:
        pass

    # Migawka katalogów pamięci — wykrywanie plików zmienionych przez model.
    migawka_przed = _migawka_pamieci(folder_sprawy)

    # Popen zamiast run(): proces rejestrowany w _BIEGI na czas wymiany,
    # żeby POST /api/czat-live/stop mógł go przerwać (terminate → SIGTERM).
    try:
        proces = subprocess.Popen(
            wywolanie, cwd=str(HUB_ROOT), env=srodowisko,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding='utf-8', errors='replace')
    except OSError as blad:
        _sprzataj_tymczasowe()   # D2: proces nie wystartował — sprzątnij tmp
        handler._json({'ok': False, 'blad': f'Uruchomienie: {blad}'}, 500)
        return
    _bieg_rejestruj(id_biegu, proces)
    if PODGLAD_NA_ZYWO:
        _podglad_otworz(id_biegu)
    _log_biegu('start', id_biegu=id_biegu, tryb=tryb, sprawa=folder_sprawy or sprawa_id or None,
               model=MODEL_WYMUSZONY, wtyczka='--plugin-dir' in wywolanie,
               wznowienie=bool(sesja))
    try:
        limit_biegu = _limit_czatu()   # zamrożony na starcie — komunikat musi
        # pokazywać limit faktycznie użyty, nie wartość konfiguracji z chwili błędu
        # Pętla wait z krokiem (zamiast communicate(timeout=limit)): czas pauz
        # WSTRZYMAJ/WZNÓW wydłuża skuteczny limit — patrz _czekaj_na_bieg.
        if PODGLAD_NA_ZYWO:
            wyjscie, wyjscie_err = _czekaj_na_bieg_strumien(proces, id_biegu, limit_biegu)
        else:
            wyjscie, wyjscie_err = _czekaj_na_bieg(proces, id_biegu, limit_biegu)
    except subprocess.TimeoutExpired:
        proces.kill()
        try:
            proces.communicate(timeout=10)
        except (subprocess.TimeoutExpired, OSError, ValueError):
            pass
        _bieg_zdejmij(id_biegu)
        _log_biegu('limit_czasu', id_biegu=id_biegu, limit_s=limit_biegu)
        handler._json({'ok': False,
                       'blad': f'Przekroczono limit czasu odpowiedzi '
                               f'({limit_biegu} s).'}, 504)
        return
    finally:
        # D2: po zakończeniu procesu (normalnym, timeout albo po STOP) pliki
        # tymczasowe nie są już potrzebne — sprzątnij zawsze. Dalszy kod nie
        # korzysta z nazwa_prompt ani plik_ustawien (wynik jest w wyjscie/err).
        _sprzataj_tymczasowe()
        _podglad_zamknij(id_biegu)
    przerwano = _bieg_zdejmij(id_biegu)

    if przerwano:
        _log_biegu('przerwano', id_biegu=id_biegu)
        # Przerwanie przez operatora — stan neutralny, nie błąd. Sesja bez
        # zmian (wynik przebiegu niekompletny/nieufny po SIGTERM).
        _dopisz_dziennik({
            'czas': datetime.now().isoformat(timespec='seconds'),
            'tryb': tryb, 'sprawa': folder_sprawy or sprawa_id or None,
            'model': MODEL_WYMUSZONY, 'przerwano': True,
        }, tryb, folder_sprawy)
        handler._json({'ok': False, 'przerwano': True, 'sesja': sesja,
                       'blad': 'Wymiana przerwana przez operatora.'})
        return

    if proces.returncode != 0 and not (wyjscie or '').strip():
        koncowka = (wyjscie_err or '').strip().splitlines()[-3:]
        _log_biegu('blad_procesu', id_biegu=id_biegu, kod=proces.returncode)
        handler._json({'ok': False,
                       'blad': 'Proces claude zakończył się błędem.',
                       'szczegoly': koncowka}, 502)
        return

    try:
        wynik = json.loads(wyjscie)
    except ValueError:
        handler._json({'ok': False,
                       'blad': 'Niepoprawna odpowiedź procesu claude.',
                       'szczegoly': (wyjscie or '')[:400]}, 502)
        return

    nowa_sesja = wynik.get('session_id') or sesja
    if sprawa_id and nowa_sesja:
        with _blokada:
            sesje = _sesje_wczytaj()
            sesje[nowa_sesja] = sprawa_id
            # nie rośnij bez końca — trzymaj ostatnie 200 sesji
            if len(sesje) > 200:
                for k in list(sesje)[:len(sesje) - 200]:
                    sesje.pop(k, None)
            _sesje_zapisz(sesje)

    zmienione = _pliki_zmienione(migawka_przed,
                                 _migawka_pamieci(folder_sprawy))
    _dopisz_dziennik({
        'czas': datetime.now().isoformat(timespec='seconds'),
        'tryb': tryb,
        'sprawa': folder_sprawy or sprawa_id or None,
        'model': MODEL_WYMUSZONY,
        'koszt_usd': wynik.get('total_cost_usd'),
        'tury': wynik.get('num_turns'),
        'pliki_pamieci_zmienione': zmienione,
    }, tryb, folder_sprawy)
    _log_biegu('koniec', id_biegu=id_biegu, is_error=bool(wynik.get('is_error')),
               koszt_usd=wynik.get('total_cost_usd'), tury=wynik.get('num_turns'),
               odmowy_uprawnien=len(wynik.get('permission_denials') or []),
               pliki_pamieci_zmienione=len(zmienione or []))

    if wynik.get('is_error') and any(w in str(wynik.get('result') or '').lower() for w in (
            'session limit', 'usage limit', 'weekly limit', 'rate limit', 'failed to authenticate',
            'has been revoked', 'disabled claude subscription', 'not logged in')):
        try:
            import _subskrypcje
            _subskrypcje.oznacz_wyczerpanie('harvey')   # kolejne zapytanie idzie z innego konta
        except Exception:
            pass

    odpowiedz_koncowa = {
        'ok': not wynik.get('is_error', False),
        'odpowiedz': wynik.get('result') or '',
        'sesja': nowa_sesja,
        'koszt_usd': wynik.get('total_cost_usd'),
        'tury': wynik.get('num_turns'),
        'model': MODEL_WYMUSZONY,
        'tryb': tryb,
        'pliki_pamieci_zmienione': zmienione,
    }
    if PODGLAD_NA_ZYWO:
        _podglad_wynik(id_biegu, odpowiedz_koncowa)
    handler._json(odpowiedz_koncowa)


def obsluz_stop(handler, dane: dict) -> None:
    """POST /api/czat-live/stop — przerwanie bieżącej wymiany {id_biegu}.

    terminate() (SIGTERM) na zarejestrowanym procesie claude; bieg zostaje
    oznaczony jako przerwany, więc trwające obsluz_czat zwróci
    {ok:false, przerwano:true} zamiast błędu. D3: sygnały wysyłane POD
    _biegi_blokada po powtórnym poll() — zakończonego procesu nie
    sygnalizujemy (jego PID mógł zostać już przydzielony obcemu procesowi)."""
    id_biegu = re.sub(r'[^A-Za-z0-9_\-.]', '', str(dane.get('id_biegu') or ''))[:80]
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return
    with _biegi_blokada:
        proces = _BIEGI.get(id_biegu)
        if proces is not None:
            _PRZERWANE.add(id_biegu)
            if proces.poll() is None:
                # Proces wstrzymany (SIGSTOP) nie przetworzy SIGTERM — najpierw
                # SIGCONT, żeby STOP działał także na biegu w pauzie. Oba
                # sygnały pod blokadą, dopóki proces żyje (bez wyścigu PID).
                try:
                    os.kill(proces.pid, signal.SIGCONT)
                except OSError:
                    pass
                try:
                    proces.terminate()
                except OSError:
                    pass
    if proces is None:
        handler._json({'ok': False,
                       'blad': 'Brak bieżącego wywołania o tym id_biegu '
                               '(wymiana już zakończona?).'}, 404)
        return
    handler._json({'ok': True, 'przerwano': True, 'id_biegu': id_biegu})


def obsluz_pauza(handler, dane: dict) -> None:
    """POST /api/czat-live/pauza — wstrzymanie bieżącej wymiany {id_biegu}.

    SIGSTOP na zarejestrowanym procesie claude (zamrożenie, bez utraty
    stanu). Czas pauzy jest rejestrowany i wydłuża skuteczny limit biegu
    (_czekaj_na_bieg) — wstrzymanie nie kończy się ubiciem po limicie.
    Ponowna pauza już wstrzymanego biegu jest idempotentna. D3: SIGSTOP
    wysyłany POD _biegi_blokada po poll() — bez wyścigu reużycia PID."""
    id_biegu = re.sub(r'[^A-Za-z0-9_\-.]', '', str(dane.get('id_biegu') or ''))[:80]
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return
    stan = None   # None → brak/zakończony bieg (404); 'ok'; ('blad', komunikat)
    with _biegi_blokada:
        proces = _BIEGI.get(id_biegu)
        if proces is not None and proces.poll() is None:
            wpis = _PAUZY.setdefault(id_biegu, {'od': None, 'laczna': 0.0})
            if wpis['od'] is None:
                wpis['od'] = time.monotonic()
            try:
                os.kill(proces.pid, signal.SIGSTOP)
                stan = 'ok'
            except OSError as blad:
                wpis['od'] = None
                stan = ('blad', str(blad))
    if stan is None:
        handler._json({'ok': False,
                       'blad': 'Brak bieżącego wywołania o tym id_biegu '
                               '(wymiana już zakończona?).'}, 404)
        return
    if isinstance(stan, tuple):
        handler._json({'ok': False,
                       'blad': f'Nie udało się wstrzymać procesu: {stan[1]}'},
                      500)
        return
    handler._json({'ok': True, 'id_biegu': id_biegu, 'wstrzymany': True})


def obsluz_wznow(handler, dane: dict) -> None:
    """POST /api/czat-live/wznow — wznowienie wstrzymanej wymiany {id_biegu}.

    SIGCONT na procesie; zakończona pauza dopisuje się do sumy pauz biegu
    (skuteczne wydłużenie limitu o czas wstrzymania). Wznowienie biegu,
    który nie był wstrzymany, jest nieszkodliwe (idempotentne). D3: SIGCONT
    wysyłany POD _biegi_blokada po poll() — zakończonego biegu nie
    sygnalizujemy (wyścig reużycia PID), zwracamy nieszkodliwe ok."""
    id_biegu = re.sub(r'[^A-Za-z0-9_\-.]', '', str(dane.get('id_biegu') or ''))[:80]
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return
    stan = None   # None → brak biegu (404); 'ok'; ('blad', komunikat)
    with _biegi_blokada:
        proces = _BIEGI.get(id_biegu)
        wpis = _PAUZY.get(id_biegu)
        if proces is None:
            stan = None
        elif proces.poll() is not None:
            # proces już zakończony — nie sygnalizuj (reużycie PID);
            # wznawianie zakończonego biegu jest nieszkodliwe
            stan = 'ok'
        else:
            if wpis and wpis.get('od') is not None:
                wpis['laczna'] = float(wpis.get('laczna') or 0.0) \
                    + (time.monotonic() - wpis['od'])
                wpis['od'] = None
            try:
                os.kill(proces.pid, signal.SIGCONT)
                stan = 'ok'
            except OSError as blad:
                stan = ('blad', str(blad))
    if stan is None:
        handler._json({'ok': False,
                       'blad': 'Brak bieżącego wywołania o tym id_biegu '
                               '(wymiana już zakończona?).'}, 404)
        return
    if isinstance(stan, tuple):
        handler._json({'ok': False,
                       'blad': f'Nie udało się wznowić procesu: {stan[1]}'}, 500)
        return
    handler._json({'ok': True, 'id_biegu': id_biegu, 'wstrzymany': False})


def _sanityzuj_nazwe(nazwa) -> str:
    """Czysty basename bez path traversal i znaków sterujących."""
    nazwa = os.path.basename(str(nazwa or '').replace('\\', '/')).strip()
    nazwa = re.sub(r'[^0-9A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ ._\-()]+', '_', nazwa)
    nazwa = nazwa.strip(' .')
    return nazwa[:120] or 'plik'


# ZAŁĄCZNIKI BIUROWE (15.09.2026): narzędzie Read modelu nie czyta DOCX/XLSX/PPTX
# (audyt okna rozmowy: „DOCX i XLSX nie odczyta”). Po zapisie załącznika Hub
# wyciąga tekst do pliku obok: <plik>.txt — model czyta go zamiast oryginału.
ROZSZERZENIA_TEKST_BOCZNY = {'.docx', '.doc', '.odt', '.rtf', '.xlsx', '.xls', '.pptx'}


def _tekst_z_dokumentu(sciezka: Path) -> str | None:
    """Tekst dokumentu biurowego albo None (błąd nie wywraca zapisu załącznika)."""
    roz = sciezka.suffix.lower()
    try:
        if roz == '.docx':
            import docx  # python-docx
            d = docx.Document(str(sciezka))
            czesci = [a.text for a in d.paragraphs]
            for tab in d.tables:
                for w in tab.rows:
                    czesci.append(' | '.join(k.text.strip() for k in w.cells))
            return '\n'.join(czesci)
        soffice = shutil.which('soffice') or shutil.which('libreoffice')
        if not soffice:
            return None
        cel_konw = {'.xlsx': 'csv', '.xls': 'csv', '.pptx': 'pdf'}.get(roz, 'txt:Text')
        with tempfile.TemporaryDirectory(prefix='hub-zal-') as tmp:
            profil = Path(tmp) / 'profil'
            subprocess.run([soffice, f'-env:UserInstallation=file://{profil}', '--headless',
                            '--convert-to', cel_konw, '--outdir', tmp, str(sciezka)],
                           capture_output=True, timeout=90)
            wyniki = [x for x in Path(tmp).iterdir() if x.is_file()]
            if not wyniki:
                return None
            plik = wyniki[0]
            if plik.suffix.lower() == '.pdf':
                from pypdf import PdfReader
                return '\n\n'.join((s.extract_text() or '') for s in PdfReader(str(plik)).pages)
            return plik.read_text(encoding='utf-8', errors='replace')
    except Exception as blad:  # noqa: BLE001
        print(f'[ZALACZNIK] wyciąganie tekstu {sciezka.name}: {type(blad).__name__}: {blad}', flush=True)
        return None


def obsluz_plik(handler, dane: dict) -> None:
    """POST /api/czat-live/plik — zapis załącznika czatu na dysku serwera.

    {nazwa, content_base64, sprawa?} → {ok, sciezka, nazwa, bajty}.
    Kontekst sprawy aktywny → 'Katalog spraw procesowych/<folder>/
    _zalaczniki_czatu/<ts>-<nazwa>'; inaczej → pamiec/_zalaczniki/.

    TRYBY PAMIĘCI a zapis załącznika: plik zapisuje BACKEND (proces Hub),
    nie model — zapis NIE przechodzi przez reguły permissions trybu pamięci
    i dlatego nie łamie trybów incognito/sesja (ich blokady dotyczą narzędzi
    zapisu MODELU). Model dostaje wyłącznie ścieżkę w treści wiadomości
    ([ZAŁĄCZNIK: …]) i czyta ją narzędziem Read, dozwolonym we wszystkich
    trybach pamięci."""
    nazwa = _sanityzuj_nazwe(dane.get('nazwa'))
    rozszerzenie = Path(nazwa).suffix.lower()
    if rozszerzenie not in ROZSZERZENIA_ZALACZNIKOW:
        dozwolone = ', '.join(sorted(r.lstrip('.') for r in ROZSZERZENIA_ZALACZNIKOW))
        handler._json({'ok': False,
                       'blad': f'Niedozwolony typ pliku ({rozszerzenie or "brak"}). '
                               f'Dozwolone: {dozwolone}.'}, 400)
        return
    surowe = str(dane.get('content_base64') or '')
    # limit sprawdzany PRZED dekodowaniem (b64 ≈ 4/3 rozmiaru binarnego)
    if len(surowe) > LIMIT_ZALACZNIKA_B * 4 // 3 + 16:
        handler._json({'ok': False, 'blad': 'Plik przekracza limit 25 MB.'}, 413)
        return
    try:
        tresc = base64.b64decode(surowe, validate=True)
    except (ValueError, TypeError):
        handler._json({'ok': False, 'blad': 'Niepoprawne content_base64.'}, 400)
        return
    if not tresc:
        handler._json({'ok': False, 'blad': 'Pusty plik.'}, 400)
        return
    if len(tresc) > LIMIT_ZALACZNIKA_B:
        handler._json({'ok': False, 'blad': 'Plik przekracza limit 25 MB.'}, 413)
        return

    sprawa_id = (dane.get('sprawa') or '').strip()
    sprawa = _sprawa_z_vault(sprawa_id) if sprawa_id else None
    folder_sprawy = (sprawa or {}).get('folder')
    if folder_sprawy:
        # folder pochodzi z vault.json (nie od klienta) — bez path traversal
        katalog = KATALOG_SPRAW / folder_sprawy / '_zalaczniki_czatu'
    else:
        katalog = ZALACZNIKI_GLOBALNE
    try:
        katalog.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime('%Y%m%d-%H%M%S')
        cel = katalog / f'{ts}-{nazwa}'
        licznik = 1
        while cel.exists():
            cel = katalog / f'{ts}-{licznik}-{nazwa}'
            licznik += 1
        cel.write_bytes(tresc)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis pliku: {blad}'}, 500)
        return
    tekst_boczny = None
    if rozszerzenie in ROZSZERZENIA_TEKST_BOCZNY:
        tekst = _tekst_z_dokumentu(cel)
        if tekst and tekst.strip():
            try:
                sciezka_txt = cel.with_name(cel.name + '.txt')
                sciezka_txt.write_text(tekst, encoding='utf-8')
                tekst_boczny = str(sciezka_txt)
            except OSError:
                tekst_boczny = None
    handler._json({'ok': True, 'sciezka': str(cel), 'nazwa': cel.name,
                   'bajty': len(tresc), 'tekst': tekst_boczny,
                   'sprawa': sprawa_id if folder_sprawy else None})


# ── MOST czat→silnik ────────────────────────────────────────────────────────
# Handoff: gdy Harvey w rozmowie rozpozna sprawę na pełną procedurę, front
# (po potwierdzeniu Operatora) woła ten endpoint zamiast zwykłej wymiany
# czatu (obsluz_czat) — zamiast bezpośredniego `claude -p` w TYM procesie,
# zlecenie ląduje w skrzynce mostu i wykonuje je OSOBNY proces (obserwator,
# skill most-hub, preset 'etap'). Postęp wraca strumieniem plikowym
# (GET /api/most/strumien/<job_id>, serwer_hub._serve_most_strumien),
# wynik przez GET /api/most/wynik/<job_id> (serwer_hub._serve_most_wynik).
_URUCHOM_SILNIK_LINIE = {'etap-pierwszy', 'I', 'II', 'III', 'IV', 'V', 'auto'}
_URUCHOM_SILNIK_SPRAWA = {'biezaca', 'nowa'}


def _most_zlecenie_zapisz(case_folder: str, sygnatura: str, parametry: dict) -> dict:
    """Zapis zlecenia wariantu serwera (preset 'etap') do skrzynki mostu,
    reużywając serwer_hub._mcp_inbox_zapisz (kontrakt — sekcja 'Fakty bazowe':
    „Twórca: serwer_hub._mcp_inbox_zapisz(...)"; skrzynka fizycznie
    DANACO_MCP_INBOX/DANACO_HUB_ZLECENIA — obie nazwy wskazują ten sam katalog
    w hub.env). Import LENIWY: w chwili wywołania tego endpointu serwer_hub
    jest już w pełni załadowany (moduł __main__) — ten sam wzorzec co
    hub_terminal._audit, bez ryzyka cyklu importów."""
    import serwer_hub
    job = serwer_hub._mcp_inbox_zapisz(case_folder, sygnatura, 'etap', parametry, False)
    try:
        serwer_hub._audit_log(
            'most_uruchom_silnik',
            f"{job['id']} | linia={parametry.get('linia')} | "
            f"sprawa={'biezaca' if case_folder else 'nowa'} | "
            f"id_rozmowy={parametry.get('id_rozmowy')}")
    except Exception:
        pass
    try:
        serwer_hub._mcp_rotacja()
    except Exception:
        pass
    return job


def obsluz_uruchom_silnik(handler, dane: dict) -> None:
    """POST /api/czat-live/uruchom-silnik — handoff z czatu Harveya do pełnej
    procedury silnika (etap-pierwszy / linia I–V), uruchomionej w obserwatorze
    (proces ODDZIELNY od tego serwera).

    Body: {id_rozmowy, linia, sprawa:"biezaca"|"nowa", case_folder?,
           sygnatura?, zakres, tresc} → {ok:true, job_id} (job_id = nazwa
    pliku zlecenia bez .json — klucz korelacyjny dla strumienia i wyniku)."""
    id_rozmowy = re.sub(r'[^A-Za-z0-9_\-.]', '',
                        str(dane.get('id_rozmowy') or ''))[:120]
    if not id_rozmowy:
        handler._json({'ok': False, 'blad': 'Wymagane: id_rozmowy.'}, 400)
        return

    linia = (dane.get('linia') or '').strip()
    if linia not in _URUCHOM_SILNIK_LINIE:
        handler._json({'ok': False,
                       'blad': f'Nieznana linia: {linia!r}. Dozwolone: '
                               f'{", ".join(sorted(_URUCHOM_SILNIK_LINIE))}.'}, 400)
        return

    sprawa = (dane.get('sprawa') or '').strip().lower()
    if sprawa not in _URUCHOM_SILNIK_SPRAWA:
        handler._json({'ok': False,
                       'blad': f'Nieznana sprawa: {sprawa!r}. Dozwolone: '
                               f'biezaca, nowa.'}, 400)
        return

    tresc = (dane.get('tresc') or '').strip()
    if not tresc:
        handler._json({'ok': False, 'blad': 'Pusta treść (tresc).'}, 400)
        return

    zakres = str(dane.get('zakres') or '').strip()

    if sprawa == 'biezaca':
        case_folder_klient = (dane.get('case_folder') or '').strip()
        if not case_folder_klient:
            handler._json({'ok': False,
                           'blad': 'sprawa=biezaca wymaga case_folder.'}, 400)
            return
        # Folder NIGDY wprost od klienta bez walidacji — ten sam wzorzec co
        # obsluz_plik/obsluz_czat: weryfikacja przez repertorium/vault
        # (_sprawa_z_vault dopasowuje po id ALBO po folder), a do zlecenia
        # trafia wartość z vault.json, nie surowy string operatora.
        rekord_sprawy = _sprawa_z_vault(case_folder_klient)
        if not rekord_sprawy or not rekord_sprawy.get('folder'):
            handler._json({'ok': False,
                           'blad': 'Nieznana sprawa (case_folder poza '
                                   f'repertorium/vault): {case_folder_klient!r}.'}, 400)
            return
        case_folder = rekord_sprawy['folder']
        sygnatura = ((rekord_sprawy.get('sygnatura') or '').strip()
                    or (dane.get('sygnatura') or '').strip() or case_folder)
    else:   # 'nowa' — brak sprawy istniejącej, intake robi etap-pierwszy
        case_folder = ''
        sygnatura = f"CZAT/{datetime.now().strftime('%Y-%m-%d')}"

    parametry = {
        'zrodlo': 'czat',
        'id_rozmowy': id_rozmowy,
        'linia': linia,
        'tresc': tresc,
        'zakres': zakres,
    }

    try:
        job = _most_zlecenie_zapisz(case_folder, sygnatura, parametry)
    except Exception as e:
        handler._json({'ok': False,
                       'blad': f'Zapis zlecenia do skrzynki mostu: '
                               f'{type(e).__name__}: {e}'}, 500)
        return

    handler._json({'ok': True, 'job_id': job['id']})


def _skill_meta(plik_skilla: Path) -> tuple[str, str]:
    """(nazwa, opis) z frontmattera SKILL.md; nazwa zapasowa = katalog."""
    nazwa, opis = '', ''
    try:
        linie = plik_skilla.read_text(encoding='utf-8',
                                      errors='replace').splitlines()
    except OSError:
        linie = []
    if linie and linie[0].strip() == '---':
        for ln in linie[1:80]:
            if ln.strip() == '---':
                break
            if ln.startswith('name:') and not nazwa:
                nazwa = ln[5:].strip().strip('"\'')
            elif ln.startswith('description:') and not opis:
                opis = ln[12:].strip().strip('"\'')
    if not nazwa:
        nazwa = plik_skilla.parent.name
    # pierwsza linia opisu, przycięta do rozsądnej długości listy
    opis = (opis.splitlines() or [''])[0].strip()
    if len(opis) > 180:
        opis = opis[:177].rstrip() + '…'
    return nazwa, opis


def obsluz_skille(handler) -> None:
    """GET /api/czat-live/skille — skille dostępne dla `claude -p`.

    Źródła: ~/.claude/skills/** oraz pluginy marketplace
    (~/.claude/plugins/marketplaces/*/ — katalogi skills/*/SKILL.md).
    Zwraca {ok, skille:[{nazwa, opis, zrodlo}], liczba}."""
    pozycje: list[dict] = []
    widziane: set[str] = set()

    def dodaj(plik_skilla: Path, zrodlo: str) -> None:
        nazwa, opis = _skill_meta(plik_skilla)
        if not nazwa or nazwa in widziane:
            return
        widziane.add(nazwa)
        pozycje.append({'nazwa': nazwa, 'opis': opis, 'zrodlo': zrodlo})

    try:
        if KATALOG_SKILLI.is_dir():
            for p in sorted(KATALOG_SKILLI.rglob('SKILL.md')):
                dodaj(p, 'lokalny')
        if KATALOG_MARKETPLACE.is_dir():
            for rynek in sorted(KATALOG_MARKETPLACE.iterdir()):
                if not rynek.is_dir():
                    continue
                for p in sorted(rynek.glob('**/skills/*/SKILL.md')):
                    dodaj(p, rynek.name)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Listowanie skilli: {blad}'}, 500)
        return
    pozycje.sort(key=lambda s: s['nazwa'])
    handler._json({'ok': True, 'skille': pozycje, 'liczba': len(pozycje)})
