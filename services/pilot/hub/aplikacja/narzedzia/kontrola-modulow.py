#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Miara postępu paczki FUND-02: ile bazy przeszło na moduły ES.

Paczka nie ma dnia, w którym „się kończy" — ma kierunek. Klasyczne
skrypty dzielące jedną przestrzeń globalną ustępują modułom plik po
pliku, a warstwa zgodności (zrodlo/zgodnosc.js) ubywa razem z nimi.
Bez liczby ten ruch jest niesprawdzalny: każda sesja twierdziłaby, że
„sporo przeszło".

Narzędzie liczy cztery rzeczy i nie ocenia żadnej — ocena należy do
porównania z poprzednim pomiarem:

  1. wiersze w modułach (zrodlo/) wobec wierszy w klasycznych skryptach;
  2. znaczniki <script> w powłokach — ile ich zostało;
  3. nazwy globalne wystawiane przez warstwę zgodności i liczbę odwołań
     do każdej z nich (to jest praca, która została do wykonania);
  4. reguła no-undef: ile plików jest nią objętych;
  5. sześć największych plików i ich udział — bo to w nich siedzi główna
     część paczki i to ich kurczenie się jest właściwym postępem;
  6. własne definicje `esc` poza kanonem — ile ich zostało i ile z nich
     deleguje już do `zrodlo/wartosci-html.js`.

    python3 narzedzia/kontrola-modulow.py

