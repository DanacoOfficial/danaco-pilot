# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba schowka: odkładanie wypowiedzi, brak duplikatów, trwałość po F5."""
import asyncio, json, sys
from playwright.async_api import async_playwright

async def main():
    bledy = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        async def czat(t):
            await t.fulfill(status=200, content_type="application/json", body='{"ok":true}')
        async def strumien(t):
            z = [("text", {"tresc": "Usługa działa poprawnie."}), ("koniec", {})]
            await t.fulfill(status=200, content_type="text/event-stream",
                            body="".join(f"event: {n}\ndata: {json.dumps(d)}\n\n" for n, d in z))
        await pg.route("**/api/eadmin/czat", czat)
        await pg.route("**/api/eadmin/strumien*", strumien)

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.evaluate("() => localStorage.removeItem('danaco-pilot:schowek:1')")
        await pg.wait_for_timeout(300)

        await pg.fill(".dp-pole", "Sprawdź usługi")
        await pg.click(".pilot-kompozytor__wnetrze .dp-przycisk--akcent")
        await pg.wait_for_timeout(1200)

        # odkładamy obie wypowiedzi, drugą dwa razy
        await pg.evaluate("""() => {
          document.querySelectorAll('.pilot-pineska').forEach(p => p.click());
          document.querySelectorAll('.pilot-pineska')[0].click();   // duplikat
        }""")
        await pg.wait_for_timeout(400)
        ile = await pg.evaluate("""() => JSON.parse(
          localStorage.getItem('danaco-pilot:schowek:1') || '[]').length""")
        print("w schowku po odłożeniu dwóch (jedna dwukrotnie):", ile)

        await pg.reload(wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(600)
        await pg.click("#pilot-przeglad"); await pg.wait_for_timeout(250)
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('schowek'));
          if (p) p.click();
        }""")
        await pg.wait_for_timeout(800)
        panel = await pg.evaluate("""() => {
          const m = document.querySelector('.dp-modal');
          return {otwarty: !!m,
                  pozycji: m ? m.querySelectorAll('.dp-karta--klikalna').length : 0,
                  pierwsza: m?.querySelector('.dp-karta__tytul')?.textContent?.slice(0, 40) ?? null};
        }""")
        print("panel Schowek po odświeżeniu:", panel)
        print("błędy:", bledy if bledy else "brak")
        await b.close()

    ok = (ile == 2 and panel["otwarty"] and panel["pozycji"] == 2 and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
