# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy synchronizacji rozmów czatu (hub_czat_rozmowy)."""
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix='czat-rozmowy-test-'))
os.environ['DANACO_CZAT_ROZMOWY_KATALOG'] = str(_TMP / 'rozmowy')
sys.path.insert(0, str(Path(__file__).parent))
import hub_czat_rozmowy as hcr  # noqa: E402


class Handler:
    def __init__(self, path='/api/czat-live/rozmowy'):
        self.path = path
        self.odpowiedz = None
        self.kod = None

    def _json(self, obj, code=200):
        self.odpowiedz, self.kod = obj, code


T0 = int(time.time() * 1000)


def rozmowa(idr, zm, nazwa='R', watek=None):
    return {'id': idr, 'zm': T0 + zm, 'nazwa': nazwa, 'watek': watek or [], 'sesja': '', 'pamiec': 'sesja'}


class TestScalanie(unittest.TestCase):
    def setUp(self):
        for p in (_TMP / 'rozmowy').glob('*'):
            p.unlink()
        hcr._ostatnia_kopia[0] = 0.0

    def post(self, od=0, zmienione=None, usuniete=None):
        h = Handler()
        hcr.obsluz_post(h, {'od': od, 'zmienione': zmienione or [], 'usuniete': usuniete or []})
        return h

    def get(self, od=0):
        h = Handler(f'/api/czat-live/rozmowy?od={od}')
        hcr.obsluz_get(h)
        return h.odpowiedz

    def test_pierwsze_wyslanie_i_odczyt(self):
        h = self.post(zmienione=[rozmowa('a', 100), rozmowa('b', 200)])
        self.assertEqual(h.odpowiedz['przyjete'], 2)
        g = self.get()
        self.assertEqual(sorted(r['id'] for r in g['rozmowy']), ['a', 'b'])
        self.assertEqual(g['licznik'], 2)
        self.assertEqual(oct((_TMP / 'rozmowy' / 'rozmowy.json').stat().st_mode & 0o777), '0o600')

    def test_nowsza_wygrywa_starsza_pominieta(self):
        self.post(zmienione=[rozmowa('a', 100, 'pierwsza')])
        h = self.post(zmienione=[rozmowa('a', 50, 'starsza')])
        self.assertEqual(h.odpowiedz['pominiete'], 1)
        self.assertEqual(self.get()['rozmowy'][0]['nazwa'], 'pierwsza')
        self.post(zmienione=[rozmowa('a', 150, 'nowsza')])
        self.assertEqual(self.get()['rozmowy'][0]['nazwa'], 'nowsza')

    def test_od_zwraca_tylko_nowsze_zapisy(self):
        h1 = self.post(zmienione=[rozmowa('a', 100)])
        licznik = h1.odpowiedz['licznik']
        self.post(zmienione=[rozmowa('b', 100)])
        g = self.get(od=licznik)
        self.assertEqual([r['id'] for r in g['rozmowy']], ['b'])

    def test_usuniecie_i_nagrobek(self):
        self.post(zmienione=[rozmowa('a', 100)])
        h = self.post(usuniete=[{'id': 'a', 'ts': T0 + 200}])
        self.assertEqual(h.odpowiedz['przyjete'], 1)
        g = self.get()
        self.assertEqual(g['rozmowy'], [])
        self.assertEqual(g['nagrobki'], [{'id': 'a', 'ts': T0 + 200}])
        # starsza zmiana z innego urządzenia nie wskrzesza
        self.post(zmienione=[rozmowa('a', 150)])
        self.assertEqual(self.get()['rozmowy'], [])
        # zmiana nowsza niż usunięcie — świadoma edycja po usunięciu gdzie indziej — wraca
        self.post(zmienione=[rozmowa('a', 300, 'wrocila')])
        g = self.get()
        self.assertEqual(g['rozmowy'][0]['nazwa'], 'wrocila')
        self.assertEqual(g['nagrobki'], [])

    def test_usuniecie_starsze_niz_zmiana_pominiete(self):
        self.post(zmienione=[rozmowa('a', 500)])
        h = self.post(usuniete=[{'id': 'a', 'ts': T0 + 400}])
        self.assertEqual(h.odpowiedz['pominiete'], 1)
        self.assertEqual(len(self.get()['rozmowy']), 1)

    def test_walidacja(self):
        h = self.post(zmienione=[{'id': '../zle', 'zm': 1}, {'id': 'ok', 'zm': 'x'}, 'nie-slownik'])
        self.assertEqual(h.odpowiedz['przyjete'], 0)
        self.assertEqual(len(h.odpowiedz['bledy']), 3)
        duza = rozmowa('duza', 1, watek=[{'t': 'x' * (hcr.LIMIT_ROZMOWY_B + 10)}])
        h = self.post(zmienione=[duza])
        self.assertEqual(h.odpowiedz['przyjete'], 0)
        self.assertIn('MB', h.odpowiedz['bledy'][0])
        h = Handler(); hcr.obsluz_post(h, ['lista'])
        self.assertEqual(h.kod, 400)

    def test_uszkodzony_plik_nie_zeruje_rozmow(self):
        self.post(zmienione=[rozmowa('a', 100)])
        plik = _TMP / 'rozmowy' / 'rozmowy.json'
        hcr._ostatnia_kopia[0] = 0.0
        self.post(zmienione=[rozmowa('b', 100)])      # tworzy .poprzednia z samym „a”
        plik.write_text('{uszkodzony', encoding='utf-8')
        g = self.get()
        self.assertEqual([r['id'] for r in g['rozmowy']], ['a'])
        self.assertTrue(list((_TMP / 'rozmowy').glob('rozmowy.json.uszkodzona-*')))

    def test_pola_rozmowy_zachowane(self):
        r = rozmowa('a', 100, 'Sprawa X', watek=[{'r': 'op', 't': 'pytanie', 'ts': 1}])
        r.update({'agent': 'agent-3-lex', 'sprawa': 'S1', 'typ': 'harvey'})
        self.post(zmienione=[r])
        g = self.get()['rozmowy'][0]
        for k in ('nazwa', 'watek', 'agent', 'sprawa', 'typ', 'zm'):  # zm z T0
            self.assertEqual(g[k], r[k])



class TestPrzycinanie(unittest.TestCase):
    def test_stare_nagrobki_usuwane(self):
        d = hcr._pusty()
        d['nagrobki']['stary'] = {'ts': 1000, 'zapis': 1}
        d['nagrobki']['nowy'] = {'ts': T0, 'zapis': 2}
        hcr._przytnij_nagrobki(d)
        self.assertEqual(sorted(d['nagrobki']), ['nowy'])


if __name__ == '__main__':
    unittest.main()
