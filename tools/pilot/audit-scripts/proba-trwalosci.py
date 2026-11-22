# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
import asyncio, sys
from playwright.async_api import async_playwright

async def main():
    bledy = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))
        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_timeout(650)

        await pg.click("#pilot-nowa-karta"); await pg.wait_for_timeout(400)
        await pg.click(".dp-znacznik"); await pg.wait_for_timeout(550)
        await pg.click(".pilot-menu .dp-przycisk"); await pg.wait_for_timeout(250)

        przed = await pg.evaluate("""() => {
          const s = window.__stanPilota;
          return {kart: s.rozmowy.length, aktywna: s.aktywnaId,
                  srodowisko: s.rozmowy.find(r => r.id === s.aktywnaId)?.srodowisko,
                  zakladek: document.querySelectorAll('.dp-zakladki__pozycja').length};
        }""")
        print("przed odświeżeniem:", przed)

        await pg.reload(wait_until="domcontentloaded")
        await pg.wait_for_timeout(900)

        po = await pg.evaluate("""() => {
          const s = window.__stanPilota;
          return {kart: s.rozmowy.length, aktywna: s.aktywnaId,
                  srodowisko: s.rozmowy.find(r => r.id === s.aktywnaId)?.srodowisko,
                  zakladek: document.querySelectorAll('.dp-zakladki__pozycja').length,
                  chipSrodowiska: document.querySelector('.pilot-chip__tekst')?.textContent};
        }""")
        print("po odświeżeniu: ", po)
        print("błędy:", bledy if bledy else "brak")
        await b.close()

    ok = (po["kart"] == przed["kart"] and po["aktywna"] == przed["aktywna"]
          and po["srodowisko"] == przed["srodowisko"] and przed["srodowisko"]
          and po["zakladek"] == przed["zakladek"] and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
