# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Czy widać, gdzie jest ognisko klawiatury.

Poprawna kolejność tabulatora jest bezużyteczna, jeśli użytkownik nie widzi,
na czym stoi. Sprawdzamy, czy każda kontrolka po otrzymaniu ogniska zmienia
wygląd — obrys, cień albo tło.
"""
import asyncio, sys
from playwright.async_api import async_playwright

async def main():
    bez_znaku = []
    # Osobna lista na wyjątki strony: `bez_znaku` jest niżej NADPISYWANE
    # wynikiem z przeglądarki, więc dopisywanie wyjątków do niej ginęło bez
    # śladu — próba przechodziła mimo wyjątku w module.
    awarie = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        # Wyjątek w kodzie strony unieważnia wynik każdej próby,
        # nawet jeśli sprawdzany warunek formalnie przeszedł.
        pg.on("pageerror", lambda e: awarie.append(f"wyjątek strony: {str(e)[:90]}"))
        await pg.goto('http://127.0.0.1:8612/index.html', wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg.wait_for_timeout(600)

        wynik = await pg.evaluate("""() => {
          const opis = (e) => {
            const cs = getComputedStyle(e);
            return [cs.outlineStyle, cs.outlineWidth, cs.outlineColor,
                    cs.boxShadow, cs.backgroundColor, cs.borderColor].join('|');
          };
          const kontrolki = [...document.querySelectorAll(
            'button, [role=button], textarea, select, a[href]')]
            .filter(e => e.getClientRects().length);
          const bez = [];
          for (const e of kontrolki) {
            const przed = opis(e);
            e.focus();
            const po = opis(e);
            e.blur();
            if (przed === po) {
              bez.push((e.getAttribute('aria-label') || e.textContent.trim()
                        || e.tagName).slice(0, 34));
            }
          }
          return {sprawdzonych: kontrolki.length, bez};
        }""")
        print('kontrolek:', wynik['sprawdzonych'], '| bez widocznego ogniska:', len(wynik['bez']))
        for x in wynik['bez'][:8]:
            print('   ', x)
        bez_znaku = wynik['bez']
        await pg.screenshot(path='/tmp/ognisko-widok.png')
        await b.close()

    print()
    for a in awarie:
        print('   →', a)
    zle = bool(bez_znaku) or bool(awarie)
    print('PRÓBA NIEUDANA' if zle else 'PRÓBA UDANA')
    sys.exit(1 if zle else 0)

asyncio.run(main())
