# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""sync_back.py — G1 (krytyczna): synchronizacja wyników silnika → vault.json.

Po każdym uruchomieniu silnika (engine_run / case_run) przepisuje stan pipeline'u
z folderu sprawy (`_stan_pipeline.json`, `_lex_trace.json`, lista artefaktów) do
rekordu `vault.cases[]`. Atomowo (tmp→replace pod VAULT_LOCK) i z zachowaniem
ROZDZIAŁU AUTORYTETU: nadpisuje WYŁĄCZNIE pola sync-back (nie tyka pól wejściowych
operatora). Idempotentne. Defensywne na schemat `_stan_pipeline.json`.

Kontrakt zgodny z PRZYGOTOWANIE_SYNCHRONIZACJA_PELNA.md §4.3 i §9.
"""
from __future__ import annotations
import json
import os
from contextlib import nullcontext
from datetime import datetime, timezone
from pathlib import Path

# Pola sync-back — TYLKO te nadpisuje procedura (rozdział autorytetu §1).
# ŹRÓDŁO PRAWDY: danaco_most.skrzynka.POLA_SYNC — ta lista MUSI być z nim wyrównana.
POLA_SYNC = (
    "etap", "audyt_gate", "bramy", "lex_trace_ok",
    "artefakty", "liczba_artefaktow", "terminy", "inbox", "brief",
    "decyzje", "opis_pulpit", "stan_sprawy", "streszczenia", "kalendarz",
    # Sekcje ANALITYCZNE projektowane do paneli HUB (audyt pulpit, motyw A):
    "dowody", "ryzyka", "subsumpcja_kotwice", "warianty_pvp",
    "kandydaci_armaty", "linie_orzecznicze", "przepisy_bazowe",
    "orzecznictwo", "scoring",
    # Transformy kształtu + kalendarium (domknięcie motywu A):
    "armata_glowna", "armata_zapasowa", "synteza_strategiczna",
    "kontrargumenty", "kalendarium",
    # Sprawy powiązane (widżet pulpitu HUB — K10):
    "sprawy_powiazane",
    "sync_zrodlo", "zaktualizowano",
)

# ════════════════════════════════════════════════════════════════════════════
#  VAULT 2.2 — KANON SCHEMATU (MASTER §6.3)  — KOPIA WIERNA
# ════════════════════════════════════════════════════════════════════════════
# HUB żyje w osobnym drzewie (brak importu danaco_most). Te stałe i stempel_2_2
# MUSZĄ pozostać IDENTYCZNE z danaco_most.skrzynka (VAULT_API_VERSION /
# VAULT_SCHEMA_WERSJA / VAULT_2_2_SEKCJE / POLA_SYNC_DO_SEKCJI_2_2 / stempel_2_2).
# Kanon = skrzynka.py; ten plik kopiuje. Rozjazd = dryf K10 (do wykrycia testem).
VAULT_API_VERSION = "4"
VAULT_SCHEMA_WERSJA = "2.2"
VAULT_2_2_SEKCJE = (
    "ewidencja", "terminy", "chronologia", "akta", "briefing", "lex",
    "watki", "czat_historia", "notatki_operatora", "koszty", "dowody",
    "ryzyko", "prognoza_scenariusze", "ugoda", "gate_raport", "artefakty",
)
VAULT_2_2_KLUCZE = VAULT_2_2_SEKCJE + ("meta",)
POLA_SYNC_DO_SEKCJI_2_2 = {
    "terminy": "terminy",
    "kalendarium": "chronologia",
    "opis_pulpit": "ewidencja",
    # W-degradacja-output-5: ustrukturyzowany stan sprawy do panelu ewidencji
    # (lustro danaco_most.skrzynka.POLA_SYNC_DO_SEKCJI_2_2 — kanon K10).
    "stan_sprawy": "ewidencja",
    "streszczenia": "akta",
    "dowody": "dowody",
    "ryzyka": "ryzyko",
    "scoring": "prognoza_scenariusze",
    "artefakty": "artefakty",
    "audyt_gate": "gate_raport",
    "bramy": "gate_raport",
    "armata_glowna": "briefing",
    "armata_zapasowa": "briefing",
    "synteza_strategiczna": "briefing",
    "subsumpcja_kotwice": "briefing",
    "kandydaci_armaty": "briefing",
    "warianty_pvp": "briefing",
    "kontrargumenty": "ryzyko",
    "linie_orzecznicze": "lex",
    "przepisy_bazowe": "lex",
    "orzecznictwo": "lex",
    # sprawy powiązane → wątki (widżet pulpitu HUB — kanon K10)
    "sprawy_powiazane": "watki",
}


def stempel_2_2(cel: dict, zmienione=()) -> dict:
    """Domyka rekord sprawy do kontraktu vault 2.2 — ADDYTYWNIE. KOPIA WIERNA
    danaco_most.skrzynka.stempel_2_2 (patrz tam pełny opis). Idempotentny:
    meta.schema_wersja:"2.2" + api_version:"4" + wymaga_uzupelnienia per sekcja
    w meta.sekcje_status; nie tyka projekcji płaskiej ani danych operatora."""
    meta = cel.get("meta")
    if not isinstance(meta, dict):
        meta = {}
    meta["schema_wersja"] = VAULT_SCHEMA_WERSJA
    cel["api_version"] = VAULT_API_VERSION

    zasilone = set()
    zmien = set(zmienione or ())
    for pole, sekcja in POLA_SYNC_DO_SEKCJI_2_2.items():
        wart = cel.get(pole)
        if pole in zmien or (wart not in (None, "", [], {}, ())):
            zasilone.add(sekcja)
    for sekcja in VAULT_2_2_SEKCJE:
        wart = cel.get(sekcja)
        if sekcja in zmien or (wart not in (None, "", [], {}, ())):
            zasilone.add(sekcja)

    status = dict(meta.get("sekcje_status") or {})
    for sekcja in VAULT_2_2_SEKCJE:
        status[sekcja] = {"wymaga_uzupelnienia": sekcja not in zasilone}
    meta["sekcje_status"] = status
    cel["meta"] = meta
    return cel

_MARKERY_BLOK = ("BRAK_TRACE", "NOT_FOUND", "NORMA_NOT_FOUND", "TEZA_NIESPOJNA", "BLOK")


def _czytaj_json(p: Path):
    # F-K5: rozróżnij BRAK pliku (None — stan normalny) od USZKODZENIA (propaguj —
    # nie syncujemy na zepsutym stanie). Wywołujący (serwer_hub) łapie i loguje
    # strukturalnie, nie wywracając odpowiedzi silnika (kontrakt best-effort).
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:
        raise ValueError(f"USZKODZONY_PLIK_STANU: {p.name}: {type(e).__name__}: {e}") from e


def _ma_blok(lex) -> bool:
    try:
        s = json.dumps(lex, ensure_ascii=False)
    except Exception:
        return False
    return any(m in s for m in _MARKERY_BLOK)


def _skanuj_artefakty(case_dir: Path) -> list:
    """Skan folderu sprawy: pisma/, artefakty/ ORAZ danaco-canvas/ (DOCX/PDF/MD).
    danaco-canvas/ to katalog, do którego silnik (studio.generuj) realnie zapisuje
    5 artefaktów + ich .md — domyka R-1 (fallback gubił PDF-y, bo skanował tylko
    pisma/+artefakty/, a indeks bez eksporty[] dawał liczba_artefaktow=0)."""
    out = []
    for sub, typ in (("pisma", "pismo"), ("artefakty", "artefakt"), ("danaco-canvas", "artefakt")):
        d = case_dir / sub
        if not d.is_dir():
            continue
        for p in sorted(d.rglob("*")):
            if p.is_file() and p.suffix.lower() in (".docx", ".pdf", ".md"):
                out.append({
                    "typ": typ,
                    "format": p.suffix.lower().lstrip("."),
                    "sciezka": str(p.relative_to(case_dir)).replace("\\", "/"),
                    "rozmiar": p.stat().st_size,
                })
    return out


def _ostatni_etap_z_logu(case_dir: Path):
    """Ostatni MERYTORYCZNY etap z .danaco-log (JSONL): wpisy z etapem komponentu
    DanacoX. Audyt v2 #2: etap pochodzi z realnego dziennika silnika, nie z
    nieistniejącego _stan_pipeline.json."""
    log_path = case_dir / ".danaco-rejestr" / ".danaco-log"
    if not log_path.exists():
        return None
    etap = None
    try:
        for line in log_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                w = json.loads(line)
            except Exception:
                continue
            e = w.get("etap")
            if isinstance(e, str) and e.startswith("Danaco"):
                etap = e
    except Exception:
        return etap
    return etap


def zbierz_stan(case_dir: Path) -> dict:
    """Buduje delta-rekord pól sync-back z REALNEGO stanu silnika.

    Audyt v2 #2: wcześniej czytano _stan_pipeline.json / _lex_trace.json, których
    NIKT nie produkuje (kanał HTTP martwy). Teraz źródłem jest
    `.danaco-rejestr/.danaco-index` (eksporty → artefakty, lex_trace → lex_trace_ok)
    + `.danaco-log` (etap) — ten sam stan, który zapisuje silnik. Pola ANALITYCZNE
    (dowody/ryzyka/subsumpcja/armata…) płyną kanałem MOSTU (danaco_most.skrzynka,
    sync_vault → outbox), nie tym kanałem HTTP — tu zasilamy etap/artefakty/lex.
    """
    delta: dict = {}
    idx = _czytaj_json(case_dir / ".danaco-rejestr" / ".danaco-index")
    if isinstance(idx, dict):
        lt = idx.get("lex_trace")
        if lt is not None:
            delta["lex_trace_ok"] = not _ma_blok(lt)
        eks = idx.get("eksporty") or []
        if isinstance(eks, list) and eks:
            delta["artefakty"] = [{
                "typ": e.get("dokument"),
                "format": Path(e.get("sciezka", "")).suffix.lower().lstrip("."),
                "sciezka": e.get("sciezka"),
                "sha256": e.get("sha256"),
                "wersja": e.get("wersja"),
                "data": e.get("data"),
            } for e in eks if isinstance(e, dict)]
            delta["liczba_artefaktow"] = len(delta["artefakty"])

    etap = _ostatni_etap_z_logu(case_dir)
    if etap:
        delta["etap"] = etap

    # Uzupełnienie: skan folderów pisma/artefakty (gdy indeks bez eksportów).
    if "artefakty" not in delta:
        arte = _skanuj_artefakty(case_dir)
        if arte:
            delta["artefakty"] = arte
            delta["liczba_artefaktow"] = len(arte)
    return delta


def sync_back(vault_path, sprawy_dir, case_folder, vault_lock=None, now_iso=None) -> dict:
    """Atomowo wpisuje pola sync-back do vault.cases[] (match po `folder`).

    Zwraca {ok, zmienione:[...], etap} lub {ok:False, powod}.
    """
    vault_path = Path(vault_path)
    case_dir = Path(sprawy_dir) / case_folder
    if not case_dir.is_dir():
        return {"ok": False, "powod": "BRAK_FOLDERU_SPRAWY", "case_dir": str(case_dir)}

    delta = zbierz_stan(case_dir)
    if not any(k in delta for k in ("etap", "artefakty", "lex_trace_ok")):
        return {"ok": True, "zmienione": [], "powod": "BRAK_STANU_DO_SYNC"}
    delta["zaktualizowano"] = now_iso or datetime.now(timezone.utc).isoformat()

    lock = vault_lock if vault_lock is not None else nullcontext()
    with lock:
        if not vault_path.exists():
            return {"ok": False, "powod": "BRAK_VAULT"}
        v = json.loads(vault_path.read_text(encoding="utf-8"))
        # Lookup po `folder` (klucz roboczy). Stabilne UUID sprawy dostępne jako
        # c.get('id') — w przyszłości lookup będzie też po id (gdy silnik przekaże
        # case_id UUID zamiast folderu). Na razie folder pozostaje kluczem synca.
        cel = next((c for c in v.get("cases", []) if c.get("folder") == case_folder), None)
        if cel is None:
            return {"ok": False, "powod": "BRAK_SPRAWY_W_VAULT", "folder": case_folder}
        zmienione = []
        for k in POLA_SYNC:
            if k in delta:
                cel[k] = delta[k]
                zmienione.append(k)
        # Domknięcie kontraktu vault 2.2 (MASTER §6.3) — identyczne jak po stronie
        # mostu (skrzynka.sync_vault): stempluje meta.schema_wersja/api_version i
        # przelicza wymaga_uzupelnienia per sekcja. Addytywne, idempotentne.
        stempel_2_2(cel, zmienione)
        tmp = vault_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, vault_path)
    return {"ok": True, "zmienione": zmienione, "etap": delta.get("etap")}
