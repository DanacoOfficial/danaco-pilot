# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Zachowanie modułu przy niedostępnym zapleczu — Hub bywa restartowany."""
import asyncio, sys
from playwright.async_api import async_playwright

async def main():
    bledy, uwagi = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        # Każde wywołanie API kończy się odmową połączenia.
        await pg.route("**/api/eadmin/**", lambda t: t.abort("connectionrefused"))

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(1200)

        stan = await pg.evaluate("""() => ({
          modulSieDaSieUzywac: !!document.querySelector('.dp-pole'),
          kart: window.__stanPilota.rozmowy.length,
          kosztUkryty: document.getElementById('pilot-koszt').hidden,
          kolejkaUkryta: document.getElementById('pilot-kolejka').hidden,
          pustyStan: !!document.querySelector('.dp-pusty-stan')
        })""")
        print("po starcie bez zaplecza:", stan)

        # menu chipa musi powiedzieć, że nie wczytało — nie pokazać pustki
        await pg.click(".dp-znacznik")
        await pg.wait_for_timeout(900)
        menu = await pg.evaluate("""() => [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
              .map(e => e.textContent.trim().slice(0, 60))""")
        print("menu środowiska:", menu)
        await pg.keyboard.press("Escape")

        # wysyłka musi zgłosić błąd, nie milczeć
        await pg.fill(".dp-pole", "próba bez zaplecza")
        await pg.click(".pilot-kompozytor__wnetrze .dp-przycisk--akcent")
        await pg.wait_for_timeout(1200)
        po = await pg.evaluate("""() => ({
          blad: document.querySelector('.dp-komunikat--blad')?.textContent ?? null,
          polePuste: document.querySelector('.dp-pole').value === ''
        })""")
        print("po wysyłce:", po)

        # panel musi pokazać powód, nie pustą listę
        await pg.click("#pilot-przeglad"); await pg.wait_for_timeout(250)
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('sesje'));
          if (p) p.click();
        }""")
        await pg.wait_for_timeout(1200)
        panel = await pg.evaluate("""() => {
          const m = document.querySelector('.dp-modal');
          return {otwarty: !!m,
                  blad: m?.querySelector('.dp-komunikat--blad')?.textContent ?? null,
                  pusty: !!m?.querySelector('.dp-pusty-stan')};
        }""")
        print("panel Sesje:", panel)
        print("wyjątki:", bledy if bledy else "brak")
        await pg.screenshot(path="/tmp/bez-zaplecza.png")
        await b.close()

    ok = (stan["modulSieDaSieUzywac"] and stan["kosztUkryty"] and stan["kolejkaUkryta"]
          and menu and "wczytano" in menu[0].lower()
          and po["blad"] and po["polePuste"]
          and panel["blad"] and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
