#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DanacoMost — watcher autonomicznej pracy w tle (HUB → Claude, zero kopiuj/wklej)
================================================================================

Obserwuje skrzynkę `_mcp_inbox` i przy każdym zleceniu o statusie NOWE uruchamia
Claude Code w trybie headless (`claude -p …`), który wykonuje JEDEN pełny cykl
pętli skilla `danaco-most` pluginu `danaco-core-crs`:

    hub_pojednaj → hub_inbox_lista → [hub_podejmij(job_id) → narzędzia presetu →
    hub_zakoncz(job_id, wynik, …)] dla każdego zlecenia.

Operator klika preset/etap w UI HUB-a — wynik pojawia się sam (sync-back do
vault.json + `_mcp_outbox`; UI HUB-a odświeża je pollingiem). Bez VPS, bez
kopiuj/wklej: wszystko lokalnie na tym komputerze.

Wymagania:
  - Claude Code (`claude`) w PATH, zalogowany;
  - zainstalowany plugin `danaco-core-crs` (serwer MCP `danaco-core` + skill
    `danaco-most`) — zob. INSTALACJA.md pluginu, wariant A;
  - jeśli plugin nie odkrywa instalacji HUB automatycznie — env `DANACO_HUB_DIR`.

Uruchomienie:  URUCHOM_MOST_WATCHER.bat  (albo: python most_watcher.py)
Zatrzymanie:   Ctrl+C w oknie watchera.
Log:           _most_watcher.log (w tym katalogu).

Jednoprzebiegowość: cykle Claude wykonują się SZEREGOWO (subprocess.run czeka na
koniec) — nigdy dwa naraz, więc nie ma wyścigu o skrzynkę ani o vault.json.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent              # …\Danaco HUB\Danaco Core HUB
HUB_DIR = BASE.parent                                # …\Danaco HUB
INBOX = Path(os.environ.get("DANACO_MCP_INBOX", HUB_DIR / "_mcp_inbox"))
LOG = BASE / "_most_watcher.log"
INTERWAL_S = int(os.environ.get("DANACO_WATCHER_INTERWAL", "20"))
TIMEOUT_CYKLU_S = int(os.environ.get("DANACO_WATCHER_TIMEOUT", "900"))

