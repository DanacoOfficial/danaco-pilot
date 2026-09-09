#!/usr/bin/env python3
"""Zrzuty kontrolne warstwy Hub — porównanie przed zmianą i po zmianie.

Serwuje katalog roboczy na wolnym porcie (instancja produkcyjna nietknięta),
otwiera powłokę Huba w obu motywach i zapisuje zrzuty wskazanych widoków
wraz z wartościami tokenów zmierzonymi w przeglądarce.

Użycie:  python3 narzedzia/zrzuty-kontrolne.py <etykieta> [port]
Wynik:   _zrzuty-kontrolne/<etykieta>/<widok>-<motyw>.png oraz tokeny.json
"""
import http.server
import json
import os
import socketserver
import sys
import threading
from pathlib import Path

# Katalog serwowany. Zmienna DANACO_ZRZUTY_KORZEN pozwala wskazać kopię
# roboczą Gita ze stanem sprzed zmiany — dane runtime (vault.json) dociągane
# są wtedy z katalogu produkcyjnego, bo do repozytorium nie należą.
DOM = Path(__file__).resolve().parent.parent
BAZA = Path(os.environ.get('DANACO_ZRZUTY_KORZEN', DOM))
ETYKIETA = sys.argv[1] if len(sys.argv) > 1 else 'biezacy'
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 18812
WYNIK = DOM / '_zrzuty-kontrolne' / ETYKIETA

# Przełącznikiem widoku jest globalna funkcja goTab(nazwa) — klikanie
# w pasek boczny rozwija grupy zamiast zmieniać widok.
WIDOKI = ['pulpit', 'sprawy', 'wokanda', 'terminy', 'akta',
          'biblioteka', 'skaner', 'ustawienia']

TOKENY = ['--bg', '--surface', '--card', '--sidebar-bg', '--border', '--border-subtle',
          '--hover', '--text', '--text-2', '--text-3', '--text-4', '--text-inv',
          '--gold', '--gold-dark', '--gold-ghost', '--gold-light',
          '--forest', '--forest-2', '--forest-light',
          '--plat-700', '--plat-500', '--plat-300', '--plat-100',
          '--green', '--red', '--amber', '--steel', '--purple', '--blue',
          '--sh-1', '--sh-2', '--sh-3', '--sh-card-hover', '--sh-sidebar', '--sh-gold',
          '--ff', '--ff-s', '--ff-m', '--ease', '--ease-out',
          '--r-sm', '--r-md', '--r-lg', '--bshadow', '--bshadow-lift',
          '--dp-r-karta', '--dp-r-kolo', '--dp-r-kontrolka', '--dp-r-lg',
          '--dp-r-mikro', '--dp-r-okno', '--dp-tlo',
          '--bg-1', '--bg-2', '--border-strong', '--card-bg', '--error',
          '--green-ghost', '--line', '--r-s', '--red-ghost', '--success',
          '--text-ghost', '--warn', '--warning',
          '--dn-warstwa-okno', '--dn-warstwa-dymek']


class Obsluga(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(BAZA), **kw)

    def translate_path(self, path):
        czysty = path.split('?')[0].split('#')[0]
        if czysty == '/':
            return str(BAZA / 'DanacoHub.redesign.html')
        if czysty == '/favicon.ico':
            return str(BAZA / 'assets' / 'favicon.ico')
        sciezka = super().translate_path(path)
        if not Path(sciezka).exists():
            zapas = DOM / Path(sciezka).relative_to(BAZA.resolve())
            if zapas.exists():
                return str(zapas)
        return sciezka

    def log_message(self, *a):
        pass


def main() -> None:
    WYNIK.mkdir(parents=True, exist_ok=True)
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    serwer = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), Obsluga)
    threading.Thread(target=serwer.serve_forever, daemon=True).start()

    from playwright.sync_api import sync_playwright

    raport = {}
    with sync_playwright() as p:
        br = p.chromium.launch()
        for motyw in ('light', 'dark'):
            strona = br.new_page(viewport={'width': 1600, 'height': 1000})
            strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=90000)
            strona.evaluate("(m) => document.documentElement.setAttribute('data-theme', m)", motyw)
            strona.wait_for_timeout(2000)

            raport[motyw] = strona.evaluate("""(lista) => {
                const st = getComputedStyle(document.documentElement);
                const out = {};
                lista.forEach(t => out[t] = st.getPropertyValue(t).trim());
                return out;
            }""", TOKENY)

            for widok in WIDOKI:
                udalo = strona.evaluate(
                    "(w) => { if (typeof goTab !== 'function') return false;"
                    " goTab(w); return true; }", widok)
                if not udalo:
                    print(f'  [{motyw}] {widok}: brak funkcji goTab')
                strona.wait_for_timeout(1400)
                strona.screenshot(path=str(WYNIK / f'{widok}-{motyw}.png'))
            strona.close()
        br.close()

    (WYNIK / 'tokeny.json').write_text(json.dumps(raport, ensure_ascii=False, indent=2),
                                       encoding='utf-8')
    puste = {m: [t for t, v in d.items() if not v] for m, d in raport.items()}
    for m, lista in puste.items():
        print(f'{m}: tokenów bez wartości {len(lista)} → {", ".join(lista) or "brak"}')
    print(f'zrzuty i pomiar: {WYNIK}')


if __name__ == '__main__':
    main()
