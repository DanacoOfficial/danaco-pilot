# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
import asyncio
from playwright.async_api import async_playwright

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        bledy = []
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))
        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_timeout(700)

        for panel in ("sesje", "zadania", "ustawienia", "pliki"):
            await pg.click("#pilot-przeglad")
            await pg.wait_for_timeout(200)
            await pg.evaluate(
                '''(nazwa) => {
                  const p = [...document.querySelectorAll(".pilot-menu .dp-przycisk")]
                    .find(e => e.textContent.trim().toLowerCase().startsWith(nazwa));
                  if (p) p.click();
                }''',
                {"sesje": "sesje", "zadania": "zadania", "ustawienia": "ustawienia",
                 "pliki": "pliki"}[panel])
            await pg.wait_for_timeout(750)
            r = await pg.evaluate("""() => {
              const m = document.querySelector('.dp-modal');
              if (!m) return {otwarty: false};
              const karty = m.querySelectorAll('.dp-karta--klikalna');
              const pary = m.querySelectorAll('.dp-lista-opisowa dt');
              const pr = e => e.getBoundingClientRect();
              const wysokosci = [...karty].slice(0, 3).map(e => Math.round(pr(e).height));
              return {otwarty: true,
                      tytul: m.querySelector('.dp-modal__naglowek .dp-karta__tytul')?.textContent,
                      pozycji: karty.length || pary.length,
                      wysokosciPozycji: wysokosci,
                      blad: m.querySelector('.dp-komunikat--blad')?.textContent ?? null,
                      pierwsza: (m.querySelector('.dp-karta__tytul ~ * .dp-karta__tytul, .dp-karta--klikalna .dp-karta__tytul')
                                 || m.querySelector('.dp-lista-opisowa dt'))?.textContent?.slice(0,40) ?? null};
            }""")
            print(f"  {panel}: {r}")
            await pg.keyboard.press("Escape")
            await pg.wait_for_timeout(400)
            zamkniety = await pg.evaluate("() => !document.querySelector('.dp-modal')")
            if not zamkniety: print(f"     BŁĄD: {panel} nie zamyka się Escapem")
        print("błędy:", bledy if bledy else "brak")
        await pg.click("#pilot-przeglad"); await pg.wait_for_timeout(250)
        await pg.evaluate('''() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('sesje'));
          if (p) p.click();
        }''')
        await pg.wait_for_timeout(750)
        await pg.screenshot(path="/tmp/panel-sesje.png")
        await b.close()

asyncio.run(main())