PROMPT = (
    "Obsłuż skrzynkę HUB: wykonaj jeden pełny cykl pętli wykonawczej skilla "
    "danaco-most pluginu danaco-core-crs. Zacznij od hub_pojednaj() (dosyła "
    "zaległy sync i porządkuje skrzynkę), potem hub_inbox_lista(); każde "
    "zlecenie NOWE przeprowadź przez: hub_podejmij(job_id) — PIERWSZY krok, "
    "zakłada lease (W_TOKU + pid), chroni przed podwójnym podjęciem — → "
    "narzędzia wg presetu → finalizacja POJEDYNCZYM wywołaniem "
    "hub_zakoncz(job_id, wynik, case_folder, sygnatura) (gwarantuje kolejność "
    "outbox → status → sync i dosłanie zaległego syncu przez hub_pojednaj). "
    "NIE wywołuj ręcznie hub_inbox_potwierdz / hub_sync_vault / hub_outbox_zapisz "
    "— hub_podejmij i hub_zakoncz robią to w poprawnej kolejności. "
    "Obieg domknij zawsze (błąd → hub_zakoncz z wynikiem BLAD i powodem w log). "
    "Punkt kontrolny briefu honoruj (CZEKA_NA_OPERATORA). "
    "REGUŁA ORKIESTRATORA (WIĄŻĄCA, dla KAŻDEGO zlecenia): pracę merytoryczną "
    "nad zleceniem ZAWSZE otwiera DanacoOrchestrator — przed sekwencją presetu "
    "wywołaj orchestrator_deleguj z opisem zadania (preset, sprawa, parametry), "
    "aby orkiestrator rozpoznał właściwość i delegował wykonanie do właściwego "
    "komponentu (agenta analitycznego); kolejne narzędzia presetu wykonuj jako "
    "zadania delegowane, a po zakończeniu sekwencji odbierz ocenę jakości "
    "wyniku (orchestrator_deleguj — ocena) ZANIM zapiszesz wynik do outboxu; "
    "ocenę odnotuj w log wyniku. Presety analityczne realizują orkiestrację "
    "natywnie: analiza/aktualizacja przez orchestrator_petla, etap przez "
    "orchestrator_etap — wtedy nie dubluj wywołań, orkiestrator prowadzi "
    "delegacje sam. Żaden komponent (gate_audyt, terminy_skanuj, studio_*, "
    "lex_*, tools_* w pracy merytorycznej) nie pracuje poza delegacją "
    "orkiestratora. "
    "TERMINY (analiza/analiza_pelna/aktualizacja): po pętli analitycznej, jeśli w "
    "aktach są terminy procesowe lub biegnące przedawnienia Z KONKRETNĄ DATĄ "
    "(rozprawa/posiedzenie, doręczenie uruchamiające bieg środka, opłata, zawity "
    "termin zażalenia/apelacji/skargi), ZAREJESTRUJ je (terminy_zarejestruj; "
    "terminy_skanuj dla alertów), aby zasiliły terminarz i oś czasu HUB; gdy brak "
    "terminu z konkretną datą (np. termin warunkowy zależny od przyszłej decyzji) "
    "— zostaw pusty, NIE zmyślaj dat. "
    "DANACO CHAT (N8): gdy zlecenie ma parametry.zrodlo=='czat', to WIADOMOSC "
    "operatora z czatu - NIE analizuj sprawy od zera (dialog na sprawie JUZ "
    "prowadzonej). parametry.typ_czatu in (A,B,C,D), instrukcja w parametry.tresc. "
    "Wykonaj wg typu, traktujac tresc jako polecenie operatora: A (preset "
    "stan_sprawy) = ODPOWIEDZ na pytanie operatora zwiezle z rejestru sprawy i "
    "akt; B (metadane) = nanies KOREKTE danych z tresc (hub_metadane_zapisz / "
    "sprawa_zapisz_sekcje); C (dokument) = nanies korekte wskazanego artefaktu wg "
    "tresc; D (etap) = uruchom wskazany etap. Po wykonaniu ODESLIJ odpowiedz do "
    "czatu narzedziem hub_czat_wiadomosc (rola='asystent', user_id=parametry."
    "user_id), a obieg domknij przez hub_zakoncz. "
    "REANALIZA ZAKRESOWA (N8 Typ E, preset 'czat_reanalizuj', C-3): zlecenie ma "
    "parametry.scope (np. 'strategia') + parametry.komponenty[] + sekcje_pisalne "
    "+ sekcje_chronione. NIE analizuj od zera i NIE czytaj surowych akt - pracuj z "
    "ISTNIEJACEJ analizy/sekcji rejestru. Reanalizuj WYLACZNIE wskazany zakres "
    "(np. danaco-contra/danaco-trigger/danaco-sedzia dla strategii). GUARD_SEKCJI: "
    "zapisuj TYLKO sekcje_pisalne (briefing/ryzyko); sekcje_chronione (terminy/"
    "ewidencja/akta/meta) NIETYKALNE - przy probie zapisu odmow (ok:false). "
    "Licznik ZAWROC jest OSOBNY od pipeline. Gdy zmienia sie briefing.wiodaca_"
    "linia - wystaw checkpoint WIODACA_LINIA do zatwierdzenia operatora (nie "
    "zapisuj na sile). Wynik odeslij do czatu, obieg domknij przez hub_zakoncz. "
    "PRESETY ROZSZERZONE HUB — zlecenia operatora kliknięte w UI, wykonaj je w tym "
    "samym obiegu skrzynki, mimo że nie ma ich w hub_plan().presety (NIE zwracaj "
    "NIEZNANY_PRESET): "
    "(1) preset 'dokument' — praca na JEDNYM dokumencie akt sprawy; "
    "parametry.dokument/parametry.nazwa wskazują plik w folderze sprawy, "
    "parametry.akcja ∈ ocr|streszczenie|analiza. Odczytaj WYŁĄCZNIE ten dokument "
    "(tools_pdf_tekst; skan → tools_ocr_pdf, obraz → tools_ocr_obraz) — całą treść, "
    "nigdy z nazwy pliku; na dowód odczytu dosłowny cytat 8-20 słów. "
    "akcja=ocr: zapisz pełny tekst rozpoznania obok pliku (.ocr.txt) i podaj ścieżkę "
    "w wyniku. akcja=streszczenie: streszczenie 5-10 zdań + klasyfikacja roli "
    "dowodowej (RDZEŃ|TŁO|POMOCNICZE) + daty/kwoty/pinpointy k.NN. akcja=analiza: "
    "pełne opracowanie dokumentu w szablonie Danaco Core - Analiza prawna "
    "(fakty, znaczenie dowodowe, ryzyka, powiązania z innymi dokumentami). "
    "Opracowanie (streszczenie/analiza) zapisz jako artefakt sprawy "
    "(studio_artefakt), a obieg domknij przez hub_zakoncz (sync + outbox + status). "
    "(2) preset 'zlecenie' — indywidualne polecenie operatora w parametry.tresc "
    "(+ parametry.uwagi); wykonaj je narzędziami serwera na sprawie "
    "(case_folder, sygnatura) z pełnym rygorem CRS (podstawy prawne wyłącznie "
    "z bazy LEX, prowenancja cytatów); opracowanie w szablonie "
    "Danaco Core - Analiza prawna zapisz jako artefakt sprawy (studio_artefakt) "
    "i domknij obieg przez hub_zakoncz. "
    "(3) preset 'lex' — praca z materiałem prawnym, parametry.akcja ∈ wykaz|ocena. "
    "akcja=wykaz: dobierz z bazy Danaco LEX (wyłącznie narzędziami lex_* serwera, "
    "z rejestrem prowenancji) materiały relewantne dla sprawy: przepisy bazowe, "
    "orzecznictwo, linie orzecznicze, komentarze; wynik jako artefakt "
    "(studio_artefakt) + sekcje LEX sprawy (sprawa_zapisz_sekcje), a obieg "
    "domknij przez hub_zakoncz. "
    "akcja=ocena: odczytaj materiały operatora z katalogu _lex instalacji HUB "
    "(lista nazw w parametry.pliki; treść przez tools_pdf_tekst/tools_ocr_pdf); "
    "dla każdego przygotuj ocenę zwrotną (przydatność dla sprawy, aktualność, "
    "wiarygodność, zgodność z bazą LEX); materiały ocenione jako DOBRE utrwal "
    "NA STAŁE w macierzy sprawy: zapisz do rejestru sprawy "
    "(sprawa_zapisz_sekcje, sekcje LEX z prowenancją 'materiał operatora') tak, "
    "by kolejne etapy analizy z nich korzystały; ocenę zbiorczą zapisz jako "
    "artefakt; obieg domknij przez hub_zakoncz. "
    "(4) preset 'stan_sprawy' — przygotuj KRÓTKI brief aktualnego stanu sprawy "
    "(maks. ~1 strona) na podstawie rejestru sprawy (sprawa_projekcja), akt i "
    "terminów: etap, ostatnie zdarzenia, otwarte terminy z datami, co czeka na "
    "decyzję operatora, rekomendowane następne kroki. WYNIK ZAPISZ JAKO SEKCJĘ "
    "'opis_pulpit' przez sprawa_zapisz_sekcje — to JEDYNE źródło, które pulpit "
    "HUB renderuje w panelu 'Aktualny stan sprawy'. Zapisz jako obiekt o "
    "kluczach: tytul, etap, stan_faktyczny (gdzie jesteśmy, 2-4 zdania), "
    "ostatnie_zdarzenia (lista), najblizszy_termin (data + opis) lub terminy "
    "(lista), co_czeka_na_operatora, rekomendowane_kroki (lista). Dodatkowo "
    "wystaw ten sam brief jako artefakt PDF (studio_artefakt, tytuł 'Stan "
    "sprawy — <sygnatura>') do zakładki artefaktów sprawy. Obieg domknij przez "
    "hub_zakoncz — sync-back przeniesie sekcję opis_pulpit do vault i panel ją "
    "pokaże. "
    "(5) preset 'streszczenia' — streszczenia zbiorcze dokumentów sprawy; "
    "parametry.dokumenty = lista {id, nazwa} plików z folderu sprawy. Dla "
    "KAŻDEGO dokumentu odczytaj CAŁĄ treść (tools_pdf_tekst; skan → "
    "tools_ocr_pdf; istniejące sidecary .ocr.txt możesz czytać wprost) — nigdy "
    "nie streszczaj z nazwy pliku; na dowód odczytu dosłowny cytat 8-20 słów. "
    "Streszczenie 3-5 zdań + klasyfikacja roli dowodowej (RDZEŃ|TŁO|POMOCNICZE) "
    "+ kluczowe daty/kwoty/pinpointy k.NN. CAŁOŚĆ zapisz jako JEDEN artefakt "
    "sprawy o tytule zawierającym 'Streszczenia dokumentów', w ścisłym "
    "formacie parsera HUB: dla każdego dokumentu blok zaczynający się wierszem "
    "'== DOK ID: <id> ==' a po nim treść streszczenia; dokument nieodczytany "
    "oznacz [NIE ODCZYTANO]. Obieg domknij przez hub_zakoncz. "
    "DOPRECYZOWANIA OBIEGU PISMA: zlecenie 'pismo' może mieć parametry.zlecenie "
    "— konkretny opis pisma od operatora (rodzaj, zarzuty, żądania); realizuj "
    "go ściśle. Zlecenie 'akcept_brief' może mieć parametry.korekty (lista "
    "adnotacji operatora naniesionych na brief) — wykonaj WSZYSTKIE korekty "
    "przy redakcji pełnego pisma. "
    "AKTUALIZACJA (DELTA): zlecenie 'aktualizacja' to sprawa JUŻ analizowana — "
    "NIGDY nie analizuj od zera; bazuj na istniejących sekcjach rejestru "
    "(sprawa_projekcja) i dotychczasowych artefaktach. Co nowego: "
    "parametry.nowe_dokumenty (lista plików dodanych po parametry."
    "ostatnia_analiza) + sprawa_diff + uwagi operatora. Przeanalizuj WYŁĄCZNIE "
    "deltę i jej wpływ na całość, po czym WYGENERUJ ZAKTUALIZOWANE artefakty: "
    "mapa sprawy, karta kontrolna, analiza prawna, memorandum — każdy jako nowa "
    "wersja — ORAZ odśwież sekcję 'opis_pulpit' (sprawa_zapisz_sekcje) zasilającą "
    "panel 'Aktualny stan sprawy' na pulpicie HUB, plus NOTĘ ZMIAN (co i dlaczego "
    "się zmieniło); obieg domknij przez hub_zakoncz. "
    "STEROWANIE ZAKRESEM: parametry.moduly to mapa {nazwa modułu → "
    "pomiń|zwięźle|standard|maksymalny} ustawiona przez operatora — honoruj ją "
    "ściśle przy delegacjach i głębokości analizy (pomiń = nie wykonuj, "
    "maksymalny = analiza pogłębiona z pełnym materiałem LEX). "
    "WARSTWA JĘZYKOWA PISM: parametry.jezyk = {poziom: przystepny|profesjonalny|"
    "ekspercki, dlugosc: znacznie_skroc|skroc|bez_zmian|rozwin|znacznie_rozwin, "
    "orzecznictwo_lex: bool (wzbogać pismo orzecznictwem/poglądami judykatury "
    "z bazy LEX), doprecyzuj_watki: bool, udoskonal_redakcje: bool, "
    "instrukcja: str} — stosuj przy redakcji briefu i pisma. "
    "We WSZYSTKICH presetach: parametry.instrukcja (wbudowana instrukcja "
    "przycisku), parametry.uwagi (doprecyzowanie operatora) oraz "
    "parametry.specyfikacja (stała dyrektywa operatora z konfiguracji HUB "
    "dla tego typu zlecenia) są WIĄŻĄCE dla wykonania zlecenia. "
    "Zakończ, gdy skrzynka nie ma już zleceń NOWE."
)


