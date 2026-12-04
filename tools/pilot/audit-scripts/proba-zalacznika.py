# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba załącznika. Wgranie jest PRZECHWYTYWANE — nic nie trafia na dysk."""
import asyncio, json, sys
from playwright.async_api import async_playwright

async def main():
    wgrania, bledy = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        async def plik(t):
            wgrania.append(json.loads(t.request.post_data or "{}"))
            await t.fulfill(status=200, content_type="application/json", body='{"ok":true}')
        await pg.route("**/api/eadmin/plik", plik)

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(500)

        # bez katalogu roboczego załącznik ma być odmówiony, nie wysłany
        await pg.click(".pilot-kompozytor__wnetrze .dp-przycisk--ikona >> nth=1")
        await pg.wait_for_timeout(400)
        opis = await pg.evaluate("""() => document.querySelectorAll(
          '.pilot-kompozytor__wnetrze .dp-przycisk--ikona')[1].title""")
        print("bez katalogu:", opis, "| żądań:", len(wgrania))

        # ustawiamy katalog przez chip i próbujemy ponownie
        await pg.evaluate("""() => {
          const s = window.__stanPilota;
          s.rozmowy[0].katalog = '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/eadmin-memory';
        }""")
        await pg.set_input_files(".pilot-kompozytor__wnetrze input[type=file]",
                                 {"name": "notatka.txt", "mimeType": "text/plain",
                                  "buffer": b"A" * 400_000})
        await pg.wait_for_timeout(900)
        w = await pg.evaluate("""() => [...document.querySelectorAll('[data-autor]')]
              .map(e => e.textContent.trim().slice(0, 60))""")
        print("w rozmowie:", w)
        print("wgrania:", [{k: (v[:20] if isinstance(v, str) else v) for k, v in x.items()}
                           for x in wgrania])
        print("błędy:", bledy if bledy else "brak")
        await b.close()

    ok = (len(wgrania) == 1 and wgrania[0].get("nazwa") == "notatka.txt"
          and len(wgrania[0].get("content_base64", "")) > 500_000 and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
