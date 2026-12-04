#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Porównanie dwóch zestawów zrzutów kontrolnych piksel po pikselu.

Użycie:  python3 narzedzia/porownaj-zrzuty.py <etykieta-przed> <etykieta-po>
Dla każdej pary podaje udział pikseli różniących się i największą różnicę
kanału. Zapisuje mapy różnic do _zrzuty-kontrolne/roznice-<przed>-<po>/.
"""
import sys
from pathlib import Path

from PIL import Image, ImageChops

BAZA = Path(__file__).resolve().parent.parent / '_zrzuty-kontrolne'


def main() -> int:
    przed, po = BAZA / sys.argv[1], BAZA / sys.argv[2]
    cel = BAZA / f'roznice-{sys.argv[1]}-{sys.argv[2]}'
    cel.mkdir(parents=True, exist_ok=True)

    for plik in sorted(przed.glob('*.png')):
        drugi = po / plik.name
        if not drugi.exists():
            print(f'  {plik.name}: brak odpowiednika')
            continue
        a, b = Image.open(plik).convert('RGB'), Image.open(drugi).convert('RGB')
        if a.size != b.size:
            print(f'  {plik.name}: różny rozmiar {a.size} vs {b.size}')
            continue
        roznica = ImageChops.difference(a, b)
        piksele = roznica.getdata()
        zmienione = sum(1 for p in piksele if p != (0, 0, 0))
        udzial = zmienione / (a.size[0] * a.size[1]) * 100
        maks = max(max(p) for p in piksele)
        znacznik = '·' if udzial < 0.5 else ('~' if udzial < 5 else '!')
        print(f'  {znacznik} {plik.name:24s} pikseli różnych: {udzial:6.2f}%  '
              f'największa różnica kanału: {maks}')
        if zmienione:
            roznica.save(cel / plik.name)
    print(f'mapy różnic: {cel}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
