# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Sterowanie menu z klawiatury — kontrakt roli `menu`."""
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

        await pg.click('#pilot-przeglad')
        await pg.wait_for_timeout(400)

        async def gdzie():
            return await pg.evaluate("""() => {
              const a = document.activeElement;
              const poz = [...document.querySelectorAll('.pilot-menu [role=menuitem]')];
              return {numer: poz.indexOf(a), ile: poz.length,
                      tekst: (a?.textContent || '').trim().slice(0, 20)};
            }""")

        start = await gdzie()
        print('po otwarciu:', start)
        if start['numer'] != 0:
            naruszenia.append('ognisko nie trafia na pierwszą pozycję')

        await pg.keyboard.press('ArrowDown'); await pg.wait_for_timeout(120)
        po_dol = await gdzie()
        print('po strzałce w dół:', po_dol)
        if po_dol['numer'] != 1:
            naruszenia.append('strzałka w dół nie przesuwa ogniska')

        await pg.keyboard.press('End'); await pg.wait_for_timeout(120)
        po_end = await gdzie()
        print('po End:', po_end)
        if po_end['numer'] != po_end['ile'] - 1:
            naruszenia.append('End nie przechodzi na ostatnią pozycję')

        await pg.keyboard.press('ArrowDown'); await pg.wait_for_timeout(120)
        po_zawinieciu = await gdzie()
        print('po zawinięciu:', po_zawinieciu)
        if po_zawinieciu['numer'] != 0:
            naruszenia.append('lista nie zawija się na początek')

        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(250)
        zamkniete = await pg.evaluate("() => !document.querySelector('.pilot-menu')")
        if not zamkniete:
            naruszenia.append('Escape nie zamyka menu')
        await b.close()

    print()
    print('PRÓBA NIEUDANA' if naruszenia else 'PRÓBA UDANA')
    for n in naruszenia:
        print('   →', n)
    sys.exit(1 if naruszenia else 0)

asyncio.run(main())