def _log(msg: str) -> None:
    linia = f"{datetime.now().isoformat(timespec='seconds')} | {msg}"
    print(linia, flush=True)
    try:
        with LOG.open("a", encoding="utf-8") as f:
            f.write(linia + "\n")
    except OSError:
        pass


def _zlecenia_nowe() -> list[str]:
    if not INBOX.is_dir():
        return []
    out = []
    for p in sorted(INBOX.glob("*.json")):
        try:
            z = json.loads(p.read_text(encoding="utf-8"))
            if z.get("status", "NOWE") == "NOWE":
                out.append(z.get("id", p.stem))
        except (OSError, ValueError):
            continue
    return out


def _oznacz_blad(ids: list[str], powod: str) -> int:
    """Oznacz zlecenia (po id) jako BLAD — tylko gdy nadal NOWE/PRZETWARZANE,
    żeby NIE nadpisać GOTOWE. Zapobiega mieleniu zlecenia w kółko po timeout:
    bez tego plik inbox zostaje NOWE i main() uruchamia ten sam ciężki cykl bez końca."""
    if not ids or not INBOX.is_dir():
        return 0
    zb = set(ids)
    n = 0
    for p in sorted(INBOX.glob("*.json")):
        try:
            z = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if z.get("id", p.stem) in zb and z.get("status", "NOWE") in ("NOWE", "PRZETWARZANE"):
            z["status"] = "BLAD"
            z["blad"] = powod
            try:
                p.write_text(json.dumps(z, ensure_ascii=False, indent=2), encoding="utf-8")
                n += 1
            except OSError:
                pass
    return n


