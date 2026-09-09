#!/usr/bin/env python3
"""Pomiar ładunku sieciowego przy starcie aplikacji (K-12, FUND-04).

Zlicza żądania i bajty według typu zasobu oraz wskazuje adresy pobierane
więcej niż raz — podwójne pobranie tego samego zasobu to koszt, który
nie kupuje niczego.

Użycie:  python3 narzedzia/kontrola-ladunku.py [port]
"""
import collections
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18840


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
    for typ, url, dl, _ in zadania:
        wg_typu[typ] += 1
        bajty[typ] += dl
        adresy[url.split('?')[0]] += 1

    print(f'żądań: {len(zadania)} · bajtów: {sum(bajty.values()) / 1024:.0f} KiB '
          f'· węzłów DOM po starcie: {wezly}')
    print(f'{"typ":14s} {"żądań":>6s} {"KiB":>10s}')
    for typ, ile in wg_typu.most_common():
        print(f'  {typ:12s} {ile:6d} {bajty[typ] / 1024:10.0f}')

    powtorzone = {u: n for u, n in adresy.items() if n > 1}
    print(f'\nadresy pobierane więcej niż raz: {len(powtorzone)}')
    for u, n in sorted(powtorzone.items(), key=lambda x: -x[1])[:12]:
        print(f'  {n}× {u.split("/")[-1][:70]}')

    najwieksze = sorted(zadania, key=lambda z: -z[2])[:8]
    print('\nnajcięższe zasoby:')
    for typ, url, dl, _ in najwieksze:
        print(f'  {dl / 1024:8.0f} KiB  {typ:10s} {url.split("/")[-1][:60]}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
