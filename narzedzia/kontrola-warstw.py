#!/usr/bin/env python3
"""Kontrola trzech powłok naraz — czy każda się otwiera i czym renderuje.

Warstwa Hub ma osiem narzędzi pomiarowych; E-Admin i terminal nie mają
żadnego, a zmiany w tokenach i skalach dotykają wszystkich trzech. Ten
skrypt sprawdza rzecz podstawową: czy powłoka wstaje, ile ma treści,
jakimi barwami maluje tło i tekst, czy nie brakuje jej pliku z własnego
katalogu — oraz czy nazwy z granicy modułów naprawdę stanęły na `window`.

To ostatnie nie jest ozdobą. Brak pliku widać po 404; brak NAZWY nie widać
wcale, bo wszystkie wywołania w bazie są strzeżone (`window.X && window.X(…)`)
i po cichu nic nie robią. Powłoka wygląda wtedy na sprawną, a przestaje
działać jedna funkcja.

Żądania do /api/* kończą się tu błędem i tak ma być — serwer podglądu
podaje pliki, nie obsługuje zapleczna.

Użycie:  python3 narzedzia/kontrola-warstw.py [port]
"""
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18890
WYNIK = BAZA / '_zrzuty-kontrolne' / 'warstwy'

# Nazwy, które MUSZĄ stać na `window` w danej powłoce po jej wstaniu.
# Hub ładuje oba wyniki budowy, E-Admin tylko część wspólną, terminal żadnego.
# `__danacoData` jest na liście E-Admina, bo hub-czat.js woła je tam
# NIESTRZEŻENIE przy każdej wiadomości — brak nazwy to wyjątek, nie brak funkcji.
POWLOKI = [
    ('Hub', '/', ['DanacoStudioParser', 'DanacoMostParser',
                  '__danacoUsterka', '__danacoData', '__danacoDane',
                  '__skanAgentStatus', '__skanLokalny', '__crsMdMiniHtml',
                  '__danacoWklejkaZeStrony', '__danacoWklejkaZWorda',
                  '__buildProtokolContext', '__danacoPrzetworzFraze',
                  '__danacoWTekscie',
                  '__danacoWLancuchuJs']),
    ('E-Admin', '/eadmin.html', ['DanacoStudioParser', 'DanacoMostParser',
                                 '__danacoData', '__danacoWTekscie',
                                 '__danacoWLancuchuJs']),
    ('terminal', '/terminal.html', []),
]

BADANIE = """(nazwy) => ({
  tytul: document.title,
  wezly: document.getElementsByTagName('*').length,
  tresc: (document.body.innerText || '').trim().length,
  tlo: getComputedStyle(document.body).backgroundColor,
  tekst: getComputedStyle(document.body).color,
  brakNazw: nazwy.filter(n => !window[n]),
})"""


def main() -> int:
    WYNIK.mkdir(parents=True, exist_ok=True)
    serwer_podgladu.uruchom(BAZA, PORT)
    from playwright.sync_api import sync_playwright

    wynik = 0
    with sync_playwright() as p:
        br = p.chromium.launch()
        for nazwa, adres, wymagane in POWLOKI:
            strona = br.new_page(viewport={'width': 1600, 'height': 1000})
            odpowiedzi = []
            strona.on('response', lambda r: odpowiedzi.append((r.status, r.url)))
            strona.goto(f'http://127.0.0.1:{PORT}{adres}',
                        wait_until='networkidle', timeout=120000)
            strona.wait_for_timeout(2500)
            d = strona.evaluate(BADANIE, wymagane)
            braki = [u.split('/')[-1] for s, u in odpowiedzi
                     if s == 404 and '/api/' not in u]
            zarzut = braki or d['tresc'] < 50 or d['brakNazw']
            print(f'{"✗" if zarzut else "✓"} {nazwa}')
            print(f'    tytuł: {d["tytul"]}')
            print(f'    węzły: {d["wezly"]} · znaki treści: {d["tresc"]}')
            print(f'    tło: {d["tlo"]} · tekst: {d["tekst"]}')
            print(f'    brakujące pliki: {braki or "brak"}')
            if wymagane:
                print(f'    nazwy z granicy modułów: '
                      f'{len(wymagane) - len(d["brakNazw"])}/{len(wymagane)}'
                      + (f' — BRAK: {d["brakNazw"]}' if d['brakNazw'] else ''))
            if zarzut:
                wynik = 1
            # Zrzut jest dodatkiem, nie pomiarem: animacja awatara potrafi
            # zatrzymać go na stabilizacji obrazu i nie może przerwać kontroli.
            try:
                strona.screenshot(path=str(WYNIK / f'{nazwa.lower()}.png'),
                                  animations='disabled', timeout=15000)
            except Exception as e:
                print(f'    zrzut pominięty: {type(e).__name__}')
            strona.close()
        br.close()
    print(f'\nzrzuty: {WYNIK}')
    return wynik


if __name__ == '__main__':
    sys.exit(main())
