#!/usr/bin/env python3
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


def main() -> int:
    baza = caly_tekst()
    pliki = sorted(
        (p for p in KORZEN.glob("*.js") if p.name not in POMIJANE),
        key=lambda p: len(p.read_text(encoding="utf-8", errors="replace").splitlines()),
        reverse=True,
    )[:ILE_PLIKOW]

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
    return 0


if __name__ == "__main__":
    sys.exit(main())
