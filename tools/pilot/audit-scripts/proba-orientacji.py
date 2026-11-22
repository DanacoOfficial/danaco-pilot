# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Punkty orientacyjne dla czytnika ekranu i zachowanie przy ograniczonym ruchu."""
import asyncio, sys
from playwright.async_api import async_playwright

async def main():
    uwagi = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])

        c = await b.new_context(viewport={'width': 1440, 'height': 900})
        pg = await c.new_page()
        # Wyjątek w kodzie strony unieważnia wynik każdej próby,
        # nawet jeśli sprawdzany warunek formalnie przeszedł.
        pg.on("pageerror", lambda e: uwagi.append(f"wyjątek strony: {str(e)[:90]}"))
        await pg.goto('http://127.0.0.1:8612/index.html', wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg.wait_for_timeout(500)

        r = await pg.evaluate("""() => {
          const rola = (e) => e.getAttribute('role') ||
            ({HEADER:'banner', NAV:'navigation', MAIN:'main', ASIDE:'complementary',
              FORM:'form', FOOTER:'contentinfo'})[e.tagName] || null;
          const punkty = [...document.querySelectorAll('header, nav, main, aside, form, [role]')]
            .filter(e => e.getClientRects().length && rola(e))
            .map(e => ({rola: rola(e),
                        opis: e.getAttribute('aria-label') || null,
                        tag: e.tagName}));
          return {jezyk: document.documentElement.lang,
                  tytul: document.title,
                  punkty,
                  bezOpisu: punkty.filter(x => ['navigation','complementary','form'].includes(x.rola) && !x.opis)};
        }""")
        print('język:', r['jezyk'], '| tytuł:', r['tytul'])
        print('punkty orientacyjne:')
        for x in r['punkty']:
            print(f"   {x['rola']:14} {x['tag']:9} {x['opis'] or '(bez opisu)'}")
        if r['bezOpisu']:
            uwagi.append(f"{len(r['bezOpisu'])} punktów powtarzalnych bez opisu")
        await c.close()

        # ograniczony ruch
        c2 = await b.new_context(viewport={'width': 1440, 'height': 900},
                                 reduced_motion='reduce')
        pg2 = await c2.new_page()
        await pg2.goto('http://127.0.0.1:8612/index.html', wait_until='domcontentloaded')
        await pg2.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg2.click('#pilot-przeglad'); await pg2.wait_for_timeout(300)
        await pg2.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('sesje'));
          if (p) p.click();
        }""")
        await pg2.wait_for_timeout(900)
        ruch = await pg2.evaluate("""() => {
          const m = document.querySelector('.dp-modal');
          const cs = m ? getComputedStyle(m) : null;
          return {okno: !!m, animacja: cs?.animationName, czas: cs?.animationDuration};
        }""")
        print('przy ograniczonym ruchu:', ruch)
        # Czas rzędu milisekundy to STANDARDOWY sposób wyłączania animacji przy
        # ograniczonym ruchu: ruchu nie widać, a zdarzenie zakończenia nadal się
        # odpala. Pierwsza wersja tej kontroli uznawała to za wadę — fałszywy alarm.
        czas = ruch['czas'] or '0s'
        sekundy = float(czas.rstrip('sm')) * (0.001 if czas.endswith('ms') else 1)
        if ruch['okno'] and sekundy > 0.05:
            uwagi.append(f"okno nadal animowane ({ruch['animacja']}, {czas})")
        await b.close()

    print()
    print('UWAGI' if uwagi else 'BEZ ZASTRZEŻEŃ')
    for u in uwagi:
        print('   →', u)
    sys.exit(1 if uwagi else 0)

asyncio.run(main())
