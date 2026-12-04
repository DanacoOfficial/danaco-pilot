#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy jednostkowe hub_udostepnienia.py — sanityzacja ścieżek, polityka
plików, przepływ endpointów (zaloz → wgraj → manifest → tryb → odlacz),
egzekwowanie RO (chmod) i rozszerzanie ustawień o reguły zapisu (RW).

Uruchomienie: python3 test_udostepnienia.py
"""
import base64
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

# korzeń udostępnień w katalogu tymczasowym — PRZED importem modułu
_TMP = tempfile.mkdtemp(prefix='udostepnienia-test-')
os.environ['DANACO_HUB_UDOSTEPNIENIA'] = _TMP
sys.path.insert(0, str(Path(__file__).parent))
import hub_udostepnienia as hu  # noqa: E402


class FalszywyHandler:
    """Minimalny odpowiednik Handlera serwer_hub (protokół _json/_error)."""

    def __init__(self, path=''):
        self.path = path
        self.odpowiedz = None
        self.kod = None
        self.naglowki = None
        self.tresc = b''

        class _W:
            def __init__(self, wl):
                self._wl = wl

            def write(self, dane):
                self._wl.tresc += dane
        self.wfile = _W(self)

    def _json(self, obj, code=200):
        self.odpowiedz, self.kod = obj, code

    def _error(self, code, msg):
        self.odpowiedz, self.kod = {'error': msg}, code

    def _set_headers(self, code, ctype, dodatkowe=None):
        self.kod, self.naglowki = code, dict(dodatkowe or {})
        self.naglowki['Content-Type'] = ctype


def b64(tekst: str) -> str:
    return base64.b64encode(tekst.encode('utf-8')).decode('ascii')


class TestSanityzacja(unittest.TestCase):
    def test_poprawne_sciezki(self):
        self.assertEqual(hu.bezpieczna_wzgledna('a/b/c.txt'), 'a/b/c.txt')
        self.assertEqual(hu.bezpieczna_wzgledna('umowa (2) ą.pdf'),
                         'umowa (2) ą.pdf')
        self.assertEqual(hu.bezpieczna_wzgledna('a\\b\\c.md'), 'a/b/c.md')
        self.assertEqual(hu.bezpieczna_wzgledna('a//b.txt'), 'a/b.txt')
        # segment '.' i białe znaki brzegowe — bezpiecznie normalizowane
        self.assertEqual(hu.bezpieczna_wzgledna('a/./b.txt'), 'a/b.txt')
        self.assertEqual(hu.bezpieczna_wzgledna('a/b.txt '), 'a/b.txt')

    def test_odrzucane_sciezki(self):
        for zla in ('', '/etc/passwd', 'C:\\Windows\\x.txt', '../poza.txt',
                    'a/../../poza.txt', 'a/..', '..',
                    'a/' + 'b' * 200 + '/c.txt', 'a /b.txt', 'kropka.',
                    'zn\x07ak.txt', 'py:tanie?.txt', 'a/' * 30 + 'x.txt'):
            self.assertIsNone(hu.bezpieczna_wzgledna(zla), repr(zla))

    def test_czarna_lista(self):
        self.assertTrue(hu.sciezka_pomijana('.git/config'))
        self.assertTrue(hu.sciezka_pomijana('a/node_modules/x.js'))
        self.assertTrue(hu.sciezka_pomijana('a/b/__pycache__/m.txt'))
        self.assertFalse(hu.sciezka_pomijana('a/gitlog/x.txt'))

    def test_rozszerzenia(self):
        self.assertTrue(hu.rozszerzenie_zabronione('x/program.exe'))
        self.assertTrue(hu.rozszerzenie_zabronione('skrypt.PS1'))
        self.assertFalse(hu.rozszerzenie_zabronione('notatka.md'))
        self.assertFalse(hu.rozszerzenie_zabronione('Makefile'))
        self.assertFalse(hu.rozszerzenie_zabronione('kod.py'))


class TestPrzeplyw(unittest.TestCase):
    TYP, ROZMOWA = 'czat', 'rozmowa-testowa-1'

    def _zaloz(self, tryb='rw'):
        h = FalszywyHandler()
        hu.obsluz_zaloz(h, {'typ': self.TYP, 'rozmowa': self.ROZMOWA,
                            'nazwa': 'Projekt', 'tryb': tryb})
        self.assertTrue(h.odpowiedz['ok'], h.odpowiedz)
        return h.odpowiedz

    def _wgraj(self, pliki, usun=None):
        h = FalszywyHandler()
        cialo = {'typ': self.TYP, 'rozmowa': self.ROZMOWA, 'pliki': pliki}
        if usun:
            cialo['usun'] = usun
        hu.obsluz_wgraj(h, cialo)
        self.assertTrue(h.odpowiedz['ok'], h.odpowiedz)
        return h.odpowiedz

    def _manifest(self):
        h = FalszywyHandler()
        hu.obsluz_manifest(h, {'typ': self.TYP, 'rozmowa': self.ROZMOWA})
        self.assertTrue(h.odpowiedz['ok'], h.odpowiedz)
        return h.odpowiedz

    def _odlacz(self):
        h = FalszywyHandler()
        hu.obsluz_odlacz(h, {'typ': self.TYP, 'rozmowa': self.ROZMOWA})
        self.assertTrue(h.odpowiedz['ok'], h.odpowiedz)

    def tearDown(self):
        self._odlacz()

    def test_walidacja_wejscia(self):
        h = FalszywyHandler()
        hu.obsluz_zaloz(h, {'typ': 'inny', 'rozmowa': 'x', 'nazwa': 'a',
                            'tryb': 'ro'})
        self.assertFalse(h.odpowiedz['ok'])
        self.assertEqual(h.kod, 400)
        h = FalszywyHandler()
        hu.obsluz_zaloz(h, {'typ': 'czat', 'rozmowa': self.ROZMOWA,
                            'nazwa': 'a', 'tryb': 'zapis'})
        self.assertFalse(h.odpowiedz['ok'])

    def test_wgraj_manifest_i_roznice(self):
        self._zaloz('rw')
        odp = self._wgraj([
            {'sciezka': 'a/pierwszy.txt', 'content_base64': b64('jeden'),
             'mtime_ms': 1700000000000},
            {'sciezka': 'drugi.md', 'content_base64': b64('dwa')},
            {'sciezka': '../poza.txt', 'content_base64': b64('zle')},
            {'sciezka': 'wirus.exe', 'content_base64': b64('zle')},
            {'sciezka': 'node_modules/x.js', 'content_base64': b64('zle')},
        ])
        self.assertEqual(odp['zapisane'], 2)
        self.assertEqual(len(odp['odrzucone']), 3)
        powody = ' | '.join(o['powod'] for o in odp['odrzucone'])
        self.assertIn('ścieżka', powody)
        self.assertIn('wykonywalny', powody)
        self.assertIn('czarnej listy', powody)

        man = self._manifest()
        sciezki = [p['sciezka'] for p in man['manifest']]
        self.assertEqual(sciezki, ['a/pierwszy.txt', 'drugi.md'])
        self.assertEqual(man['pliki'], 2)
        wpis = man['manifest'][0]
        self.assertEqual(wpis['rozmiar'], len('jeden'))
        self.assertEqual(wpis['mtime_ms'], 1700000000000)
        skrot_przed = wpis['skrot']
        self.assertEqual(len(skrot_przed), 64)

        # zmiana treści → zmiana skrótu w manifeście (wykrywanie różnic)
        self._wgraj([{'sciezka': 'a/pierwszy.txt',
                      'content_base64': b64('jeden-zmieniony')}])
        man2 = self._manifest()
        wpis2 = [p for p in man2['manifest']
                 if p['sciezka'] == 'a/pierwszy.txt'][0]
        self.assertNotEqual(wpis2['skrot'], skrot_przed)

        # usunięcie pliku (sync Operator→serwer) + sprzątanie pustych katalogów
        odp3 = self._wgraj([], usun=['a/pierwszy.txt'])
        self.assertEqual(odp3['usuniete'], 1)
        man3 = self._manifest()
        self.assertEqual([p['sciezka'] for p in man3['manifest']],
                         ['drugi.md'])
        udo = hu.aktywne(self.TYP, self.ROZMOWA)
        self.assertFalse((Path(udo['sciezka']) / 'a').exists())

    def test_tryb_ro_chmod_i_przelaczenie(self):
        self._zaloz('ro')
        self._wgraj([{'sciezka': 'dane/plik.txt',
                      'content_base64': b64('tresc')}])
        udo = hu.aktywne(self.TYP, self.ROZMOWA)
        self.assertEqual(udo['tryb'], 'ro')
        plik = Path(udo['sciezka']) / 'dane' / 'plik.txt'
        self.assertFalse(os.access(plik, os.W_OK), 'RO: plik bez zapisu')
        self.assertFalse(os.access(plik.parent, os.W_OK),
                         'RO: katalog bez zapisu')
        # przełączenie na RW przywraca zapis
        h = FalszywyHandler()
        hu.obsluz_tryb(h, {'typ': self.TYP, 'rozmowa': self.ROZMOWA,
                           'tryb': 'rw'})
        self.assertTrue(h.odpowiedz['ok'])
        self.assertTrue(os.access(plik, os.W_OK))
        self.assertEqual(hu.aktywne(self.TYP, self.ROZMOWA)['tryb'], 'rw')

    def test_limit_liczby_plikow(self):
        self._zaloz('rw')
        stary = hu.LIMIT_PLIKOW
        hu.LIMIT_PLIKOW = 2
        try:
            odp = self._wgraj([
                {'sciezka': 'p1.txt', 'content_base64': b64('1')},
                {'sciezka': 'p2.txt', 'content_base64': b64('2')},
                {'sciezka': 'p3.txt', 'content_base64': b64('3')},
            ])
        finally:
            hu.LIMIT_PLIKOW = stary
        self.assertEqual(odp['zapisane'], 2)
        self.assertEqual(odp['odrzucone'][0]['sciezka'], 'p3.txt')
        self.assertIn('limit', odp['odrzucone'][0]['powod'])

    def test_limit_rozmiaru(self):
        self._zaloz('rw')
        stary = hu.LIMIT_LACZNY_B
        hu.LIMIT_LACZNY_B = 10
        try:
            odp = self._wgraj([{'sciezka': 'duzy.txt',
                                'content_base64': b64('x' * 64)}])
        finally:
            hu.LIMIT_LACZNY_B = stary
        self.assertEqual(odp['zapisane'], 0)
        self.assertIn('limit łączny', odp['odrzucone'][0]['powod'])

    def test_pobierz(self):
        self._zaloz('rw')
        self._wgraj([{'sciezka': 'kat/raport.txt',
                      'content_base64': b64('zawartość ż')}])
        h = FalszywyHandler(path='/api/udostepnienia/pobierz?typ=czat'
                                 f'&rozmowa={self.ROZMOWA}&p=kat%2Fraport.txt')
        hu.obsluz_pobierz(h)
        self.assertEqual(h.kod, 200)
        self.assertEqual(h.tresc.decode('utf-8'), 'zawartość ż')
        # traversal w pobieraniu — odrzucony
        h2 = FalszywyHandler(path='/api/udostepnienia/pobierz?typ=czat'
                                  f'&rozmowa={self.ROZMOWA}&p=..%2Fmeta.json')
        hu.obsluz_pobierz(h2)
        self.assertGreaterEqual(h2.kod, 400)

    def test_wgraj_symlink_poza_mirror(self):
        """D1: ścieżka przez podkatalog-symlink poza mirror — upload
        odrzucony PRZED mkdir; poza mirrorem nie powstaje żaden katalog."""
        self._zaloz('rw')
        meta = hu._meta_wczytaj(self.TYP, self.ROZMOWA)
        mirror = hu._katalog_mirrora(self.TYP, self.ROZMOWA, meta)
        poza = Path(tempfile.mkdtemp(prefix='poza-mirror-'))
        self.addCleanup(shutil.rmtree, poza, ignore_errors=True)
        (mirror / 'link').symlink_to(poza, target_is_directory=True)
        odp = self._wgraj([{'sciezka': 'link/sub/plik.txt',
                            'content_base64': b64('ucieczka')}])
        self.assertEqual(odp['zapisane'], 0, odp)
        self.assertEqual(len(odp['odrzucone']), 1, odp)
        self.assertIn('poza katalogiem', odp['odrzucone'][0]['powod'])
        self.assertFalse((poza / 'sub').exists(),
                         'katalog powstał poza mirrorem (D1)')
        self.assertFalse((poza / 'sub' / 'plik.txt').exists())
        # poprawna ścieżka zagnieżdżona nadal działa bez zmian
        odp2 = self._wgraj([{'sciezka': 'gleboko/w/mirrorze.txt',
                             'content_base64': b64('ok')}])
        self.assertEqual(odp2['zapisane'], 1, odp2)
        (mirror / 'link').unlink()   # porządek przed tearDown

    def test_nota_i_aktywne(self):
        self._zaloz('ro')
        udo = hu.aktywne(self.TYP, self.ROZMOWA)
        self.assertIn('TYLKO ODCZYT', hu.nota(udo))
        self.assertIn(udo['sciezka'], hu.nota(udo))
        h = FalszywyHandler()
        hu.obsluz_tryb(h, {'typ': self.TYP, 'rozmowa': self.ROZMOWA,
                           'tryb': 'rw'})
        udo = hu.aktywne(self.TYP, self.ROZMOWA)
        self.assertIn('RW', hu.nota(udo))
        # brak udostępnienia po odłączeniu
        self._odlacz()
        self.assertIsNone(hu.aktywne(self.TYP, self.ROZMOWA))
        self._zaloz('ro')   # tearDown wymaga aktywnego

    def test_ustawienia_z_zapisem(self):
        bazowe = {'permissions': {'allow': ['Read'], 'deny': ['Bash']}}
        fd, nazwa = tempfile.mkstemp(suffix='.settings.json')
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(bazowe, f)
        self._zaloz('rw')
        udo = hu.aktywne(self.TYP, self.ROZMOWA)
        wynik = hu.ustawienia_z_zapisem(Path(nazwa), udo['sciezka'])
        self.assertNotEqual(str(wynik), nazwa)
        scalone = json.loads(Path(wynik).read_text(encoding='utf-8'))
        allow = scalone['permissions']['allow']
        regula = '//' + udo['sciezka'].lstrip('/')
        for narz in ('Write', 'Edit', 'NotebookEdit'):
            self.assertIn(f'{narz}({regula}/**)', allow)
        self.assertEqual(scalone['permissions']['deny'], ['Bash'])
        os.unlink(nazwa)
        os.unlink(wynik)

    def test_ustawienia_z_odczytem_deny_na_mirror(self):
        """I1: RO dokłada JAWNY deny Write/Edit/NotebookEdit na poddrzewie
        mirrora — nawet gdy tryb ma SZEROKI allow Write (system/rozszerzony);
        allow trybu pozostaje nietknięty (deny wygrywa przy egzekwowaniu)."""
        # tryb z szerokim allow Write — bez deny znosiłby ochronę RO
        bazowe = {'permissions': {'allow': ['Read', 'Write', 'Edit'],
                                  'deny': []}}
        fd, nazwa = tempfile.mkstemp(suffix='.settings.json')
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(bazowe, f)
        self._zaloz('ro')
        udo = hu.aktywne(self.TYP, self.ROZMOWA)
        wynik = hu.ustawienia_z_odczytem(Path(nazwa), udo['sciezka'])
        self.assertNotEqual(str(wynik), nazwa)
        scalone = json.loads(Path(wynik).read_text(encoding='utf-8'))
        deny = scalone['permissions']['deny']
        regula = '//' + udo['sciezka'].lstrip('/')
        for narz in ('Write', 'Edit', 'NotebookEdit'):
            self.assertIn(f'{narz}({regula}/**)', deny)
        # szeroki allow trybu nietknięty (RO nie osłabia, tylko dokłada deny)
        self.assertEqual(scalone['permissions']['allow'],
                         ['Read', 'Write', 'Edit'])
        os.unlink(nazwa)
        os.unlink(wynik)

    def test_ro_deny_vs_rw_allow_symetria(self):
        """Ten sam plik bazowy: RW → reguły w allow, RO → reguły w deny."""
        bazowe = {'permissions': {'allow': ['Read'], 'deny': []}}
        fd, nazwa = tempfile.mkstemp(suffix='.settings.json')
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(bazowe, f)
        self._zaloz('rw')
        udo = hu.aktywne(self.TYP, self.ROZMOWA)
        regula = '//' + udo['sciezka'].lstrip('/')
        rw = json.loads(hu.ustawienia_z_zapisem(Path(nazwa), udo['sciezka'])
                        .read_text(encoding='utf-8'))
        ro = json.loads(hu.ustawienia_z_odczytem(Path(nazwa), udo['sciezka'])
                        .read_text(encoding='utf-8'))
        self.assertIn(f'Write({regula}/**)', rw['permissions']['allow'])
        self.assertNotIn(f'Write({regula}/**)', rw['permissions'].get('deny', []))
        self.assertIn(f'Write({regula}/**)', ro['permissions']['deny'])
        self.assertNotIn(f'Write({regula}/**)', ro['permissions']['allow'])
        os.unlink(nazwa)


if __name__ == '__main__':
    unittest.main(verbosity=2)
