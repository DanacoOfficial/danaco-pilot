#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — panel konfiguracji czatu Harveya (hub-czat-ustawienia.js).

Backend pełnego panelu ustawień: parametry agentowe czatu (agenty.json),
edycja instrukcji systemowych, tryby pamięci (permissions), skille/pluginy,
kontrola zapisów modelu (dziennik + drzewo pamięci), historia natywnych
sesji CLI Harveya (~/.claude/projects) i logi (audyt + obserwator).

Endpointy (montowane w serwer_hub.py przez _ROUTES_NOWE, wszystkie
wymaga_auth=True — fail-closed):
  GET  /api/czat-konfig/agenty                 → sekcja `czat` agenty.json
  POST /api/czat-konfig/agenty                 → zapis (walidacja + kopia)
  GET  /api/czat-konfig/instrukcje             → lista plików instrukcji
  GET  /api/czat-konfig/instrukcje/<nazwa>     → treść instrukcji
  POST /api/czat-konfig/instrukcje/<nazwa>     → zapis (kopia, próg 120 KB)
  GET  /api/czat-konfig/tryby                  → tryby pamięci (allow/deny)
  GET  /api/czat-konfig/tryby/<tryb>           → treść pliku trybu
  POST /api/czat-konfig/tryby/<tryb>           → zapis (walidacja + kopia)
  GET  /api/czat-konfig/skille                 → lista skilli (własne/pluginy)
  POST /api/czat-konfig/skille/wgraj           → instalacja skilla (upload)
  POST /api/czat-konfig/skille/usun            → własny skill do kosza
  GET  /api/czat-konfig/zapisy                 → wpisy dziennik.jsonl
  GET  /api/czat-konfig/pamiec-drzewo          → drzewo katalogów pamięci
  POST /api/czat-konfig/pamiec-usun            → plik pamięci do kosza
  GET  /api/czat-konfig/sesje                  → sesje CLI Harveya (projects)
  GET  /api/czat-konfig/transkrypt/<sid>       → sparsowany transkrypt
  POST /api/czat-konfig/sesje-usun             → transkrypt do kosza
  GET  /api/czat-konfig/eksport/<sid>          → transkrypt jako .md
  GET  /api/czat-konfig/audyt                  → ogon _audit.log
  GET  /api/czat-konfig/dziennik-obserwatora   → log obserwatora (jeśli jest)

ZASADY BEZPIECZEŃSTWA (twarde):
  • WSZYSTKIE operacje plikowe wyłącznie po białych listach nazw —
    żadna ścieżka od klienta nie trafia na dysk bez walidacji
    (whitelist + sanityzacja + realpath w granicach korzenia);
  • sekrety (.env, .credentials.json, oauth-token, klucze) NIGDY nie są
    serwowane ani dotykane — dodatkowa czarna lista nazw plików;
  • zapisy konfiguracji zawsze z kopią zapasową (konfiguracja/_kopie/,
    maks. KOPIE_MAX na plik) i zapisem atomowym (tmp + os.replace);
  • usunięcia NIGDY nie kasują trwale — przeniesienie do kosza
    (pamiec/_kosz/<ts>/, projects/<slug>/_kosz/, skills/_kosz/);
  • obserwator.settings.json TYLKO do odczytu (chroni most Harveya).

Stdlib only — konwencja serwer_hub.py.
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import urllib.parse
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).parent                      # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja
HUB_ROOT = BASE.parent                            # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub
KONFIG_DIR = Path(os.environ.get('DANACO_KONFIG_DIR',
                                 HUB_ROOT / 'konfiguracja'))
PAMIEC_DIR = Path(os.environ.get('DANACO_PAMIEC_DIR', HUB_ROOT / 'pamiec'))
KATALOG_SPRAW = Path(os.environ.get('DANACO_KATALOG_SPRAW',
                                    HUB_ROOT / 'Katalog spraw procesowych'))
# Projekty CLI Harveya (natywne transkrypty konta support@) — patrz
# RAPORT-BACKEND §3/§7: CLAUDE_CONFIG_DIR nienadpisany → ~/.claude.
PROJEKTY_DIR = Path(os.environ.get('DANACO_CZAT_PROJEKTY',
                                   Path.home() / '.claude' / 'projects'))
SKILLE_DIR = Path(os.environ.get('DANACO_CZAT_SKILLE',
                                 Path.home() / '.claude' / 'skills'))
MARKETPLACE_DIR = Path(os.environ.get(
    'DANACO_CZAT_MARKETPLACE',
    Path.home() / '.claude' / 'plugins' / 'marketplaces'))
AUDIT_LOG = Path(os.environ.get('DANACO_AUDIT_LOG', BASE / '_audit.log'))
# Obserwator zleceń loguje na stdout (journald jednostki
# danaco-hub-obserwator) — plik logu istnieje tylko, gdy Operator skieruje
# wyjście do pliku. Endpoint toleruje brak pliku (pusta lista + nota).
OBSERWATOR_LOG = Path(os.environ.get(
    'DANACO_OBSERWATOR_LOG', HUB_ROOT / 'integracja' / 'obserwator.log'))

KATALOG_KOPII = KONFIG_DIR / '_kopie'
KOPIE_MAX = 20                                    # maks. kopii na plik

AGENTY_PLIK = KONFIG_DIR / 'agenty.json'
# Spójnie z hub_czat.MODELE ('' = model domyślny konta).
MODELE_DOZWOLONE = ('', 'haiku', 'sonnet', 'opus', 'fable')
TRYBY_PAMIECI = ('incognito', 'sesja', 'sprawa', 'system', 'rozszerzony',
                 'serwisowy')
# Tryby dopuszczalne jako DOMYŚLNY tryb pamięci nowych rozmów — serwisowy
# celowo wykluczony (tryb napraw aplikacji, tylko świadomy wybór w oknie).
TRYBY_DOMYSLNE = tuple(t for t in TRYBY_PAMIECI if t != 'serwisowy')
LIMIT_CZASU_MIN_S = 30
LIMIT_CZASU_MAX_S = 7200
# hub_czat._limit_czatu honoruje wartości 10–3600 s — powyżej wraca do
# domyślnych. Zapis >3600 jest dozwolony (przyszłościowo), ale z ostrzeżeniem.
LIMIT_CZASU_HONOROWANY_S = 3600

# Biała lista instrukcji (konfiguracja/<nazwa>.txt). PAKIET = pliki realnie
# składane w prompt systemowy czatu (hub_czat.zloz_prompt_systemowy);
# czat-rola to nieaktywny fallback — edytowalny, ale poza sumą pakietu.
INSTRUKCJE = ('instrukcja-systemowa', 'instrukcja-kontraktowa',
              'instrukcja-jezykowa', 'instrukcja-czat',
              'tozsamosc-rozmowcy', 'czat-rola')
INSTRUKCJE_PAKIET = ('instrukcja-systemowa', 'instrukcja-kontraktowa',
                     'instrukcja-jezykowa', 'instrukcja-czat',
                     'tozsamosc-rozmowcy')
PROG_PAKIETU_B = 120 * 1024        # montaż plikiem, ale zdrowy limit — ostrzeż
LIMIT_INSTRUKCJI_B = 2 * 1024 * 1024

KATALOG_TRYBOW = KONFIG_DIR / 'pamiec-tryby'
TRYBY_EDYTOWALNE = ('incognito', 'sesja', 'sprawa', 'system', 'rozszerzony',
                    'serwisowy')
TRYB_TYLKO_ODCZYT = 'obserwator'   # chroni most skrzynki — bez zapisu z UI
TRYBY_WSZYSTKIE = TRYBY_EDYTOWALNE + (TRYB_TYLKO_ODCZYT,)
LIMIT_TRYBU_B = 256 * 1024

