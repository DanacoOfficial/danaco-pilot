# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Dowód, że każdy warunek bramy potrafi zadziałać.

Reguła, której nie widziało się w akcji, może niczego nie pilnować — w tej
przebudowie pięć razy okazało się, że warunek nie miał stanu, w którym mógłby
zareagować. Ten skrypt psuje po kolei to, czego każda reguła ma bronić,
i sprawdza, czy zgłasza.

Korzysta z WARUNKÓW BRAMY, nie z ich kopii — inaczej dowodziłby czegoś innego.
Nic nie trafia na dysk: zmiany żyją w jednej karcie przeglądarki.
"""
import asyncio, importlib.util, sys
from playwright.async_api import async_playwright

spec = importlib.util.spec_from_file_location('sprawdz', '/danaco-server/danaco-projects/danaco-pilot/skrypty-audytu/sprawdz.py')
brama = importlib.util.module_from_spec(spec)
spec.loader.exec_module(brama)

PROBY = {
    'strona nie przewija się w poziomie':
        ('styl', '.pilot-kompozytor__wnetrze { min-inline-size: 3000px; }'),
    'obszary powłoki nie zachodzą na siebie':
        ('styl', '.pilot-karty { position: fixed; inset-block-start: 0; inset-inline: 0; }'),
    'nic nie wychodzi poza pasek':
        ('styl', '.pilot-pasek .dp-przycisk { block-size: 200px; }'),
    'każda kontrolka ma opis':
        ('skrypt', "const b=document.createElement('button'); document.querySelector('.pilot-pasek').append(b);"),
    'żadna kontrolka nie jest niewidoczna':
        ('skrypt', "const b=document.createElement('button'); b.className='dp-przycisk dp-przycisk--cichy';"
                   " b.setAttribute('aria-label','pusta cicha'); document.querySelector('.pilot-pasek').append(b);"),
    'cele klikalne co najmniej 24 px':
        ('styl', '.pilot-pasek .dp-przycisk { inline-size: 8px !important; min-inline-size: 0 !important;'
                 ' padding: 0 !important; min-block-size: 0 !important; block-size: 8px !important; }'),
    'brak własnych klas poza dp-/pilot-':
        ('skrypt', "document.body.classList.add('wlasna-klasa');"),
    'ikony z zestawu, nie znaki tekstowe':
        ('skrypt', "const b=document.createElement('button'); b.textContent='×'; b.setAttribute('aria-label','zamknij'); document.querySelector('.pilot-pasek').append(b);"),
    'menu i okna mają własne tło':
        ('styl', '.pilot-menu { background: transparent !important; }'),
    'stopka kompozytora w jednym rzędzie':
        ('styl', '.pilot-kompozytor__wnetrze > .dp-zbitka:last-of-type { flex-wrap: wrap !important; max-inline-size: 120px; }'),
    'kolumna mieści kompozytor':
        ('styl', '.pilot-obszar { grid-template-columns: 90px 90px !important; }'),
    'rozmiary pisma tylko ze skali':
        ('styl', '.dp-pusty-stan p { font-size: 19px !important; }'),
    'treść panelu przy górnej krawędzi':
        ('styl', '.pilot-tablice .pilot-strumien { margin-block-start: 220px; }'),
    'nic nie jest przycięte dołem okna':
        ('styl', '.pilot-kompozytor__wnetrze { position: fixed; inset-block-start: 190vh; }'),
    'kompozytory na wspólnej linii':
        ('styl', '#pilot-kolumna-b .pilot-kompozytor { padding-block-end: 60px; }'),
    'pusty stan tak samo w obu kolumnach':
        ('styl', '#pilot-kolumna-b .dp-pusty-stan { margin-block-end: 40px; }'),
}

async def przygotuj(pg):
    await pg.goto('http://127.0.0.1:8612/index.html', wait_until='domcontentloaded')
    await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
    await pg.wait_for_timeout(350)
    try:
        await pg.click('#pilot-nowa-karta'); await pg.wait_for_timeout(120)
        await pg.click('#pilot-duo'); await pg.wait_for_timeout(200)
        await pg.click('.pilot-menu .dp-przycisk'); await pg.wait_for_timeout(300)
        await pg.click('#pilot-tablice-przelacz'); await pg.wait_for_timeout(300)
        await pg.click('.pilot-kompozytor__wnetrze .dp-znacznik'); await pg.wait_for_timeout(300)
    except Exception:
        pass

async def main():
    nazwy = [n for n, _ in brama.WARUNKI]
    bezProby = [n for n in nazwy if n not in PROBY]
    nieReaguja = []

    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for nazwa, test in brama.WARUNKI:
            if nazwa not in PROBY:
                continue
            rodzaj, tresc = PROBY[nazwa]
            c = await b.new_context(viewport={'width': 1440, 'height': 900})
            c.set_default_timeout(4000)
            pg = await c.new_page()
            await przygotuj(pg)
            if rodzaj == 'styl':
                await pg.add_style_tag(content=tresc)
            else:
                await pg.evaluate(tresc)
            await pg.wait_for_timeout(350)
            wynik = await pg.evaluate(brama.BADANIE)
            zareagowala = not test(wynik)
            print(f"  {'ŁAPIE     ' if zareagowala else 'NIE ŁAPIE '} {nazwa}")
            if not zareagowala:
                nieReaguja.append(nazwa)
            await c.close()
        await b.close()

    print()
    if bezProby:
        print('bez próby (do dopisania):', ', '.join(bezProby))
    if nieReaguja:
        print('REGUŁY, KTÓRE NIE ZAREAGOWAŁY:', ', '.join(nieReaguja))
    else:
        print(f'KAŻDA Z {len(PROBY)} REGUŁ ZADZIAŁAŁA NA SWOIM PRZYPADKU')
    sys.exit(1 if nieReaguja else 0)

asyncio.run(main())
