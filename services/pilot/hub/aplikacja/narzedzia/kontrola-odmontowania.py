#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Czy przejście przez zakładki zostawia po sobie węzły (ustalenie K-10).

Sekcje nie są odmontowywane: przełączenie zakładki ukrywa poprzednią przez
`display:none`, a nie usuwa jej poddrzewa. Piętnaście sekcji współistnieje
w jednym drzewie, każda ze swoimi nasłuchami i zegarami. Kryterium odbioru
paczki FUND-02 brzmi wprost: „przejście przez wszystkie zakładki nie
zwiększa liczby węzłów DOM".

Pomiar jest dwuprzebiegowy i to jest w nim istotne:

  · PRZEBIEG PIERWSZY pokazuje, ile drzewo urosło od stanu początkowego —
    to jest koszt jednorazowy, sekcje montują się na żądanie i tak być musi;
  · PRZEBIEG DRUGI po tych samych zakładkach pokazuje, ile drzewo rośnie
    MIMO że nic nowego nie ma prawa się zamontować. Ta liczba to czysty
    przyrost bez pokrycia: powtórne renderowanie tej samej sekcji obok
    poprzedniego renderu.

Zero w drugim przebiegu jest warunkiem koniecznym odmontowywania, nie
wystarczającym — sekcja może zostawiać nasłuchy i zegary bez zostawiania
węzłów. Tego ten pomiar nie widzi i nie udaje, że widzi.

Użycie:  python3 narzedzia/kontrola-odmontowania.py [port]

Kod wyjścia: 0 — drugi przebieg nie dokłada węzłów, 1 — dokłada.
"""
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18896
WIDOKI = serwer_podgladu.WIDOKI_GLOBALNE

POMIAR = """() => ({
  wezly: document.getElementsByTagName('*').length,
  sekcje: document.querySelectorAll('.section').length,
  sekcjeAktywne: document.querySelectorAll('.section.active').length,
  znaki: (document.body.innerText || '').trim().length,
})"""


def przejdz(strona, etykieta):
    """Jedno przejście przez wszystkie widoki; zwraca pomiar po ostatnim."""
    slad = []
    for widok in WIDOKI:
        strona.evaluate("(w) => { if (typeof goTab === 'function') goTab(w); }", widok)
        strona.wait_for_timeout(450)
        slad.append((widok, strona.evaluate(POMIAR)))
    print(f'  ── przebieg {etykieta} ──')
    print(f'     {"widok":22s} {"węzły":>7s} {"Δ":>7s} {"znaki":>8s}')
    poprzednie = None
    for widok, d in slad:
        roznica = '' if poprzednie is None else f'{d["wezly"] - poprzednie:+d}'
        print(f'     {widok:22s} {d["wezly"]:7d} {roznica:>7s} {d["znaki"]:8d}')
        poprzednie = d['wezly']
    return slad


def main() -> int:
    serwer_podgladu.uruchom(BAZA, PORT)
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        br = p.chromium.launch()
        strona = br.new_page(viewport={'width': 1600, 'height': 1000})
        strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=90000)
        strona.wait_for_timeout(2000)
        start = strona.evaluate(POMIAR)
        print(f'  stan początkowy: {start["wezly"]} węzłów · '
              f'{start["sekcje"]} sekcji w drzewie, {start["sekcjeAktywne"]} aktywnych')
        print()
        pierwszy = przejdz(strona, 'pierwszy')
        print()
        drugi = przejdz(strona, 'drugi')
        br.close()

    po_pierwszym = pierwszy[-1][1]['wezly']
    po_drugim = drugi[-1][1]['wezly']
    przyrost_montaz = po_pierwszym - start['wezly']
    przyrost_bez_pokrycia = po_drugim - po_pierwszym

    print()
    print(f'  montaż sekcji (przebieg pierwszy):     {przyrost_montaz:+6d} węzłów')
    print(f'  przyrost bez pokrycia (drugi):         {przyrost_bez_pokrycia:+6d} węzłów')
    print(f'  sekcji w drzewie na koniec:            {drugi[-1][1]["sekcje"]:6d}')
    if przyrost_bez_pokrycia > 0:
        print('✗ drugie przejście po tych samych zakładkach dokłada węzły — '
              'sekcje renderują się obok poprzedniego renderu (K-10)')
        return 1
    print('  drugie przejście nie dokłada węzłów')
    return 0


if __name__ == '__main__':
    sys.exit(main())
