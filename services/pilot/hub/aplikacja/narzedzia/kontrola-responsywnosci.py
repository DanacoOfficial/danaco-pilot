#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Pomiar zachowania układu przy trzech szerokościach (K-04, BUILD-05).

Dla każdej szerokości podaje szerokość przewijania wobec szerokości widoku,
liczbę elementów wychodzących poza widok i najgorsze z nich oraz rozmiar
najmniejszego celu dotykowego. Zrzuty trafiają do _zrzuty-kontrolne/.

Użycie:  python3 narzedzia/kontrola-responsywnosci.py <etykieta> [port]
"""
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
ETYKIETA = sys.argv[1] if len(sys.argv) > 1 else 'biezaca'
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 18860
WYNIK = BAZA / '_zrzuty-kontrolne' / f'responsywnosc-{ETYKIETA}'

SZEROKOSCI = [(390, 844, 'telefon'), (834, 1112, 'tablet'), (1600, 1000, 'biurko')]
# Sześć widoków zamiast wszystkich osiemnastu: pomiar idzie przy trzech
# szerokościach, więc pełny zestaw potroiłby czas. Wybór pada na te, które
# niosą najcięższe układy — siatkę kart, tabelę portfelową, kalendarz,
# repozytorium, formularze i edytor dwukolumnowy.
WIDOKI = ['pulpit', 'sprawy', 'wokanda', 'terminy', 'akta', 'edytor-pism']

BADANIE = r"""() => {
  const de = document.documentElement;
  const widok = de.clientWidth;
  const poza = [];

  // Element szerszy od widoku nie rozpycha strony, jeżeli któryś z jego
  // przodków go przycina albo przewija. Panel rozmowy jest zwinięty do zera
  // z overflow:hidden — jego zawartość ma współrzędne daleko poza ekranem,
  // ale na ekran nie wychodzi i nie jest usterką układu.
  const przyciety = (el) => {
    let rodzic = el.parentElement;
    const wlasna = el.getBoundingClientRect();
    while (rodzic && rodzic !== document.documentElement) {
      const st = getComputedStyle(rodzic);
      const chowa = /hidden|clip|auto|scroll/.test(st.overflowX)
                 || /hidden|clip|auto|scroll/.test(st.overflow);
      if (chowa) {
        const p = rodzic.getBoundingClientRect();
        if (wlasna.right > p.right + 1 || wlasna.left < p.left - 1) return true;
      }
      rodzic = rodzic.parentElement;
    }
    return false;
  };

  document.querySelectorAll('*').forEach(el => {
    if (el.offsetParent === null && el !== document.body) return;
    const p = el.getBoundingClientRect();
    if (p.width === 0 || p.height === 0) return;
    // Liczy się wyłącznie wyjście poza PRAWĄ krawędź: to ono rozpycha stronę.
    // Element odsunięty w lewo poza ekran to zaparkowana szuflada nawigacji
    // (transform: translateX(-100%)), czyli stan zamierzony.
    if (p.right > widok + 1 && !przyciety(el)) {
      poza.push({
        opis: el.tagName.toLowerCase()
          + (el.id ? '#' + el.id : '')
          + (typeof el.className === 'string' && el.className
             ? '.' + el.className.trim().split(/\s+/)[0] : ''),
        prawa: Math.round(p.right), lewa: Math.round(p.left),
        szer: Math.round(p.width),
      });
    }
  });
  poza.sort((a, b) => b.prawa - a.prawa);

  const cele = [];

  // WCAG 2.2 AA 2.5.8 dopuszcza cel mniejszy niż 24 px, jeżeli w promieniu
  // 24 px wokół jego środka nie ma INNEGO celu (wyjątek odstępu). Sprawdzamy
  // dokładnie to: cztery punkty w odległości 12 px od środka mają trafiać
  // w ten sam cel albo w treść, która celem nie jest. Sąsiedztwo zwykłego
  // tekstu jest w porządku; sąsiedztwo drugiego przycisku już nie.
  const CELE = 'button, a[href], input, select, textarea, [role="button"], [role="link"]';
  const dosc_odstepu = (el) => {
    const p = el.getBoundingClientRect();
    const sx = p.left + p.width / 2, sy = p.top + p.height / 2;
    const punkty = [[sx - 12, sy], [sx + 12, sy], [sx, sy - 12], [sx, sy + 12]];
    return punkty.every(([x, y]) => {
      if (x < 0 || y < 0 || x > widok || y > document.documentElement.clientHeight) return true;
      const trafiony = document.elementFromPoint(x, y);
      if (!trafiony) return true;
      if (trafiony === el || el.contains(trafiony) || trafiony.contains(el)) return true;
      const sasiad = trafiony.closest(CELE);
      return !sasiad || sasiad === el;
    });
  };

  document.querySelectorAll('button, a[href], input, select, [role="button"]').forEach(el => {
    if (el.offsetParent === null) return;
    const p = el.getBoundingClientRect();
    if (p.width === 0 || p.height === 0) return;
    if ((p.width < 24 || p.height < 24) && !dosc_odstepu(el)) {
      cele.push({opis: el.tagName.toLowerCase()
        + (el.id ? '#' + el.id : '')
        + (typeof el.className === 'string' && el.className
           ? '.' + el.className.trim().split(/\s+/)[0] : ''),
        szer: Math.round(p.width), wys: Math.round(p.height)});
    }
  });

  return {
    szerPrzewijania: de.scrollWidth, szerWidoku: widok,
    pozaWidokiem: poza.length, najgorsze: poza.slice(0, 6),
    celiPonizej24: cele.length, przykladyCeli: cele.slice(0, 4),
    wezly: document.getElementsByTagName('*').length,
  };
}"""


def main() -> int:
    WYNIK.mkdir(parents=True, exist_ok=True)
    serwer_podgladu.uruchom(BAZA, PORT)
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        br = p.chromium.launch()
        for szer, wys, nazwa in SZEROKOSCI:
            strona = br.new_page(viewport={'width': szer, 'height': wys},
                                 is_mobile=(szer < 500))
            strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=120000)
            strona.wait_for_timeout(2200)
            print(f'\n═══ {nazwa} ({szer}×{wys}) ═══')
            for widok in WIDOKI:
                strona.evaluate("(w) => { if (typeof goTab === 'function') goTab(w); }", widok)
                strona.wait_for_timeout(900)
                d = strona.evaluate(BADANIE)
                nadmiar = d['szerPrzewijania'] - d['szerWidoku']
                znak = '·' if nadmiar <= 1 else '!'
                print(f'  {znak} {widok:9s} przewijanie {d["szerPrzewijania"]:5d} px '
                      f'wobec {d["szerWidoku"]:5d} px (nadmiar {nadmiar:4d}) · '
                      f'poza widokiem {d["pozaWidokiem"]:4d} · '
                      f'cele <24 px: {d["celiPonizej24"]}')
                for n in d['najgorsze'][:3]:
                    print(f'        {n["opis"][:44]:44s} prawa {n["prawa"]:5d} szer {n["szer"]:4d}')
                for c in d['przykladyCeli'][:3]:
                    print(f'        cel {c["szer"]:3d}×{c["wys"]:3d} px  {c["opis"][:44]}')
                # Zrzut jest dodatkiem, nie pomiarem: awatar czatu animuje się
                # bez końca i potrafi zatrzymać zrzut na stabilizacji obrazu.
                # Przekroczenie czasu nie może przewrócić pomiaru, który
                # właśnie wyszedł czysto (tak samo jak w kontrola-warstw.py).
                try:
                    strona.screenshot(path=str(WYNIK / f'{nazwa}-{widok}.png'),
                                      animations='disabled', timeout=15000)
                except Exception as e:
                    print(f'        zrzut pominięty: {type(e).__name__}')
            strona.close()
        br.close()
    print(f'\nzrzuty: {WYNIK}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