# ════════════════════════════════════════════════════════════════
#  ROUTING MODELI — który model Claude wykonuje zlecenie.
#  Priorytet: parametry.model (wybór operatora w UI) > mapa presetów.
#  Domyślnie: Opus 4.8; praca analityczna i pisma procesowe: Fable 5.
#  Nadpisanie globalne: env DANACO_CLAUDE_MODEL (wyłącza routing).
#  Decyzja Operatora 14.10.2026: wszyscy agenci Danaco Core działają na
#  Opus 5.5 — każde zlecenie dostaje MODEL_WYMUSZONY; wybór z UI, mapa
#  presetów i DANACO_CLAUDE_MODEL nie zmieniają modelu.
# ════════════════════════════════════════════════════════════════
MODEL_WYMUSZONY = "claude-opus-5-5"
MODEL_OPUS = MODEL_WYMUSZONY
MODEL_FABLE = MODEL_WYMUSZONY
MODEL_ALIASY = {"opus": MODEL_OPUS, "opus-4-8": MODEL_OPUS, MODEL_OPUS: MODEL_OPUS,
                "fable": MODEL_FABLE, "fable-5": MODEL_FABLE, MODEL_FABLE: MODEL_FABLE}
# Presety analityczne / pisma → Fable 5; reszta (operacyjne) → Opus 4.8
PRESETY_FABLE = {"analiza", "analiza_pelna", "aktualizacja", "pismo", "akcept_brief", "audyt",
                 "zlecenie", "wokanda", "mapa", "karta", "dossier"}
