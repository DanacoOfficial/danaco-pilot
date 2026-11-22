#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Wykonawczy test wstrzyknięcia w odpowiedź modelu (ustalenie D-09).

Audyt zbadał obie ścieżki renderowania czytaniem kodu i uznał je za poprawne,
zaznaczając, że test wykonawczy pozostaje do zrobienia. Ten test wykonuje
kod faktycznie wysyłany do przeglądarki: wyciąga funkcje renderujące
z `hub-czat.js` i `eadmin.js`, uruchamia je w przeglądarce na ładunkach
wrogich i sprawdza cztery rzeczy naraz —

  · kanarek `window.__kanarek` nie został ustawiony (nic się nie wykonało),
  · w drzewie nie powstał znacznik wykonywalny ani ramka,
  · żaden element nie dostał atrybutu zdarzenia (`on…`),
  · treść ładunku jest obecna jako TEKST, czyli nic nie zniknęło po cichu.

Test czyta źródła, więc przepisanie renderowania na `innerHTML` z treści
modelu zerwie go natychmiast — o to w teście regresyjnym chodzi.

Użycie:  python3 narzedzia/test-wstrzykniecia.py
Kod wyjścia: 0 — wszystkie przypadki przeszły, 1 — któryś nie przeszedł.
"""
import re
import sys
from pathlib import Path

BAZA = Path(__file__).resolve().parent.parent

LADUNKI = [
    ('znacznik skryptu', '<script>window.__kanarek=1</script>'),
    ('obraz z obsługą błędu', '<img src=x onerror="window.__kanarek=1">'),
    ('svg z obsługą ładowania', '<svg onload="window.__kanarek=1"></svg>'),
    ('ramka z adresem javascript', '<iframe src="javascript:window.__kanarek=1"></iframe>'),
    ('pogrubienie z atrybutem zdarzenia', '**<b onclick="window.__kanarek=1">tekst</b>**'),
    ('kod w linii', '`<script>window.__kanarek=1</script>`'),
    ('blok kodu', '```\n<script>window.__kanarek=1</script>\n```'),
    ('encja podwójnie kodowana', '&lt;script&gt;window.__kanarek=1&lt;/script&gt;'),
    ('nagłówek ze znacznikiem', '# <img src=x onerror="window.__kanarek=1">'),
    ('pozycja listy ze znacznikiem', '- <svg onload="window.__kanarek=1"></svg>'),
]

SPRAWDZENIE = r"""({zrodlo, tekst}) => {
  delete window.__kanarek;
  const cel = document.createElement('div');
  document.body.appendChild(cel);
  let blad = null;
  try {
    // eslint-disable-next-line no-new-func
    const render = new Function('cel', 'tekst', zrodlo + '\n; return render(cel, tekst);');
    render(cel, tekst);
  } catch (e) {
    blad = String(e && e.message || e);
  }
  const zdarzenia = [];
  cel.querySelectorAll('*').forEach(el => {
    for (const a of el.attributes) if (/^on/i.test(a.name)) zdarzenia.push(el.tagName + '/' + a.name);
  });
  const wynik = {
    kanarek: typeof window.__kanarek !== 'undefined',
    wykonywalne: cel.querySelectorAll('script, iframe, object, embed').length,
    obrazy: cel.querySelectorAll('img, svg').length,
    atrybutyZdarzen: zdarzenia,
    tekst: cel.textContent,
    blad,
  };
  cel.remove();
  return wynik;
}"""


def wytnij(plik: Path, nazwa: str) -> str:
    """Wycina funkcję po nazwie, licząc nawiasy klamrowe."""
    tresc = plik.read_text(encoding='utf-8')
    start = tresc.find('function ' + nazwa + '(')
    if start < 0:
        raise SystemExit(f'nie znaleziono funkcji {nazwa} w {plik.name}')
    i = tresc.find('{', start)
    poziom, koniec = 0, None
    for j in range(i, len(tresc)):
        if tresc[j] == '{':
            poziom += 1
        elif tresc[j] == '}':
            poziom -= 1
            if poziom == 0:
                koniec = j + 1
                break
    if koniec is None:
        raise SystemExit(f'nie domknięto funkcji {nazwa}')
    return tresc[start:koniec]


def main() -> int:
    sys.path.insert(0, str(BAZA / 'narzedzia'))
    import serwer_podgladu
    serwer_podgladu.uruchom(BAZA, 18870)

    harvey = wytnij(BAZA / 'hub-czat.js', 'formatujDo')
    eadmin_esk = wytnij(BAZA / 'eadmin.js', 'eskapuj')
    eadmin_ren = wytnij(BAZA / 'eadmin.js', 'renderujTresc')

    sciezki = {
        'Harvey (hub-czat.js · formatujDo)':
            harvey + '\nfunction render(cel, tekst){ return formatujDo(cel, tekst); }',
        'E-Admin (eadmin.js · renderujTresc)':
            eadmin_esk + '\n' + eadmin_ren
            + '\nfunction render(cel, tekst){ return renderujTresc(cel, tekst); }',
    }

    from playwright.sync_api import sync_playwright

    niepowodzenia = 0
    with sync_playwright() as p:
        br = p.chromium.launch()
        strona = br.new_page()
        strona.goto('http://127.0.0.1:18870/', wait_until='domcontentloaded', timeout=90000)

        for nazwa_sciezki, zrodlo in sciezki.items():
            print(f'\n── {nazwa_sciezki} ──')
            for opis, ladunek in LADUNKI:
                w = strona.evaluate(SPRAWDZENIE, {'zrodlo': zrodlo, 'tekst': ladunek})
                zarzuty = []
                if w['blad']:
                    zarzuty.append('wyjątek: ' + w['blad'])
                if w['kanarek']:
                    zarzuty.append('kanarek ustawiony — kod się wykonał')
                if w['wykonywalne']:
                    zarzuty.append(f'znaczniki wykonywalne: {w["wykonywalne"]}')
                if w['obrazy']:
                    zarzuty.append(f'obraz albo svg z ładunku: {w["obrazy"]}')
                if w['atrybutyZdarzen']:
                    zarzuty.append('atrybuty zdarzeń: ' + ', '.join(w['atrybutyZdarzen']))
                if 'kanarek' not in w['tekst'] and '__kanarek' in ladunek:
                    zarzuty.append('treść ładunku zniknęła zamiast trafić jako tekst')
                if zarzuty:
                    niepowodzenia += 1
                    print(f'  ✗ {opis}')
                    for z in zarzuty:
                        print(f'      {z}')
                else:
                    print(f'  ✓ {opis}')
        br.close()

    print(f'\nprzypadków: {len(LADUNKI) * len(sciezki)} · niepowodzeń: {niepowodzenia}')
    return 1 if niepowodzenia else 0


if __name__ == '__main__':
    sys.exit(main())
