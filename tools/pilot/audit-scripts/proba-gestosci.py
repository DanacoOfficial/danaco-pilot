# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Listy w panelach są listami, nie stosem kart.

`dp-karta` to komponent BLOKU TREŚCI (odstęp `--dp-od-6`). Użyty na wiersz
dziennika o dwóch linijkach dawał 148 px na wpis i siedem pozycji w oknie —
to, co Operator nazwał „kolubrynami".

Druga rzecz: dziennik wypisywał surowe nazwy wewnętrzne („biblioteka-usun")
obok ludzkich („Bieg · domyślny") — dwa języki w jednej liście.
"""
import asyncio, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BLEDY = []
MAX_WYSOKOSC = 96          # px na wiersz o dwóch linijkach
MIN_WIDOCZNYCH = 9         # przy oknie 1000 px

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 1000},
                                extra_http_headers={'X-Danaco-Service': '1'})
        pg = await c.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: BLEDY.append(f'wyjątek strony: {str(e)[:90]}'))

        await pg.goto(ADRES, wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg.locator('#pilot-przeglad').click()
        await pg.wait_for_timeout(350)
        await pg.locator('[role="menuitem"]', has_text='Dziennik').first.click()
        await pg.wait_for_timeout(1300)

        w = await pg.evaluate("""() => {
            const lista = document.querySelector('.pilot-panel-lista');
            const karty = lista ? [...lista.querySelectorAll('.dp-karta')] : [];
            return {
                jestLista: Boolean(lista),
                kart: karty.length,
                wysokosci: karty.slice(0, 5).map(k => Math.round(k.getBoundingClientRect().height)),
                widocznych: karty.filter(k => {
                    const r = k.getBoundingClientRect();
                    return r.top > 0 && r.bottom < innerHeight;
                }).length,
                tytuly: karty.slice(0, 12).map(k =>
                    (k.querySelector('.dp-karta__tytul')?.textContent ?? '').trim()),
            };
        }""")
        print('  ', {k: v for k, v in w.items() if k != 'tytuly'})

        if not w['jestLista']:
            BLEDY.append('lista panelu bez klasy sterującej gęstością')
        elif w['kart'] == 0:
            BLEDY.append('dziennik pusty — próba nie ma czego zmierzyć')
        else:
            najwyzszy = max(w['wysokosci'])
            if najwyzszy > MAX_WYSOKOSC:
                BLEDY.append(f'wiersz listy ma {najwyzszy} px '
                             f'(dopuszczalne {MAX_WYSOKOSC}) — lista czyta się jak stos kart')
            if w['widocznych'] < MIN_WIDOCZNYCH:
                BLEDY.append(f"w oknie mieści się {w['widocznych']} pozycji, "
                             f'oczekiwano co najmniej {MIN_WIDOCZNYCH}')

            # Nazwa wewnętrzna: same małe litery i łącznik, bez spacji.
            surowe = [t for t in w['tytuly']
                      if t and ' ' not in t and '-' in t and t == t.lower()]
            if surowe:
                BLEDY.append(f'surowe nazwy wewnętrzne w liście: {", ".join(surowe[:3])}')

        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