# K1 — BIAŁA LISTA kluczy najwyższego poziomu pliku <tryb>.settings.json.
# Plik trybu jest podawany jako --settings do KAŻDEGO biegu `claude`, więc
# klucze wykonawcze (hooks, apiKeyHelper, *Command/*Helper, mcpServers, env,
# awsAuthRefresh, otelHeadersHelper) oznaczałyby zdalne wykonanie kodu przy
# najbliższej wymianie. Dopuszczamy WYŁĄCZNIE klucze deklaratywne i nieszkodliwe:
#   - permissions — jedyny klucz realnie występujący w plikach trybów (allow/
#     deny), sedno egzekwowania uprawnień;
#   - model — czysty napis wybierający model biegu (bez efektu wykonawczego),
#     dopuszczony przyszłościowo pod per-trybowy wybór modelu.
# KAŻDY inny klucz najwyższego poziomu jest twardo odrzucany (400). Zapisujemy
# RESERIALIZOWANĄ, przefiltrowaną strukturę — nigdy surowej treści żądania.
TRYB_KLUCZE_DOZWOLONE = ('permissions', 'model')

# Skille: korzenie usuwania = WYŁĄCZNIE katalogi bezpośrednio w
# ~/.claude/skills, nigdy wnętrze pluginu (danaco-lexai-pro) ani kosz.
NAZWA_SKILLA_RE = re.compile(r'^[A-Za-z0-9_-]{1,64}$')
SKILLE_NIEUSUWALNE = ('danaco-lexai-pro',)
KOSZ_SKILLI = '_kosz'
LIMIT_SKILLA_B = 5 * 1024 * 1024
LIMIT_SKILLA_PLIKOW = 200
LIMIT_GLEBOKOSCI_SCIEZKI = 8

# Korzenie drzewa pamięci (wyłącznie te — biała lista; brak katalogu OK).
def _korzenie_pamieci() -> dict[str, Path]:
    return {
        'pamiec': PAMIEC_DIR,
        'robocze': HUB_ROOT / 'robocze',
        'pisma robocze': HUB_ROOT / 'pisma robocze',
        'danaco-canvas': HUB_ROOT / 'danaco-canvas',
    }

KOSZ_PAMIECI_NAZWA = '_kosz'
LIMIT_WPISOW_DRZEWA = 4000

# Sloty projektów CLI z historią czatu Harveya (biała lista slugów).
# Po migracji 07.09.2026 katalog roboczy czatu to /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub
# (slug CLI '-srv-danaco-danaco-hub-aplikacja'); dawne sloty /opt zostają dla historii.
SLUGI_PROJEKTOW = ('-srv-danaco-danaco-hub-aplikacja', '-srv-danaco-danaco-hub-aplikacja-integracja',
                   '-opt-danaco-hub', '-opt-danaco-hub-integracja')
SLUG_DOMYSLNY = '-srv-danaco-danaco-hub-aplikacja'
LIMIT_ZNAKOW_ZDARZENIA = 4000
LIMIT_ZDARZEN = 2000

# Czarna lista nazw plików — nigdy nie serwuj, nie listuj, nie ruszaj.
NAZWY_SEKRETNE = ('.env', '.credentials.json', 'oauth-token', 'secrets.json',
                  'oauth.db')


# ── narzędzia wspólne ────────────────────────────────────────────────────────

def _q(handler) -> dict:
    """Parametry zapytania GET (handler.path niesie pełny URL z query)."""
    try:
        return urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
    except (ValueError, TypeError):
        return {}


def _q_int(q: dict, nazwa: str, domyslny: int, dol: int, gora: int) -> int:
    try:
        return min(max(int((q.get(nazwa) or [str(domyslny)])[0]), dol), gora)
    except (ValueError, TypeError):
        return domyslny


def _iso(mtime) -> str | None:
    try:
        return datetime.fromtimestamp(mtime).isoformat(timespec='seconds')
    except (OSError, OverflowError, ValueError):
        return None


def _zapisz_atomowo(sciezka: Path, tresc: str) -> None:
    sciezka.parent.mkdir(parents=True, exist_ok=True)
    tmp = sciezka.with_name(sciezka.name + '.tmp')
    tmp.write_text(tresc, encoding='utf-8')
    os.replace(tmp, sciezka)


def _kopia_zapasowa(plik: Path) -> str | None:
    """Kopia edytowanego pliku do konfiguracja/_kopie/<nazwa>.<ts>.txt
    (przed nadpisaniem). Utrzymuje maks. KOPIE_MAX kopii per plik —
    najstarsze ponad limit są usuwane (to jedyne twarde usunięcie w module,
    dotyczy WYŁĄCZNIE własnych kopii zapasowych). Brak pliku = brak kopii."""
    if not plik.is_file():
        return None
    KATALOG_KOPII.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime('%Y%m%d-%H%M%S')
    cel = KATALOG_KOPII / f'{plik.name}.{ts}.txt'
    licznik = 1
    while cel.exists():
        cel = KATALOG_KOPII / f'{plik.name}.{ts}-{licznik}.txt'
        licznik += 1
    shutil.copy2(plik, cel)
    try:
        kopie = sorted(KATALOG_KOPII.glob(f'{plik.name}.*.txt'))
        for stara in kopie[:-KOPIE_MAX]:
            stara.unlink()
    except OSError:
        pass
    return cel.name


def _do_kosza(plik: Path, kosz: Path) -> Path:
    """Przeniesienie pliku do kosza (mkdir + unikalna nazwa). NIGDY rm."""
    kosz.mkdir(parents=True, exist_ok=True)
    cel = kosz / plik.name
    licznik = 1
    while cel.exists():
        cel = kosz / f'{licznik}-{plik.name}'
        licznik += 1
    shutil.move(str(plik), str(cel))
    return cel


def _czysty_sid(sid) -> str:
    """Identyfikator sesji CLI: wyłącznie [A-Za-z0-9-] (UUID), maks. 80."""
    return re.sub(r'[^A-Za-z0-9-]', '', str(sid or ''))[:80]


def _sekret(nazwa: str) -> bool:
    return nazwa in NAZWY_SEKRETNE or nazwa.endswith(('.key', '.pem'))


# ═══════════════════════════════════════════════════════════════════════════
# 1. AGENTY — sekcja `czat` w konfiguracja/agenty.json
# ═══════════════════════════════════════════════════════════════════════════

def _agenty_wczytaj() -> dict:
    try:
        dane = json.loads(AGENTY_PLIK.read_text(encoding='utf-8'))
        return dane if isinstance(dane, dict) else {}
    except (OSError, ValueError):
        return {}


def obsluz_agenty_get(handler) -> None:
    """GET /api/czat-konfig/agenty — bieżąca sekcja `czat` + słowniki UI."""
    czat = _agenty_wczytaj().get('czat')
    czat = czat if isinstance(czat, dict) else {}
    handler._json({
        'ok': True,
        'czat': {
            'model_domyslny': str(czat.get('model_domyslny') or ''),
            'limit_czasu_s': czat.get('limit_czasu_s'),
            'domyslny_tryb_pamieci': str(czat.get('domyslny_tryb_pamieci')
                                         or ''),
        },
        'modele': list(MODELE_DOZWOLONE),
        'tryby': list(TRYBY_DOMYSLNE),
        'limit_min_s': LIMIT_CZASU_MIN_S,
        'limit_max_s': LIMIT_CZASU_MAX_S,
        'plik': str(AGENTY_PLIK),
    })


