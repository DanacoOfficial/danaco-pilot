#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Przekierowanie formatowania dat do wspólnego modułu (K-09).

`new Date(x).toLocaleDateString('pl-PL')` na wartości nieparsowalnej zwraca
napis „Invalid Date" i nie rzuca wyjątku, więc żaden blok catch tego nie
łapie. Przebieg zamienia takie wywołania na wywołania modułu dat (zrodlo/daty.js),
który rozróżnia brak daty od daty nieczytelnej.

Pomijane: wywołania bez argumentu (bieżąca chwila) i z Date.now().

Użycie:  python3 narzedzia/domknij-daty.py [--zapisz]
"""
import re
import sys
from pathlib import Path

BAZA = Path(__file__).resolve().parent.parent
# Moduł dat mieszka w zrodlo/daty.js i nie jest przeglądany; poczta ma
# własną obsługę dat i własny cykl życia.
POMIJANE = {'poczta_client.js'}

METODY = {
    'toLocaleDateString': 'sformatuj',
    'toLocaleString': 'sformatujZCzasem',
    'toLocaleTimeString': 'sformatujGodzine',
}

# new Date(ARG).toLocaleXxx('pl-PL'[, {OPCJE}])
WZOR = re.compile(
    r"new Date\(\s*([^();]{1,70}?)\s*\)\s*\.\s*"
    r"(toLocaleDateString|toLocaleString|toLocaleTimeString)"
    r"\(\s*'pl-PL'\s*(?:,\s*(\{[^{}]{0,160}\})\s*)?\)")


def przetworz(sciezka: Path, zapis: bool) -> int:
    tekst = sciezka.read_text(encoding='utf-8')
    licznik = [0]

    def zamien(m):
        arg = m.group(1).strip()
        if not arg or 'Date.now()' in arg:
            return m.group(0)
        licznik[0] += 1
        funkcja = METODY[m.group(2)]
        opcje = m.group(3)
        return (f'window.__danacoData.{funkcja}({arg}'
                + (f', {opcje}' if opcje else '') + ')')

    nowy = WZOR.sub(zamien, tekst)
    if licznik[0] and zapis:
        sciezka.write_text(nowy, encoding='utf-8')
    return licznik[0]


def main() -> int:
    zapis = '--zapisz' in sys.argv
    pliki = sorted(BAZA.glob('hub-*.js')) + [BAZA / 'DanacoHub.redesign.html']
    razem = 0
    for sciezka in pliki:
        if sciezka.name in POMIJANE or not sciezka.exists():
            continue
        ile = przetworz(sciezka, zapis)
        if ile:
            print(f'  {sciezka.name:34s} {ile}')
            razem += ile
    print(f'\nwywołań przekierowanych: {razem}')
    print('ZAPISANO' if zapis else 'przebieg suchy — nic nie zapisano')
    return 0


if __name__ == '__main__':
    sys.exit(main())
