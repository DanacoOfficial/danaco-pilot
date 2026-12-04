#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Kontrola zamknięcia systemu tokenów.

Dla każdej warstwy interfejsu zbiera nazwy zmiennych CSS użytych w plikach,
które ta warstwa ładuje, i odejmuje od nich nazwy w tej warstwie zdefiniowane.
Różnica pusta = system zamknięty. Kryterium odbioru paczki FUND-03, punkt 1.

Użycie:  python3 narzedzia/kontrola-tokenow.py [--pelny]
Kod wyjścia: 0 — zamknięty, 1 — zostały nazwy bez definicji.
"""
import re
import sys
from pathlib import Path

BAZA = Path(__file__).resolve().parent.parent

UZYCIE = re.compile(r'var\(\s*(--[A-Za-z0-9_-]+)\s*[,)]')
# Definicją jest każde przypisanie nazwy: w regule CSS, w atrybucie style
# budowanym w szablonie i w setProperty.
DEFINICJA = re.compile(r'(?<![-\w])(--[A-Za-z0-9_-]+)\s*:')
DEF_JS = re.compile(r"""setProperty\(\s*['"](--[A-Za-z0-9_-]+)['"]""")
KOMENTARZ_BLOK = re.compile(r'/\*.*?\*/', re.S)
BLOK_PILOTA = re.compile(r'html\[data-modul="pilot"\]\s*\{.*?\n\}', re.S)

WARSTWY = {
    'Hub': {
        'powloka': 'DanacoHub.redesign.html',
        'skrypty': 'z powloki',
    },
    'E-Admin': {
        'powloka': 'eadmin.html',
        'skrypty': 'z powloki',
    },
    'Terminal': {
        'powloka': 'terminal.html',
        'skrypty': 'z powloki',
    },
}

WZOR_SKRYPT = re.compile(r'<script[^>]+src="/([^"?]+)')
WZOR_ARKUSZ = re.compile(r'<link[^>]+rel="stylesheet"[^>]+href="/([^"?]+)')


def czytaj(sciezka: Path, warstwa: str = '') -> str:
    try:
        tekst = sciezka.read_text(encoding='utf-8', errors='replace')
    except OSError:
        return ''
    # Mapa modułu Pilot obowiązuje wyłącznie w dokumencie z data-modul="pilot";
    # dla pozostałych warstw jej treść nie istnieje.
    if warstwa not in ('', 'E-Admin') and sciezka.name == 'mostek-tokeny.css':
        tekst = BLOK_PILOTA.sub('', tekst)
    return KOMENTARZ_BLOK.sub(' ', tekst)


def zbadaj(nazwa: str, opis: dict) -> tuple:
    powloka = BAZA / opis['powloka']
    tresc_powloki = czytaj(powloka, nazwa)
    skrypty = [BAZA / s for s in WZOR_SKRYPT.findall(tresc_powloki)]
    # Arkusze bierzemy z samej powłoki — wykaz wpisany w narzędzie rozjeżdżał
    # się z rzeczywistością przy każdej zmianie zestawu arkuszy.
    arkusze = [BAZA / a for a in WZOR_ARKUSZ.findall(tresc_powloki)]

    zdefiniowane, uzyte = set(), {}

    def dodaj_uzycia(tekst: str, gdzie: str):
        for m in UZYCIE.finditer(tekst):
            uzyte.setdefault(m.group(1), set()).add(gdzie)

    for plik in [powloka, *arkusze, *skrypty]:
        if not plik.exists():
            continue
        tekst = czytaj(plik, nazwa)
        gdzie = plik.relative_to(BAZA).as_posix()
        dodaj_uzycia(tekst, gdzie)
        zdefiniowane.update(DEFINICJA.findall(tekst))
        zdefiniowane.update(DEF_JS.findall(tekst))

    brakujace = {t: g for t, g in sorted(uzyte.items()) if t not in zdefiniowane}
    return len(skrypty), len(uzyte), len(zdefiniowane), brakujace


def main() -> int:
    pelny = '--pelny' in sys.argv
    wynik = 0
    for nazwa, opis in WARSTWY.items():
        skryptow, uzytych, zdefiniowanych, brakujace = zbadaj(nazwa, opis)
        print(f'\n══ {nazwa} ══ ({opis["powloka"]}, {skryptow} skryptów)')
        print(f'   nazw użytych: {uzytych} · zdefiniowanych: {zdefiniowanych} · '
              f'bez definicji: {len(brakujace)}')
        if brakujace:
            wynik = 1
            for token, gdzie in brakujace.items():
                miejsca = ', '.join(sorted(gdzie)[:3 if not pelny else 99])
                if not pelny and len(gdzie) > 3:
                    miejsca += f' (+{len(gdzie) - 3})'
                print(f'     ✗ {token:28s} {miejsca}')
    print()
    print('SYSTEM ZAMKNIĘTY' if wynik == 0 else 'ZOSTAŁY NAZWY BEZ DEFINICJI')
    return wynik


if __name__ == '__main__':
    sys.exit(main())
