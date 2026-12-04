#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Kontrola trzech powłok naraz — czy każda się otwiera i czym renderuje.

Warstwa Hub ma osiem narzędzi pomiarowych; E-Admin i terminal nie mają
żadnego, a zmiany w tokenach i skalach dotykają wszystkich trzech. Ten
skrypt sprawdza rzecz podstawową: czy powłoka wstaje, ile ma treści,
jakimi barwami maluje tło i tekst, czy nie brakuje jej pliku z własnego
katalogu, czy nazwy z granicy modułów naprawdę stanęły na `window` — i czy
te nazwy DZIAŁAJĄ, a nie tylko istnieją.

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
                  '__danacoPrzetworzFraze',
                  'danacoSumMdToHtml', 'danacoSumStripMd',
                  '__danacoWTekscie',
                  '__danacoWLancuchuJs',
                  '__danacoSilnik', '__danacoAgenci', '__danacoReanaliza',
                  '__danacoInstrukcja', '__danacoImportPliku', '__danacoBase64']),
    ('E-Admin', '/eadmin.html', ['DanacoStudioParser', 'DanacoMostParser',
                                 '__danacoData', '__danacoWTekscie',
                                 '__danacoWLancuchuJs']),
    ('terminal', '/terminal.html', []),
]

# Wywołania próbne: nazwa musi nie tylko STAĆ na `window`, ale i działać.
# Sama obecność nazwy nie odróżnia sprawnego modułu od pustej osłony.
PROBY = """() => {
  const wynik = [];
  const sprawdz = (nazwa, fn, oczekiwane) => {
    try {
      const otrzymane = fn();
      wynik.push({ nazwa, ok: otrzymane === oczekiwane, otrzymane: String(otrzymane) });
    } catch(e){
      wynik.push({ nazwa, ok: false, otrzymane: e.name + ': ' + e.message });
    }
  };
  if (window.__danacoData)
    sprawdz('__danacoData.sformatuj', () => window.__danacoData.sformatuj('2026-09-09'), '9.09.2026');
  if (window.__danacoData)
    sprawdz('__danacoData.sformatuj(nic)', () => window.__danacoData.sformatuj('cokolwiek'), 'data nieczytelna');
  if (window.__danacoWTekscie)
    sprawdz('__danacoWTekscie', () => window.__danacoWTekscie('<a>'), '&lt;a&gt;');
  if (window.__danacoWLancuchuJs)
    sprawdz('__danacoWLancuchuJs', () => window.__danacoWLancuchuJs("O'Brien"), 'O\\\\&#39;Brien');
  if (window.DanacoStudioParser)
    sprawdz('DanacoStudioParser.parsuj', () =>
      window.DanacoStudioParser.parsuj('[STUDIO-WSTAW]x[/STUDIO-WSTAW]').bloki.length, 1);
  if (window.DanacoMostParser)
    sprawdz('DanacoMostParser.parsuj', () =>
      window.DanacoMostParser.parsuj('[URUCHOM-SILNIK]x[/URUCHOM-SILNIK]').bloki.length, 0);
  if (window.__crsMdMiniHtml)
    sprawdz('__crsMdMiniHtml', () =>
      window.__crsMdMiniHtml('<b>x</b>').indexOf('&lt;b&gt;') >= 0, true);
  if (window.__danacoWklejkaZeStrony)
    sprawdz('__danacoWklejkaZeStrony', () =>
      window.__danacoWklejkaZeStrony('<img onerror=alert(1)>').indexOf('onerror') < 0, true);
  if (window.danacoSumStripMd)
    sprawdz('danacoSumStripMd', () => window.danacoSumStripMd('## Tytuł'), 'Tytuł');
  if (window.__danacoPrzetworzFraze)
    sprawdz('__danacoPrzetworzFraze', () =>
      window.__danacoPrzetworzFraze('czy sąd orzekł', { dyk_interpunkcja: true }), 'Czy sąd orzekł?');
  if (window.__danacoSilnik)
    sprawdz('__danacoSilnik.rygor', () => window.__danacoSilnik.rygor({ rygor: 'toString' }, {}), 'rygor');
  if (window.__danacoAgenci)
    sprawdz('__danacoAgenci.werdyktBramki', () => window.__danacoAgenci.werdyktBramki('nie zaliczono'), 'FAIL');
  if (window.__danacoReanaliza)
    sprawdz('__danacoReanaliza.zastosujZdarzenie', () => window.__danacoReanaliza.zastosujZdarzenie(
      window.__danacoReanaliza.stanPoczatkowy(), { zawroc: 2, decyzja: 'ZAWROC' }).zawroc, 2);
  if (window.__danacoInstrukcja)
    sprawdz('__danacoInstrukcja.zloz', () => window.__danacoInstrukcja.zloz({
      agent: 'A', sprawa: { folder: 'x' }, zadanie: 'z', czas: 'T' }).indexOf('Preset: —_') > 0, true);
  // (Bez sekwencji ze znakiem „\\" w próbach: PROBY to zwykły łańcuch Pythona,
  //  więc „\\n" doszłoby do przeglądarki jako prawdziwy koniec wiersza
  //  w środku literału JavaScript — i cała seria prób padłaby na składni.)
  if (window.__danacoImportPliku)
    sprawdz('__danacoImportPliku.naHtml', () => window.__danacoImportPliku.naHtml(
      '**<img src=x onerror=alert(1)>**', 'md').indexOf('<img') < 0, true);
  if (window.__danacoImportPliku)
    sprawdz('__danacoImportPliku.tekstNaHtml', () => window.__danacoImportPliku.tekstNaHtml(
      '<script>alert(1)</script>').indexOf('<script') < 0, true);
  if (window.__danacoBase64)
    sprawdz('__danacoBase64 (base64url tam i z powrotem)', () => {
      const b = new Uint8Array([0, 251, 255, 62, 63, 1, 2, 3, 4]);
      const t = window.__danacoBase64.buforNaBase64url(b.buffer);
      const z = new Uint8Array(window.__danacoBase64.base64urlNaBufor(t));
      return t + '|' + z.join(',');
    }, 'APv_Pj8BAgME|0,251,255,62,63,1,2,3,4');
  // Wejście z hub-protokol.js do modułu reanalizy — bez paska w doku
  // (widok startowy to nie pulpit sprawy) wywołanie ma przejść bez wyjątku.
  if (window.__danacoReanalizaUpdate)
    sprawdz('__danacoReanalizaUpdate', () => { window.__danacoReanalizaUpdate({ zawroc: 1 }); return 'ok'; }, 'ok');
  // Osłona w hub-protokol.js musi dojść do modułu, nie tylko stać.
  if (window.__protokolGetRygor)
    sprawdz('__protokolGetRygor', () => window.__protokolGetRygor({ rygor: 'sciezka_sn' }), 'sciezka_sn');
  return wynik;
}"""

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
            proby = strona.evaluate(PROBY)
            braki = [u.split('/')[-1] for s, u in odpowiedzi
                     if s == 404 and '/api/' not in u]
            zle_proby = [p for p in proby if not p['ok']]
            zarzut = braki or d['tresc'] < 50 or d['brakNazw'] or zle_proby
            print(f'{"✗" if zarzut else "✓"} {nazwa}')
            print(f'    tytuł: {d["tytul"]}')
            print(f'    węzły: {d["wezly"]} · znaki treści: {d["tresc"]}')
            print(f'    tło: {d["tlo"]} · tekst: {d["tekst"]}')
            print(f'    brakujące pliki: {braki or "brak"}')
            if wymagane:
                print(f'    nazwy z granicy modułów: '
                      f'{len(wymagane) - len(d["brakNazw"])}/{len(wymagane)}'
                      + (f' — BRAK: {d["brakNazw"]}' if d['brakNazw'] else ''))
            if proby:
                print(f'    wywołania próbne: {len(proby) - len(zle_proby)}/{len(proby)}')
                for p in zle_proby:
                    print(f'       ✗ {p["nazwa"]} → {p["otrzymane"][:60]}')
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
