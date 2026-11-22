#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Odbicie stanu spraw — magazyn spraw aplikacji Danaco Hub.

Czyta repertorium systemu Danaco LexAI Pro (sprawy/*/pliki-rej/
{karta,mapa,rejestr}.json) i buduje magazyn spraw: jeden plik JSON, z którego
aplikacja Danaco Hub prezentuje stan spraw. Dla każdej sprawy: dane Karty
Sprawy (id, sygnatura, strona, status, linia procesowa, tryb interakcji,
termin reakcji, klauzula pilności), wersja Mapy Sprawy i liczba dokumentów,
ostatnie trzy wpisy Rejestru Sprawy oraz wykaz plików podfolderów
opracowania/ i pisma/ (nazwy i daty).

Zapis atomowy (plik tymczasowy + zamiana), ze znacznikiem czasu odbicia.

Zmienne środowiskowe:
    DANACO_REPERTORIUM   repertorium akt      (domyślnie /danaco-server/danaco-projects/danaco-pilot/environments/production/data/repertorium)
    DANACO_HUB_MAGAZYN   magazyn spraw        (domyślnie /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/magazyn-spraw.json)
    DANACO_HUB_INTERWAL  interwał odbicia, s  (domyślnie 10)

Tryby pracy:
    (domyślny)  praca ciągła z interwałem — pod usługę systemd,
    --raz       jednorazowe odbicie stanu i wyjście.

Dziennik pracy na wyjście standardowe (pod journal).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path

LICZBA_OSTATNICH_WPISOW = 3


# ── Otoczenie ────────────────────────────────────────────────────────────────

def sciezka_repertorium() -> Path:
    return Path(os.environ.get("DANACO_REPERTORIUM",
                               "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/repertorium"))


def sciezka_magazynu() -> Path:
    return Path(os.environ.get("DANACO_HUB_MAGAZYN",
                               "/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/magazyn-spraw.json"))


def interwal_s() -> int:
    return int(os.environ.get("DANACO_HUB_INTERWAL", "10"))


def teraz() -> str:
    return datetime.now().isoformat(timespec="seconds")


def dziennik(tresc: str) -> None:
    print(f"{teraz()} | {tresc}", flush=True)


# ── Odczyt teczki sprawy ─────────────────────────────────────────────────────

def wczytaj_json(sciezka: Path) -> dict | None:
    try:
        tresc = json.loads(sciezka.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return tresc if isinstance(tresc, dict) else None


def wykaz_plikow(katalog: Path) -> list[dict]:
    """Wykaz plików podfolderu teczki: nazwa i data ostatniej zmiany."""
    if not katalog.is_dir():
        return []
    wykaz = []
    for plik in sorted(katalog.iterdir(), key=lambda p: p.name):
        if not plik.is_file():
            continue
        wykaz.append({
            "plik": plik.name,
            "zmieniono": datetime.fromtimestamp(
                plik.stat().st_mtime).isoformat(timespec="seconds"),
        })
    return wykaz


def stan_sprawy(teczka: Path) -> dict:
    """Stan jednej sprawy z plików rejestrowych i podfolderów teczki."""
    rejestrowe = teczka / "pliki-rej"
    karta = wczytaj_json(rejestrowe / "karta.json")
    mapa = wczytaj_json(rejestrowe / "mapa.json")
    rejestr = wczytaj_json(rejestrowe / "rejestr.json")

    zastrzezenia = [nazwa for nazwa, tresc in (
        ("karta.json", karta), ("mapa.json", mapa), ("rejestr.json", rejestr),
    ) if tresc is None]
    karta = karta or {}
    mapa = mapa or {}
    rejestr = rejestr or {}
    wpisy = rejestr.get("wpisy")
    if not isinstance(wpisy, list):
        wpisy = []

    stan = {
        "teczka": teczka.name,
        "id": karta.get("id"),
        "sygnatura": karta.get("sygnatura"),
        "strona": karta.get("strona"),
        "status": karta.get("status"),
        "linia_procesowa": karta.get("linia_procesowa"),
        "tryb_interakcji": karta.get("tryb_interakcji"),
        "termin_reakcji": karta.get("termin_reakcji"),
        "klauzula_pilnosci": karta.get("klauzula_pilnosci"),
        "wersja_mapy": mapa.get("wersja"),
        "liczba_dokumentow": len(mapa.get("dokumenty") or []),
        "ostatnie_wpisy_rejestru": wpisy[-LICZBA_OSTATNICH_WPISOW:],
        "opracowania": wykaz_plikow(teczka / "opracowania"),
        "pisma": wykaz_plikow(teczka / "pisma"),
    }
    if zastrzezenia:
        stan["zastrzezenia"] = [
            f"brak albo nieczytelny plik rejestrowy: {nazwa}"
            for nazwa in zastrzezenia]
    return stan


# ── Budowa i zapis magazynu spraw ────────────────────────────────────────────

def zbuduj_magazyn() -> dict:
    katalog_spraw = sciezka_repertorium() / "sprawy"
    sprawy = []
    if katalog_spraw.is_dir():
        for teczka in sorted(katalog_spraw.iterdir(), key=lambda p: p.name):
            if teczka.is_dir():
                sprawy.append(stan_sprawy(teczka))
    return {
        "znacznik_odbicia": teraz(),
        "repertorium": str(sciezka_repertorium()),
        "liczba_spraw": len(sprawy),
        "sprawy": sprawy,
    }


def zapisz_magazyn(magazyn: dict) -> Path:
    """Zapis atomowy magazynu spraw: plik tymczasowy + zamiana."""
    cel = sciezka_magazynu()
    cel.parent.mkdir(parents=True, exist_ok=True)
    tymczasowy = cel.with_name(cel.name + ".tymczasowy")
    tymczasowy.write_text(
        json.dumps(magazyn, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8")
    os.replace(tymczasowy, cel)
    return cel


def odbij_stan() -> dict:
    """Jedno odbicie stanu: repertorium → magazyn spraw."""
    magazyn = zbuduj_magazyn()
    cel = zapisz_magazyn(magazyn)
    dziennik(f"odbicie stanu: sprawy: {magazyn['liczba_spraw']} | "
             f"magazyn: {cel}")
    return magazyn


# ── Uruchomienie ─────────────────────────────────────────────────────────────

def main(argumenty: list[str] | None = None) -> int:
    for strumien in (sys.stdout, sys.stderr):
        if hasattr(strumien, "reconfigure"):
            strumien.reconfigure(encoding="utf-8", errors="replace")

    opis_programu = ("Odbicie stanu spraw repertorium Danaco LexAI Pro "
                     "do magazynu spraw aplikacji Danaco Hub.")
    analiza_wywolania = argparse.ArgumentParser(description=opis_programu)
    analiza_wywolania.add_argument(
        "--raz", action="store_true",
        help="jednorazowe odbicie stanu i wyjście")
    ustawienia = analiza_wywolania.parse_args(argumenty)

    dziennik(f"odbicie stanu spraw: uruchomienie | "
             f"repertorium: {sciezka_repertorium()} | "
             f"magazyn: {sciezka_magazynu()} | interwał: {interwal_s()} s")

    if ustawienia.raz:
        odbij_stan()
        return 0

    try:
        while True:
            odbij_stan()
            time.sleep(interwal_s())
    except KeyboardInterrupt:
        dziennik("odbicie stanu zatrzymane")
        return 0


if __name__ == "__main__":
    sys.exit(main())
