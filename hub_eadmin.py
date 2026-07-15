#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
DANACO Hub — e-Administrator Danaco Group (osobne okno platformy).

Backend modułu administracyjnego: każda wiadomość Operatora = jedno
wywołanie Claude Code (`claude -p … --output-format stream-json --verbose`)
z kontynuacją rozmowy przez --resume, wykonywane w KATALOGU ROBOCZYM
wybranym przez Operatora i w reżimie uprawnień nadanym per wiadomość.
Stdlib only — zgodnie z konwencją serwer_hub.py.

Endpointy (montowane w serwer_hub.py przez cienkie adaptery):
  GET  /eadmin                      → eadmin.html (osobne pełne okno)
  POST /api/eadmin/czat             → {wiadomosc, sesja?, id_biegu,
                                       katalog_roboczy, uprawnienia:{zapis,
                                       powloka, serwery_ssh,
                                       dodatkowe_katalogi:[…]}, model?,
                                       limit_s?} → {ok, id_biegu}
                                       (zdarzenia biegu → SSE strumień)
  GET  /api/eadmin/strumien/<id>    → SSE NA ŻYWO: init / text / narzedzie /
                                       wynik_narzedzia / blad / koniec
  POST /api/eadmin/stop             → {id_biegu} → terminate procesu claude
  GET  /api/eadmin/drzewo?sciezka=… → listing katalogu (wybór środowiska;
                                       tylko odczyt, korzenie z białej listy)
  GET  /api/eadmin/status           → łączność claude + test SSH danaco-data
                                       + lista hostów (PC Operatora:
                                       „wymaga konfiguracji")

Egzekwowanie uprawnień — DWIE warstwy, generowane PER WIADOMOŚĆ:
  twarda: plik ustawień permissions (tmp, sprzątany po biegu) podawany
          w `claude --settings` — składnia reguł ścieżkowych jak
          w konfiguracja/pamiec-tryby/*.settings.json; w trybie -p odmowa
          uprawnienia jest twardym odrzuceniem wywołania narzędzia;
  miękka: blok [ŚRODOWISKO] doklejany do instrukcji systemowej
          (konfiguracja/instrukcja-eadmin.txt, pełne --system-prompt).
Uwaga eksploatacyjna: Bash NIE ma ograniczenia ścieżkowego — powłoka=tak
oznacza pełne zaufanie w granicach konta ubuntu/sudo (odnotowane w UI).

Dziennik biegów: pamiec/dziennik-eadmin.jsonl
  {czas, katalog, uprawnienia, model, koszt, tury, przerwano}.
"""
from __future__ import annotations

import json
import os
import queue
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).parent                       # /opt/danaco/hub/aplikacja
HUB_ROOT = BASE.parent                             # /opt/danaco/hub
KONFIGURACJA = HUB_ROOT / 'konfiguracja'
PLIK_INSTRUKCJI = KONFIGURACJA / 'instrukcja-eadmin.txt'
PLIK_HOSTOW = KONFIGURACJA / 'eadmin-hosty.json'   # host/alias PC Operatora
# Pamięć e-Administratora — OSOBNY katalog z odrębnym prefiksem (izolacja
# jednokierunkowa: czat boczny/obserwator NIE czytają pamiec-eadmin —
# reguły deny w pamiec-tryby/*.settings.json; e-Administrator natomiast
# MOŻE czytać pamięć czatu, bo ma pełne RO).
PAMIEC_EADMIN = HUB_ROOT / 'pamiec-eadmin'
PLIK_DZIENNIKA = PAMIEC_EADMIN / 'dziennik-eadmin.jsonl'
PLIK_HTML = BASE / 'eadmin.html'

# Korzenie dozwolone dla przeglądarki drzewa ORAZ dla katalogu roboczego
# i katalogów dodatkowych — poza nimi 400 (środowisko zamknięte).
KORZENIE_DOZWOLONE = ('/opt/danaco', '/srv', '/home/ubuntu', '/etc', '/var/log')

MODELE = ('haiku', 'sonnet', 'opus', 'fable')
LIMIT_DOMYSLNY_S = 600
LIMIT_MIN_S, LIMIT_MAX_S = 30, 3600
SSE_KEEPALIVE_S = 15
LIMIT_SKROTU = 220          # skróty wejść/wyników narzędzi w zdarzeniach SSE
LIMIT_POZYCJI_DRZEWA = 500

SSH_DANACO_DATA = 'ssh ubuntu@10.66.0.2'

HOSTY_DOMYSLNE = {
    'danaco-system': {'etykieta': 'danaco-system', 'dostep': 'lokalny'},
    'danaco-data':   {'etykieta': 'danaco-data',
                      'dostep': 'ssh ubuntu@10.66.0.2'},
    'komputer-operatora': {
        'etykieta': 'Komputer Operatora (Windows)',
        # Miejsce na host/alias po zainstalowaniu OpenSSH na PC —
        # dopóki puste, UI pokazuje stan „wymaga konfiguracji".
        'dostep': '',
        'podpowiedz': ('Wymaga instalacji serwera OpenSSH na komputerze '
                       'Operatora (Windows: Ustawienia → System → Funkcje '
                       'opcjonalne → „Serwer OpenSSH", uruchomienie usługi '
                       'sshd), a następnie wpisania hosta/aliasu w polu '
                       '„dostep" pliku konfiguracja/eadmin-hosty.json '
                       '(np. "ssh operator@10.66.0.10").'),
    },
}


# ── rejestr biegów ───────────────────────────────────────────────────────────
# id_biegu → słownik biegu: {'proces': Popen, 'kolejka': Queue[(event, dane)],
# 'przerwano': bool, 'zakonczony': bool, 'start': monotonic}. Wzór blokady
# jak _BIEGI w hub_czat.py; kolejka w pamięci drenowana przez endpoint SSE.
_BIEGI: dict[str, dict] = {}
_biegi_blokada = threading.Lock()


# ── Konto e-Administratora (osobne od Harveya) ──────────────────────────────
# Osobny katalog konfiguracji + token OAuth (claude setup-token) konta
# dnaharnowicz@ (Max). Proces e-Administratora dziedziczy środowisko, ale
# nadpisuje CLAUDE_CONFIG_DIR i CLAUDE_CODE_OAUTH_TOKEN — dzięki temu e-Admin
# pracuje na SWOJEJ subskrypcji, a Harvey/obserwator/czat na koncie domyślnym.
KONFIG_EADMIN = Path('/opt/danaco/hub/.claude-eadmin')
PLIK_TOKENU_EADMIN = KONFIG_EADMIN / 'oauth-token'


def _srodowisko_eadmin() -> dict:
    """Środowisko procesu Claude e-Administratora z jego kontem."""
    srod = dict(os.environ)
    srod.setdefault('HOME', str(Path.home()))
    srod['CLAUDE_CONFIG_DIR'] = str(KONFIG_EADMIN)
    try:
        token = PLIK_TOKENU_EADMIN.read_text(encoding='utf-8').strip()
        if token:
            srod['CLAUDE_CODE_OAUTH_TOKEN'] = token
    except OSError:
        pass
    return srod


def _program_claude() -> str | None:
    sciezka = os.environ.get('DANACO_HUB_CLAUDE', '').strip()
    if sciezka and Path(sciezka).exists():
        return sciezka
    return shutil.which('claude')


def _czysty_id(wartosc) -> str:
    return re.sub(r'[^A-Za-z0-9_\-.]', '', str(wartosc or ''))[:80]


def _sciezka_dozwolona(sciezka: str) -> str | None:
    """Kanonizuje ścieżkę i sprawdza białą listę korzeni.
    Zwraca ścieżkę rzeczywistą albo None (poza środowiskiem)."""
    try:
        rzeczywista = os.path.realpath(str(sciezka or ''))
    except (OSError, ValueError):
        return None
    for korzen in KORZENIE_DOZWOLONE:
        if rzeczywista == korzen or rzeczywista.startswith(korzen + '/'):
            return rzeczywista
    return None


def _skrot(tekst, limit: int = LIMIT_SKROTU) -> str:
    tekst = re.sub(r'\s+', ' ', str(tekst or '')).strip()
    return tekst if len(tekst) <= limit else tekst[:limit - 1].rstrip() + '…'


def _skrot_wejscia(nazwa: str, wejscie: dict) -> str:
    """Jednolinijkowy opis wywołania narzędzia do transkryptu platformy."""
    wejscie = wejscie if isinstance(wejscie, dict) else {}
    if nazwa == 'Bash':
        return _skrot(wejscie.get('command'))
    if nazwa in ('Read', 'Write', 'Edit', 'NotebookEdit'):
        return _skrot(wejscie.get('file_path') or wejscie.get('notebook_path'))
    if nazwa in ('Grep', 'Glob'):
        czesci = [wejscie.get('pattern'), wejscie.get('path')]
        return _skrot(' — '.join(str(c) for c in czesci if c))
    if nazwa == 'Task':
        return _skrot(wejscie.get('description') or wejscie.get('prompt'))
    try:
        return _skrot(json.dumps(wejscie, ensure_ascii=False))
    except (TypeError, ValueError):
        return ''


def _skrot_wyniku(zawartosc) -> str:
    """Skrót treści tool_result (string albo lista bloków tekstowych)."""
    if isinstance(zawartosc, str):
        return _skrot(zawartosc)
    if isinstance(zawartosc, list):
        czesci = []
        for blok in zawartosc:
            if isinstance(blok, dict) and blok.get('type') == 'text':
                czesci.append(str(blok.get('text') or ''))
        return _skrot(' '.join(czesci))
    return ''


# ── uprawnienia: plik ustawień permissions (warstwa TWARDA) ─────────────────

def _regula_sciezki(katalog: str) -> str:
    """Ścieżka absolutna w regule permissions — składnia `//…` jak
    w działających plikach konfiguracja/pamiec-tryby/*.settings.json."""
    return '//' + katalog.lstrip('/')


def _zbuduj_ustawienia(uprawnienia: dict, katalog: str,
                       dodatkowe: list[str]) -> dict:
    allow = ['Read', 'Grep', 'Glob']
    deny = []
    if uprawnienia.get('zapis'):
        # pamiec-eadmin — własna pamięć aplikacji, w trybie RW zawsze pisalna
        for kat in [katalog, str(PAMIEC_EADMIN), *dodatkowe]:
            r = _regula_sciezki(kat)
            allow += [f'Write({r}/**)', f'Edit({r}/**)',
                      f'NotebookEdit({r}/**)']
        # Zapis poza regułami allow nie jest dopuszczany (tryb -p: brak
        # reguły = odmowa); newralgiczne lokalizacje dodatkowo jawnie:
        deny += ['Write(~/.claude/**)', 'Edit(~/.claude/**)',
                 'Write(~/.claude.json)', 'Edit(~/.claude.json)']
    else:
        deny += ['Write', 'Edit', 'NotebookEdit']
    if uprawnienia.get('powloka'):
        # Bash bez ograniczenia ścieżkowego — pełne zaufanie (adnotacja w UI).
        allow.append('Bash')
    else:
        deny.append('Bash')
    return {'permissions': {'allow': allow, 'deny': deny}}


def _zapisz_ustawienia_tmp(ustawienia: dict) -> Path:
    fd, nazwa = tempfile.mkstemp(prefix='eadmin-ustawienia-',
                                 suffix='.settings.json')
    with os.fdopen(fd, 'w', encoding='utf-8') as plik:
        json.dump(ustawienia, plik, ensure_ascii=False, indent=1)
    return Path(nazwa)


# ── prompt systemowy: instrukcja + blok [ŚRODOWISKO] (warstwa MIĘKKA) ──────

def _tresc_instrukcji() -> str:
    try:
        return PLIK_INSTRUKCJI.read_text(encoding='utf-8').strip()
    except OSError:
        return ''


def _blok_srodowiska(katalog: str, uprawnienia: dict,
                     dodatkowe: list[str]) -> str:
    zapis = bool(uprawnienia.get('zapis'))
    powloka = bool(uprawnienia.get('powloka'))
    ssh = bool(uprawnienia.get('serwery_ssh'))
    opis_zapisu = ('RW — zapis dozwolony wyłącznie w katalogu roboczym '
                   'i katalogach dodatkowych' if zapis else
                   'RO — tylko odczyt, wszystkie zapisy plikowe '
                   'zablokowane technicznie')
    opis_powloki = ('tak' if powloka
                    else 'nie — narzędzie Bash zablokowane technicznie')
    linie = [
        '[ŚRODOWISKO] — stan na bieżącą wiadomość (nadrzędny wobec '
        'wcześniejszych ustaleń rozmowy):',
        f'- Katalog roboczy: {katalog}',
        f'- Tryb zapisu: {opis_zapisu}',
        f'- Powłoka (Bash): {opis_powloki}',
    ]
    if ssh:
        linie.append('- Dostęp SSH do serwerów: tak — danaco-data: '
                     f'{SSH_DANACO_DATA} (klucz skonfigurowany).')
    else:
        linie.append('- Dostęp SSH do serwerów: nie.')
        if powloka:
            linie.append('  ZAKAZ: mimo dostępnej powłoki NIE wolno Ci '
                         'nawiązywać połączeń ssh/scp/rsync z żadnym hostem.')
    if dodatkowe:
        linie.append('- Katalogi dodatkowe (dostępne obok roboczego): '
                     + '; '.join(dodatkowe))
    else:
        linie.append('- Katalogi dodatkowe: brak.')
    linie.append(f'- Pamięć własna: {PAMIEC_EADMIN}/ '
                 + ('(RW — notatki .md, jeden fakt = jeden plik).' if zapis
                    else '(w trybie RO bez zapisu).')
                 + ' Pamięć czatu bocznego LexExpert '
                   '(/opt/danaco/hub/pamiec/** i akta spraw _pamiec/**) wolno '
                   'Ci CZYTAĆ do celów nadzoru; nie zapisujesz tam nic.')
    return '\n'.join(linie)


# ── dziennik ─────────────────────────────────────────────────────────────────

def _dopisz_dziennik(rekord: dict) -> None:
    try:
        PLIK_DZIENNIKA.parent.mkdir(parents=True, exist_ok=True)
        with open(PLIK_DZIENNIKA, 'a', encoding='utf-8') as dz:
            dz.write(json.dumps(rekord, ensure_ascii=False) + '\n')
    except OSError:
        pass


# ── bieg: czytnik stream-json → kolejka zdarzeń SSE ─────────────────────────

def _wyslij(bieg: dict, zdarzenie: str, dane: dict) -> None:
    bieg['kolejka'].put((zdarzenie, json.dumps(dane, ensure_ascii=False)))


def _przetworz_linie(bieg: dict, linia: str) -> bool:
    """Jedno zdarzenie stream-json → zdarzenie SSE. True = był `result`."""
    try:
        zd = json.loads(linia)
    except ValueError:
        return False
    typ = zd.get('type')
    if typ == 'system' and zd.get('subtype') == 'init':
        bieg['sesja'] = zd.get('session_id') or bieg.get('sesja')
        _wyslij(bieg, 'init', {
            'model': zd.get('model'),
            'sesja': bieg.get('sesja'),
            'narzedzia': len(zd.get('tools') or []),
            'katalog': zd.get('cwd'),
        })
    elif typ == 'assistant':
        for blok in (zd.get('message') or {}).get('content') or []:
            if not isinstance(blok, dict):
                continue
            if blok.get('type') == 'text' and blok.get('text'):
                _wyslij(bieg, 'text', {'tekst': blok['text']})
            elif blok.get('type') == 'tool_use':
                nazwa = str(blok.get('name') or 'narzędzie')
                _wyslij(bieg, 'narzedzie', {
                    'nazwa': nazwa,
                    'wejscie': _skrot_wejscia(nazwa, blok.get('input')),
                })
    elif typ == 'user':
        for blok in (zd.get('message') or {}).get('content') or []:
            if isinstance(blok, dict) and blok.get('type') == 'tool_result':
                _wyslij(bieg, 'wynik_narzedzia', {
                    'skrot': _skrot_wyniku(blok.get('content')),
                    'blad': bool(blok.get('is_error')),
                })
    elif typ == 'result':
        bieg['wynik'] = zd
        return True
    return False


def _czytaj_bieg(id_biegu: str, bieg: dict, limit_s: int) -> None:
    """Wątek czytający stdout procesu claude (stream-json linia po linii)."""
    proces = bieg['proces']

    def _ubij_po_limicie():
        bieg['limit_przekroczony'] = True
        try:
            proces.kill()
        except OSError:
            pass

    budzik = threading.Timer(limit_s, _ubij_po_limicie)
    budzik.daemon = True
    budzik.start()
    byl_wynik = False
    try:
        for linia in proces.stdout:
            linia = linia.strip()
            if linia and _przetworz_linie(bieg, linia):
                byl_wynik = True
    except (OSError, ValueError):
        pass
    finally:
        budzik.cancel()
        try:
            proces.wait(timeout=10)
        except (subprocess.TimeoutExpired, OSError):
            try:
                proces.kill()
            except OSError:
                pass
        # sprzątanie pliku ustawień biegu (tmp)
        try:
            plik = bieg.get('plik_ustawien')
            if plik:
                Path(plik).unlink(missing_ok=True)
        except OSError:
            pass

        wynik = bieg.get('wynik') or {}
        przerwano = bool(bieg.get('przerwano'))
        blad = None
        if bieg.get('limit_przekroczony'):
            blad = f'Przekroczono limit czasu biegu ({limit_s} s).'
        elif przerwano:
            blad = 'Bieg przerwany przez Operatora.'
        elif not byl_wynik:
            koncowka = ''
            try:
                koncowka = (proces.stderr.read() or '').strip()[-400:]
            except (OSError, ValueError):
                pass
            blad = ('Proces claude zakończył się bez wyniku'
                    + (f': {koncowka}' if koncowka else '.'))
        elif wynik.get('is_error'):
            blad = _skrot(wynik.get('result') or 'Błąd biegu.', 400)

        _wyslij(bieg, 'koniec', {
            'ok': byl_wynik and not wynik.get('is_error')
                  and not przerwano and not bieg.get('limit_przekroczony'),
            'sesja': wynik.get('session_id') or bieg.get('sesja'),
            'koszt_usd': wynik.get('total_cost_usd'),
            'tury': wynik.get('num_turns'),
            'czas_s': round(time.monotonic() - bieg['start'], 1),
            'przerwano': przerwano,
            'blad': blad,
        })
        bieg['zakonczony'] = True
        _dopisz_dziennik({
            'czas': datetime.now().isoformat(timespec='seconds'),
            'katalog': bieg['katalog'],
            'uprawnienia': bieg['uprawnienia'],
            'model': bieg['model'] or 'domyślny',
            'koszt': wynik.get('total_cost_usd'),
            'tury': wynik.get('num_turns'),
            'przerwano': przerwano,
        })


def _sprzatnij_stare_biegi() -> None:
    """Zakończone biegi bez podłączonego strumienia nie mogą wisieć w pamięci
    bez końca — po 30 min od startu wpis znika z rejestru."""
    prog = time.monotonic() - 1800
    with _biegi_blokada:
        for klucz in [k for k, b in _BIEGI.items()
                      if b.get('zakonczony') and b['start'] < prog]:
            _BIEGI.pop(klucz, None)


# ── endpointy ────────────────────────────────────────────────────────────────

def obsluz_czat(handler, dane: dict) -> None:
    """POST /api/eadmin/czat — start biegu; zdarzenia płyną strumieniem SSE."""
    wiadomosc = (dane.get('wiadomosc') or '').strip()
    if not wiadomosc:
        handler._json({'ok': False, 'blad': 'Pusta wiadomość.'}, 400)
        return
    id_biegu = _czysty_id(dane.get('id_biegu'))
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return

    katalog = _sciezka_dozwolona(dane.get('katalog_roboczy'))
    if not katalog:
        handler._json({'ok': False,
                       'blad': 'Katalog roboczy poza dozwolonymi korzeniami '
                               f'({", ".join(KORZENIE_DOZWOLONE)}).'}, 400)
        return
    if not os.path.isdir(katalog):
        handler._json({'ok': False,
                       'blad': f'Katalog roboczy nie istnieje albo nie jest '
                               f'katalogiem: {katalog}'}, 400)
        return

    upr_we = dane.get('uprawnienia') or {}
    if not isinstance(upr_we, dict):
        upr_we = {}
    dodatkowe: list[str] = []
    for pozycja in (upr_we.get('dodatkowe_katalogi') or [])[:16]:
        kat = _sciezka_dozwolona(pozycja)
        if not kat or not os.path.isdir(kat):
            handler._json({'ok': False,
                           'blad': f'Katalog dodatkowy niedozwolony albo '
                                   f'nieistniejący: {pozycja}'}, 400)
            return
        if kat != katalog and kat not in dodatkowe:
            dodatkowe.append(kat)
    uprawnienia = {'zapis': bool(upr_we.get('zapis')),
                   'powloka': bool(upr_we.get('powloka')),
                   'serwery_ssh': bool(upr_we.get('serwery_ssh')),
                   'dodatkowe_katalogi': dodatkowe}

    model = (dane.get('model') or '').strip()
    if model and model not in MODELE:
        handler._json({'ok': False, 'blad': f'Nieznany model: {model!r}. '
                       f'Dozwolone: {", ".join(MODELE)}.'}, 400)
        return
    sesja = _czysty_id(dane.get('sesja'))
    try:
        limit_s = int(dane.get('limit_s') or LIMIT_DOMYSLNY_S)
    except (TypeError, ValueError):
        limit_s = LIMIT_DOMYSLNY_S
    limit_s = max(LIMIT_MIN_S, min(LIMIT_MAX_S, limit_s))

    program = _program_claude()
    if not program:
        handler._json({'ok': False,
                       'blad': 'Program claude niedostępny na serwerze.'}, 500)
        return
    instrukcja = _tresc_instrukcji()
    if not instrukcja:
        # fail-closed: bez instrukcji nie składamy promptu zastępczego
        handler._json({'ok': False,
                       'blad': f'Brak instrukcji systemowej: '
                               f'{PLIK_INSTRUKCJI}'}, 500)
        return

    _sprzatnij_stare_biegi()
    with _biegi_blokada:
        if id_biegu in _BIEGI:
            handler._json({'ok': False,
                           'blad': f'Bieg {id_biegu} już trwa.'}, 409)
            return

    prompt = instrukcja + '\n\n' + _blok_srodowiska(katalog, uprawnienia,
                                                    dodatkowe)
    try:
        plik_ustawien = _zapisz_ustawienia_tmp(
            _zbuduj_ustawienia(uprawnienia, katalog, dodatkowe))
    except OSError as blad:
        handler._json({'ok': False,
                       'blad': f'Plik ustawień biegu: {blad}'}, 500)
        return

    wywolanie = [program, '-p', wiadomosc,
                 '--output-format', 'stream-json', '--verbose',
                 '--system-prompt', prompt,
                 '--settings', str(plik_ustawien)]
    if sesja:
        wywolanie += ['--resume', sesja]
    if model:
        wywolanie += ['--model', model]
    for kat in dodatkowe:
        wywolanie += ['--add-dir', kat]

    srodowisko = _srodowisko_eadmin()
    try:
        proces = subprocess.Popen(
            wywolanie, cwd=katalog, env=srodowisko,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding='utf-8', errors='replace')
    except OSError as blad:
        try:
            plik_ustawien.unlink(missing_ok=True)
        except OSError:
            pass
        handler._json({'ok': False, 'blad': f'Uruchomienie: {blad}'}, 500)
        return

    bieg = {'proces': proces, 'kolejka': queue.Queue(),
            'przerwano': False, 'zakonczony': False,
            'start': time.monotonic(), 'sesja': sesja or None,
            'plik_ustawien': str(plik_ustawien), 'katalog': katalog,
            'uprawnienia': uprawnienia, 'model': model, 'wynik': None,
            'limit_przekroczony': False}
    with _biegi_blokada:
        _BIEGI[id_biegu] = bieg
    watek = threading.Thread(target=_czytaj_bieg,
                             args=(id_biegu, bieg, limit_s),
                             name=f'eadmin-bieg-{id_biegu}', daemon=True)
    watek.start()
    handler._json({'ok': True, 'id_biegu': id_biegu, 'katalog': katalog,
                   'uprawnienia': uprawnienia, 'limit_s': limit_s})


def obsluz_strumien(handler, id_biegu: str) -> None:
    """GET /api/eadmin/strumien/<id_biegu> — SSE zdarzeń biegu NA ŻYWO."""
    id_biegu = _czysty_id(id_biegu)
    with _biegi_blokada:
        bieg = _BIEGI.get(id_biegu)
    if bieg is None:
        handler._error(404, f'Brak biegu {id_biegu} (zakończony albo '
                            'nieznany).')
        return
    try:
        handler.send_response(200)
        handler.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        handler.send_header('Cache-Control', 'no-cache, no-store')
        handler.send_header('Connection', 'keep-alive')
        handler.send_header('X-Accel-Buffering', 'no')
        handler.end_headers()
        handler.wfile.write(b'retry: 3000\n\n')
        handler.wfile.flush()
    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
        return
    try:
        while True:
            try:
                zdarzenie, dane = bieg['kolejka'].get(timeout=SSE_KEEPALIVE_S)
            except queue.Empty:
                # keep-alive komentarzem SSE co SSE_KEEPALIVE_S
                handler.wfile.write(b': keep-alive\n\n')
                handler.wfile.flush()
                continue
            handler.wfile.write(
                f'event: {zdarzenie}\ndata: {dane}\n\n'.encode('utf-8'))
            handler.wfile.flush()
            if zdarzenie == 'koniec':
                break
    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError,
            OSError):
        pass
    finally:
        # sprzątanie rejestru po zdrenowaniu (bieg zakończony) — przy zerwaniu
        # połączenia w trakcie biegu wpis zostaje (STOP nadal możliwy).
        with _biegi_blokada:
            if _BIEGI.get(id_biegu) is bieg and bieg.get('zakonczony'):
                _BIEGI.pop(id_biegu, None)


def obsluz_stop(handler, dane: dict) -> None:
    """POST /api/eadmin/stop — {id_biegu} → terminate procesu claude."""
    id_biegu = _czysty_id(dane.get('id_biegu'))
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return
    with _biegi_blokada:
        bieg = _BIEGI.get(id_biegu)
        if bieg is not None:
            bieg['przerwano'] = True
    if bieg is None or bieg.get('zakonczony'):
        handler._json({'ok': False,
                       'blad': 'Brak trwającego biegu o tym id_biegu.'}, 404)
        return
    try:
        bieg['proces'].terminate()
    except OSError:
        pass
    handler._json({'ok': True, 'przerwano': True, 'id_biegu': id_biegu})


def obsluz_drzewo(handler) -> None:
    """GET /api/eadmin/drzewo?sciezka=… — listing katalogu (tylko odczyt).
    Sanityzacja: realpath + biała lista korzeni; poza korzeniami → 400."""
    zapytanie = urllib.parse.parse_qs(
        urllib.parse.urlparse(handler.path).query)
    surowa = (zapytanie.get('sciezka') or [KORZENIE_DOZWOLONE[0]])[0]
    sciezka = _sciezka_dozwolona(urllib.parse.unquote(surowa))
    if not sciezka:
        handler._json({'ok': False,
                       'blad': 'Ścieżka poza dozwolonymi korzeniami '
                               f'({", ".join(KORZENIE_DOZWOLONE)}).',
                       'korzenie': list(KORZENIE_DOZWOLONE)}, 400)
        return
    if not os.path.isdir(sciezka):
        handler._json({'ok': False,
                       'blad': f'Nie jest katalogiem: {sciezka}'}, 400)
        return
    pozycje = []
    obciete = False
    try:
        with os.scandir(sciezka) as wpisy:
            for wpis in wpisy:
                try:
                    katalogowy = wpis.is_dir(follow_symlinks=False)
                    rozmiar = 0 if katalogowy else wpis.stat(
                        follow_symlinks=False).st_size
                except OSError:
                    continue
                pozycje.append({'nazwa': wpis.name,
                                'typ': 'katalog' if katalogowy else 'plik',
                                'rozmiar': rozmiar})
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Odczyt katalogu: {blad}'}, 500)
        return
    pozycje.sort(key=lambda p: (p['typ'] != 'katalog',
                                p['nazwa'].lower()))
    if len(pozycje) > LIMIT_POZYCJI_DRZEWA:
        pozycje = pozycje[:LIMIT_POZYCJI_DRZEWA]
        obciete = True
    nadrzedny = os.path.dirname(sciezka)
    handler._json({'ok': True, 'sciezka': sciezka,
                   'nadrzedny': nadrzedny if _sciezka_dozwolona(nadrzedny)
                   else None,
                   'pozycje': pozycje, 'obciete': obciete,
                   'korzenie': list(KORZENIE_DOZWOLONE)})


def _hosty_konfig() -> dict:
    """konfiguracja/eadmin-hosty.json z nałożeniem na domyślne."""
    hosty = json.loads(json.dumps(HOSTY_DOMYSLNE))   # głęboka kopia
    try:
        dane = json.loads(PLIK_HOSTOW.read_text(encoding='utf-8'))
        for klucz, wpis in (dane or {}).items():
            if klucz in hosty and isinstance(wpis, dict):
                hosty[klucz].update(wpis)
    except (OSError, ValueError):
        pass
    return hosty


def _test_ssh(adres: str, limit: int = 6) -> tuple[bool, str]:
    """`ssh -o BatchMode=yes <adres> hostname` — (ok, hostname/błąd)."""
    czesci = adres.split()
    cel = czesci[-1] if czesci else adres
    try:
        wynik = subprocess.run(
            ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5',
             cel, 'hostname'],
            capture_output=True, text=True, timeout=limit)
    except subprocess.TimeoutExpired:
        return False, f'przekroczono limit {limit} s'
    except OSError as blad:
        return False, str(blad)
    if wynik.returncode == 0:
        return True, (wynik.stdout or '').strip()
    return False, _skrot((wynik.stderr or 'błąd połączenia').strip(), 160)


def obsluz_status(handler) -> None:
    """GET /api/eadmin/status — łączność claude + hosty (test SSH na żywo)."""
    program = _program_claude()
    claude_info = {'ok': False, 'program': program}
    if program:
        try:
            w = subprocess.run([program, '--version'], capture_output=True,
                               text=True, timeout=20, env=_srodowisko_eadmin())
            claude_info = {'ok': w.returncode == 0, 'program': program,
                           'wersja': (w.stdout or w.stderr).strip()}
        except (subprocess.TimeoutExpired, OSError) as blad:
            claude_info = {'ok': False, 'program': program,
                           'blad': f'claude --version: {blad}'}
    else:
        claude_info['blad'] = 'Nie znaleziono programu claude w PATH.'

    hosty_cfg = _hosty_konfig()
    hosty = []
    # danaco-system — maszyna lokalna procesu Hub: zawsze ok.
    hosty.append({'id': 'danaco-system',
                  'etykieta': hosty_cfg['danaco-system']['etykieta'],
                  'stan': 'ok', 'szczegoly': 'serwer lokalny'})
    # danaco-data — realny test ssh (BatchMode, timeout 6 s).
    ok, info = _test_ssh(hosty_cfg['danaco-data']['dostep'])
    hosty.append({'id': 'danaco-data',
                  'etykieta': hosty_cfg['danaco-data']['etykieta'],
                  'stan': 'ok' if ok else 'blad',
                  'szczegoly': info,
                  'dostep': hosty_cfg['danaco-data']['dostep']})
    # komputer-operatora — dopóki brak hosta w konfiguracji: wymaga
    # konfiguracji (dostępu NIE symulujemy).
    pc = hosty_cfg['komputer-operatora']
    if (pc.get('dostep') or '').strip():
        ok, info = _test_ssh(pc['dostep'])
        hosty.append({'id': 'komputer-operatora',
                      'etykieta': pc['etykieta'],
                      'stan': 'ok' if ok else 'blad',
                      'szczegoly': info, 'dostep': pc['dostep']})
    else:
        hosty.append({'id': 'komputer-operatora',
                      'etykieta': pc['etykieta'],
                      'stan': 'wymaga-konfiguracji',
                      'szczegoly': pc.get('podpowiedz', ''),
                      'dostep': ''})

    handler._json({'ok': True, 'claude': claude_info, 'hosty': hosty,
                   'modele': list(MODELE),
                   'korzenie': list(KORZENIE_DOZWOLONE),
                   'limit_domyslny_s': LIMIT_DOMYSLNY_S,
                   'instrukcja': PLIK_INSTRUKCJI.name,
                   'instrukcja_jest': bool(_tresc_instrukcji())})
