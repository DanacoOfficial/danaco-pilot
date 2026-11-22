# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba przełącznika kont modeli. Przełączenie PRZECHWYTYWANE — aktywne konto
produkcyjnego Huba nie jest zmieniane."""
import asyncio, json, sys
from playwright.async_api import async_playwright

async def main():
    przelaczenia, bledy = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        async def sub(t):
            if t.request.method == "POST":
                przelaczenia.append(json.loads(t.request.post_data or "{}"))
                await t.fulfill(status=200, content_type="application/json", body='{"ok":true}')
            else:
                await t.fulfill(status=200, content_type="application/json",
                    body=json.dumps({"ok": True,
                        "profile": [
                            {"id": "a@x.pl", "email": "a@x.pl", "zalogowany": True},
                            {"id": "b@x.pl", "email": "b@x.pl", "zalogowany": True},
                            {"id": "c@x.pl", "email": "c@x.pl", "zalogowany": False}],
                        "aktywne": {"eadmin": "a@x.pl", "harvey": "b@x.pl"}}))
        await pg.route("**/api/eadmin/subskrypcje", sub)

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(500)
        await pg.click("#pilot-przeglad"); await pg.wait_for_timeout(250)
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('ustawienia'));
          if (p) p.click();
        }""")
        await pg.wait_for_timeout(1200)

        stan = await pg.evaluate("""() => {
          const m = document.querySelector('.dp-modal');
          const wybory = [...m.querySelectorAll('select')];
          const konta = wybory.filter(s => (s.getAttribute('aria-label') || '').startsWith('Konto'));
          return {wyborow: wybory.length, kont: konta.length,
                  etykiety: konta.map(s => s.getAttribute('aria-label')),
                  wybrane: konta.map(s => s.value),
                  niedostepnych: konta.length
                    ? [...konta[0].options].filter(o => o.disabled).map(o => o.textContent) : []};
        }""")
        print("panel:", stan)

        await pg.evaluate("""() => {
          const s = [...document.querySelectorAll('.dp-modal select')]
            .find(e => (e.getAttribute('aria-label') || '').startsWith('Konto dla Danaco'));
          s.value = 'b@x.pl';
          s.dispatchEvent(new Event('change'));
        }""")
        await pg.wait_for_timeout(700)
        print("przełączenia:", przelaczenia)
        print("błędy:", bledy if bledy else "brak")
        await b.close()

    ok = (stan["kont"] == 2 and stan["wybrane"] == ["a@x.pl", "b@x.pl"]
          and any("niezalogowany" in o for o in stan["niedostepnych"])
          and len(przelaczenia) == 1 and przelaczenia[0].get("kanal") == "eadmin"
          and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
