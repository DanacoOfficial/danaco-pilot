#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Wzorzec instrukcji dla silnika — zapis przed zmianą, porównanie po niej.

Instrukcja dla silnika (zrodlo/instrukcja-silnika.js, presety i metadane
agentów w hub-protokol.js) to dokładnie to, co dostaje model. Zmiana jednego
znaku nie wywraca niczego na ekranie, więc przegląd kodu jej nie złapie —
łapie ją porównanie pełnego tekstu.

Narzędzie ładuje Hub w przeglądarce i dla trzech pierwszych spraw z magazynu
(według folderu) składa pełny tekst każdego presetu: z dodatkiem operatora
i bez niego, oraz ścieżkę bez klucza presetu. Stopka z czasem wygenerowania
jest sprowadzana do stałej postaci — to jedyny wiersz zależny od chwili.

    python3 narzedzia/wzorzec-instrukcji.py --zapisz   # przed zmianą
    python3 narzedzia/wzorzec-instrukcji.py            # po zmianie

To narzędzie do jednej zmiany, nie stała bramka: wzorzec zależy od danych
spraw w katalogu roboczym, a te zmieniają się same. Zapisuje się go tuż przed
zmianą i porównuje tuż po niej. Zmiana zamierzona pokaże się jako różnica —
i ma się pokazać; wtedy czyta się różnicę, a nie ignoruje kod wyjścia.

Kod wyjścia: 0 — identyczne co do bajtu, 1 — różnica albo błąd.
Wzorzec: _zrzuty-kontrolne/wzorzec-instrukcji.json (poza repozytorium).
"""
import difflib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import serwer_podgladu  # noqa: E402

BAZA = Path(__file__).resolve().parent.parent
WZORZEC = BAZA / '_zrzuty-kontrolne' / 'wzorzec-instrukcji.json'
ZAPISZ = '--zapisz' in sys.argv
PORTY = [a for a in sys.argv[1:] if a.isdigit()]
PORT = int(PORTY[0]) if PORTY else 18950

ZBIERZ = r"""() => {
  const presety = window.__PROTOKOL_PRESETY || {};
  const magazyn = window.__VAULT_BY_FOLDER || {};
  const foldery = Object.keys(magazyn).sort().slice(0, 3);
  if (!foldery.length) return { blad: 'pusty __VAULT_BY_FOLDER' };
  if (typeof window.mapCase !== 'function') return { blad: 'brak window.mapCase' };
  const wynik = {};
  const przedtem = window.__ACTIVE_PRESET_KEY;
  for (const folder of foldery) {
    const vc = magazyn[folder];
    const c = window.mapCase(vc);
    for (const klucz of Object.keys(presety).sort()) {
      const p = presety[klucz];
      if (!p || typeof p.prompt !== 'function') continue;
      for (const [etykieta, extra] of [['bez-dodatku', ''], ['z-dodatkiem', 'DODATEK <b>OPERATORA</b>']]) {
        window.__ACTIVE_PRESET_KEY = klucz;
        const nazwa = folder + ' · ' + klucz + ' · ' + etykieta;
        try { wynik[nazwa] = p.prompt(c, vc, extra); }
        catch (e) { wynik[nazwa] = 'WYJĄTEK: ' + e.name + ': ' + e.message; }
      }
    }
    window.__ACTIVE_PRESET_KEY = null;
    const pierwszy = Object.keys(presety).sort().find(k => typeof presety[k].prompt === 'function');
    const nazwa = folder + ' · (bez klucza) · ' + pierwszy;
    try { wynik[nazwa] = presety[pierwszy].prompt(c, null, ''); }
    catch (e) { wynik[nazwa] = 'WYJĄTEK: ' + e.name + ': ' + e.message; }
  }
  window.__ACTIVE_PRESET_KEY = przedtem;
  return { sprawy: foldery, wynik };
}"""

STOPKA = re.compile(r'^_Wygenerowano przez Danaco HUB · .*_$', re.M)


def zbierz() -> dict:
    serwer_podgladu.uruchom(BAZA, PORT)
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        br = p.chromium.launch()
        strona = br.new_page(viewport={'width': 1600, 'height': 1000})
        strona.goto(f'http://127.0.0.1:{PORT}/', wait_until='networkidle', timeout=120000)
        strona.wait_for_timeout(2500)
        dane = strona.evaluate(ZBIERZ)
        br.close()
    if 'blad' in dane:
        raise RuntimeError(dane['blad'])
    return {k: STOPKA.sub('_Wygenerowano przez Danaco HUB · <CZAS>_', v)
            for k, v in dane['wynik'].items()}


def main() -> int:
    try:
        teraz = zbierz()
    except RuntimeError as e:
        print(f'✗ {e}')
        return 1
    wyjatki = [k for k, v in teraz.items() if v.startswith('WYJĄTEK')]
    print(f'instrukcji: {len(teraz)} · znaków: {sum(len(v) for v in teraz.values())} '
          f'· wyjątków: {len(wyjatki)}')
    for k in wyjatki:
        print(f'  ✗ {k} → {teraz[k][:120]}')

    if ZAPISZ:
        WZORZEC.parent.mkdir(parents=True, exist_ok=True)
        WZORZEC.write_text(json.dumps(teraz, ensure_ascii=False, indent=1, sort_keys=True),
                           encoding='utf-8')
        print(f'  wzorzec zapisany: {WZORZEC.relative_to(BAZA)}')
        return 1 if wyjatki else 0

    if not WZORZEC.exists():
        print(f'✗ brak wzorca — najpierw: python3 narzedzia/wzorzec-instrukcji.py --zapisz')
        return 1
    przed = json.loads(WZORZEC.read_text(encoding='utf-8'))
    rozne = sorted(k for k in set(przed) | set(teraz) if przed.get(k) != teraz.get(k))
    if not rozne:
        print('✓ identyczne co do bajtu z wzorcem')
        return 1 if wyjatki else 0
    print(f'✗ różnych instrukcji: {len(rozne)} z {len(set(przed) | set(teraz))}')
    for k in rozne[:3]:
        print(f'\n── {k}')
        roznica = difflib.unified_diff(przed.get(k, '').splitlines(True),
                                       teraz.get(k, '').splitlines(True), 'przed', 'po', n=1)
        print(''.join(list(roznica)[:40]))
    return 1


if __name__ == '__main__':
    sys.exit(main())
