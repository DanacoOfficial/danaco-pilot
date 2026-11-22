#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Kontrola świeżości wyniku budowy.

Wynik budowy (assets/zbudowane/podstawa.js) leży w repozytorium, bo
aplikacja nie ma kroku wdrożeniowego — serwer oddaje pliki wprost
z katalogu roboczego, a świeży klon ma wystartować bez `npm install`
(ustalenie K-01). Cena tej wygody to możliwość rozjechania się wyniku
ze źródłem: ktoś poprawia moduł w zrodlo/, zapomina zbudować i na
ekranie dalej działa stara postać.

Kontrola liczy sumę SHA-256 ze wszystkich źródeł w zrodlo/ oraz z konfiguracji
obu budów (podstawa Huba i część wspólna z E-Adminem) i porównuje ją z sumą
zapisaną obok wyników przy ostatniej budowie. Rozjazd zatrzymuje rewizję.

    python3 narzedzia/kontrola-budowy.py           # sprawdź
    python3 narzedzia/kontrola-budowy.py --zapisz  # zapisz sumę po budowie

Kod wyjścia: 0 — zgodne, 1 — rozjazd albo brak wyniku budowy.
"""
import hashlib
import sys
from pathlib import Path

KORZEN = Path(__file__).resolve().parent.parent
ZRODLO = KORZEN / "zrodlo"
ZBUDOWANE = KORZEN / "assets" / "zbudowane"
# Dwa wyniki: podstawa Huba i część wspólna z E-Adminem.
WYNIKI = [ZBUDOWANE / "podstawa.js", ZBUDOWANE / "wspolne.js"]
SUMA = ZBUDOWANE / "budowa.suma"
KONFIGURACJE = [KORZEN / "vite.config.js", KORZEN / "vite.wspolne.config.js",
                KORZEN / "vite.pomocnicze.js"]


def zrodla():
    """Pliki wchodzące do sumy — źródła modułów i konfiguracje budowy."""
    pliki = sorted(ZRODLO.rglob("*.js")) if ZRODLO.is_dir() else []
    pliki += [k for k in KONFIGURACJE if k.exists()]
    return pliki


def brakujace():
    return [w for w in WYNIKI if not w.exists()]


def suma_zrodel():
    h = hashlib.sha256()
    for plik in zrodla():
        # Nazwa wchodzi do sumy: przeniesienie treści między plikami też
        # jest zmianą, którą trzeba przebudować.
        h.update(plik.relative_to(KORZEN).as_posix().encode("utf-8"))
        h.update(b"\0")
        h.update(plik.read_bytes())
        h.update(b"\0")
    return h.hexdigest()


def zapisz():
    brak = brakujace()
    if brak:
        print("✗ brak wyniku budowy: "
              + ", ".join(str(w.relative_to(KORZEN)) for w in brak))
        return 1
    SUMA.write_text(suma_zrodel() + "\n", encoding="utf-8")
    print(f"  suma zapisana: {SUMA.relative_to(KORZEN)}")
    return 0


def sprawdz():
    pliki = zrodla()
    if not pliki:
        print("  brak źródeł podstawy — nie ma czego sprawdzać")
        return 0
    brak = brakujace()
    if brak:
        print("✗ brak wyniku budowy ("
              + ", ".join(str(w.relative_to(KORZEN)) for w in brak)
              + "). Uruchom: npm run buduj")
        return 1
    if not SUMA.exists():
        print(f"✗ brak sumy kontrolnej ({SUMA.relative_to(KORZEN)}). Uruchom: npm run buduj")
        return 1
    zapisana = SUMA.read_text(encoding="utf-8").strip()
    biezaca = suma_zrodel()
    if zapisana != biezaca:
        print("✗ wynik budowy nie odpowiada źródłom w zrodlo/. Uruchom: npm run buduj")
        print(f"  zapisana: {zapisana[:16]}…  bieżąca: {biezaca[:16]}…")
        return 1
    opis = " · ".join(f"{w.name} {w.stat().st_size / 1024:.0f} KiB" for w in WYNIKI)
    print(f"  budowa świeża — {len(pliki)} źródeł → {opis}")
    return 0


if __name__ == "__main__":
    sys.exit(zapisz() if "--zapisz" in sys.argv[1:] else sprawdz())
