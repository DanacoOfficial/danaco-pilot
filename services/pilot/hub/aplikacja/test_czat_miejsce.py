# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy wiersza polecenia czatu bocznego z miejsca Code CLI pilot/hub-czat (bez uruchamiania Claude)."""
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

_TMP = Path(tempfile.mkdtemp(prefix='danaco-test-czat-miejsce-'))

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hub_czat  # noqa: E402
import miejsce_code_cli  # noqa: E402

PROGRAM = _TMP / 'claude-produkcja'
PROGRAM.write_text('#!/bin/sh\nexit 0\n', encoding='utf-8')
PROGRAM.chmod(0o755)
USTAWIENIA_MIEJSCA = _TMP / 'miejsce-ustawienia.json'
USTAWIENIA_MIEJSCA.write_text(json.dumps({'cleanupPeriodDays': 30, 'autoMemoryEnabled': False,
                                          'permissions': {'allow': ['ToolSearch']}}), encoding='utf-8')
KATALOG_TRYBOW = _TMP / 'pamiec-tryby'
KATALOG_TRYBOW.mkdir()
(KATALOG_TRYBOW / 'sesja.settings.json').write_text(json.dumps({'permissions': {'allow': ['Read'], 'deny': ['Bash']}}), encoding='utf-8')


def miejsce(argumenty=(), zmienne=None):
    return miejsce_code_cli.PolecenieMiejsca(
        'pilot/hub-czat', str(PROGRAM), tuple(argumenty),
        tuple(sorted((zmienne or {'DISABLE_AUTOUPDATER': '1', 'DANACO_PROFILE': 'pilot/hub-czat'}).items())), str(USTAWIENIA_MIEJSCA))


class Handler:
    def __init__(self):
        self.odpowiedzi = []

    def _json(self, obj, code=200):
        self.odpowiedzi.append((code, obj))


class FalszywyProces:
    returncode = 0
    pid = 4242

    def poll(self):
        return 0


class PolecenieCzatu(unittest.TestCase):
    def wymiana(self, m=None, blad=None):
        uruchomienia = []

        def popen(wywolanie, **opcje):
            uruchomienia.append({'wywolanie': list(wywolanie), 'env': opcje['env'],
                                 'ustawienia': json.loads(Path(wywolanie[wywolanie.index('--settings') + 1]).read_text(encoding='utf-8'))})
            return FalszywyProces()

        h = Handler()
        latki = [
            mock.patch.object(hub_czat, '_miejsce_czatu', side_effect=blad) if blad else mock.patch.object(hub_czat, '_miejsce_czatu', return_value=m or miejsce()),
            mock.patch.object(hub_czat, 'KATALOG_TRYBOW', KATALOG_TRYBOW),
            mock.patch.object(hub_czat, 'PODGLAD_NA_ZYWO', False),
            mock.patch.object(hub_czat.subprocess, 'Popen', side_effect=popen),
            mock.patch.object(hub_czat, '_czekaj_na_bieg', return_value=(json.dumps({'result': 'odpowiedź', 'session_id': 's1'}), '')),
            mock.patch.object(hub_czat, '_migawka_pamieci', return_value={}),
            mock.patch.object(hub_czat, '_dopisz_dziennik'),
            mock.patch.object(hub_czat, '_log_biegu'),
            mock.patch.object(hub_czat, '_agenty_konfig', return_value={}),
        ]
        for latka in latki:
            latka.start()
            self.addCleanup(latka.stop)
        hub_czat.obsluz_czat(h, {'wiadomosc': 'Cześć', 'pamiec': 'sesja', 'model': 'sonnet', 'id_biegu': 't1'})
        return h, uruchomienia

    def test_program_zmienne_i_ustawienia_pochodza_z_miejsca(self):
        h, uruchomienia = self.wymiana()
        self.assertEqual(h.odpowiedzi[0][1]['odpowiedz'], 'odpowiedź')
        bieg = uruchomienia[0]
        self.assertEqual(bieg['wywolanie'][:3], [str(PROGRAM), '-p', 'Cześć'])
        self.assertEqual(bieg['env']['DISABLE_AUTOUPDATER'], '1')
        self.assertEqual(bieg['env']['DANACO_PROFILE'], 'pilot/hub-czat')
        ust = bieg['ustawienia']
        self.assertEqual((ust['cleanupPeriodDays'], ust['autoMemoryEnabled']), (30, False))
        self.assertEqual(ust['permissions'], {'allow': ['Read'], 'deny': ['Bash']})
        self.assertFalse(ust['enabledPlugins']['danaco-praca@danaco-local'])

    def test_mcp_z_miejsca_jest_dokladany_a_instrukcje_sklada_hub(self):
        _, uruchomienia = self.wymiana(miejsce(['--mcp-config', '/m/mcp.json']))
        wywolanie = uruchomienia[0]['wywolanie']
        self.assertEqual(wywolanie[wywolanie.index('/m/mcp.json') - 1], '--mcp-config')
        self.assertEqual(sum(1 for a in wywolanie if a.endswith('system-prompt-file')), 1)

    def test_model_jest_wymuszony_mimo_wyboru_okna_czatu(self):
        # Decyzja Operatora 14.10.2026: okno wybrało 'sonnet', do CLI idzie Opus 5.5.
        _, uruchomienia = self.wymiana()
        wywolanie = uruchomienia[0]['wywolanie']
        self.assertEqual(wywolanie.count('--model'), 1)
        self.assertEqual(wywolanie[wywolanie.index('--model') + 1], 'claude-opus-5-5')

    def test_kopia_ustawien_jest_sprzatana_po_biegu(self):
        _, uruchomienia = self.wymiana()
        self.assertFalse(os.path.exists(uruchomienia[0]['wywolanie'][uruchomienia[0]['wywolanie'].index('--settings') + 1]))

    def test_niedostepne_miejsce_zatrzymuje_wymiane_bez_uruchomienia(self):
        h, uruchomienia = self.wymiana(blad=miejsce_code_cli.BladMiejsca('konfiguracja Code CLI miejsca pilot/hub-czat jest niedostępna: brak'))
        self.assertEqual(uruchomienia, [])
        self.assertEqual(h.odpowiedzi[0][0], 500)
        self.assertIn('niedostępna', h.odpowiedzi[0][1]['blad'])

    def test_status_pokazuje_program_z_miejsca(self):
        h = Handler()
        with mock.patch.object(hub_czat, '_miejsce_czatu', return_value=miejsce()), \
                mock.patch.object(hub_czat.subprocess, 'run', return_value=types.SimpleNamespace(stdout='2.1.296 (Claude Code)', stderr='')):
            hub_czat.obsluz_status(h)
        self.assertEqual(h.odpowiedzi[0][1]['program'], str(PROGRAM))
        with mock.patch.object(hub_czat, '_miejsce_czatu', side_effect=miejsce_code_cli.BladMiejsca('brak')):
            hub_czat.obsluz_status(h)
        self.assertFalse(h.odpowiedzi[1][1]['ok'])


if __name__ == '__main__':
    unittest.main()
