#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Pomiar ładunku sieciowego przy starcie aplikacji (K-12, FUND-04).

Zlicza żądania i bajty według typu zasobu oraz wskazuje adresy pobierane
więcej niż raz — podwójne pobranie tego samego zasobu to koszt, który
nie kupuje niczego.

Adres liczy się razem z zapytaniem, bez znaczników unieważniających
(`?v=…`, `?_=…` — ta sama lista co w `zrodlo/dane.js`). Wcześniej klucz
obcinał całe zapytanie, a wydruk zostawiał ostatni człon ścieżki: pod
jednym „10× list” kryło się kilka różnych wywołań kilku różnych list,
więc liczba nie mówiła, co właściwie się powtarza.

Kod wyjścia 1, gdy `vault.json` poszedł po sieci więcej niż raz. To
najcięższy zasób startu (ok. 270 KiB po kompresji) i jedyny, którego
powtórzenie ma w tej bazie historię: raz przez znacznik `?v=…` w kluczu,
raz przez przeładowanie wymuszane przez hub-autorefresh.js półtorej
sekundy po starcie.

Użycie:  python3 narzedzia/kontrola-ladunku.py [port]
"""
import collections
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18840

# Znaczniki unieważniające — nie tworzą nowego zasobu (jak w zrodlo/dane.js).
ZNACZNIKI = {'v', '_', 't', 'ts', 'cb', 'nocache'}


def klucz(url: str) -> str:
    czesci = urlsplit(url)
    zapytanie = [(k, w) for k, w in parse_qsl(czesci.query, keep_blank_values=True)
                 if k not in ZNACZNIKI]
    return czesci.path + (('?' + urlencode(zapytanie)) if zapytanie else '')


def main() -> int:
    serwer_podgladu.uruchom(BAZA, PORT)
    from playwright.sync_api import sync_playwright

    zadania = []
    with sync_playwright() as p:
        br = p.chromium.launch()
        strona = br.new_page(viewport={'width': 1600, 'height': 1000})

        def na_odpowiedz(r):
            try:
                dlugosc = r.headers.get('content-length')
                zadania.append((r.request.resource_type, r.url,
                                int(dlugosc) if dlugosc else 0, r.status))
            except Exception:
                pass

        strona.on('response', na_odpowiedz)
        strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=120000)
        strona.wait_for_timeout(3000)
        wezly = strona.evaluate('() => document.getElementsByTagName("*").length')
        br.close()

    wg_typu = collections.Counter()
    bajty = collections.Counter()
    adresy = collections.Counter()
    statusy = collections.defaultdict(list)
    for typ, url, dl, status in zadania:
        wg_typu[typ] += 1
        bajty[typ] += dl
        k = klucz(url)
        adresy[k] += 1
        statusy[k].append(status)

    print(f'żądań: {len(zadania)} · bajtów: {sum(bajty.values()) / 1024:.0f} KiB '
          f'· węzłów DOM po starcie: {wezly}')
    print(f'{"typ":14s} {"żądań":>6s} {"KiB":>10s}')
    for typ, ile in wg_typu.most_common():
        print(f'  {typ:12s} {ile:6d} {bajty[typ] / 1024:10.0f}')

    # Powtórzenia dzielą się na dwa rodzaje o innym znaczeniu. Odpowiedź
    # udana, pobrana drugi raz, to koszt realny. Odpowiedź błędna wraca
    # po sieci z założenia — pamięć w zrodlo/dane.js przechowuje wyłącznie
    # odpowiedzi udane — a serwer podglądu nie zna części adresów /api/,
    # więc tu te wywołania dostają 404, a w produkcji wracają z pamięci.
    powtorzone = {u: n for u, n in adresy.items() if n > 1}
    udane = {u: n for u, n in powtorzone.items() if all(s < 400 for s in statusy[u])}
    bledne = {u: n for u, n in powtorzone.items() if u not in udane}
    print(f'\nadresy pobierane więcej niż raz: {len(powtorzone)}')
    for tytul, zbior in (('odpowiedź udana — koszt realny', udane),
                         ('odpowiedź błędna — pamięć jej nie trzyma; '
                          'w podglądzie to adresy, których serwer podglądu nie zna', bledne)):
        print(f'  {tytul}: {len(zbior)} adresów, '
              f'{sum(zbior.values()) - len(zbior)} nadmiarowych żądań')
        for u, n in sorted(zbior.items(), key=lambda x: (-x[1], x[0])):
            kody = ','.join(str(s) for s in sorted(set(statusy[u])))
            print(f'    {n}× {u[:88]}  [{kody}]')

    najwieksze = sorted(zadania, key=lambda z: -z[2])[:8]
    print('\nnajcięższe zasoby:')
    for typ, url, dl, _ in najwieksze:
        print(f'  {dl / 1024:8.0f} KiB  {typ:10s} {klucz(url)[:70]}')

    magazyn = adresy.get('/vault.json', 0)
    if magazyn > 1:
        print(f'\n✗ vault.json pobrany {magazyn}× — oczekiwany raz')
        return 1
    print(f'\n✓ vault.json pobrany {magazyn}×')
    return 0


if __name__ == '__main__':
    sys.exit(main())