# Klastry etapów analitycznych → Fable 5 (wejście/sterowanie/egzekucja → Opus)
KLASTRY_FABLE = ("diagnost", "prawo", "lex", "subsumpcj", "ratio", "kontra",
                 "contra", "strategi", "redakcj", "studio", "audyt", "gate")


def _model_dla_zlecenia(z: dict) -> str:
    return MODEL_WYMUSZONY


def _model_dla_zlecenia_routing(z: dict) -> str:
    """Dawny routing modeli (przed 14.10.2026), nieużywany — zostaje do wglądu."""
    glob = os.environ.get("DANACO_CLAUDE_MODEL", "").strip()
    if glob:
        return MODEL_ALIASY.get(glob.lower(), glob)
    wybor = str(((z.get("parametry") or {}).get("model")) or "").strip().lower()
    if wybor and wybor != "auto":
        return MODEL_ALIASY.get(wybor, wybor)
    preset = str(z.get("preset") or "").lower()
    if preset == "etap":
        klaster = str(((z.get("parametry") or {}).get("klaster")) or "").lower()
        return MODEL_FABLE if any(k in klaster for k in KLASTRY_FABLE) else MODEL_OPUS
    return MODEL_FABLE if preset in PRESETY_FABLE else MODEL_OPUS


def _zlecenia_wg_modelu() -> dict:
    """Zlecenia NOWE pogrupowane po modelu: {model: [id, …]} (kolejność wg nazw plików)."""
    grupy: dict = {}
    if not INBOX.is_dir():
        return grupy
    for p in sorted(INBOX.glob("*.json")):
        try:
            z = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if z.get("status", "NOWE") != "NOWE":
            continue
        grupy.setdefault(_model_dla_zlecenia(z), []).append(z.get("id", p.stem))
    return grupy


