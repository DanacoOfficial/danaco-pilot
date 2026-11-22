#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy jednostkowe rdzenia czatu Harveya (hub_czat) — pauza/wznowienie.

Uruchomienie:  python3 test_rdzen.py
Symulacja procesu biegu procesem `python3 -c "time.sleep(...)"` —
bez wywoływania claude, bez sieci, bez zapisów w pamięci Hub.
"""
import os
import subprocess
import sys
import threading
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hub_czat  # noqa: E402


class AtrapaHandlera:
    """Minimalny odpowiednik Handlera serwer_hub — zbiera odpowiedzi _json."""

    def __init__(self):
        self.odpowiedzi = []

    def _json(self, obj, code=200):
        self.odpowiedzi.append((code, obj))

    @property
    def ostatnia(self):
        return self.odpowiedzi[-1]


def stan_procesu(pid: int) -> str:
    """Stan procesu z /proc/<pid>/stat ('T' = zatrzymany po SIGSTOP)."""
    with open('/proc/%d/stat' % pid) as f:
        return f.read().rsplit(')', 1)[1].split()[0]


def proces_spiacy(sekundy: float) -> subprocess.Popen:
    return subprocess.Popen(
        [sys.executable, '-c', 'import time; time.sleep(%s)' % sekundy],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)


class TestPauzaWznow(unittest.TestCase):

    def _sprzatnij(self, p, id_biegu):
        try:
            if p.poll() is None:
                p.kill()
            p.communicate(timeout=5)
        except (subprocess.TimeoutExpired, OSError):
            pass
        hub_czat._bieg_zdejmij(id_biegu)

    def test_pauza_i_wznowienie_sigstop_sigcont(self):
        p = proces_spiacy(30)
        hub_czat._bieg_rejestruj('t-pauza', p)
        try:
            h = AtrapaHandlera()
            hub_czat.obsluz_pauza(h, {'id_biegu': 't-pauza'})
            kod, obj = h.ostatnia
            self.assertEqual(kod, 200)
            self.assertTrue(obj['ok'] and obj['wstrzymany'])
            time.sleep(0.15)
            self.assertEqual(stan_procesu(p.pid), 'T')   # zatrzymany
            hub_czat.obsluz_wznow(h, {'id_biegu': 't-pauza'})
            kod, obj = h.ostatnia
            self.assertEqual(kod, 200)
            self.assertTrue(obj['ok'] and not obj['wstrzymany'])
            time.sleep(0.15)
            self.assertNotEqual(stan_procesu(p.pid), 'T')  # znów działa
            self.assertGreater(hub_czat._pauza_laczna('t-pauza'), 0.1)
        finally:
            self._sprzatnij(p, 't-pauza')

    def test_pauza_bez_biegu_404(self):
        h = AtrapaHandlera()
        hub_czat.obsluz_pauza(h, {'id_biegu': 'nie-ma-takiego'})
        kod, obj = h.ostatnia
        self.assertEqual(kod, 404)
        self.assertFalse(obj['ok'])
        hub_czat.obsluz_wznow(h, {'id_biegu': 'nie-ma-takiego'})
        kod, obj = h.ostatnia
        self.assertEqual(kod, 404)
        self.assertFalse(obj['ok'])

    def test_limit_wydluzony_o_czas_pauzy(self):
        """Proces trwa ~1,2 s, limit 0,8 s — bez pauz zostałby ubity.
        Pauza 0,8 s w trakcie wydłuża skuteczny limit: bieg kończy się OK."""
        p = proces_spiacy(1.2)
        hub_czat._bieg_rejestruj('t-limit', p)
        wynik = {}

        def czekaj():
            try:
                wynik['out'] = hub_czat._czekaj_na_bieg(p, 't-limit', 0.8)
            except subprocess.TimeoutExpired:
                wynik['timeout'] = True

        watek = threading.Thread(target=czekaj)
        start = time.monotonic()
        watek.start()
        try:
            time.sleep(0.3)
            h = AtrapaHandlera()
            hub_czat.obsluz_pauza(h, {'id_biegu': 't-limit'})
            self.assertTrue(h.ostatnia[1]['ok'])
            time.sleep(0.8)
            hub_czat.obsluz_wznow(h, {'id_biegu': 't-limit'})
            self.assertTrue(h.ostatnia[1]['ok'])
            watek.join(timeout=15)
            trwanie = time.monotonic() - start
            self.assertFalse(watek.is_alive(), 'pętla biegu nie zakończyła się')
            self.assertNotIn('timeout', wynik,
                             'wstrzymany bieg został ubity przez limit')
            self.assertIn('out', wynik)
            self.assertEqual(p.returncode, 0)
            self.assertGreaterEqual(trwanie, 1.0)   # bieg realnie przeżył limit
        finally:
            self._sprzatnij(p, 't-limit')

    def test_limit_nadal_dziala_bez_pauzy(self):
        p = proces_spiacy(10)
        hub_czat._bieg_rejestruj('t-tw', p)
        try:
            start = time.monotonic()
            with self.assertRaises(subprocess.TimeoutExpired):
                hub_czat._czekaj_na_bieg(p, 't-tw', 0.7)
            self.assertLess(time.monotonic() - start, 3.0)
        finally:
            self._sprzatnij(p, 't-tw')

    def test_stop_dziala_na_wstrzymanym(self):
        """STOP wstrzymanego biegu: SIGCONT + SIGTERM — proces musi paść."""
        p = proces_spiacy(30)
        hub_czat._bieg_rejestruj('t-stop', p)
        try:
            h = AtrapaHandlera()
            hub_czat.obsluz_pauza(h, {'id_biegu': 't-stop'})
            self.assertTrue(h.ostatnia[1]['ok'])
            hub_czat.obsluz_stop(h, {'id_biegu': 't-stop'})
            self.assertTrue(h.ostatnia[1]['ok'])
            p.wait(timeout=5)
            self.assertNotEqual(p.returncode, 0)     # ubity sygnałem
            self.assertTrue(hub_czat._bieg_zdejmij('t-stop'))  # przerwany
        finally:
            self._sprzatnij(p, 't-stop')


if __name__ == '__main__':
    unittest.main(verbosity=2)
