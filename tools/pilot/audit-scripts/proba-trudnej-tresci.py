# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Trudna treść w rozmowie: długie słowo bez spacji, adres, długa linia kodu.
Klasyczne miejsce na przepełnienie poziome, którego zwykły tekst nie wykryje."""
import asyncio, json, sys
from playwright.async_api import async_playwright

DLUGIE_SLOWO = 'a' * 300
ADRES = 'https://danaco-group.pl/bardzo/dluga/sciezka/' + 'segment-' * 30 + '?parametr=' + 'x' * 120
LINIA_KODU = 'ssh ubuntu@10.66.0.2 "' + ' && '.join(f'systemctl is-active danaco-usluga-{i}' for i in range(20)) + '"'

async def main():
    bledy, naruszenia = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for szer in (390, 1440):
            c = await b.new_context(viewport={'width': szer, 'height': 900})
            c.set_default_timeout(5000)
            pg = await c.new_page()
            pg.on('pageerror', lambda e: bledy.append(str(e)[:110]))

            async def czat(t):
                await t.fulfill(status=200, content_type='application/json', body='{"ok":true}')

            async def strumien(t):
                z = [('text', {'tresc': DLUGIE_SLOWO}),
                     ('text', {'tresc': ' ' + ADRES}),
                     ('narzedzie', {'nazwa': 'Bash', 'wejscie': json.dumps({'command': LINIA_KODU})}),
                     ('wynik_narzedzia', {'wynik': LINIA_KODU, 'blad': False}),
                     ('koniec', {})]
                await t.fulfill(status=200, content_type='text/event-stream',
                                body=''.join(f'event: {n}\ndata: {json.dumps(d)}\n\n' for n, d in z))

            await pg.route('**/api/eadmin/czat', czat)
            await pg.route('**/api/eadmin/strumien*', strumien)
            await pg.goto('http://127.0.0.1:8612/index.html', wait_until='domcontentloaded')
            await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
            await pg.wait_for_timeout(400)
            await pg.fill('.dp-pole', DLUGIE_SLOWO[:80])
            await pg.click('.pilot-kompozytor__wnetrze .dp-przycisk--akcent')
            await pg.wait_for_timeout(1400)

            r = await pg.evaluate("""() => {
              const pr = e => e.getBoundingClientRect();
              const szer = document.documentElement.clientWidth;
              const wystaje = [...document.querySelectorAll('[data-autor], [data-autor] *')]
                .filter(e => e.getClientRects().length && pr(e).right > szer + 1)
                .map(e => ({kl: (e.className.toString() || e.tagName).slice(0, 26),
                            prawo: Math.round(pr(e).right)}));
              return {przepelnienie: document.documentElement.scrollWidth - szer,
                      wystajace: wystaje.slice(0, 4),
                      wypowiedzi: document.querySelectorAll('[data-autor]').length};
            }""")
            print(szer, r)
            if r['wystajace'] or r['przepelnienie'] > 0:
                naruszenia.append(f"{szer}: {len(r['wystajace'])} elementów poza wypowiedzią")
            if r['wypowiedzi'] < 4:
                naruszenia.append(f"{szer}: narysowano {r['wypowiedzi']} z 4 wypowiedzi")
            await c.close()
        await b.close()
    print('błędy:', bledy if bledy else 'brak')
    if bledy:
        naruszenia.extend(bledy)
    print()
    print('PRÓBA NIEUDANA' if naruszenia else 'PRÓBA UDANA')
    for n in naruszenia:
        print('   →', n)
    sys.exit(1 if naruszenia else 0)

wynik = asyncio.run(main())

