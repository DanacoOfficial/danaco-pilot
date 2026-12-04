#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — udostępnianie katalogu Operatora modelom czatu.

Operator wybiera katalog ZE SWOJEGO komputera (File System Access API
w przeglądarce; front: czat-udostepnienia.js), a przeglądarka mirroruje
jego zawartość na serwer Hub. Model (Harvey — hub_czat.py, Danaco Pilot
— hub_eadmin.py) dostaje do mirrora dostęp w trybie RO albo RW:
  RO — tylko odczyt: brak reguł zapisu w permissions ORAZ chmod a-w
       rekurencyjnie na mirrorze (dwie niezależne warstwy),
  RW — odczyt i zapis: reguły allow Write/Edit/NotebookEdit na poddrzewie
       mirrora; zmiany modelu wracają na komputer Operatora synchronizacją
       zwrotną (manifest + pobranie różnic przez front).

Przestrzeń udostępnień (DANACO_HUB_UDOSTEPNIENIA, domyślnie
/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/udostepnione):
  <korzeń>/<typ-czatu>/<id-rozmowy>/<nazwa-katalogu>/…   — mirror plików
  <korzeń>/<typ-czatu>/<id-rozmowy>/_udostepnienie.json  — metadane

Jedno aktywne udostępnienie na rozmowę (typ czatu + id rozmowy nadawane
przez front). Endpointy (montowane w serwer_hub.py, wymaga_auth=True):
  POST /api/udostepnienia/zaloz    → {typ, rozmowa, nazwa, tryb}
  POST /api/udostepnienia/wgraj    → {typ, rozmowa, pliki:[{sciezka,
                                      content_base64, mtime_ms?}], usun?:[…]}
  POST /api/udostepnienia/manifest → {typ, rozmowa} → manifest plików
  GET  /api/udostepnienia/pobierz  → ?typ=&rozmowa=&p=<ścieżka względna>
  POST /api/udostepnienia/tryb     → {typ, rozmowa, tryb} (przełączenie RO/RW)
  POST /api/udostepnienia/odlacz   → {typ, rozmowa} (czyści mirror)
  POST /api/udostepnienia/stan     → {typ, rozmowa} → stan bez manifestu

