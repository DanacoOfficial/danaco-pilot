# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Moduł czyta te pola zdarzeń, które zaplecze naprawdę wysyła.

Najgroźniejsza klasa wad w tym module: nazwy pól ustalone „z głowy". Nie
powodują wyjątku — pole po prostu jest `undefined`, a Operator widzi pustkę.
Znalezione tak cztery naraz:

  wejscie  parsowany jako JSON, a bywa gotowym napisem  → puste pudełko
  wynik    zamiast `skrot`                              → wyniki niewidoczne
  tresc    zamiast `tekst`                              → PUSTA ODPOWIEDŹ
  doklejanie po `autor === 'pilot'`                     → tekst w pudełku narzędzia

Pola i nazwy zdarzeń wg `hub_eadmin.py` oraz `_eadmin_strumien.py`.
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

ADRES = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8612/index.html'
BLEDY = []

POLECENIE = 'ls -la /danaco-server/danaco-projects/danaco-pilot/skrypty-audytu'
WYNIK = 'plik-001.txt  137 B\nplik-002.txt  274 B'

ZDARZENIA = [
    ('text', {'tekst': 'Sprawdzę zawartość katalogu.\n'}),
    # `wejscie` jako gotowy napis — tak robi `hub_eadmin.py` (`-> str`).
    ('narzedzie', {'nazwa': 'Bash', 'wejscie': POLECENIE, 'id_wywolania': 'w1'}),
    ('wynik_narzedzia', {'skrot': WYNIK, 'blad': False, 'id_wywolania': 'w1'}),
    # `wejscie` jako obiekt — tak robi `_eadmin_strumien.py`.
    ('narzedzie', {'nazwa': 'Read', 'wejscie': {'file_path': 'przebudowa-modulu/css/modul.css'},
                   'id_wywolania': 'w2'}),
    ('wynik_narzedzia', {'skrot': 'Nie znaleziono pliku.', 'blad': True,
                         'id_wywolania': 'w2'}),
    # Narzędzie BEZ wyniku, a zaraz po nim tekst: tylko ten układ ujawnia
    # doklejanie odpowiedzi do wpisu narzędzia (oba mają `autor: 'pilot'`).
    ('narzedzie', {'nazwa': 'Glob', 'wejscie': '*.css', 'id_wywolania': 'w3'}),
    ('text', {'tekst': 'W katalogu jest **39 plików**.\n'}),
]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 1440, 'height': 1000},
                                extra_http_headers={'X-Danaco-Service': '1'})
        pg = await c.new_page(); pg.set_default_timeout(8000)
        pg.on('pageerror', lambda e: BLEDY.append(f'wyjątek strony: {str(e)[:90]}'))

        async def czat(t):
            await t.fulfill(status=200, content_type='application/json',
                            body=json.dumps({'ok': True, 'id_biegu': 'p'}))

        async def st(t):
            tresc = ''.join(f"event: {n}\ndata: {json.dumps(d, ensure_ascii=False)}\n\n"
                            for n, d in ZDARZENIA)
            await t.fulfill(status=200, content_type='text/event-stream',
                            body=tresc + 'event: koniec\ndata: {}\n\n')

        await pg.route('**/api/eadmin/czat', czat)
        await pg.route('**/api/eadmin/strumien*', st)
        await pg.goto(ADRES, wait_until='domcontentloaded')
        await pg.wait_for_selector('.pilot-kompozytor__wnetrze')
        await pg.locator('.pilot-kompozytor__wnetrze .dp-pole').first.fill('próba pól')
        await pg.locator('button', has_text='Wyślij').first.click()
        await pg.wait_for_timeout(1600)

        w = await pg.evaluate("""() => {
            const tech = [...document.querySelectorAll('.dp-wypowiedz--techniczna')];
            const zwykle = [...document.querySelectorAll('[data-autor="pilot"]')]
                .filter(e => !e.classList.contains('dp-wypowiedz--techniczna'));
            return {
                technicznych: tech.length,
                pusteTechniczne: tech.filter(e => {
                    const autor = e.querySelector('.dp-wypowiedz__autor');
                    const reszta = e.textContent.replace(autor ? autor.textContent : '', '');
                    return reszta.trim().length === 0;
                }).length,
                tekstTechnicznych: tech.map(e => e.textContent),
                zwyklych: zwykle.length,
                tekstZwyklych: zwykle.map(e => e.textContent),
                pogrubien: zwykle.reduce((n, e) => n + e.querySelectorAll('b').length, 0),
            };
        }""")
        print('  ', {k: v for k, v in w.items() if not k.startswith('tekst')})

        if w['technicznych'] != 5:
            BLEDY.append(f"oczekiwano 5 wpisów technicznych, jest {w['technicznych']}")
        if w['pusteTechniczne']:
            BLEDY.append(f"{w['pusteTechniczne']} pudełek narzędzia bez treści "
                         f"(pole odczytane z niewłaściwej nazwy)")
        polaczone = ' '.join(w['tekstTechnicznych'])
        if POLECENIE not in polaczone:
            BLEDY.append('polecenie narzędzia niewidoczne (pole `wejscie` jako napis)')
        if 'przebudowa-modulu/css/modul.css' not in polaczone:
            BLEDY.append('ścieżka narzędzia niewidoczna (pole `wejscie` jako obiekt)')
        if 'plik-001.txt' not in polaczone:
            BLEDY.append('wynik narzędzia niewidoczny (pole `skrot`)')
        if 'Nie znaleziono pliku.' not in polaczone:
            BLEDY.append('błąd narzędzia niewidoczny')

        zwykly = ' '.join(w['tekstZwyklych'])
        if 'Sprawdzę zawartość katalogu.' not in zwykly:
            BLEDY.append('treść odpowiedzi niewidoczna (pole `tekst`)')
        if '39 plików' not in zwykly:
            BLEDY.append('druga wypowiedź niewidoczna')
        if any('39 plików' in t for t in w['tekstTechnicznych']):
            BLEDY.append('odpowiedź wpadła DO ŚRODKA pudełka narzędzia')
        if w['pogrubien'] < 1:
            BLEDY.append('odpowiedź niesformatowana')

        await b.close()

asyncio.run(main())
if BLEDY:
    print('PRÓBA NIEUDANA')
    for x in BLEDY: print('  -', x)
    sys.exit(1)
print('PRÓBA UDANA')
