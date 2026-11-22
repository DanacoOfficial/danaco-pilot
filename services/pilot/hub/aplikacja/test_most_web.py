#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Testy jednostkowe mostu czat→silnik — strona web (Agent-WEB).

Kontrakt pełny: ../_koordynacja/KONTRAKT-MOST.md (§B handoff, §D strumień SSE,
§E wynik). Trzy powierzchnie pod testem:

  1. hub_czat.obsluz_uruchom_silnik      — POST /api/czat-live/uruchom-silnik
  2. serwer_hub.Handler._serve_most_strumien — GET /api/most/strumien/<job_id>
  3. serwer_hub.Handler._serve_most_wynik    — GET /api/most/wynik/<job_id>

Uruchomienie: python3 test_most_web.py
Bez sieci i bez startu serwera HTTP — wywołania bezpośrednio na
funkcjach/metodach z fałszywym handlerem (protokół _json/_error/wfile,
wzorzec z test_udostepnienia.FalszywyHandler).
"""
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

# Env MUSI być ustawiony PRZED importem serwer_hub/hub_czat (ścieżki skrzynek
# i vault.json są stałymi modułu, czytanymi przy imporcie) — izolowane
# katalogi tymczasowe, żeby test nie dotykał prawdziwej skrzynki mostu ani
# repo._audit.log.
_TMP = Path(tempfile.mkdtemp(prefix='danaco-test-most-'))
_ZLECENIA = _TMP / 'zlecenia'
_WYNIKI = _TMP / 'wyniki'
_STRUMIENIE = _TMP / 'strumienie'
_VAULT = _TMP / 'vault.json'
os.environ['DANACO_MCP_INBOX'] = str(_ZLECENIA)
os.environ['DANACO_MCP_OUTBOX'] = str(_WYNIKI)
os.environ['DANACO_HUB_STRUMIENIE'] = str(_STRUMIENIE)
os.environ['DANACO_VAULT'] = str(_VAULT)

_VAULT.write_text(json.dumps({'cases': [
    {'id': 'case-1', 'folder': 'Kowalski Jan', 'sygnatura': 'I C 123/26'},
]}, ensure_ascii=False), encoding='utf-8')

sys.path.insert(0, str(Path(__file__).parent))
import serwer_hub  # noqa: E402
serwer_hub.LOG_FILE = _TMP / '_audit.log'   # izolacja od repo._audit.log
import hub_czat  # noqa: E402


class FalszywyHandler:
    """Minimalny odpowiednik Handlera serwer_hub (wzorzec: test_udostepnienia)."""

    def __init__(self, path=''):
        self.path = path
        self.odpowiedz = None
        self.kod = None
        self.naglowki = {}

        class _W:
            def __init__(self):
                self.bufor = bytearray()

            def write(self, dane):
                self.bufor.extend(dane)

            def flush(self):
                pass
        self.wfile = _W()

    def _json(self, obj, code=200):
        self.odpowiedz, self.kod = obj, code

    def _error(self, code, msg):
        self.odpowiedz, self.kod = {'error': msg}, code

    def send_response(self, code, msg=None):
        self.kod = code

    def send_header(self, k, v):
        self.naglowki[k] = v

    def end_headers(self):
        pass

    def zdarzenia_sse(self):
        """Parsuje bufor wfile (surowy tekst SSE) na listę (typ, dane_json)."""
        tekst = self.wfile.bufor.decode('utf-8')
        out = []
        for blok in tekst.split('\n\n'):
            if not blok or blok.startswith(':') or blok.startswith('retry:'):
                continue
            typ, dane = None, None
            for linia in blok.split('\n'):
                if linia.startswith('event: '):
                    typ = linia[len('event: '):]
                elif linia.startswith('data: '):
                    dane = linia[len('data: '):]
            if typ is not None:
                out.append((typ, json.loads(dane) if dane else None))
        return out


def _wyczysc(*katalogi):
    for k in katalogi:
        shutil.rmtree(k, ignore_errors=True)


# ─── (a) POST /api/czat-live/uruchom-silnik ────────────────────────────────
class TestUruchomSilnik(unittest.TestCase):
    def setUp(self):
        _wyczysc(_ZLECENIA)

    def _zlecenie_z_pliku(self, job_id):
        pliki = list(_ZLECENIA.glob('*.json'))
        self.assertEqual(len(pliki), 1, f'oczekiwano dokładnie 1 pliku zlecenia, jest {len(pliki)}')
        rec = json.loads(pliki[0].read_text(encoding='utf-8'))
        self.assertEqual(rec['id'], job_id)
        return rec

    def test_biezaca_skladany_poprawny_plik_zlecenia(self):
        h = FalszywyHandler()
        hub_czat.obsluz_uruchom_silnik(h, {
            'id_rozmowy': 'rozmowa-1', 'linia': 'I', 'sprawa': 'biezaca',
            'case_folder': 'case-1',   # id z vault — funkcja podmienia na realny folder
            'zakres': 'wniosek dowodowy',
            'tresc': 'Proszę o analizę pisma przeciwnika.',
        })
        self.assertEqual(h.kod, 200)
        self.assertTrue(h.odpowiedz.get('ok'))
        job_id = h.odpowiedz['job_id']
        self.assertTrue(job_id)
        rec = self._zlecenie_z_pliku(job_id)
        self.assertEqual(rec['status'], 'NOWE')
        self.assertEqual(rec['preset'], 'etap')
        # case_folder/sygnatura pochodzą z vault.json, NIE od klienta wprost
        self.assertEqual(rec['case_folder'], 'Kowalski Jan')
        self.assertEqual(rec['sygnatura'], 'I C 123/26')
        self.assertEqual(rec['parametry']['zrodlo'], 'czat')
        self.assertEqual(rec['parametry']['id_rozmowy'], 'rozmowa-1')
        self.assertEqual(rec['parametry']['linia'], 'I')
        self.assertEqual(rec['parametry']['tresc'],
                         'Proszę o analizę pisma przeciwnika.')
        self.assertEqual(rec['parametry']['zakres'], 'wniosek dowodowy')

    def test_nowa_sprawa_bez_case_folder(self):
        h = FalszywyHandler()
        hub_czat.obsluz_uruchom_silnik(h, {
            'id_rozmowy': 'rozmowa-2', 'linia': 'etap-pierwszy', 'sprawa': 'nowa',
            'zakres': 'nowe zlecenie', 'tresc': 'Proszę założyć sprawę.',
        })
        self.assertTrue(h.odpowiedz.get('ok'))
        rec = self._zlecenie_z_pliku(h.odpowiedz['job_id'])
        self.assertEqual(rec['case_folder'], '')
        self.assertTrue(rec['sygnatura'].startswith('CZAT/'))
        self.assertEqual(rec['parametry']['linia'], 'etap-pierwszy')

    def test_odrzuca_nieznana_linie(self):
        h = FalszywyHandler()
        hub_czat.obsluz_uruchom_silnik(h, {
            'id_rozmowy': 'r', 'linia': 'VI', 'sprawa': 'nowa',
            'zakres': 'x', 'tresc': 'y',
        })
        self.assertFalse(h.odpowiedz.get('ok'))
        self.assertEqual(h.kod, 400)
        self.assertEqual(list(_ZLECENIA.glob('*.json')) if _ZLECENIA.is_dir() else [], [],
                         'żaden plik zlecenia nie mógł powstać przy odrzuconej walidacji')

    def test_odrzuca_pusta_tresc(self):
        h = FalszywyHandler()
        hub_czat.obsluz_uruchom_silnik(h, {
            'id_rozmowy': 'r', 'linia': 'auto', 'sprawa': 'nowa',
            'zakres': 'x', 'tresc': '   ',
        })
        self.assertFalse(h.odpowiedz.get('ok'))
        self.assertEqual(h.kod, 400)

    def test_odrzuca_nieznana_sprawe(self):
        h = FalszywyHandler()
        hub_czat.obsluz_uruchom_silnik(h, {
            'id_rozmowy': 'r', 'linia': 'auto', 'sprawa': 'cos-innego',
            'zakres': 'x', 'tresc': 'y',
        })
        self.assertFalse(h.odpowiedz.get('ok'))
        self.assertEqual(h.kod, 400)

    def test_biezaca_bez_case_folder_400(self):
        h = FalszywyHandler()
        hub_czat.obsluz_uruchom_silnik(h, {
            'id_rozmowy': 'r', 'linia': 'auto', 'sprawa': 'biezaca',
            'zakres': 'x', 'tresc': 'y',
        })
        self.assertFalse(h.odpowiedz.get('ok'))
        self.assertEqual(h.kod, 400)

    def test_biezaca_case_folder_poza_vault_400(self):
        h = FalszywyHandler()
        hub_czat.obsluz_uruchom_silnik(h, {
            'id_rozmowy': 'r', 'linia': 'auto', 'sprawa': 'biezaca',
            'case_folder': 'nie-istnieje-w-vault',
            'zakres': 'x', 'tresc': 'y',
        })
        self.assertFalse(h.odpowiedz.get('ok'))
        self.assertEqual(h.kod, 400)

    def test_brak_id_rozmowy_400(self):
        h = FalszywyHandler()
        hub_czat.obsluz_uruchom_silnik(h, {
            'linia': 'auto', 'sprawa': 'nowa', 'zakres': 'x', 'tresc': 'y',
        })
        self.assertFalse(h.odpowiedz.get('ok'))
        self.assertEqual(h.kod, 400)


# ─── (b) GET /api/most/strumien/<job_id> — tail .jsonl + degradacja ────────
class TestStrumienSSE(unittest.TestCase):
    def setUp(self):
        _wyczysc(_STRUMIENIE, _WYNIKI)
        _STRUMIENIE.mkdir(parents=True, exist_ok=True)
        _WYNIKI.mkdir(parents=True, exist_ok=True)
        # Przyspieszenie pętli SSE na czas testów (zamiast realnych 30 s / 5 min) —
        # monkeypatch atrybutów modułu; oryginały przywracane w tearDown.
        self._orig = (serwer_hub.MOST_SSE_KROK_S, serwer_hub.MOST_SSE_KEEPALIVE_S,
                      serwer_hub.MOST_SSE_LIMIT_START_S,
                      serwer_hub.MOST_SSE_LIMIT_NIEAKTYWNOSCI_S,
                      serwer_hub.MOST_SSE_LIMIT_WYNIK_S)
        serwer_hub.MOST_SSE_KROK_S = 0.02
        serwer_hub.MOST_SSE_KEEPALIVE_S = 1000.0
        serwer_hub.MOST_SSE_LIMIT_START_S = 0.2
        serwer_hub.MOST_SSE_LIMIT_NIEAKTYWNOSCI_S = 0.3
        serwer_hub.MOST_SSE_LIMIT_WYNIK_S = 0.4

    def tearDown(self):
        (serwer_hub.MOST_SSE_KROK_S, serwer_hub.MOST_SSE_KEEPALIVE_S,
         serwer_hub.MOST_SSE_LIMIT_START_S,
         serwer_hub.MOST_SSE_LIMIT_NIEAKTYWNOSCI_S,
         serwer_hub.MOST_SSE_LIMIT_WYNIK_S) = self._orig

    def _napisz_jsonl(self, job_id, zdarzenia):
        p = _STRUMIENIE / f'{job_id}.jsonl'
        with p.open('w', encoding='utf-8') as f:
            for z in zdarzenia:
                f.write(json.dumps(z, ensure_ascii=False) + '\n')
        return p

    def test_tail_od_offsetu_konczy_na_koniec(self):
        job_id = 'job_test_1'
        self._napisz_jsonl(job_id, [
            {'typ': 'init', 't': 'x', 'dane': {}},
            {'typ': 'text', 't': 'x', 'dane': {'fragment': 'a'}},
            {'typ': 'narzedzie', 't': 'x', 'dane': {'nazwa': 'Read'}},
            {'typ': 'koniec', 't': 'x', 'dane': {'ok': True, 'status': 'OK'}},
        ])
        h = FalszywyHandler(path=f'/api/most/strumien/{job_id}?od=1')
        serwer_hub.Handler._serve_most_strumien(h, job_id)
        typy = [t for t, _ in h.zdarzenia_sse()]
        # od=1 → linia 'init' (nr 1) pominięta, reszta wysłana, kończy na 'koniec'
        self.assertEqual(typy, ['text', 'narzedzie', 'koniec'])

    def test_tail_od_zera_wysyla_wszystko(self):
        job_id = 'job_test_1b'
        self._napisz_jsonl(job_id, [
            {'typ': 'init', 't': 'x', 'dane': {}},
            {'typ': 'koniec', 't': 'x', 'dane': {'ok': True, 'status': 'OK'}},
        ])
        h = FalszywyHandler(path=f'/api/most/strumien/{job_id}')
        serwer_hub.Handler._serve_most_strumien(h, job_id)
        typy = [t for t, _ in h.zdarzenia_sse()]
        self.assertEqual(typy, ['init', 'koniec'])

    def test_degradacja_gdy_tylko_wynik(self):
        job_id = 'job_test_2'
        (_WYNIKI / f'{job_id}.json').write_text(json.dumps({
            'id': job_id, 'job_id': job_id, 'status': 'OK',
            'wynik': 'Podsumowanie testowe dla operatora.',
            'pliki': ['/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec/x.pdf'],
        }, ensure_ascii=False), encoding='utf-8')
        h = FalszywyHandler(path=f'/api/most/strumien/{job_id}')
        serwer_hub.Handler._serve_most_strumien(h, job_id)
        zdarzenia = h.zdarzenia_sse()
        self.assertEqual(len(zdarzenia), 1, 'degradacja = dokładnie jedno zdarzenie koniec')
        typ, dane = zdarzenia[0]
        self.assertEqual(typ, 'koniec')
        self.assertTrue(dane['ok'])
        self.assertEqual(dane['status'], 'OK')
        self.assertEqual(dane['wynik'], 'Podsumowanie testowe dla operatora.')
        self.assertEqual(dane['job_id'], job_id)

    def test_brak_strumienia_i_wyniku_konczy_zdarzeniem_bledu(self):
        job_id = 'job_test_3_nieistniejacy'
        h = FalszywyHandler(path=f'/api/most/strumien/{job_id}')
        serwer_hub.Handler._serve_most_strumien(h, job_id)
        zdarzenia = h.zdarzenia_sse()
        self.assertEqual(len(zdarzenia), 1)
        typ, dane = zdarzenia[0]
        self.assertEqual(typ, 'koniec')
        self.assertFalse(dane['ok'])

    def test_wynik_po_opoznieniu_podglad_czeka_nie_bladuje(self):
        # Tryb bez strumienia (obserwator blokujący, flaga OFF): brak .jsonl,
        # a wynik pojawia się DOPIERO po dawnym limicie startu. Podgląd ma
        # poczekać do LIMIT_WYNIK_S i wciągnąć wynik, a NIE zbłądować po 0.2 s.
        import threading
        import time as _time
        serwer_hub.MOST_SSE_LIMIT_START_S = 0.2
        serwer_hub.MOST_SSE_LIMIT_WYNIK_S = 3.0
        job_id = 'job_test_opozniony'
        def _pisz_wynik_z_opoznieniem():
            _time.sleep(0.5)   # > 0.2 (dawny limit), < 3.0 (nowy limit wyniku)
            (_WYNIKI / f'{job_id}.json').write_text(json.dumps({
                'id': job_id, 'job_id': job_id, 'status': 'OK',
                'wynik': 'Procedura zakończona (tryb blokujący).',
            }, ensure_ascii=False), encoding='utf-8')
        watek = threading.Thread(target=_pisz_wynik_z_opoznieniem)
        watek.start()
        h = FalszywyHandler(path=f'/api/most/strumien/{job_id}')
        serwer_hub.Handler._serve_most_strumien(h, job_id)
        watek.join()
        zdarzenia = h.zdarzenia_sse()
        self.assertEqual(len(zdarzenia), 1, 'jedno zdarzenie koniec z wyniku')
        typ, dane = zdarzenia[0]
        self.assertEqual(typ, 'koniec')
        self.assertTrue(dane['ok'], 'podgląd poczekał na wynik zamiast zbłądować po 0.2 s')
        self.assertEqual(dane['wynik'], 'Procedura zakończona (tryb blokujący).')

    def test_job_id_niepoprawny_400(self):
        h = FalszywyHandler(path='/api/most/strumien/..%2F..')
        serwer_hub.Handler._serve_most_strumien(h, '')
        self.assertEqual(h.kod, 400)


# ─── (c) GET /api/most/wynik/<job_id> ──────────────────────────────────────
class TestWynikEndpoint(unittest.TestCase):
    def setUp(self):
        _wyczysc(_WYNIKI)
        _WYNIKI.mkdir(parents=True, exist_ok=True)

    def test_normalizuje_pliki_na_linki_pobierz(self):
        job_id = 'job_test_4'
        (_WYNIKI / f'{job_id}.json').write_text(json.dumps({
            'id': job_id, 'job_id': job_id, 'status': 'OK', 'wynik': 'OK',
            'pliki': ['/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec/pismo.pdf'],
        }, ensure_ascii=False), encoding='utf-8')
        h = FalszywyHandler()
        serwer_hub.Handler._serve_most_wynik(h, job_id)
        self.assertEqual(h.kod, 200)
        pliki = h.odpowiedz['pliki']
        self.assertEqual(len(pliki), 1)
        self.assertEqual(pliki[0]['nazwa'], 'pismo.pdf')
        self.assertTrue(pliki[0]['url'].startswith('/api/czat-live/pobierz?p='))

    def test_404_gdy_brak_wyniku(self):
        h = FalszywyHandler()
        serwer_hub.Handler._serve_most_wynik(h, 'job_nieistnieje')
        self.assertEqual(h.kod, 404)


def tearDownModule():
    shutil.rmtree(_TMP, ignore_errors=True)


if __name__ == '__main__':
    unittest.main(verbosity=2)