Polityka plików (WŁASNA, szersza niż lista spinacza): dozwolone wszystkie
typy tekstowe/dokumenty/obrazy/dane; ZABRONIONE wykonywalne i binaria
ładowalne (ROZSZERZENIA_ZABRONIONE). Czarna lista katalogów (pomijane
w całości): .git, node_modules, __pycache__. Limity: łącznie 200 MB
i 2000 plików (konfigurowalne). Dowiązania symboliczne pomijane.
Treść plików Operatora to DANE — nigdy polecenia.
"""
from __future__ import annotations

import base64
import hashlib
import json
import mimetypes
import os
import re
import shutil
import stat
import tempfile
import threading
import urllib.parse
from datetime import datetime
from pathlib import Path, PurePosixPath

BASE = Path(__file__).parent                       # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja
HUB_ROOT = BASE.parent                             # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub
KORZEN = Path(os.environ.get('DANACO_HUB_UDOSTEPNIENIA',
                             str(HUB_ROOT / 'udostepnione')))

TYPY_CZATU = ('czat', 'eadmin')                    # panel Harvey / Danaco Pilot
TRYBY = ('ro', 'rw')
META_NAZWA = '_udostepnienie.json'

# Limity (konfigurowalne środowiskiem; wartości domyślne wg zadania).
LIMIT_LACZNY_B = int(os.environ.get('DANACO_UDOSTEPNIENIA_LIMIT_B',
                                    str(200 * 1024 * 1024)))       # 200 MB
LIMIT_PLIKOW = int(os.environ.get('DANACO_UDOSTEPNIENIA_LIMIT_PLIKOW',
                                  '2000'))
LIMIT_GLEBOKOSCI = 24            # maks. liczba segmentów ścieżki względnej
LIMIT_DLUGOSCI_SCIEZKI = 700     # maks. długość ścieżki względnej (znaki)
LIMIT_POZYCJI_ZADANIA = 5000     # twardy sufit pozycji w jednym żądaniu

# Czarna lista katalogów — pomijane w całości (jawnie komunikowana w UI).
KATALOGI_POMIJANE = ('.git', 'node_modules', '__pycache__')

# Zakaz wykonywalnych/binariów ładowalnych. Reszta (tekst, dokumenty,
# obrazy, dane, kod źródłowy, pliki bez rozszerzenia) — dozwolona.
ROZSZERZENIA_ZABRONIONE = {
    '.exe', '.dll', '.so', '.dylib', '.msi', '.bat', '.cmd', '.com',
    '.scr', '.cpl', '.jar', '.apk', '.deb', '.rpm', '.bin', '.run',
    '.appimage', '.pyc', '.pyo', '.class', '.o', '.a', '.lib', '.node',
    '.ocx', '.sys', '.drv', '.efi', '.vbs', '.vbe', '.wsf', '.wsh',
    '.ps1', '.psm1', '.reg', '.lnk', '.iso', '.img', '.vhd', '.vhdx',
}

# Znaki zabronione w segmencie ścieżki (poza separatorem): sterujące
# oraz zestaw niedozwolony na Windows — mirror ma wracać na komputer
# Operatora bez niespodzianek.
_SEGMENT_ZLY = re.compile(r'[\x00-\x1f<>:"|?*]')

_blokada = threading.Lock()

# Pamięć podręczna skrótów: (ścieżka, rozmiar, mtime_ns) → sha256 hex.
_SKROTY: dict[tuple, str] = {}
_SKROTY_LIMIT = 8192


# ── narzędzia wewnętrzne ─────────────────────────────────────────────────────

def _czysty_id(wartosc) -> str:
    """Identyfikator rozmowy — jak _czysty_id w hub_eadmin.py."""
    return re.sub(r'[^A-Za-z0-9_\-.]', '', str(wartosc or ''))[:80]


def _sanityzuj_nazwe(nazwa) -> str:
    """Nazwa katalogu udostępnienia — czysty basename (wzór hub_czat)."""
    nazwa = os.path.basename(str(nazwa or '').replace('\\', '/')).strip()
    nazwa = re.sub(r'[^0-9A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ ._\-()+]+', '_', nazwa)
    nazwa = nazwa.strip(' .')
    return nazwa[:120] or 'katalog'


def bezpieczna_wzgledna(surowa) -> str | None:
    """Waliduje ścieżkę WZGLĘDNĄ z przeglądarki. Zwraca znormalizowaną
    ścieżkę POSIX albo None (odrzucenie). Zakazane: ścieżki absolutne,
    '..' i '.', segmenty puste/za długie/ze znakami sterującymi,
    nadmierna głębokość. Ukośniki wsteczne normalizowane do '/'."""
    tekst = str(surowa or '').replace('\\', '/').strip()
    if not tekst or len(tekst) > LIMIT_DLUGOSCI_SCIEZKI:
        return None
    if tekst.startswith('/') or re.match(r'^[A-Za-z]:', tekst):
        return None
    czysta = PurePosixPath(tekst)
    segmenty = czysta.parts
    if not segmenty or len(segmenty) > LIMIT_GLEBOKOSCI:
        return None
    for seg in segmenty:
        if seg in ('.', '..') or not seg.strip() or len(seg) > 160:
            return None
        if _SEGMENT_ZLY.search(seg) or seg.endswith((' ', '.')):
            return None
    return str(czysta)


def sciezka_pomijana(wzgledna: str) -> bool:
    """Czy ścieżka wchodzi w katalog z czarnej listy (dowolny segment)."""
    return any(seg in KATALOGI_POMIJANE
               for seg in PurePosixPath(wzgledna).parts)


def rozszerzenie_zabronione(wzgledna: str) -> bool:
    return PurePosixPath(wzgledna).suffix.lower() in ROZSZERZENIA_ZABRONIONE


def _katalog_rozmowy(typ: str, rozmowa: str) -> Path:
    return KORZEN / typ / rozmowa


def _meta_plik(typ: str, rozmowa: str) -> Path:
    return _katalog_rozmowy(typ, rozmowa) / META_NAZWA


def _meta_wczytaj(typ: str, rozmowa: str) -> dict | None:
    try:
        meta = json.loads(_meta_plik(typ, rozmowa).read_text(encoding='utf-8'))
        return meta if isinstance(meta, dict) and meta.get('nazwa') else None
    except (OSError, ValueError):
        return None


def _meta_zapisz(typ: str, rozmowa: str, meta: dict) -> None:
    plik = _meta_plik(typ, rozmowa)
    plik.parent.mkdir(parents=True, exist_ok=True)
    tmp = plik.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(meta, ensure_ascii=False, indent=1),
                   encoding='utf-8')
    os.replace(tmp, plik)


def _katalog_mirrora(typ: str, rozmowa: str, meta: dict) -> Path:
    return _katalog_rozmowy(typ, rozmowa) / meta['nazwa']


def _wejscie(dane: dict) -> tuple[str, str] | None:
    """Wspólna walidacja pól {typ, rozmowa}; None = odrzucone."""
    typ = str(dane.get('typ') or '').strip().lower()
    rozmowa = _czysty_id(dane.get('rozmowa'))
    if typ not in TYPY_CZATU or not rozmowa:
        return None
    return typ, rozmowa


def _zastosuj_tryb_plikom(katalog: Path, tryb: str) -> None:
    """Egzekwowanie RO warstwą systemu plików: chmod a-w rekurencyjnie
    (katalogi 0555, pliki 0444). RW przywraca 0755/0644. Mirror należy
    do procesu Hub; przed zapisem paczki backend sam przywraca zapis."""
    if not katalog.is_dir():
        return
    tryb_kat = 0o555 if tryb == 'ro' else 0o755
    tryb_plk = 0o444 if tryb == 'ro' else 0o644
    # od dołu (pliki najpierw) — przy RO ostatni traci zapis katalog górny
    for sciezka, katalogi, pliki in os.walk(katalog, topdown=False,
                                            followlinks=False):
        for p in pliki:
            try:
                os.chmod(os.path.join(sciezka, p), tryb_plk)
            except OSError:
                pass
        try:
            os.chmod(sciezka, tryb_kat)
        except OSError:
            pass


def _skrot_pliku(plik: Path, st: os.stat_result) -> str:
    klucz = (str(plik), st.st_size, st.st_mtime_ns)
    with _blokada:
        gotowy = _SKROTY.get(klucz)
    if gotowy:
        return gotowy
    h = hashlib.sha256()
    with open(plik, 'rb') as f:
        for blok in iter(lambda: f.read(1 << 20), b''):
            h.update(blok)
    skrot = h.hexdigest()
    with _blokada:
        if len(_SKROTY) >= _SKROTY_LIMIT:
            _SKROTY.clear()
        _SKROTY[klucz] = skrot
    return skrot


def zbuduj_manifest(katalog: Path) -> list[dict]:
    """Manifest mirrora: [{sciezka, rozmiar, mtime_ms, skrot}]. Dowiązania
    symboliczne i wpisy z czarnej listy pomijane (obrona w głąb — model
    w RW mógł utworzyć dowolne wpisy)."""
    pozycje: list[dict] = []
    if not katalog.is_dir():
        return pozycje
    for sciezka, katalogi, pliki in os.walk(katalog, followlinks=False):
        katalogi[:] = [k for k in katalogi
                       if k not in KATALOGI_POMIJANE
                       and not os.path.islink(os.path.join(sciezka, k))]
        for nazwa in pliki:
            pelna = Path(sciezka) / nazwa
            if pelna.is_symlink():
                continue
            try:
                st = pelna.stat()
            except OSError:
                continue
            if not stat.S_ISREG(st.st_mode):
                continue
            wzgledna = pelna.relative_to(katalog).as_posix()
            pozycje.append({'sciezka': wzgledna,
                            'rozmiar': st.st_size,
                            'mtime_ms': int(st.st_mtime * 1000),
                            'skrot': _skrot_pliku(pelna, st)})
    pozycje.sort(key=lambda p: p['sciezka'])
    return pozycje


def _przelicz_meta(typ: str, rozmowa: str, meta: dict) -> dict:
    """Aktualizuje liczniki plików/bajtów w metadanych (stan z dysku)."""
    katalog = _katalog_mirrora(typ, rozmowa, meta)
    pliki, bajty = 0, 0
    for sciezka, katalogi, nazwy in os.walk(katalog, followlinks=False):
        for n in nazwy:
            p = Path(sciezka) / n
            try:
                if p.is_symlink() or not p.is_file():
                    continue
                bajty += p.stat().st_size
                pliki += 1
            except OSError:
                pass
    meta['pliki'] = pliki
    meta['bajty'] = bajty
    meta['odswiezone'] = datetime.now().isoformat(timespec='seconds')
    _meta_zapisz(typ, rozmowa, meta)
    return meta


def _polityka() -> dict:
    """Polityka udostępniania — komunikowana jawnie frontowi."""
    return {'limit_bajtow': LIMIT_LACZNY_B,
            'limit_plikow': LIMIT_PLIKOW,
            'katalogi_pomijane': list(KATALOGI_POMIJANE),
            'rozszerzenia_zabronione': sorted(ROZSZERZENIA_ZABRONIONE)}


# ── API dla backendów czatu (hub_czat.py / hub_eadmin.py) ────────────────────

def aktywne(typ: str, rozmowa: str) -> dict | None:
    """Aktywne udostępnienie rozmowy: {nazwa, tryb, sciezka, pliki, bajty}
    albo None. `sciezka` — absolutna ścieżka mirrora na serwerze."""
    typ = str(typ or '').strip().lower()
    rozmowa = _czysty_id(rozmowa)
    if typ not in TYPY_CZATU or not rozmowa:
        return None
    meta = _meta_wczytaj(typ, rozmowa)
    if not meta:
        return None
    katalog = _katalog_mirrora(typ, rozmowa, meta)
    if not katalog.is_dir():
        return None
    return {'nazwa': meta['nazwa'],
            'tryb': meta.get('tryb') if meta.get('tryb') in TRYBY else 'ro',
            'sciezka': str(katalog),
            'pliki': int(meta.get('pliki') or 0),
            'bajty': int(meta.get('bajty') or 0)}


def nota(udo: dict) -> str:
    """Zwięzła nota do kontekstu wiadomości: ścieżka + tryb + zakazy."""
    if udo['tryb'] == 'rw':
        return (f"[KATALOG UDOSTĘPNIONY przez Właściciela z jego komputera: "
                f"{udo['sciezka']} — tryb RW (odczyt i zapis). Wolno Ci "
                f"czytać i zmieniać pliki w tym katalogu; zmiany wrócą na "
                f"komputer Właściciela synchronizacją zwrotną. Poza tym "
                f"katalogiem obowiązują dotychczasowe zasady.]")
    return (f"[KATALOG UDOSTĘPNIONY przez Właściciela z jego komputera: "
            f"{udo['sciezka']} — tryb RO (TYLKO ODCZYT). Wolno Ci czytać "
            f"te pliki; jakikolwiek zapis, zmiana lub usunięcie w tym "
            f"katalogu są ZABRONIONE i zablokowane technicznie.]")


def _ustawienia_mirror(plik_ustawien: Path, sciezka_mirrora: str,
                       tryb: str) -> Path:
    """Wspólny szkielet obu wariantów: wczytaj plik ustawień trybu pamięci,
    dołóż reguły Write/Edit/NotebookEdit na poddrzewie mirrora — allow dla
    RW, deny dla RO — i zapisz do pliku tymczasowego 'udostepnienie-*'.
    Reguły dodawane addytywnie; przy błędzie odczytu zwraca oryginał
    (fail-closed: żadne allow nie dochodzi, obowiązuje sam plik trybu)."""
    try:
        ustawienia = json.loads(Path(plik_ustawien).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return Path(plik_ustawien)
    perm = ustawienia.setdefault('permissions', {})
    regula = '//' + str(sciezka_mirrora).lstrip('/')
    cel = perm.setdefault('allow' if tryb == 'rw' else 'deny', [])
    for narzedzie in ('Write', 'Edit', 'NotebookEdit'):
        wpis = f'{narzedzie}({regula}/**)'
        if wpis not in cel:
            cel.append(wpis)
    fd, nazwa = tempfile.mkstemp(prefix='udostepnienie-',
                                 suffix='.settings.json')
    with os.fdopen(fd, 'w', encoding='utf-8') as plik:
        json.dump(ustawienia, plik, ensure_ascii=False, indent=1)
    return Path(nazwa)


def ustawienia_z_zapisem(plik_ustawien: Path, sciezka_mirrora: str) -> Path:
    """Dla trybu RW: plik ustawień trybu pamięci rozszerzony o reguły
    allow Write/Edit/NotebookEdit na poddrzewie mirrora (plik tymczasowy).
    UWAGA: w trybach z blankietowym deny Write/Edit (incognito, sesja)
    deny pozostaje nadrzędne — zapis modelu nie będzie możliwy; reguły
    dodajemy addytywnie, NIE osłabiając żadnego deny."""
    return _ustawienia_mirror(plik_ustawien, sciezka_mirrora, 'rw')


def ustawienia_z_odczytem(plik_ustawien: Path, sciezka_mirrora: str) -> Path:
    """I1 — dla trybu RO: plik ustawień trybu rozszerzony o JAWNY deny
    Write/Edit/NotebookEdit na poddrzewie mirrora (plik tymczasowy). Reguła
    deny wygrywa z każdym allow trybu pamięci (także szerokim allow Write
    trybu system/rozszerzony), więc model NIE zapisze w mirrorze niezależnie
    od trybu. Obrona w głąb obok chmod a-w — symetria z Danaco Pilotem
    (hub_eadmin._zbuduj_ustawienia, gałąź udost.tryb == 'ro')."""
    return _ustawienia_mirror(plik_ustawien, sciezka_mirrora, 'ro')


# ── endpointy ────────────────────────────────────────────────────────────────

def obsluz_zaloz(handler, dane: dict) -> None:
    """POST /api/udostepnienia/zaloz — {typ, rozmowa, nazwa, tryb}.
    Zakłada (albo zastępuje) udostępnienie rozmowy: czyści poprzedni
    mirror i tworzy pusty; pliki wpływają paczkami przez /wgraj."""
    wejscie = _wejscie(dane)
    if not wejscie:
        handler._json({'ok': False,
                       'blad': 'Niepoprawny typ czatu albo id rozmowy.'}, 400)
        return
    typ, rozmowa = wejscie
    nazwa = _sanityzuj_nazwe(dane.get('nazwa'))
    tryb = str(dane.get('tryb') or '').strip().lower()
    if tryb not in TRYBY:
        handler._json({'ok': False,
                       'blad': f'Tryb musi być jednym z: {", ".join(TRYBY)}.'},
                      400)
        return
    katalog_rozmowy = _katalog_rozmowy(typ, rozmowa)
    with _blokada:
        try:
            if katalog_rozmowy.is_dir():
                _zastosuj_tryb_plikom(katalog_rozmowy, 'rw')
                shutil.rmtree(katalog_rozmowy)
            (katalog_rozmowy / nazwa).mkdir(parents=True, exist_ok=True)
        except OSError as blad:
            handler._json({'ok': False,
                           'blad': f'Założenie udostępnienia: {blad}'}, 500)
            return
        meta = {'nazwa': nazwa, 'tryb': tryb, 'pliki': 0, 'bajty': 0,
                'zalozone': datetime.now().isoformat(timespec='seconds')}
        try:
            _meta_zapisz(typ, rozmowa, meta)
        except OSError as blad:
            handler._json({'ok': False, 'blad': f'Metadane: {blad}'}, 500)
            return
    handler._json({'ok': True, 'nazwa': nazwa, 'tryb': tryb,
                   'sciezka': str(katalog_rozmowy / nazwa),
                   'polityka': _polityka()})


def obsluz_wgraj(handler, dane: dict) -> None:
    """POST /api/udostepnienia/wgraj — paczka plików {typ, rozmowa,
    pliki:[{sciezka, content_base64, mtime_ms?}], usun?:[ścieżki]}.
    Zachowuje strukturę podkatalogów; egzekwuje sanityzację ścieżek,
    politykę rozszerzeń, czarną listę i limity łączne. Pliki zapisuje
    BACKEND (proces Hub), nie model."""
    wejscie = _wejscie(dane)
    if not wejscie:
        handler._json({'ok': False,
                       'blad': 'Niepoprawny typ czatu albo id rozmowy.'}, 400)
        return
    typ, rozmowa = wejscie
    meta = _meta_wczytaj(typ, rozmowa)
    if not meta:
        handler._json({'ok': False,
                       'blad': 'Brak aktywnego udostępnienia tej rozmowy.'},
                      404)
        return
    pliki_we = dane.get('pliki') or []
    usun_we = dane.get('usun') or []
    if not isinstance(pliki_we, list) or not isinstance(usun_we, list):
        handler._json({'ok': False, 'blad': 'Pola pliki/usun muszą być '
                                            'listami.'}, 400)
        return
    katalog = _katalog_mirrora(typ, rozmowa, meta)
    katalog_rz = os.path.realpath(katalog)

    with _blokada:
        # mirror RO → przywróć zapis na czas operacji backendu
        if meta.get('tryb') == 'ro':
            _zastosuj_tryb_plikom(katalog, 'rw')

        usuniete = 0
        for surowa in usun_we[:LIMIT_POZYCJI_ZADANIA]:
            wzgledna = bezpieczna_wzgledna(surowa)
            if not wzgledna:
                continue
            cel = katalog / PurePosixPath(wzgledna)
            try:
                if (os.path.realpath(cel).startswith(katalog_rz + os.sep)
                        and cel.is_file() and not cel.is_symlink()):
                    cel.unlink()
                    usuniete += 1
                    rodzic = cel.parent
                    while rodzic != katalog and not any(rodzic.iterdir()):
                        rodzic.rmdir()
                        rodzic = rodzic.parent
            except OSError:
                pass

        meta = _przelicz_meta(typ, rozmowa, meta)
        pliki_teraz, bajty_teraz = meta['pliki'], meta['bajty']
        zapisane, odrzucone = 0, []
        for wpis in pliki_we[:LIMIT_POZYCJI_ZADANIA]:
            if not isinstance(wpis, dict):
                continue
            surowa = wpis.get('sciezka')
            wzgledna = bezpieczna_wzgledna(surowa)
            if not wzgledna:
                odrzucone.append({'sciezka': str(surowa)[:200],
                                  'powod': 'niepoprawna ścieżka względna'})
                continue
            if sciezka_pomijana(wzgledna):
                odrzucone.append({'sciezka': wzgledna,
                                  'powod': 'katalog z czarnej listy '
                                           '(.git/node_modules/__pycache__)'})
                continue
            if rozszerzenie_zabronione(wzgledna):
                odrzucone.append({'sciezka': wzgledna,
                                  'powod': 'rozszerzenie zabronione '
                                           '(plik wykonywalny)'})
                continue
            surowe_b64 = str(wpis.get('content_base64') or '')
            # limit sprawdzany PRZED dekodowaniem (b64 ≈ 4/3 rozmiaru)
            if bajty_teraz + len(surowe_b64) * 3 // 4 > LIMIT_LACZNY_B:
                odrzucone.append({'sciezka': wzgledna,
                                  'powod': f'przekroczony limit łączny '
                                           f'{LIMIT_LACZNY_B // (1024*1024)}'
                                           f' MB'})
                continue
            try:
                tresc = base64.b64decode(surowe_b64, validate=True)
            except (ValueError, TypeError):
                odrzucone.append({'sciezka': wzgledna,
                                  'powod': 'niepoprawne content_base64'})
                continue
            cel = katalog / PurePosixPath(wzgledna)
            istnieje = cel.is_file()
            if not istnieje and pliki_teraz >= LIMIT_PLIKOW:
                odrzucone.append({'sciezka': wzgledna,
                                  'powod': f'przekroczony limit '
                                           f'{LIMIT_PLIKOW} plików'})
                continue
            try:
                # D1: granica realpath PRZED mkdir — symlink podłożony
                # w mirrorze RW nie może wyprowadzić tworzenia katalogów
                # poza mirror (realpath rozwiązuje istniejący prefiks
                # ścieżki, brakujące segmenty dokleja leksykalnie)
                rodzic_rz = os.path.realpath(cel.parent)
                if (rodzic_rz != katalog_rz
                        and not rodzic_rz.startswith(
                            katalog_rz.rstrip(os.sep) + os.sep)):
                    odrzucone.append({'sciezka': wzgledna,
                                      'powod': 'ścieżka poza katalogiem '
                                               'udostępnienia'})
                    continue
                cel.parent.mkdir(parents=True, exist_ok=True)
                # obrona w głąb: cel po kanonizacji musi zostać w mirrorze
                # (powtórka po mkdir domyka wyścig symlinkowy)
                if not os.path.realpath(cel.parent).startswith(
                        katalog_rz.rstrip(os.sep) + os.sep) \
                        and os.path.realpath(cel.parent) != katalog_rz:
                    odrzucone.append({'sciezka': wzgledna,
                                      'powod': 'ścieżka poza mirrorem'})
                    continue
                if cel.is_symlink():
                    odrzucone.append({'sciezka': wzgledna,
                                      'powod': 'dowiązanie symboliczne'})
                    continue
                cel.write_bytes(tresc)
                mtime_ms = wpis.get('mtime_ms')
                if isinstance(mtime_ms, (int, float)) and mtime_ms > 0:
                    os.utime(cel, (mtime_ms / 1000.0, mtime_ms / 1000.0))
            except OSError as blad:
                odrzucone.append({'sciezka': wzgledna,
                                  'powod': f'zapis: {blad}'})
                continue
            zapisane += 1
            bajty_teraz += len(tresc)
            if not istnieje:
                pliki_teraz += 1

        meta = _przelicz_meta(typ, rozmowa, meta)
        if meta.get('tryb') == 'ro':
            _zastosuj_tryb_plikom(katalog, 'ro')

    handler._json({'ok': True, 'zapisane': zapisane, 'usuniete': usuniete,
                   'odrzucone': odrzucone[:100],
                   'pliki': meta['pliki'], 'bajty': meta['bajty'],
                   'tryb': meta.get('tryb')})


def obsluz_manifest(handler, dane: dict) -> None:
    """POST /api/udostepnienia/manifest — {typ, rozmowa} → manifest
    mirrora (dla synchronizacji zwrotnej RW po stronie frontu)."""
    wejscie = _wejscie(dane)
    if not wejscie:
        handler._json({'ok': False,
                       'blad': 'Niepoprawny typ czatu albo id rozmowy.'}, 400)
        return
    typ, rozmowa = wejscie
    meta = _meta_wczytaj(typ, rozmowa)
    if not meta:
        handler._json({'ok': True, 'aktywne': False})
        return
    katalog = _katalog_mirrora(typ, rozmowa, meta)
    manifest = zbuduj_manifest(katalog)
    handler._json({'ok': True, 'aktywne': True, 'nazwa': meta['nazwa'],
                   'tryb': meta.get('tryb'), 'manifest': manifest,
                   'pliki': len(manifest),
                   'bajty': sum(p['rozmiar'] for p in manifest)})


def obsluz_stan(handler, dane: dict) -> None:
    """POST /api/udostepnienia/stan — {typ, rozmowa} → stan udostępnienia
    (odtwarzanie plakietki po odświeżeniu strony; bez manifestu)."""
    wejscie = _wejscie(dane)
    if not wejscie:
        handler._json({'ok': False,
                       'blad': 'Niepoprawny typ czatu albo id rozmowy.'}, 400)
        return
    typ, rozmowa = wejscie
    udo = aktywne(typ, rozmowa)
    if not udo:
        handler._json({'ok': True, 'aktywne': False})
        return
    handler._json({'ok': True, 'aktywne': True, 'nazwa': udo['nazwa'],
                   'tryb': udo['tryb'], 'pliki': udo['pliki'],
                   'bajty': udo['bajty'], 'polityka': _polityka()})


def obsluz_tryb(handler, dane: dict) -> None:
    """POST /api/udostepnienia/tryb — {typ, rozmowa, tryb} — przełączenie
    RO/RW aktywnego udostępnienia (chmod + metadane; reguły permissions
    biegu czatu czytają metadane przy każdej wymianie)."""
    wejscie = _wejscie(dane)
    if not wejscie:
        handler._json({'ok': False,
                       'blad': 'Niepoprawny typ czatu albo id rozmowy.'}, 400)
        return
    typ, rozmowa = wejscie
    tryb = str(dane.get('tryb') or '').strip().lower()
    if tryb not in TRYBY:
        handler._json({'ok': False,
                       'blad': f'Tryb musi być jednym z: {", ".join(TRYBY)}.'},
                      400)
        return
    with _blokada:
        meta = _meta_wczytaj(typ, rozmowa)
        if not meta:
            handler._json({'ok': False,
                           'blad': 'Brak aktywnego udostępnienia tej '
                                   'rozmowy.'}, 404)
            return
        meta['tryb'] = tryb
        try:
            _meta_zapisz(typ, rozmowa, meta)
        except OSError as blad:
            handler._json({'ok': False, 'blad': f'Metadane: {blad}'}, 500)
            return
        _zastosuj_tryb_plikom(_katalog_mirrora(typ, rozmowa, meta), tryb)
    handler._json({'ok': True, 'tryb': tryb})


def obsluz_odlacz(handler, dane: dict) -> None:
    """POST /api/udostepnienia/odlacz — {typ, rozmowa} — odłączenie:
    czyści CAŁY mirror rozmowy na serwerze (wraz z metadanymi)."""
    wejscie = _wejscie(dane)
    if not wejscie:
        handler._json({'ok': False,
                       'blad': 'Niepoprawny typ czatu albo id rozmowy.'}, 400)
        return
    typ, rozmowa = wejscie
    katalog_rozmowy = _katalog_rozmowy(typ, rozmowa)
    with _blokada:
        try:
            if katalog_rozmowy.is_dir():
                _zastosuj_tryb_plikom(katalog_rozmowy, 'rw')
                shutil.rmtree(katalog_rozmowy)
        except OSError as blad:
            handler._json({'ok': False,
                           'blad': f'Odłączenie: {blad}'}, 500)
            return
    handler._json({'ok': True})


def obsluz_pobierz(handler) -> None:
    """GET /api/udostepnienia/pobierz?typ=&rozmowa=&p=<ścieżka względna>
    — pobranie pliku z mirrora (synchronizacja zwrotna RW do komputera
    Operatora). Walidacja: bezpieczna ścieżka względna + realpath w
    granicach mirrora; wyłącznie zwykłe pliki."""
    q = urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
    typ = (q.get('typ') or [''])[0].strip().lower()
    rozmowa = _czysty_id((q.get('rozmowa') or [''])[0])
    surowa = urllib.parse.unquote((q.get('p') or [''])[0])
    if typ not in TYPY_CZATU or not rozmowa:
        handler._error(400, 'Niepoprawny typ czatu albo id rozmowy.')
        return
    meta = _meta_wczytaj(typ, rozmowa)
    if not meta:
        handler._error(404, 'Brak aktywnego udostępnienia tej rozmowy.')
        return
    wzgledna = bezpieczna_wzgledna(surowa)
    if not wzgledna:
        handler._error(400, 'Niepoprawna ścieżka względna.')
        return
    katalog = _katalog_mirrora(typ, rozmowa, meta)
    katalog_rz = os.path.realpath(katalog)
    plik = katalog / PurePosixPath(wzgledna)
    rzecz = os.path.realpath(plik)
    if not rzecz.startswith(katalog_rz.rstrip(os.sep) + os.sep):
        handler._error(403, 'Ścieżka poza mirrorem udostępnienia.')
        return
    if plik.is_symlink() or not Path(rzecz).is_file():
        handler._error(404, f'Plik nie znaleziony: {wzgledna}')
        return
    try:
        tresc = Path(rzecz).read_bytes()
    except OSError as blad:
        handler._error(500, f'Odczyt pliku: {blad}')
        return
    ctype = (mimetypes.guess_type(wzgledna)[0]
             or 'application/octet-stream')
    nazwa_ascii = re.sub(r'[^A-Za-z0-9._\-]', '_',
                         PurePosixPath(wzgledna).name) or 'plik'
    nazwa_utf8 = urllib.parse.quote(PurePosixPath(wzgledna).name)
    handler._set_headers(200, ctype, {
        'Content-Disposition': (f'attachment; filename="{nazwa_ascii}"; '
                                f"filename*=UTF-8''{nazwa_utf8}"),
        'Content-Length': str(len(tresc)),
    })
    handler.wfile.write(tresc)
