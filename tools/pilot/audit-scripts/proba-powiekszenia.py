# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Czytelność przy powiększonym tekście (200%).

Norma dostępności wymaga, by treść dawała się używać po podwojeniu rozmiaru
pisma. Typowe skutki uboczne: strona zaczyna przewijać się w poziomie, teksty
w przyciskach uciekają poza obrys, a paski narzędzi nachodzą na siebie.
"""
import asyncio, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BLEDY = []

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        kt = await b.new_context(viewport={'width': 1440, 'height': 900},
                                 extra_http_headers={'X-Danaco-Service': '1'})
        pg = await kt.new_page()
        # Wyjątek w kodzie strony unieważnia wynik każdej próby,
        # nawet jeśli sprawdzany warunek formalnie przeszedł.
        pg.on("pageerror", lambda e: BLEDY.append(f"wyjątek strony: {str(e)[:90]}"))
        pg.set_default_timeout(6000)
        await pg.goto(ADRES)
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')

        for skala, nazwa in ((16, 'zwykły'), (32, '200%')):
            await pg.evaluate(f"document.documentElement.style.fontSize='{skala}px'")
            await pg.wait_for_timeout(250)

            poziom = await pg.evaluate(
                "document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if poziom > 2:
                BLEDY.append(f'{nazwa}: strona przewija się w poziomie o {poziom} px')

            # Czy treść ucieka poza swoje obrysy w kontrolkach.
            # Przepełnienie mierzymy PROSTOKĄTEM TEKSTU, nie scrollWidth:
            # scrollWidth widzi przepełnienie tylko tam, gdzie treść jest
            # przycinana. Przy `overflow: visible` tekst wylewa się poza obrys
            # i licznik przewijania pokazuje zero — pierwsza wersja tej próby
            # była z tego powodu ślepa i przepuściła celowo zepsuty żeton.
            uciekly = await pg.evaluate("""() => {
                const zle = [];
                // Wiążemy się ze ZNACZENIEM, nie z nazwami klas: bierzemy każdy
                // widoczny element, który zawiera wyłącznie tekst. Pierwsza wersja
                // wymieniała klasy, z których trzy nie istniały w module — więc
                // sprawdzała tylko przyciski, a dowód jej skuteczności był pozorny.
                const wszystkie = [...document.querySelectorAll('body *')].filter(el =>
                    el.children.length === 0 && (el.textContent || '').trim().length > 0);
                for (const el of wszystkie) {
                    const r = el.getBoundingClientRect();
                    if (r.width === 0) continue;
                    const opis = (el.textContent || '').trim().slice(0, 24);
                    if (r.right > innerWidth + 2 || r.left < -2) { zle.push('poza ekranem: ' + opis); continue; }
                    const z = document.createRange();
                    z.selectNodeContents(el);
                    const t = z.getBoundingClientRect();
                    z.detach && z.detach();
                    if (t.width === 0) continue;
                    if (t.right > r.right + 3 || t.left < r.left - 3) zle.push(opis);
                }
                return zle.slice(0, 6);
            }""")
            for u in uciekly:
                BLEDY.append(f'{nazwa}: treść ucieka z kontrolki — {u}')

            # Pole wpisu i przycisk wysyłki muszą pozostać widoczne i klikalne.
            for sel, opis in (('textarea, [contenteditable="true"]', 'pole wpisu'),
                              ('[data-rola="wyslij"], button[type="submit"]', 'przycisk wysyłki')):
                el = pg.locator(sel).first
                if await el.count() == 0:
                    BLEDY.append(f'{nazwa}: brak — {opis}')
                elif not await el.is_visible():
                    BLEDY.append(f'{nazwa}: niewidoczne — {opis}')

            print(f'  {nazwa}: przewijanie poziome {poziom} px, ucieczek {len(uciekly)}')

        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
