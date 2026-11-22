# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy wiersza polecenia biegu Danaco Pilota z miejsc Code CLI pilot/hub-eadmin i pilot/hub-eadmin-strumien (bez uruchamiania Claude)."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hub_eadmin  # noqa: E402
import miejsce_code_cli  # noqa: E402

_TMP = Path(tempfile.mkdtemp(prefix='danaco-test-eadmin-miejsce-'))
PROGRAM = _TMP / 'claude-produkcja'
PROGRAM.write_text('#!/bin/sh\nexit 0\n', encoding='utf-8')
PROGRAM.chmod(0o755)
USTAWIENIA_MIEJSCA = _TMP / 'miejsce-ustawienia.json'
USTAWIENIA_MIEJSCA.write_text(json.dumps({'cleanupPeriodDays': 30, 'autoMemoryEnabled': False}), encoding='utf-8')
KATALOG_ROBOCZY = _TMP / 'praca'
KATALOG_ROBOCZY.mkdir()


def miejsce(nazwa='pilot/hub-eadmin', argumenty=(), zmienne=None):
    return miejsce_code_cli.PolecenieMiejsca(
        nazwa, str(PROGRAM), tuple(argumenty),
        tuple(sorted((zmienne or {'DISABLE_AUTOUPDATER': '1', 'DANACO_PROFILE': nazwa}).items())), str(USTAWIENIA_MIEJSCA))


HOSTY = {'danaco-system': {'etykieta': 'danaco-system'}, 'danaco-nexus': {'etykieta': 'danaco-nexus', 'dostep': 'danaco-nexus'},
         'komputer-operatora': {'etykieta': 'komputer', 'dostep': ''}}


class Handler:
    def __init__(self):
        self.odpowiedzi = []

    def _json(self, obj, code=200):
        self.odpowiedzi.append((code, obj))


class FalszywyProces:
    returncode = None
    pid = 4243
    stdout = None
    stderr = None

    def poll(self):
        return None


