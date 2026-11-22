# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba zrzutu katalogu. Żądania są PRZECHWYTYWANE — nic nie trafia
do udostępnień produkcyjnego Huba."""
import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright

async def main():
    zadania, bledy = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(6000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        async def udost(t):
            dane = json.loads(t.request.post_data or "{}")
            zadania.append((t.request.url.split("/")[-1], dane))
            await t.fulfill(status=200, content_type="application/json", body='{"ok":true}')
        await pg.route("**/api/udostepnienia/**", udost)

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(500)

        przyciski = await pg.evaluate("""() => [...document.querySelectorAll(
          '.pilot-kompozytor__wnetrze .dp-przycisk--ikona')].map(e => e.getAttribute('aria-label'))""")
        print("narzędzia:", przyciski)

        # podstawiamy pliki wprost do ukrytego pola katalogu
        async with pg.expect_file_chooser() as fc:
            await pg.evaluate("""() => [...document.querySelectorAll(
              '.pilot-kompozytor__wnetrze .dp-przycisk--ikona')][2].click()""")
        # Pole `webkitdirectory` przyjmuje wyłącznie ścieżkę do KATALOGU,
        # nie listę plików — stąd katalog tymczasowy zamiast buforów.
        wybor = await fc.value
        with tempfile.TemporaryDirectory() as katalog:
            os.makedirs(os.path.join(katalog, "podkatalog"), exist_ok=True)
            for nazwa, tresc in (("a.txt", b"jeden"), ("b.txt", b"dwa"),
                                 ("podkatalog/c.txt", b"trzy")):
                with open(os.path.join(katalog, nazwa), "wb") as f:
                    f.write(tresc)
            await wybor.set_files(katalog)
            await pg.wait_for_timeout(1800)

        w = await pg.evaluate("""() => [...document.querySelectorAll('[data-autor]')]
              .map(e => e.textContent.trim().slice(0, 70))""")
        print("w rozmowie:", w)
        print("żądania:", [(n, sorted(d.keys())) for n, d in zadania])
        print("błędy:", bledy if bledy else "brak")
        await b.close()

    nazwy = [n for n, _ in zadania]
    ok = ("zaloz" in nazwy and "wgraj" in nazwy
          and any("Udostępniono" in x for x in w) and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
