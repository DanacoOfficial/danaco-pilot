#!/usr/bin/env python3
"""Pomiar długości wiersza tekstu ciągłego (ustalenie I-10).

Optimum czytelności to 45–75 znaków. Narzędzie znajduje elementy niosące
tekst ciągły, liczy przybliżoną liczbę znaków w wierszu z szerokości i miary
znaku „0" w danym kroju, i wypisuje te, które wychodzą poza 75.

Użycie:  python3 narzedzia/kontrola-miary.py [port]
"""
import http.server
import socketserver
import sys
import threading
from pathlib import Path

BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18822
WIDOKI = ['pulpit', 'sprawy', 'wokanda', 'terminy', 'ustawienia']


class Obsluga(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(BAZA), **kw)

    def translate_path(self, path):
        czysty = path.split('?')[0].split('#')[0]
        if czysty == '/':
            return str(BAZA / 'DanacoHub.redesign.html')
        if czysty == '/favicon.ico':
            return str(BAZA / 'assets' / 'favicon.ico')
        return super().translate_path(path)

    def log_message(self, *a):
        pass


POMIAR = """() => {
  const kanwa = document.createElement('canvas').getContext('2d');
  const wynik = [];
  document.querySelectorAll('p, li, td, div, span, h1, h2, h3').forEach(el => {
    if (el.offsetParent === null) return;
    const wlasny = Array.from(el.childNodes)
      .filter(n => n.nodeType === 3)
      .map(n => n.textContent.trim())
      .join(' ');
    if (wlasny.length < 60) return;
    const st = getComputedStyle(el);
    kanwa.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
    const znak = kanwa.measureText('0').width || 8;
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
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    serwer = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Obsluga)
    threading.Thread(target=serwer.serve_forever, daemon=True).start()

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
