# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Uprawnienia per klient/kanał — wielu klientów z rolami.

Zastępuje pojedynczy współdzielony token modelem WIELU klientów, każdy z
własnym tokenem i ROLĄ. Role sterują tym, co klient może zrobić:

  • operator   — pełny dostęp (polecenia, stop, zapis pamięci, odczyt),
  • obserwator — tylko odczyt (stan, historia, odczyt pamięci, ping).

Konfiguracja: `konfiguracja/klienci.json` (patrz `klienci.przyklad.json`).
Struktura:
    {"klienci": [
        {"nazwa": "operator-glowny", "token": "...", "rola": "operator"},
        {"nazwa": "mail-obserwator", "token": "...", "rola": "obserwator"}
    ]}

WSTECZNA KOMPATYBILNOŚĆ: domyślny token z `konfiguracja/token` nadal działa
i mapuje się na wbudowanego klienta „domyslny" o roli `operator`. Dzięki temu
istniejący klient testowy i integracje działają bez zmian.

Porównanie tokenów jest odporne na atak czasowy (`hmac.compare_digest`).
Wyłącznie biblioteka standardowa.
"""
from __future__ import annotations

import hmac
import json
from pathlib import Path
from typing import Optional

# Zdolności (capabilities) przypisane rolom. Klucze odpowiadają sprawdzeniom
# w serwerze (patrz Serwer._wolno).
ROLE = {
    'operator': {
        'polecenie', 'stop', 'stan', 'historia',
        'pamiec_czytaj', 'pamiec_zapis', 'zdrowie', 'ping',
        # Autonomia (F6): podgląd ORAZ edycja harmonogramu/wyzwalaczy.
        'harmonogram_lista', 'harmonogram_ustaw'},
    'obserwator': {
        'stan', 'historia', 'pamiec_czytaj', 'zdrowie', 'ping',
        # Obserwator może TYLKO podejrzeć harmonogram (nie edytować).
        'harmonogram_lista'},
}
ROLA_DOMYSLNA = 'operator'


class Tozsamosc:
    """Uwierzytelniony klient: nazwa + rola + zbiór zdolności."""

    __slots__ = ('nazwa', 'rola', 'zdolnosci')

    def __init__(self, nazwa: str, rola: str):
        self.nazwa = nazwa
        self.rola = rola if rola in ROLE else ROLA_DOMYSLNA
        self.zdolnosci = ROLE[self.rola]

    def wolno(self, zdolnosc: str) -> bool:
        return zdolnosc in self.zdolnosci

    def __repr__(self) -> str:  # pragma: no cover
        return f'Tozsamosc(nazwa={self.nazwa!r}, rola={self.rola!r})'


class Klienci:
    """Rejestr klientów: token → Tozsamosc (z pliku + token domyślny)."""

    def __init__(self, plik_klientow: str | Path | None,
                 token_domyslny: Optional[str] = None,
                 nazwa_domyslna: str = 'domyslny',
                 rola_domyslna: str = 'operator'):
        # Lista par (token, Tozsamosc); przeszukiwana liniowo w stałym czasie
        # (mało klientów — narzut pomijalny, a chronimy przed wyciekiem timingu).
        self._wpisy: list[tuple[str, Tozsamosc]] = []
        self.bledy: list[str] = []
        # 1) Klienci z pliku konfiguracyjnego (jeśli jest).
        if plik_klientow:
            self._wczytaj_plik(Path(plik_klientow))
        # 2) Wsteczna kompatybilność: domyślny współdzielony token = operator.
        if token_domyslny:
            self._wpisy.append(
                (token_domyslny, Tozsamosc(nazwa_domyslna, rola_domyslna)))

    def _wczytaj_plik(self, sciezka: Path) -> None:
        if not sciezka.is_file():
            return
        try:
            dane = json.loads(sciezka.read_text(encoding='utf-8'))
        except (OSError, ValueError) as blad:
            self.bledy.append(f'Nie wczytano {sciezka.name}: {blad}')
            return
        lista = dane.get('klienci') if isinstance(dane, dict) else dane
        if not isinstance(lista, list):
            self.bledy.append(f'{sciezka.name}: brak listy „klienci".')
            return
        for poz in lista:
            if not isinstance(poz, dict):
                continue
            token = str(poz.get('token') or '').strip()
            nazwa = str(poz.get('nazwa') or '').strip() or 'bez-nazwy'
            rola = str(poz.get('rola') or ROLA_DOMYSLNA).strip()
            if not token:
                self.bledy.append(f'{sciezka.name}: klient {nazwa!r} bez tokenu '
                                  f'— pominięty.')
                continue
            if rola not in ROLE:
                self.bledy.append(f'{sciezka.name}: klient {nazwa!r} ma nieznaną '
                                  f'rolę {rola!r} — użyto {ROLA_DOMYSLNA!r}.')
                rola = ROLA_DOMYSLNA
            self._wpisy.append((token, Tozsamosc(nazwa, rola)))

    def uwierzytelnij(self, token: Optional[str]) -> Optional[Tozsamosc]:
        """Zwraca Tozsamosc dla pasującego tokenu albo None.

        Przechodzimy CAŁĄ listę (bez wczesnego wyjścia), aby czas odpowiedzi nie
        zależał od pozycji dopasowania."""
        token = str(token or '')
        znaleziona: Optional[Tozsamosc] = None
        for zapisany, tozsamosc in self._wpisy:
            if hmac.compare_digest(token, zapisany) and token:
                znaleziona = tozsamosc
        return znaleziona

    def liczba(self) -> int:
        return len(self._wpisy)