class PolecenieBiegu(unittest.TestCase):
    def start(self, m=None, blad=None):
        uruchomienia = []

        def popen(wywolanie, **opcje):
            ust = Path(wywolanie[wywolanie.index('--settings') + 1])
            uruchomienia.append({'wywolanie': list(wywolanie), 'env': opcje['env'], 'cwd': opcje['cwd'],
                                 'ustawienia': json.loads(ust.read_text(encoding='utf-8'))})
            return FalszywyProces()

        def miejsce_stub(nazwa=hub_eadmin.MIEJSCE_BIEGU):
            if blad:
                raise blad
            return m or miejsce(nazwa)

        latki = [
            mock.patch.object(hub_eadmin, '_miejsce_eadmin', side_effect=miejsce_stub),
            mock.patch.object(hub_eadmin, '_STRUMIEN_WLACZONY', False),
            mock.patch.object(hub_eadmin, '_sciezka_dozwolona', side_effect=lambda s: s),
            mock.patch.object(hub_eadmin, '_tresc_instrukcji', return_value='Instrukcja próbna.'),
            mock.patch.object(hub_eadmin, '_blok_kontraktowy', return_value=''),
            mock.patch.object(hub_eadmin, '_prefiks_tozsamosci', return_value=''),
            mock.patch.object(hub_eadmin, '_blok_srodowiska', return_value='[ŚRODOWISKO]'),
            mock.patch.object(hub_eadmin, '_harness', return_value={}),
            mock.patch.object(hub_eadmin, '_przebuduj_skille_runtime', return_value=None),
            mock.patch.object(hub_eadmin, '_mcp_konfig_biegu', return_value=None),
            mock.patch.object(hub_eadmin, '_przenies_transkrypt_sesji'),
            mock.patch.object(hub_eadmin, '_sprzatnij_stare_biegi'),
            mock.patch.object(hub_eadmin, '_sprzataj_snapshoty'),
            mock.patch.object(hub_eadmin, '_sprzataj_zadania'),
            mock.patch.object(hub_eadmin, '_sprzataj_kopie'),
            mock.patch.object(hub_eadmin, '_utworz_zadanie', return_value=_TMP / 'zadanie.json'),
            mock.patch.object(hub_eadmin, '_czytaj_bieg'),
            mock.patch.object(hub_eadmin.subprocess, 'Popen', side_effect=popen),
            mock.patch.object(hub_eadmin, '_srodowisko_eadmin', wraps=hub_eadmin._srodowisko_eadmin),
        ]
        for latka in latki:
            latka.start()
            self.addCleanup(latka.stop)
        h = Handler()
        hub_eadmin.obsluz_czat(h, {'wiadomosc': 'Cześć', 'id_biegu': 'eb1', 'katalog_roboczy': str(KATALOG_ROBOCZY),
                                   'model': 'sonnet', 'tryb_uprawnien': 'plan'})
        self.addCleanup(lambda: hub_eadmin._BIEGI.pop('eb1', None))
        return h, uruchomienia

    def test_program_zmienne_i_ustawienia_pochodza_z_miejsca(self):
        h, uruchomienia = self.start()
        self.assertTrue(h.odpowiedzi[0][1]['ok'], h.odpowiedzi)
        bieg = uruchomienia[0]
        self.assertEqual(bieg['wywolanie'][:3], [str(PROGRAM), '-p', 'Cześć'])
        self.assertEqual(bieg['env']['DISABLE_AUTOUPDATER'], '1')
        self.assertEqual(bieg['env']['DANACO_PROFILE'], 'pilot/hub-eadmin')
        self.assertEqual((bieg['ustawienia']['cleanupPeriodDays'], bieg['ustawienia']['autoMemoryEnabled']), (30, False))

    def test_model_wymuszony_tryb_uprawnien_z_okna(self):
        # Decyzja Operatora 14.10.2026: okno wybrało 'sonnet', do CLI idzie Opus 5.5.
        _, uruchomienia = self.start()
        wywolanie = uruchomienia[0]['wywolanie']
        self.assertEqual(wywolanie.count('--model'), 1)
        self.assertEqual(wywolanie[wywolanie.index('--model') + 1], 'claude-opus-5-5')
        self.assertEqual(wywolanie[wywolanie.index('--permission-mode') + 1], 'plan')
        self.assertEqual(wywolanie.count('--settings'), 1)

    def test_mcp_z_miejsca_jest_dokladany(self):
        _, uruchomienia = self.start(miejsce(argumenty=['--mcp-config', '/m/mcp.json']))
        wywolanie = uruchomienia[0]['wywolanie']
        self.assertEqual(wywolanie[wywolanie.index('/m/mcp.json') - 1], '--mcp-config')
        self.assertIn('--strict-mcp-config', wywolanie)

    def test_niedostepne_miejsce_zatrzymuje_bieg_bez_uruchomienia(self):
        h, uruchomienia = self.start(blad=miejsce_code_cli.BladMiejsca('konfiguracja Code CLI miejsca pilot/hub-eadmin jest niedostępna: brak'))
        self.assertEqual(uruchomienia, [])
        self.assertEqual(h.odpowiedzi[0][0], 500)
        self.assertIn('niedostępna', h.odpowiedzi[0][1]['blad'])
        self.assertNotIn('eb1', hub_eadmin._BIEGI)

    def test_trwala_sesja_bierze_program_i_ustawienia_z_miejsca_strumienia(self):
        sesje = []

        class FalszywaSesja:
            zyje = True
            proces = FalszywyProces()

            def __init__(self, katalog, **opcje):
                self.opcje = opcje
                self.ustawienia = json.loads(Path(opcje['settings_file']).read_text(encoding='utf-8'))
                sesje.append(self)

            def start(self):
                pass

            def wyslij(self, tekst):
                self.tekst = tekst

        miejsca = []

        def miejsce_stub(nazwa=hub_eadmin.MIEJSCE_BIEGU):
            miejsca.append(nazwa)
            return miejsce(nazwa, argumenty=['--mcp-config', '/m/mcp.json'])

        h = Handler()
        with mock.patch.object(hub_eadmin, '_miejsce_eadmin', side_effect=miejsce_stub), \
                mock.patch.object(hub_eadmin, '_STRUMIEN_WLACZONY', True), \
                mock.patch.object(hub_eadmin._eadmin_strumien, 'SesjaStrumieniowa', FalszywaSesja), \
                mock.patch.object(hub_eadmin, '_sciezka_dozwolona', side_effect=lambda s: s), \
                mock.patch.object(hub_eadmin, '_tresc_instrukcji', return_value='Instrukcja próbna.'), \
                mock.patch.object(hub_eadmin, '_blok_kontraktowy', return_value=''), \
                mock.patch.object(hub_eadmin, '_prefiks_tozsamosci', return_value=''), \
                mock.patch.object(hub_eadmin, '_blok_srodowiska', return_value='[ŚRODOWISKO]'), \
                mock.patch.object(hub_eadmin, '_harness', return_value={}), \
                mock.patch.object(hub_eadmin, '_przebuduj_skille_runtime', return_value=None), \
                mock.patch.object(hub_eadmin, '_mcp_konfig_biegu', return_value=None), \
                mock.patch.object(hub_eadmin, '_przenies_transkrypt_sesji'), \
                mock.patch.object(hub_eadmin, '_sprzatnij_stare_biegi'), mock.patch.object(hub_eadmin, '_sprzatnij_stare_sesje'), \
                mock.patch.object(hub_eadmin, '_sprzataj_snapshoty'), mock.patch.object(hub_eadmin, '_sprzataj_zadania'), \
                mock.patch.object(hub_eadmin, '_sprzataj_kopie'), \
                mock.patch.object(hub_eadmin, '_utworz_zadanie', return_value=_TMP / 'zadanie.json'), \
                mock.patch.object(hub_eadmin, '_czytaj_ture_strumien'):
            hub_eadmin.obsluz_czat(h, {'wiadomosc': 'Cześć', 'id_biegu': 'eb2', 'id_rozmowy': 'rozmowa-1',
                                       'katalog_roboczy': str(KATALOG_ROBOCZY)})
        self.addCleanup(lambda: hub_eadmin._BIEGI.pop('eb2', None))
        self.addCleanup(lambda: hub_eadmin._SESJE_STRUMIENIOWE.pop('rozmowa-1', None))
        self.assertTrue(h.odpowiedzi[0][1]['ok'], h.odpowiedzi)
        self.assertEqual(miejsca, [hub_eadmin.MIEJSCE_STRUMIENIA])
        opcje = sesje[0].opcje
        self.assertEqual(opcje['program'], str(PROGRAM))
        self.assertIn('--mcp-config', opcje['dodatkowe_argumenty'])
        self.assertEqual(opcje['env']['DANACO_PROFILE'], hub_eadmin.MIEJSCE_STRUMIENIA)
        self.assertEqual(sesje[0].ustawienia['cleanupPeriodDays'], 30)

    def test_status_pokazuje_program_z_miejsca(self):
        h = Handler()
        with mock.patch.object(hub_eadmin, '_miejsce_eadmin', return_value=miejsce()), \
                mock.patch.object(hub_eadmin, '_sprzatnij_stare_biegi'), \
                mock.patch.object(hub_eadmin, '_zgodnosc_cli', return_value={'ok': True}), \
                mock.patch.object(hub_eadmin, '_hosty_konfig', return_value=HOSTY), mock.patch.object(hub_eadmin, '_test_ssh', return_value=(True, 'ok')), \
                mock.patch.object(hub_eadmin.subprocess, 'run') as uruchom:
            uruchom.return_value = mock.Mock(returncode=0, stdout='2.1.296 (Claude Code)', stderr='')
            hub_eadmin.obsluz_status(h)
        self.assertEqual(uruchom.call_args_list[0][0][0][0], str(PROGRAM))
        self.assertEqual(h.odpowiedzi[0][1]['claude']['program'], str(PROGRAM))

    def test_status_bez_miejsca_podaje_przyczyne(self):
        h = Handler()
        with mock.patch.object(hub_eadmin, '_miejsce_eadmin', side_effect=miejsce_code_cli.BladMiejsca('brak konfiguracji')), \
                mock.patch.object(hub_eadmin, '_sprzatnij_stare_biegi'), mock.patch.object(hub_eadmin, '_hosty_konfig', return_value=HOSTY), mock.patch.object(hub_eadmin, '_test_ssh', return_value=(True, 'ok')):
            hub_eadmin.obsluz_status(h)
        self.assertEqual((h.odpowiedzi[0][1]['claude']['ok'], h.odpowiedzi[0][1]['claude']['blad']), (False, 'brak konfiguracji'))


class TestBlokSrodowiskaProgramy(unittest.TestCase):
    def test_programy_wskazane_przez_mcp_danaco_programy(self):
        blok = hub_eadmin._blok_srodowiska(str(KATALOG_ROBOCZY), {'zapis': False, 'powloka': True, 'serwery_ssh': False}, [])
        self.assertIn('MCP `danaco-programy`', blok)
        self.assertIn('WYŁĄCZNIE na danaco-nexus', blok)
        self.assertNotIn('arsenal-serwera', blok)
        self.assertNotIn('ffmpeg/ffprobe', blok)


if __name__ == '__main__':
    unittest.main()
