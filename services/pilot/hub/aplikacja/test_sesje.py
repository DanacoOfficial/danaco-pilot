#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy jednostkowe sesji autoryzacji (serwer_hub) — trwałość, TTL, sliding.

Uruchomienie:  python3 test_sesje.py
Bez sieci i bez startu serwera HTTP — testowane są funkcje modułu:
_auth_create_session / _auth_check_session / _auth_load_sessions /
_auth_save_sessions_locked / _session_cookie. Plik trwałości wskazywany
przez env DANACO_AUTH_SESJE_PLIK na katalog tymczasowy (poza repo).
"""
import json
import os
import stat
import sys
import tempfile
import unittest
from datetime import datetime, timedelta

# Env MUSI być ustawione przed importem serwer_hub (stałe czytane przy imporcie).
_TMPDIR = tempfile.mkdtemp(prefix='danaco-test-sesje-')
_PLIK = os.path.join(_TMPDIR, 'auth-sesje.json')
os.environ['DANACO_AUTH_SESJE_PLIK'] = _PLIK
os.environ['DANACO_AUTH_TTL_MIN'] = '480'      # nowy env — ma mieć pierwszeństwo
os.environ['DANACO_SESSION_TTL_MIN'] = '240'   # stary env — zgodność wstecz

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import serwer_hub  # noqa: E402


class TestKonfiguracjaTTL(unittest.TestCase):
    def test_nowy_env_ma_pierwszenstwo(self):
        """DANACO_AUTH_TTL_MIN=480 wygrywa z DANACO_SESSION_TTL_MIN=240."""
        self.assertEqual(serwer_hub.AUTH_SESSION_TTL_MIN, 480)

    def test_cookie_ma_odswiezalny_max_age(self):
        """Cookie sesji: HttpOnly, SameSite, Path i Max-Age = TTL w sekundach."""
        c = serwer_hub._session_cookie('TOKEN123')
        self.assertIn('danaco_sess=TOKEN123', c)
        self.assertIn('HttpOnly', c)
        self.assertIn('SameSite=Lax', c)
        self.assertIn('Path=/', c)
        self.assertIn(f'Max-Age={480 * 60}', c)


class TestSesje(unittest.TestCase):
    def setUp(self):
        with serwer_hub.AUTH_LOCK:
            serwer_hub.AUTH_SESSIONS.clear()
        if os.path.exists(_PLIK):
            os.remove(_PLIK)
        # zdejmij throttling zapisu między testami
        serwer_hub._auth_last_persist = 0.0

    # ── trwałość: utworzenie → zapis → symulowany restart → sesja żywa ──
    def test_restart_nie_wylogowuje(self):
        token = serwer_hub._auth_create_session()
        self.assertTrue(os.path.exists(_PLIK), 'zapis pliku sesji po utworzeniu')
        # prawa 600 (tylko właściciel)
        tryb = stat.S_IMODE(os.stat(_PLIK).st_mode)
        self.assertEqual(tryb, 0o600, 'plik sesji musi mieć prawa 600')
        # brak resztek pliku tymczasowego (zapis atomowy tmp + os.replace)
        resztki = [f for f in os.listdir(_TMPDIR) if '.tmp.' in f]
        self.assertEqual(resztki, [], 'zapis atomowy nie zostawia plików .tmp')
        # symulowany restart: świeży odczyt stanu z dysku
        przeladowane = serwer_hub._auth_load_sessions()
        self.assertIn(token, przeladowane, 'sesja przetrwała restart')
        with serwer_hub.AUTH_LOCK:
            serwer_hub.AUTH_SESSIONS.clear()
            serwer_hub.AUTH_SESSIONS.update(przeladowane)
        self.assertTrue(serwer_hub._auth_check_session(token),
                        'sesja żywa po restarcie')

    # ── wygaśnięcie po TTL ──
    def test_wygasniecie_po_ttl(self):
        token = serwer_hub._auth_create_session()
        with serwer_hub.AUTH_LOCK:
            serwer_hub.AUTH_SESSIONS[token]['expires_iso'] = (
                datetime.now() - timedelta(minutes=1)).isoformat()
        self.assertFalse(serwer_hub._auth_check_session(token),
                         'wygasła sesja odrzucona')
        self.assertNotIn(token, serwer_hub.AUTH_SESSIONS,
                         'wygasła sesja usunięta z rejestru')

    # ── sliding: aktywność przedłuża TTL ──
    def test_sliding_przy_aktywnosci(self):
        token = serwer_hub._auth_create_session()
        blisko = datetime.now() + timedelta(minutes=1)
        with serwer_hub.AUTH_LOCK:
            serwer_hub.AUTH_SESSIONS[token]['expires_iso'] = blisko.isoformat()
        self.assertTrue(serwer_hub._auth_check_session(token))
        po = datetime.fromisoformat(serwer_hub.AUTH_SESSIONS[token]['expires_iso'])
        self.assertGreater(po, blisko, 'aktywność przedłużyła expires_iso')
        # przedłużenie o pełny TTL (tolerancja 1 min na czas wykonania)
        oczekiwane = datetime.now() + timedelta(minutes=serwer_hub.AUTH_SESSION_TTL_MIN)
        self.assertLess(abs((po - oczekiwane).total_seconds()), 60)

    # ── odczyt przy starcie odrzuca wygasłe i uszkodzone wpisy ──
    def test_odczyt_odrzuca_wygasle_i_uszkodzone(self):
        dane = {
            'zywy': {'verified_at_iso': datetime.now().isoformat(),
                     'expires_iso': (datetime.now() + timedelta(hours=1)).isoformat()},
            'wygasly': {'verified_at_iso': datetime.now().isoformat(),
                        'expires_iso': (datetime.now() - timedelta(hours=1)).isoformat()},
            'uszkodzony': {'bez_pola': True},
        }
        with open(_PLIK, 'w', encoding='utf-8') as f:
            json.dump(dane, f)
        wynik = serwer_hub._auth_load_sessions()
        self.assertEqual(set(wynik), {'zywy'})

    def test_odczyt_odporny_na_smieci(self):
        with open(_PLIK, 'w', encoding='utf-8') as f:
            f.write('to nie jest json{{{')
        self.assertEqual(serwer_hub._auth_load_sessions(), {})

    # ── unieważnienie (wylogowanie) trwałe ──
    def test_revoke_trwale(self):
        token = serwer_hub._auth_create_session()
        serwer_hub._auth_last_persist = 0.0
        serwer_hub._auth_revoke(token)
        self.assertFalse(serwer_hub._auth_check_session(token))
        przeladowane = serwer_hub._auth_load_sessions()
        self.assertNotIn(token, przeladowane, 'revoke zapisany na dysk')


if __name__ == '__main__':
    unittest.main(verbosity=2)
