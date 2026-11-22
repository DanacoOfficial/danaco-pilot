#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy napraw bezpieczeństwa D2 i D3 rdzenia czatu Harveya (hub_czat).

D2 — sprzątanie plików tymczasowych biegu: po zakończeniu wymiany z aktywnym
     udostępnieniem plik ustawień z regułami mirrora ('udostepnienie-*') oraz
     prompt systemowy ('czat-sysprompt-*') nie mogą zostać na dysku.
D3 — sygnały procesu (SIGSTOP/SIGCONT/SIGTERM) pod blokadą _biegi_blokada po
     powtórnym poll(): brak sygnalizowania zakończonego biegu (wyścig reużycia
     PID), przy zachowaniu działania pauzy/wznowienia/STOP.

Bieg symulowany fałszywym `claude` (skrypt zwraca poprawny JSON) oraz procesem
`python3 -c "time.sleep(...)"` — bez sieci, bez realnego modelu.

Uruchomienie: python3 test_naprawy.py
"""
import glob
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

# ── izolowane środowisko PRZED importem modułu ───────────────────────────────
_TMP = Path(tempfile.mkdtemp(prefix='naprawy-test-'))
os.environ['DANACO_HUB_UDOSTEPNIENIA'] = str(_TMP / 'udostepnione')

# Fałszywy `claude`: ignoruje wszystkie argumenty, drukuje poprawny JSON wyniku.
_FAKE = _TMP / 'fake_claude.py'
_FAKE.write_text(
    '#!' + sys.executable + '\n'
    'import json\n'
    'print(json.dumps({"result": "ok", "session_id": "sess-1",\n'
    '                  "is_error": False, "total_cost_usd": 0.0,\n'
    '                  "num_turns": 1}))\n',
    encoding='utf-8')
os.chmod(_FAKE, 0o755)

sys.path.insert(0, str(Path(__file__).parent))
import hub_czat            # noqa: E402
import miejsce_code_cli    # noqa: E402
import hub_udostepnienia as hu  # noqa: E402

# Katalog trybów z plikiem ustawień 'system' (SZEROKI allow — istotne dla RO).
_TRYBY = _TMP / 'pamiec-tryby'
_TRYBY.mkdir(parents=True, exist_ok=True)
(_TRYBY / 'system.settings.json').write_text(
    json.dumps({'permissions': {'allow': ['Read', 'Write', 'Edit'],
                                'deny': []}}), encoding='utf-8')

# Przekierowanie globali modułu na środowisko testowe (funkcje czytają je przy
# wywołaniu) + stuby, by test dotyczył wyłącznie sprzątania, nie kompozycji
# promptu ani zapisu pamięci.
hub_czat.KATALOG_TRYBOW = _TRYBY
hub_czat.HUB_ROOT = _TMP
hub_czat.zloz_prompt_systemowy = lambda tryb, folder=None: (
    '--append-system-prompt', 'PROMPT TESTOWY')
# Program i ustawienia czatu pochodzą z miejsca Code CLI pilot/hub-czat: tu atrapa z fałszywym `claude`.
_USTAWIENIA_MIEJSCA = _TMP / 'miejsce-ustawienia.json'
_USTAWIENIA_MIEJSCA.write_text('{"cleanupPeriodDays": 30}', encoding='utf-8')
hub_czat._miejsce_czatu = lambda: miejsce_code_cli.PolecenieMiejsca(
    'pilot/hub-czat', str(_FAKE), (), (), str(_USTAWIENIA_MIEJSCA))
hub_czat._dopisz_dziennik = lambda *a, **k: None
hub_czat._migawka_pamieci = lambda folder=None: {}


def _stan_procesu(pid: int) -> str:
    """Stan z /proc/<pid>/stat ('T' = zatrzymany po SIGSTOP)."""
    with open('/proc/%d/stat' % pid) as f:
        return f.read().rsplit(')', 1)[1].split()[0]


class AtrapaHandlera:
    def __init__(self):
        self.odpowiedzi = []

    def _json(self, obj, code=200):
        self.odpowiedzi.append((code, obj))

    @property
    def ostatnia(self):
        return self.odpowiedzi[-1]


class TestD2SprzatanieTymczasowych(unittest.TestCase):
    TYP, ROZMOWA = 'czat', 'rozmowa-d2'

    def _zaloz(self, tryb):
        h = AtrapaHandlera()
        hu.obsluz_zaloz(h, {'typ': self.TYP, 'rozmowa': self.ROZMOWA,
                            'nazwa': 'Projekt', 'tryb': tryb})
        self.assertTrue(h.ostatnia[1]['ok'], h.ostatnia)

    def tearDown(self):
        h = AtrapaHandlera()
        hu.obsluz_odlacz(h, {'typ': self.TYP, 'rozmowa': self.ROZMOWA})

    def _wzory(self):
        katalog = tempfile.gettempdir()
        return (os.path.join(katalog, 'udostepnienie-*.settings.json'),
                os.path.join(katalog, 'czat-sysprompt-*.txt'))

    def _pozostale(self):
        wu, ws = self._wzory()
        return set(glob.glob(wu)) | set(glob.glob(ws))

    def _uruchom_bieg(self, id_biegu):
        h = AtrapaHandlera()
        hub_czat.obsluz_czat(h, {'wiadomosc': 'pytanie testowe',
                                 'pamiec': 'system',
                                 'udostepnienie': self.ROZMOWA,
                                 'id_biegu': id_biegu})
        return h.ostatnia

    def test_rw_bieg_nie_zostawia_pliku_ustawien(self):
        """RW: ustawienia_z_zapisem tworzy 'udostepnienie-*', finally usuwa."""
        self._zaloz('rw')
        utworzone = []
        oryg = hu.ustawienia_z_zapisem

        def szpieg(plik, sciezka):
            wynik = oryg(plik, sciezka)
            utworzone.append(str(wynik))
            return wynik
        hu.ustawienia_z_zapisem = szpieg
        przed = self._pozostale()
        try:
            kod, obj = self._uruchom_bieg('bd2-rw')
        finally:
            hu.ustawienia_z_zapisem = oryg
        self.assertTrue(obj['ok'], obj)
        # plik ustawień RW REALNIE powstał (tryb udostępnienia zadziałał)…
        self.assertEqual(len(utworzone), 1, utworzone)
        self.assertTrue(Path(utworzone[0]).name.startswith('udostepnienie-'))
        # …i został sprzątnięty po biegu (D2)
        self.assertFalse(os.path.exists(utworzone[0]),
                         'plik udostepnienie-* nie został usunięty (D2)')
        # żaden nowy udostepnienie-*/czat-sysprompt-* nie pozostał
        self.assertEqual(self._pozostale() - przed, set())

    def test_ro_bieg_nie_zostawia_pliku_ustawien(self):
        """RO: ustawienia_z_odczytem także tworzy 'udostepnienie-*' — sprzątane."""
        self._zaloz('ro')
        utworzone = []
        oryg = hu.ustawienia_z_odczytem

        def szpieg(plik, sciezka):
            wynik = oryg(plik, sciezka)
            utworzone.append(str(wynik))
            return wynik
        hu.ustawienia_z_odczytem = szpieg
        przed = self._pozostale()
        try:
            kod, obj = self._uruchom_bieg('bd2-ro')
        finally:
            hu.ustawienia_z_odczytem = oryg
        self.assertTrue(obj['ok'], obj)
        self.assertEqual(len(utworzone), 1, utworzone)
        self.assertFalse(os.path.exists(utworzone[0]),
                         'plik udostepnienie-* (RO) nie został usunięty (D2)')
        self.assertEqual(self._pozostale() - przed, set())

    def test_bieg_bez_udostepnienia_sprząta_sysprompt(self):
        """Bez udostępnienia: brak 'udostepnienie-*', ale 'czat-sysprompt-*'
        i tak zostaje sprzątnięty tym samym mechanizmem."""
        przed = self._pozostale()
        h = AtrapaHandlera()
        hub_czat.obsluz_czat(h, {'wiadomosc': 'bez udostępnienia',
                                 'pamiec': 'system', 'id_biegu': 'bd2-brak'})
        self.assertTrue(h.ostatnia[1]['ok'], h.ostatnia)
        self.assertEqual(self._pozostale() - przed, set())


class TestD3SygnalyPodBlokada(unittest.TestCase):
    """D3: os.kill/terminate wykonywane pod _biegi_blokada po powtórnym poll().
    Zakończonego (zreapowanego) biegu NIE sygnalizujemy — jego PID mógł już
    zostać przydzielony obcemu procesowi."""

    def _proces(self, sek):
        return subprocess.Popen(
            [sys.executable, '-c', 'import time; time.sleep(%s)' % sek],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def _sprzatnij(self, p, id_biegu):
        try:
            if p.poll() is None:
                p.kill()
            p.communicate(timeout=5)
        except (subprocess.TimeoutExpired, OSError):
            pass
        hub_czat._bieg_zdejmij(id_biegu)

    def test_pauza_zakonczonego_biegu_404_bez_sygnalu(self):
        p = self._proces(0.05)
        hub_czat._bieg_rejestruj('d3-p', p)
        p.wait(timeout=5)                     # proces kończy się i jest reapowany
        self.assertIsNotNone(p.poll())        # returncode ustawiony
        h = AtrapaHandlera()
        hub_czat.obsluz_pauza(h, {'id_biegu': 'd3-p'})
        # poll() != None → gałąź „proces None": 404, żaden sygnał nie leci na PID
        self.assertEqual(h.ostatnia[0], 404)
        hub_czat._bieg_zdejmij('d3-p')

    def test_stop_zakonczonego_biegu_nie_rzuca_i_znaczy_przerwany(self):
        p = self._proces(0.05)
        hub_czat._bieg_rejestruj('d3-s', p)
        p.wait(timeout=5)
        h = AtrapaHandlera()
        hub_czat.obsluz_stop(h, {'id_biegu': 'd3-s'})
        self.assertTrue(h.ostatnia[1]['ok'])            # oznaczony przerwanym…
        self.assertTrue(hub_czat._bieg_zdejmij('d3-s'))  # …i jest w _PRZERWANE

    def test_wznow_zakonczonego_biegu_nieszkodliwe_ok(self):
        p = self._proces(0.05)
        hub_czat._bieg_rejestruj('d3-w', p)
        p.wait(timeout=5)
        h = AtrapaHandlera()
        hub_czat.obsluz_wznow(h, {'id_biegu': 'd3-w'})
        # zakończony bieg: brak sygnału, odpowiedź nieszkodliwie ok
        self.assertEqual(h.ostatnia[0], 200)
        self.assertTrue(h.ostatnia[1]['ok'])
        hub_czat._bieg_zdejmij('d3-w')

    def test_pauza_wznow_zywego_dzialaja_pod_blokada(self):
        """Regresja: przeniesienie sygnału pod blokadę nie psuje wstrzymania
        ani wznowienia realnie działającego procesu."""
        p = self._proces(30)
        hub_czat._bieg_rejestruj('d3-live', p)
        try:
            h = AtrapaHandlera()
            hub_czat.obsluz_pauza(h, {'id_biegu': 'd3-live'})
            self.assertTrue(h.ostatnia[1]['ok'] and h.ostatnia[1]['wstrzymany'])
            time.sleep(0.15)
            self.assertEqual(_stan_procesu(p.pid), 'T')   # zatrzymany
            hub_czat.obsluz_wznow(h, {'id_biegu': 'd3-live'})
            self.assertTrue(h.ostatnia[1]['ok']
                            and not h.ostatnia[1]['wstrzymany'])
            time.sleep(0.15)
            self.assertNotEqual(_stan_procesu(p.pid), 'T')  # znów biegnie
        finally:
            self._sprzatnij(p, 'd3-live')


if __name__ == '__main__':
    unittest.main(verbosity=2)
