#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Zamiana pustych bloków `catch` na zapis do dziennika usterek (K-07).

Pusty blok połyka awarię bez śladu. Przebieg nie zmienia sterowania —
dopisuje wywołanie `__danacoUsterka(wyjątek, 'plik:wiersz')`, więc awaria
zostaje zapisana, a program biegnie dalej dokładnie tak jak dotąd.
Blok bez nazwy wyjątku (`catch{}`) dostaje nazwę.

Użycie:  python3 narzedzia/domknij-catch.py [--zapisz]
"""
import re
import sys
from pathlib import Path

BAZA = Path(__file__).resolve().parent.parent
# Dziennik usterek jest modułem (zrodlo/usterki.js) i nie leży wśród
# przeglądanych plików; testy przeniosły się do testy/ i też tu nie trafiają.
POMIJANE = set()

# catch(e){} · catch (e) { } · catch{}
WZOR = re.compile(r'catch\s*(?:\(\s*([A-Za-z_$][\w$]*)\s*\)\s*)?\{\s*\}')


def przetworz(sciezka: Path, zapis: bool) -> int:
    tekst = sciezka.read_text(encoding='utf-8')
    wynik, ostatni, ile = [], 0, 0
    for m in WZOR.finditer(tekst):
        nazwa = m.group(1) or '_blad'
        wiersz = tekst.count('\n', 0, m.start()) + 1
        miejsce = f'{sciezka.name}:{wiersz}'
        wynik.append(tekst[ostatni:m.start()])
        # Wywołanie przez `window.` z osłoną: część plików ładują powłoki,
        # które dziennika nie wpinają (webmail, terminal) — brak dziennika
        # nie może z zapisu usterki zrobić drugiej usterki.
        wynik.append(
            f"catch({nazwa}){{ window.__danacoUsterka "
            f"&& window.__danacoUsterka({nazwa}, '{miejsce}'); }}")
        ostatni = m.end()
        ile += 1
    if not ile:
        return 0
    wynik.append(tekst[ostatni:])
    if zapis:
        sciezka.write_text(''.join(wynik), encoding='utf-8')
    return ile


def main() -> int:
    zapis = '--zapisz' in sys.argv
    razem = 0
    for sciezka in sorted(BAZA.glob('*.js')):
        if sciezka.name in POMIJANE:
            continue
        ile = przetworz(sciezka, zapis)
        if ile:
            print(f'  {sciezka.name:34s} {ile}')
            razem += ile
    print(f'\npustych bloków catch: {razem}')
    print('ZAPISANO' if zapis else 'przebieg suchy — nic nie zapisano')
    return 0


if __name__ == '__main__':
    sys.exit(main())