def obsluz_agenty_post(handler, dane: dict) -> None:
    """POST /api/czat-konfig/agenty — zapis sekcji `czat` z walidacją wartości
    i kopią zapasową. Inne sekcje agenty.json (obserwator) bez zmian."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    model = str(dane.get('model_domyslny') or '').strip().lower()
    if model not in MODELE_DOZWOLONE:
        handler._json({'ok': False,
                       'blad': f'Model spoza listy dozwolonych: '
                               f'{", ".join(m or "(domyślny)" for m in MODELE_DOZWOLONE)}.'},
                      400)
        return
    try:
        limit = int(dane.get('limit_czasu_s'))
    except (TypeError, ValueError):
        handler._json({'ok': False,
                       'blad': 'limit_czasu_s musi być liczbą całkowitą.'}, 400)
        return
    if not (LIMIT_CZASU_MIN_S <= limit <= LIMIT_CZASU_MAX_S):
        handler._json({'ok': False,
                       'blad': f'limit_czasu_s poza zakresem '
                               f'{LIMIT_CZASU_MIN_S}–{LIMIT_CZASU_MAX_S} s.'},
                      400)
        return
    tryb = str(dane.get('domyslny_tryb_pamieci') or '').strip().lower()
    if tryb not in TRYBY_DOMYSLNE:
        handler._json({'ok': False,
                       'blad': f'Tryb pamięci spoza listy dopuszczalnych '
                               f'jako domyślny: '
                               f'{", ".join(TRYBY_DOMYSLNE)}.'}, 400)
        return

    calosc = _agenty_wczytaj()
    kopia = None
    try:
        kopia = _kopia_zapasowa(AGENTY_PLIK)
    except OSError:
        kopia = None
    sekcja = calosc.get('czat') if isinstance(calosc.get('czat'), dict) else {}
    sekcja.update({'model_domyslny': model, 'limit_czasu_s': limit,
                   'domyslny_tryb_pamieci': tryb})
    calosc['czat'] = sekcja
    try:
        _zapisz_atomowo(AGENTY_PLIK,
                        json.dumps(calosc, ensure_ascii=False, indent=2) + '\n')
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis agenty.json: {blad}'}, 500)
        return
    odp = {'ok': True, 'czat': sekcja, 'kopia': kopia}
    if limit > LIMIT_CZASU_HONOROWANY_S:
        odp['ostrzezenie'] = (f'Wartości powyżej {LIMIT_CZASU_HONOROWANY_S} s '
                              f'nie są obecnie honorowane przez kanał czatu '
                              f'(hub_czat._limit_czatu przyjmuje 10–3600 s; '
                              f'powyżej obowiązuje wartość domyślna).')
    handler._json(odp)


# ═══════════════════════════════════════════════════════════════════════════
# 2. INSTRUKCJE — konfiguracja/<nazwa>.txt (biała lista, kopie, próg 120 KB)
# ═══════════════════════════════════════════════════════════════════════════

def _plik_instrukcji(nazwa: str) -> Path | None:
    """Ścieżka instrukcji WYŁĄCZNIE z białej listy (nazwa != ścieżka)."""
    if nazwa not in INSTRUKCJE:
        return None
    return KONFIG_DIR / f'{nazwa}.txt'


def _rozmiar_pakietu() -> int:
    """Łączny rozmiar plików realnie składanych w prompt systemowy czatu."""
    suma = 0
    for nazwa in INSTRUKCJE_PAKIET:
        try:
            suma += (KONFIG_DIR / f'{nazwa}.txt').stat().st_size
        except OSError:
            pass
    return suma


def obsluz_instrukcje_lista(handler) -> None:
    """GET /api/czat-konfig/instrukcje — lista z rozmiarami i mtime."""
    pozycje = []
    for nazwa in INSTRUKCJE:
        plik = KONFIG_DIR / f'{nazwa}.txt'
        wpis = {'nazwa': nazwa, 'plik': plik.name,
                'w_pakiecie': nazwa in INSTRUKCJE_PAKIET,
                'istnieje': plik.is_file(), 'rozmiar_b': 0, 'mtime_iso': None}
        try:
            st = plik.stat()
            wpis['rozmiar_b'] = st.st_size
            wpis['mtime_iso'] = _iso(st.st_mtime)
        except OSError:
            pass
        pozycje.append(wpis)
    pakiet = _rozmiar_pakietu()
    handler._json({'ok': True, 'instrukcje': pozycje,
                   'pakiet_b': pakiet, 'prog_b': PROG_PAKIETU_B,
                   'ostrzezenie_pakietu': pakiet > PROG_PAKIETU_B,
                   'katalog': str(KONFIG_DIR)})


def obsluz_instrukcja_get(handler, nazwa: str) -> None:
    """GET /api/czat-konfig/instrukcje/<nazwa> — treść (pusta gdy brak)."""
    plik = _plik_instrukcji(nazwa)
    if plik is None:
        handler._json({'ok': False,
                       'blad': f'Instrukcja spoza białej listy: {nazwa}.'}, 404)
        return
    try:
        tresc = plik.read_text(encoding='utf-8') if plik.is_file() else ''
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Odczyt instrukcji: {blad}'}, 500)
        return
    handler._json({'ok': True, 'nazwa': nazwa, 'tresc': tresc,
                   'rozmiar_b': len(tresc.encode('utf-8')),
                   'istnieje': plik.is_file()})


def obsluz_instrukcja_post(handler, nazwa: str, dane: dict) -> None:
    """POST /api/czat-konfig/instrukcje/<nazwa> — zapis {tresc} z kopią
    zapasową i ostrzeżeniem, gdy pakiet promptu przekroczy 120 KB
    (montaż przez --system-prompt-file znosi limit argv, ale rozmiar
    pakietu pozostaje kosztem każdej wymiany)."""
    plik = _plik_instrukcji(nazwa)
    if plik is None:
        handler._json({'ok': False,
                       'blad': f'Instrukcja spoza białej listy: {nazwa}.'}, 404)
        return
    if not isinstance(dane, dict) or not isinstance(dane.get('tresc'), str):
        handler._json({'ok': False,
                       'blad': 'Oczekiwano {tresc: string}.'}, 400)
        return
    tresc = dane['tresc']
    bajty = len(tresc.encode('utf-8'))
    if bajty > LIMIT_INSTRUKCJI_B:
        handler._json({'ok': False,
                       'blad': 'Instrukcja przekracza limit 2 MB.'}, 413)
        return
    try:
        kopia = _kopia_zapasowa(plik)
        _zapisz_atomowo(plik, tresc)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis instrukcji: {blad}'}, 500)
        return
    pakiet = _rozmiar_pakietu()
    odp = {'ok': True, 'nazwa': nazwa, 'rozmiar_b': bajty, 'kopia': kopia,
           'pakiet_b': pakiet}
    if pakiet > PROG_PAKIETU_B:
        odp['ostrzezenie'] = (f'Łączny pakiet instrukcji czatu ma '
                              f'{pakiet // 1024} KB (> {PROG_PAKIETU_B // 1024}'
                              f' KB). Prompt jest montowany plikiem, ale tak '
                              f'duży pakiet podnosi koszt i latencję każdej '
                              f'wymiany — rozważ odchudzenie.')
    handler._json(odp)


# ═══════════════════════════════════════════════════════════════════════════
# 3. TRYBY PAMIĘCI — konfiguracja/pamiec-tryby/<tryb>.settings.json
# ═══════════════════════════════════════════════════════════════════════════

def _plik_trybu(tryb: str) -> Path | None:
    if tryb not in TRYBY_WSZYSTKIE:
        return None
    return KATALOG_TRYBOW / f'{tryb}.settings.json'


def _permissions_z_trybu(tresc: str) -> dict:
    """Sparsowane listy allow/deny (do czytelnego widoku); błędy → puste."""
    try:
        dane = json.loads(tresc)
        perm = dane.get('permissions') if isinstance(dane, dict) else {}
        perm = perm if isinstance(perm, dict) else {}
        allow = perm.get('allow') if isinstance(perm.get('allow'), list) else []
        deny = perm.get('deny') if isinstance(perm.get('deny'), list) else []
        return {'allow': [str(x) for x in allow],
                'deny': [str(x) for x in deny]}
    except (ValueError, TypeError):
        return {'allow': [], 'deny': []}


def obsluz_tryby_lista(handler) -> None:
    """GET /api/czat-konfig/tryby — wszystkie tryby z parsowanym allow/deny."""
    pozycje = []
    for tryb in TRYBY_WSZYSTKIE:
        plik = KATALOG_TRYBOW / f'{tryb}.settings.json'
        wpis = {'tryb': tryb, 'plik': plik.name,
                'tylko_odczyt': tryb == TRYB_TYLKO_ODCZYT,
                'istnieje': plik.is_file(), 'rozmiar_b': 0, 'mtime_iso': None,
                'permissions': {'allow': [], 'deny': []}}
        try:
            st = plik.stat()
            wpis['rozmiar_b'] = st.st_size
            wpis['mtime_iso'] = _iso(st.st_mtime)
            wpis['permissions'] = _permissions_z_trybu(
                plik.read_text(encoding='utf-8'))
        except OSError:
            pass
        pozycje.append(wpis)
    handler._json({'ok': True, 'tryby': pozycje,
                   'katalog': str(KATALOG_TRYBOW)})


def obsluz_tryb_get(handler, tryb: str) -> None:
    """GET /api/czat-konfig/tryby/<tryb> — surowa treść + parsowane listy."""
    plik = _plik_trybu(tryb)
    if plik is None:
        handler._json({'ok': False,
                       'blad': f'Tryb spoza białej listy: {tryb}.'}, 404)
        return
    try:
        tresc = plik.read_text(encoding='utf-8') if plik.is_file() else ''
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Odczyt trybu: {blad}'}, 500)
        return
    handler._json({'ok': True, 'tryb': tryb, 'tresc': tresc,
                   'tylko_odczyt': tryb == TRYB_TYLKO_ODCZYT,
                   'permissions': _permissions_z_trybu(tresc),
                   'istnieje': plik.is_file()})


def obsluz_tryb_post(handler, tryb: str, dane: dict) -> None:
    """POST /api/czat-konfig/tryby/<tryb> — zapis {tresc} z twardą walidacją:
    poprawny JSON, BIAŁA LISTA kluczy najwyższego poziomu (K1: tylko
    permissions/model — hooks/env/apiKeyHelper/mcpServers/*Command/*Helper są
    odrzucane, bo plik trafia do --settings biegu = wykonanie kodu),
    permissions.allow/deny jako list[str]. Zapisywana jest RESERIALIZOWANA,
    przefiltrowana struktura — nigdy surowa treść. Kopia zapasowa jak przy
    instrukcjach. Tryb obserwator NIGDY nie jest zapisywalny."""
    if tryb == TRYB_TYLKO_ODCZYT:
        handler._json({'ok': False,
                       'blad': 'Tryb obserwatora jest tylko do odczytu — '
                               'chroni most skrzynki Harveya.'}, 403)
        return
    if tryb not in TRYBY_EDYTOWALNE:
        handler._json({'ok': False,
                       'blad': f'Tryb spoza białej listy: {tryb}.'}, 404)
        return
    plik = KATALOG_TRYBOW / f'{tryb}.settings.json'
    if not isinstance(dane, dict) or not isinstance(dane.get('tresc'), str):
        handler._json({'ok': False,
                       'blad': 'Oczekiwano {tresc: string}.'}, 400)
        return
    tresc = dane['tresc']
    if len(tresc.encode('utf-8')) > LIMIT_TRYBU_B:
        handler._json({'ok': False,
                       'blad': 'Plik trybu przekracza limit 256 KB.'}, 413)
        return
    try:
        struktura = json.loads(tresc)
    except ValueError as blad:
        handler._json({'ok': False,
                       'blad': f'Niepoprawny JSON: {blad}'}, 400)
        return
    if not isinstance(struktura, dict):
        handler._json({'ok': False,
                       'blad': 'Plik trybu musi być obiektem JSON.'}, 400)
        return
    # K1: twarda BIAŁA LISTA kluczy najwyższego poziomu. Każdy klucz spoza
    # {permissions, model} — a w szczególności hooks, env, apiKeyHelper,
    # mcpServers, awsAuthRefresh, otelHeadersHelper oraz dowolne *Helper/
    # *Command — jest odrzucany PRZED zapisem (plik idzie do --settings biegu).
    odrzucone = [k for k in struktura if k not in TRYB_KLUCZE_DOZWOLONE]
    if odrzucone:
        handler._json({'ok': False,
                       'blad': 'Niedozwolone klucze najwyższego poziomu: '
                               + ', '.join(sorted(odrzucone)),
                       'odrzucone': sorted(odrzucone)}, 400)
        return
    perm = struktura.get('permissions')
    if not isinstance(perm, dict):
        handler._json({'ok': False,
                       'blad': 'Wymagana sekcja permissions (obiekt).'}, 400)
        return
    for klucz in ('allow', 'deny'):
        lista = perm.get(klucz)
        if not isinstance(lista, list) \
                or not all(isinstance(x, str) for x in lista):
            handler._json({'ok': False,
                           'blad': f'permissions.{klucz} musi być listą '
                                   f'napisów (list[str]).'}, 400)
            return
    if 'model' in struktura and not isinstance(struktura['model'], str):
        handler._json({'ok': False,
                       'blad': 'Klucz model musi być napisem.'}, 400)
        return
    # Zapisz WYŁĄCZNIE przefiltrowaną, reserializowaną strukturę (kolejność
    # kluczy z wejścia; przy samym permissions round-trip jest bajt-identyczny
    # z json.dumps wejścia) — nigdy surowego `tresc`.
    przefiltrowana = {k: struktura[k] for k in struktura
                      if k in TRYB_KLUCZE_DOZWOLONE}
    do_zapisu = json.dumps(przefiltrowana, ensure_ascii=True)
    try:
        kopia = _kopia_zapasowa(plik)
        _zapisz_atomowo(plik, do_zapisu)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis trybu: {blad}'}, 500)
        return
    handler._json({'ok': True, 'tryb': tryb, 'kopia': kopia,
                   'permissions': {'allow': [str(x) for x in perm['allow']],
                                   'deny': [str(x) for x in perm['deny']]}})


# ═══════════════════════════════════════════════════════════════════════════
# 4. SKILLE / PLUGINY — lista, instalacja z uploadu, usunięcie własnego
# ═══════════════════════════════════════════════════════════════════════════

def _skill_meta(plik_skilla: Path) -> tuple[str, str]:
    """(nazwa, opis) z frontmattera SKILL.md — wzór hub_czat._skill_meta."""
    nazwa, opis = '', ''
    try:
        linie = plik_skilla.read_text(encoding='utf-8',
                                      errors='replace').splitlines()
    except OSError:
        linie = []
    if linie and linie[0].strip() == '---':
        for ln in linie[1:80]:
            if ln.strip() == '---':
                break
            if ln.startswith('name:') and not nazwa:
                nazwa = ln[5:].strip().strip('"\'')
            elif ln.startswith('description:') and not opis:
                opis = ln[12:].strip().strip('"\'')
    if not nazwa:
        nazwa = plik_skilla.parent.name
    opis = (opis.splitlines() or [''])[0].strip()
    if len(opis) > 240:
        opis = opis[:237].rstrip() + '…'
    return nazwa, opis


def _rozmiar_katalogu(kat: Path) -> tuple[int, int]:
    """(bajty, plików) rekurencyjnie; błędy pomijane."""
    bajty = plikow = 0
    try:
        for root, _dirs, files in os.walk(kat):
            for f in files:
                plikow += 1
                try:
                    bajty += os.path.getsize(os.path.join(root, f))
                except OSError:
                    pass
    except OSError:
        pass
    return bajty, plikow


def obsluz_skille(handler) -> None:
    """GET /api/czat-konfig/skille — rozszerzona lista skilli Harveya:
    własne (~/.claude/skills/<nazwa>/SKILL.md — usuwalne), skille pluginów
    (katalogi z plugin.json, np. danaco-lexai-pro — nieusuwalne) oraz
    marketplace (~/.claude/plugins/marketplaces/*)."""
    pozycje: list[dict] = []

    def dodaj(plik_skilla: Path, zrodlo: str, wlasny: bool,
              katalog_usuwania: str | None) -> None:
        nazwa, opis = _skill_meta(plik_skilla)
        bajty, plikow = _rozmiar_katalogu(plik_skilla.parent)
        try:
            mtime_iso = _iso(plik_skilla.parent.stat().st_mtime)
        except OSError:
            mtime_iso = None
        pozycje.append({'nazwa': nazwa, 'opis': opis, 'zrodlo': zrodlo,
                        'wlasny': wlasny, 'rozmiar_b': bajty,
                        'plikow': plikow, 'mtime_iso': mtime_iso,
                        'katalog': katalog_usuwania})

    try:
        if SKILLE_DIR.is_dir():
            for wpis in sorted(SKILLE_DIR.iterdir()):
                if not wpis.is_dir() or wpis.name.startswith('.') \
                        or wpis.name == KOSZ_SKILLI:
                    continue
                if (wpis / 'plugin.json').is_file():
                    # plugin (np. danaco-lexai-pro) — skille z wnętrza,
                    # oznaczone jako nieusuwalne z tego panelu
                    for p in sorted(wpis.glob('skills/*/SKILL.md')):
                        dodaj(p, f'plugin:{wpis.name}', False, None)
                elif (wpis / 'SKILL.md').is_file():
                    dodaj(wpis / 'SKILL.md', 'własny', True, wpis.name)
                else:
                    # katalog zbiorczy — skille zagnieżdżone jeden poziom
                    for p in sorted(wpis.glob('*/SKILL.md')):
                        dodaj(p, 'własny', False, None)
        if MARKETPLACE_DIR.is_dir():
            for rynek in sorted(MARKETPLACE_DIR.iterdir()):
                if not rynek.is_dir() or rynek.name.startswith('.'):
                    continue
                for p in sorted(rynek.glob('**/skills/*/SKILL.md')):
                    dodaj(p, f'marketplace:{rynek.name}', False, None)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Listowanie skilli: {blad}'}, 500)
        return
    pozycje.sort(key=lambda s: (s['zrodlo'] != 'własny', s['nazwa'].lower()))
    handler._json({'ok': True, 'skille': pozycje, 'liczba': len(pozycje),
                   'katalog_wlasnych': str(SKILLE_DIR)})


def _bezpieczna_wzgledna_skilla(surowa) -> str | None:
    """Ścieżka względna pliku paczki skilla: bez traversal, bez znaków
    sterujących, ograniczona głębokość; segmenty sanityzowane."""
    tekst = str(surowa or '').replace('\\', '/').strip()
    if not tekst or tekst.startswith('/') or re.search(r'[\x00-\x1f]', tekst):
        return None
    segmenty = [s for s in tekst.split('/') if s not in ('', '.')]
    if not segmenty or len(segmenty) > LIMIT_GLEBOKOSCI_SCIEZKI:
        return None
    czyste = []
    for seg in segmenty:
        if seg == '..':
            return None
        seg = re.sub(r'[^0-9A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ ._\-()]+', '_', seg)
        seg = seg.strip(' .')
        if not seg or len(seg) > 120:
            return None
        czyste.append(seg)
    return '/'.join(czyste)


def obsluz_skille_wgraj(handler, dane: dict) -> None:
    """POST /api/czat-konfig/skille/wgraj — instalacja skilla z uploadu:
    {nazwa, content_base64} (pojedynczy .md → SKILL.md) ALBO
    {nazwa, pliki: [{sciezka_wzgledna, content_base64}, …]} (paczka —
    wymagany SKILL.md w korzeniu). Limit 5 MB łącznie, sanityzacja nazwy
    i ścieżek względnych, zapis przez katalog tymczasowy + os.replace."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    surowa_nazwa = str(dane.get('nazwa') or '').strip()
    if '/' in surowa_nazwa or '\\' in surowa_nazwa \
            or not NAZWA_SKILLA_RE.match(surowa_nazwa):
        handler._json({'ok': False,
                       'blad': 'Niedozwolona nazwa skilla (dozwolone: '
                               '[A-Za-z0-9_-], do 64 znaków).'}, 400)
        return
    nazwa = surowa_nazwa
    if nazwa in SKILLE_NIEUSUWALNE or nazwa == KOSZ_SKILLI:
        handler._json({'ok': False,
                       'blad': f'Nazwa zarezerwowana: {nazwa}.'}, 400)
        return
    cel = SKILLE_DIR / nazwa
    # asercja granicy korzenia (realpath — nazwa już sanityzowana)
    if os.path.dirname(os.path.realpath(cel)) \
            != os.path.realpath(SKILLE_DIR):
        handler._json({'ok': False, 'blad': 'Niedozwolona nazwa skilla.'}, 400)
        return
    if cel.exists():
        handler._json({'ok': False,
                       'blad': f'Skill „{nazwa}" już istnieje — usuń go '
                               f'najpierw albo wybierz inną nazwę.'}, 409)
        return

    # normalizacja wejścia do listy plików paczki
    pliki_wej = dane.get('pliki')
    if pliki_wej is None:
        pliki_wej = [{'sciezka_wzgledna': 'SKILL.md',
                      'content_base64': dane.get('content_base64')}]
    if not isinstance(pliki_wej, list) or not pliki_wej \
            or len(pliki_wej) > LIMIT_SKILLA_PLIKOW:
        handler._json({'ok': False,
                       'blad': f'Paczka: 1–{LIMIT_SKILLA_PLIKOW} plików.'}, 400)
        return
    suma_b64 = sum(len(str((p or {}).get('content_base64') or ''))
                   for p in pliki_wej if isinstance(p, dict))
    if suma_b64 > LIMIT_SKILLA_B * 4 // 3 + 64 * len(pliki_wej):
        handler._json({'ok': False,
                       'blad': 'Paczka przekracza limit 5 MB.'}, 413)
        return

    plan: list[tuple[str, bytes]] = []
    suma = 0
    ma_skill_md = False
    for p in pliki_wej:
        if not isinstance(p, dict):
            handler._json({'ok': False,
                           'blad': 'Każdy plik paczki musi być obiektem.'}, 400)
            return
        wzgledna = _bezpieczna_wzgledna_skilla(p.get('sciezka_wzgledna'))
        if wzgledna is None:
            handler._json({'ok': False,
                           'blad': f'Niedozwolona ścieżka względna: '
                                   f'{str(p.get("sciezka_wzgledna"))[:80]}'},
                          400)
            return
        try:
            tresc = base64.b64decode(str(p.get('content_base64') or ''),
                                     validate=True)
        except (ValueError, TypeError):
            handler._json({'ok': False,
                           'blad': f'Niepoprawne content_base64 ({wzgledna}).'},
                          400)
            return
        suma += len(tresc)
        if suma > LIMIT_SKILLA_B:
            handler._json({'ok': False,
                           'blad': 'Paczka przekracza limit 5 MB.'}, 413)
            return
        if wzgledna == 'SKILL.md':
            ma_skill_md = True
        plan.append((wzgledna, tresc))
    if not ma_skill_md:
        handler._json({'ok': False,
                       'blad': 'Paczka nie zawiera pliku SKILL.md w korzeniu '
                               '— to nie jest poprawny skill.'}, 400)
        return

    tmp_kat = SKILLE_DIR / ('.tmp-' + nazwa + '-'
                            + datetime.now().strftime('%H%M%S%f'))
    try:
        SKILLE_DIR.mkdir(parents=True, exist_ok=True)
        korzen_tmp = os.path.realpath(tmp_kat)
        os.makedirs(korzen_tmp, exist_ok=True)
        for wzgledna, tresc in plan:
            docel = os.path.realpath(os.path.join(korzen_tmp, wzgledna))
            if not (docel == korzen_tmp
                    or docel.startswith(korzen_tmp + os.sep)):
                raise ValueError(f'ścieżka poza paczką: {wzgledna}')
            os.makedirs(os.path.dirname(docel), exist_ok=True)
            with open(docel, 'wb') as wy:
                wy.write(tresc)
        os.replace(korzen_tmp, os.path.realpath(cel))
    except (OSError, ValueError) as blad:
        try:
            if tmp_kat.is_dir():
                shutil.rmtree(tmp_kat, ignore_errors=True)
        except OSError:
            pass
        handler._json({'ok': False,
                       'blad': f'Zapis skilla: {type(blad).__name__}: '
                               f'{blad}'}, 500)
        return
    meta_nazwa, opis = _skill_meta(cel / 'SKILL.md')
    handler._json({'ok': True, 'nazwa': nazwa, 'nazwa_skilla': meta_nazwa,
                   'opis': opis, 'plikow': len(plan), 'bajty': suma,
                   'katalog': str(cel)})


def obsluz_skille_usun(handler, dane: dict) -> None:
    """POST /api/czat-konfig/skille/usun — przeniesienie WŁASNEGO skilla do
    kosza (~/.claude/skills/_kosz/<ts>-<nazwa>). Biała lista korzeni
    usuwania: wyłącznie katalogi bezpośrednio w ~/.claude/skills; nigdy
    plugin danaco-lexai-pro ani jego wnętrze; nigdy twarde rm."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    surowa = str(dane.get('nazwa') or '').strip()
    if '/' in surowa or '\\' in surowa or not NAZWA_SKILLA_RE.match(surowa):
        handler._json({'ok': False, 'blad': 'Niedozwolona nazwa skilla.'}, 400)
        return
    if surowa in SKILLE_NIEUSUWALNE:
        handler._json({'ok': False,
                       'blad': f'Skill „{surowa}" jest częścią pluginu '
                               f'Danaco — nieusuwalny z tego panelu.'}, 403)
        return
    if surowa == KOSZ_SKILLI:
        handler._json({'ok': False, 'blad': 'Niedozwolona nazwa skilla.'}, 400)
        return
    kat = SKILLE_DIR / surowa
    rzecz = os.path.realpath(kat)
    if os.path.dirname(rzecz) != os.path.realpath(SKILLE_DIR) \
            or os.path.basename(rzecz) != surowa:
        handler._json({'ok': False, 'blad': 'Niedozwolona nazwa skilla.'}, 400)
        return
    if not kat.is_dir():
        handler._json({'ok': False,
                       'blad': f'Skill nie istnieje: {surowa}.'}, 404)
        return
    if (kat / 'plugin.json').is_file():
        handler._json({'ok': False,
                       'blad': f'„{surowa}" to plugin, nie własny skill — '
                               f'nieusuwalny z tego panelu.'}, 403)
        return
    try:
        kosz = SKILLE_DIR / KOSZ_SKILLI
        kosz.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime('%Y%m%d-%H%M%S')
        cel = kosz / f'{ts}-{surowa}'
        licznik = 1
        while cel.exists():
            cel = kosz / f'{ts}-{licznik}-{surowa}'
            licznik += 1
        shutil.move(str(kat), str(cel))
    except OSError as blad:
        handler._json({'ok': False,
                       'blad': f'Przeniesienie do kosza: {blad}'}, 500)
        return
    handler._json({'ok': True, 'nazwa': surowa, 'kosz': cel.name})


# ═══════════════════════════════════════════════════════════════════════════
# 5. ZAPISY MODELU — dziennik.jsonl + drzewo pamięci + kosz
# ═══════════════════════════════════════════════════════════════════════════

def _czysty_folder_sprawy(surowy) -> str | None:
    """Folder sprawy: czysty basename, musi istnieć pod KATALOG_SPRAW."""
    nazwa = os.path.basename(str(surowy or '').replace('\\', '/')).strip()
    if not nazwa or nazwa.startswith('.') or nazwa in ('..',):
        return None
    kat = KATALOG_SPRAW / nazwa
    try:
        rzecz = os.path.realpath(kat)
    except (OSError, ValueError):
        return None
    if os.path.dirname(rzecz) != os.path.realpath(KATALOG_SPRAW):
        return None
    return nazwa if Path(rzecz).is_dir() else None


def obsluz_zapisy(handler) -> None:
    """GET /api/czat-konfig/zapisy?limit=&sprawa= — wpisy dziennika wymian
    (pisze backend hub_czat po każdej wymianie) od najnowszych. Parametr
    sprawa=<folder> przełącza na dziennik per sprawa (_pamiec)."""
    q = _q(handler)
    limit = _q_int(q, 'limit', 200, 1, 1000)
    folder = (q.get('sprawa') or [''])[0].strip()
    if folder:
        czysty = _czysty_folder_sprawy(folder)
        if czysty is None:
            handler._json({'ok': False,
                           'blad': 'Nieznany folder sprawy.'}, 404)
            return
        plik = KATALOG_SPRAW / czysty / '_pamiec' / 'dziennik.jsonl'
    else:
        plik = PAMIEC_DIR / 'dziennik.jsonl'
    wpisy: list[dict] = []
    try:
        if plik.is_file():
            with plik.open('r', encoding='utf-8', errors='replace') as dz:
                linie = dz.readlines()
            for linia in reversed(linie):
                if len(wpisy) >= limit:
                    break
                linia = linia.strip()
                if not linia:
                    continue
                try:
                    rek = json.loads(linia)
                except ValueError:
                    continue
                if not isinstance(rek, dict):
                    continue
                wpisy.append({
                    'czas': rek.get('czas'),
                    'tryb': rek.get('tryb'),
                    'sprawa': rek.get('sprawa'),
                    'model': rek.get('model'),
                    'koszt_usd': rek.get('koszt_usd'),
                    'tury': rek.get('tury'),
                    'przerwano': bool(rek.get('przerwano')),
                    'pliki_pamieci_zmienione':
                        rek.get('pliki_pamieci_zmienione') or [],
                })
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Odczyt dziennika: {blad}'}, 500)
        return
    handler._json({'ok': True, 'plik': str(plik), 'wpisy': wpisy,
                   'liczba': len(wpisy)})


def obsluz_pamiec_drzewo(handler) -> None:
    """GET /api/czat-konfig/pamiec-drzewo — rekurencyjny listing WYŁĄCZNIE
    korzeni pamięci (pamiec/, robocze/, pisma robocze/, danaco-canvas/)
    z rozmiarami i mtime. Kosz (_kosz) i pliki ukryte pomijane; brak
    katalogu = pusty korzeń (tworzone leniwie przez inne moduły)."""
    korzenie = _korzenie_pamieci()
    wynik = []
    for etykieta, korzen in korzenie.items():
        wpis = {'korzen': etykieta, 'sciezka': str(korzen),
                'istnieje': korzen.is_dir(), 'pliki': []}
        if korzen.is_dir():
            try:
                for root, dirs, files in os.walk(korzen):
                    dirs[:] = [d for d in dirs
                               if not d.startswith('.')
                               and d != KOSZ_PAMIECI_NAZWA]
                    for f in sorted(files):
                        if f.startswith('.') or _sekret(f):
                            continue
                        pelna = Path(root) / f
                        try:
                            st = pelna.stat()
                        except OSError:
                            continue
                        wpis['pliki'].append({
                            'wzgledna': str(pelna.relative_to(korzen)),
                            'sciezka': str(pelna),
                            'rozmiar_b': st.st_size,
                            'mtime_iso': _iso(st.st_mtime),
                        })
                        if len(wpis['pliki']) >= LIMIT_WPISOW_DRZEWA:
                            break
                    if len(wpis['pliki']) >= LIMIT_WPISOW_DRZEWA:
                        break
            except OSError:
                pass
        wynik.append(wpis)
    handler._json({'ok': True, 'korzenie': wynik})


def obsluz_pamiec_usun(handler, dane: dict) -> None:
    """POST /api/czat-konfig/pamiec-usun — {sciezka} → przeniesienie pliku
    z korzeni pamięci do kosza pamiec/_kosz/<ts>/ (NIGDY twarde rm).
    Walidacja realpath: plik musi leżeć w jednym z korzeni pamięci;
    dziennik.jsonl i wnętrze kosza są nieusuwalne."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    surowa = str(dane.get('sciezka') or '').strip()
    if not surowa:
        handler._json({'ok': False, 'blad': 'Brak ścieżki pliku.'}, 400)
        return
    rzecz = os.path.realpath(surowa)
    w_korzeniu = None
    for etykieta, korzen in _korzenie_pamieci().items():
        kr = os.path.realpath(korzen)
        if rzecz == kr or rzecz.startswith(kr + os.sep):
            w_korzeniu = etykieta
            break
    if w_korzeniu is None:
        handler._json({'ok': False,
                       'blad': 'Ścieżka poza korzeniami pamięci.'}, 403)
        return
    plik = Path(rzecz)
    if (os.sep + KOSZ_PAMIECI_NAZWA + os.sep) in rzecz \
            or plik.name == KOSZ_PAMIECI_NAZWA:
        handler._json({'ok': False,
                       'blad': 'Kosz nie podlega usuwaniu.'}, 400)
        return
    if plik.name == 'dziennik.jsonl' or _sekret(plik.name):
        handler._json({'ok': False,
                       'blad': f'Plik chroniony: {plik.name}.'}, 403)
        return
    if not plik.is_file():
        handler._json({'ok': False,
                       'blad': f'Plik nie istnieje: {plik.name}.'}, 404)
        return
    try:
        ts = datetime.now().strftime('%Y%m%d-%H%M%S')
        cel = _do_kosza(plik, PAMIEC_DIR / KOSZ_PAMIECI_NAZWA / ts)
    except OSError as blad:
        handler._json({'ok': False,
                       'blad': f'Przeniesienie do kosza: {blad}'}, 500)
        return
    handler._json({'ok': True, 'plik': plik.name, 'korzen': w_korzeniu,
                   'kosz': str(cel)})


# ═══════════════════════════════════════════════════════════════════════════
# 6. HISTORIA SESJI — natywne transkrypty CLI (~/.claude/projects/<slug>)
# ═══════════════════════════════════════════════════════════════════════════

def _slug_projektu(surowy) -> str | None:
    slug = str(surowy or '').strip() or SLUG_DOMYSLNY
    return slug if slug in SLUGI_PROJEKTOW else None


def _metadane_sesji(sciezka: Path) -> dict | None:
    """Metadane sesji z .jsonl — wzór hub_eadmin._metadane_sesji_z_jsonl:
    tytuł (ai-title → spóźniony ai-title → pierwsza wiadomość), czasy,
    rozmiar, liczba wpisów (linii)."""
    tytul = None
    rozpoczeto = None
    pierwsza = None
    liczba = 0
    try:
        with sciezka.open('r', encoding='utf-8', errors='replace') as plik:
            for i, linia in enumerate(plik):
                liczba += 1
                if i >= 40 and tytul is not None:
                    continue    # dalej tylko liczymy linie
                linia = linia.strip()
                if not linia:
                    continue
                try:
                    rek = json.loads(linia)
                except ValueError:
                    continue
                if not isinstance(rek, dict):
                    continue
                if rozpoczeto is None and rek.get('timestamp'):
                    rozpoczeto = rek['timestamp']
                if rek.get('type') == 'ai-title' and rek.get('aiTitle'):
                    tytul = rek['aiTitle']
                if pierwsza is None and rek.get('type') == 'user':
                    tresc = (rek.get('message') or {}).get('content')
                    if isinstance(tresc, str):
                        pierwsza = tresc
                    elif isinstance(tresc, list):
                        for blok in tresc:
                            if isinstance(blok, dict) \
                                    and blok.get('type') == 'text':
                                pierwsza = blok.get('text')
                                break
    except OSError:
        return None
    if tytul is None and pierwsza:
        tytul = str(pierwsza).strip().replace('\n', ' ')[:60]
    try:
        st = sciezka.stat()
    except OSError:
        return None
    return {'session_id': sciezka.stem,
            'tytul': tytul or '(bez tytułu)',
            'rozpoczeto': rozpoczeto,
            'ostatnia_aktywnosc': _iso(st.st_mtime),
            'rozmiar_b': st.st_size,
            'liczba_wpisow': liczba}


def obsluz_sesje(handler) -> None:
    """GET /api/czat-konfig/sesje?katalog=&limit=&q= — lista sesji CLI
    Harveya z natywnych transkryptów projects/<slug>/*.jsonl (biała lista
    slugów), od najnowszej aktywności; q filtruje po tytule."""
    q = _q(handler)
    slug = _slug_projektu((q.get('katalog') or [''])[0])
    if slug is None:
        handler._json({'ok': False,
                       'blad': f'Katalog spoza białej listy: '
                               f'{", ".join(SLUGI_PROJEKTOW)}.'}, 404)
        return
    limit = _q_int(q, 'limit', 100, 1, 500)
    fraza = ((q.get('q') or [''])[0] or '').strip().lower()
    katalog = PROJEKTY_DIR / slug
    sesje = []
    try:
        pliki = sorted(katalog.glob('*.jsonl'),
                       key=lambda p: p.stat().st_mtime, reverse=True) \
            if katalog.is_dir() else []
    except OSError:
        pliki = []
    for plik in pliki:
        meta = _metadane_sesji(plik)
        if meta is None:
            continue
        if fraza and fraza not in str(meta.get('tytul') or '').lower():
            continue
        sesje.append(meta)
        if len(sesje) >= limit:
            break
    handler._json({'ok': True, 'katalog': slug, 'katalogi':
                   list(SLUGI_PROJEKTOW), 'sesje': sesje,
                   'liczba': len(sesje)})


def _znajdz_transkrypt(sid: str, slug_filtr: str | None) -> Path | None:
    """Plik <sid>.jsonl w białej liście slugów (sid już sanityzowany)."""
    slugi = (slug_filtr,) if slug_filtr else SLUGI_PROJEKTOW
    for slug in slugi:
        plik = PROJEKTY_DIR / slug / f'{sid}.jsonl'
        if plik.is_file():
            return plik
    return None


def _zdarzenia_transkryptu(plik: Path, od: int, limit: int):
    """Parsuje natywny .jsonl na zdarzenia {i, rola, typ, czas, tresc,
    znakow, obciete} — wzór hub_eadmin.obsluz_transkrypt, z rolami czatu:
    operator (user/text), harvey (assistant), narzedzie (tool_use/result)."""
    def przytnij(tekst):
        tekst = str(tekst or '')
        if len(tekst) > LIMIT_ZNAKOW_ZDARZENIA:
            return tekst[:LIMIT_ZNAKOW_ZDARZENIA], True
        return tekst, False

    zdarzenia = []
    total = 0

    def dodaj(rola, typ, czas, tresc, znakow, obciete):
        nonlocal total
        total += 1
        if (total - 1) < od or len(zdarzenia) >= limit:
            return
        zdarzenia.append({'i': total - 1, 'rola': rola, 'typ': typ,
                          'czas': czas, 'tresc': tresc, 'znakow': znakow,
                          'obciete': obciete})

    with plik.open('r', encoding='utf-8', errors='replace') as fh:
        for linia in fh:
            linia = linia.strip()
            if not linia:
                continue
            try:
                rek = json.loads(linia)
            except ValueError:
                continue
            if not isinstance(rek, dict) \
                    or rek.get('type') not in ('user', 'assistant'):
                continue
            czas = rek.get('timestamp')
            wiadomosc = rek.get('message')
            tresc = (wiadomosc or {}).get('content') \
                if isinstance(wiadomosc, dict) else None
            if rek.get('type') == 'user' and isinstance(tresc, str):
                t, ob = przytnij(tresc)
                dodaj('operator', 'text', czas, t, len(tresc), ob)
                continue
            if not isinstance(tresc, list):
                continue
            for blok in tresc:
                if not isinstance(blok, dict):
                    continue
                tb = blok.get('type')
                if tb == 'text' and blok.get('text'):
                    t, ob = przytnij(blok['text'])
                    rola = 'operator' if rek.get('type') == 'user' \
                        else 'harvey'
                    dodaj(rola, 'text', czas, t, len(str(blok['text'])), ob)
                elif tb == 'thinking' and blok.get('thinking'):
                    t, ob = przytnij(blok['thinking'])
                    dodaj('harvey', 'thinking', czas, t,
                          len(str(blok['thinking'])), ob)
                elif tb == 'tool_use':
                    surowe = json.dumps(blok.get('input') or {},
                                        ensure_ascii=False)
                    t, ob = przytnij(surowe)
                    dodaj('narzedzie', 'tool_use', czas,
                          {'nazwa': blok.get('name') or 'narzędzie',
                           'wejscie': t}, len(surowe), ob)
                elif tb == 'tool_result':
                    surowa = blok.get('content')
                    if isinstance(surowa, list):
                        surowa = '\n'.join(
                            str(c.get('text', '')) if isinstance(c, dict)
                            else str(c) for c in surowa)
                    surowa = surowa if surowa is not None else ''
                    t, ob = przytnij(surowa)
                    dodaj('narzedzie', 'tool_result', czas,
                          {'wynik': t, 'blad': bool(blok.get('is_error'))},
                          len(str(surowa)), ob)
    return zdarzenia, total


def obsluz_transkrypt(handler, session_id: str) -> None:
    """GET /api/czat-konfig/transkrypt/<sid>?katalog=&limit=&od= —
    sparsowany transkrypt sesji Harveya (role, czasy, treści)."""
    sid = _czysty_sid(session_id)
    if not sid:
        handler._json({'ok': False,
                       'blad': 'Nieprawidłowy identyfikator sesji.'}, 400)
        return
    q = _q(handler)
    slug_param = (q.get('katalog') or [''])[0].strip()
    slug = _slug_projektu(slug_param) if slug_param else None
    if slug_param and slug is None:
        handler._json({'ok': False, 'blad': 'Katalog spoza białej listy.'},
                      404)
        return
    limit = _q_int(q, 'limit', 500, 1, LIMIT_ZDARZEN)
    od = _q_int(q, 'od', 0, 0, 10 ** 9)
    plik = _znajdz_transkrypt(sid, slug)
    if plik is None:
        handler._json({'ok': False,
                       'blad': 'Transkrypt tej sesji nie istnieje.'}, 404)
        return
    try:
        zdarzenia, total = _zdarzenia_transkryptu(plik, od, limit)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Odczyt transkryptu: {blad}'},
                      500)
        return
    nastepny = (od + len(zdarzenia)) \
        if (od + len(zdarzenia)) < total else None
    handler._json({'ok': True, 'sesja': sid, 'plik': str(plik),
                   'liczba_zdarzen_total': total, 'zdarzenia': zdarzenia,
                   'od_nastepny': nastepny})


def obsluz_sesje_usun(handler, dane: dict) -> None:
    """POST /api/czat-konfig/sesje-usun — {sid, katalog?} → przeniesienie
    transkryptu do projects/<slug>/_kosz/ (NIGDY twarde rm)."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    sid = _czysty_sid(dane.get('sid'))
    if not sid or sid != str(dane.get('sid') or '').strip():
        handler._json({'ok': False,
                       'blad': 'Nieprawidłowy identyfikator sesji '
                               '(dozwolone: [A-Za-z0-9-]).'}, 400)
        return
    slug_param = str(dane.get('katalog') or '').strip()
    slug = _slug_projektu(slug_param) if slug_param else None
    if slug_param and slug is None:
        handler._json({'ok': False, 'blad': 'Katalog spoza białej listy.'},
                      404)
        return
    plik = _znajdz_transkrypt(sid, slug)
    if plik is None:
        handler._json({'ok': False,
                       'blad': 'Transkrypt tej sesji nie istnieje.'}, 404)
        return
    try:
        ts = datetime.now().strftime('%Y%m%d-%H%M%S')
        kosz = plik.parent / '_kosz'
        kosz.mkdir(parents=True, exist_ok=True)
        cel = kosz / f'{ts}-{plik.name}'
        licznik = 1
        while cel.exists():
            cel = kosz / f'{ts}-{licznik}-{plik.name}'
            licznik += 1
        shutil.move(str(plik), str(cel))
    except OSError as blad:
        handler._json({'ok': False,
                       'blad': f'Przeniesienie do kosza: {blad}'}, 500)
        return
    handler._json({'ok': True, 'sesja': sid, 'kosz': str(cel)})


def obsluz_eksport(handler, session_id: str) -> None:
    """GET /api/czat-konfig/eksport/<sid>?katalog= — transkrypt sesji jako
    plik .md do pobrania (wypowiedzi Operatora i Harveya; narzędzia i
    myślenie pominięte — eksport czytelniczy)."""
    sid = _czysty_sid(session_id)
    if not sid:
        handler._json({'ok': False,
                       'blad': 'Nieprawidłowy identyfikator sesji.'}, 400)
        return
    q = _q(handler)
    slug_param = (q.get('katalog') or [''])[0].strip()
    slug = _slug_projektu(slug_param) if slug_param else None
    if slug_param and slug is None:
        handler._json({'ok': False, 'blad': 'Katalog spoza białej listy.'},
                      404)
        return
    plik = _znajdz_transkrypt(sid, slug)
    if plik is None:
        handler._json({'ok': False,
                       'blad': 'Transkrypt tej sesji nie istnieje.'}, 404)
        return
    try:
        zdarzenia, _total = _zdarzenia_transkryptu(plik, 0, LIMIT_ZDARZEN)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Odczyt transkryptu: {blad}'},
                      500)
        return
    linie = [f'# Danaco Harvey — transkrypt sesji {sid}', '',
             f'_Wyeksportowano: '
             f'{datetime.now().isoformat(timespec="seconds")}_', '']
    for z in zdarzenia:
        if z['typ'] != 'text':
            continue
        kto = 'Właściciel' if z['rola'] == 'operator' else 'Harvey'
        czas = f" · {z['czas']}" if z.get('czas') else ''
        linie.append(f'**{kto}**{czas}')
        linie.append('')
        linie.append(str(z['tresc']))
        linie.append('')
        linie.append('---')
        linie.append('')
    dane = '\n'.join(linie).encode('utf-8')
    try:
        handler._set_headers(200, 'text/markdown; charset=utf-8', {
            'Content-Disposition':
                f'attachment; filename="harvey-{sid}.md"',
            'Content-Length': str(len(dane)),
        })
        handler.wfile.write(dane)
    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
        pass


# ═══════════════════════════════════════════════════════════════════════════
# 7. LOGI — audyt aplikacji + dziennik obserwatora
# ═══════════════════════════════════════════════════════════════════════════

def _ogon_logu(plik: Path, limit: int) -> list[str]:
    """Ostatnie `limit` niepustych linii pliku logu (od najnowszej)."""
    try:
        with plik.open('r', encoding='utf-8', errors='replace') as fh:
            linie = [ln.rstrip('\n') for ln in fh if ln.strip()]
    except OSError:
        return []
    return list(reversed(linie[-limit:]))


def obsluz_audyt(handler) -> None:
    """GET /api/czat-konfig/audyt?limit= — ogon _audit.log parsowany na
    {czas, zdarzenie, szczegoly} (format: ISO8601 | zdarzenie | szczegóły)."""
    q = _q(handler)
    limit = _q_int(q, 'limit', 500, 1, 2000)
    wpisy = []
    for linia in _ogon_logu(AUDIT_LOG, limit):
        czesci = linia.split(' | ', 2)
        if len(czesci) == 3:
            wpisy.append({'czas': czesci[0].strip(),
                          'zdarzenie': czesci[1].strip(),
                          'szczegoly': czesci[2].strip()})
        else:
            wpisy.append({'czas': None, 'zdarzenie': 'surowa-linia',
                          'szczegoly': linia})
    handler._json({'ok': True, 'plik': str(AUDIT_LOG),
                   'istnieje': AUDIT_LOG.is_file(), 'wpisy': wpisy,
                   'liczba': len(wpisy)})


def obsluz_dziennik_obserwatora(handler) -> None:
    """GET /api/czat-konfig/dziennik-obserwatora?limit= — ogon logu
    obserwatora zleceń, jeśli plik istnieje. Obserwator loguje na stdout
    (journald jednostki danaco-hub-obserwator) — brak pliku nie jest
    błędem: pusta lista z notą."""
    q = _q(handler)
    limit = _q_int(q, 'limit', 200, 1, 2000)
    if not OBSERWATOR_LOG.is_file():
        handler._json({'ok': True, 'plik': str(OBSERWATOR_LOG),
                       'istnieje': False, 'wpisy': [], 'liczba': 0,
                       'nota': 'Obserwator zleceń loguje na stdout (journald '
                               'jednostki danaco-hub-obserwator) — plik logu '
                               'nie istnieje. Podgląd: journalctl -u '
                               'danaco-hub-obserwator (poza Hubem).'})
        return
    wpisy = []
    for linia in _ogon_logu(OBSERWATOR_LOG, limit):
        czesci = linia.split(' | ', 1)
        if len(czesci) == 2:
            wpisy.append({'czas': czesci[0].strip(),
                          'tresc': czesci[1].strip()})
        else:
            wpisy.append({'czas': None, 'tresc': linia})
    handler._json({'ok': True, 'plik': str(OBSERWATOR_LOG),
                   'istnieje': True, 'wpisy': wpisy, 'liczba': len(wpisy)})
