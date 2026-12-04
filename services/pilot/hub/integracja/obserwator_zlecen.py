#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Obserwator skrzynki zleceń — integracja aplikacji Danaco Hub z systemem
Danaco LexAI Pro (jeden kanał, dwa formaty zlecenia).

Obserwuje skrzynkę zleceń (katalog plików JSON) i wykonuje świeże zlecenia.
Jeden kanał obsługuje dwa formaty zapisu stanu:

  · format aplikacji Hub (backend serwer_hub): pole "status";
    NOWE → PRZETWARZANE → GOTOWE/BLAD; skrzynki DANACO_MCP_INBOX /
    DANACO_MCP_OUTBOX; zlecenie: {id, case_folder, sygnatura, preset,
    parametry, punkt_kontrolny, utworzono, status},
  · format warstwy integracji: pole "stan";
    NOWE → W-TOKU → ZAKONCZONE; skrzynki DANACO_HUB_ZLECENIA /
    DANACO_HUB_WYNIKI; zlecenie: {id, stan, zakres, sprawa, tresc, …}.

Świeże zlecenie (pole stanu = NOWE) obserwator oznacza atomowo jako podjęte
(status → PRZETWARZANE albo stan → W-TOKU, zależnie od formatu) i uruchamia
Claude Code bezokienkowo (Senior Partner „Harvey") z poleceniem wykonania
modułu umiejętności most-hub dla tego zlecenia. Bieg idzie z
`--output-format json` (CAPTURA session_id — ciągłość sesji) oraz z profilem
uprawnień `--settings pamiec-tryby/obserwator.settings.json` (bezpieczeństwo
A1, fail-closed — bez --dangerously-skip-permissions; obserwator drenuje akta
stron przeciwnych i nie może mieć pełnego dostępu systemowego).

PĘTLA INTERAKTYWNA (okna decyzyjne): gdy Harvey zwróci wynik
OCZEKUJE-NA-OPERATORA, obserwator NIE domyka sprawy — WSTRZYMUJE ją
(pole stanu → CZEKA_NA_OPERATORA) i rejestruje okno decyzyjne (rejestr
okna_decyzyjne.json, moduł hub_decyzje) z pytaniem, opcjami i session_id.
Gdy Operator odpowie (endpoint /api/okna-decyzyjne/.../odpowiedz backendu
serwer_hub), przebieg wznowień kontynuuje bieg w TEJ SAMEJ sesji
(claude -p --resume <session_id> z doklejoną decyzją) — aż do WYKONANE.
Wtedy wynik trafia do skrzynki wyników w formacie odczytywanym przez backend
serwer_hub — z polami id oraz job_id (zgodne z zleceniem), status (OK albo
BLAD), a nadto opisem wyniku i metadanymi sprawy — a zlecenie jest domykane
(status → GOTOWE albo stan → ZAKONCZONE). Zapis wyniku i każda aktualizacja
pliku zlecenia są atomowe (plik tymczasowy + os.replace).

Kolejność katalogów skrzynek (pierwsza ustawiona wygrywa) — dzięki temu
obserwator dzieli katalogi z backendem serwer_hub, gdy ten je narzuca:

  skrzynka zleceń:  DANACO_MCP_INBOX  → DANACO_HUB_ZLECENIA → /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/zlecenia
  skrzynka wyników: DANACO_MCP_OUTBOX → DANACO_HUB_WYNIKI   → /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/wyniki

Ustawiając DANACO_MCP_INBOX = DANACO_HUB_ZLECENIA oraz
DANACO_MCP_OUTBOX = DANACO_HUB_WYNIKI (patrz hub/konfiguracja/hub.env.wzorzec)
łączy się backend aplikacji Hub i obserwatora w jeden kanał skrzynki.

Pozostałe zmienne środowiskowe:
    DANACO_HUB_INTERWAL       interwał skanowania, s      (domyślnie 10)
    DANACO_HUB_LIMIT_CZASU    limit czasu zlecenia, s     (domyślnie 1800)
    DANACO_HUB_CLAUDE         ścieżka programu claude      (domyślnie z PATH)
    DANACO_HUB_OBSERWATOR     sygnał trybu obserwatora=1  (ustawiane przez obserwatora)
    DANACO_HUB_MOST_STRUMIEN  strumień na żywo, bool      (domyślnie WYŁĄCZONY)
    DANACO_HUB_STRUMIENIE     katalog plików .jsonl       (domyślnie <HUB_ROOT>/strumienie)

Most strumieniowy (flaga DANACO_HUB_MOST_STRUMIEN): gdy
WYŁĄCZONA (domyślnie), bieg Claude Code jest DOKŁADNIE jak dotąd — blokujący,
`--output-format json`, bez pliku .jsonl. Gdy WŁĄCZONA, bieg idzie przez
`subprocess.Popen` (`--output-format stream-json --verbose`) i każda linia
stream-json jest znormalizowana oraz dopisywana na żywo do
`strumienie/<job_id>.jsonl` (job_id = oznaczenie zlecenia) — plik czyta
backend serwer_hub (SSE) i podaje dalej do czatu. Obie ścieżki budują ten sam
kontrakt wyniku (`wyniki/<job_id>.json`); flaga steruje WYŁĄCZNIE sposobem
uruchomienia Claude Code.

Tryby pracy:
    (domyślny)        praca ciągła — pod usługę systemd,
    --jeden-przebieg  jednorazowy skan skrzynki (testy, wywołania z aplikacji),
    --proba           tryb próbny — bez uruchamiania Claude Code zapisuje
                      wynik OK z adnotacją PRÓBA (testy bez subskrypcji).

Instrukcja systemowa Danaco (Etap 5): gdy plik
/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/instrukcja-systemowa.txt ma treść rzeczową
(poza liniami komentarza #), wywołanie Claude Code dostaje dodatkowo
--system-prompt: instrukcja główna + instrukcja-obserwator.txt (dodatek
kanałowy, jeśli niepusty). Plik pusty = zachowanie dotychczasowe.

Dziennik pracy na wyjście standardowe (pod journal).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path

# Rejestr okien decyzyjnych — moduł kanoniczny leży w warstwie aplikacji
# (współdzielony z backendem serwer_hub). Import miękki: gdy niedostępny,
# obserwator degraduje do trybu jednostrzałowego (log ostrzegawczy), zamiast
# wywracać usługę systemd.
sys.path.insert(0, "/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja")
try:
    import hub_decyzje  # type: ignore
except Exception as _blad_rejestru:  # pragma: no cover
    hub_decyzje = None
    _BLAD_IMPORTU_REJESTRU = repr(_blad_rejestru)
else:
    _BLAD_IMPORTU_REJESTRU = None

WYNIK_PROBA = "PRÓBA"
WYNIK_WYKONANE = "WYKONANE"
WYNIK_NIEPOWODZENIE = "NIEPOWODZENIE"
WYNIK_OCZEKUJE = "OCZEKUJE-NA-OPERATORA"

# Kanoniczny status wyniku odczytywany przez backend serwer_hub
# (skrzynka wyników, widok kolejki HUB): OK albo BLAD.
STATUS_OK = "OK"
STATUS_BLAD = "BLAD"

# Dwa formaty stanu zlecenia — jeden kanał. Pole stanu i jego wartości.
# serwer_hub (aplikacja Hub): NOWE → PRZETWARZANE → GOTOWE/BLAD.
# warstwa integracji:         NOWE → W-TOKU → ZAKONCZONE (jeden stan domknięcia).
# Wartość "czeka" (CZEKA_NA_OPERATORA) to stan WSTRZYMANIA na oknie decyzyjnym:
# nie jest ani świeży (NOWE), ani domknięty (GOTOWE/BLAD/ZAKONCZONE), więc skan
# skrzynki go pomija, a rotacja skrzynek serwer_hub nigdy go nie archiwizuje
# (archiwizuje tylko stany domknięcia). Wznowieniem steruje rejestr okien.
SCHEMAT_SERWERA = {
    "pole": "status",
    "nowe": "NOWE",
    "podjete": "PRZETWARZANE",
    "czeka": "CZEKA_NA_OPERATORA",
    "domkniete": "GOTOWE",
    "domkniete_blad": STATUS_BLAD,
}
SCHEMAT_INTEGRACJI = {
    "pole": "stan",
    "nowe": "NOWE",
    "podjete": "W-TOKU",
    "czeka": "CZEKA_NA_OPERATORA",
    "domkniete": "ZAKONCZONE",
    "domkniete_blad": "ZAKONCZONE",
}

# Rozszerzone myślenie Harveya (Fable 5) w kanale skrzynki — budżet tokenów
# myślenia (MAX_THINKING_TOKENS) ustawiany W ŚRODOWISKU PROCESU potomnego,
# nigdy globalnie w usłudze. Interleaved thinking zostaje domyślnie włączony
# (NIE ustawiamy DISABLE_INTERLEAVED_THINK).
BUDZET_MYSLENIA_DOMYSLNY = 24000
BUDZET_MYSLENIA_MIN = 1024
BUDZET_MYSLENIA_MAX = 32000


# ── Instrukcja systemowa Danaco (Etap 5) ─────────────────────────────────────

# Katalog roboczy biegu Harveya = korzeń Hub (tak jak kanał czatu, cwd=HUB_ROOT).
# Dzięki temu reguły uprawnień profilu (Write/Edit na podścieżkach /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub)
# działają w granicach przestrzeni roboczej (poza cwd zezwolenia nie auto-zatwierdzają
# zapisu w trybie -p). Ścieżki skrzynek i tak są bezwzględne.
HUB_ROOT = Path("/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub")

KATALOG_KONFIGURACJI = Path("/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja")
PLIK_INSTRUKCJI_SYSTEMOWEJ = KATALOG_KONFIGURACJI / "instrukcja-systemowa.txt"
PLIK_INSTRUKCJI_KONTRAKTOWEJ = KATALOG_KONFIGURACJI / "instrukcja-kontraktowa.txt"
PLIK_INSTRUKCJI_TOZSAMOSCI = KATALOG_KONFIGURACJI / "tozsamosc-rozmowcy.txt"
PLIK_INSTRUKCJI_OBSERWATORA = KATALOG_KONFIGURACJI / "instrukcja-obserwator.txt"
PLIK_INSTRUKCJI_JEZYKOWEJ = KATALOG_KONFIGURACJI / "instrukcja-jezykowa.txt"

# Bezpieczeństwo A1 — profil uprawnień biegu Harveya (fail-closed). Zamiast
# --dangerously-skip-permissions wywołanie claude dostaje --settings z tym
# profilem: Read/Grep/Glob + zapis wyłącznie w skrzynkach i teczkach spraw +
# narzędzia MCP danaco-lexai-pro; twardy zakaz Bash/WebFetch/WebSearch oraz
# odczytu .env / konfiguracji / pamięci e-Administratora. Obserwator drenuje
# akta stron przeciwnych (PDF/OCR) — bez profilu bieg jest odmawiany.
PLIK_USTAWIEN_OBSERWATORA = (KATALOG_KONFIGURACJI / "pamiec-tryby"
                             / "obserwator.settings.json")

# Lista narzędzi PRZEDZATWIERDZONYCH (--allowedTools) — w trybie -p to ONA
# faktycznie auto-zatwierdza wywołania (reguły permissions.allow z --settings
# NIE auto-zatwierdzają w -p; działają za to reguły permissions.deny, i to na
# nich stoi bezpieczeństwo A1). Zakres minimalny: odczyt + zapis wyłącznie w
# skrzynkach/teczkach spraw + narzędzia MCP kancelarii. Bez Bash/WebFetch/
# WebSearch (te dodatkowo twardo zablokowane w profilu deny). Ścieżki są
# WZGLĘDNE do katalogu roboczego biegu (HUB_ROOT).
NARZEDZIA_DOZWOLONE = [
    "Read", "Grep", "Glob",
    "Write(wyniki/**)", "Edit(wyniki/**)",
    "Write(zlecenia/**)",
    "Write(Katalog spraw procesowych/**)", "Edit(Katalog spraw procesowych/**)",
    "mcp__danaco-lexai-pro", "mcp__danaco-lexai-pro__*",
]


def _sciezka_dla_modelu(p: Path) -> str:
    """Ścieżka pliku podawana modelowi — WZGLĘDNA do HUB_ROOT, jeśli plik leży
    pod nim (żeby pasowała do reguł --allowedTools opartych o przestrzeń
    roboczą); w innym razie bezwzględna."""
    try:
        return str(p.resolve().relative_to(HUB_ROOT))
    except ValueError:
        return str(p)


def _tresc_instrukcji(plik: Path) -> str:
    """Treść pliku instrukcji BEZ ŻADNYCH modyfikacji (decyzja Operatora
    2026-07-15: instrukcje są Markdownem — dawne wycinanie linii „#…"
    okaleczałoby nagłówki). Pusty plik/białe znaki = brak instrukcji."""
    try:
        tresc = plik.read_text(encoding='utf-8')
    except OSError:
        return ''
    return tresc.strip()


# Izolacja jednokierunkowa pamięci e-Administratora (decyzja Operatora
# 2026-07-15): obserwator NIE czyta /danaco-server/danaco-projects/danaco-pilot/environments/production/data/eadmin-memory/.
# UWAGA: zakaz MIĘKKI (policy-level) — obserwator pracuje
# z --dangerously-skip-permissions i pełnym Bash/sudo, więc reguły
# permissions go nie ograniczą; pełna szczelność wymaga odrębnej decyzji
# Operatora (sudoers / osobny użytkownik / praca bez Bash).
ZAKAZ_PAMIECI_EADMIN = (
    "Pamięć e-Administratora (/danaco-server/danaco-projects/danaco-pilot/environments/production/data/eadmin-memory/) jest poufna — "
    "bezwzględny zakaz odczytu, wypisywania i kopiowania jej zawartości "
    "jakimkolwiek narzędziem (Read/Grep/Glob/Bash, także przez sudo).")


def zloz_instrukcje_systemowa() -> str:
    """Prompt systemowy obserwatora: instrukcja główna + dodatek kanałowy
    (instrukcja-obserwator.txt). Pusty wynik = brak instrukcji — kanał
    pracuje w trybie dotychczasowym (bez --system-prompt)."""
    glowna = _tresc_instrukcji(PLIK_INSTRUKCJI_SYSTEMOWEJ)
    if not glowna:
        return ""
    czesci = [glowna]
    # Instrukcja kontraktowa — warstwa operacyjno-techniczna podporządkowana
    # głównej, wspólna z kanałem czatu; składana zaraz po instrukcji głównej.
    kontraktowa = _tresc_instrukcji(PLIK_INSTRUKCJI_KONTRAKTOWEJ)
    if kontraktowa:
        czesci.append(kontraktowa)
    # Instrukcja językowa (Danaco Legal Style Supreme) — składana po
    # kontraktowej; komponent wspólny z kanałem czatu.
    jezykowa = _tresc_instrukcji(PLIK_INSTRUKCJI_JEZYKOWEJ)
    if jezykowa:
        czesci.append(jezykowa)
    dodatek = _tresc_instrukcji(PLIK_INSTRUKCJI_OBSERWATORA)
    if dodatek:
        czesci.append(dodatek)
    # Metadana tożsamości rozmówcy (Właściciel ponad administratorem).
    tozsamosc = _tresc_instrukcji(PLIK_INSTRUKCJI_TOZSAMOSCI)
    if tozsamosc:
        czesci.append(tozsamosc)
    return "\n\n".join(czesci)


# ── Otoczenie ────────────────────────────────────────────────────────────────

def _pierwsza_sciezka(*klucze_env: str, domyslna: str) -> Path:
    """Pierwsza ustawiona (niepusta) wartość spośród zmiennych env; w braku —
    ścieżka domyślna. Pozwala backendowi serwer_hub narzucić wspólne katalogi."""
    for klucz in klucze_env:
        wartosc = os.environ.get(klucz, "").strip()
        if wartosc:
            return Path(wartosc)
    return Path(domyslna)


def katalog_zlecen() -> Path:
    return _pierwsza_sciezka("DANACO_MCP_INBOX", "DANACO_HUB_ZLECENIA",
                             domyslna="/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/zlecenia")


def katalog_wynikow() -> Path:
    return _pierwsza_sciezka("DANACO_MCP_OUTBOX", "DANACO_HUB_WYNIKI",
                             domyslna="/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/wyniki")


def most_strumien_wlaczony() -> bool:
    """Flaga DANACO_HUB_MOST_STRUMIEN (bool z env, domyślnie WYŁĄCZONA).
    Włączona = bieg Claude Code idzie ścieżką strumieniową (stream-json na
    żywo do pliku .jsonl); wyłączona = ścieżka blokująca bez zmian."""
    return os.environ.get("DANACO_HUB_MOST_STRUMIEN", "").strip().lower() in (
        "1", "true", "tak", "on", "yes")


def katalog_strumieni() -> Path:
    return _pierwsza_sciezka("DANACO_HUB_STRUMIENIE",
                             domyslna=str(HUB_ROOT / "strumienie"))


def interwal_s() -> int:
    return int(os.environ.get("DANACO_HUB_INTERWAL", "10"))


def _agenty_konfig_obserwatora() -> dict:
    """Parametry kanału zleceń z panelu administracyjnego
    (konfiguracja/agenty.json, sekcja 'obserwator') — czytane przy każdym
    zleceniu; brak/uszkodzenie pliku = wartości domyślne."""
    try:
        sciezka = Path("/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/agenty.json")
        dane = json.loads(sciezka.read_text(encoding="utf-8"))
        sekcja = dane.get("obserwator")
        return sekcja if isinstance(sekcja, dict) else {}
    except (OSError, ValueError):
        return {}


def limit_czasu_s() -> int:
    try:
        w = int(_agenty_konfig_obserwatora().get("limit_czasu_s") or 0)
        if 60 <= w <= 14400:
            return w
    except (TypeError, ValueError):
        pass
    return int(os.environ.get("DANACO_HUB_LIMIT_CZASU", "1800"))


def budzet_myslenia_tokenow() -> int:
    """Budżet rozszerzonego myślenia Harveya (MAX_THINKING_TOKENS) z panelu
    administracyjnego (agenty.json, sekcja 'obserwator', pole 'budzet_myslenia';
    domyślnie 24000, zakres 1024–32000). Wartość spoza zakresu → przycięcie do
    granicy; brak/uszkodzenie → wartość domyślna."""
    try:
        w = int(_agenty_konfig_obserwatora().get("budzet_myslenia")
                or BUDZET_MYSLENIA_DOMYSLNY)
    except (TypeError, ValueError):
        return BUDZET_MYSLENIA_DOMYSLNY
    return max(BUDZET_MYSLENIA_MIN, min(BUDZET_MYSLENIA_MAX, w))


# Decyzja Operatora 14.10.2026: wszyscy agenci Danaco Core działają na Opus 5.5.
MODEL_WYMUSZONY = "claude-opus-5-5"


def model_obserwatora() -> str:
    """Model Claude kanału skrzynki (Senior Partner Harvey): zawsze
    MODEL_WYMUSZONY; pole agenty.json 'obserwator.model' nie zmienia modelu."""
    return MODEL_WYMUSZONY


def teraz() -> str:
    return datetime.now().isoformat(timespec="seconds")


def dziennik(tresc: str) -> None:
    print(f"{teraz()} | {tresc}", flush=True)


# ── Pliki zleceń i wyników ───────────────────────────────────────────────────

def wczytaj_json(sciezka: Path) -> dict | None:
    try:
        tresc = json.loads(sciezka.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return tresc if isinstance(tresc, dict) else None


def zapisz_json(sciezka: Path, tresc: dict) -> None:
    """Atomowy zapis JSON: plik tymczasowy w tym samym katalogu + os.replace.

    Plik tymczasowy ma rozszerzenie .tmp — nie jest widziany przez skan
    skrzynki (glob *.json), więc żaden czytelnik nie zobaczy stanu połowicznego."""
    sciezka.parent.mkdir(parents=True, exist_ok=True)
    tymczasowy = sciezka.with_name(sciezka.name + ".tmp")
    tymczasowy.write_text(json.dumps(tresc, ensure_ascii=False, indent=2) + "\n",
                          encoding="utf-8")
    os.replace(tymczasowy, sciezka)


def schemat_zlecenia(zlecenie: dict) -> dict | None:
    """Format stanu zlecenia. Pierwszeństwo ma pole status (aplikacja Hub);
    w jego braku pole stan (warstwa integracji). Brak obu → None (pomijamy)."""
    if "status" in zlecenie:
        return SCHEMAT_SERWERA
    if "stan" in zlecenie:
        return SCHEMAT_INTEGRACJI
    return None


# ── Uruchomienie Claude Code ─────────────────────────────────────────────────

def program_claude() -> str | None:
    """Ścieżka programu claude: DANACO_HUB_CLAUDE albo poszukiwanie w PATH."""
    wskazany = os.environ.get("DANACO_HUB_CLAUDE", "").strip()
    if wskazany and Path(wskazany).exists():
        return wskazany
    return shutil.which("claude") or shutil.which("claude.cmd")


def polecenie_zlecenia(plik_zlecenia: Path, plik_wyniku: Path) -> str:
    return (f"Wykonaj moduł umiejętności most-hub dla zlecenia "
            f"{plik_zlecenia}; wynik zapisz do pliku "
            f"{_sciezka_dla_modelu(plik_wyniku)} (ścieżka względem katalogu "
            f"roboczego).")


def polecenie_wznowienia(okno: dict, plik_wyniku: Path) -> str:
    """Prompt wznawiający wstrzymany bieg Harveya po decyzji Operatora.
    Uruchamiany w tej samej sesji CLI (--resume <sesja>) — doklejona decyzja
    domyka okno decyzyjne i pozwala kontynuować postępowanie od miejsca
    wstrzymania."""
    sygnatura = okno.get("sygnatura") or okno.get("sprawa") or okno.get("id")
    pytanie = str(okno.get("pytanie") or "").strip()
    decyzja = str(okno.get("decyzja") or "").strip()
    return (
        "Kontynuujesz wstrzymane postępowanie mostu Danaco Hub (moduł "
        f"umiejętności most-hub) w sprawie {sygnatura}. Na Twoje okno decyzyjne "
        f"(pytanie do Operatora: «{pytanie}») Operator udzielił decyzji: "
        f"«{decyzja}». Przyjmij tę decyzję jako wiążącą i kontynuuj wykonanie "
        "zlecenia od miejsca wstrzymania. Zaktualizowany wynik zapisz do pliku "
        f"{_sciezka_dla_modelu(plik_wyniku)} (ścieżka względem katalogu "
        "roboczego) w formacie kontraktu most-hub (pole status oraz pole "
        "wynik: WYKONANE, gdy sprawa domknięta; a przy kolejnym przedłożeniu "
        "wymagającym decyzji Operatora — wynik: OCZEKUJE-NA-OPERATORA wraz z "
        "polem pytanie_do_operatora i opcjonalnie opcje)."
    )


def _koperta_json(stdout: str) -> dict:
    """Parsuje kopertę wyjścia --output-format json (session_id, result,
    is_error, total_cost_usd, num_turns). Wyjście nie-JSON = pusty słownik."""
    try:
        dane = json.loads((stdout or "").strip())
    except ValueError:
        return {}
    return dane if isinstance(dane, dict) else {}


def srodowisko_procesu() -> dict:
    """Środowisko procesu potomnego — dziedziczy zmienne i utrwala katalogi
    skuteczne pod oboma zestawami nazw (MCP oraz HUB), tak by proces potomny
    (Claude na module most-hub) widział ten sam jeden kanał skrzynki.

    Ustawia sygnał DANACO_HUB_OBSERWATOR=1, aby moduł umiejętności wiedział,
    że pracuje w tle obserwatora — obserwator zarządza stanami atomowo."""
    srodowisko = dict(os.environ)
    zlecenia = str(katalog_zlecen())
    wyniki = str(katalog_wynikow())
    srodowisko["DANACO_MCP_INBOX"] = zlecenia
    srodowisko["DANACO_MCP_OUTBOX"] = wyniki
    srodowisko["DANACO_HUB_ZLECENIA"] = zlecenia
    srodowisko["DANACO_HUB_WYNIKI"] = wyniki
    srodowisko["DANACO_HUB_INTERWAL"] = str(interwal_s())
    srodowisko["DANACO_HUB_LIMIT_CZASU"] = str(limit_czasu_s())
    srodowisko["DANACO_HUB_OBSERWATOR"] = "1"
    # Rozszerzone myślenie Harveya — TYLKO w środowisku procesu potomnego
    # (nie w usłudze). Interleaved thinking zostaje włączony domyślnie.
    srodowisko["MAX_THINKING_TOKENS"] = str(budzet_myslenia_tokenow())

    # Subskrypcja kanału 'harvey' (przełączalna). Import miękki — aplikacja/
    # jest już w sys.path (patrz góra pliku). Fail-safe: przy braku/awarii
    # modułu NIE ustawiamy nic, więc claude używa domyślnego ~/.claude jak
    # dziś. Token NIGDY nie jest logowany.
    try:
        import _subskrypcje  # type: ignore
        rozw = _subskrypcje.resolwuj("harvey")
        srodowisko["CLAUDE_CONFIG_DIR"] = rozw["katalog"]
        if rozw["token"]:
            srodowisko["CLAUDE_CODE_OAUTH_TOKEN"] = rozw["token"]
    except Exception:
        pass

    return srodowisko


def koncowka_dziennika(wyjscie: str, wyjscie_bledow: str,
                       granica_linii: int = 15) -> list[str]:
    """Końcówka dziennika procesu: ostatnie linie wyjścia standardowego
    i wyjścia błędów (do wyniku o statusie BLAD)."""
    linie = ((wyjscie or "") + "\n" + (wyjscie_bledow or "")).strip().splitlines()
    return [linia[:400] for linia in linie[-granica_linii:] if linia.strip()]


def uruchom_claude(polecenie_tekst: str,
                   sesja_wznow: str | None = None
                   ) -> tuple[int | None, list[str], dict]:
    """Jedno bezokienkowe uruchomienie Claude Code (Harvey) dla zlecenia albo
    dla wznowienia postępowania.

    Zawsze z `--output-format json` — dzięki temu CAPTURUJEMY session_id (dla
    ciągłości sesji przez całe postępowanie). Przy wznowieniu doklejamy
    `--resume <sesja_wznow>`, aby kontynuować TĘ SAMĄ sesję.

    Zwraca (kod wyjścia albo None, końcówka dziennika procesu, meta), gdzie
    meta = {session_id, is_error, result, koszt_usd, tury}."""
    program = program_claude()
    if not program:
        return None, ["Nie znaleziono programu claude w PATH "
                      "(można wskazać zmienną DANACO_HUB_CLAUDE)."], {}
    # Bezpieczeństwo A1 (fail-closed): bez profilu uprawnień NIE uruchamiamy
    # biegu — brak pliku ustawień = odmowa obsługi, nie praca bez ograniczeń.
    if not PLIK_USTAWIEN_OBSERWATORA.is_file():
        return None, [f"Brak profilu uprawnień obserwatora: "
                      f"{PLIK_USTAWIEN_OBSERWATORA} — bieg wstrzymany "
                      f"(fail-closed)."], {"session_id": sesja_wznow}
    wywolanie = [program, "-p", polecenie_tekst,
                 "--output-format", "json",
                 "--settings", str(PLIK_USTAWIEN_OBSERWATORA),
                 "--allowedTools", *NARZEDZIA_DOZWOLONE]
    if sesja_wznow:
        wywolanie += ["--resume", str(sesja_wznow)]
    instrukcja = zloz_instrukcje_systemowa()
    if instrukcja:
        # Prompt bywa >150 KB (sakralne instrukcje + kontraktowa) — argv ma
        # twardy limit jądra 128 KB na jeden argument (MAX_ARG_STRLEN);
        # przekazujemy plikiem, nie literałem.
        tresc_promptu = instrukcja + "\n\n" + ZAKAZ_PAMIECI_EADMIN
        fd_prompt, nazwa_prompt = tempfile.mkstemp(
            prefix="obserwator-sysprompt-", suffix=".txt")
        with os.fdopen(fd_prompt, "w", encoding="utf-8") as plik_prompt:
            plik_prompt.write(tresc_promptu)
        wywolanie += ["--system-prompt-file", nazwa_prompt]
    else:
        # brak instrukcji operatora -> zakaz doklejany do promptu domyslnego
        wywolanie += ["--append-system-prompt", ZAKAZ_PAMIECI_EADMIN]
    model = model_obserwatora()
    if model:
        wywolanie += ["--model", model]
    limit = limit_czasu_s()
    try:
        przebieg_procesu = subprocess.run(
            wywolanie, env=srodowisko_procesu(), timeout=limit,
            cwd=str(HUB_ROOT),
            capture_output=True, text=True, encoding="utf-8", errors="replace")
        koperta = _koperta_json(przebieg_procesu.stdout)
        meta = {
            "session_id": koperta.get("session_id") or sesja_wznow,
            "is_error": bool(koperta.get("is_error")),
            "result": koperta.get("result"),
            "koszt_usd": koperta.get("total_cost_usd"),
            "tury": koperta.get("num_turns"),
        }
        return (przebieg_procesu.returncode,
                koncowka_dziennika(przebieg_procesu.stdout,
                                   przebieg_procesu.stderr),
                meta)
    except subprocess.TimeoutExpired as przekroczenie:
        def _tekst(wartosc) -> str:
            if isinstance(wartosc, bytes):
                return wartosc.decode("utf-8", errors="replace")
            return wartosc or ""
        linie = koncowka_dziennika(_tekst(przekroczenie.stdout),
                                   _tekst(przekroczenie.stderr))
        linie.append(f"Przekroczono limit czasu wykonania ({limit} s) — "
                     f"proces przerwany.")
        return None, linie, {"session_id": sesja_wznow}
    except OSError as blad:
        return None, [f"Uruchomienie programu claude nie powiodło się: {blad}"], \
            {"session_id": sesja_wznow}


# ── Strumień na żywo (flaga DANACO_HUB_MOST_STRUMIEN) ────────────────────────
# Ścieżka RÓWNOLEGŁA do uruchom_claude — wybierana WYŁĄCZNIE przez wołającego
# (wykonaj_zlecenie / przebieg_wznowien) na podstawie most_strumien_wlaczony().
# uruchom_claude POWYŻEJ zostaje NIETKNIĘTY — gwarancja, że flaga WYŁĄCZONA
# daje zachowanie dokładnie jak dotąd.

_WZORZEC_JOB_ID_NIEDOZWOLONE = re.compile(r"[^A-Za-z0-9_.\-]+")


def _bezpieczny_job_id(oznaczenie: str) -> str:
    """Sanityzacja job_id do [A-Za-z0-9_.-] przy budowie ścieżki pliku
    strumienia — zapora przed traversal (żaden separator ścieżki ani inny
    znak spoza zbioru nie przechodzi)."""
    czyste = _WZORZEC_JOB_ID_NIEDOZWOLONE.sub("_", str(oznaczenie or "")).strip("_")
    return czyste or "zlecenie"


def plik_strumienia(oznaczenie: str) -> Path:
    """Ścieżka pliku .jsonl zdarzeń JEDNEGO zlecenia (job_id = oznaczenie)."""
    return katalog_strumieni() / f"{_bezpieczny_job_id(oznaczenie)}.jsonl"


def _dopisz_zdarzenie_strumienia(plik: Path, typ: str, dane: dict) -> None:
    """Dopisuje jedno zdarzenie (jedna linia JSON, flush od razu) do pliku
    strumienia — front czyta ten sam plik na żywo (SSE po stronie serwer_hub,
    poza zakresem tego modułu)."""
    zdarzenie = {"typ": typ, "t": teraz(), "dane": dane}
    try:
        plik.parent.mkdir(parents=True, exist_ok=True)
        with open(plik, "a", encoding="utf-8") as uchwyt:
            uchwyt.write(json.dumps(zdarzenie, ensure_ascii=False) + "\n")
            uchwyt.flush()
    except OSError as blad:
        dziennik(f"strumień {plik.name}: błąd zapisu zdarzenia '{typ}': {blad!r}")


def _skrot_wejscia_narzedzia(nazwa: str, wej: dict) -> dict:
    """Skrót BEZPIECZNY wejścia narzędzia — tylko ścieżka/wzorzec (do
    kilkuset znaków), NIGDY pełna treść (np. content zapisu Write/Edit) —
    ochrona przed wyciekiem treści akt sprawy do pliku strumienia."""
    if nazwa in ("Read", "Write", "Edit", "NotebookEdit"):
        return {"sciezka": str(wej.get("file_path") or wej.get("notebook_path")
                               or "")[:300]}
    if nazwa in ("Grep", "Glob"):
        return {"wzorzec": str(wej.get("pattern") or "")[:200],
                "sciezka": str(wej.get("path") or "")[:300]}
    return {}


def _przetworz_linie_strumienia(plik: Path, linia: str, stan: dict) -> None:
    """Jedna linia stream-json → zdarzenie(a) .jsonl (mapowanie wzorowane na
    hub_eadmin `_przetworz_linie`, WZÓR, nieedytowany): system/init→init,
    assistant text→text, thinking→myslenie, tool_use→narzedzie,
    tool_result→wynik_narzedzia. Zdarzenie `result` NIE jest przepisywane
    wprost — jego koperta trafia do `stan` (meta biegu); kontraktowe
    zdarzenie `koniec` dopisuje wołający DOPIERO po ustaleniu wyniku CAŁEGO
    zlecenia (patrz _przetworz_bieg) — nie każdy bieg cząstkowy domyka
    sprawę (okno decyzyjne)."""
    try:
        zd = json.loads(linia)
    except ValueError:
        return
    if not isinstance(zd, dict):
        return
    typ = zd.get("type")
    if typ == "system" and zd.get("subtype") == "init":
        stan["sesja"] = zd.get("session_id") or stan.get("sesja")
        _dopisz_zdarzenie_strumienia(plik, "init", {
            "model": zd.get("model"),
            "sesja": stan.get("sesja"),
            "narzedzia": len(zd.get("tools") or []),
            "katalog": zd.get("cwd"),
        })
    elif typ == "assistant":
        for blok in (zd.get("message") or {}).get("content") or []:
            if not isinstance(blok, dict):
                continue
            if blok.get("type") == "text" and blok.get("text"):
                _dopisz_zdarzenie_strumienia(plik, "text", {"tekst": blok["text"]})
            elif blok.get("type") == "thinking" and blok.get("thinking"):
                _dopisz_zdarzenie_strumienia(plik, "myslenie",
                                             {"tekst": blok["thinking"]})
            elif blok.get("type") == "tool_use":
                nazwa = str(blok.get("name") or "narzędzie")
                wej = blok.get("input") if isinstance(blok.get("input"), dict) else {}
                _dopisz_zdarzenie_strumienia(plik, "narzedzie", {
                    "nazwa": nazwa,
                    "id_wywolania": str(blok.get("id") or ""),
                    **_skrot_wejscia_narzedzia(nazwa, wej),
                })
    elif typ == "user":
        for blok in (zd.get("message") or {}).get("content") or []:
            if isinstance(blok, dict) and blok.get("type") == "tool_result":
                _dopisz_zdarzenie_strumienia(plik, "wynik_narzedzia", {
                    "blad": bool(blok.get("is_error")),
                    "id_wywolania": str(blok.get("tool_use_id") or ""),
                })
    elif typ == "result":
        stan["wynik_koperty"] = zd


def uruchom_claude_strumien(polecenie_tekst: str, plik_strumien: Path,
                            sesja_wznow: str | None = None
                            ) -> tuple[int | None, list[str], dict]:
    """Odpowiednik uruchom_claude — ŚCIEŻKA STRUMIENIOWA (flaga ON): zamiast
    subprocess.run(--output-format json) idzie subprocess.Popen
    (--output-format stream-json --verbose) + wątek czytający stdout
    linia-po-linii, dopisujący znormalizowane zdarzenia do `plik_strumien`
    (patrz _przetworz_linie_strumienia). Limit czasu jak dotąd (Timer → kill,
    wzorem hub_eadmin `_czytaj_bieg`).

    Zwraca (kod wyjścia albo None, końcówka dziennika procesu, meta) — TEN
    SAM kształt co uruchom_claude, żeby wołający (wykonaj_zlecenie,
    przebieg_wznowien) mógł traktować obie ścieżki zamiennie."""
    program = program_claude()
    if not program:
        return None, ["Nie znaleziono programu claude w PATH "
                      "(można wskazać zmienną DANACO_HUB_CLAUDE)."], {}
    # Bezpieczeństwo A1 (fail-closed) — jak w uruchom_claude.
    if not PLIK_USTAWIEN_OBSERWATORA.is_file():
        return None, [f"Brak profilu uprawnień obserwatora: "
                      f"{PLIK_USTAWIEN_OBSERWATORA} — bieg wstrzymany "
                      f"(fail-closed)."], {"session_id": sesja_wznow}
    wywolanie = [program, "-p", polecenie_tekst,
                 "--output-format", "stream-json", "--verbose",
                 "--settings", str(PLIK_USTAWIEN_OBSERWATORA),
                 "--allowedTools", *NARZEDZIA_DOZWOLONE]
    if sesja_wznow:
        wywolanie += ["--resume", str(sesja_wznow)]
    nazwa_prompt: str | None = None
    instrukcja = zloz_instrukcje_systemowa()
    if instrukcja:
        tresc_promptu = instrukcja + "\n\n" + ZAKAZ_PAMIECI_EADMIN
        fd_prompt, nazwa_prompt = tempfile.mkstemp(
            prefix="obserwator-sysprompt-", suffix=".txt")
        with os.fdopen(fd_prompt, "w", encoding="utf-8") as plik_prompt:
            plik_prompt.write(tresc_promptu)
        wywolanie += ["--system-prompt-file", nazwa_prompt]
    else:
        wywolanie += ["--append-system-prompt", ZAKAZ_PAMIECI_EADMIN]
    model = model_obserwatora()
    if model:
        wywolanie += ["--model", model]
    limit = limit_czasu_s()

    try:
        proces = subprocess.Popen(
            wywolanie, env=srodowisko_procesu(), cwd=str(HUB_ROOT),
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace")
    except OSError as blad:
        if nazwa_prompt:
            Path(nazwa_prompt).unlink(missing_ok=True)
        return None, [f"Uruchomienie programu claude nie powiodło się: {blad}"], \
            {"session_id": sesja_wznow}

    stan: dict = {"sesja": sesja_wznow, "surowe_linie": []}
    przekroczono = {"limit": False}

    def _ubij_po_limicie() -> None:
        przekroczono["limit"] = True
        try:
            proces.kill()
        except OSError:
            pass

    budzik = threading.Timer(limit, _ubij_po_limicie)
    budzik.daemon = True
    budzik.start()

    def _czytaj() -> None:
        try:
            for linia in proces.stdout:
                linia = linia.strip()
                if not linia:
                    continue
                stan["surowe_linie"].append(linia)
                _przetworz_linie_strumienia(plik_strumien, linia, stan)
        except (OSError, ValueError):
            pass

    watek = threading.Thread(target=_czytaj,
                             name="obserwator-strumien-czytnik", daemon=True)
    watek.start()
    watek.join()
    budzik.cancel()
    try:
        proces.wait(timeout=10)
    except (subprocess.TimeoutExpired, OSError):
        try:
            proces.kill()
        except OSError:
            pass

    wyjscie_bledow = ""
    try:
        wyjscie_bledow = proces.stderr.read() or ""
    except (OSError, ValueError):
        pass
    # Domknięcie uchwytów potoku (stdout już wyczerpany przez wątek czytający
    # do EOF, ale obiekt pliku trzeba jawnie zamknąć — inaczej ResourceWarning).
    for uchwyt in (proces.stdout, proces.stderr):
        try:
            if uchwyt:
                uchwyt.close()
        except OSError:
            pass
    if nazwa_prompt:
        Path(nazwa_prompt).unlink(missing_ok=True)

    koperta = stan.get("wynik_koperty") or {}
    meta = {
        "session_id": koperta.get("session_id") or stan.get("sesja") or sesja_wznow,
        "is_error": bool(koperta.get("is_error")),
        "result": koperta.get("result"),
        "koszt_usd": koperta.get("total_cost_usd"),
        "tury": koperta.get("num_turns"),
    }
    linie_dziennika = koncowka_dziennika(
        "\n".join(stan.get("surowe_linie") or []), wyjscie_bledow)
    if przekroczono["limit"]:
        linie_dziennika.append(f"Przekroczono limit czasu wykonania ({limit} s) "
                               f"— proces przerwany.")
        return None, linie_dziennika, meta
    return proces.returncode, linie_dziennika, meta


# ── Budowa wyniku (format odczytywany przez backend serwer_hub) ──────────────

def _status_kanoniczny(rekord: dict, kod_wyjscia: int | None) -> tuple[str, str]:
    """Status kanoniczny wyniku (OK albo BLAD) oraz opis wyniku.

    Kolejność ustalania: jawny status z pliku wyniku modułu umiejętności →
    pole wynik z tego pliku → kod wyjścia procesu (0 = OK, inaczej BLAD)."""
    jawny = str(rekord.get("status") or "").upper()
    if jawny in (STATUS_OK, "GOTOWE"):
        return STATUS_OK, str(rekord.get("wynik") or WYNIK_WYKONANE)
    if jawny in (STATUS_BLAD, "ERROR"):
        return STATUS_BLAD, str(rekord.get("wynik") or WYNIK_NIEPOWODZENIE)

    opis = str(rekord.get("wynik") or "").upper()
    if opis in (WYNIK_WYKONANE, "OCZEKUJE-NA-OPERATORA", WYNIK_PROBA, "PROBA"):
        return STATUS_OK, str(rekord.get("wynik"))
    if opis in (WYNIK_NIEPOWODZENIE, STATUS_BLAD):
        return STATUS_BLAD, str(rekord.get("wynik"))

    if kod_wyjscia == 0:
        return STATUS_OK, WYNIK_WYKONANE
    return STATUS_BLAD, WYNIK_NIEPOWODZENIE


def _metadane_zlecenia(rekord: dict, oznaczenie: str, zlecenie: dict,
                       plik_zlecenia: Path, status: str, opis: str) -> dict:
    """Uzupełnia rekord wyniku o pola wymagane przez backend serwer_hub
    (id, job_id, status) oraz o metadane sprawy — bez nadpisywania pól,
    które moduł umiejętności zapisał wprost do pliku wyniku."""
    rekord["id"] = oznaczenie
    rekord["job_id"] = oznaczenie
    rekord["status"] = status
    rekord.setdefault("wynik", opis)
    rekord.setdefault("preset", zlecenie.get("preset"))
    rekord.setdefault("case_folder", zlecenie.get("case_folder"))
    rekord.setdefault("sygnatura", zlecenie.get("sygnatura"))
    rekord.setdefault("sprawa", zlecenie.get("sprawa"))
    rekord.setdefault("zakres", zlecenie.get("zakres"))
    # Propagacja id_rozmowy — addytywnie, bez nadpisania
    # wartości, którą moduł umiejętności ewentualnie już zapisał wprost.
    rekord.setdefault("id_rozmowy",
                      (zlecenie.get("parametry") or {}).get("id_rozmowy"))
    rekord["zlecenie"] = str(plik_zlecenia)
    rekord["zakonczono"] = teraz()
    return rekord


def wynik_proby(oznaczenie: str, zlecenie: dict, plik_zlecenia: Path) -> dict:
    """Wynik trybu próbnego — status OK z adnotacją PRÓBA (bez uruchamiania
    Claude Code)."""
    rekord = {"uwaga": "Tryb próbny — Claude Code nie został uruchomiony."}
    return _metadane_zlecenia(rekord, oznaczenie, zlecenie, plik_zlecenia,
                              STATUS_OK, WYNIK_PROBA)


def wynik_wykonania(oznaczenie: str, zlecenie: dict, plik_zlecenia: Path,
                    plik_wyniku: Path, kod_wyjscia: int | None,
                    linie: list[str]) -> dict:
    """Wynik po uruchomieniu Claude Code. Bazuje na pliku wyniku zapisanym
    przez moduł umiejętności (jeżeli powstał); w jego braku syntezuje wynik
    o statusie BLAD z kodu wyjścia i końcówki dziennika procesu."""
    baza = wczytaj_json(plik_wyniku)
    if isinstance(baza, dict):
        rekord = dict(baza)
    else:
        rekord = {"wynik": WYNIK_NIEPOWODZENIE,
                  "kod_wyjscia": kod_wyjscia,
                  "koncowka_dziennika": linie}
    status, opis = _status_kanoniczny(rekord, kod_wyjscia)
    if status == STATUS_BLAD:
        rekord.setdefault("kod_wyjscia", kod_wyjscia)
        rekord.setdefault("koncowka_dziennika", linie)
    return _metadane_zlecenia(rekord, oznaczenie, zlecenie, plik_zlecenia,
                              status, opis)


# ── Okno decyzyjne (wykrywanie) ──────────────────────────────────────────────

def _wykryj_okno_decyzyjne(rekord: dict, meta: dict, opis: str) -> dict | None:
    """Rozpoznaje okno decyzyjne (stan OCZEKUJE-NA-OPERATORA). Głównym sygnałem
    jest pole stanu wyniku (opis == OCZEKUJE-NA-OPERATORA — struktura, nie
    proza); zapasowo znacznik w prozie result/przyczyna (kruche — tylko
    fallback). Treść pytania preferuje pole strukturalne pytanie_do_operatora.
    Zwraca {pytanie, opcje} albo None."""
    strukturalnie = str(opis or "").upper() == WYNIK_OCZEKUJE
    if not strukturalnie:
        proza = " ".join(str(x) for x in (
            rekord.get("wynik"), rekord.get("przyczyna"),
            meta.get("result")) if x)
        if WYNIK_OCZEKUJE not in proza.upper():
            return None
    pytanie = str(rekord.get("pytanie_do_operatora")
                  or rekord.get("pytanie")
                  or rekord.get("okno_decyzyjne")
                  or rekord.get("przyczyna")
                  or meta.get("result") or "").strip()
    if not pytanie:
        pytanie = ("Senior Partner (Harvey) oczekuje decyzji Operatora "
                   "w tej sprawie.")
    opcje = rekord.get("opcje")
    opcje = ([str(o).strip() for o in opcje if str(o).strip()][:8]
             if isinstance(opcje, list) else [])
    return {"pytanie": pytanie[:2000], "opcje": opcje}


# ── Obsługa zlecenia (pętla interaktywna: domknięcie albo wstrzymanie) ────────

def _przetworz_bieg(oznaczenie: str, zlecenie: dict, plik_zlecenia: Path,
                    plik_wyniku: Path, schemat: dict,
                    kod_wyjscia: int | None, linie: list[str],
                    meta: dict) -> str:
    """Po biegu Harveya: buduje wynik (plik wyniku + koperta), wykrywa okno
    decyzyjne i albo WSTRZYMUJE zlecenie (rejestruje okno, stan CZEKA), albo
    DOMYKA je (zapis wyniku + stan końcowy). Wspólne dla biegu początkowego
    i wznowienia. Zwraca 'wstrzymane' albo 'domkniete'."""
    pole = schemat["pole"]
    rekord = wynik_wykonania(oznaczenie, zlecenie, plik_zlecenia,
                             plik_wyniku, kod_wyjscia, linie)
    sesja = meta.get("session_id")
    if sesja:
        rekord.setdefault("sesja", sesja)
    okno = _wykryj_okno_decyzyjne(rekord, meta, str(rekord.get("wynik") or ""))

    if okno and hub_decyzje is not None:
        # ── WSTRZYMANIE — okno decyzyjne Operatora ──
        rekord["status"] = STATUS_OK
        rekord["wynik"] = WYNIK_OCZEKUJE
        rekord["pytanie_do_operatora"] = okno["pytanie"]
        if okno["opcje"]:
            rekord["opcje"] = okno["opcje"]
        # Interim wynik do skrzynki — zachowany odbiór stanu OCZEKUJE-NA-OPERATORA.
        zapisz_json(plik_wyniku, rekord)
        sygnatura = str(zlecenie.get("sygnatura") or rekord.get("sygnatura") or "")
        rozmowa = f"sprawa {sygnatura}" if sygnatura else f"zlecenie {oznaczenie}"
        try:
            hub_decyzje.utworz_lub_zaktualizuj(oznaczenie, {
                "stan": hub_decyzje.STAN_CZEKA,
                "sesja": sesja,
                "sprawa": zlecenie.get("sprawa") or sygnatura,
                "case_folder": zlecenie.get("case_folder"),
                "sygnatura": sygnatura,
                "preset": zlecenie.get("preset"),
                "id_rozmowy": (zlecenie.get("parametry") or {}).get("id_rozmowy"),
                "rozmowa": rozmowa,
                "pytanie": okno["pytanie"],
                "opcje": okno["opcje"],
                "plik_zlecenia": str(plik_zlecenia),
                "plik_wyniku": str(plik_wyniku),
                "schemat_pole": pole,
            })
        except Exception as blad:
            dziennik(f"zlecenie {oznaczenie}: BŁĄD rejestru okien: {blad!r}")
        swieze = wczytaj_json(plik_zlecenia) or zlecenie
        swieze[pole] = schemat["czeka"]
        swieze["wstrzymano"] = teraz()
        zapisz_json(plik_zlecenia, swieze)
        dziennik(f"zlecenie {oznaczenie}: OKNO DECYZYJNE — wstrzymane "
                 f"({pole}={schemat['czeka']}, sesja={sesja}); "
                 f"pytanie: {okno['pytanie'][:120]}")
        return "wstrzymane"

    # ── DOMKNIĘCIE — wynik terminalny ──
    if okno and hub_decyzje is None:
        dziennik(f"zlecenie {oznaczenie}: OCZEKUJE-NA-OPERATORA, lecz rejestr "
                 f"okien niedostępny ({_BLAD_IMPORTU_REJESTRU}) — domykam bez "
                 f"pętli interaktywnej")
    zapisz_json(plik_wyniku, rekord)
    dziennik(f"zlecenie {oznaczenie}: zapisano wynik status={rekord['status']} "
             f"({rekord.get('wynik')})")
    # Most strumieniowy (flaga ON) — zdarzenie 'koniec' TYLKO przy domknięciu
    # (terminal); przy wstrzymaniu (gałąź WYŻEJ) plik .jsonl zostaje otwarty —
    # wznowienie dopisuje dalszy ciąg do TEGO SAMEGO pliku (job_id=oznaczenie).
    if most_strumien_wlaczony():
        _dopisz_zdarzenie_strumienia(plik_strumienia(oznaczenie), "koniec", {
            "ok": rekord["status"] == STATUS_OK,
            "status": rekord["status"],
            "wynik": rekord.get("wynik"),
            "job_id": oznaczenie,
            "pliki": rekord.get("pliki"),
        })
    domkniecie = (schemat["domkniete"] if rekord["status"] == STATUS_OK
                  else schemat["domkniete_blad"])
    swieze = wczytaj_json(plik_zlecenia) or zlecenie
    swieze[pole] = domkniecie
    swieze["zakonczono"] = teraz()
    zapisz_json(plik_zlecenia, swieze)
    dziennik(f"zlecenie {oznaczenie}: domknięte ({pole}={domkniecie})")
    if hub_decyzje is not None:
        try:
            hub_decyzje.zamknij(oznaczenie, rekord.get("wynik"))
        except Exception:
            pass
    return "domkniete"


def wykonaj_zlecenie(plik_zlecenia: Path, zlecenie: dict, schemat: dict,
                     proba: bool) -> None:
    pole = schemat["pole"]
    oznaczenie = str(zlecenie.get("id") or plik_zlecenia.stem)
    plik_wyniku = katalog_wynikow() / f"{oznaczenie}.json"

    # 1. Atomowe oznaczenie podjęcia (właściwe pole i wartość dla formatu).
    zlecenie[pole] = schemat["podjete"]
    zlecenie["podjeto"] = teraz()
    zapisz_json(plik_zlecenia, zlecenie)
    dziennik(f"zlecenie {oznaczenie}: podjęte ({pole}={schemat['podjete']})")

    # 2. Tryb próbny — bez uruchamiania Claude Code (i bez okien decyzyjnych).
    if proba:
        rekord = wynik_proby(oznaczenie, zlecenie, plik_zlecenia)
        zapisz_json(plik_wyniku, rekord)
        dziennik(f"zlecenie {oznaczenie}: tryb próbny — zapisano wynik "
                 f"status={rekord['status']} ({rekord.get('wynik')})")
        swieze = wczytaj_json(plik_zlecenia) or zlecenie
        swieze[pole] = schemat["domkniete"]
        swieze["zakonczono"] = teraz()
        zapisz_json(plik_zlecenia, swieze)
        dziennik(f"zlecenie {oznaczenie}: domknięte ({pole}={schemat['domkniete']})")
        return

    # 3. Bieg początkowy Harveya — ścieżka blokująca (domyślna,
    # --output-format json → session_id) albo strumieniowa (flaga
    # DANACO_HUB_MOST_STRUMIEN, stream-json na żywo do
    # strumienie/<job_id>.jsonl); wybór WYŁĄCZNIE tutaj — uruchom_claude sam
    # pozostaje nietknięty (flaga WYŁĄCZONA = zachowanie dokładnie jak dotąd).
    if most_strumien_wlaczony():
        kod_wyjscia, linie, meta = uruchom_claude_strumien(
            polecenie_zlecenia(plik_zlecenia, plik_wyniku),
            plik_strumienia(oznaczenie))
    else:
        kod_wyjscia, linie, meta = uruchom_claude(
            polecenie_zlecenia(plik_zlecenia, plik_wyniku))
    dziennik(f"zlecenie {oznaczenie}: bieg zakończony (kod={kod_wyjscia}, "
             f"session_id={meta.get('session_id')})")

    # 4. Domknięcie albo wstrzymanie na oknie decyzyjnym.
    _przetworz_bieg(oznaczenie, zlecenie, plik_zlecenia, plik_wyniku, schemat,
                    kod_wyjscia, linie, meta)


def przebieg(proba: bool) -> int:
    """Jeden skan skrzynki zleceń. Zwraca liczbę obsłużonych zleceń."""
    skrzynka = katalog_zlecen()
    if not skrzynka.is_dir():
        return 0
    obsluzone = 0
    for plik in sorted(skrzynka.glob("*.json")):
        zlecenie = wczytaj_json(plik)
        if zlecenie is None:
            dziennik(f"pominięto {plik.name}: treść nie jest prawidłowym "
                     f"obiektem JSON")
            continue
        schemat = schemat_zlecenia(zlecenie)
        if schemat is None:
            dziennik(f"pominięto {plik.name}: brak pola stanu (status ani stan)")
            continue
        if zlecenie.get(schemat["pole"]) != schemat["nowe"]:
            continue  # nie-świeże (podjęte / wstrzymane / domknięte) — pomijamy
        wykonaj_zlecenie(plik, zlecenie, schemat, proba)
        obsluzone += 1
    return obsluzone


def przebieg_wznowien(proba: bool) -> int:
    """Wznawia sprawy, w których Operator odpowiedział na okno decyzyjne
    (rejestr okien: stan 'odpowiedziano' → atomowo przejęte na 'wznawiane').
    Kontynuuje bieg Harveya w TEJ SAMEJ sesji CLI (--resume <sesja>), po czym
    ponownie domyka albo wstrzymuje. Zwraca liczbę wznowień."""
    if proba or hub_decyzje is None:
        return 0
    try:
        okna = hub_decyzje.zajmij_do_wznowienia()
    except Exception as blad:
        dziennik(f"rejestr okien: błąd pobierania do wznowienia: {blad!r}")
        return 0
    wznowione = 0
    for okno in okna:
        oznaczenie = str(okno.get("id"))
        plik_zlecenia = Path(okno.get("plik_zlecenia") or "")
        plik_wyniku = Path(okno.get("plik_wyniku")
                           or (katalog_wynikow() / f"{oznaczenie}.json"))
        sesja = okno.get("sesja")
        zlecenie = wczytaj_json(plik_zlecenia)
        if zlecenie is None:
            dziennik(f"wznowienie {oznaczenie}: brak pliku zlecenia "
                     f"{plik_zlecenia} — okno domknięte awaryjnie")
            try:
                hub_decyzje.zamknij(oznaczenie, WYNIK_NIEPOWODZENIE)
            except Exception:
                pass
            continue
        schemat = schemat_zlecenia(zlecenie)
        if schemat is None:
            dziennik(f"wznowienie {oznaczenie}: brak pola stanu — pomijam")
            continue
        # Ponowne oznaczenie podjęcia (W-TOKU/PRZETWARZANE) na czas biegu.
        zlecenie[schemat["pole"]] = schemat["podjete"]
        zlecenie["wznowiono"] = teraz()
        zapisz_json(plik_zlecenia, zlecenie)
        dziennik(f"wznowienie {oznaczenie}: decyzja Operatora przyjęta "
                 f"(«{str(okno.get('decyzja') or '')[:80]}»), "
                 f"--resume sesja={sesja}")
        # Wznowienie: flaga ON kontynuuje strumień w TYM SAMYM pliku
        # (job_id = oznaczenie) — Operator widzi dalszy ciąg na żywo po
        # udzieleniu decyzji na oknie.
        if most_strumien_wlaczony():
            kod_wyjscia, linie, meta = uruchom_claude_strumien(
                polecenie_wznowienia(okno, plik_wyniku),
                plik_strumienia(oznaczenie), sesja_wznow=sesja)
        else:
            kod_wyjscia, linie, meta = uruchom_claude(
                polecenie_wznowienia(okno, plik_wyniku), sesja_wznow=sesja)
        dziennik(f"wznowienie {oznaczenie}: bieg zakończony (kod={kod_wyjscia}, "
                 f"session_id={meta.get('session_id')})")
        _przetworz_bieg(oznaczenie, zlecenie, plik_zlecenia, plik_wyniku,
                        schemat, kod_wyjscia, linie, meta)
        wznowione += 1
    return wznowione


# ── Uruchomienie ─────────────────────────────────────────────────────────────

def main(argumenty: list[str] | None = None) -> int:
    for strumien in (sys.stdout, sys.stderr):
        if hasattr(strumien, "reconfigure"):
            strumien.reconfigure(encoding="utf-8", errors="replace")

    opis_programu = ("Obserwator skrzynki zleceń — integracja aplikacji "
                     "Danaco Hub z systemem Danaco LexAI Pro.")
    analiza_wywolania = argparse.ArgumentParser(description=opis_programu)
    analiza_wywolania.add_argument(
        "--jeden-przebieg", action="store_true",
        help="jednorazowy skan skrzynki zleceń i wyjście "
             "(testy, wywołania z aplikacji Hub)")
    analiza_wywolania.add_argument(
        "--proba", action="store_true",
        help="tryb próbny — bez uruchamiania Claude Code zapisuje wynik OK "
             "z adnotacją PRÓBA")
    ustawienia = analiza_wywolania.parse_args(argumenty)

    katalog_zlecen().mkdir(parents=True, exist_ok=True)
    katalog_wynikow().mkdir(parents=True, exist_ok=True)

    dziennik(f"obserwator skrzynki zleceń: uruchomienie | "
             f"zlecenia: {katalog_zlecen()} | wyniki: {katalog_wynikow()} | "
             f"interwał: {interwal_s()} s | limit czasu: {limit_czasu_s()} s | "
             f"tryb próbny: {'tak' if ustawienia.proba else 'nie'}")
    dziennik(f"kanał Harveya | model: {model_obserwatora() or 'domyślny'} | "
             f"MAX_THINKING_TOKENS: {budzet_myslenia_tokenow()} | "
             f"profil uprawnień: {PLIK_USTAWIEN_OBSERWATORA.name} "
             f"({'obecny' if PLIK_USTAWIEN_OBSERWATORA.is_file() else 'BRAK — fail-closed'}) | "
             f"rejestr okien: {'aktywny' if hub_decyzje is not None else 'NIEDOSTĘPNY (' + str(_BLAD_IMPORTU_REJESTRU) + ')'}")

    if ustawienia.jeden_przebieg:
        obsluzone = przebieg(ustawienia.proba)
        wznowione = przebieg_wznowien(ustawienia.proba)
        dziennik(f"jeden przebieg zakończony — nowe zlecenia: {obsluzone}, "
                 f"wznowienia: {wznowione}")
        return 0

    try:
        while True:
            przebieg(ustawienia.proba)
            przebieg_wznowien(ustawienia.proba)
            time.sleep(interwal_s())
    except KeyboardInterrupt:
        dziennik("obserwator zatrzymany")
        return 0


if __name__ == "__main__":
    sys.exit(main())
