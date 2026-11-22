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
        await pg.wait_for_timeout(650)

        await pg.click(".pilot-kompozytor .dp-przycisk--ikona")
        await pg.wait_for_timeout(350)
        poziom1 = await pg.evaluate("""() => [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
                                             .map(e => e.textContent.trim())""")
        print("poziom 1:", poziom1)

        # wejście w „Skille"
        await pg.click(".pilot-menu .dp-przycisk")
        await pg.wait_for_timeout(600)
        poziom2 = await pg.evaluate("""() => [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
                                             .map(e => e.textContent.trim()).slice(0, 5)""")
        print("poziom 2 (skille):", poziom2)

        if poziom2 and not poziom2[0].startswith(("Brak", "Nie wczytano")):
            await pg.click(".pilot-menu .dp-przycisk")
            await pg.wait_for_timeout(300)
            r = await pg.evaluate("""() => {
              const b = document.querySelector('.pilot-kompozytor .dp-przycisk--ikona');
              const pl = b.closest(".pilot-licznik-gniazdo")?.querySelector(".dp-plakietka");
              return {licznik: pl && !pl.hidden ? pl.textContent : null, opis: b.title};
            }""")
            print("po wyborze:", r)
            # drugi wybór tego samego nie może podbić licznika
            await pg.click(".pilot-kompozytor .dp-przycisk--ikona"); await pg.wait_for_timeout(250)
            await pg.click(".pilot-menu .dp-przycisk"); await pg.wait_for_timeout(450)
            await pg.click(".pilot-menu .dp-przycisk"); await pg.wait_for_timeout(300)
            r2 = await pg.evaluate("""() => {
              const pl = document.querySelector('.pilot-licznik-gniazdo .dp-plakietka');
              return pl && !pl.hidden ? pl.textContent : null;
            }""")
            print("po powtórnym wyborze tego samego:", r2, "(ma zostać 1)")
        print("błędy:", bledy if bledy else "brak")
        await b.close()

asyncio.run(main())
