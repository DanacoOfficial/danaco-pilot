# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba podglądu zmian w plikach biegu."""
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

        await pg.route("**/api/eadmin/pliki?bieg=*", lambda t: t.fulfill(
            status=200, content_type="application/json",
            body=json.dumps({"ok": True, "pliki": [
                {"rel": "skrypt.sh", "rodzaj": "zmieniony"},
                {"rel": "nowy.txt", "rodzaj": "utworzony"}]})))
        await pg.route("**/api/eadmin/snapshot/plik*", lambda t: t.fulfill(
            status=200, content_type="application/json",
            body=json.dumps({"ok": True, "przed": "echo stare", "po": "echo nowe"})))

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(500)
        await pg.click("#pilot-przeglad"); await pg.wait_for_timeout(250)
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('zadania'));
          if (p) p.click();
        }""")
        await pg.wait_for_timeout(1100)

        await pg.evaluate("""() => [...document.querySelectorAll('.dp-modal .dp-przycisk')]
          .find(e => e.textContent.trim() === 'Zmienione pliki')?.click()""")
        await pg.wait_for_timeout(900)
        lista = await pg.evaluate("""() => {
          const m = document.querySelector('.dp-modal');
          return {plikow: [...m.querySelectorAll('strong')]
                    .filter(e => /\\.(sh|txt)$/.test(e.textContent.trim())).length,
                  plakietki: [...m.querySelectorAll('.dp-plakietka')].map(e => e.textContent.trim()),
                  przyciskow: [...m.querySelectorAll('.dp-przycisk')]
                    .filter(e => e.textContent.trim() === 'Pokaż zmianę').length};
        }""")
        print("zmienione pliki:", lista)

        await pg.evaluate("""() => [...document.querySelectorAll('.dp-modal .dp-przycisk')]
          .find(e => e.textContent.trim() === 'Pokaż zmianę')?.click()""")
        await pg.wait_for_timeout(800)
        zest = await pg.evaluate("""() => {
          const kody = [...document.querySelectorAll('.pilot-zmiana')].map(e => e.textContent);
          const etyk = [...document.querySelectorAll('.dp-modal .dp-etykieta')]
                         .map(e => e.textContent.trim());
          return {kolumn: kody.length, tresci: kody, etykiety: etyk.slice(-2)};
        }""")
        print("zestawienie:", zest)
        print("błędy:", bledy if bledy else "brak")
        await b.close()

    ok = (lista["plikow"] >= 2 and lista["przyciskow"] >= 2
          and "utworzony" in lista["plakietki"]
          and zest["kolumn"] == 2 and zest["tresci"] == ["echo stare", "echo nowe"]
          and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
