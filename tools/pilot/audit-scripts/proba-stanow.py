# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Stan normalny nie może wyglądać jak awaria.

Panel „Pliki sesji" wywoływał zaplecze bez sesji, łapał jego wyjątek
i malował CZERWONY komunikat błędu — a brak sesji to stan normalny nowej
karty, nie usterka. Operator widział alarm tam, gdzie potrzebna była
wskazówka, co zrobić dalej.
"""
import asyncio, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BLEDY = []

# Panele otwierane na świeżej karcie — żaden nie ma prawa krzyczeć błędem.
PANELE = ['Sesje', 'Pliki', 'Zadania', 'Pamięć', 'Dziennik', 'Schowek']

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 1000},
                                extra_http_headers={'X-Danaco-Service': '1'})
        pg = await c.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: BLEDY.append(f'wyjątek strony: {str(e)[:90]}'))
        await pg.goto(ADRES, wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')

        for nazwa in PANELE:
            await pg.locator('#pilot-przeglad').click()
            await pg.wait_for_timeout(320)
            await pg.locator('[role="menuitem"]', has_text=nazwa).first.click()
            await pg.wait_for_timeout(1100)
            w = await pg.evaluate("""() => ({
                bledy: [...document.querySelectorAll('.dp-modal .dp-komunikat--blad')]
                    .map(e => e.textContent.trim()),
                pusty: (document.querySelector('.dp-modal .dp-pusty-stan')?.textContent ?? '').trim(),
                kart: document.querySelectorAll('.dp-modal .dp-karta').length,
            })""")
            stan = ('kart: %d' % w['kart']) if w['kart'] else (
                'wskazówka' if w['pusty'] else 'PUSTO BEZ SŁOWA')
            print(f'   {nazwa:12} {stan}')
            if w['bledy']:
                BLEDY.append(f'{nazwa}: komunikat błędu w stanie normalnym — '
                             f'„{w["bledy"][0][:70]}"')
            if not w['kart'] and not w['pusty']:
                BLEDY.append(f'{nazwa}: pusty panel bez wskazówki, co zrobić dalej')
            await pg.keyboard.press('Escape')
            await pg.wait_for_timeout(350)

        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
