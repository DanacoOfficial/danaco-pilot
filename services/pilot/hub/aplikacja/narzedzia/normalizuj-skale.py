#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Sprowadzenie wartości wpisanych wprost do skal systemu projektowego.

Cztery przebiegi, każdy osobno: promienie, stopnie pisma, warstwy i przejścia.
Wartość spoza skali trafia na najbliższy stopień, a w kodzie zostaje nazwa
tokenu, nie liczba. Domyślnie sucho — zapis wymaga --zapisz.

Użycie:  python3 narzedzia/normalizuj-skale.py <przebieg> [--zapisz]
         przebieg: promienie | pismo | warstwy | przejscia
"""
import re
import sys
from pathlib import Path

BAZA = Path(__file__).resolve().parent.parent

# Warstwa Hub: powłoka i skrypty, które ładuje. E-Admin ma własną przestrzeń
# żetonów i własny arkusz — nie ruszamy go tym narzędziem.
PLIKI_HUB = ['DanacoHub.redesign.html', 'czat-udostepnienia.js'] + \
            sorted(p.name for p in BAZA.glob('hub-*.js'))

PROMIENIE = [(4, '--dn-r-xs'), (8, '--dn-r-sm'), (10, '--dn-r-md'),
             (14, '--dn-r-lg'), (20, '--dn-r-xl'), (999, '--dn-r-pill')]

PISMO = [(11, '--dn-fs-xs'), (12, '--dn-fs-sm'), (14, '--dn-fs-base'),
         (15, '--dn-fs-md'), (17, '--dn-fs-lg'), (21, '--dn-fs-xl'),
         (26, '--dn-fs-2xl'), (34, '--dn-fs-3xl'), (44, '--dn-fs-display')]

WARSTWY = [(0, '--dn-warstwa-tlo'), (10, '--dn-warstwa-tresc'),
           (100, '--dn-warstwa-przyklejone'), (200, '--dn-warstwa-panel'),
           (300, '--dn-warstwa-nakladka'), (400, '--dn-warstwa-okno'),
           (500, '--dn-warstwa-dymek'), (600, '--dn-warstwa-powiadomienie')]


def najblizszy(wartosc: float, skala: list) -> str:
    """Remis rozstrzygamy na korzyść stopnia wyższego: 13 px trafia na 14 px,
    nie na 12 px. Audyt wskazuje tekst za mały, nie za duży, więc zaokrąglenie
    w dół pogłębiałoby usterkę, którą paczka ma zamknąć."""
    return min(skala, key=lambda s: (abs(s[0] - wartosc), -s[0]))[1]


def po_progach(wartosc: float, progi: list) -> str:
    """Warstwy mapujemy po randze, nie po odległości liczbowej: 99999 i 100001
    to ta sama rola (najwyższa), a nie osiem rzędów wielkości różnicy."""
    for granica, nazwa in progi:
        if wartosc <= granica:
            return nazwa
    return progi[-1][1]


PROGI_WARSTW = [(5, '--dn-warstwa-tresc'), (60, '--dn-warstwa-przyklejone'),
                (250, '--dn-warstwa-panel'), (2000, '--dn-warstwa-nakladka'),
                (9000, '--dn-warstwa-okno'), (9999, '--dn-warstwa-dymek'),
                (10 ** 9, '--dn-warstwa-powiadomienie')]


def przebieg_promienie(tekst: str, licznik: dict) -> str:
    wzor = re.compile(r'(border(?:-[a-z]+)*-radius\s*:\s*)([^;}"\'\n]+)')

    def zamien(m):
        prefiks, wartosc = m.group(1), m.group(2)
        if '%' in wartosc or 'var(' in wartosc or 'calc(' in wartosc:
            return m.group(0)
        # !important zdejmujemy na czas podmiany i przywracamy — usunięcie
        # wymuszenia ważności zmienia kaskadę i należy do osobnej roboty.
        waga = ''
        if '!important' in wartosc:
            wartosc, waga = wartosc.split('!important')[0], ' !important'
        czesci = wartosc.split()
        nowe = []
        for c in czesci:
            liczba = re.fullmatch(r'([0-9.]+)px', c)
            if liczba:
                nazwa = najblizszy(float(liczba.group(1)), PROMIENIE)
                nowe.append(f'var({nazwa})')
                licznik[c] = licznik.get(c, 0) + 1
            elif c == '0':
                nowe.append(c)
            else:
                return m.group(0)
        return prefiks + ' '.join(nowe) + waga

    return wzor.sub(zamien, tekst)


PIERWSZY_ROZMIAR = re.compile(r'(?<![0-9.])([0-9.]+)px')


def przebieg_pismo(tekst: str, licznik: dict) -> str:
    """Stopień pisma bywa zapisany dwojako: jako font-size i jako pierwsza
    długość skrótu font. W skrócie długość przed ukośnikiem to rozmiar,
    za ukośnikiem interlinia — podmieniamy wyłącznie pierwszą."""
    wzor_pelny = re.compile(r'(font-size\s*:\s*)([0-9.]+)px')
    wzor_skrot = re.compile(r'(font\s*:\s*)([^;}"\'\n]*)')

    def zamien_pelny(m):
        nazwa = najblizszy(float(m.group(2)), PISMO)
        licznik[m.group(2) + 'px'] = licznik.get(m.group(2) + 'px', 0) + 1
        return f'{m.group(1)}var({nazwa})'

    def zamien_skrot(m):
        prefiks, wartosc = m.group(1), m.group(2)
        trafienie = PIERWSZY_ROZMIAR.search(wartosc)
        if not trafienie:
            return m.group(0)
        nazwa = najblizszy(float(trafienie.group(1)), PISMO)
        licznik[trafienie.group(1) + 'px'] = licznik.get(trafienie.group(1) + 'px', 0) + 1
        return prefiks + wartosc[:trafienie.start()] + f'var({nazwa})' + wartosc[trafienie.end():]

    return wzor_skrot.sub(zamien_skrot, wzor_pelny.sub(zamien_pelny, tekst))


WZOR_WARSTWY = re.compile(r'(z-index\s*:\s*)(-?[0-9]+)')
_mapa_warstw = {}


def zbuduj_mape_warstw(pliki: list) -> dict:
    """Sam podział na osiem poziomów zlepiłby wartości, które dziś różnicują
    kolejność w jednym kontekście układania (1 nad 2, 9000 pod 9100). Dlatego
    poziom niesie nazwa, a kolejność wewnątrz poziomu — przesunięcie równe
    randze wartości w tym poziomie. Kolejność zostaje, liczby znikają."""
    poziomy = {}
    for sciezka in pliki:
        if not sciezka.exists():
            continue
        for m in WZOR_WARSTWY.finditer(sciezka.read_text(encoding='utf-8')):
            wartosc = int(m.group(2))
            poziomy.setdefault(po_progach(wartosc, PROGI_WARSTW), set()).add(wartosc)

    mapa = {}
    for nazwa, wartosci in poziomy.items():
        for ranga, wartosc in enumerate(sorted(wartosci)):
            mapa[wartosc] = (f'var({nazwa})' if ranga == 0
                             else f'calc(var({nazwa}) + {ranga})')
    return mapa


def przebieg_warstwy(tekst: str, licznik: dict) -> str:
    def zamien(m):
        wartosc = int(m.group(2))
        licznik[m.group(2)] = licznik.get(m.group(2), 0) + 1
        return f'{m.group(1)}{_mapa_warstw[wartosc]}'

    return WZOR_WARSTWY.sub(zamien, tekst)


def przebieg_przejscia(tekst: str, licznik: dict) -> str:
    """`transition: all` przelicza każdą zmienioną właściwość, w tym układ.
    Zamieniamy na wykaz właściwości faktycznie animowanych w tym projekcie."""
    wzor = re.compile(r'transition\s*:\s*all\b([^;}"\'\n]*)')
    wlasciwosci = ('background-color, border-color, color, box-shadow, '
                   'opacity, transform, filter')

    def zamien(m):
        reszta = m.group(1).strip()
        licznik['transition: all'] = licznik.get('transition: all', 0) + 1
        if not reszta:
            return f'transition: {wlasciwosci} .18s'
        return f'transition: {", ".join(f"{w.strip()} {reszta}" for w in wlasciwosci.split(","))}'

    return wzor.sub(zamien, tekst)


PRZEBIEGI = {
    'promienie': przebieg_promienie,
    'pismo': przebieg_pismo,
    'warstwy': przebieg_warstwy,
    'przejscia': przebieg_przejscia,
}


def main() -> int:
    if len(sys.argv) < 2 or sys.argv[1] not in PRZEBIEGI:
        print(__doc__)
        return 2
    nazwa = sys.argv[1]
    zapis = '--zapisz' in sys.argv
    funkcja = PRZEBIEGI[nazwa]

    if nazwa == 'warstwy':
        global _mapa_warstw
        _mapa_warstw = zbuduj_mape_warstw([BAZA / p for p in PLIKI_HUB])
        print(f'  poziomów w użyciu: '
              f'{len({v.split("+")[0] for v in _mapa_warstw.values()})}, '
              f'wartości wejściowych: {len(_mapa_warstw)}')

    razem = {}
    for plik in PLIKI_HUB:
        sciezka = BAZA / plik
        if not sciezka.exists():
            continue
        tekst = sciezka.read_text(encoding='utf-8')
        licznik = {}
        nowy = funkcja(tekst, licznik)
        if licznik:
            print(f'  {plik}: {sum(licznik.values())} podmian')
            for k, v in licznik.items():
                razem[k] = razem.get(k, 0) + v
        if zapis and nowy != tekst:
            sciezka.write_text(nowy, encoding='utf-8')

    print(f'\nprzebieg „{nazwa}" — {sum(razem.values())} podmian, '
          f'{len(razem)} różnych wartości wejściowych')
    for k, v in sorted(razem.items(), key=lambda x: -x[1])[:30]:
        print(f'    {k:>12}  ×{v}')
    print('ZAPISANO' if zapis else 'przebieg suchy — nic nie zapisano')
    return 0


if __name__ == '__main__':
    sys.exit(main())
