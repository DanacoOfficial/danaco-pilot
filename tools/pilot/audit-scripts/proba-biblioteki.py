# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba biblioteki. Zapis, usunięcie i uruchomienie są PRZECHWYTYWANE —
nic nie trafia do produkcyjnej biblioteki Huba."""
import asyncio, json, sys
from playwright.async_api import async_playwright

async def main():
    zadania, bledy = [], []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(str(e)[:110]))

        async def biblioteka(t):
            zad = t.request
            if zad.method == "POST":
                zadania.append(("zapis", json.loads(zad.post_data or "{}")))
                await t.fulfill(status=200, content_type="application/json", body='{"ok":true}')
            elif "plik=" in zad.url:
                await t.fulfill(status=200, content_type="application/json",
                                body=json.dumps({"ok": True, "tresc": "#!/bin/sh\necho test"}))
            else:
                await t.fulfill(status=200, content_type="application/json",
                                body=json.dumps({"ok": True, "skrypty": [{"nazwa": "kopia.sh"}]}))

        async def uruchom(t):
            zadania.append(("uruchom", json.loads(t.request.post_data or "{}")))
            # zaplecze odmawia bez uprawnienia „powłoka" — sprawdzamy tę ścieżkę
            await t.fulfill(status=403, content_type="application/json", body='{"ok":false, "blad": "brak uprawnienia Powloka (Bash)"}')

        await pg.route("**/api/eadmin/biblioteka/uruchom", uruchom)
        await pg.route("**/api/eadmin/biblioteka/usun",
                       lambda t: t.fulfill(status=200, content_type="application/json", body='{"ok":true}'))
        await pg.route("**/api/eadmin/biblioteka*", biblioteka)

        await pg.goto("http://127.0.0.1:8612/index.html", wait_until="domcontentloaded")
        await pg.wait_for_selector(".pilot-kompozytor__wnetrze")
        await pg.wait_for_timeout(500)
        await pg.click("#pilot-przeglad"); await pg.wait_for_timeout(250)
        await pg.evaluate("""() => {
          const p = [...document.querySelectorAll('.pilot-menu .dp-przycisk')]
            .find(e => e.textContent.trim().toLowerCase().startsWith('biblioteka'));
          if (p) p.click();
        }""")
        await pg.wait_for_timeout(900)

        skl = await pg.evaluate("""() => {
          const m = document.querySelector('.dp-modal');
          return {otwarty: !!m, skryptow: m ? m.querySelectorAll('strong').length : 0,
                  pol: m ? m.querySelectorAll('.dp-pole').length : 0};
        }""")
        print("panel:", skl)

        # otwarcie skryptu wypełnia pola
        await pg.evaluate("""() => [...document.querySelectorAll('.dp-modal .dp-przycisk')]
          .find(e => e.textContent.trim() === 'Otwórz')?.click()""")
        await pg.wait_for_timeout(600)
        pola = await pg.evaluate("""() => {
          const p = document.querySelectorAll('.dp-modal .dp-pole');
          return {nazwa: p[0]?.value, tresc: (p[1]?.value || '').slice(0, 20)};
        }""")
        print("po otwarciu:", pola)

        # uruchomienie bez uprawnienia musi pokazać powód
        await pg.evaluate("""() => [...document.querySelectorAll('.dp-modal .dp-przycisk')]
          .find(e => e.textContent.trim() === 'Uruchom')?.click()""")
        await pg.wait_for_timeout(700)
        odmowa = await pg.evaluate("""() => document.querySelector(
          '.dp-modal .dp-komunikat--blad')?.textContent ?? null""")
        print("odmowa uruchomienia:", odmowa)

        # zapis
        await pg.fill(".dp-modal .dp-pole >> nth=0", "nowy.sh")
        await pg.evaluate("""() => [...document.querySelectorAll('.dp-modal .dp-przycisk')]
          .find(e => e.textContent.trim() === 'Zapisz skrypt')?.click()""")
        await pg.wait_for_timeout(700)
        # Treść skryptu to KOD: w piśmie proporcjonalnym wcięcia i spacje nie
        # zgadzają się z tym, co Operator zobaczy w powłoce.
        krój = await pg.evaluate("""() => {
          const e = document.querySelector('.dp-modal textarea');
          return e ? getComputedStyle(e).fontFamily.toLowerCase() : null;
        }""")
        mono = bool(krój and ('mono' in krój or 'consol' in krój or 'courier' in krój))
        print("pole treści pismem o stałej szerokości:", mono, "—", krój)

        print("żądania:", [(k, list(v.keys())) for k, v in zadania])
        print("błędy:", bledy if bledy else "brak")
        await b.close()

    ok = (mono and skl["otwarty"] and skl["skryptow"] >= 1 and pola["nazwa"] == "kopia.sh"
          and odmowa and any(k == "uruchom" for k, _ in zadania)
          and any(k == "zapis" for k, _ in zadania) and not bledy)
    print("\n" + ("PRÓBA UDANA" if ok else "PRÓBA NIEUDANA"))
    sys.exit(0 if ok else 1)

asyncio.run(main())
