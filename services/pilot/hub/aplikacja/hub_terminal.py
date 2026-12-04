#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — TERMINAL (PTY) Danaco Pilota Danaco Group.

Prawdziwy interaktywny terminal oparty o pseudoterminal (moduł `pty` +
`/bin/bash`) uruchamiany na koncie procesu Huba (ubuntu). Aplikacja jest
JEDNOOSOBOWA (loguje się wyłącznie Właściciel), a terminal jest dostępny
dopiero PO zalogowaniu do Huba — wszystkie trasy montowane w serwer_hub.py
mają wymaga_auth=True (fail-closed).

Rejestr sesji trzymany w pamięci procesu:
  • maksymalnie MAX_SESJE (4) równoczesnych, aktywnych sesji,
  • timeout bezczynności IDLE_TIMEOUT (30 min) ze sprzątaniem (reaper),
  • bufor ostatnich ~BUFOR_MAX (200 KB) bajtów wyjścia per sesja, odtwarzany
    do klienta po (re)connekcie strumienia SSE (przywrócenie scrollbacku).

Endpointy (montowane w serwer_hub.py przez cienkie adaptery — wzór
_serve_eadmin_*; wszystkie wymaga_auth=True):
  POST /api/terminal/start     {kolumny, wiersze}            → {ok, id}
  POST /api/terminal/wejscie   {id, dane_b64}               → {ok}
  POST /api/terminal/rozmiar   {id, kolumny, wiersze}       → {ok}
  GET  /api/terminal/strumien/<id>                          → SSE:
        event „dane" (base64 wyjścia), keep-alive co 15 s (komentarz SSE),
        event „koniec" po śmierci powłoki (data = kod wyjścia).
  POST /api/terminal/zamknij   {id}                          → {ok}

