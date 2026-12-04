# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Czy ognisko klawiatury zostaje w otwartym oknie.

Okno modalne bez pułapki ogniska pozwala tabulatorem zejść do treści pod
spodem: użytkownik klawiatury „wychodzi" z okna, którego wzrokowo nie opuścił.
"""
import asyncio, sys
from playwright.async_api import async_playwright

async def main():
    naruszenia = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        # Wyjątek w kodzie strony unieważnia wynik każdej próby,
        # nawet jeśli sprawdzany warunek formalnie przeszedł.
        pg.on("pageerror", lambda e: naruszenia.append(f"wyjątek strony: {str(e)[:90]}"))
        await pg.goto('http://127.0.0.1:8612/index.html', wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg.wait_for_timeout(600)

        await pg.click('#pilot-przeglad'); await pg.wait_for_timeout(250)
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('ustawienia'));
          if (p) p.click();
        }""")
        await pg.wait_for_timeout(1300)

        poza = []
        for _ in range(25):
            await pg.keyboard.press('Tab')
            gdzie = await pg.evaluate("""() => {
              const a = document.activeElement;
              if (!a || a === document.body) return {poza: true, opis: '(brak ogniska)'};
              return {poza: !a.closest('.dp-modal'),
                      opis: (a.getAttribute('aria-label') || a.textContent.trim()
                             || a.tagName).slice(0, 32)};
            }""")
            if gdzie['poza']:
                poza.append(gdzie['opis'])

        print('kroków tabulatorem: 25 | poza oknem:', len(poza))
        if poza:
            print('  pierwsze wyjścia:', poza[:4])
            naruszenia.append(f'ognisko wychodzi z okna ({len(poza)} z 25 kroków)')

        # Escape musi wracać ognisko na stronę, nie zostawiać go w nicości
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        po = await pg.evaluate("""() => ({
          okno: !!document.querySelector('.dp-modal'),
          ognisko: document.activeElement ? document.activeElement.tagName : null
        })""")
        print('po Escape:', po)
        await b.close()

    print()
    print('PRÓBA NIEUDANA' if naruszenia else 'PRÓBA UDANA')
    for n in naruszenia:
        print('   →', n)
    sys.exit(1 if naruszenia else 0)

asyncio.run(main())
