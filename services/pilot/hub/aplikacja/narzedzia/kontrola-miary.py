#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Pomiar długości wiersza tekstu ciągłego (ustalenie I-10).

Optimum czytelności to 45–75 znaków. Narzędzie znajduje elementy niosące
tekst ciągły, liczy przybliżoną liczbę znaków w wierszu ze średniej szerokości
znaku w danym kroju i wypisuje te, które wychodzą poza 75.

Pomiar podaje też, ILE bloków tekstu obejrzał w każdym widoku — i to jest
tu równie ważne, co lista przekroczeń. Widok, który przy pomiarze jeszcze
nie zdążył się wypełnić, nie ma bloków do zbadania i wychodzi z niego czyste
zero, nieodróżnialne od zera zasłużonego. Tak właśnie powstał wynik „0
bloków" z 9 września: część widoków była pusta w chwili pomiaru, a po
przyspieszeniu startu aplikacji ten sam pomiar pokazał dziesięć przekroczeń,
z których osiem stało w kodzie od początku. Widok bez ani jednego zbadanego
bloku jest odtąd zgłaszany jako pomiar niewiarygodny, nie jako wynik dobry.

Użycie:  python3 narzedzia/kontrola-miary.py [port]
"""
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18822
WIDOKI = serwer_podgladu.WIDOKI_GLOBALNE


POMIAR = r"""() => {
  const kanwa = document.createElement('canvas').getContext('2d');
  const wynik = [];
  let zbadane = 0;
  document.querySelectorAll('p, li, td, div, span, h1, h2, h3').forEach(el => {
    if (el.offsetParent === null) return;
    const wlasny = Array.from(el.childNodes)
      .filter(n => n.nodeType === 3)
      .map(n => n.textContent.trim())
      .join(' ');
    const dlugosc = wlasny.replace(/\s+/g, ' ').trim().length;
    if (dlugosc < 60) return;
    // Reguła 45–75 znaków dotyczy tekstu ciągłego, nie danych w tabeli:
    // komórka niesie wartość, a nie akapit do przeczytania. Komórkę bierzemy
    // pod uwagę dopiero wtedy, gdy naprawdę mieści akapit.
    if (/^(TD|TH)$/.test(el.tagName) && dlugosc < 200) return;
    const st = getComputedStyle(el);
    // Reguła 45–75 znaków bierze się z powrotu wzroku do początku
    // następnego wiersza. Element, który z definicji nie zawija
    // (white-space: nowrap albo pre, zwykle z wielokropkiem), ma jeden
    // wiersz i żadnego powrotu — miara go nie dotyczy. Sufit szerokości
    // nie zawinąłby go zresztą, tylko uciął treść wcześniej.
    if (/^(nowrap|pre)$/.test(st.whiteSpace)) return;
    zbadane++;
    kanwa.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    // Szerokość „0" jest większa od przeciętnej litery, więc dzielenie przez
    // nią zaniża liczbę znaków. Mierzymy średnią na rzeczywistej treści.
    const probkaSzer = kanwa.measureText(wlasny.slice(0, 200)).width;
    const znak = probkaSzer > 0
      ? probkaSzer / Math.min(wlasny.length, 200)
      : (kanwa.measureText('0').width || 8);
    const szer = el.getBoundingClientRect().width;
    const znakow = Math.round(szer / znak);
    if (znakow <= 75) return;
    const selektor = el.tagName.toLowerCase()
      + (el.id ? '#' + el.id : '')
      + (el.className && typeof el.className === 'string'
         ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
    wynik.push({selektor, znakow, szer: Math.round(szer),
                probka: wlasny.slice(0, 60)});
  });
  return {zbadane, przekroczenia: wynik};
}"""


def main() -> int:
    serwer_podgladu.uruchom(BAZA, PORT)

    from playwright.sync_api import sync_playwright

    zebrane = {}
    obejrzane = {}
    with sync_playwright() as p:
        br = p.chromium.launch()
        strona = br.new_page(viewport={'width': 1600, 'height': 1000})
        strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=90000)
        strona.wait_for_timeout(1500)
        for widok in WIDOKI:
            strona.evaluate("(w) => { if (typeof goTab === 'function') goTab(w); }", widok)
            strona.wait_for_timeout(900)
            pomiar = strona.evaluate(POMIAR)
            obejrzane[widok] = pomiar['zbadane']
            for poz in pomiar['przekroczenia']:
                # Selektor sam w sobie nie jest kluczem: goły `div` powtarza
                # się w wielu widokach, a w jednym widoku bywa ich kilka —
                # przy kluczu z samego selektora jeden wpis przykrywał resztę
                # i lista przekroczeń rosła po każdej poprawce zamiast maleć.
                klucz = (widok, poz['selektor'], poz['probka'][:40])
                if klucz not in zebrane or poz['znakow'] > zebrane[klucz]['znakow']:
                    poz['widok'] = widok
                    zebrane[klucz] = poz
        br.close()

    puste = [w for w, ile in obejrzane.items() if ile == 0]
    print(f'zbadanych bloków tekstu: {sum(obejrzane.values())} '
          f'w {len(obejrzane)} widokach')
    if puste:
        print(f'✗ widoki bez ani jednego bloku do zbadania — pomiar niewiarygodny: '
              f'{", ".join(puste)}')

    if not zebrane:
        print('brak bloków tekstu powyżej 75 znaków w wierszu')
        return 1 if puste else 0
    print(f'bloków powyżej 75 znaków w wierszu: {len(zebrane)}')
    for poz in sorted(zebrane.values(), key=lambda x: -x['znakow']):
        print(f"  {poz['znakow']:4d} zn. ({poz['szer']:5d} px)  {poz['widok']:11s} "
              f"{poz['selektor'][:52]:52s} „{poz['probka'][:44]}…")
    return 1


if __name__ == '__main__':
    sys.exit(main())
