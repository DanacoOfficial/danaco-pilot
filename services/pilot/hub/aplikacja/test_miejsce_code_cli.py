# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy adaptera miejsc Code CLI Hub: sprawdzanie wyniku `danaco-code-cli command` (nakładka), scalanie ustawień, błędy pobrania."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import miejsce_code_cli as m  # noqa: E402

TMP = tempfile.TemporaryDirectory()
PROGRAM = os.path.join(TMP.name, 'claude')
USTAWIENIA = os.path.join(TMP.name, 'ustawienia.json')
with open(PROGRAM, 'w', encoding='utf-8') as f:
    f.write('#!/bin/sh\nexit 0\n')
os.chmod(PROGRAM, 0o755)
with open(USTAWIENIA, 'w', encoding='utf-8') as f:
    json.dump({'cleanupPeriodDays': 30, 'autoMemoryEnabled': False, 'permissions': {'allow': ['Read']}}, f)


def dane(**zmiany):
    wynik = {
        'miejsce': 'pilot/hub-czat', 'program': PROGRAM, 'argumenty': [], 'tryb': 'nakladka', 'ustawienia': USTAWIENIA,
        'zmienne': {'DISABLE_AUTOUPDATER': '1', 'DANACO_PROFILE': 'pilot/hub-czat'},
    }
    wynik.update(zmiany)
    return wynik


def uruchomienie(kod=0, stdout=b'', stderr=b'', wyjatek=None):
    def uruchom(polecenie, **opcje):
        uruchom.wywolania.append((polecenie, opcje))
        if wyjatek:
            raise wyjatek
        return subprocess.CompletedProcess(polecenie, kod, stdout, stderr)
    uruchom.wywolania = []
    return uruchom


class SprawdzanieWyniku(unittest.TestCase):
    def test_poprawna_nakladka(self):
        p = m.z_danych(dane(argumenty=['--mcp-config', '/m/mcp.json']), 'pilot/hub-czat')
        self.assertEqual((p.program, p.argumenty, p.plik_ustawien), (PROGRAM, ('--mcp-config', '/m/mcp.json'), USTAWIENIA))
        self.assertEqual(p.zmienne_biegu(), {'DISABLE_AUTOUPDATER': '1', 'DANACO_PROFILE': 'pilot/hub-czat'})

    def test_odrzuca_niepoprawne_dane(self):
        przypadki = {
            'nie obiekt': [],
            'nie nakładka': dane(tryb=None),
            'program względny': dane(program='claude'),
            'argumenty nie lista': dane(argumenty='x'),
            'flaga wybierana przez aplikację': dane(argumenty=['--model', 'x']),
            'druga instrukcja': dane(argumenty=['--append-system-prompt-file', '/m/instrukcja.txt']),
            'ustawienia aplikacji': dane(argumenty=['--settings', 's']),
            'zmienne nie słownik': dane(zmienne=[]),
            'zmienna do uzupełnienia': dane(zmienne={'CLAUDE_CONFIG_DIR': '<katalog>'}),
            'brak pliku ustawień': dane(ustawienia='ustawienia.json'),
        }
        for nazwa, wejscie in przypadki.items():
            with self.subTest(nazwa), self.assertRaises(m.BladMiejsca):
                m.z_danych(wejscie, 'pilot/hub-czat')

    def test_program_niewykonywalny(self):
        with self.assertRaises(m.BladMiejsca) as k:
            m.z_danych(dane(program=os.path.join(TMP.name, 'brak')), 'pilot/hub-czat')
        self.assertIn('nie istnieje', str(k.exception))


class Ustawienia(unittest.TestCase):
    def test_ustawienia_miejsca_i_scalanie_z_pierwszenstwem_aplikacji(self):
        p = m.z_danych(dane(), 'pilot/hub-czat')
        scalone = m.scal_ustawienia(p.ustawienia(), {'autoMemoryEnabled': True, 'permissions': {'deny': ['Bash'], 'allow': ['Grep']}})
        self.assertEqual(scalone['cleanupPeriodDays'], 30)
        self.assertIs(scalone['autoMemoryEnabled'], True)
        self.assertEqual(scalone['permissions'], {'allow': ['Grep'], 'deny': ['Bash']})
        self.assertIs(p.ustawienia()['autoMemoryEnabled'], False)

    def test_nieczytelne_ustawienia_miejsca(self):
        p = m.PolecenieMiejsca('pilot/hub-czat', PROGRAM, (), (), os.path.join(TMP.name, 'brak.json'))
        with self.assertRaises(m.BladMiejsca):
            p.ustawienia()
        plik = os.path.join(TMP.name, 'tablica.json')
        with open(plik, 'w', encoding='utf-8') as f:
            f.write('[]')
        with self.assertRaises(m.BladMiejsca):
            m.PolecenieMiejsca('pilot/hub-czat', PROGRAM, (), (), plik).ustawienia()


