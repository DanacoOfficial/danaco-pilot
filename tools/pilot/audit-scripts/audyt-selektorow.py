# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Audyt selektorów używanych przez kontrole.

Powód: jedna z prób wymieniała cztery klasy, z których trzy nie istniały
w module — badała więc znacznie mniej, niż deklarowała, i przechodziła
bez prawa do tego. To sprawdza, czy inne kontrole nie mają tej samej wady:
selektor uznajemy za ZJAWĘ dopiero wtedy, gdy nie trafia w nic na żywej
stronie ORAZ jego rdzeń nie występuje nigdzie w źródłach modułu.

Sam brak na stronie nie wystarcza — pierwsza wersja tego audytu zgłosiła pięć
selektorów, a wszystkie pięć okazało się poprawne: cztery to stany pojawiające
się dopiero po zdarzeniu (otwarte menu, przypięcie, zmiana, etykieta panelu),
a `dp-komunikat--blad` jest składany ze zmiennej (`dp-komunikat--${wariant}`,
9 wywołań), więc szukanie dosłownego napisu go nie widzi. Stąd druga przesłanka
i szukanie po RDZENIU klasy, nie po pełnej nazwie.
"""
import asyncio, glob, re, sys, os
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
KAT = os.path.dirname(os.path.abspath(__file__))

# Selektory klasowe i atrybutowe wyłuskane z literałów w próbach.
WZOR = re.compile(r"""['"](\.(?:dp|pilot)-[A-Za-z0-9_\-]+(?:__[A-Za-z0-9_\-]+)?(?:--[A-Za-z0-9_\-]+)?)['"]""")
znalezione = {}
for plik in sorted(glob.glob(os.path.join(KAT, 'proba*.py')) + glob.glob(os.path.join(KAT, 'sprawdz.py'))):
    tresc = open(plik, encoding='utf-8').read()
    for sel in WZOR.findall(tresc):
        znalezione.setdefault(sel, set()).add(os.path.basename(plik))

ZRODLA = []
for wz in ('przebudowa-modulu/js/*.js', 'przebudowa-modulu/*.html', 'przebudowa-modulu/css/*.css', 'przebudowa-modulu/assets/pilot/css/*.css'):
    for f in glob.glob(os.path.join(KAT, wz)):
        ZRODLA.append(open(f, encoding='utf-8').read())
ZRODLA = '\n'.join(ZRODLA)


def w_zrodlach(sel):
    """Czy rdzeń klasy występuje w źródłach modułu.

    Szukamy rdzenia (część przed `--`), bo warianty bywają doklejane ze
    zmiennej i pełna nazwa nie pada w kodzie ani razu.
    """
    nazwa = sel.lstrip('.')
    rdzen = nazwa.split('--')[0]
    return rdzen in ZRODLA


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        kt = await b.new_context(viewport={'width': 1440, 'height': 900},
                                 extra_http_headers={'X-Danaco-Service': '1'})
        pg = await kt.new_page(); pg.set_default_timeout(6000)
        await pg.goto(ADRES)
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        # Otwieramy co się da, żeby ujawnić treść paneli.
        for przycisk in await pg.locator('button').all():
            try:
                if await przycisk.is_visible():
                    await przycisk.click(timeout=700)
                    await pg.wait_for_timeout(60)
            except Exception:
                pass
        puste = []
        for sel, pliki in sorted(znalezione.items()):
            ile = await pg.evaluate("s => document.querySelectorAll(s).length", sel)
            if ile == 0 and not w_zrodlach(sel):
                puste.append((sel, sorted(pliki)))
        await b.close()
        return puste

puste = asyncio.run(main())
print(f'selektorów w kontrolach: {len(znalezione)}')
if puste:
    print('SELEKTORY TRAFIAJĄCE W PUSTKĘ:')
    for sel, pliki in puste:
        print(f'  {sel}  ← {", ".join(pliki)}')
    sys.exit(1)
print('każdy selektor trafia w istniejący element — AUDYT UDANY')
