#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Pomiar struktury dokumentu i kolejności fokusa (paczka FUND-05).

Dla każdego widoku podaje liczbę nagłówków pierwszego stopnia i punktów
orientacyjnych, obecność łącza pomijającego nawigację, numer przystanku
Tab, na którym fokus wchodzi w treść główną, oraz liczbę pól bez etykiety.

Użycie:  python3 narzedzia/kontrola-struktury.py [port]
"""
import json
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18824
WIDOKI = serwer_podgladu.WIDOKI_GLOBALNE


BADANIE = """() => {
  // offsetParent nie wystarcza: element w poddrzewie z visibility:hidden
  // ma go nadal, a z kolejności Tab wypada. checkVisibility bierze pod uwagę
  // także visibility i content-visibility.
  const widoczny = (el) => el === document.body
    || (el.checkVisibility ? el.checkVisibility({checkVisibilityCSS: true})
                           : el.offsetParent !== null);
  const h1 = Array.from(document.querySelectorAll('h1'));
  const main = Array.from(document.querySelectorAll('main, [role="main"]'));
  const pola = Array.from(document.querySelectorAll('input, select, textarea'))
    .filter(widoczny);
  const bezEtykiety = pola.filter(el => {
    if (el.type === 'hidden') return false;
    if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return false;
    if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
    if (el.closest('label')) return false;
    if (el.title) return false;
    return true;
  });
  // tabIndex ujemny wyjmuje element z kolejności Tab, także wtedy, gdy jest
  // to przycisk. Bez tego warunku pomiar liczy pozycje, których klawisz Tab
  // nigdy nie odwiedza — na przykład wnętrze złożonej kontrolki nawigacji.
  const ogniskowalne = Array.from(document.querySelectorAll(
    'a[href], button, input, select, textarea, [tabindex]'))
    .filter(widoczny).filter(el => !el.disabled && el.tabIndex >= 0);
  const tresc = document.querySelector('main, [role="main"], #tresc, .content');
  let doTresci = -1;
  if (tresc) {
    for (let i = 0; i < ogniskowalne.length; i++) {
      if (tresc.contains(ogniskowalne[i])) { doTresci = i + 1; break; }
    }
  }
  const pomijajace = Array.from(document.querySelectorAll('a[href^="#"]'))
    .some(a => /pomi|przejdź do treści|skip/i.test(a.textContent || ''));
  return {
    h1: h1.length, h1widoczne: h1.filter(widoczny).length,
    main: main.length, mainWidoczne: main.filter(widoczny).length,
    naglowki: document.querySelectorAll('h1,h2,h3,h4,h5,h6').length,
    punkty: document.querySelectorAll(
      'header,nav,main,aside,footer,[role="banner"],[role="navigation"],'
      + '[role="main"],[role="complementary"],[role="contentinfo"]').length,
    pol: pola.length, polBezEtykiety: bezEtykiety.length,
    ogniskowalnych: ogniskowalne.length,
    tabDoTresci: doTresci,
    lacze_pomijajace: pomijajace,
    wezlyDOM: document.getElementsByTagName('*').length,
  };
}"""


def main() -> int:
    serwer_podgladu.uruchom(BAZA, PORT)

    from playwright.sync_api import sync_playwright

    wynik = {}
    with sync_playwright() as p:
        br = p.chromium.launch()
        strona = br.new_page(viewport={'width': 1600, 'height': 1000})
        strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=90000)
        strona.wait_for_timeout(1500)
        for widok in WIDOKI:
            strona.evaluate("(w) => { if (typeof goTab === 'function') goTab(w); }", widok)
            strona.wait_for_timeout(800)
            wynik[widok] = strona.evaluate(BADANIE)
        br.close()

    naglowek = (f'{"widok":12s} {"h1":>4s} {"h1w":>4s} {"main":>5s} {"pkt":>4s} '
                f'{"pól":>5s} {"bez et.":>8s} {"fokus":>6s} {"Tab→tr.":>8s} {"DOM":>7s}')
    print(naglowek)
    print('-' * len(naglowek))
    for widok, d in wynik.items():
        print(f'{widok:12s} {d["h1"]:4d} {d["h1widoczne"]:4d} {d["main"]:5d} '
              f'{d["punkty"]:4d} {d["pol"]:5d} {d["polBezEtykiety"]:8d} '
              f'{d["ogniskowalnych"]:6d} {d["tabDoTresci"]:8d} {d["wezlyDOM"]:7d}')
    print(f'\nłącze pomijające nawigację: '
          f'{"jest" if any(d["lacze_pomijajace"] for d in wynik.values()) else "BRAK"}')
    Path(BAZA / '_zrzuty-kontrolne').mkdir(exist_ok=True)
    (BAZA / '_zrzuty-kontrolne' / 'struktura.json').write_text(
        json.dumps(wynik, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0


if __name__ == '__main__':
    sys.exit(main())
