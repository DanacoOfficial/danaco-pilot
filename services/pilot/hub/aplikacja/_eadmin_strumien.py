# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Żywa sesja strumieniowa `claude` (T0 krok 1 — IZOLACJA).

Jeden długożyjący proces przyjmuje kolejne tury przez stdin
(`--input-format stream-json`), zamiast startu na każdą wiadomość.

Moduł jest wpięty w produkcję (hub_eadmin.py); flagę
DANACO_EADMIN_STREAM dziś wyłączono.

Szczegóły: 15-decyzje-subskrypcje-strumien.md
"""

from __future__ import annotations

import json
import logging
import os
import queue
import signal
import subprocess
import threading
import time
from typing import Callable, Optional

# P2 (milczace bloki): modul nie mial ZADNEGO kanalu diagnostycznego — awaria
# callbacku zdarzen nie zostawiala sladu. Handlery ustawia gospodarz
# (hub_eadmin / serwer_hub); tutaj wylacznie nazwany logger.
log = logging.getLogger('danaco.pilot.strumien')

# Decyzja Operatora 14.10.2026: wszyscy agenci Danaco Core działają na Opus 5.5;
# sesja strumieniowa zawsze dostaje ten model (parametr `model` jest pomijany).
MODEL_WYMUSZONY = 'claude-opus-5-5'


# Zdarzenia wystawiane przez czytnik
# Kolejka/callback dostaje krotki (typ, dane): 'wynik' kończy bieżącą turę,
# 'martwy' oznacza zgon procesu. Pełna lista typów zdarzeń w dokumencie
# 15-decyzje-subskrypcje-strumien.md.


def _ubij_drzewo(proces, sygnal=signal.SIGTERM) -> None:
    """P1-2: sygnal do CALEJ grupy procesow sesji (claude + Bash + ssh +
    subagenci). Proces sesji startuje z start_new_session=True, wiec jest
    liderem wlasnej grupy.

    ZABEZPIECZENIE: jesli grupa procesu okaze sie grupa samego Huba,
    sygnalizujemy WYLACZNIE ten jeden PID — nigdy wlasnej grupy."""
    if proces is None:
        return
    try:
        pgid = os.getpgid(proces.pid)
    except (ProcessLookupError, PermissionError, OSError):
        pgid = None
    try:
        wlasna = os.getpgid(0)
    except OSError:
        wlasna = None
    if pgid is not None and pgid != wlasna:
        try:
            os.killpg(pgid, sygnal)
            return
        except (ProcessLookupError, PermissionError, OSError):
            pass
    try:
        if sygnal == signal.SIGKILL:
            proces.kill()
        else:
            proces.terminate()
    except OSError:
        pass


class BladSesji(RuntimeError):
    """Błąd cyklu życia żywej sesji strumieniowej."""


class SesjaStrumieniowa:
    """Zarządza JEDNĄ trwałą sesją `claude` w trybie stream-json (wieloturowo)."""

    def __init__(
        self,
        katalog: str,
        *,
        program: str = 'claude',
        przedrostek: tuple = (),
        system_prompt_file: Optional[str] = None,
        settings_file: Optional[str] = None,
        resume: Optional[str] = None,
        model: Optional[str] = None,
        effort: Optional[str] = None,
        permission_mode: Optional[str] = None,
        mcp_config: Optional[str] = None,
        strict_mcp_config: bool = False,
        dodatkowe_argumenty: Optional[list[str]] = None,
        dodatkowe_katalogi: Optional[list[str]] = None,
        env: Optional[dict] = None,
        on_event: Optional[Callable[[str, object], None]] = None,
    ) -> None:
        self.katalog = katalog
        self.program = program
        self.przedrostek = tuple(przedrostek or ())
        self.system_prompt_file = system_prompt_file
        self.settings_file = settings_file
        self.resume = resume
        self.model = model
        self.effort = effort
        self.permission_mode = permission_mode
        self.mcp_config = mcp_config
        self.strict_mcp_config = bool(strict_mcp_config)
        self.dodatkowe_argumenty = list(dodatkowe_argumenty or [])
        self.dodatkowe_katalogi = list(dodatkowe_katalogi or [])
        self.env = env
        self.on_event = on_event

        self.proces: Optional[subprocess.Popen] = None
        self.kolejka: 'queue.Queue[tuple[str, object]]' = queue.Queue()
        self.sesja: Optional[str] = resume or None
        self._watek_out: Optional[threading.Thread] = None
        self._watek_err: Optional[threading.Thread] = None
        self._blokada_zapis = threading.Lock()
        self._zakonczony = threading.Event()
        self._kod_wyjscia: Optional[int] = None
        self.wywolanie: list[str] = []

 # budowa wywołania
    def _zbuduj_wywolanie(self) -> list[str]:
        w = [self.program, *self.przedrostek, '-p',
             '--input-format', 'stream-json',
             '--output-format', 'stream-json',
             '--verbose']
        if self.system_prompt_file:
            w += ['--system-prompt-file', self.system_prompt_file]
        if self.settings_file:
            w += ['--settings', str(self.settings_file)]
        if self.resume:
            w += ['--resume', self.resume]
        w += ['--model', MODEL_WYMUSZONY]
        if self.effort:
            w += ['--effort', self.effort]
        if self.permission_mode:
            w += ['--permission-mode', self.permission_mode]
        w += self.dodatkowe_argumenty
        for kat in self.dodatkowe_katalogi:
            w += ['--add-dir', kat]
        # P2-2: konfigurację MCP podaje WYWOŁUJĄCY (hub_eadmin), po filtrze
        # konektorów Operatora — inaczej odznaczenie konektora nie ma skutku,
        # a serwer narzędzi Harveya wchodzi do każdej sesji.
        if self.mcp_config:
            w += ['--mcp-config', str(self.mcp_config)]
        # P2-4: bez tej flagi sesja dziedziczy `.mcp.json` z katalogu roboczego
        # — serwery MCP, ktorych ani Hub, ani Operator nie wybrali.
        if self.strict_mcp_config:
            w += ['--strict-mcp-config']
        return w

 # start
    def start(self) -> None:
        if self.proces is not None:
            raise BladSesji('Sesja już wystartowana.')
        self.wywolanie = self._zbuduj_wywolanie()
        try:
            self.proces = subprocess.Popen(
                self.wywolanie, cwd=self.katalog, env=self.env,
                stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.PIPE, text=True,
                encoding='utf-8', errors='replace', bufsize=1,
                start_new_session=True)   # P1-2: wlasna grupa procesow
        except OSError as blad:
            raise BladSesji(f'Uruchomienie procesu claude: {blad}') from blad

        self._watek_out = threading.Thread(
            target=self._czytaj_stdout, name='eadmin-strumien-out', daemon=True)
        self._watek_out.start()
        self._watek_err = threading.Thread(
            target=self._czytaj_stderr, name='eadmin-strumien-err', daemon=True)
        self._watek_err.start()

 # wysyłanie jednej tury użytkownika
    def wyslij(self, tekst: str) -> None:
        """Wstrzykuje JEDNĄ wiadomość użytkownika (linia stream-json + flush)."""
        if self.proces is None:
            raise BladSesji('Sesja niewystartowana.')
        if self._zakonczony.is_set() or self.proces.poll() is not None:
            raise BladSesji('Proces claude nie żyje — nie można wysłać.')
        wiadomosc = {
            'type': 'user',
            'message': {
                'role': 'user',
                'content': [{'type': 'text', 'text': tekst}],
            },
        }
        linia = json.dumps(wiadomosc, ensure_ascii=False) + '\n'
        with self._blokada_zapis:
            try:
                assert self.proces.stdin is not None
                self.proces.stdin.write(linia)
                self.proces.stdin.flush()
            except (BrokenPipeError, ValueError, OSError) as blad:
                raise BladSesji(f'Zapis na stdin: {blad}') from blad

 # czekanie na koniec bieżącej tury
    def czekaj_na_wynik(self, timeout: float = 120.0):
        """Blokuje aż do zdarzenia ('wynik', ...) LUB ('martwy', ...).

        Zwraca krotkę (zdarzenia, wynik|None):
          zdarzenia — lista wszystkich zdarzeń od teraz do wyniku,
          wynik     — słownik `result` claude (None gdy proces padł/timeout).
        Rzuca TimeoutError po przekroczeniu limitu.
        """
        koniec = time.monotonic() + timeout
        zebrane: list[tuple[str, object]] = []
        while True:
            pozostalo = koniec - time.monotonic()
            if pozostalo <= 0:
                raise TimeoutError(
                    f'Brak wyniku w {timeout:.0f}s (zebrano {len(zebrane)} zdarzeń).')
            try:
                typ, dane = self.kolejka.get(timeout=min(pozostalo, 1.0))
            except queue.Empty:
                continue
            zebrane.append((typ, dane))
            if typ == 'wynik':
                return zebrane, dane
            if typ == 'martwy':
                return zebrane, None

 # czytnik stdout (wieloturowy)
    def _czytaj_stdout(self) -> None:
        assert self.proces is not None and self.proces.stdout is not None
        try:
            for linia in self.proces.stdout:
                linia = linia.strip()
                if not linia:
                    continue
                try:
                    zd = json.loads(linia)
                except ValueError:
                    continue
                self._wystaw('surowe', zd)
                self._mapuj(zd)
        finally:
            kod = self.proces.wait()
            self._kod_wyjscia = kod
            self._zakonczony.set()
            self._wystaw('martwy', {'kod': kod})

    def _czytaj_stderr(self) -> None:
        assert self.proces is not None and self.proces.stderr is not None
        try:
            for linia in self.proces.stderr:
                linia = linia.rstrip('\n')
                if linia:
                    self._wystaw('stderr', {'linia': linia})
        except (ValueError, OSError):
            pass

    def _mapuj(self, zd: dict) -> None:
        """Mapuje jedną linię stream-json na zdarzenia wysokiego poziomu."""
        typ = zd.get('type')
        if typ == 'system' and zd.get('subtype') == 'init':
            self.sesja = zd.get('session_id') or self.sesja
            self._wystaw('init', {
                'model': zd.get('model'),
                'sesja': self.sesja,
                'narzedzia': len(zd.get('tools') or []),
                'katalog': zd.get('cwd'),
            })
        elif typ == 'assistant':
            for blok in (zd.get('message') or {}).get('content') or []:
                if not isinstance(blok, dict):
                    continue
                if blok.get('type') == 'text' and blok.get('text'):
                    self._wystaw('text', {'tekst': blok['text']})
                elif blok.get('type') == 'thinking' and blok.get('thinking'):
                    self._wystaw('myslenie', {'tekst': blok['thinking']})
                elif blok.get('type') == 'tool_use':
                    self._wystaw('narzedzie', {
                        'nazwa': str(blok.get('name') or 'narzędzie'),
                        'wejscie': blok.get('input'),
                        'id': str(blok.get('id') or ''),
                    })
        elif typ == 'user':
            for blok in (zd.get('message') or {}).get('content') or []:
                if isinstance(blok, dict) and blok.get('type') == 'tool_result':
                    self._wystaw('wynik_narzedzia', {
                        'skrot': blok.get('content'),
                        'blad': bool(blok.get('is_error')),
                        'id': str(blok.get('tool_use_id') or ''),
                    })
        elif typ == 'result':
            self.sesja = zd.get('session_id') or self.sesja
            self._wystaw('wynik', zd)

    def _wystaw(self, typ: str, dane: object) -> None:
        self.kolejka.put((typ, dane))
        if self.on_event is not None:
            try:
                self.on_event(typ, dane)
            except Exception:
                pass

 # stan / cleanup
    @property
    def zyje(self) -> bool:
        return (self.proces is not None
                and not self._zakonczony.is_set()
                and self.proces.poll() is None)

    def zamknij(self, timeout: float = 5.0) -> Optional[int]:
        """Zamyka stdin (sygnał końca), czeka, w razie potrzeby ubija proces."""
        if self.proces is None:
            return self._kod_wyjscia
        try:
            if self.proces.stdin and not self.proces.stdin.closed:
                with self._blokada_zapis:
                    self.proces.stdin.close()
        except (OSError, ValueError):
            pass
        try:
            self.proces.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            # P1-2: cala grupa procesow sesji, nie sam PID claude.
            _ubij_drzewo(self.proces, signal.SIGTERM)
            try:
                self.proces.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                _ubij_drzewo(self.proces, signal.SIGKILL)
                try:
                    self.proces.wait(timeout=timeout)
                except subprocess.TimeoutExpired:
                    pass
        self._kod_wyjscia = self.proces.returncode
        self._zakonczony.set()
        if self._watek_out:
            self._watek_out.join(timeout=timeout)
        if self._watek_err:
            self._watek_err.join(timeout=timeout)
        return self._kod_wyjscia

    def __enter__(self) -> 'SesjaStrumieniowa':
        self.start()
        return self

    def __exit__(self, *_exc) -> None:
        self.zamknij()
