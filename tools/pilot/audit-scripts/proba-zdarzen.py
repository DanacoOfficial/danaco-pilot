# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba zdarzeń biegu: narzędzie, wynik, myślenie, koniec — bez uruchamiania modelu."""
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
            zdarzenia = [
                ("myslenie", {"tekst": "Sprawdzę stan usług. "}),
                ("myslenie", {"tekst": "Zacznę od systemctl."}),
                ("narzedzie", {"nazwa": "Bash",
                               "wejscie": json.dumps({"command": "systemctl is-active danaco-hub"})}),
                ("wynik_narzedzia", {"wynik": "active", "blad": False}),
                ("text", {"tresc": "Usługa działa."}),
                ("koniec", {}),
            ]
            body = "".join(f"event: {n}\ndata: {json.dumps(d)}\n\n" for n, d in zdarzenia)
            await t.fulfill(status=200, content_type="text/event-stream", body=body)

        await pg.route("**/api/eadmin/czat", czat)
        await pg.route("**/api/eadmin/strumien*", strumien)
        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(400)

        await pg.fill(".dp-pole", "Sprawdź usługi")
        await pg.click(".pilot-kompozytor__wnetrze .dp-przycisk--akcent")
        await pg.wait_for_timeout(1500)

        # Domyślny tryb („Z narzędziami") CHOWA tok rozumowania — sprawdzamy
        # najpierw to, a potem że tryb „Wszystko" go ujawnia. Próba ma mierzyć
        # zachowanie produktu, nie zakładać, że widać wszystko zawsze.
        domyslnie = await pg.evaluate(
            "() => [...document.querySelectorAll('[data-rodzaj]')]"
            ".map(e => e.dataset.rodzaj)")
        print("w trybie domyślnym:", domyslnie)

        await pg.evaluate("""() => {
          const s = window.__stanPilota;
          s.rozmowy.find(r => r.id === s.aktywnaId).tryb = 'pelny';
        }""")
        await pg.click("#pilot-nowa-karta")          # wymuś przerysowanie
        await pg.wait_for_timeout(200)
        await pg.evaluate("""() => {
          const s = window.__stanPilota;
          s.aktywnaId = s.rozmowy[0].id;
        }""")
        await pg.click(".dp-zakladki__pozycja")
        await pg.wait_for_timeout(400)

        r = await pg.evaluate("""() => {
          const w = [...document.querySelectorAll('[data-autor]')].map(e => ({
            autor: e.dataset.autor, rodzaj: e.dataset.rodzaj || 'tekst',
            tresc: e.textContent.trim().slice(0, 48)}));
          const stop = [...document.querySelectorAll('.dp-przycisk')]
                        .find(e => e.textContent.trim() === 'Stop');
          return {wpisy: w, stopUkryty: stop ? stop.hidden : null};
        }""")
        for x in r["wpisy"]: print("  ", x)
        print("Stop ukryty po `koniec`:", r["stopUkryty"])
        print("błędy:", bledy if bledy else "brak")
        await pg.screenshot(path="/tmp/zywe-zdarzenia.png")
        await b.close()

    rodzaje = [x["rodzaj"] for x in r["wpisy"]]
    ok = ("myslenie" not in domyslnie              # domyślnie schowane
          and "narzedzie" in domyslnie
          and "myslenie" in rodzaje                 # w trybie „Wszystko" widoczne
          and "narzedzie" in rodzaje and "wynik" in rodzaje
          and r["stopUkryty"] and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
