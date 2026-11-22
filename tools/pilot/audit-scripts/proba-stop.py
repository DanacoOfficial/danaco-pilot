# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
import asyncio, json, sys
from playwright.async_api import async_playwright

async def main():
    zatrzymania, bledy = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        async def czat(t):
            await t.fulfill(status=200, content_type="application/json",
                            body=json.dumps({"ok": True, "id_biegu": "p1"}))
        async def strumien(t):
            # strumień, który NIE kończy się — bieg trwa
            await t.fulfill(status=200, content_type="text/event-stream",
                            body='event: text\ndata: {"tresc": "Liczę"}\n\n')
        async def stop(t):
            zatrzymania.append(json.loads(t.request.post_data or "{}"))
            await t.fulfill(status=200, content_type="application/json", body='{"ok": true}')

        await pg.route("**/api/eadmin/czat", czat)
        await pg.route("**/api/eadmin/strumien*", strumien)
        await pg.route("**/api/eadmin/stop", stop)

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_timeout(650)

        przed = await pg.evaluate("""() => {
          const b = [...document.querySelectorAll('.pilot-kompozytor .dp-przycisk')]
                     .find(e => e.textContent.trim() === 'Stop');
          return {jest: !!b, widoczny: b ? !b.hidden : false};
        }""")
        print("Stop przed biegiem:", przed)

        await pg.fill(".dp-pole", "Długie zadanie")
        await pg.click(".pilot-kompozytor .dp-przycisk--akcent")
        await pg.wait_for_timeout(800)

        w_trakcie = await pg.evaluate("""() => {
          const przyciski = [...document.querySelectorAll('.pilot-kompozytor .dp-przycisk')];
          const stop = przyciski.find(e => e.textContent.trim() === 'Stop');
          const wyslij = przyciski.find(e => e.textContent.trim().startsWith('Wyślij'));
          const chipy = [...document.querySelectorAll('.pilot-chipy .dp-znacznik')]
                          .map(e => e.textContent.trim());
          return {stopWidoczny: stop ? !stop.hidden : false,
                  wyslijZablokowany: wyslij ? wyslij.disabled : null, chipy};
        }""")
        print("w trakcie biegu:", w_trakcie)
        stan = await pg.evaluate("""() => {
          const s = window.__stanPilota;
          return s ? s.rozmowy.map(r => ({id: r.id, biegnie: r.biegnie,
                                          wiadomosci: r.wiadomosci.length})) : 'brak wglądu';
        }""")
        print("stan rozmów:", stan)

        if w_trakcie["stopWidoczny"]:
            await pg.click(".pilot-kompozytor .dp-przycisk--niebezpieczny")
            await pg.wait_for_timeout(400)
        print("wysłane do /stop:", zatrzymania)
        print("błędy:", bledy if bledy else "brak")
        await pg.screenshot(path="/tmp/stop.png")
        await b.close()

    ok = (not przed["widoczny"] and w_trakcie["stopWidoczny"]
          and w_trakcie["wyslijZablokowany"] and len(zatrzymania) == 1 and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
