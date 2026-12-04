# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Dziennik biegów rdzenia e-Administratora — trwały log JSONL.

Każde polecenie i jego wynik zapisujemy jako JEDNĄ linię JSON w pliku
`dziennik/biegi-RRRR-MM-DD.jsonl` (rotacja dzienna). Log jest odporny na
awarię procesu (dopisujemy natychmiast, z flush) i NIE zawiera sekretów:
nie logujemy tokenów ani pełnych poświadczeń — jedynie nazwę i rolę klienta,
skróconą treść polecenia oraz metadane wyniku.

Zapis jest serializowany blokadą (wiele wątków roboczych / rozgłaszanie).
Wyłącznie biblioteka standardowa (konwencja Huba).
"""
from __future__ import annotations

import json
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

MAKS_POLECENIE = 500   # skracamy treść polecenia w logu
MAKS_ODPOWIEDZ = 500   # skracamy podgląd odpowiedzi w logu


class Dziennik:
    """Dopisywalny log biegów w formacie JSON Lines (jeden bieg = jedna linia)."""

    def __init__(self, katalog: str):
        self.katalog = Path(katalog)
        self._blokada = threading.Lock()
        try:
            self.katalog.mkdir(parents=True, exist_ok=True)
            self._dostepny = True
        except OSError:
            # Brak możliwości utworzenia katalogu nie może wywalić usługi —
            # dziennik degraduje się do trybu „bez zapisu".
            self._dostepny = False

    def _plik_na_dzis(self) -> Path:
        dzien = datetime.now(timezone.utc).strftime('%Y-%m-%d')
        return self.katalog / f'biegi-{dzien}.jsonl'

    def zapisz(self, wpis: dict) -> None:
        """Dopisuje jeden wpis (bez sekretów) jako linię JSON."""
        if not self._dostepny:
            return
        rekord = dict(wpis)
        rekord.setdefault('czas', datetime.now(timezone.utc)
                          .strftime('%Y-%m-%dT%H:%M:%SZ'))
        rekord.setdefault('ts', int(time.time()))
        # Twarda higiena: usuwamy pola, które mogłyby nieść sekret.
        for zakazane in ('token', 'haslo', 'oauth', 'oauth_token',
                         'credentials', 'sekret'):
            rekord.pop(zakazane, None)
        linia = json.dumps(rekord, ensure_ascii=False)
        try:
            with self._blokada:
                with open(self._plik_na_dzis(), 'a', encoding='utf-8') as f:
                    f.write(linia + '\n')
                    f.flush()
        except OSError:
            # Log nie może przerwać biegu — błąd zapisu ignorujemy cicho.
            pass

    def bieg(self, *, id_biegu: str, polecenie: str, katalog: str,
             klient: str, rola: str | None, ok: bool,
             komunikat: str | None = None, odpowiedz: str | None = None,
             sesja: str | None = None, koszt_usd=None, tury=None,
             czas_s=None) -> None:
        """Wygodny skrót — zapisuje jeden zakończony bieg (bez sekretów)."""
        self.zapisz({
            'zdarzenie': 'bieg',
            'id_biegu': id_biegu,
            'polecenie': (polecenie or '')[:MAKS_POLECENIE],
            'katalog': katalog,
            'klient': klient,
            'rola': rola,
            'ok': bool(ok),
            'komunikat': komunikat,
            'odpowiedz': (odpowiedz or '')[:MAKS_ODPOWIEDZ] or None,
            'sesja': sesja,
            'koszt_usd': koszt_usd,
            'tury': tury,
            'czas_s': czas_s})
