# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Synchronizacja rozmów czatu Huba między urządzeniami (15.09.2026).

Do tej pory lista rozmów i wątki żyły wyłącznie w localStorage przeglądarki — rozmowa zaczęta na
komputerze nie istniała na telefonie. Ten moduł trzyma kopię po stronie serwera i scala zmiany
z wielu urządzeń jednego Operatora.

Model danych (plik HUB_ROOT/.czat-rozmowy/rozmowy.json, 0600):
  {"wersja": 1, "licznik": N,
   "rozmowy":  {id: {"zm": ms, "zapis": n, "dane": {...rozmowa...}}},
   "nagrobki": {id: {"ts": ms, "zapis": n}}}
- `zm`     — czas zmiany rozmowy nadany przez urządzenie (ms); nowszy wygrywa (per rozmowa),
- `zapis`  — numer zapisu po stronie serwera (monotoniczny); klient pyta „co od numeru N”,
- nagrobek — usunięcie rozmowy (czas usunięcia); nie wskrzesza jej starsza zmiana z innego urządzenia.

API (wymaga zalogowania, trasy w serwer_hub.py):
  GET  /api/czat-live/rozmowy?od=N         → {ok, licznik, rozmowy:[...], nagrobki:[{id, ts}]}
  POST /api/czat-live/rozmowy {od, zmienione:[rozmowa+zm], usuniete:[{id, ts}]} → jak GET (po scaleniu)
Treść rozmów to dane Operatora: zapis atomowy, prawa 0600, kopia poprzedniej wersji co 5 minut,
katalog zablokowany do odczytu dla modelu regułami trybów czatu.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HUB_ROOT = Path(__file__).resolve().parent.parent
KATALOG = Path(os.environ.get('DANACO_CZAT_ROZMOWY_KATALOG', str(HUB_ROOT / '.czat-rozmowy')))
PLIK = KATALOG / 'rozmowy.json'
RE_ID = re.compile(r'^[A-Za-z0-9_\-.]{1,80}$')
LIMIT_ROZMOWY_B = 8 * 1024 * 1024
LIMIT_PLIKU_B = 80 * 1024 * 1024
LIMIT_ROZMOW = 1000
NAGROBEK_DNI = 90
KOPIA_CO_S = 300
_blokada = threading.Lock()
_ostatnia_kopia = [0.0]


def _pusty() -> dict:
    return {'wersja': 1, 'licznik': 0, 'rozmowy': {}, 'nagrobki': {}}


def _wczytaj() -> dict:
    try:
        d = json.loads(PLIK.read_text(encoding='utf-8'))
        if isinstance(d, dict) and isinstance(d.get('rozmowy'), dict) and isinstance(d.get('nagrobki'), dict):
            d.setdefault('licznik', 0)
            return d
    except FileNotFoundError:
        pass
    except (OSError, ValueError) as blad:
        # Uszkodzony plik nie może wyzerować rozmów: odkładamy go i zaczynamy od kopii albo pustego.
        print(f'[CZAT-ROZMOWY] odczyt {PLIK.name}: {type(blad).__name__}', flush=True)
        kopia = PLIK.with_name('rozmowy.json.poprzednia')
        try:
            shutil.copy2(PLIK, PLIK.with_name(f'rozmowy.json.uszkodzona-{int(time.time())}'))
            d = json.loads(kopia.read_text(encoding='utf-8'))
            if isinstance(d, dict) and isinstance(d.get('rozmowy'), dict):
                return d
        except (OSError, ValueError):
            pass
    return _pusty()


def _zapisz(d: dict) -> None:
    KATALOG.mkdir(mode=0o700, parents=True, exist_ok=True)
    tresc = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
    if len(tresc.encode('utf-8')) > LIMIT_PLIKU_B:
        raise ValueError('Łączny rozmiar rozmów przekracza limit serwera.')
    teraz = time.time()
    if PLIK.exists() and teraz - _ostatnia_kopia[0] >= KOPIA_CO_S:
        try:
            shutil.copy2(PLIK, PLIK.with_name('rozmowy.json.poprzednia'))
            os.chmod(PLIK.with_name('rozmowy.json.poprzednia'), 0o600)
            _ostatnia_kopia[0] = teraz
        except OSError:
            pass
    fd, tmp = tempfile.mkstemp(dir=str(KATALOG), prefix='.rozmowy-')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(tresc)
    os.chmod(tmp, 0o600)
    os.replace(tmp, PLIK)


def _nastepny(d: dict) -> int:
    d['licznik'] = int(d.get('licznik') or 0) + 1
    return d['licznik']


