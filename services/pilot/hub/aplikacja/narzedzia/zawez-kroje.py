#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Zawężenie krojów pisma do znaków, które ta aplikacja rzeczywiście składa.

Pomiar startu (narzedzia/kontrola-ladunku.py) po odwzorowaniu produkcji:
kroje to 710 KiB, czyli największa pojedyncza pozycja ładunku — więcej niż
skrypty. Siedem grubości Inter niesie po 2 852 glify, z czego 2 327 leży
powyżej U+024F: cyrylica, greka i zestawy, których polska aplikacja prawnicza
nie składa nigdy.

Zakres wynikowy to suma trzech rzeczy:
  · pełna łacina (U+0000–U+024F) — z polskimi znakami diakrytycznymi,
  · zakresy interpunkcji, walut, strzałek i symboli używanych w interfejsie,
  · każdy znak występujący w źródłach aplikacji (skanowane .html i .js),
    czyli margines na to, czego wykaz zakresów nie przewidział.

Cechy układu (kerning, ligatury, warianty cv01/cv02/cv11, których używa
`font-feature-settings` powłoki) zostają w całości — ich utrata zmieniłaby
rysunek pisma, a nie tylko wagę pliku.

Użycie:  python3 narzedzia/zawez-kroje.py [--zapisz]
"""
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

BAZA = Path(__file__).resolve().parent.parent
KROJE = BAZA / 'assets' / 'fonts'
# Cormorant (33 KiB) i JetBrains Mono (11 KiB) są już małe — zawężanie ich
# oszczędziłoby kilobajty, a mogłoby zabrać znak, którego nikt nie przewidział.
WZORZEC = 'Inter-*.woff2'

ZAKRESY = [
    (0x0000, 0x024F),   # łacina podstawowa, uzupełniająca, rozszerzona A i B
    (0x0259, 0x0259),   # szwa
    (0x02B0, 0x02FF),   # modyfikatory
    (0x0300, 0x036F),   # znaki łączone
    # Greka i cyrylica zostają celowo. Kancelaria prowadzi sprawy z udziałem
    # stron zagranicznych, a nazwisko strony zapisane cyrylicą podmienione
    # na krój systemowy to usterka trudna do wyśledzenia i widoczna dopiero
    # w piśmie procesowym. Kosztuje 353 glify z 2 852.
    (0x0370, 0x03FF),   # greka
    (0x0400, 0x052F),   # cyrylica z uzupełnieniem
    (0x1E00, 0x1EFF),   # łacina rozszerzona dodatkowa
    (0x2000, 0x206F),   # interpunkcja ogólna
    (0x20A0, 0x20BF),   # symbole walut
    (0x2100, 0x214F),   # symbole literopodobne (№, ℓ, ™)
    (0x2190, 0x21BB),   # strzałki
    (0x2200, 0x22FF),   # operatory matematyczne
    (0x2500, 0x257F),   # ramki
    (0x25A0, 0x25FF),   # figury geometryczne
    (0x2600, 0x27BF),   # symbole i strzałki ozdobne
    (0xFB00, 0xFB06),   # ligatury
    (0xFEFF, 0xFEFF),   # znacznik kolejności bajtów
]


def znaki_ze_zrodel() -> set:
    """Każdy znak, który aplikacja ma zapisany w swoich plikach."""
    znaki = set()
    for wzor in ('*.html', '*.js', 'assets/**/*.css', 'szablony/*.md'):
        for plik in BAZA.glob(wzor):
            if any(cz in plik.parts for cz in ('node_modules', '_backups', 'vendor')):
                continue
            try:
                znaki |= set(plik.read_text(encoding='utf-8', errors='ignore'))
            except OSError:
                continue
    # Znaki sterujące i emoji zostawiamy poza zakresem: emoji rysuje krój
    # systemowy, nie Inter, a znaki sterujące nie mają rysunku.
    return {z for z in znaki
            if ord(z) > 0x1F and unicodedata.category(z) not in ('Cs', 'Co', 'Cn')
            and ord(z) < 0x1F000}


def pokrycie(plik: Path, wymagane: set) -> set:
    """Znaki wymagane, których w kroju nie ma."""
    from fontTools.ttLib import TTFont
    krój = TTFont(str(plik))
    dostepne = set()
    for tablica in krój['cmap'].tables:
        dostepne |= set(tablica.cmap.keys())
    return {z for z in wymagane if ord(z) not in dostepne}


def opis_zakresu() -> str:
    return ','.join(f'U+{a:04X}-{b:04X}' if a != b else f'U+{a:04X}'
                    for a, b in ZAKRESY)


def main() -> int:
    zapis = '--zapisz' in sys.argv
    dodatkowe = znaki_ze_zrodel()
    w_zakresach = {c for a, b in ZAKRESY for c in range(a, b + 1)}
    poza = sorted({ord(z) for z in dodatkowe} - w_zakresach)
    print(f'znaków w źródłach aplikacji: {len(dodatkowe)} · '
          f'poza wykazem zakresów: {len(poza)}')
    if poza:
        print('  dopisywane pojedynczo: '
              + ' '.join(f'U+{c:04X}' for c in poza[:24])
              + (' …' if len(poza) > 24 else ''))

    zakres = opis_zakresu()
    if poza:
        zakres += ',' + ','.join(f'U+{c:04X}' for c in poza)

    przed = po = 0
    for plik in sorted(KROJE.glob(WZORZEC)):
        rozmiar = plik.stat().st_size
        przed += rozmiar
        cel = plik.with_suffix('.zawezony.woff2')
        wynik = subprocess.run(
            [sys.executable, '-m', 'fontTools.subset', str(plik),
             f'--unicodes={zakres}',
             '--layout-features=*',      # kerning, ligatury, warianty cv01/cv02/cv11
             '--flavor=woff2',
             '--desubroutinize',
             f'--output-file={cel}'],
            capture_output=True, text=True)
        if wynik.returncode != 0:
            print(f'  ✗ {plik.name}: {wynik.stderr.strip()[:120]}')
            return 1
        nowy = cel.stat().st_size
        po += nowy

        # Kontrola nadrzędna: czy w zawężonym kroju został KAŻDY znak, który
        # aplikacja ma w źródłach A KTÓRY KRÓJ W OGÓLE MIAŁ. Brak choćby
        # jednego oznacza podmianę na krój systemowy w tym miejscu — usterkę
        # widoczną, ale cichą. Znaków, których oryginał nie miał (ℹ, ∈, ⇄
        # i 39 innych z tych źródeł), przeglądarka i tak brała skądinąd.
        mial = dodatkowe - pokrycie(plik, dodatkowe)
        brakuje = pokrycie(cel, mial)
        if brakuje:
            print(f'  ✗ {plik.name}: brak {len(brakuje)} znaków — '
                  + ' '.join(f'U+{ord(z):04X}' for z in sorted(brakuje)[:12]))
            cel.unlink()
            return 1

        print(f'  {plik.name:26s} {rozmiar/1024:6.0f} → {nowy/1024:6.0f} KiB '
              f'({100 - nowy * 100 // rozmiar:2d}% mniej) · '
              f'zachowane {len(mial)} znaków źródeł')
        if zapis:
            cel.replace(plik)
        else:
            cel.unlink()

    print(f'\nrazem: {przed/1024:.0f} → {po/1024:.0f} KiB '
          f'(mniej o {(przed - po)/1024:.0f} KiB)')
    print('ZAPISANO' if zapis else 'przebieg suchy — pliki wynikowe usunięte')
    return 0


if __name__ == '__main__':
    sys.exit(main())
