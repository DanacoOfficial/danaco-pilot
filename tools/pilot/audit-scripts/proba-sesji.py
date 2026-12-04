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

        kart0 = await pg.evaluate("() => window.__stanPilota.rozmowy.length")
        await pg.click("#pilot-przeglad")
        await pg.wait_for_timeout(250)
        await pg.evaluate("""(nazwa) => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith(nazwa));
          if (p) p.click();
        }""", "sesje")
        await pg.wait_for_timeout(900)
        await pg.click(".dp-modal .dp-karta--klikalna")
        await pg.wait_for_timeout(1750)

        r = await pg.evaluate("""() => {
          const s = window.__stanPilota;
          const akt = s.rozmowy.find(x => x.id === s.aktywnaId);
          const w = [...document.querySelectorAll('[data-autor]')];
          const autorzy = {};
          w.forEach(e => { autorzy[e.dataset.autor] = (autorzy[e.dataset.autor] || 0) + 1; });
          return {kart: s.rozmowy.length, tytul: akt?.tytul, sesja: akt?.sesja,
                  wiadomosci: akt?.wiadomosci.length ?? 0,
                  narysowanych: w.length, autorzy,
                  modalZamkniety: !document.querySelector('.dp-modal'),
                  blad: document.querySelector('.dp-komunikat--blad')?.textContent ?? null};
        }""")
        print("po otwarciu sesji:", r)
        print("błędy:", bledy if bledy else "brak")
        await pg.screenshot(path="/tmp/sesja-wczytana.png")
        await b.close()

    ok = (r["kart"] == kart0 + 1 and r["wiadomosci"] > 10 and r["narysowanych"] > 10
          and r["modalZamkniety"] and not r["blad"] and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
