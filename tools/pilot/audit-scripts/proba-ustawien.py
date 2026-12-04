# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba panelu ustawień. Zapis jest PRZECHWYTYWANY — produkcyjna
konfiguracja Huba nie jest zmieniana."""
import asyncio, json, sys
from playwright.async_api import async_playwright

async def main():
    zapisy, bledy = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        async def przechwyc(trasa):
            if trasa.request.method == "POST":
                zapisy.append(json.loads(trasa.request.post_data or "{}"))
                await trasa.fulfill(status=200, content_type="application/json",
                                    body='{"ok": true}')
            else:
                await trasa.continue_()
        await pg.route("**/api/eadmin/ustawienia", przechwyc)

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_timeout(700)
        await pg.click("#pilot-przeglad")
        await pg.wait_for_timeout(250)
        await pg.evaluate("""(nazwa) => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith(nazwa));
          if (p) p.click();
        }""", "ustawienia")
        await pg.wait_for_timeout(900)

        r = await pg.evaluate("""() => {
          const m = document.querySelector('.dp-modal');
          return {pol: m.querySelectorAll('.dp-pole').length,
                  przelacznikow: m.querySelectorAll('input[type=checkbox]').length,
                  etykiety: [...m.querySelectorAll('.dp-etykieta')].map(e => e.textContent),
                  modelWybrany: m.querySelector('select')?.value};
        }""")
        print("panel:", r)

        await pg.select_option(".dp-modal select", index=1)
        await pg.wait_for_timeout(300)
        await pg.click(".dp-modal .dp-przycisk--akcent")
        await pg.wait_for_timeout(450)

        po = await pg.evaluate("""() => ({
          komunikat: document.querySelector('.dp-modal .dp-komunikat')?.textContent ?? null
        })""")
        print("po zapisie:", po, "| przechwycono:", json.dumps(zapisy, ensure_ascii=False)[:200])
        print("błędy:", bledy if bledy else "brak")
        await pg.screenshot(path="/tmp/ustawienia.png")
        await b.close()

    ok = (r["pol"] >= 3 and r["przelacznikow"] >= 2 and len(zapisy) == 1
          and "model_domyslny" in zapisy[0] and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
