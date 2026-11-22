#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""DANACO Hub — Rejestr okien decyzyjnych Senior Partnera (Harvey).

Trwały, współdzielony rejestr spraw wstrzymanych na oknie decyzyjnym Operatora
(kontrakt most-hub: wynik OCZEKUJE-NA-OPERATORA). Jeden plik JSON, do którego
sięgają DWA procesy jednego kanału:

  · obserwator skrzynki (integracja/obserwator_zlecen.py) — TWORZY okno, gdy
    bieg Harveya zwróci OCZEKUJE-NA-OPERATORA, i WZNAWIA bieg (--resume) po
    decyzji Operatora;
  · backend aplikacji (aplikacja/serwer_hub.py) — LISTUJE okna dla pulpitu i
    czatu oraz ZAPISUJE decyzję Operatora (endpointy /api/okna-decyzyjne).

Stdlib only (konwencja serwer_hub/hub_czat). Spójność między procesami:
sekcja krytyczna read-modify-write pod blokadą pliku (fcntl.flock LOCK_EX na
osobnym pliku .lock), zapis atomowy (plik tymczasowy + os.replace). Blokada
jest trzymana TYLKO na czas aktualizacji rekordu — nigdy na czas biegu Claude.

Model stanu okna (pole `stan`):
    czeka         — pytanie decyzyjne wisi, sprawa czeka na Operatora,
    odpowiedziano — Operator odpowiedział (decyzja zapisana), do wznowienia,
    wznawiane     — obserwator przejął okno i wznawia bieg (--resume),
    zamkniete     — sprawa domknięta (WYKONANE/BLAD) — okno historyczne.

Rekord okna (klucz = id zlecenia; jedno aktywne okno na zlecenie):
    {id, sesja, sprawa, case_folder, sygnatura, preset, rozmowa, pytanie,
     opcje[], stan, decyzja, autor_decyzji, plik_zlecenia, plik_wyniku,
     schemat_pole, utworzono, zaktualizowano, cykli}
