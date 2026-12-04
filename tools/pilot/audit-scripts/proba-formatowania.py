# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Odpowiedź modelu jest formatowana, nie wypisywana surowo.

Model odpowiada w Markdownie. Bez formatowania Operator widzi gwiazdki,
grzbiety i płotki, a akapity zlewają się w jeden blok — tak wyglądała
przebudowa, zanim przeniesiono `renderujTresc` z produkcji.
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BLEDY = []

ODPOWIEDZ = ("Zwykły akapit z `kodem w linii`.\n\n"
             "**Pogrubienie** i drugi akapit.\n\n"
             "## Nagłówek\n\n- pozycja pierwsza\n- pozycja druga\n\n"
             "```bash\necho test\n```\n")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 900},
                                extra_http_headers={'X-Danaco-Service': '1'})
        pg = await c.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: BLEDY.append(f'wyjątek strony: {str(e)[:90]}'))

        async def czat(t):
            await t.fulfill(status=200, content_type='application/json',
                            body=json.dumps({'ok': True, 'id_biegu': 'proba'}))

        async def strumien(t):
            tresc = (f"event: text\ndata: {json.dumps({'tresc': ODPOWIEDZ})}\n\n"
                     "event: koniec\ndata: {}\n\n")
            await t.fulfill(status=200, content_type='text/event-stream', body=tresc)

        await pg.route('**/api/eadmin/czat', czat)
        await pg.route('**/api/eadmin/strumien*', strumien)
        await pg.goto(ADRES, wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg.locator('.pilot-kompozytor__wnetrze .dp-pole').first.fill('próba')
        await pg.locator('button', has_text='Wyślij').first.click()
        await pg.wait_for_timeout(1400)

        w = await pg.evaluate("""() => {
            const el = [...document.querySelectorAll('[data-autor="pilot"]')].pop();
            if (!el) return null;
            return {
                b: el.querySelectorAll('b').length,
                code: el.querySelectorAll('code').length,
                h2: el.querySelectorAll('h2').length,
                li: el.querySelectorAll('li').length,
                p: el.querySelectorAll('p').length,
                kopiuj: el.querySelectorAll('.dp-wypowiedz__kopiuj').length,
                surowe: /\\*\\*|```/.test(el.textContent),
            };
        }""")

        if not w:
            BLEDY.append('brak wypowiedzi Pilota')
        else:
            print('  ', w)
            if w['surowe']:  BLEDY.append('znaczniki Markdown widoczne jako tekst')
            if w['b'] < 1:   BLEDY.append('pogrubienie niesformatowane')
            if w['code'] < 2: BLEDY.append('kod w linii lub blok kodu niesformatowany')
            if w['h2'] < 1:  BLEDY.append('nagłówek niesformatowany')
            if w['li'] < 2:  BLEDY.append('lista niesformatowana')
            if w['p'] < 2:   BLEDY.append('akapity sklejone w jeden')
            if w['kopiuj'] < 1: BLEDY.append('blok kodu bez przycisku „kopiuj"')

        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
