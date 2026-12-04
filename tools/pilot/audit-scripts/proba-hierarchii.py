# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Nagłówek pustego stanu nie może przebijać tytułu sekcji.

Powitanie w kolumnie rozmowy jest głównym pustym stanem okna i ma prawo być
duże. Pusty stan kolumny bocznej jest drugorzędny — przy 30 px nagłówek
pustych Tablic był dwa razy większy od tytułu samej sekcji (15 px)
i przyciągał wzrok mocniej niż treść, dla której kolumnę otwarto.
"""
import asyncio, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BLEDY = []

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1600, 'height': 1000},
                                extra_http_headers={'X-Danaco-Service': '1'})
        pg = await c.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: BLEDY.append(f'wyjątek strony: {str(e)[:90]}'))
        await pg.goto(ADRES, wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg.locator('#pilot-tablice-przelacz').click()
        await pg.wait_for_timeout(1300)

        w = await pg.evaluate("""() => {
            const kol = document.getElementById('pilot-kolumna-t');
            if (!kol || kol.hidden) return null;
            const px = (e) => e ? Math.round(parseFloat(getComputedStyle(e).fontSize)) : null;
            return {
                tytulSekcji: px(kol.querySelector('.pilot-panel-naglowek strong')),
                naglowekPustego: px(kol.querySelector('.dp-pusty-stan h2')),
                trescPustego: (kol.querySelector('.dp-pusty-stan p')?.textContent ?? '').trim(),
                kart: kol.querySelectorAll('.dp-karta').length,
            };
        }""")
        if not w:
            BLEDY.append('kolumna tablic się nie otworzyła')
        else:
            print('  ', w if w['kart'] else {k: v for k, v in w.items() if k != 'kart'})
            if w['kart'] == 0:
                if not w['naglowekPustego']:
                    BLEDY.append('pusta kolumna bez nagłówka stanu')
                elif not w['tytulSekcji']:
                    BLEDY.append('kolumna boczna bez tytułu sekcji')
                elif w['naglowekPustego'] > w['tytulSekcji'] + 6:
                    BLEDY.append(f"nagłówek pustego stanu {w['naglowekPustego']} px "
                                 f"przebija tytuł sekcji {w['tytulSekcji']} px")
                if not w['trescPustego']:
                    BLEDY.append('pusty stan bez zdania mówiącego, skąd bierze się treść')
        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
