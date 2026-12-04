# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Moduł bez dostępu do magazynu przeglądarki (tryb prywatny, zablokowane dane).

Kod ma to obsługiwać jako NORMALNY stan — działa tak samo, tylko bez pamiętania.
Napisane, nigdy nietestowane.
"""
import asyncio, sys
from playwright.async_api import async_playwright

# Odcinamy magazyn ZANIM moduł się uruchomi.
ODETNIJ = """
  const rzuc = () => { throw new DOMException('odmowa dostępu', 'SecurityError'); };
  Object.defineProperty(window, 'localStorage', { get: rzuc, configurable: true });
  Object.defineProperty(window, 'sessionStorage', { get: rzuc, configurable: true });
"""

async def main():
    naruszenia, bledy = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 900})
        c.set_default_timeout(5000)
        await c.add_init_script(ODETNIJ)
        pg = await c.new_page()
        pg.on('pageerror', lambda e: bledy.append(str(e)[:110]))

        await pg.goto('http://127.0.0.1:8612/index.html', wait_until='domcontentloaded')
        try:
            await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        except Exception:
            naruszenia.append('moduł w ogóle się nie zbudował bez magazynu')
        await pg.wait_for_timeout(700)

        stan = await pg.evaluate("""() => ({
          pole: !!document.querySelector('.dp-pole'),
          kart: window.__stanPilota?.rozmowy.length ?? 0,
          chipow: document.querySelectorAll('.pilot-chipy .dp-znacznik').length
        })""")
        print('po starcie bez magazynu:', stan)
        if not stan['pole'] or stan['kart'] < 1:
            naruszenia.append('moduł nie nadaje się do użycia bez magazynu')

        # nowa karta i przełączanie — zapis trwałości musi milczeć, nie wywalać
        await pg.click('#pilot-nowa-karta'); await pg.wait_for_timeout(400)
        po = await pg.evaluate("() => window.__stanPilota.rozmowy.length")
        print('kart po dodaniu:', po)
        if po != stan['kart'] + 1:
            naruszenia.append('nie da się dodać karty bez magazynu')

        # schowek również korzysta z magazynu
        await pg.click('#pilot-przeglad'); await pg.wait_for_timeout(250)
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('schowek'));
          if (p) p.click();
        }""")
        await pg.wait_for_timeout(800)
        schowek = await pg.evaluate("""() => ({
          otwarty: !!document.querySelector('.dp-modal'),
          blad: document.querySelector('.dp-modal .dp-komunikat--blad')?.textContent ?? null
        })""")
        print('schowek:', schowek)
        if not schowek['otwarty']:
            naruszenia.append('panel schowka nie otwiera się bez magazynu')

        print('wyjątki:', bledy if bledy else 'brak')
        if bledy:
            naruszenia.extend(bledy)
        await b.close()

    print()
    print('PRÓBA NIEUDANA' if naruszenia else 'PRÓBA UDANA')
    for n in naruszenia:
        print('   →', n)
    sys.exit(1 if naruszenia else 0)

asyncio.run(main())
