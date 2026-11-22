# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba wysyłki i strumienia BEZ uruchamiania modelu.

Żądanie do /api/eadmin/czat jest przechwytywane i odpowiadane lokalnie, a
strumień podmieniany na sztuczny. Sprawdza trasowanie i składanie odpowiedzi,
nie zużywając tury.
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

ADRES = "http://127.0.0.1:8612/index.html"

async def main():
    bledy, wyslane = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        async def przechwyc_czat(trasa):
            zad = trasa.request
            try:
                wyslane.append(json.loads(zad.post_data or "{}"))
            except Exception:
                wyslane.append({"_surowe": zad.post_data})
            await trasa.fulfill(status=200, content_type="application/json",
                                body=json.dumps({"ok": True, "id_biegu": "proba-1"}))

        async def przechwyc_strumien(trasa):
            czesci = ["Pierwsza ", "część ", "odpowiedzi."]
            tresc = "".join(
                f"event: text\ndata: {json.dumps({'tresc': c})}\n\n" for c in czesci)
            tresc += "event: koniec\ndata: {}\n\n"
            await trasa.fulfill(status=200, content_type="text/event-stream", body=tresc)

        await pg.route("**/api/eadmin/czat", przechwyc_czat)
        await pg.route("**/api/eadmin/strumien*", przechwyc_strumien)

        await pg.goto(ADRES, wait_until="domcontentloaded")
        await pg.wait_for_timeout(650)

        await pg.fill(".dp-pole", "Policz 2+2")
        await pg.click(".pilot-kompozytor .dp-przycisk--akcent")
        await pg.wait_for_timeout(1000)

        r = await pg.evaluate("""() => {
          const s = document.querySelector('#pilot-strumien-a');
          return {wiadomosci: [...s.querySelectorAll('[data-autor]')].map(e => ({
                    autor: e.dataset.autor, tresc: e.textContent.trim().slice(0, 60)})),
                  blad: s.querySelector('.dp-komunikat--blad')?.textContent ?? null,
                  polePuste: document.querySelector('.dp-pole').value === '',
                  pustyStan: !!s.querySelector('.dp-pusty-stan')};
        }""")

        print("wysłane do zaplecza:", json.dumps(wyslane, ensure_ascii=False)[:260])
        print("w oknie rozmowy:", r["wiadomosci"])
        print("pole wyczyszczone:", r["polePuste"], "| powitanie zniknęło:", not r["pustyStan"])
        print("błąd:", r["blad"], "| wyjątki:", bledy if bledy else "brak")
        await pg.screenshot(path="/tmp/strumien.png")
        await b.close()

    ok = (len(wyslane) == 1 and wyslane[0].get("tresc") == "Policz 2+2"
          and any(w["autor"] == "operator" for w in r["wiadomosci"])
          and any(w["autor"] == "pilot" and "odpowiedzi" in w["tresc"] for w in r["wiadomosci"])
          and r["polePuste"] and not r["blad"] and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