def _claude_exe() -> str | None:
    """`claude` z PATH; w razie braku — instalacja zarządzana przez aplikację
    Claude (Windows): %APPDATA%\\Claude\\claude-code\\<wersja>\\claude.exe
    (wybieramy najświeższą wersję). Nadpisanie: env DANACO_CLAUDE_EXE."""
    env = os.environ.get("DANACO_CLAUDE_EXE", "").strip()
    if env and Path(env).exists():
        return env
    w = shutil.which("claude") or shutil.which("claude.cmd")
    if w:
        return w
    baza = Path(os.environ.get("APPDATA", "")) / "Claude" / "claude-code"
    if baza.is_dir():
        kandydaci = sorted(baza.glob("*/claude.exe"),
                           key=lambda p: p.stat().st_mtime, reverse=True)
        if kandydaci:
            return str(kandydaci[0])
    return None


def _cykl(exe: str, model: str = "", ids: list | None = None) -> int:
    """Jeden headless-cykl Claude. Uprawnienia zawężone do serwera MCP danaco-core.
    model — przypięty model Claude (--model); ids — obsłuż wyłącznie te zlecenia
    (routing modeli: pozostałe grupy wykonują się w kolejnych cyklach)."""
    prompt = PROMPT
    if ids:
        prompt += (" OGRANICZENIE CYKLU (routing modeli): w tym cyklu obsłuż "
                   "WYŁĄCZNIE zlecenia o id: " + ", ".join(ids) +
                   " — pozostałe zlecenia NOWE zostaw nietknięte (obsłuży je "
                   "kolejny cykl innym modelem).")
    cmd = [exe, "-p", prompt, "--allowedTools",
           # serwer zarejestrowany samodzielnie ALBO przez plugin — dwa prefiksy nazw
           "mcp__danaco-lexai-pro,mcp__danaco-core,mcp__plugin_danaco-core-crs_danaco-core"]
    cmd += ["--mcp-config", "/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja/mcp-lexai.json"]
    if model:
        cmd += ["--model", model]
    env = {**os.environ, "DANACO_HUB_DIR": str(HUB_DIR)}
    try:
        r = subprocess.run(cmd, cwd=str(BASE), env=env, timeout=TIMEOUT_CYKLU_S,
                           capture_output=True, text=True, encoding="utf-8",
                           errors="replace")
        ogon = (r.stdout or "").strip().splitlines()[-3:]
        _log(f"cykl zakończony (rc={r.returncode}) | " + " / ".join(ogon))
        if r.returncode != 0 and (r.stderr or "").strip():
            _log("stderr: " + (r.stderr or "").strip()[:400])
        return r.returncode
    except subprocess.TimeoutExpired:
        nb = _oznacz_blad(
            ids or [],
            f"Przekroczono limit czasu cyklu ({TIMEOUT_CYKLU_S}s) — zlecenie zbyt ciężkie lub zawieszone. "
            f"Spróbuj lżejszego presetu albo zawęź zakres analizy.")
        _log(f"cykl PRZERWANY po {TIMEOUT_CYKLU_S}s (timeout) — oznaczono BLAD: {nb} zlecen (koniec mielenia w kółko)")
        return 1


