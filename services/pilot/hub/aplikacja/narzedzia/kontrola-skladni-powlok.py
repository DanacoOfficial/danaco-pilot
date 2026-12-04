#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Składnia bloków skryptowych wpisanych wprost w powłoki.

Bramka przed rewizją sprawdza `node --check` na plikach `*.js` i na modułach
w `zrodlo/`. Nie sprawdza tego, co siedzi w `<script>` bez `src` — a w powłoce
Huba jest tam 2 156 wierszy. Literówka w tym miejscu nie wywraca jednego
widoku, tylko całą powłokę: przeglądarka przerywa wykonanie bloku, a wszystko,
co ten blok definiuje, przestaje istnieć.

Komentarze HTML są usuwane przed szukaniem, bo w powłoce stoi opis
„Ładuje (sekcja <script> u dołu): …", który wyglądałby jak blok skryptu.

    python3 narzedzia/kontrola-skladni-powlok.py

Kod wyjścia: 0 — wszystkie bloki parsują się, 1 — któryś nie.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

KORZEN = Path(__file__).resolve().parent.parent
POWLOKI = ["DanacoHub.redesign.html", "eadmin.html", "terminal.html"]

KOMENTARZ = re.compile(r"<!--[\s\S]*?-->")
BLOK = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>", re.I)


def main() -> int:
    wynik = 0
    for nazwa in POWLOKI:
        plik = KORZEN / nazwa
        if not plik.exists():
            continue
        tresc = KOMENTARZ.sub("", plik.read_text(encoding="utf-8", errors="replace"))
        bloki = BLOK.findall(tresc)
        print(f"  {nazwa}: {len(bloki)} bloków wpisanych wprost")
        for i, blok in enumerate(bloki, 1):
            if not blok.strip():
                continue
            with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False,
                                             encoding="utf-8") as f:
                f.write(blok)
                sciezka = f.name
            proces = subprocess.run(["node", "--check", sciezka],
                                    capture_output=True, text=True)
            os.unlink(sciezka)
            wierszy = len(blok.splitlines())
            if proces.returncode:
                print(f"     ✗ blok {i} ({wierszy} wierszy) nie parsuje się:")
                for w in proces.stderr.splitlines()[:4]:
                    print(f"       {w}")
                wynik = 1
            else:
                print(f"     ✓ blok {i} ({wierszy} wierszy)")
    return wynik


if __name__ == "__main__":
    sys.exit(main())