Kod wyjścia zawsze 0 — to pomiar, nie bramka.
"""
import re
import sys
from pathlib import Path

KORZEN = Path(__file__).resolve().parent.parent
ZRODLO = KORZEN / "zrodlo"
# Nazwy globalne nadają dwa miejsca: warstwa zgodności podstawy Huba
# oraz punkt wejścia części wspólnej z E-Adminem.
GRANICE = [ZRODLO / "zgodnosc.js", ZRODLO / "wejscie-wspolne.js"]

POWLOKI = ["DanacoHub.redesign.html", "eadmin.html", "terminal.html"]

# Pliki spoza warstwy frontowej Hub/E-Admin — nie wchodzą do miary.
# Webmail to osobna aplikacja z własnym cyklem życia — nie wchodzi do miary.
POMIJANE = {"poczta_client.js"}


def wiersze(plik: Path) -> int:
    try:
        return len(plik.read_text(encoding="utf-8", errors="replace").splitlines())
    except OSError:
        return 0


def klasyczne():
    return sorted(p for p in KORZEN.glob("*.js") if p.name not in POMIJANE)


def modulowe():
    return sorted(ZRODLO.rglob("*.js")) if ZRODLO.is_dir() else []


def nazwy_globalne():
    """Nazwy, które granice wystawiają na `window`."""
    nazwy = set()
    for plik in GRANICE:
        if not plik.exists():
            continue
        # Nie tylko nazwy z przedrostkiem `__danaco`: granice wystawiają też
        # `DanacoStudioParser` i `DanacoMostParser`, a przy kolejnych
        # migracjach dojdą następne nazwy odziedziczone po skryptach.
        nazwy |= set(re.findall(r"window\.([A-Za-z_$][\w$]*)\s*=",
                                plik.read_text(encoding="utf-8")))
    return sorted(nazwy)


def nadpisania(nazwa: str, pliki):
    """Klasyczne skrypty, które PRZYPISUJĄ nazwę z granicy.

    Po wyjęciu funkcji do modułu w pliku źródłowym zostaje osłona wołająca
    `window.NAZWA(…)`. Jeżeli obok zostanie stare `window.NAZWA = osłona`,
    nazwa wskaże z powrotem na osłonę i wywołanie zapętli się. Zdarzyło się
    to raz, przy wyjmowaniu kontekstu sprawy z hub-protokol.js — stąd pomiar.
    """
    wzor = re.compile(r"window\." + re.escape(nazwa) + r"\s*=(?!=)")
    return [p.name for p in pliki if wzor.search(
        p.read_text(encoding="utf-8", errors="replace"))]


def odwolania(nazwa: str, pliki):
    """Ile plików i ile miejsc woła daną nazwę globalną."""
    wzor = re.compile(r"\b" + re.escape(nazwa) + r"\b")
    plikow = 0
    miejsc = 0
    for p in pliki:
        try:
            trafienia = len(wzor.findall(p.read_text(encoding="utf-8", errors="replace")))
        except OSError:
            continue
        if trafienia:
            plikow += 1
            miejsc += trafienia
    return plikow, miejsc


def znaczniki_powlok():
    """Znaczniki <script src> oraz ręczne znaczniki wersji (`?v=…`).

    Te drugie mają być zerem: serwer wysyła dla plików statycznych
    `Last-Modified` i `Cache-Control: no-cache`, więc zmiana pliku na dysku
    unieważnia kopię przeglądarki sama. Ręczny znacznik nic nie dodaje,
    a psuje klucz w warstwie dostępu do danych (ustalenie I-01).
    """
    wynik = []
    for nazwa in POWLOKI:
        plik = KORZEN / nazwa
        if not plik.exists():
            continue
        tresc = plik.read_text(encoding="utf-8", errors="replace")
        wynik.append((
            nazwa,
            len(re.findall(r"<script\b[^>]*\bsrc=", tresc)),
            len(re.findall(r'(?:src|href)="[^"]*\?[^"]*"', tresc)),
        ))
    return wynik


def main():
    k = klasyczne()
    m = modulowe()
    wk = sum(wiersze(p) for p in k)
    wm = sum(wiersze(p) for p in m)
    razem = wk + wm

    print("═══ POSTĘP FUND-02 — moduły ES wobec klasycznych skryptów ═══")
    print(f"  moduły (zrodlo/)      {len(m):3d} plików · {wm:6d} wierszy")
    print(f"  klasyczne skrypty     {len(k):3d} plików · {wk:6d} wierszy")
    if razem:
        print(f"  udział modułów        {100 * wm / razem:5.1f}% wierszy warstwy frontowej")

    print()
    print("═══ POWŁOKI ═══")
    print(f"  {'plik':28s} {'<script src>':>12s} {'ręczne ?v=':>11s}")
    suma_wersji = 0
    for nazwa, ile, wersje in znaczniki_powlok():
        suma_wersji += wersje
        print(f"  {nazwa:28s} {ile:12d} {wersje:11d}")
    if suma_wersji:
        print(f"  ✗ {suma_wersji} ręcznych znaczników wersji — serwer i tak "
              f"rewaliduje po Last-Modified (I-01)")

    globalne = nazwy_globalne()
    print()
    print("═══ WARSTWA ZGODNOŚCI — co jeszcze jej potrzebuje ═══")
    if not globalne:
        print("  warstwa zgodności pusta — cała baza na modułach")
    else:
        # Odwołania szukamy tam, gdzie mogą być: klasyczne skrypty i powłoki.
        pliki = k + [KORZEN / n for n in POWLOKI if (KORZEN / n).exists()]
        suma_miejsc = 0
        zderzenia = []
        for nazwa in globalne:
            plikow, miejsc = odwolania(nazwa, pliki)
            suma_miejsc += miejsc
            kolizja = nadpisania(nazwa, pliki)
            zderzenia += [(nazwa, p) for p in kolizja]
            print(f"  window.{nazwa:20s} {plikow:3d} plików · {miejsc:4d} odwołań"
                  + (f"  ✗ NADPISANE w {', '.join(kolizja)}" if kolizja else ""))
        print(f"  ─── razem {suma_miejsc} odwołań do przepisania, zanim zgodność zniknie")
        if zderzenia:
            print("  ✗ nazwa z granicy przypisana w klasycznym skrypcie — "
                  "wskaże z powrotem na osłonę i zapętli wywołanie")

    print()
    print("═══ SZEŚĆ NAJWIĘKSZYCH PLIKÓW ═══")
    najwieksze = sorted(k, key=wiersze, reverse=True)[:6]
    suma_najwiekszych = sum(wiersze(p) for p in najwieksze)
    for plik in najwieksze:
        print(f"  {plik.name:28s} {wiersze(plik):6d}")
    if razem:
        print(f"  ─── razem {suma_najwiekszych} wierszy, "
              f"{100 * suma_najwiekszych / razem:.0f}% warstwy frontowej")

    print()
    print("═══ WŁASNE DEFINICJE `esc` ═══")
    definicja = re.compile(r"(?:function|const)\s+esc(?:apeHtml)?\s*[=(]")
    wszystkie = 0
    delegujace = 0
    for plik in sorted(KORZEN.glob("*.js")):
        if plik.name in POMIJANE:
            continue
        tresc = plik.read_text(encoding="utf-8", errors="replace")
        ile = len(definicja.findall(tresc))
        if not ile:
            continue
        wszystkie += ile
        if "__danacoWTekscie" in tresc:
            delegujace += ile
    print(f"  definicji łącznie:        {wszystkie:3d}")
    print(f"  delegujących do kanonu:   {delegujace:3d}")
    print(f"  z własną implementacją:   {wszystkie - delegujace:3d}  ← ta liczba ma maleć")

    print()
    print("═══ REGUŁA no-undef ═══")
    print(f"  objęte:    {len(m):3d} plików (zrodlo/)")
    print(f"  wyłączone: {len(k):3d} plików (wspólna przestrzeń globalna)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
