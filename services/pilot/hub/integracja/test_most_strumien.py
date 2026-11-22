#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Test jednostkowy mostu strumieniowego (flaga DANACO_HUB_MOST_STRUMIEN).

Uruchamia jeden przebieg obserwatora (`przebieg`) z FAŁSZYWYM programem
`claude` (skrypt Python zamiast prawdziwego CLI) — echo kilku linii
stream-json na stdout + zapis pliku wyniku (symulacja tego, co w realnym
biegu robi moduł umiejętności most-hub). Sprawdza:

  · flaga ON  — powstaje strumienie/<job>.jsonl ze zdarzeniami
    init / text / koniec W KOLEJNOŚCI (koniec jako OSTATNIE), zdarzenie
    koniec ma kształt {ok, status, wynik, job_id, pliki}; powstaje
    wyniki/<job>.json; pole id_rozmowy jest przepisane z
    zlecenie.parametry.id_rozmowy do wyniku;
  · flaga OFF — plik .jsonl NIE powstaje (ścieżka blokująca bez zmian),
    a wynik i propagacja id_rozmowy działają tak samo jak przy fladze ON.

Uwaga o zakresie: fałszywy program claude ignoruje --output-format (zawsze
drukuje te same linie stream-json) — dla ścieżki blokującej (flaga OFF)
oznacza to, że koperta --output-format json (_koperta_json) nie sparsuje
wielolinijkowego wyjścia jako pojedynczego obiektu JSON i da pustą metę;
to ZAMIERZONE i nieszkodliwe — test ścieżki OFF sprawdza wyłącznie, że
uruchom_claude (NIETKNIĘTY tą zmianą) nadal buduje poprawny wynik na
podstawie pliku wyniku zapisanego przez „moduł umiejętności" (tu: fałszywy
claude), niezależnie od treści koperty.

