#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Pomiar dostępności warstwy Hub — axe-core na żywym drzewie dokumentu.

Serwuje katalog roboczy na wolnym porcie i uruchamia axe-core na kolejnych
widokach w obu motywach. Zestawienie po regule i po wadze; pełny wynik
w pliku JSON. Instancja produkcyjna nietknięta.

Użycie:  python3 narzedzia/kontrola-dostepnosci.py <etykieta> [port]
"""
import collections
import json
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
ETYKIETA = sys.argv[1] if len(sys.argv) > 1 else 'biezacy'
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 18820
WYNIK = BAZA / '_zrzuty-kontrolne' / f'dostepnosc-{ETYKIETA}'
AXE = BAZA / 'node_modules' / 'axe-core' / 'axe.min.js'

WIDOKI = serwer_podgladu.WIDOKI_GLOBALNE


def main() -> int:
    if not AXE.exists():
        print(f'brak {AXE} — zainstaluj axe-core')
        return 2
    WYNIK.mkdir(parents=True, exist_ok=True)
    serwer_podgladu.uruchom(BAZA, PORT)

    from playwright.sync_api import sync_playwright

    zrodlo_axe = AXE.read_text(encoding='utf-8')
    pelny = {}
    with sync_playwright() as p:
        br = p.chromium.launch()
        for motyw in ('light', 'dark'):
            strona = br.new_page(viewport={'width': 1600, 'height': 1000})
            strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle',
                        timeout=90000)
            strona.evaluate(
                "(m) => { if (typeof __applyTheme === 'function') __applyTheme(m);"
                " else document.documentElement.setAttribute('data-theme', m); }", motyw)
            strona.wait_for_timeout(1500)
            strona.add_script_tag(content=zrodlo_axe)

            for widok in WIDOKI:
                strona.evaluate("(w) => { if (typeof goTab === 'function') goTab(w); }", widok)
                strona.wait_for_timeout(900)
                wynik = strona.evaluate("""async () => {
                    const r = await axe.run(document, {resultTypes: ['violations']});
                    return r.violations.map(v => ({
                        id: v.id, impact: v.impact, wezly: v.nodes.length,
                        opis: v.help,
                        cele: v.nodes.slice(0, 3).map(n => n.target.join(' ')),
                    }));
                }""")
                pelny.setdefault(motyw, {})[widok] = wynik
            strona.close()
        br.close()

    (WYNIK / 'axe.json').write_text(json.dumps(pelny, ensure_ascii=False, indent=2),
                                    encoding='utf-8')

    for motyw, widoki in pelny.items():
        regula = collections.Counter()
        waga = collections.Counter()
        for widok, naruszenia in widoki.items():
            for n in naruszenia:
                regula[n['id']] += n['wezly']
                waga[n['impact'] or 'nieokreślona'] += n['wezly']
        print(f'\n═══ motyw {motyw} — węzłów z naruszeniem: {sum(regula.values())} ═══')
        print('  wg wagi: ' + ', '.join(f'{k}: {v}' for k, v in waga.most_common()))
        for r, n in regula.most_common(14):
            print(f'    {r:34s} {n}')
    print(f'\npełny wynik: {WYNIK / "axe.json"}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
