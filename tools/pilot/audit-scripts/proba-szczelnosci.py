# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba szczelności: wielokrotne otwieranie i zamykanie kart, paneli i menu.
Sprawdza, czy po powrocie do stanu wyjściowego nie zostaje nic w DOM ani
w pamięci — moduł ma działać przez cały dzień, nie przez dziesięć minut."""
import asyncio, sys
from playwright.async_api import async_playwright

POMIAR = """() => ({
  wezlow: document.getElementsByTagName('*').length,
  kompozytorow: document.querySelectorAll('.pilot-kompozytor__wnetrze').length,
  menu: document.querySelectorAll('.pilot-menu').length,
  nakladek: document.querySelectorAll('.dp-nakladka').length,
  polPlikowych: document.querySelectorAll('input[type=file]').length,
  kart: window.__stanPilota.rozmowy.length,
})"""

async def main():
    bledy = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))
        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(600)

        start = await pg.evaluate(POMIAR)
        print("na starcie: ", start)

        for _ in range(12):
            await pg.click("#pilot-nowa-karta"); await pg.wait_for_timeout(80)
            await pg.click(".dp-znacznik"); await pg.wait_for_timeout(120)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
            # zamknij nowo otwartą kartę
            await pg.evaluate("""() => {
              const z = [...document.querySelectorAll('.dp-zakladki__pozycja + .dp-przycisk')];
              if (z.length > 1) z[z.length - 1].click();
            }""")
            await pg.wait_for_timeout(80)

        # panele otwarte i zamknięte dziesięć razy
        for _ in range(10):
            await pg.click("#pilot-przeglad"); await pg.wait_for_timeout(120)
            await pg.evaluate("""() => {
              const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
                .find(e => e.textContent.trim().toLowerCase().startsWith('zadania'));
              if (p) p.click();
            }""")
            await pg.wait_for_timeout(250)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(100)

        await pg.wait_for_timeout(600)
        koniec = await pg.evaluate(POMIAR)
        print("po 12 kartach i 10 panelach:", koniec)

        przyrost = koniec["wezlow"] - start["wezlow"]
        print(f"przyrost węzłów: {przyrost}")
        print("wyjątki:", bledy if bledy else "brak")
        await b.close()

    ok = (koniec["kart"] == start["kart"]
          and koniec["kompozytorow"] == start["kompozytorow"]
          and koniec["menu"] == 0 and koniec["nakladek"] == 0
          and koniec["polPlikowych"] == start["polPlikowych"]
          and przyrost < 40 and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
