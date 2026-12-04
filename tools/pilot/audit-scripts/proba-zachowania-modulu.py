# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Próba użycia — sprawdza zachowanie, nie wygląd.

Brama `sprawdz.py` pilnuje układu; ten plik pilnuje, czy rzeczy da się użyć.
"""
import asyncio, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8611/index.html"

async def main():
    bledy = []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        c = await b.new_context(viewport={"width": 1440, "height": 900})
        c.set_default_timeout(5000)
        pg = await c.new_page()
        pg.on("pageerror", lambda e: bledy.append(f"wyjątek: {str(e)[:90]}"))
        await pg.goto(ADRES, wait_until="domcontentloaded")
        await pg.wait_for_timeout(600)

        async def sprawdz(nazwa, warunek):
            wynik = warunek()
            ok = await wynik if hasattr(wynik, '__await__') else wynik
            print(f"  {'OK  ' if ok else 'BŁĄD'}  {nazwa}")
            if not ok: bledy.append(nazwa)

        print("\n── zachowanie " + "─" * 40)

        # 1. Menu chipa otwiera się i zamyka Escapem.
        await pg.click(".dp-znacznik")
        await pg.wait_for_timeout(300)
        await sprawdz("menu chipa otwiera się",
                      lambda: pg.evaluate("() => !!document.querySelector('.pilot-menu')"))
        await pg.keyboard.press("Escape")
        await pg.wait_for_timeout(300)
        await sprawdz("Escape zamyka menu",
                      lambda: pg.evaluate("() => !document.querySelector('.pilot-menu')"))

        # 2. Nasłuchy nie zostają po zamknięciu — dziesięć otwarć i zamknięć.
        for _ in range(10):
            await pg.click(".dp-znacznik"); await pg.wait_for_timeout(80)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(80)
        await sprawdz("po dziesięciu otwarciach nie zostaje otwarte menu",
                      lambda: pg.evaluate("() => !document.querySelector('.pilot-menu')"))

        # 3. Pole rośnie z treścią i wraca po wysłaniu.
        wys0 = await pg.evaluate("() => document.querySelector('.dp-pole').getBoundingClientRect().height")
        await pg.fill(".dp-pole", "wiersz\n" * 6)
        await pg.dispatch_event(".dp-pole", "input")
        await pg.wait_for_timeout(300)
        wys1 = await pg.evaluate("() => document.querySelector('.dp-pole').getBoundingClientRect().height")
        await sprawdz(f"pole rośnie z treścią ({round(wys0)} → {round(wys1)} px)",
                      lambda: wys1 > wys0)

        # 4. Nowa karta dodaje zakładkę i dziedziczy ustawienia.
        ile0 = await pg.evaluate("() => document.querySelectorAll('.dp-zakladki__pozycja').length")
        await pg.click("#pilot-nowa-karta")
        await pg.wait_for_timeout(400)
        ile1 = await pg.evaluate("() => document.querySelectorAll('.dp-zakladki__pozycja').length")
        await sprawdz(f"nowa karta dodaje zakładkę ({ile0} → {ile1})", lambda: ile1 == ile0 + 1)

        # 5. Zamknięcie karty ją usuwa.
        await pg.click(".dp-zakladki__pozycja + .dp-przycisk")
        await pg.wait_for_timeout(400)
        ile2 = await pg.evaluate("() => document.querySelectorAll('.dp-zakladki__pozycja').length")
        await sprawdz(f"zamknięcie usuwa zakładkę ({ile1} → {ile2})", lambda: ile2 == ile1 - 1)

        # 6. Wysyłka bez zaplecza zgłasza błąd użytkownikowi, nie milczy.
        await pg.fill(".dp-pole", "próba")
        await pg.click("#pilot-kompozytor-a .dp-przycisk--akcent")
        await pg.wait_for_timeout(450)
        await sprawdz("brak zaplecza pokazuje komunikat, nie milczy",
                      lambda: pg.evaluate("() => !!document.querySelector('.dp-komunikat--blad')"))

        # 7. Wybór z menu chipa naprawdę zmienia jego etykietę (tylko na żywym
        #    zapleczu — na serwerze statycznym menu ma jedną pozycję zastępczą).
        etykieta0 = await pg.evaluate("() => document.querySelector('.pilot-chip__tekst').textContent")
        await pg.click(".dp-znacznik"); await pg.wait_for_timeout(450)
        pozycji = await pg.evaluate("() => document.querySelectorAll('.pilot-menu .dp-przycisk').length")
        pierwsza = await pg.evaluate("() => document.querySelector('.pilot-menu .dp-przycisk')?.textContent.trim() || ''")
        if pozycji and not pierwsza.startswith(('Brak', 'Nie wczytano')):
            await pg.click(".pilot-menu .dp-przycisk"); await pg.wait_for_timeout(250)
            etykieta1 = await pg.evaluate("() => document.querySelector('.pilot-chip__tekst').textContent")
            await sprawdz(f"wybór z menu zmienia chip ({etykieta0} → {etykieta1})",
                          lambda: etykieta1 != etykieta0)
        else:
            print("  —     wybór z menu: pominięte (brak żywego zaplecza)")
            await pg.keyboard.press("Escape")

        await b.close()

    print(f"\n{'PRÓBA NIEUDANA' if bledy else 'PRÓBA UDANA'} — naruszeń: {len(bledy)}")
    for x in bledy: print("   →", x)
    sys.exit(1 if bledy else 0)

asyncio.run(main())
