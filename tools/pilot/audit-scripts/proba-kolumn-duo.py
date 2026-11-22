# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Podwójny czat: obie kolumny dzielą wysokość tak samo.

Kolumna z paskiem tytułu ma trzy dzieci, nie dwa. Gdy reguła siatki zakłada
dwa wiersze, całą wolną przestrzeń zabiera NAGŁÓWEK — pasek tytułu rozciąga
się na kilkaset pikseli, a rozmowa obok wygląda na zepchniętą na dół.
Żadna kontrola wyglądu tego nie widziała, bo pojawia się dopiero po
otwarciu drugiego czatu z treścią.
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BLEDY = []
ODP = ['Krótka odpowiedź na potrzeby próby.\n']

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1600, 'height': 900},
                                extra_http_headers={'X-Danaco-Service': '1'})
        pg = await c.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: BLEDY.append(f'wyjątek strony: {str(e)[:90]}'))

        async def czat(t):
            await t.fulfill(status=200, content_type='application/json',
                            body=json.dumps({'ok': True, 'id_biegu': 'p'}))

        async def st(t):
            s = ''.join(f"event: text\ndata: {json.dumps({'tresc': x})}\n\n" for x in ODP)
            await t.fulfill(status=200, content_type='text/event-stream',
                            body=s + 'event: koniec\ndata: {}\n\n')

        await pg.route('**/api/eadmin/czat', czat)
        await pg.route('**/api/eadmin/strumien*', st)
        await pg.goto(ADRES, wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')

        async def wyslij(tekst):
            await pg.locator('.pilot-kompozytor__wnetrze .dp-pole').first.fill(tekst)
            await pg.locator('button', has_text='Wyślij').first.click()
            await pg.wait_for_timeout(900)

        await wyslij('Pierwsza karta próby.')
        await pg.locator('#pilot-nowa-karta').click(); await pg.wait_for_timeout(500)
        await wyslij('Druga karta próby.')

        await pg.locator('#pilot-duo').click(); await pg.wait_for_timeout(350)
        poz = pg.locator('[role="menuitem"]')
        if await poz.count() == 0:
            BLEDY.append('menu drugiego czatu puste przy dwóch kartach')
        else:
            # Nazwa karty musi pochodzić z polecenia, nie z zegara: dwie karty
            # otwarte w tej samej minucie miałyby identyczne nazwy.
            nazwa = (await poz.first.inner_text()).strip()
            if nazwa.startswith('Rozmowa '):
                BLEDY.append(f'karta nie przemianowana pierwszym poleceniem: „{nazwa}"')
            await poz.first.click(); await pg.wait_for_timeout(800)

        w = await pg.evaluate("""() => {
            const kol = [...document.querySelectorAll('.pilot-kolumna')].filter(k => k.offsetParent);
            return kol.map(k => {
                const s = k.querySelector('.pilot-strumien');
                const n = k.querySelector('.pilot-panel-naglowek');
                return {
                    id: k.id || 'bez-id',
                    strumien: s ? Math.round(s.getBoundingClientRect().height) : 0,
                    naglowek: n ? Math.round(n.getBoundingClientRect().height) : 0,
                };
            });
        }""")

        print('  ', w)
        if len(w) < 2:
            BLEDY.append(f'oczekiwano dwóch kolumn, jest {len(w)}')
        else:
            for k in w:
                # Pasek tytułu to jeden wiersz tekstu z przyciskiem: ponad 96 px
                # oznacza, że pochłonął wolną przestrzeń kolumny.
                if k['naglowek'] > 96:
                    BLEDY.append(f"{k['id']}: pasek tytułu {k['naglowek']} px — zabiera przestrzeń rozmowy")
            roznica = abs(w[0]['strumien'] - w[1]['strumien'])
            zapas = max(k['naglowek'] for k in w) + 8
            if roznica > zapas:
                BLEDY.append(f'kolumny dzielą wysokość inaczej: różnica {roznica} px '
                             f'przy dopuszczalnych {zapas} px')

        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
