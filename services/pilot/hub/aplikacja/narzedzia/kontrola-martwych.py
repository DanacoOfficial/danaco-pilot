#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Funkcje zadeklarowane i nigdy nie wołane.

Audyt zmierzył eksporty bez odwołań (`I-22`: 248 z 522 w warstwie Hub).
Ten pomiar dotyczy czegoś gorszego: funkcji zadeklarowanych WEWNĄTRZ pliku,
których nikt nie woła — ani ten plik, ani żaden inny, ani powłoka. Eksportu
bez odwołań da się przynajmniej użyć; tego nie da się użyć wcale, dopóki
ktoś nie dopisze wywołania.

Rozpoznanie: nazwa funkcji zadeklarowanej na poziomie wnętrza IIFE
występuje w całej bazie (skrypty + powłoki) dokładnie raz — czyli tylko
w swojej deklaracji. Nazwy krótsze niż cztery znaki są pomijane, bo dają
za dużo przypadkowych trafień.

Czego pomiar NIE widzi: wywołania budowanego z łańcucha znakowego
(`window['render' + x]()`). Takie w tej bazie występują, więc lista jest
wskazaniem do przeczytania, a nie wyrokiem — stąd kod wyjścia zawsze 0.

    python3 narzedzia/kontrola-martwych.py [ile-plikow]
"""
import re
import sys
from pathlib import Path

KORZEN = Path(__file__).resolve().parent.parent
POMIJANE = {"poczta_client.js"}
ILE_PLIKOW = int(sys.argv[1]) if len(sys.argv) > 1 else 6
MIN_DLUGOSC_NAZWY = 4

DEKLARACJA = re.compile(r"^  (?:async\s+)?function\s+([A-Za-z_$][\w$]{3,})\s*\(")


def caly_tekst():
    czesci = []
    for wzor in ("*.js", "*.html"):
        for p in sorted(KORZEN.glob(wzor)):
            if p.name in POMIJANE:
                continue
            czesci.append(p.read_text(encoding="utf-8", errors="replace"))
    return "\n".join(czesci)


def dlugosc_funkcji(wiersze, poczatek):
    j = poczatek + 1
    while j < len(wiersze) and wiersze[j] != "  }":
        j += 1
    return j - poczatek + 1


KOMENTARZ = re.compile(r"^\s*(//|/\*|\*)")
IDENTYFIKATOR = re.compile(r"[A-Za-z_$][\w$]*")


def wiersze_wzmianek(baza: str, nazwy: set) -> dict:
    """Nazwa → wiersze bazy, w których pada. Jedno przejście po całej bazie."""
    indeks = {n: [] for n in nazwy}
    for w in baza.splitlines():
        for m in set(IDENTYFIKATOR.findall(w)):
            if m in indeks:
                indeks[m].append(w)
    return indeks


def main() -> int:
    baza = caly_tekst()
    pliki = sorted(
        (p for p in KORZEN.glob("*.js") if p.name not in POMIJANE),
        key=lambda p: len(p.read_text(encoding="utf-8", errors="replace").splitlines()),
        reverse=True,
    )[:ILE_PLIKOW]

    # Druga kategoria, ostrożna: nazwa pada poza deklaracją WYŁĄCZNIE
    # w wierszach, które w całości są komentarzem (`//`, `/*`, `*`).
    # Pierwsza kategoria liczy każdą wzmiankę jak wywołanie, więc taka
    # funkcja uchodziła za żywą — tak było z `renderAnalizaAudyt`
    # i `renderAnalizaRedaktor`. Wiersze z kodem i komentarzem naraz nie są
    # tu brane za komentarz: lepiej przeoczyć martwą funkcję niż uznać żywą
    # za martwą, bo ten wykaz jest podstawą decyzji o usuwaniu.
    zadeklarowane = set()
    for plik in pliki:
        for w in plik.read_text(encoding="utf-8", errors="replace").splitlines():
            m = DEKLARACJA.match(w)
            if m and len(m.group(1)) >= MIN_DLUGOSC_NAZWY:
                zadeklarowane.add(m.group(1))
    wzmianki = wiersze_wzmianek(baza, zadeklarowane)
    tylko_w_komentarzach = []

    print("═══ FUNKCJE ZADEKLAROWANE I NIGDY NIE WOŁANE ═══")
    razem_funkcji = 0
    razem_wierszy = 0
    for plik in pliki:
        wiersze = plik.read_text(encoding="utf-8", errors="replace").splitlines()
        martwe = []
        for i, w in enumerate(wiersze):
            m = DEKLARACJA.match(w)
            if not m:
                continue
            nazwa = m.group(1)
            if len(nazwa) < MIN_DLUGOSC_NAZWY:
                continue
            # Ile razy nazwa pada w całej bazie (deklaracja to jedno wystąpienie).
            if len(re.findall(r"\b" + re.escape(nazwa) + r"\b", baza)) == 1:
                martwe.append((nazwa, i + 1, dlugosc_funkcji(wiersze, i)))
                continue
            poza_deklaracja = [x for x in wzmianki.get(nazwa, [])
                               if not re.search(r"function\s+" + re.escape(nazwa) + r"\s*\(", x)]
            if poza_deklaracja and all(KOMENTARZ.match(x) for x in poza_deklaracja):
                tylko_w_komentarzach.append((plik.name, nazwa, i + 1, dlugosc_funkcji(wiersze, i)))
        if not martwe:
            print(f"\n  ── {plik.name} — brak")
            continue
        suma = sum(d for _, _, d in martwe)
        print(f"\n  ── {plik.name}  ({len(wiersze)} wierszy) — "
              f"{len(martwe)} funkcji, {suma} wierszy")
        for nazwa, nr, dlugosc in sorted(martwe, key=lambda x: -x[2]):
            print(f"     {plik.name}:{nr:<5d} {nazwa:34s} {dlugosc:4d} wierszy")
        razem_funkcji += len(martwe)
        razem_wierszy += suma

    print()
    print(f"  ─── {razem_funkcji} funkcji · {razem_wierszy} wierszy bez ani jednego wywołania")
    print("      (nazwa pada w całej bazie tylko w swojej deklaracji;")
    print("       wywołania budowanego z łańcucha pomiar nie widzi)")

    print("\n═══ WZMIANKOWANE WYŁĄCZNIE W KOMENTARZACH — prawdopodobnie martwe ═══")
    if not tylko_w_komentarzach:
        print("  brak")
    for nazwa_pliku, nazwa, nr, dlugosc in sorted(tylko_w_komentarzach, key=lambda x: -x[3]):
        print(f"     {nazwa_pliku}:{nr:<5d} {nazwa:34s} {dlugosc:4d} wierszy")
    print(f"  ─── {len(tylko_w_komentarzach)} funkcji · "
          f"{sum(x[3] for x in tylko_w_komentarzach)} wierszy — do przeczytania przed decyzją")
    return 0


if __name__ == "__main__":
    sys.exit(main())
