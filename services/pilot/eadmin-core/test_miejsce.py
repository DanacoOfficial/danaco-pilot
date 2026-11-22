#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy konfiguracji sesji z miejsca Code CLI pilot/eadmin-core: adapter polecenia, wiersz polecenia silnika, środowisko, rdzeń.

Uruchomienie: python3 -m unittest test_miejsce  (bez uruchamiania Claude i bez sieci)
"""
import json
import os
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import miejsce_code_cli as m  # noqa: E402
import rdzen  # noqa: E402
import silnik  # noqa: E402

TMP = tempfile.TemporaryDirectory()
PROGRAM = os.path.join(TMP.name, 'claude-produkcja')
with open(PROGRAM, 'w', encoding='utf-8') as f:
    f.write('#!/bin/sh\nexit 0\n')
os.chmod(PROGRAM, 0o755)
ARGUMENTY = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-prompts', 'none',
             '--disable-slash-commands', '--system-prompt-snapshot', 'off', '--model', 'claude-opus-5-5', '--setting-sources', '',
             '--settings', '/m/eadmin-core/ustawienia.json', '--tools', 'Read,Grep,Glob,Write,Edit,NotebookEdit,Bash',
             '--permission-mode', 'bypassPermissions', '--strict-mcp-config']
ZMIENNE = {'DISABLE_AUTOUPDATER': '1', 'DANACO_PROFILE': 'pilot/eadmin-core', 'CLAUDE_CONFIG_DIR': '<katalog konfiguracji miejsca>'}


def dane(**zmiany):
    wynik = {'miejsce': 'pilot/eadmin-core', 'program': PROGRAM, 'argumenty': list(ARGUMENTY), 'zmienne': dict(ZMIENNE),
             'jednostka': ['User=admin']}
    wynik.update(zmiany)
    return wynik


def miejsce(**zmiany):
    return m.z_danych(dane(**zmiany), 'pilot/eadmin-core')


def uruchomienie(kod=0, stdout=b'', stderr=b'', wyjatek=None):
    def uruchom(polecenie, **opcje):
        uruchom.wywolania.append((polecenie, opcje))
        if wyjatek:
            raise wyjatek
        return subprocess.CompletedProcess(polecenie, kod, stdout, stderr)
    uruchom.wywolania = []
    return uruchom


class Adapter(unittest.TestCase):
    def test_poprawne_polecenie(self):
        p = miejsce()
        self.assertEqual((p.model, p.katalog), ('claude-opus-5-5', '/m/eadmin-core'))
        self.assertEqual(p.zmienne_biegu(), {'DISABLE_AUTOUPDATER': '1', 'DANACO_PROFILE': 'pilot/eadmin-core'})

    def test_argumenty_trwalej_sesji(self):
        a = miejsce().argumenty_trwalej_sesji()
        self.assertEqual(a[:4], ['-p', '--input-format', 'stream-json', '--output-format'])
        self.assertNotIn('--include-partial-messages', a)
        self.assertEqual(a.count('-p'), 1)
        self.assertEqual(a[a.index('--model') + 1], 'claude-opus-5-5')

    def test_odrzuca_niepoprawne_dane(self):
        przypadki = {
            'nie obiekt': [],
            'program względny': dane(program='claude'),
            'argumenty nie lista': dane(argumenty='x'),
            'zmienne nie słownik': dane(zmienne=[]),
            'nakładka': dane(tryb='nakladka'),
            'instrukcja z miejsca': dane(argumenty=[*ARGUMENTY, '--system-prompt-file', 'x']),
            'sesja z miejsca': dane(argumenty=[*ARGUMENTY, '--resume', 'x']),
            'zmienna do uzupełnienia': dane(zmienne={'INNA': '<cos>'}),
            'brak -p na początku': dane(argumenty=ARGUMENTY[1:]),
            'brak ustawień': dane(argumenty=['-p', '--model', 'x']),
        }
        for nazwa, wejscie in przypadki.items():
            with self.subTest(nazwa), self.assertRaises(m.BladMiejsca):
                m.z_danych(wejscie, 'pilot/eadmin-core')

    def test_bledy_pobrania_maja_czytelny_opis(self):
        przypadki = {
            'kod błędu': (uruchomienie(1, stderr='danaco-code-cli: pilot/eadmin-core: brak konfiguracji złożonej\n'.encode()), 'brak konfiguracji złożonej'),
            'brak polecenia': (uruchomienie(wyjatek=FileNotFoundError()), 'brak polecenia'),
            'przekroczony czas': (uruchomienie(wyjatek=subprocess.TimeoutExpired('x', 20)), 'w ciągu 20 s'),
            'zły json': (uruchomienie(stdout=b'nie json'), 'poprawnym JSON'),
        }
        for nazwa, (u, fragment) in przypadki.items():
            with self.subTest(nazwa), self.assertRaises(m.BladMiejsca) as k:
                m.wczytaj('pilot/eadmin-core', '/usr/local/sbin/danaco-code-cli', u)
            self.assertIn(fragment, str(k.exception))

    def test_wywolanie_bez_wejscia_z_ograniczonym_srodowiskiem(self):
        u = uruchomienie(stdout=json.dumps(dane()).encode())
        m.wczytaj('pilot/eadmin-core', '/usr/local/sbin/danaco-code-cli', u)
        polecenie, opcje = u.wywolania[0]
        self.assertEqual(polecenie, ['/usr/local/sbin/danaco-code-cli', 'command', 'pilot/eadmin-core'])
        self.assertEqual((opcje['stdin'], set(opcje['env'])), (subprocess.DEVNULL, {'PATH', 'LC_ALL'}))


class SilnikZMiejsca(unittest.TestCase):
    def test_wiersz_polecenia(self):
        s = silnik.SilnikClaude('/praca', miejsce=miejsce(), system_prompt_file='/tmp/prompt.txt', resume='sesja-1',
                                dodatkowe_katalogi=['/a', '/b'])
        w = s._zbuduj_wywolanie()
        self.assertEqual(w[:3], [PROGRAM, '-p', '--input-format'])
        self.assertEqual(w[w.index('--settings') + 1], '/m/eadmin-core/ustawienia.json')
        self.assertEqual(w[w.index('--system-prompt-file') + 1], '/tmp/prompt.txt')
        self.assertEqual(w[w.index('--resume') + 1], 'sesja-1')
        self.assertEqual([w[i + 1] for i, a in enumerate(w) if a == '--add-dir'], ['/a', '/b'])
        for flaga in ('--model', '--settings', '--tools', '--permission-mode', '--setting-sources'):
            self.assertEqual(w.count(flaga), 1, flaga)

    def test_bez_instrukcji_i_wznowienia(self):
        w = silnik.SilnikClaude('/praca', miejsce=miejsce())._zbuduj_wywolanie()
        for flaga in ('--system-prompt-file', '--resume', '--add-dir'):
            self.assertNotIn(flaga, w)

    def test_srodowisko_zawiera_zmienne_miejsca_a_konto_ustawia_aplikacja(self):
        with mock.patch.dict(os.environ, {'CLAUDE_CODE_OAUTH_TOKEN': 'odziedziczony', 'DISABLE_AUTOUPDATER': '0'}):
            env = silnik.srodowisko_claude('/profil/konto', None, miejsce().zmienne_biegu())
        self.assertEqual((env['DISABLE_AUTOUPDATER'], env['DANACO_PROFILE']), ('1', 'pilot/eadmin-core'))
        self.assertEqual(env['CLAUDE_CONFIG_DIR'], '/profil/konto')
        self.assertNotIn('CLAUDE_CODE_OAUTH_TOKEN', env)


class RdzenZMiejsca(unittest.TestCase):
    def rdzen(self):
        konfig = types.SimpleNamespace(silnik='claude', plik_promptu='/tmp/prompt.txt', config_dir_claude='/profil/konto',
                                       plik_tokenu_claude=None, limit_kolejki=10, katalog_domyslny='/praca', plik_sesji=None)
        return rdzen.RdzenEAdmin(konfig)

    def test_silnik_dostaje_miejsce_i_zmienne(self):
        r = self.rdzen()
        with mock.patch.object(rdzen.miejsce_code_cli, 'wczytaj', return_value=miejsce()) as wczytaj, \
                mock.patch.object(rdzen.silnik_mod, 'SilnikClaude') as klasa:
            r._utworz_silnik('/praca', resume='sesja-1')
        wczytaj.assert_called_once_with('pilot/eadmin-core')
        opcje = klasa.call_args[1]
        self.assertEqual((opcje['resume'], opcje['system_prompt_file']), ('sesja-1', '/tmp/prompt.txt'))
        self.assertEqual(opcje['miejsce'].model, 'claude-opus-5-5')
        self.assertEqual(opcje['env']['DANACO_PROFILE'], 'pilot/eadmin-core')
        for usuniete in ('program', 'settings_file', 'model'):
            self.assertNotIn(usuniete, opcje)

    def test_niedostepne_miejsce_przerywa_tworzenie_silnika(self):
        r = self.rdzen()
        with mock.patch.object(rdzen.miejsce_code_cli, 'wczytaj', side_effect=m.BladMiejsca('niedostępna')), \
                mock.patch.object(rdzen.silnik_mod, 'SilnikClaude') as klasa:
            with self.assertRaises(m.BladMiejsca):
                r._utworz_silnik('/praca', resume=None)
        klasa.assert_not_called()


if __name__ == '__main__':
    unittest.main()
