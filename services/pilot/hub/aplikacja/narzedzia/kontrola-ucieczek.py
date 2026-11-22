#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Wartości wstawiane do łańcucha JavaScript w atrybucie zdarzenia.

Zamiana na encje HTML zabezpiecza wartość wstawianą jako treść albo jako
wartość atrybutu. NIE zabezpiecza wartości wstawianej do łańcucha
JavaScript wewnątrz atrybutu zdarzenia: przeglądarka najpierw rozkodowuje
encje, a dopiero potem oddaje wynik parserowi JavaScriptu, więc `&#39;`
wraca do apostrofu i zamyka łańcuch. Apostrof w danych jest przy tym
zupełnie zwyczajny — nazwisko `O'Brien`, nazwa pliku `Pismo z 3'2026.docx`.

Właściwą ucieczkę daje `window.__danacoWLancuchuJs`
(`zrodlo/wartosci-html.js`), w plikach dostępna przez osłonę `jsA`.

Rozpoznanie: w obrębie atrybutu `on…="…"` liczone są apostrofy przed każdym
wstawieniem `${esc(…)}` albo `' + esc(…)`. Nieparzysta liczba znaczy, że
wstawienie jest WEWNĄTRZ łańcucha javascriptowego.

Skanowane są skrypty ORAZ powłoki: bloki `<script>` wpisane wprost w HTML
budują takie atrybuty tak samo jak pliki `.js`, a przy pierwszym przebiegu
narzędzia zostały pominięte właśnie dlatego, że szukało tylko w `*.js`.

Klient poczty (`poczta_client.js`) jest poza zakresem — to osobna aplikacja
z własnym cyklem życia.

    python3 narzedzia/kontrola-ucieczek.py

Kod wyjścia: 0 — brak takich miejsc, 1 — są.
"""
import re
import sys
from pathlib import Path

KORZEN = Path(__file__).resolve().parent.parent
ATRYBUT = re.compile(r'\bon[a-z]+\s*=\s*"([^"]*)"')
WSTAWKA = re.compile(r"\$\{\s*(?:esc|escapeHtml)\s*\(|'\s*\+\s*(?:esc|escapeHtml)\s*\(")
POMIJANE = {"poczta_client.js"}


def main() -> int:
    trafienia = []
    pliki = sorted(KORZEN.glob("*.js")) + sorted(KORZEN.glob("*.html"))
    for plik in pliki:
        if plik.name in POMIJANE:
            continue
        for nr, wiersz in enumerate(
                plik.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
            for m in ATRYBUT.finditer(wiersz):
                tresc = m.group(1)
                for wm in WSTAWKA.finditer(tresc):
                    if tresc[:wm.start()].count("'") % 2 == 1:
                        trafienia.append((plik.name, nr, wiersz.strip()[:96]))

    if not trafienia:
        print("  brak wartości bez ucieczki w łańcuchach JS w atrybutach")
        return 0
    print(f"✗ wartości bez ucieczki javascriptowej: {len(trafienia)}")
    for nazwa, nr, wiersz in trafienia:
        print(f"  {nazwa}:{nr}  {wiersz}")
    print("  użyj osłony `jsA` (window.__danacoWLancuchuJs) zamiast `esc`")
    return 1


if __name__ == "__main__":
    sys.exit(main())
