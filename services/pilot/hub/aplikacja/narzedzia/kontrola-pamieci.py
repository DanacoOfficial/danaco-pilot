#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Kontrola rewalidacji plików statycznych.

Ręczne znaczniki wersji (`?v=…`) w powłokach zostały usunięte, bo serwer
unieważnia kopię przeglądarki sam: wysyła `Last-Modified`, odpowiada `304`
przy niezmienionym pliku i `200`, gdy plik na dysku się zmienił. To jest
odtąd JEDYNY mechanizm odświeżania kodu u operatora, więc ma własny pomiar.

Sonda robi trzy zapytania na serwerze podglądu — tym samym, którego używają
pozostałe narzędzia, i emulującym w tym zakresie `serwer_hub.py`:

    1. pobranie pliku            → 200 z nagłówkiem Last-Modified
    2. z If-Modified-Since       → 304, bez treści
    3. po dotknięciu pliku       → 200 z nowym Last-Modified

Czas modyfikacji pliku jest przywracany po pomiarze.

Użycie:  python3 narzedzia/kontrola-pamieci.py [port]

Kod wyjścia: 0 — rewalidacja działa, 1 — nie działa (znaczniki `?v=` byłyby
wtedy potrzebne i trzeba je przywrócić).
"""
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18898
# Plik obojętny dla pomiaru: nieduży, zawsze obecny, nikt go nie generuje.
PROBKA = 'hub-ux.js'


def pobierz(adres, ims=None):
    zadanie = urllib.request.Request(adres)
    if ims:
        zadanie.add_header('If-Modified-Since', ims)
    try:
        with urllib.request.urlopen(zadanie, timeout=10) as odp:
            return odp.status, odp.headers.get('Last-Modified')
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get('Last-Modified')


def main() -> int:
    plik = BAZA / PROBKA
    if not plik.exists():
        print(f'✗ brak pliku próbki: {PROBKA}')
        return 1

    serwer_podgladu.uruchom(BAZA, PORT)
    adres = f'http://127.0.0.1:{PORT}/{PROBKA}'

    st1, lm = pobierz(adres)
    print(f'  1. pobranie              → {st1}  Last-Modified={lm or "BRAK"}')
    st2, _ = pobierz(adres, lm)
    print(f'  2. z If-Modified-Since   → {st2}  (oczekiwane 304)')

    stan = plik.stat()
    os.utime(plik, (stan.st_atime, time.time()))
    try:
        st3, lm3 = pobierz(adres, lm)
        print(f'  3. po zmianie pliku      → {st3}  Last-Modified={lm3 or "BRAK"}  (oczekiwane 200)')
    finally:
        os.utime(plik, (stan.st_atime, stan.st_mtime))

    dobrze = (st1 == 200 and lm and st2 == 304 and st3 == 200 and lm3 != lm)
    print('  rewalidacja działa — ręczne znaczniki ?v= są zbędne' if dobrze
          else '✗ rewalidacja nie działa — bez niej kod nie odświeża się u operatora')
    return 0 if dobrze else 1


if __name__ == '__main__':
    sys.exit(main())