Uruchomienie:  python3 integracja/test_most_strumien.py
"""
from __future__ import annotations

import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

KATALOG_TESTU = Path(__file__).resolve().parent
KATALOG_REPO = KATALOG_TESTU.parent
sys.path.insert(0, str(KATALOG_TESTU))

import obserwator_zlecen as oz  # noqa: E402


# Fałszywy program „claude": niezależnie od argumentów drukuje na stdout
# kilka linii stream-json (init → text → tool_use → tool_result → result)
# i — jeśli wskazano zmienną FALSZYWY_CLAUDE_WYNIK — zapisuje tam plik
# wyniku w kształcie, jaki naprawdę zapisuje moduł umiejętności most-hub.
FALSZYWY_CLAUDE = '''#!/usr/bin/env python3
import json, os, sys

def wiersz(typ, **pola):
    dane = {"type": typ}
    dane.update(pola)
    sys.stdout.write(json.dumps(dane, ensure_ascii=False) + "\\n")
    sys.stdout.flush()

wiersz("system", subtype="init", session_id="sesja-testowa-001",
       model="fable", cwd=os.getcwd(), tools=["Read", "Write"])
wiersz("assistant", message={"content": [
    {"type": "text", "text": "Rozpoznaje zlecenie testowe most-strumien."},
]})
wiersz("assistant", message={"content": [
    {"type": "tool_use", "id": "narz-1", "name": "Read",
     "input": {"file_path": "przyklad.txt"}},
]})
wiersz("user", message={"content": [
    {"type": "tool_result", "tool_use_id": "narz-1", "content": "OK",
     "is_error": False},
]})
wiersz("result", subtype="success", session_id="sesja-testowa-001",
       is_error=False, result="Zlecenie wykonane (test).",
       total_cost_usd=0.01, num_turns=2)

plik_wyniku = os.environ.get("FALSZYWY_CLAUDE_WYNIK")
if plik_wyniku:
    with open(plik_wyniku, "w", encoding="utf-8") as f:
        json.dump({"status": "OK", "wynik": "WYKONANE",
                   "pliki": ["Katalog spraw procesowych/przyklad.docx"]}, f)
sys.exit(0)
'''


class TestMostStrumien(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="most-strumien-")
        self.tmp = Path(self._tmp.name)
        self.zlecenia = self.tmp / "zlecenia"
        self.wyniki = self.tmp / "wyniki"
        self.strumienie = self.tmp / "strumienie"
        for katalog in (self.zlecenia, self.wyniki, self.strumienie):
            katalog.mkdir(parents=True, exist_ok=True)

        self.falszywy_claude = self.tmp / "falszywy_claude.py"
        self.falszywy_claude.write_text(FALSZYWY_CLAUDE, encoding="utf-8")
        self.falszywy_claude.chmod(
            self.falszywy_claude.stat().st_mode
            | stat.S_IEXEC | stat.S_IXGRP | stat.S_IXOTH)

        # Ścieżki systemowe modułu są bezwzględne (/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/...) —
        # w środowisku testowym podmieniamy je na tymczasowe (monkeypatch
        # atrybutów modułu; obserwator odczytuje je jako zmienne globalne w
        # ciele funkcji, więc podmiana PRZED wywołaniem jest wystarczająca).
        self._oryginalne_atrybuty = {
            nazwa: getattr(oz, nazwa) for nazwa in (
                "HUB_ROOT", "PLIK_USTAWIEN_OBSERWATORA",
                "PLIK_INSTRUKCJI_SYSTEMOWEJ")}
        oz.HUB_ROOT = self.tmp
        # Profil uprawnień musi istnieć (fail-closed) — używamy istniejącego
        # pliku repo; treść nieistotna dla fałszywego programu claude.
        oz.PLIK_USTAWIEN_OBSERWATORA = (
            KATALOG_REPO / "konfiguracja" / "obserwator.settings.json")
        assert oz.PLIK_USTAWIEN_OBSERWATORA.is_file(), (
            "brak konfiguracja/obserwator.settings.json w repo — "
            "wymagane przez test (profil fail-closed)")
        oz.PLIK_INSTRUKCJI_SYSTEMOWEJ = self.tmp / "brak-instrukcji.txt"

        self._env_oryginalne = dict(os.environ)
        os.environ["DANACO_HUB_ZLECENIA"] = str(self.zlecenia)
        os.environ["DANACO_HUB_WYNIKI"] = str(self.wyniki)
        os.environ["DANACO_HUB_STRUMIENIE"] = str(self.strumienie)
        os.environ["DANACO_HUB_CLAUDE"] = str(self.falszywy_claude)
        os.environ["DANACO_HUB_LIMIT_CZASU"] = "30"
        for zbedna in ("DANACO_MCP_INBOX", "DANACO_MCP_OUTBOX"):
            os.environ.pop(zbedna, None)

    def tearDown(self) -> None:
        for nazwa, wartosc in self._oryginalne_atrybuty.items():
            setattr(oz, nazwa, wartosc)
        os.environ.clear()
        os.environ.update(self._env_oryginalne)
        self._tmp.cleanup()

    def _zapisz_zlecenie(self, oznaczenie: str) -> Path:
        plik = self.zlecenia / f"{oznaczenie}.json"
        plik.write_text(json.dumps({
            "id": oznaczenie,
            "case_folder": "",
            "sygnatura": "TEST/1",
            "preset": "etap",
            "parametry": {
                "zrodlo": "czat",
                "id_rozmowy": "rozmowa-abc-123",
                "linia": "etap-pierwszy",
                "tresc": "polecenie testowe",
            },
            "punkt_kontrolny": None,
            "utworzono": oz.teraz(),
            "status": "NOWE",
        }, ensure_ascii=False), encoding="utf-8")
        return plik

    # ── flaga ON ──────────────────────────────────────────────────────────

    def test_flaga_on_tworzy_strumien_i_przepisuje_id_rozmowy(self) -> None:
        os.environ["DANACO_HUB_MOST_STRUMIEN"] = "1"
        oznaczenie = "test-job-on"
        os.environ["FALSZYWY_CLAUDE_WYNIK"] = str(self.wyniki / f"{oznaczenie}.json")
        self._zapisz_zlecenie(oznaczenie)

        obsluzone = oz.przebieg(proba=False)
        self.assertEqual(obsluzone, 1)

        plik_strumienia = self.strumienie / f"{oznaczenie}.jsonl"
        self.assertTrue(plik_strumienia.is_file(),
                        "flaga ON powinna utworzyć plik strumienia .jsonl")

        linie = [json.loads(w) for w in
                 plik_strumienia.read_text(encoding="utf-8").splitlines()
                 if w.strip()]
        typy = [z["typ"] for z in linie]
        self.assertIn("init", typy)
        self.assertIn("text", typy)
        self.assertIn("koniec", typy)
        self.assertLess(typy.index("init"), typy.index("text"),
                        "init musi poprzedzać text")
        self.assertLess(typy.index("text"), typy.index("koniec"),
                        "text musi poprzedzać koniec")
        self.assertEqual(typy[-1], "koniec",
                         "koniec musi być OSTATNIM zdarzeniem w pliku")

        zdarzenie_koniec = linie[-1]
        for pole in ("ok", "status", "wynik", "job_id", "pliki"):
            self.assertIn(pole, zdarzenie_koniec["dane"],
                          f"zdarzenie koniec musi mieć pole '{pole}'")
        self.assertEqual(zdarzenie_koniec["dane"]["job_id"], oznaczenie)
        self.assertEqual(zdarzenie_koniec["dane"]["status"], "OK")
        self.assertTrue(zdarzenie_koniec["dane"]["ok"])
        self.assertIn("t", zdarzenie_koniec)

        plik_wyniku = self.wyniki / f"{oznaczenie}.json"
        self.assertTrue(plik_wyniku.is_file())
        wynik = json.loads(plik_wyniku.read_text(encoding="utf-8"))
        self.assertEqual(wynik.get("id_rozmowy"), "rozmowa-abc-123")
        self.assertEqual(wynik.get("status"), "OK")
        self.assertEqual(wynik.get("job_id"), oznaczenie)

        # Zlecenie domknięte (status → GOTOWE, format serwera).
        zlecenie_po = json.loads(
            (self.zlecenia / f"{oznaczenie}.json").read_text(encoding="utf-8"))
        self.assertEqual(zlecenie_po.get("status"), "GOTOWE")

    # ── flaga OFF ─────────────────────────────────────────────────────────

    def test_flaga_off_bez_strumienia_zachowanie_dotychczasowe(self) -> None:
        os.environ["DANACO_HUB_MOST_STRUMIEN"] = "0"
        oznaczenie = "test-job-off"
        os.environ["FALSZYWY_CLAUDE_WYNIK"] = str(self.wyniki / f"{oznaczenie}.json")
        self._zapisz_zlecenie(oznaczenie)

        obsluzone = oz.przebieg(proba=False)
        self.assertEqual(obsluzone, 1)

        plik_strumienia = self.strumienie / f"{oznaczenie}.jsonl"
        self.assertFalse(
            plik_strumienia.exists(),
            "flaga OFF NIE MOŻE tworzyć pliku strumienia .jsonl")
        self.assertFalse(
            any(self.strumienie.iterdir()) if self.strumienie.is_dir() else False,
            "flaga OFF: katalog strumieni musi zostać pusty")

        plik_wyniku = self.wyniki / f"{oznaczenie}.json"
        self.assertTrue(plik_wyniku.is_file())
        wynik = json.loads(plik_wyniku.read_text(encoding="utf-8"))
        self.assertEqual(wynik.get("id_rozmowy"), "rozmowa-abc-123")
        self.assertEqual(wynik.get("status"), "OK")
        self.assertEqual(wynik.get("job_id"), oznaczenie)

    # ── sanityzacja job_id (zapora traversal) ────────────────────────────

    def test_bezpieczny_job_id_bez_traversal(self) -> None:
        niebezpieczny = "../../etc/passwd"
        sciezka = oz.plik_strumienia(niebezpieczny)
        self.assertEqual(sciezka.parent, oz.katalog_strumieni())
        self.assertNotIn("/", sciezka.name)
        # Kluczowy warunek bezpieczeństwa: plik musi leżeć BEZPOŚREDNIO w
        # katalogu strumieni (jeden komponent nazwy), niezależnie od treści.
        self.assertEqual(len(sciezka.relative_to(oz.katalog_strumieni()).parts), 1)


if __name__ == "__main__":
    unittest.main()
