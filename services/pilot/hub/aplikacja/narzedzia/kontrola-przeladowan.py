#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Koszt przeładowań magazynu po starcie — przy powrocie do okna i w cyklu.

`hub-autorefresh.js` przeładowuje `vault.json` przy powrocie do okna,
przy odsłonięciu karty i co 20 s, gdy karta jest widoczna. Pomiar
z 10 września 2026 pokazał, że przy niezmienionym magazynie każde takie
przeładowanie idzie po sieci w całości (269 KiB po kompresji, 200):
`cache: 'reload'` omija obie pamięci, znacznik ostatniego przeładowania
przesuwa się tylko przy zmianie, a serwer nie oddaje dla `vault.json`
ani `ETag`, ani `Last-Modified`, więc 304 nie jest możliwe.

Narzędzie mierzy to wprost, żeby poprawkę (walidator po stronie serwera,
`no-cache` i przesuwanie znacznika po stronie klienta) dało się sprawdzić
liczbą, a nie opisem:

  1. trzy zdarzenia `focus` w odstępach 2,5 s,
  2. 45 s widocznej karty bez żadnych zdarzeń (dwa cykle odświeżania).

Wynik: ile razy `vault.json` poszedł po sieci, z jakim kodem i ile bajtów.
Po poprawce oczekiwane są odpowiedzi 304 (albo brak żądań) przy
niezmienionym magazynie. Kod wyjścia zawsze 0 — to pomiar stanu, nie bramka,
dopóki poprawka czeka na decyzję o restarcie usługi.

Uwaga przy sprawdzaniu poprawki: pomiar biegnie na serwerze podglądu
(`serwer_podgladu.py`), a ten oddaje `vault.json` tak samo jak produkcja —
bez `Last-Modified` i bez 304 (gałąź `/vault.json` idzie przed logiką
rewalidacji plików statycznych). Walidator dodany w `serwer_hub.py` trzeba
więc powtórzyć w gałęzi `/vault.json` serwera podglądu, inaczej poprawna
poprawka będzie tu nadal wyglądała na pełne pobrania 200.

Użycie:  python3 narzedzia/kontrola-przeladowan.py [port]
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import serwer_podgladu  # noqa: E402

BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18960


def main() -> int:
    serwer_podgladu.uruchom(BAZA, PORT)
    from playwright.sync_api import sync_playwright
    zdarzenia = []
    with sync_playwright() as p:
        br = p.chromium.launch()
        strona = br.new_page(viewport={'width': 1600, 'height': 1000})
        faza = {'nazwa': 'start'}

        def na_odpowiedz(r):
            if '/vault.json' in r.url:
                dl = r.headers.get('content-length')
                zdarzenia.append((faza['nazwa'], r.status, int(dl) if dl else 0))

        strona.on('response', na_odpowiedz)
        strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=120000)
        strona.wait_for_timeout(4000)

        faza['nazwa'] = 'powrót do okna'
        for _ in range(3):
            strona.evaluate("() => window.dispatchEvent(new Event('focus'))")
            strona.wait_for_timeout(2500)
        strona.wait_for_timeout(1500)

        faza['nazwa'] = 'cykl (45 s)'
        strona.wait_for_timeout(45000)
        br.close()

    for nazwa in ('start', 'powrót do okna', 'cykl (45 s)'):
        z = [e for e in zdarzenia if e[0] == nazwa]
        kody = ','.join(sorted({str(e[1]) for e in z})) or '—'
        print(f'  {nazwa:16s} vault.json {len(z)}× · {sum(e[2] for e in z) / 1024:6.0f} KiB · kody: {kody}')
    pelne = [e for e in zdarzenia if e[0] != 'start' and e[1] == 200]
    print(f'\n  pełnych pobrań po starcie przy niezmienionym magazynie: {len(pelne)}'
          f' ({sum(e[2] for e in pelne) / 1024:.0f} KiB)')
    print('  (po poprawce oczekiwane: 304 albo brak żądań)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
