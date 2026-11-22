# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Zamknięcie ma jedną postać w całym module.

Panel zamykał się NAPISEM „Zamknij", a drugi czat i tablice — ikoną ✕.
Dwa różne sposoby na tę samą rzecz w jednym oknie każą Operatorowi za
każdym razem szukać, gdzie tym razem jest wyjście.
"""
import asyncio, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BLEDY = []

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 1000},
                                extra_http_headers={'X-Danaco-Service': '1'})
        pg = await c.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: BLEDY.append(f'wyjątek strony: {str(e)[:90]}'))
        await pg.goto(ADRES, wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')

        for nazwa in ('Dziennik', 'Ustawienia', 'Biblioteka skryptów'):
            await pg.locator('#pilot-przeglad').click(); await pg.wait_for_timeout(320)
            await pg.locator('[role="menuitem"]', has_text=nazwa).first.click()
            await pg.wait_for_timeout(1000)

            w = await pg.evaluate("""() => {
                const okno = document.querySelector('.dp-modal');
                if (!okno) return null;
                const z = okno.querySelector('[aria-label="Zamknij"]');
                return z ? {
                    napis: z.textContent.trim(),
                    ikon: z.querySelectorAll('svg').length,
                    opis: z.getAttribute('aria-label') ?? '',
                } : {brak: true};
            }""")
            if not w:
                BLEDY.append(f'{nazwa}: okno się nie otworzyło'); continue
            if w.get('brak'):
                BLEDY.append(f'{nazwa}: brak zamknięcia opisanego dla czytnika'); continue
            if w['ikon'] < 1:
                BLEDY.append(f'{nazwa}: zamknięcie bez ikony — inne niż w drugim czacie')
            if w['napis']:
                BLEDY.append(f'{nazwa}: zamknięcie napisem „{w["napis"]}" zamiast ikoną')
            if not w['opis']:
                BLEDY.append(f'{nazwa}: ikona zamknięcia bez nazwy dla czytnika')

            # Ikona ma naprawdę zamykać, nie tylko wyglądać.
            await pg.locator('.dp-modal [aria-label="Zamknij"]').click()
            await pg.wait_for_timeout(450)
            if await pg.evaluate("Boolean(document.querySelector('.dp-modal'))"):
                BLEDY.append(f'{nazwa}: kliknięcie ikony nie zamyka okna')
                await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
            print(f'   {nazwa:20} ikona, zamyka')

        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
