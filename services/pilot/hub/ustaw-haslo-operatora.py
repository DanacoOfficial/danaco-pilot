#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Ustawienie hasła operatora aplikacji Hub (bramka logowania).

Uruchomienie NA SERWERZE danaco-system (wymaga sudo — zapis .env i restart):
    sudo python3 /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/ustaw-haslo-operatora.py

Skrypt pyta o nowe hasło (dwukrotnie, bez echa), wylicza skrót argon2
z pieprzem i zapisuje do /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/.env:
    DANACO_OPERATOR_PASSWORD_HASH, DANACO_ARGON2_PEPPER (los, gdy brak),
    DANACO_REQUIRE_LOGIN=1, DANACO_COOKIE_SECURE=1
po czym restartuje usługę danaco-hub. Hasło nie jest nigdzie zapisywane
ani wyświetlane — wyłącznie jego skrót.
"""
import getpass
import os
import secrets
import subprocess
import sys

SCIEZKA_ENV = os.environ.get("DANACO_HUB_ENV", "/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/.env")

try:
    from argon2 import PasswordHasher
except ImportError:
    sys.exit("BŁĄD: brak modułu argon2 (zainstaluj: sudo apt-get install -y "
             "python3-argon2). Hasło nie zostało zmienione.")


def wczytaj_env(sciezka: str) -> list[str]:
    if not os.path.exists(sciezka):
        return []
    with open(sciezka, encoding="utf-8") as p:
        return p.read().splitlines()


def ustaw(linie: list[str], klucz: str, wartosc: str) -> list[str]:
    """Podmienia linię KLUCZ=... albo dopisuje na końcu."""
    prefiks = klucz + "="
    nowe = [l for l in linie if not l.startswith(prefiks)]
    nowe.append(prefiks + wartosc)
    return nowe


def main() -> None:
    if os.geteuid() != 0:
        sys.exit("Uruchom przez sudo (zapis pliku konfiguracji i restart "
                 "usługi wymagają uprawnień).")

    # Pytaj do skutku — pomyłka (za krótkie, dwa różne wpisy) nie kończy
    # pracy, tylko prowadzi do ponownego pytania.
    while True:
        haslo = getpass.getpass("Nowe hasło operatora Hub (min. 8 znaków): ")
        if len(haslo) < 8:
            print("Za krótkie (minimum 8 znaków) — spróbuj jeszcze raz.\n")
            continue
        powtorka = getpass.getpass("Powtórz to samo hasło: ")
        if haslo != powtorka:
            print("Dwa wpisy się różnią — zaczynamy od nowa.\n")
            continue
        break

    linie = wczytaj_env(SCIEZKA_ENV)

    # Pieprz: zachowaj istniejący (inaczej stare skróty przestałyby działać),
    # wygeneruj tylko przy pierwszym ustawieniu.
    pieprz = ""
    for l in linie:
        if l.startswith("DANACO_ARGON2_PEPPER="):
            pieprz = l.split("=", 1)[1]
    if not pieprz:
        pieprz = secrets.token_hex(16)
        linie = ustaw(linie, "DANACO_ARGON2_PEPPER", pieprz)

    skrot = PasswordHasher().hash(haslo + pieprz)
    linie = ustaw(linie, "DANACO_OPERATOR_PASSWORD_HASH", skrot)
    linie = ustaw(linie, "DANACO_REQUIRE_LOGIN", "1")
    linie = ustaw(linie, "DANACO_COOKIE_SECURE", "1")

    tymczasowy = SCIEZKA_ENV + ".tmp"
    with open(tymczasowy, "w", encoding="utf-8") as p:
        p.write("\n".join(linie) + "\n")
    os.chmod(tymczasowy, 0o600)
    os.replace(tymczasowy, SCIEZKA_ENV)

    wynik = subprocess.run(["systemctl", "restart", "danaco-hub"])
    if wynik.returncode != 0:
        sys.exit("Skrót zapisany, ale restart usługi nie powiódł się — "
                 "wykonaj: sudo systemctl restart danaco-hub")
    print("GOTOWE: hasło operatora ustawione, usługa danaco-hub "
          "zrestartowana. Zaloguj się na https://hub.danaco-core.pl")


if __name__ == "__main__":
    main()