def _odpowiedz(d: dict, od: int) -> dict:
    rozmowy = []
    for idr, w in d['rozmowy'].items():
        if int(w.get('zapis') or 0) > od:
            dane = dict(w.get('dane') or {})
            dane['id'] = idr
            dane['zm'] = int(w.get('zm') or 0)
            rozmowy.append(dane)
    nagrobki = [{'id': idr, 'ts': int(w.get('ts') or 0)}
                for idr, w in d['nagrobki'].items() if int(w.get('zapis') or 0) > od]
    return {'ok': True, 'licznik': int(d.get('licznik') or 0), 'rozmowy': rozmowy, 'nagrobki': nagrobki}


def _przytnij_nagrobki(d: dict) -> None:
    granica = (time.time() - NAGROBEK_DNI * 86400) * 1000
    for idr in [i for i, w in d['nagrobki'].items() if int(w.get('ts') or 0) < granica]:
        del d['nagrobki'][idr]


def scal(d: dict, zmienione: list, usuniete: list) -> tuple[int, int, list]:
    """Scalanie zmian jednego urządzenia. Zwraca (przyjęte, pominięte, błędy)."""
    przyjete = pominiete = 0
    bledy = []
    for r in zmienione if isinstance(zmienione, list) else []:
        if not isinstance(r, dict) or not RE_ID.match(str(r.get('id') or '')):
            bledy.append('rozmowa bez poprawnego id')
            continue
        idr = r['id']
        try:
            zm = int(r.get('zm') or 0)
        except (TypeError, ValueError):
            bledy.append(f'{idr}: zm nie jest liczbą')
            continue
        dane = {k: v for k, v in r.items() if k not in ('id', 'zm')}
        if len(json.dumps(dane, ensure_ascii=False).encode('utf-8')) > LIMIT_ROZMOWY_B:
            bledy.append(f'{idr}: rozmowa większa niż {LIMIT_ROZMOWY_B // 1048576} MB')
            continue
        nagrobek = d['nagrobki'].get(idr)
        if nagrobek and int(nagrobek.get('ts') or 0) >= zm:
            pominiete += 1
            continue
        obecna = d['rozmowy'].get(idr)
        if obecna and int(obecna.get('zm') or 0) >= zm:
            pominiete += 1
            continue
        if not obecna and len(d['rozmowy']) >= LIMIT_ROZMOW:
            bledy.append(f'{idr}: osiągnięto limit {LIMIT_ROZMOW} rozmów')
            continue
        d['rozmowy'][idr] = {'zm': zm, 'zapis': _nastepny(d), 'dane': dane}
        d['nagrobki'].pop(idr, None)
        przyjete += 1
    for u in usuniete if isinstance(usuniete, list) else []:
        idr = str((u or {}).get('id') if isinstance(u, dict) else u or '')
        if not RE_ID.match(idr):
            continue
        try:
            ts = int((u.get('ts') if isinstance(u, dict) else 0) or time.time() * 1000)
        except (TypeError, ValueError):
            ts = int(time.time() * 1000)
        obecna = d['rozmowy'].get(idr)
        if obecna and int(obecna.get('zm') or 0) > ts:
            pominiete += 1          # zmiana z innego urządzenia jest nowsza niż usunięcie
            continue
        d['rozmowy'].pop(idr, None)
        stary = d['nagrobki'].get(idr)
        if not stary or int(stary.get('ts') or 0) < ts:
            d['nagrobki'][idr] = {'ts': ts, 'zapis': _nastepny(d)}
        przyjete += 1
    _przytnij_nagrobki(d)
    return przyjete, pominiete, bledy


def _od(handler) -> int:
    try:
        return max(0, int((parse_qs(urlparse(handler.path).query).get('od') or ['0'])[0]))
    except (TypeError, ValueError):
        return 0


def obsluz_get(handler) -> None:
    with _blokada:
        d = _wczytaj()
    handler._json(_odpowiedz(d, _od(handler)))


def obsluz_post(handler, dane: dict) -> None:
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    try:
        od = max(0, int(dane.get('od') or 0))
    except (TypeError, ValueError):
        od = 0
    with _blokada:
        d = _wczytaj()
        przyjete, pominiete, bledy = scal(d, dane.get('zmienione') or [], dane.get('usuniete') or [])
        if przyjete:
            try:
                _zapisz(d)
            except (OSError, ValueError) as blad:
                handler._json({'ok': False, 'blad': f'Zapis rozmów: {blad}'}, 507)
                return
        wynik = _odpowiedz(d, od)
    wynik.update({'przyjete': przyjete, 'pominiete': pominiete, 'bledy': bledy[:20]})
    handler._json(wynik)
