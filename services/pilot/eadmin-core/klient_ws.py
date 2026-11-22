# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Biblioteka kliencka WebSocket do rdzenia danaco-eadmin-core (Python).

Wielokrotnego użytku klient dla integracji po stronie Pythona (np. Danaco Mail,
zadania wsadowe, mostki). Cechy:

  • automatyczne uwierzytelnienie tokenem (pole „uwierzytelnij"),
  • callbacki na zdarzenia strumienia (delta/wynik/błąd/…),
  • REKONNEKT z narastającym opóźnieniem (backoff) po zerwaniu połączenia,
  • wątek odbiorczy w tle; wysyłka z dowolnego wątku,
  • wyłącznie biblioteka standardowa + lokalny `ws_protokol`.

Przykład:
    from klient_ws import KlientRdzenia
    k = KlientRdzenia('127.0.0.1', 8790, token='...')
    k.na('wynik', lambda z: print('WYNIK:', z.get('tekst')))
    k.polacz()                       # łączy + uwierzytelnia (blokująco)
    k.polecenie('napisz PONG')       # zleca bieg
    ...
    k.zamknij()

Uwaga: to klient PRODUKCYJNY z rekonnektem — do prostego smoke-testu służy
osobny `klient_test.py`.
"""
from __future__ import annotations

import socket
import threading
import time
from typing import Callable, Optional

import ws_protokol as ws


class KlientRdzenia:
    """Trwałe połączenie WS z rdzeniem, z auto-uwierzytelnieniem i rekonnektem."""

    def __init__(self, host: str = '127.0.0.1', port: int = 8790, *,
                 token: str = '', sciezka: str = '/',
                 auto_rekonnekt: bool = True,
                 backoff_start: float = 0.5, backoff_max: float = 30.0,
                 na_zmiane_stanu: Optional[Callable[[str], None]] = None,
                 tls: bool = False,
                 tls_ca: str = '', tls_cert: str = '', tls_klucz: str = '',
                 tls_nazwa: str = ''):
        self.host = host
        self.port = port
        self.token = token
        self.sciezka = sciezka
        self.auto_rekonnekt = auto_rekonnekt
        self.backoff_start = backoff_start
        self.backoff_max = backoff_max
        self._na_zmiane_stanu = na_zmiane_stanu
        # ── mTLS (DOMYŚLNIE WYŁĄCZONE — spójnie z serwerem) ────────────────
        # tls_ca     — CA rdzenia (konfiguracja/tls/ca.crt),
        # tls_cert / tls_klucz — certyfikat i klucz TEGO klienta,
        # tls_nazwa  — nazwa z SAN certyfikatu serwera (domyślnie host).
        self.tls = tls
        self._ssl_ctx = None
        self._tls_nazwa = tls_nazwa or host
        if tls:
            import ssl
            ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            ctx.minimum_version = ssl.TLSVersion.TLSv1_2
            if tls_ca:
                ctx.load_verify_locations(cafile=tls_ca)
            if tls_cert:
                ctx.load_cert_chain(certfile=tls_cert,
                                    keyfile=tls_klucz or None)
            self._ssl_ctx = ctx

        self._pol: Optional[ws.PolaczenieWS] = None
        self._sock: Optional[socket.socket] = None
        self._blok = threading.Lock()
        self._watek: Optional[threading.Thread] = None
        self._czynny = False
        self._polaczony = threading.Event()
        self._powitanie: Optional[dict] = None
        self._obsluga: dict[str, list[Callable[[dict], None]]] = {}
        self._obsluga_kazdy: list[Callable[[dict], None]] = []

    # ── rejestracja callbacków ─────────────────────────────────────────────
    def na(self, typ: str, funkcja: Callable[[dict], None]) -> None:
        """Rejestruje callback na dany typ zdarzenia (np. 'delta', 'wynik')."""
        self._obsluga.setdefault(typ, []).append(funkcja)

    def na_kazde(self, funkcja: Callable[[dict], None]) -> None:
        """Rejestruje callback na KAŻDE odebrane zdarzenie."""
        self._obsluga_kazdy.append(funkcja)

    def _emit(self, zdarzenie: dict) -> None:
        for f in self._obsluga_kazdy:
            try:
                f(zdarzenie)
            except Exception:
                pass
        for f in self._obsluga.get(str(zdarzenie.get('typ')), []):
            try:
                f(zdarzenie)
            except Exception:
                pass

    def _stan(self, stan: str) -> None:
        if self._na_zmiane_stanu:
            try:
                self._na_zmiane_stanu(stan)
            except Exception:
                pass

    # ── cykl życia ─────────────────────────────────────────────────────────
    def polacz(self, timeout: float = 10.0) -> dict:
        """Uruchamia wątek połączenia i czeka na powitanie (albo błąd)."""
        if self._czynny:
            return self._powitanie or {}
        self._czynny = True
        self._watek = threading.Thread(target=self._petla, daemon=True,
                                       name='klient-rdzenia')
        self._watek.start()
        if not self._polaczony.wait(timeout):
            raise TimeoutError('Brak powitania od rdzenia w wyznaczonym czasie.')
        return self._powitanie or {}

    def _petla(self) -> None:
        backoff = self.backoff_start
        while self._czynny:
            try:
                self._nawiaz()
                backoff = self.backoff_start   # sukces → reset backoff
                self._odbieraj()               # blokuje aż do rozłączenia
            except Exception:
                pass
            finally:
                self._rozlacz_gniazdo()
                self._polaczony.clear()
            if not (self._czynny and self.auto_rekonnekt):
                break
            self._stan('rekonnekt')
            time.sleep(backoff)
            backoff = min(backoff * 2, self.backoff_max)
        self._stan('rozlaczony')

    def _nawiaz(self) -> None:
        self._stan('laczenie')
        sock = socket.create_connection((self.host, self.port), timeout=10)
        if self._ssl_ctx is not None:
            # mTLS: uzgodnienie TLS + weryfikacja certyfikatu serwera po SAN.
            sock = self._ssl_ctx.wrap_socket(sock,
                                             server_hostname=self._tls_nazwa)
        strumien = ws.uzgodnij_klient(sock, self.host, sciezka=self.sciezka)
        pol = ws.PolaczenieWS(sock, strumien, maskuj=True)
        pol.wyslij_json({'typ': 'uwierzytelnij', 'token': self.token})
        powitanie = pol.odbierz_json()
        if not powitanie or not powitanie.get('ok'):
            pol.zamknij()
            raise ws.BladWS(f'Autoryzacja nieudana: {powitanie}')
        with self._blok:
            self._sock = sock
            self._pol = pol
            self._powitanie = powitanie
        self._polaczony.set()
        self._stan('polaczony')
        self._emit(powitanie)

    def _odbieraj(self) -> None:
        pol = self._pol
        if pol is None:
            return
        while self._czynny:
            zdarzenie = pol.odbierz_json()
            if zdarzenie is None:
                break
            self._emit(zdarzenie)

    def _rozlacz_gniazdo(self) -> None:
        with self._blok:
            pol, self._pol = self._pol, None
            self._sock = None
        if pol is not None:
            try:
                pol.zamknij()
            except Exception:
                pass

    def czekaj_na_polaczenie(self, timeout: float = 10.0) -> bool:
        return self._polaczony.wait(timeout)

    def zamknij(self) -> None:
        self._czynny = False
        self._rozlacz_gniazdo()

    # ── wysyłka ────────────────────────────────────────────────────────────
    def wyslij(self, obiekt: dict) -> None:
        """Wysyła dowolną wiadomość JSON (podnosi wyjątek, gdy brak łącza)."""
        with self._blok:
            pol = self._pol
        if pol is None:
            raise ws.BladWS('Brak aktywnego połączenia.')
        pol.wyslij_json(obiekt)

    # skróty na typowe komendy protokołu
    def polecenie(self, tekst: str, katalog: Optional[str] = None) -> None:
        wiad = {'typ': 'polecenie', 'tekst': tekst}
        if katalog:
            wiad['katalog'] = katalog
        self.wyslij(wiad)

    def stan(self) -> None:
        self.wyslij({'typ': 'stan'})

    def zdrowie(self) -> None:
        self.wyslij({'typ': 'zdrowie'})

    def historia(self) -> None:
        self.wyslij({'typ': 'historia'})

    def stop(self) -> None:
        self.wyslij({'typ': 'stop'})

    def pamiec_lista(self) -> None:
        self.wyslij({'typ': 'pamiec', 'akcja': 'lista'})

    def pamiec_czytaj(self, nazwa: str) -> None:
        self.wyslij({'typ': 'pamiec', 'akcja': 'czytaj', 'nazwa': nazwa})

    def pamiec_zapisz(self, nazwa: str, tresc: str, *,
                      tytul: Optional[str] = None,
                      nadpisz: bool = False) -> None:
        wiad = {'typ': 'pamiec', 'akcja': 'zapisz', 'nazwa': nazwa,
                'tresc': tresc, 'nadpisz': nadpisz}
        if tytul:
            wiad['tytul'] = tytul
        self.wyslij(wiad)
