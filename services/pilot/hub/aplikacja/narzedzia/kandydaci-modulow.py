#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Wskazanie kawałków, które da się wyjąć z dużych plików do zrodlo/.

Sześć plików niesie 42% wierszy warstwy frontowej i to w nich siedzi główna
część paczki FUND-02. Przenoszenie ich w całości nie ma sensu — są warstwą
widoku, wplecioną w drzewo dokumentu. Sens ma wyjmowanie z nich tego, co
samodzielne, aż zostanie sama warstwa widoku.

„Samodzielne" znaczy tu: funkcja, która nie dotyka drzewa dokumentu ani
przestrzeni globalnej. Taka daje się przenieść bez zmiany zachowania i —
co ważniejsze — daje się przetestować w Node, bez przeglądarki. Dwa
dotychczasowe wyjęcia (parser mostu z hub-czat.js, renderer markdown
z hub-protokol.js) miały dokładnie tę cechę.

Rozpoznanie jest przybliżone i takie ma być: to wykaz miejsc do obejrzenia,
nie lista poleceń. Funkcja bez `document` i `window` może wołać inną, która
ich używa — narzędzie tego nie prześledzi.

    python3 narzedzia/kandydaci-modulow.py [ile-plikow]

Kod wyjścia zawsze 0 — to rozpoznanie, nie bramka.
"""
import re
import sys
from pathlib import Path

KORZEN = Path(__file__).resolve().parent.parent
POMIJANE = {"poczta_client.js"}
MINIMALNA_DLUGOSC = 8      # krótsza funkcja nie jest warta osobnego modułu
ILE_PLIKOW = int(sys.argv[1]) if len(sys.argv) > 1 else 6

# Ślady zależności od przeglądarki. `console` nie jest tu problemem —
# działa w Node tak samo.
PRZEGLADARKA = re.compile(
    r"\b(document|window|localStorage|sessionStorage|fetch|alert|confirm|"
    r"getComputedStyle|requestAnimationFrame|navigator|location)\b")

# Deklaracja funkcji na poziomie wnętrza IIFE: dwa znaki wcięcia.
DEKLARACJA = re.compile(r"^  (?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(")


def koniec_funkcji(wiersze, poczatek):
    """Numer wiersza, w którym domyka się klamra funkcji.

    Liczenie klamer z pominięciem tego, co jest w cudzysłowie albo
    w komentarzu — bez tego jednowierszowa funkcja „połykała" kilkadziesiąt
    kolejnych wierszy aż do pierwszego samotnego „  }".
    """
    glebokosc = 0
    zaczeta = False
    i = poczatek
    while i < len(wiersze):
        w = wiersze[i]
        cudzyslow = None
        j = 0
        while j < len(w):
            z = w[j]
            if cudzyslow:
                if z == "\\":
                    j += 2
                    continue
                if z == cudzyslow:
                    cudzyslow = None
            elif z in "\"'`":
                cudzyslow = z
            elif z == "/" and j + 1 < len(w) and w[j + 1] == "/":
                break                      # reszta wiersza to komentarz
            elif z == "{":
                glebokosc += 1
                zaczeta = True
            elif z == "}":
                glebokosc -= 1
                if zaczeta and glebokosc == 0:
                    return i
            j += 1
        i += 1
    return len(wiersze) - 1


GRANICA = re.compile(r"^  (?:async\s+)?(?:function|const|let|var|class)\s|^  /[/*]|^\}\)")


def nastepna_deklaracja(wiersze, poczatek):
    """Wiersz przed następną konstrukcją najwyższego poziomu."""
    for i in range(poczatek + 1, len(wiersze)):
        if GRANICA.match(wiersze[i]):
            return i - 1
    return len(wiersze) - 1


def funkcje(tresc: str):
    """Funkcje najwyższego poziomu wewnątrz IIFE, z ich treścią."""
    wiersze = tresc.splitlines()
    znalezione = []
    i = 0
    while i < len(wiersze):
        m = DEKLARACJA.match(wiersze[i])
        if not m:
            i += 1
            continue
        # Dwa oszacowania końca i to bliższe wygrywa. Licznik klamer gubi
        # się na wyrażeniach regularnych (znak cudzysłowu wewnątrz wzorca
        # wygląda dla niego jak początek napisu), a próg „następna
        # deklaracja najwyższego poziomu" bywa za daleki przy funkcji
        # zagnieżdżonej — razem trzymają się granic.
        j = min(koniec_funkcji(wiersze, i), nastepna_deklaracja(wiersze, i))
        znalezione.append((m.group(1), i + 1, wiersze[i:j + 1]))
        i = j + 1
    return znalezione


def caly_tekst() -> str:
    """Wszystkie skrypty i powłoki — do sprawdzenia, czy funkcję ktoś woła."""
    czesci = []
    for wzor in ("*.js", "*.html"):
        for p in sorted(KORZEN.glob(wzor)):
            if p.name not in POMIJANE:
                czesci.append(p.read_text(encoding="utf-8", errors="replace"))
    return "\n".join(czesci)


def martwa(nazwa: str, baza: str) -> bool:
    """Nazwa pada w całej bazie tylko w swojej deklaracji (jak w kontrola-martwych.py).

    Bez tego sprawdzenia wykaz stawiał na czele osiem funkcji `renderAnaliza*`
    z hub-protokol.js — i pierwsze wydanie sprawozdania wskazało je jako
    punkt startowy. Żadna nie jest wołana: wyjęcie ich do modułu byłoby
    przenoszeniem martwego kodu, a decyzja o usunięciu należy do Operatora."""
    return len(re.findall(r"\b" + re.escape(nazwa) + r"\b", baza)) == 1


def main() -> int:
    duze = sorted(
        (p for p in KORZEN.glob("*.js") if p.name not in POMIJANE),
        key=lambda p: len(p.read_text(encoding="utf-8", errors="replace").splitlines()),
        reverse=True,
    )[:ILE_PLIKOW]
    baza = caly_tekst()

    print("═══ KAWAŁKI DO WYJĘCIA — funkcje bez drzewa dokumentu ═══")
    razem_funkcji = 0
    razem_wierszy = 0
    razem_martwych = 0
    for plik in duze:
        tresc = plik.read_text(encoding="utf-8", errors="replace")
        wszystkie = funkcje(tresc)
        bez_przegladarki = [
            (nazwa, nr, ciało) for nazwa, nr, ciało in wszystkie
            if len(ciało) >= MINIMALNA_DLUGOSC
            and not PRZEGLADARKA.search("\n".join(ciało))
        ]
        czyste = [f for f in bez_przegladarki if not martwa(f[0], baza)]
        razem_martwych += len(bez_przegladarki) - len(czyste)
        wierszy_pliku = len(tresc.splitlines())
        print(f"\n  ── {plik.name}  ({wierszy_pliku} wierszy, "
              f"{len(wszystkie)} funkcji najwyższego poziomu) ──")
        if not czyste:
            print("     brak funkcji bez zależności od przeglądarki")
            continue
        for nazwa, nr, ciało in sorted(czyste, key=lambda x: -len(x[2])):
            print(f"     {plik.name}:{nr:<5d} {nazwa:32s} {len(ciało):4d} wierszy")
            razem_funkcji += 1
            razem_wierszy += len(ciało)

    print()
    print(f"  ─── {razem_funkcji} funkcji · {razem_wierszy} wierszy "
          f"do wyjęcia bez dotykania drzewa dokumentu")
    print(f"      pominięto {razem_martwych} funkcji, których nikt nie woła "
          f"(wykaz: npm run martwe)")
    print("      (rozpoznanie przybliżone — każdą trzeba przeczytać przed wyjęciem)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
