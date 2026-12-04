#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Uprawnienia trybów czatu Harveya (Hub): dwa profile zamiast zestawów zależnych od trybu pamięci.

profil „sprawa” (sesja, sprawa, system, rozszerzony): wszystkie narzędzia silnika LexAI Pro, hub-dokumenty,
  danaco-programs, Bash, agenci; pliki tylko w katalogu Huba (katalog roboczy + data/hub); bez sudo, ssh i odczytu
  sekretów; zapis do teczek spraw i katalogów roboczych; pamięć według trybu.
profil „serwisowy” (serwisowy): wszystkie narzędzia, cały system plików, bez zakazów (sudo daje konto danaco-hub).
incognito: narzędzia profilu „sprawa” do odczytu i analizy, bez zapisu plików i bez Bash (tryb bez śladu).
obserwator: bez zmian (kanał skrzynki, nie czat).

Wywołanie: python3 tryby_harveya.py KATALOG_PAMIEC_TRYBY
"""
import json
import sys
from pathlib import Path

HUB_DANE = "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub"
HUB_KOD = "/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub"


def formy(podkatalog: str) -> list[str]:
    """Ścieżka w trzech postaciach: względem katalogu roboczego czatu (hub/), przez current/ i przez data/hub."""
    return [f"{podkatalog}/**", f"/{HUB_KOD}/{podkatalog}/**", f"/{HUB_DANE}/{podkatalog}/**"]


def zapis(*podkatalogi: str) -> list[str]:
    return [f"Edit({s})" for p in podkatalogi for s in formy(p)]  # reguła Edit obejmuje też Write


SEKRETY = [
    ".env", "**/.env", "**/.env.*", "**/*.env.*", "**/oauth-token*", "**/.credentials*", "**/*.key", "**/*.pem",
    "**/*.klucz", "**/.auth-sesje.json*", "**/auth-sesje.json", "**/subskrypcje*.json", "**/ovh-api.json",
    "konfiguracja/_kopie/**", "~/.claude/**", "~/.claude.json", "//etc/danaco/**",
]
ZAKAZ_SEKRETOW = [f"Read({s})" for s in SEKRETY]  # zakaz Read obejmuje też Grep i Glob
# Harvey nie zmienia własnych uprawnień, ustawień ani konfiguracji Huba (w profilu „sprawa”).
ZAKAZ_KONFIGURACJI = zapis("konfiguracja", "wtyczki") + [
    "Edit(~/.claude/**)", "Edit(~/.claude.json)"]
# Konto danaco-hub ma sudo i klucz do nexusa; w profilu „sprawa” Bash nie wychodzi z serwera ani do roota.
ZAKAZ_POWLOKI = [f"Bash({p}:*)" for p in ("sudo", "su", "doas", "pkexec", "runuser", "ssh", "scp", "sftp")]

NARZEDZIA = ["Read", "Grep", "Glob", "Agent", "Skill", "ToolSearch", "WebSearch", "WebFetch",
             "mcp__hub-dokumenty", "mcp__danaco-lexai-pro", "mcp__danaco-programs"]

PAMIEC = {  # zapis pamięci Huba według trybu (teczka sprawy zapisuje się w każdym trybie profilu „sprawa”)
    "sesja": [],
    "sprawa": [],
    "system": ["pamiec/system"],
    "rozszerzony": ["pamiec"],
}


def profil_sprawa(tryb: str) -> dict:
    return {"permissions": {
        "allow": NARZEDZIA + ["Bash"] + zapis("Katalog spraw procesowych", "robocze", "wyniki", "zlecenia",
                                             *PAMIEC[tryb]),
        "deny": ["NotebookEdit"] + ZAKAZ_POWLOKI + ZAKAZ_SEKRETOW + ZAKAZ_KONFIGURACJI,
        "additionalDirectories": [HUB_DANE],
    }}


def profil_incognito() -> dict:
    return {"permissions": {
        "allow": NARZEDZIA,
        "deny": ["Write", "Edit", "NotebookEdit", "Bash"] + ZAKAZ_SEKRETOW,
        "additionalDirectories": [HUB_DANE],
    }}


def profil_serwisowy() -> dict:
    return {"permissions": {
        "allow": NARZEDZIA + ["Bash", "Write", "Edit", "NotebookEdit"],
        "deny": [],
        "additionalDirectories": ["/"],
    }}


def main() -> None:
    katalog = Path(sys.argv[1])
    wynik = {t: profil_sprawa(t) for t in PAMIEC}
    wynik["incognito"] = profil_incognito()
    wynik["serwisowy"] = profil_serwisowy()
    for tryb, dane in wynik.items():
        plik = katalog / f"{tryb}.settings.json"
        stare = json.loads(plik.read_text(encoding="utf-8"))
        # Klucze spoza permissions (np. ustawienia pamięci trybu) zostają bez zmian.
        stare["permissions"] = dane["permissions"]
        plik.write_text(json.dumps(stare, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        p = dane["permissions"]
        print(f"{tryb}: allow {len(p['allow'])}, deny {len(p['deny'])}, katalogi {p['additionalDirectories']}")


if __name__ == "__main__":
    main()