Przy starcie sesji — wpis do dziennika audytu (serwer_hub._audit_log,
ta sama konwencja: „{ts} | {action} | {detail}").

Stdlib only — zgodnie z konwencją serwer_hub.py / hub_eadmin.py.
"""

import base64
import fcntl
import os
import pty
import queue
import secrets
import select
import signal
import struct
import termios
import threading
import time

# ─── Parametry rejestru ──────────────────────────────────────────────────
MAX_SESJE = 4                 # maksimum równoczesnych aktywnych sesji
IDLE_TIMEOUT = 30 * 60        # 30 min bezczynności → sprzątanie sesji
BUFOR_MAX = 200 * 1024        # ~200 KB ostatniego wyjścia per sesja
SSE_KEEPALIVE_S = 15          # keep-alive komentarzem SSE co 15 s
_READ_CHUNK = 65536           # rozmiar pojedynczego odczytu z master fd
_KOLEJKA_MAX = 2000           # limit backlogu zdarzeń per subskrybent SSE

# Rejestr sesji: id → dict(sesja). Chroniony globalną blokadą _REJESTR_LOCK.
_SESJE = {}
_REJESTR_LOCK = threading.Lock()


# ─── Audyt — reużycie konwencji serwer_hub._audit_log ────────────────────
def _audit(action: str, detail: str = '') -> None:
    """Wpis do dziennika audytu Huba tą samą konwencją co serwer_hub.
    Import leniwy — serwer_hub w chwili wywołania jest już w pełni załadowany
    (moduł __main__), więc nie ma ryzyka cyklu importów."""
    try:
        import serwer_hub
        serwer_hub._audit_log(action, detail)
    except Exception:
        pass


# ─── Pomocnicze: rozmiar okna PTY ────────────────────────────────────────
def _ustaw_rozmiar(fd: int, wiersze: int, kolumny: int) -> None:
    try:
        okno = struct.pack('HHHH', int(wiersze), int(kolumny), 0, 0)
        fcntl.ioctl(fd, termios.TIOCSWINSZ, okno)
    except (OSError, ValueError):
        pass


def _clamp(v, lo, hi, dom):
    try:
        v = int(v)
    except (TypeError, ValueError):
        return dom
    return max(lo, min(hi, v))


# ─── Uruchomienie powłoki na PTY ─────────────────────────────────────────
def _uruchom_pty(sid: str, kolumny: int, wiersze: int) -> dict:
    """Tworzy pseudoterminal, uruchamia /bin/bash jako lidera nowej sesji
    z PTY jako terminalem sterującym i zwraca strukturę sesji z wątkiem
    czytającym wyjście."""
    import subprocess
    master_fd, slave_fd = pty.openpty()
    nazwa_slave = os.ttyname(slave_fd)
    _ustaw_rozmiar(master_fd, wiersze, kolumny)

    srodowisko = dict(os.environ)
    srodowisko['TERM'] = 'xterm-256color'
    if not srodowisko.get('LANG'):
        srodowisko['LANG'] = 'C.UTF-8'
    # COLUMNS/LINES ze środowiska Huba wprowadzają w błąd nową powłokę —
    # rozmiar bierze się z ioctl(TIOCSWINSZ).
    srodowisko.pop('COLUMNS', None)
    srodowisko.pop('LINES', None)

    def _przed_exec():
        # Nowa sesja + PTY jako terminal sterujący (job control, sygnały).
        os.setsid()
        fd = os.open(nazwa_slave, os.O_RDWR)
        try:
            fcntl.ioctl(fd, termios.TIOCSCTTY, 0)
        finally:
            os.close(fd)

    proc = subprocess.Popen(
        ['/bin/bash'],
        stdin=slave_fd, stdout=slave_fd, stderr=slave_fd,
        preexec_fn=_przed_exec, close_fds=True,
        env=srodowisko, cwd=os.path.expanduser('~'),
    )
    os.close(slave_fd)   # rodzic trzyma tylko master

    sesja = {
        'id': sid,
        'master_fd': master_fd,
        'proc': proc,
        'kolumny': kolumny,
        'wiersze': wiersze,
        'bufor': bytearray(),
        'subskrybenci': [],           # lista queue.Queue aktywnych SSE
        'lock': threading.Lock(),
        'aktywnosc': time.monotonic(),
        'zakonczony': False,
        'kod': None,
        'utworzono': time.time(),
    }
    watek = threading.Thread(target=_petla_czytania, args=(sesja,),
                             name=f'terminal-{sid}', daemon=True)
    watek.start()
    return sesja


def _petla_czytania(sesja: dict) -> None:
    """Wątek: czyta wyjście PTY, dopisuje do bufora (z przycięciem do
    BUFOR_MAX) i rozgłasza base64 do subskrybentów SSE. EOF/śmierć powłoki
    → oznaczenie końca."""
    fd = sesja['master_fd']
    while True:
        try:
            gotowe, _, _ = select.select([fd], [], [], 1.0)
        except (OSError, ValueError):
            break
        if not gotowe:
            continue
        try:
            dane = os.read(fd, _READ_CHUNK)
        except OSError:
            dane = b''
        if not dane:
            break
        b64 = base64.b64encode(dane).decode('ascii')
        with sesja['lock']:
            # Wyjście z PTY to również aktywność sesji — bez tego reaper
            # ubijał żywe zadania bez wejścia z klawiatury (tail -f,
            # długi build). Poprawka z weryfikacji bliźniaczej 16.07.
            sesja['aktywnosc'] = time.monotonic()
            sesja['bufor'].extend(dane)
            nadmiar = len(sesja['bufor']) - BUFOR_MAX
            if nadmiar > 0:
                del sesja['bufor'][:nadmiar]
            for q in list(sesja['subskrybenci']):
                try:
                    q.put_nowait(('dane', b64))
                except queue.Full:
                    pass
    _oznacz_koniec(sesja)


def _oznacz_koniec(sesja: dict) -> None:
    """Oznacza sesję jako zakończoną, rozgłasza event „koniec" (kod wyjścia)
    i zamyka master fd. Idempotentne."""
    with sesja['lock']:
        if sesja['zakonczony']:
            return
        sesja['zakonczony'] = True
        try:
            kod = sesja['proc'].poll()
        except Exception:
            kod = None
        sesja['kod'] = kod
        for q in list(sesja['subskrybenci']):
            try:
                q.put_nowait(('koniec', '' if kod is None else str(kod)))
            except queue.Full:
                pass
    try:
        os.close(sesja['master_fd'])
    except OSError:
        pass


def _ubij_proces(sesja: dict) -> None:
    """Terminuje grupę procesów powłoki (SIGTERM → SIGKILL fallback)."""
    proc = sesja.get('proc')
    if proc is None:
        return
    try:
        if proc.poll() is None:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except (OSError, ProcessLookupError):
        pass
    # krótki fallback na SIGKILL, gdyby powłoka ignorowała SIGTERM
    for _ in range(20):
        try:
            if proc.poll() is not None:
                break
        except Exception:
            break
        time.sleep(0.05)
    try:
        if proc.poll() is None:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
    except (OSError, ProcessLookupError):
        pass


def _nowy_id() -> str:
    return secrets.token_hex(8)


def _reap_martwe_locked() -> None:
    """Usuwa z rejestru sesje zakończone (wywołuj z _REJESTR_LOCK)."""
    do_usun = [sid for sid, s in _SESJE.items() if s.get('zakonczony')]
    for sid in do_usun:
        _SESJE.pop(sid, None)


# ─── Reaper bezczynności — wątek uruchamiany raz przy imporcie ───────────
def _petla_reapera() -> None:
    while True:
        time.sleep(60)
        teraz = time.monotonic()
        do_zamkniecia = []
        with _REJESTR_LOCK:
            for sid, s in list(_SESJE.items()):
                martwy = s.get('zakonczony')
                bezczynny = (teraz - s.get('aktywnosc', teraz)) > IDLE_TIMEOUT
                # dopisz też sesje, których proces zniknął mimo braku EOF
                try:
                    zombi = (s['proc'].poll() is not None) and not martwy
                except Exception:
                    zombi = False
                if martwy:
                    _SESJE.pop(sid, None)
                elif bezczynny or zombi:
                    do_zamkniecia.append((sid, s, 'bezczynnosc' if bezczynny else 'zombi'))
        for sid, s, powod in do_zamkniecia:
            _ubij_proces(s)
            _oznacz_koniec(s)
            with _REJESTR_LOCK:
                _SESJE.pop(sid, None)
            _audit('terminal_reap', f'{sid} | {powod}')


_REAPER = threading.Thread(target=_petla_reapera, name='terminal-reaper',
                           daemon=True)
_REAPER.start()


# ═══════════════════════════════════════════════════════════════════════════
# ADAPTERY HTTP (wywoływane z cienkich handlerów serwer_hub.py)
# ═══════════════════════════════════════════════════════════════════════════
def obsluz_start(handler, dane: dict) -> None:
    """POST /api/terminal/start {kolumny,wiersze} → {ok,id}."""
    kolumny = _clamp(dane.get('kolumny'), 10, 500, 80)
    wiersze = _clamp(dane.get('wiersze'), 4, 300, 24)
    with _REJESTR_LOCK:
        _reap_martwe_locked()
        aktywne = [s for s in _SESJE.values() if not s.get('zakonczony')]
        if len(aktywne) >= MAX_SESJE:
            handler._json({'ok': False,
                           'blad': f'Osiągnięto limit {MAX_SESJE} aktywnych '
                                   'sesji terminala. Zamknij którąś, aby '
                                   'otworzyć nową.'}, 429)
            return
        sid = _nowy_id()
        try:
            sesja = _uruchom_pty(sid, kolumny, wiersze)
        except Exception as e:
            handler._json({'ok': False,
                           'blad': f'Nie udało się uruchomić powłoki: '
                                   f'{type(e).__name__}: {e}'}, 500)
            return
        _SESJE[sid] = sesja
    _audit('terminal_start', f'{sid} | {kolumny}x{wiersze}')
    handler._json({'ok': True, 'id': sid})


def _pobierz(sid: str):
    with _REJESTR_LOCK:
        return _SESJE.get(sid)


def obsluz_wejscie(handler, dane: dict) -> None:
    """POST /api/terminal/wejscie {id,dane_b64} → {ok}."""
    sid = str(dane.get('id') or '')
    sesja = _pobierz(sid)
    if sesja is None or sesja.get('zakonczony'):
        handler._json({'ok': False, 'blad': 'Brak aktywnej sesji.'}, 404)
        return
    try:
        surowe = base64.b64decode(dane.get('dane_b64') or '', validate=False)
    except Exception:
        handler._json({'ok': False, 'blad': 'Błędny base64 (dane_b64).'}, 400)
        return
    try:
        os.write(sesja['master_fd'], surowe)
    except OSError as e:
        handler._json({'ok': False, 'blad': f'Zapis do powłoki: {e}'}, 500)
        return
    sesja['aktywnosc'] = time.monotonic()
    handler._json({'ok': True})


def obsluz_rozmiar(handler, dane: dict) -> None:
    """POST /api/terminal/rozmiar {id,kolumny,wiersze} → {ok}."""
    sid = str(dane.get('id') or '')
    sesja = _pobierz(sid)
    if sesja is None or sesja.get('zakonczony'):
        handler._json({'ok': False, 'blad': 'Brak aktywnej sesji.'}, 404)
        return
    kolumny = _clamp(dane.get('kolumny'), 10, 500, sesja['kolumny'])
    wiersze = _clamp(dane.get('wiersze'), 4, 300, sesja['wiersze'])
    sesja['kolumny'] = kolumny
    sesja['wiersze'] = wiersze
    _ustaw_rozmiar(sesja['master_fd'], wiersze, kolumny)
    try:
        os.killpg(os.getpgid(sesja['proc'].pid), signal.SIGWINCH)
    except (OSError, ProcessLookupError):
        pass
    sesja['aktywnosc'] = time.monotonic()
    handler._json({'ok': True, 'kolumny': kolumny, 'wiersze': wiersze})


def obsluz_zamknij(handler, dane: dict) -> None:
    """POST /api/terminal/zamknij {id} → {ok}."""
    sid = str(dane.get('id') or '')
    sesja = _pobierz(sid)
    if sesja is None:
        handler._json({'ok': False, 'blad': 'Brak sesji.'}, 404)
        return
    _ubij_proces(sesja)
    _oznacz_koniec(sesja)
    with _REJESTR_LOCK:
        _SESJE.pop(sid, None)
    _audit('terminal_zamkniecie', sid)
    handler._json({'ok': True})


def obsluz_strumien(handler, sid: str) -> None:
    """GET /api/terminal/strumien/<id> — SSE wyjścia PTY NA ŻYWO.
    Po połączeniu odtwarza bufor (scrollback), potem strumień na żywo;
    keep-alive komentarzem co SSE_KEEPALIVE_S; event „koniec" po śmierci
    powłoki."""
    sesja = _pobierz(sid)
    if sesja is None:
        handler._error(404, f'Brak sesji terminala {sid} (zamknięta albo '
                            'nieznana).')
        return
    try:
        handler.send_response(200)
        handler.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        handler.send_header('Cache-Control', 'no-cache, no-store')
        handler.send_header('Connection', 'keep-alive')
        # Strumień SSE nie ma Content-Length: po jego końcu połączenie musi
        # zostać zamknięte, inaczej klient nie dostanie EOF (HTTP/1.0 + keep-alive).
        handler.close_connection = True
        handler.send_header('X-Accel-Buffering', 'no')
        handler.end_headers()
        handler.wfile.write(b'retry: 3000\n\n')
        handler.wfile.flush()
    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
        return

    q = queue.Queue(maxsize=_KOLEJKA_MAX)
    # Atomowo: snapshot bufora + rejestracja subskrybenta pod jedną blokadą,
    # by nie zgubić ani nie zdublować bajtów na styku odtworzenia i strumienia.
    with sesja['lock']:
        odtworz = (base64.b64encode(bytes(sesja['bufor'])).decode('ascii')
                   if sesja['bufor'] else None)
        juz_koniec = sesja['zakonczony']
        kod_konc = sesja.get('kod')
        sesja['subskrybenci'].append(q)
    try:
        if odtworz:
            handler.wfile.write(
                f'event: dane\ndata: {odtworz}\n\n'.encode('utf-8'))
            handler.wfile.flush()
        if juz_koniec:
            handler.wfile.write(
                ('event: koniec\ndata: '
                 f'{"" if kod_konc is None else kod_konc}\n\n').encode('utf-8'))
            handler.wfile.flush()
            return
        while True:
            try:
                zdarzenie, tresc = q.get(timeout=SSE_KEEPALIVE_S)
            except queue.Empty:
                handler.wfile.write(b': keep-alive\n\n')
                handler.wfile.flush()
                continue
            handler.wfile.write(
                f'event: {zdarzenie}\ndata: {tresc}\n\n'.encode('utf-8'))
            handler.wfile.flush()
            if zdarzenie == 'koniec':
                break
    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError,
            OSError):
        pass
    finally:
        with sesja['lock']:
            try:
                sesja['subskrybenci'].remove(q)
            except ValueError:
                pass


# ─── Sprzątanie przy zamknięciu procesu Huba (best-effort) ───────────────
def zamknij_wszystkie() -> None:
    with _REJESTR_LOCK:
        sesje = list(_SESJE.values())
        _SESJE.clear()
    for s in sesje:
        _ubij_proces(s)
        _oznacz_koniec(s)


import atexit as _atexit
_atexit.register(zamknij_wszystkie)