class Pobieranie(unittest.TestCase):
    def test_wywolanie_bez_wejscia_z_ograniczonym_srodowiskiem(self):
        u = uruchomienie(stdout=json.dumps(dane()).encode())
        p = m.wczytaj('pilot/hub-czat', '/usr/local/sbin/danaco-code-cli', u)
        polecenie, opcje = u.wywolania[0]
        self.assertEqual(polecenie, ['/usr/local/sbin/danaco-code-cli', 'command', 'pilot/hub-czat'])
        self.assertEqual(opcje['stdin'], subprocess.DEVNULL)
        self.assertEqual(set(opcje['env']), {'PATH', 'LC_ALL'})
        self.assertEqual(p.program, PROGRAM)

    def test_bledy_pobrania_maja_czytelny_opis(self):
        przypadki = {
            'kod błędu': (uruchomienie(1, stderr='danaco-code-cli: pilot/hub-czat: brak konfiguracji złożonej\n'.encode()), 'brak konfiguracji złożonej'),
            'brak polecenia': (uruchomienie(wyjatek=FileNotFoundError()), 'brak polecenia'),
            'przekroczony czas': (uruchomienie(wyjatek=subprocess.TimeoutExpired('x', 20)), 'w ciągu 20 s'),
            'błąd systemu': (uruchomienie(wyjatek=PermissionError(13, 'Permission denied')), 'Permission denied'),
            'zły json': (uruchomienie(stdout=b'nie json'), 'poprawnym JSON'),
        }
        for nazwa, (u, fragment) in przypadki.items():
            with self.subTest(nazwa), self.assertRaises(m.BladMiejsca) as k:
                m.wczytaj('pilot/hub-czat', '/usr/local/sbin/danaco-code-cli', u)
            self.assertIn(fragment, str(k.exception))

    def test_zla_nazwa_miejsca_nie_uruchamia_polecenia(self):
        u = uruchomienie()
        for nazwa in ('hub-czat', '../x/y', 'Pilot/hub-czat', 'a/b/c'):
            with self.subTest(nazwa), self.assertRaises(m.BladMiejsca):
                m.wczytaj(nazwa, '/x', u)
        self.assertEqual(u.wywolania, [])


if __name__ == '__main__':
    unittest.main()


class TestLauncherWspolny(unittest.TestCase):
    """Launcher wspólnego kodu Code CLI: `--check <profil>` zamiast `command`, start `launcher --profile <profil> --`."""

    def test_proba_na_sucho_launchera(self):
        with tempfile.TemporaryDirectory() as katalog:
            launcher = os.path.join(katalog, 'danaco-code-cli-launcher')
            with open(launcher, 'w') as plik:
                plik.write('#!/bin/sh\n')
            os.chmod(launcher, 0o755)
            wywolania = []

            def uruchom(polecenie, **_):
                wywolania.append(polecenie)
                dane = {'result': 'ok', 'profile': 'pilot/hub-czat', 'account': 'danaco-harvey-agent', 'arguments': []}
                return subprocess.CompletedProcess(polecenie, 0, json.dumps(dane).encode(), b'')

            wynik = m.wczytaj('pilot/hub-czat', launcher, uruchom)
        self.assertEqual(wywolania[0], [launcher, '--check', 'pilot/hub-czat'])
        self.assertTrue(wynik.launcher)
        self.assertEqual(wynik.przedrostek, ('--profile', 'pilot/hub-czat', '--'))
        self.assertEqual(wynik.zmienne_biegu(), {})
        self.assertEqual(wynik.ustawienia(), {})
        self.assertEqual(wynik.program_cli, launcher)

    def test_inny_profil_w_probie_to_blad(self):
        dane = {'result': 'ok', 'profile': 'pilot/hub-eadmin', 'account': 'danaco-harvey-agent'}
        with self.assertRaises(m.BladMiejsca):
            m.z_proby_launchera(dane, 'pilot/hub-czat', '/bin/true')