"""
from __future__ import annotations

import json
import os
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

try:  # fcntl istnieje na Linuksie (środowisko docelowe); import miękki dla przenośności testów
    import fcntl
except ImportError:  # pragma: no cover
    fcntl = None

# Katalog pamięci Hub dzielony przez oba procesy (istnieje: /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec).
KATALOG_REJESTRU = Path(os.environ.get(
    "DANACO_HUB_OKNA_DIR", "/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec"))
PLIK_REJESTRU = KATALOG_REJESTRU / "okna_decyzyjne.json"
PLIK_BLOKADY = KATALOG_REJESTRU / "okna_decyzyjne.lock"

STAN_CZEKA = "czeka"
STAN_ODPOWIEDZIANO = "odpowiedziano"
STAN_WZNAWIANE = "wznawiane"
STAN_ZAMKNIETE = "zamkniete"

STANY_AKTYWNE = (STAN_CZEKA, STAN_ODPOWIEDZIANO, STAN_WZNAWIANE)


def _teraz() -> str:
    return datetime.now().isoformat(timespec="seconds")


@contextmanager
def _blokada():
    """Wyłączna blokada rejestru (fcntl.flock na pliku .lock). Gdy fcntl jest
    niedostępny (środowisko bez POSIX) — degraduje do braku blokady, bo w
    docelowym Linuksie fcntl jest zawsze obecny."""
    KATALOG_REJESTRU.mkdir(parents=True, exist_ok=True)
    if fcntl is None:  # pragma: no cover
        yield
        return
    uchwyt = open(PLIK_BLOKADY, "a+")
    try:
        fcntl.flock(uchwyt.fileno(), fcntl.LOCK_EX)
        yield
    finally:
        try:
            fcntl.flock(uchwyt.fileno(), fcntl.LOCK_UN)
        finally:
            uchwyt.close()


def _wczytaj_surowo() -> dict:
    """Odczyt rejestru BEZ blokady (wołany wewnątrz sekcji krytycznej albo dla
    czystego listowania). Brak/uszkodzenie pliku = pusty rejestr."""
    try:
        dane = json.loads(PLIK_REJESTRU.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"wersja": 1, "okna": {}}
    if not isinstance(dane, dict):
        return {"wersja": 1, "okna": {}}
    okna = dane.get("okna")
    if not isinstance(okna, dict):
        dane["okna"] = {}
    dane.setdefault("wersja", 1)
    return dane


def _zapisz_surowo(dane: dict) -> None:
    """Atomowy zapis rejestru (plik tymczasowy .tmp + os.replace). Wołany
    wyłącznie wewnątrz sekcji krytycznej (pod blokadą)."""
    KATALOG_REJESTRU.mkdir(parents=True, exist_ok=True)
    tymczasowy = PLIK_REJESTRU.with_name(PLIK_REJESTRU.name + ".tmp")
    tymczasowy.write_text(json.dumps(dane, ensure_ascii=False, indent=2) + "\n",
                          encoding="utf-8")
    os.replace(tymczasowy, PLIK_REJESTRU)


# ── Odczyt (bez mutacji) ─────────────────────────────────────────────────────

def lista(stan: str | None = None, aktywne: bool = False) -> list[dict]:
    """Lista okien (kopie rekordów), najstarsze pierwsze. `stan` filtruje po
    dokładnym stanie; `aktywne=True` zwraca tylko stany nie-zamknięte."""
    okna = list(_wczytaj_surowo().get("okna", {}).values())
    if stan is not None:
        okna = [o for o in okna if o.get("stan") == stan]
    elif aktywne:
        okna = [o for o in okna if o.get("stan") in STANY_AKTYWNE]
    okna.sort(key=lambda o: o.get("utworzono") or "")
    return okna


def pobierz(oznaczenie: str) -> dict | None:
    okno = _wczytaj_surowo().get("okna", {}).get(str(oznaczenie))
    return dict(okno) if isinstance(okno, dict) else None


# ── Mutacje (pod blokadą) ────────────────────────────────────────────────────

def utworz_lub_zaktualizuj(oznaczenie: str, pola: dict) -> dict:
    """Zasiewa albo aktualizuje okno decyzyjne dla zlecenia. Zachowuje
    `utworzono` i licznik `cykli`; kolejne pytanie w tej samej sprawie
    (ponowne OCZEKUJE po wznowieniu) zwiększa `cykli`."""
    oznaczenie = str(oznaczenie)
    with _blokada():
        dane = _wczytaj_surowo()
        okna = dane["okna"]
        istniejace = okna.get(oznaczenie) if isinstance(okna.get(oznaczenie), dict) else {}
        rekord = dict(istniejace)
        rekord.update(pola)
        rekord["id"] = oznaczenie
        rekord.setdefault("utworzono", _teraz())
        rekord["zaktualizowano"] = _teraz()
        # Nowe pytanie decyzyjne (przejście do 'czeka') = kolejny cykl.
        if pola.get("stan") == STAN_CZEKA:
            rekord["cykli"] = int(istniejace.get("cykli") or 0) + 1
            rekord["decyzja"] = None
            rekord["autor_decyzji"] = None
        else:
            rekord.setdefault("cykli", int(istniejace.get("cykli") or 0))
        okna[oznaczenie] = rekord
        _zapisz_surowo(dane)
        return dict(rekord)


def zapisz_decyzje(oznaczenie: str, decyzja: str,
                   autor: str = "operator") -> dict | None:
    """Zapisuje decyzję Operatora i przełącza okno w stan 'odpowiedziano'.
    Zwraca zaktualizowany rekord albo None, gdy okna brak lub nie oczekuje
    (idempotencja/ochrona przed podwójną odpowiedzią)."""
    oznaczenie = str(oznaczenie)
    with _blokada():
        dane = _wczytaj_surowo()
        okno = dane["okna"].get(oznaczenie)
        if not isinstance(okno, dict) or okno.get("stan") != STAN_CZEKA:
            return None
        okno["decyzja"] = decyzja
        okno["autor_decyzji"] = autor
        okno["stan"] = STAN_ODPOWIEDZIANO
        okno["zaktualizowano"] = _teraz()
        _zapisz_surowo(dane)
        return dict(okno)


def zajmij_do_wznowienia() -> list[dict]:
    """Atomowo przejmuje okna gotowe do wznowienia (stan 'odpowiedziano' →
    'wznawiane') i zwraca ich kopie. Dzięki temu równoległy przebieg nie
    weźmie tego samego okna dwa razy."""
    przejete: list[dict] = []
    with _blokada():
        dane = _wczytaj_surowo()
        zmiana = False
        for okno in dane["okna"].values():
            if isinstance(okno, dict) and okno.get("stan") == STAN_ODPOWIEDZIANO:
                okno["stan"] = STAN_WZNAWIANE
                okno["zaktualizowano"] = _teraz()
                przejete.append(dict(okno))
                zmiana = True
        if zmiana:
            _zapisz_surowo(dane)
    przejete.sort(key=lambda o: o.get("utworzono") or "")
    return przejete


def oznacz_stan(oznaczenie: str, stan: str) -> dict | None:
    oznaczenie = str(oznaczenie)
    with _blokada():
        dane = _wczytaj_surowo()
        okno = dane["okna"].get(oznaczenie)
        if not isinstance(okno, dict):
            return None
        okno["stan"] = stan
        okno["zaktualizowano"] = _teraz()
        _zapisz_surowo(dane)
        return dict(okno)


def zamknij(oznaczenie: str, wynik: str | None = None) -> dict | None:
    """Domyka okno (sprawa WYKONANE/BLAD) — stan 'zamkniete'. Rekord zostaje w
    rejestrze jako historyczny (nie znika z listy pełnej, znika z 'aktywne')."""
    oznaczenie = str(oznaczenie)
    with _blokada():
        dane = _wczytaj_surowo()
        okno = dane["okna"].get(oznaczenie)
        if not isinstance(okno, dict):
            return None
        okno["stan"] = STAN_ZAMKNIETE
        if wynik is not None:
            okno["wynik_koncowy"] = wynik
        okno["zaktualizowano"] = _teraz()
        okno["zamknieto"] = _teraz()
        _zapisz_surowo(dane)
        return dict(okno)


def usun(oznaczenie: str) -> bool:
    oznaczenie = str(oznaczenie)
    with _blokada():
        dane = _wczytaj_surowo()
        if oznaczenie in dane["okna"]:
            dane["okna"].pop(oznaczenie, None)
            _zapisz_surowo(dane)
            return True
    return False
