#!/usr/bin/env python3
"""Pomiar długości wiersza tekstu ciągłego (ustalenie I-10).

Optimum czytelności to 45–75 znaków. Narzędzie znajduje elementy niosące
tekst ciągły, liczy przybliżoną liczbę znaków w wierszu z szerokości i miary
znaku „0" w danym kroju, i wypisuje te, które wychodzą poza 75.

Użycie:  python3 narzedzia/kontrola-miary.py [port]
"""
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18822
WIDOKI = ['pulpit', 'sprawy', 'wokanda', 'terminy', 'ustawienia']


POMIAR = r"""() => {
  const kanwa = document.createElement('canvas').getContext('2d');
  const wynik = [];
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
  return wynik;
}"""


def main() -> int:
    serwer_podgladu.uruchom(BAZA, PORT)

    from playwright.sync_api import sync_playwright

    zebrane = {}
    with sync_playwright() as p:
        br = p.chromium.launch()
        strona = br.new_page(viewport={'width': 1600, 'height': 1000})
        strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=90000)
        strona.wait_for_timeout(1500)
        for widok in WIDOKI:
            strona.evaluate("(w) => { if (typeof goTab === 'function') goTab(w); }", widok)
            strona.wait_for_timeout(900)
            for poz in strona.evaluate(POMIAR):
                klucz = poz['selektor']
                if klucz not in zebrane or poz['znakow'] > zebrane[klucz]['znakow']:
                    poz['widok'] = widok
                    zebrane[klucz] = poz
        br.close()

    if not zebrane:
        print('brak bloków tekstu powyżej 75 znaków w wierszu')
        return 0
    print(f'bloków powyżej 75 znaków w wierszu: {len(zebrane)}')
    for poz in sorted(zebrane.values(), key=lambda x: -x['znakow']):
        print(f"  {poz['znakow']:4d} zn. ({poz['szer']:5d} px)  {poz['widok']:11s} "
              f"{poz['selektor'][:52]:52s} „{poz['probka'][:44]}…")
    return 1


if __name__ == '__main__':
    sys.exit(main())
