#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Wykaz par barw, które nie spełniają progu kontrastu WCAG AA.

Uruchamia axe-core wyłącznie na regule color-contrast i zbiera pary
barw wraz z rozmiarem pisma, selektorem i zmierzonym stosunkiem — po to,
by naprawa szła po parach barw, a nie po pojedynczych węzłach.

Użycie:  python3 narzedzia/kontrola-kontrastu.py [port]
"""
import collections
import json
import sys
from pathlib import Path

import serwer_podgladu

sys.path.insert(0, str(Path(__file__).resolve().parent))
BAZA = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18823
WYNIK = BAZA / '_zrzuty-kontrolne' / 'kontrast'
AXE = BAZA / 'node_modules' / 'axe-core' / 'axe.min.js'
WIDOKI = serwer_podgladu.WIDOKI_GLOBALNE


BADANIE = """async () => {
  const r = await axe.run(document, {runOnly: ['color-contrast'],
                                     resultTypes: ['violations']});
  const out = [];
  r.violations.forEach(v => v.nodes.forEach(n => {
    const d = (n.any[0] || {}).data || {};
    out.push({
      cel: n.target.join(' '),
      html: (n.html || '').slice(0, 90),
      fg: d.fgColor, bg: d.bgColor,
      stosunek: d.contrastRatio, prog: d.expectedContrastRatio,
      rozmiar: d.fontSize, grubosc: d.fontWeight,
    });
  }));
  return out;
}"""


def main() -> int:
    WYNIK.mkdir(parents=True, exist_ok=True)
    serwer_podgladu.uruchom(BAZA, PORT)

    from playwright.sync_api import sync_playwright

    zrodlo = AXE.read_text(encoding='utf-8')
    wszystko = {}
    with sync_playwright() as p:
        br = p.chromium.launch()
        for motyw in ('light', 'dark'):
            strona = br.new_page(viewport={'width': 1600, 'height': 1000})
            strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=90000)
            strona.evaluate(
                "(m) => { if (typeof __applyTheme === 'function') __applyTheme(m);"
                " else document.documentElement.setAttribute('data-theme', m); }", motyw)
            strona.wait_for_timeout(1200)
            strona.add_script_tag(content=zrodlo)
            zebrane = []
            for widok in WIDOKI:
                strona.evaluate("(w) => { if (typeof goTab === 'function') goTab(w); }", widok)
                strona.wait_for_timeout(800)
                for poz in strona.evaluate(BADANIE):
                    poz['widok'] = widok
                    zebrane.append(poz)
            wszystko[motyw] = zebrane
            strona.close()
        br.close()

    (WYNIK / 'kontrast.json').write_text(json.dumps(wszystko, ensure_ascii=False, indent=2),
                                         encoding='utf-8')
    for motyw, lista in wszystko.items():
        pary = collections.Counter()
        przyklad = {}
        for poz in lista:
            klucz = (poz['fg'], poz['bg'], poz['rozmiar'], poz['grubosc'])
            pary[klucz] += 1
            przyklad.setdefault(klucz, poz)
        print(f'\n═══ motyw {motyw} — węzłów: {len(lista)}, par barw: {len(pary)} ═══')
        for (fg, bg, rozm, grub), ile in pary.most_common():
            p = przyklad[(fg, bg, rozm, grub)]
            print(f'  {ile:4d}×  {str(fg):22s} na {str(bg):22s} '
                  f'{p["stosunek"]}:1 (próg {p["prog"]}) {rozm} {grub}')
            print(f'          {p["cel"][:80]}')
    print(f'\npełny wynik: {WYNIK / "kontrast.json"}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
