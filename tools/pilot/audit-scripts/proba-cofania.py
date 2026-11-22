# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba cofania biegu. Żądanie PRZECHWYTYWANE — żadne pliki nie są przywracane."""
import asyncio, json, sys
from playwright.async_api import async_playwright

async def main():
    cofniecia, bledy = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))
        pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))

        async def cofnij(t):
            cofniecia.append(json.loads(t.request.post_data or "{}"))
            await t.fulfill(status=200, content_type="application/json", body='{"ok":true}')
        await pg.route("**/api/eadmin/cofnij", cofnij)

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(500)
        await pg.click("#pilot-przeglad"); await pg.wait_for_timeout(250)
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('zadania'));
          if (p) p.click();
        }""")
        await pg.wait_for_timeout(1200)

        stan = await pg.evaluate("""() => {
          const m = document.querySelector('.dp-modal');
          const karty = m ? m.querySelectorAll('.dp-karta--klikalna') : [];
          return {zadan: karty.length,
                  przyciskow: m ? [...m.querySelectorAll('.dp-przycisk')]
                    .filter(e => e.textContent.trim() === 'Cofnij zmiany').length : 0,
                  czynnych: m ? [...m.querySelectorAll('.dp-przycisk')]
                    .filter(e => e.textContent.trim() === 'Cofnij zmiany' && !e.disabled).length : 0};
        }""")
        print("panel Zadania:", stan)

        await pg.evaluate("""() => [...document.querySelectorAll('.dp-modal .dp-przycisk')]
          .find(e => e.textContent.trim() === 'Cofnij zmiany' && !e.disabled)?.click()""")
        await pg.wait_for_timeout(900)
        potw = await pg.evaluate("""() => document.querySelector(
          '.dp-modal .dp-komunikat--sukces')?.textContent ?? null""")
        print("po cofnięciu:", potw, "| żądania:", cofniecia[:1])
        print("błędy:", bledy if bledy else "brak")
        await b.close()

    # Działanie jest przy każdym biegu, ale CZYNNE tylko tam, gdzie zaplecze
    # potrafi cofnąć (`mozna_cofnac`). Wcześniej próba klikała pierwszy z brzegu
    # i po wyłączeniu niedostępnych trafiała w martwy przycisk.
    ok = (stan["zadan"] >= 1 and stan["przyciskow"] == stan["zadan"]
          and stan["czynnych"] >= 1
          and len(cofniecia) == 1 and cofniecia[0].get("id_biegu") and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