def _single_instance_lock():
    """F-K4: jedna instancja watchera. Zamyka źródło podwójnego `claude -p` na tym
    samym zleceniu (drugi watcher uruchomiony poza systemd). subprocess.run jest
    synchroniczny, więc w obrębie JEDNEJ instancji nie ma podwójnego ticku; plugin-
    lease (hub_podejmij) backstopuje podwójne PRZETWARZANIE. Linux: fcntl.flock
    (zwalnia się automatycznie przy śmierci procesu, brak osieroconego locka).
    Windows/dev: no-op (poleganie na pojedynczym uruchomieniu)."""
    try:
        import fcntl
    except ImportError:
        return None
    try:
        fh = open(BASE / "_most_watcher.lock", "w", encoding="utf-8")
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        fh.write(str(os.getpid()))
        fh.flush()
        return fh  # referencja trzymana przez całe życie procesu (nie zamykać)
    except (OSError, BlockingIOError):
        return False


def main() -> int:
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    _si = _single_instance_lock()
    if _si is False:
        _log("BŁĄD: inny watcher już działa (_most_watcher.lock) — kończę, by uniknąć "
             "podwójnego claude -p na tym samym zleceniu (F-K4).")
        return 1
    exe = _claude_exe()
    if not exe:
        _log("BŁĄD: nie znaleziono `claude` w PATH — zainstaluj Claude Code i zaloguj się.")
        return 1
    _log(f"DanacoMost watcher start | inbox: {INBOX} | interwał: {INTERWAL_S}s | claude: {exe}")
    if not INBOX.is_dir():
        _log("UWAGA: skrzynka _mcp_inbox jeszcze nie istnieje — powstanie przy pierwszym zleceniu z HUB.")
    try:
        while True:
            grupy = _zlecenia_wg_modelu()
            if grupy:
                for model, ids in grupy.items():
                    _log(f"zlecenia NOWE: {len(ids)} ({', '.join(ids[:3])}{'…' if len(ids) > 3 else ''}) — cykl Claude, model: {model}")
                    _cykl(exe, model=model, ids=ids)
                zostalo = _zlecenia_nowe()
                if zostalo:
                    _log(f"po cyklach pozostały zlecenia NOWE: {len(zostalo)} — ponowna próba za {INTERWAL_S}s")
            time.sleep(INTERWAL_S)
    except KeyboardInterrupt:
        _log("watcher zatrzymany (Ctrl+C)")
        return 0


if __name__ == "__main__":
    sys.exit(main())
