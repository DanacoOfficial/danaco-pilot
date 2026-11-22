# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Panel zadań: ludzkie nazwy i uczciwa dostępność działań.

Dwie wady naraz:
  1. tytułem był surowy identyfikator biegu („eadm-mtiznsev-g0po07"), choć
     zaplecze podaje model, czas, stan, tury, koszt i liczbę zmienionych
     plików — wszystko to ginęło;
  2. „Cofnij zmiany" oferowane przy KAŻDYM biegu, mimo że zaplecze zwraca
     `mozna_cofnac` i dla 89 ze 100 biegów odmawia. Przycisk kończący się
     komunikatem o odmowie uczy Operatora, że panel kłamie.
"""
import asyncio, json, sys, urllib.request
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BAZA = ADRES.rsplit('/', 1)[0]
BLEDY = []

def z_zaplecza():
    zad = urllib.request.Request(f'{BAZA}/api/eadmin/zadania',
                                 headers={'X-Danaco-Service': '1'})
    with urllib.request.urlopen(zad, timeout=10) as o:
        d = json.load(o)
    lista = d if isinstance(d, list) else (d.get('zadania') or [])
    return sum(1 for x in lista if x.get('mozna_cofnac') is False), len(lista)

async def main():
    nie_do_cofniecia, wszystkich = z_zaplecza()
    print(f'   zaplecze: {nie_do_cofniecia} z {wszystkich} biegów nie do cofnięcia')

    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 1000},
                                extra_http_headers={'X-Danaco-Service': '1'})
        pg = await c.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: BLEDY.append(f'wyjątek strony: {str(e)[:90]}'))
        await pg.goto(ADRES, wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg.locator('#pilot-przeglad').click(); await pg.wait_for_timeout(350)
        await pg.locator('[role="menuitem"]', has_text='Zadania').first.click()
        await pg.wait_for_timeout(1400)

        w = await pg.evaluate("""() => {
            const karty = [...document.querySelectorAll('.pilot-panel-lista .dp-karta')];
            const cofnij = karty.map(k => [...k.querySelectorAll('button')]
                .find(b => b.textContent.trim() === 'Cofnij zmiany')).filter(Boolean);
            return {
                kart: karty.length,
                tytuly: karty.slice(0, 20).map(k =>
                    (k.querySelector('.dp-karta__tytul')?.textContent ?? '').trim()),
                opisy: karty.slice(0, 5).map(k => k.querySelector('small')?.textContent ?? ''),
                cofnij: cofnij.length,
                wylaczonych: cofnij.filter(b => b.disabled).length,
                czerwoneWylaczone: cofnij.filter(b =>
                    b.disabled && b.className.includes('niebezpieczny')).length,
                bezPodpowiedzi: cofnij.filter(b => b.disabled && !b.title).length,
            };
        }""")
        print('  ', {k: v for k, v in w.items() if k not in ('tytuly', 'opisy')})

        if w['kart'] == 0:
            BLEDY.append('panel zadań pusty — nie ma czego sprawdzić')
        else:
            surowe = [t for t in w['tytuly'] if t and ' ' not in t]
            if surowe:
                BLEDY.append(f'surowy identyfikator jako nazwa: {surowe[0]}')
            if not any('·' in o and any(c.isdigit() for c in o) for o in w['opisy']):
                BLEDY.append('opis biegu bez czasu i szczegółów z zaplecza')
            if w['wylaczonych'] != nie_do_cofniecia:
                BLEDY.append(f"wyłączonych działań {w['wylaczonych']}, "
                             f'a zaplecze odmówi {nie_do_cofniecia}')
            if w['czerwoneWylaczone']:
                BLEDY.append(f"{w['czerwoneWylaczone']} niedostępnych działań nadal "
                             'w wariancie „niebezpieczny"')
            if w['bezPodpowiedzi']:
                BLEDY.append(f"{w['bezPodpowiedzi']} wyłączonych działań bez wyjaśnienia")

        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
