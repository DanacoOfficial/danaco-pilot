#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Danaco Pilot (osobne okno platformy).

Backend modułu: jedna wiadomość Operatora = jedno wywołanie Claude Code
w katalogu roboczym i reżimie uprawnień nadanym per wiadomość.
Stdlib only.

Endpointy, warstwy egzekwowania uprawnień i format dziennika biegów:
robocze/audyt-pilot/12-decyzje-backend.md.
"""
from __future__ import annotations

import base64
import collections
import fcntl
import hashlib
import json
import logging
import os
import queue
import re
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import urllib.parse
from datetime import datetime, timedelta
from pathlib import Path

import miejsce_code_cli

# ── ustalenie audytu „Moduł nie ma kanału diagnostycznego” krok 2: kanał diagnostyczny ────────────────────────────────────────
# Zasada: logujemy, nie przerywamy — klauzula `except` zachowuje dotychczasowe
# miękkie zachowanie, dochodzi wyłącznie zapis przyczyny. Awaryjny handler na
# stderr zakładamy tylko wtedy, gdy nikt inny go nie skonfigurował.
# Patrz 12-decyzje-backend.md.
log = logging.getLogger('danaco.pilot')
if not logging.getLogger().handlers and not log.handlers:
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter(
        '%(asctime)s %(levelname)s [%(name)s] %(message)s'))
    log.addHandler(_h)
    log.setLevel(logging.INFO)
    log.propagate = False


# ── T0 krok 2: trwała sesja strumieniowa — za FLAGĄ, domyślnie WYŁĄCZONA ────
# OFF → obsluz_czat działa bajtowo jak dotąd; ON + id_rozmowy → jeden żywy
# proces `claude` per rozmowa, wyjście istniejącym SSE.
# Patrz 12-decyzje-backend.md.
_STRUMIEN_WLACZONY = str(os.environ.get('DANACO_EADMIN_STREAM', '')
                         ).strip().lower() in ('1', 'true', 'tak', 'on', 'yes')
try:  # lazy/miękko: brak modułu NIE może wywalić backendu
    import _eadmin_strumien
except Exception:  # noqa: BLE001 — celowo szeroko (ImportError i pochodne)
    _eadmin_strumien = None

BASE = Path(__file__).parent                       # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja
HUB_ROOT = BASE.parent                             # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub
KONFIGURACJA = HUB_ROOT / 'konfiguracja'
PLIK_INSTRUKCJI = KONFIGURACJA / 'instrukcja-eadmin.txt'
PLIK_TOZSAMOSC = KONFIGURACJA / 'tozsamosc-rozmowcy.txt'
PLIK_HARNESS = KONFIGURACJA / 'harness-eadmin.json'
MIEJSCE_BIEGU = 'pilot/hub-eadmin'                 # konfiguracja Code CLI biegu w danaco-config
MIEJSCE_STRUMIENIA = 'pilot/hub-eadmin-strumien'   # konfiguracja Code CLI trwałej sesji
PLIK_KONTRAKTOWA = KONFIGURACJA / 'instrukcja-kontraktowa-eadmin.txt'
PLIK_MCP_EADMIN = KONFIGURACJA / 'mcp-eadmin.json'
KATALOG_AGENTOW = KONFIGURACJA / 'agenci-eadmin'
# narzędzia przełączalne PER SESJA (deny gołej nazwy usuwa narzędzie z kontekstu)
NARZEDZIA_PRZELACZALNE = (
    'WebSearch', 'WebFetch', 'Agent', 'Workflow', 'Skill', 'ToolSearch',
    'NotebookEdit', 'TaskCreate', 'TaskGet', 'TaskList', 'TaskOutput',
    'TaskStop', 'TaskUpdate', 'CronCreate', 'CronDelete', 'CronList',
    'ScheduleWakeup', 'Monitor', 'SendMessage', 'PushNotification',
    'RemoteTrigger', 'EnterWorktree', 'ExitWorktree', 'DesignSync',
    'ReportFindings')
PLIK_HOSTOW = KONFIGURACJA / 'eadmin-hosty.json'   # host/alias PC Operatora
# Pamięć Danaco Pilota — OSOBNY katalog z odrębnym prefiksem: izolacja
# jednokierunkowa wobec czatu bocznego i obserwatora.
# Stare ścieżki pamiec-eadmin i _eadmin_zadania to DOWIĄZANIA SYMBOLICZNE
# (zgodność wsteczna) — NIE usuwać.
PAMIEC_EADMIN = HUB_ROOT / 'danaco-pilot'
PLIK_DZIENNIKA = PAMIEC_EADMIN / 'dziennik-eadmin.jsonl'
PLIK_HTML = BASE / 'eadmin.html'

# Korzenie dozwolone dla przeglądarki drzewa ORAZ dla katalogu roboczego
# i katalogów dodatkowych — poza nimi 400 (środowisko zamknięte).
# Audyt 07.10.2026: po przeprowadzce '/srv' (dawny korzeń aplikacji) wskazywało
# surowy dysk danych — zastąpione układem /danaco-server/danaco-projects i /danaco-server/danaco-services.
KORZENIE_DOZWOLONE = ('/danaco-server/danaco-projects', '/danaco-server/danaco-services', '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/home', '/etc', '/var/log')

MODELE = ('haiku', 'sonnet', 'opus', 'claude-opus-5', 'fable')
# Decyzja Operatora 14.10.2026: wszyscy agenci Danaco Core działają na Opus 5.5.
# Wybór z okna przechodzi walidację (MODELE), ale do CLI zawsze idzie ten model.
MODEL_WYMUSZONY = 'claude-opus-5-5'
EFFORTY = ('low', 'medium', 'high', 'xhigh', 'max')
TRYBY_UPRAWNIEN = ('default', 'acceptEdits', 'plan', 'auto', 'dontAsk',
                   'bypassPermissions')
LIMIT_DOMYSLNY_S = 600
LIMIT_MIN_S, LIMIT_MAX_S = 30, 3600
# ustalenie audytu „Treść wiadomości Operatora trafia do `argv`”: tresc wiadomosci idzie do argv procesu claude, a jadro limituje
# pojedynczy argument execve do 128 KiB (MAX_ARG_STRLEN). Powyzej tego
# progu bieg padal komunikatem 'Uruchomienie: [Errno 7] Argument list
# too long'. Prog ponizej limitu jadra, z zapasem na reszte argv.
LIMIT_WIADOMOSCI_B = 100_000
SSE_KEEPALIVE_S = 15
# P2-5: kolejka zdarzen biegu bez sufitu rosla liniowo, gdy zaden klient SSE
# nie odbieral — przy MemoryMax=infinity konczylo sie to OOM maszyny. Przy
# przepelnieniu porzucamy NAJSTARSZE zdarzenia: `koniec` zawsze ma sie gdzie
# zmiescic. Patrz 12-decyzje-backend.md.
SSE_KOLEJKA_MAX = 5000
SSE_KOLEJKA_UPUST = 500     # ile najstarszych zdarzen porzucamy przy pelnej
LIMIT_SKROTU = 220          # skróty wejść/wyników narzędzi w zdarzeniach SSE
LIMIT_POZYCJI_DRZEWA = 500

# Audyt 07.10.2026: VPS danaco-data, danaco-web i danaco-system wyłączone
# (przeprowadzka na danaco-server). Programy Danaco są WYŁĄCZNIE na danaco-nexus
# (/danaco-nexus/danaco-programs) — dostęp przez MCP danaco-programy albo ssh danaco-nexus.
SSH_DANACO_NEXUS = 'ssh danaco-nexus'

HOSTY_DOMYSLNE = {
    'danaco-system': {'etykieta': 'danaco-server (lokalny)', 'dostep': 'lokalny'},
    'danaco-nexus':  {'etykieta': 'danaco-nexus (programy)',
                      'dostep': SSH_DANACO_NEXUS},
    'komputer-operatora': {
        'etykieta': 'Komputer Właściciela (Windows)',
        # Miejsce na host/alias po zainstalowaniu OpenSSH na PC —
        # dopóki puste, UI pokazuje stan „wymaga konfiguracji".
        'dostep': '',
        'podpowiedz': ('Wymaga instalacji serwera OpenSSH na komputerze '
                       'Właściciela (Windows: Ustawienia → System → Funkcje '
                       'opcjonalne → „Serwer OpenSSH", uruchomienie usługi '
                       'sshd), a następnie wpisania hosta/aliasu w polu '
                       '„dostep" pliku konfiguracja/eadmin-hosty.json '
                       '(np. "ssh operator@10.66.0.10").'),
    },
}


# ── rejestr biegów ───────────────────────────────────────────────────────────
# id_biegu → słownik biegu: {'proces': Popen, 'kolejka': Queue[(event, dane)],
# 'przerwano': bool, 'zakonczony': bool, 'start': monotonic}. Wzór blokady
# jak _BIEGI w hub_czat.py; kolejka w pamięci drenowana przez endpoint SSE.
_BIEGI: dict[str, dict] = {}
_biegi_blokada = threading.Lock()

# ── P2-19: rezerwacje identyfikatorow biegu ─────────────────────────────────
# Kontrola „czy id_biegu trwa" i wstawienie wpisu do _BIEGI dzieli
# kilkadziesiat linii — dwa rownolegle POST-y startowaly DWA procesy.
# Rezerwacja zajmuje identyfikator ATOMOWO, a termin waznosci chroni przed
# trwalym zablokowaniem.
_REZERWACJE_BIEGOW: dict[str, float] = {}
_REZERWACJA_TTL_S = 60.0


def _zajmij_id_biegu(id_biegu: str) -> bool:
    """Atomowo rezerwuje id_biegu. False → identyfikator juz zajety (409)."""
    teraz = time.monotonic()
    with _biegi_blokada:
        for klucz in [k for k, do in _REZERWACJE_BIEGOW.items() if do < teraz]:
            _REZERWACJE_BIEGOW.pop(klucz, None)
        if id_biegu in _BIEGI or id_biegu in _REZERWACJE_BIEGOW:
            return False
        _REZERWACJE_BIEGOW[id_biegu] = teraz + _REZERWACJA_TTL_S
        return True


def _zwolnij_id_biegu(id_biegu: str) -> None:
    """Zwalnia rezerwacje (nieudany start biegu)."""
    with _biegi_blokada:
        _REZERWACJE_BIEGOW.pop(id_biegu, None)


def _zarejestruj_bieg(id_biegu: str, bieg: dict) -> None:
    """Wstawia bieg do rejestru i zdejmuje jego rezerwacje — pod JEDNA
    blokada, zeby miedzy tymi krokami nie bylo okna na duplikat."""
    with _biegi_blokada:
        _BIEGI[id_biegu] = bieg
        _REZERWACJE_BIEGOW.pop(id_biegu, None)

# ── T0 krok 2: rejestr TRWAŁYCH sesji strumieniowych ────────────────────────
# klucz = id_rozmowy → wpis sesji (obiekt, znacznik czasu, katalog, odcisk
# kontekstu, pliki tmp, aktywny bieg). Jeden żywy proces `claude` per rozmowa.
# Patrz 12-decyzje-backend.md.
_SESJE_STRUMIENIOWE: dict[str, dict] = {}
_sesje_blokada = threading.Lock()
_SESJA_IDLE_S = 1800  # sesja bezczynna dłużej niż to → zamykana i usuwana


# ── Konto Danaco Pilota (osobne od Harveya) ──────────────────────────────
# Osobny katalog konfiguracji i token OAuth konta Danaco Pilota. Proces
# nadpisuje CLAUDE_CONFIG_DIR i CLAUDE_CODE_OAUTH_TOKEN, żeby pracować na
# SWOJEJ subskrypcji, a nie na koncie domyślnym.
KONFIG_EADMIN = Path('/danaco-server/danaco-projects/danaco-pilot/environments/production/data/claude-profiles/eadmin')
PLIK_TOKENU_EADMIN = KONFIG_EADMIN / 'oauth-token'

# ── E-1: transkrypt natywnych sesji CLI (parytet Claude Code) ──────────────
# Katalog transkryptow .jsonl generowanych przez sam proces claude.
# UWAGA BEZPIECZENSTWA: zawiera .credentials.json/oauth-token i NIE WOLNO go
# dodac do KORZENIE_DOZWOLONE — endpointy tej sekcji maja wlasna, waska biala
# liste tylko dla plikow *.jsonl.
KATALOG_PROJEKTOW_EADMIN = KONFIG_EADMIN / 'projects'
LIMIT_ZDARZEN_TRANSKRYPTU = 2000
LIMIT_ZNAKOW_ZDARZENIA = 50_000


def _srodowisko_eadmin(miejsce: miejsce_code_cli.PolecenieMiejsca | None = None) -> dict:
    """Środowisko procesu Claude Danaco Pilota z jego kontem.

    Katalog konfiguracji i token pochodzą z aktywnej subskrypcji kanału
    'eadmin'. Import _subskrypcje jest miękki: brak lub awaria modułu →
    powrót do KONFIG_EADMIN i PLIK_TOKENU_EADMIN. Token nie jest logowany.
    """
    srod = dict(os.environ)
    if miejsce is not None:
        srod.update(miejsce.zmienne_biegu())
    srod.setdefault('HOME', str(Path.home()))
    if miejsce is not None and miejsce.launcher:
        # Launcher wspólny składa środowisko sam i bierze poświadczenie z bramy API; token ani katalog konfiguracji
        # kanału nie przechodzą (konto kanału przypina brama).
        return srod

    katalog = str(KONFIG_EADMIN)
    token = None
    try:
        import _subskrypcje  # lazy — brak modułu nie może wywalić kanału
        rozw = _subskrypcje.resolwuj('eadmin')
        katalog = rozw['katalog']
        token = rozw['token']
    except Exception:
        # Fail-safe: dzisiejsze zachowanie (katalog domyślny + token z pliku).
        katalog = str(KONFIG_EADMIN)
        try:
            plik_token = PLIK_TOKENU_EADMIN.read_text(encoding='utf-8').strip()
            token = plik_token or None
        except OSError:
            token = None

    # HARNESS Z USTAWIEŃ HUBA: zmienne środowiskowe procesu claude pochodzą
    # z konfiguracja/harness-eadmin.json (sekcja "env") — edytowalne bez zmian
    # w kodzie; tam m.in. wyłączenia skilli Anthropic i auto-pamięci harnessu.
    try:
        for k, v in (_harness().get('env') or {}).items():
            srod[str(k)] = str(v)
    except Exception:  # noqa: BLE001 — zla konfiguracja nie ubija biegu
        # P2 (milczace bloki): bieg szedl wtedy BEZ zmiennych harnessu,
        # a Operator nie mial jak sie o tym dowiedziec.
        log.exception('HARNESS: nie nalozono sekcji env z %s', PLIK_HARNESS)
    srod['CLAUDE_CONFIG_DIR'] = katalog
    if token:
        srod['CLAUDE_CODE_OAUTH_TOKEN'] = token
    else:
        # Nie ustawiamy klucza — i usuwamy ewentualny odziedziczony token,
        # aby stara wartość nie przeciekła do procesu na cudzej subskrypcji.
        srod.pop('CLAUDE_CODE_OAUTH_TOKEN', None)
    return srod


_HARNESS_CACHE = {'mtime': None, 'dane': {}}


def _harness() -> dict:
    """Konfiguracja HARNESSU biegu z ustawień Danaco Hub (harness-eadmin.json).

    Pola: env, argumenty_cli, allow/deny, settings (scalane 1:1 do pliku
    --settings). Ładowana per mtime; brak lub uszkodzony plik → pusto,
    czyli zachowanie bazowe."""
    try:
        st = PLIK_HARNESS.stat()
    except OSError:
        _HARNESS_CACHE['mtime'] = None
        _HARNESS_CACHE['dane'] = {}
        return {}
    if _HARNESS_CACHE['mtime'] != st.st_mtime:
        try:
            dane = json.loads(PLIK_HARNESS.read_text(encoding='utf-8'))
            _HARNESS_CACHE['dane'] = dane if isinstance(dane, dict) else {}
        except Exception:  # noqa: BLE001 — zła konfiguracja nie może ubić czatu
            _HARNESS_CACHE['dane'] = {}
        _HARNESS_CACHE['mtime'] = st.st_mtime
    return _HARNESS_CACHE['dane']


def _zrodla_skilli() -> dict:
    """Wykaz skilli z katalogu przejściowego: nazwa → katalog z SKILL.md.

    Obsługuje gołe skille (SKILL.md w korzeniu wpisu) i paczki wtyczek
    (…/skills/<nazwa>/SKILL.md)."""
    baza = HUB_ROOT / 'eadmin-skille'
    zrodla: dict = {}
    try:
        for w in sorted(baza.iterdir()):
            if not w.is_dir() or w.name.startswith('_'):
                continue
            if (w / 'SKILL.md').is_file():
                zrodla[w.name] = w
                continue
            for wzor in ('skills/*/SKILL.md', '*/skills/*/SKILL.md'):
                for sk in w.glob(wzor):
                    zrodla[sk.parent.name] = sk.parent
    except OSError:
        pass
    return zrodla


def _runtime_kompletny(rt, zrodla, agenci) -> bool:
    """P1-4: czy katalog wtyczki runtime istnieje i zawiera KOMPLET wpisow.
    Uzywane, by nie odbudowywac (a wiec i nie kasowac) katalogu, ktory moze
    byc wlasnie czytany przez rownolegly bieg."""
    try:
        if not (rt / '.claude-plugin' / 'plugin.json').is_file():
            return False
        for nazwa in zrodla:
            if not (rt / 'skills' / nazwa).exists():
                return False
        for pa in agenci:
            if not (rt / 'agents' / pa.name).is_file():
                return False
        return True
    except OSError:
        return False


def _przebuduj_skille_runtime(wybrane: list | None) -> str | None:
    """Buduje wtyczkę runtime dla WYBRANEGO zestawu skilli (per sesja).

    Do biegu trafiają wyłącznie skille zaznaczone w karcie; wybrane=None →
    wszystkie (zgodność wstecz), pusta lista → None. Każdy zestaw ma własny
    katalog _runtime-<hash>, żeby równoległe biegi sobie nie nadeptywały."""
    zrodla = _zrodla_skilli()
    if wybrane is not None:
        zrodla = {n: k for n, k in zrodla.items() if n in set(wybrane)}
    agenci = []
    try:
        agenci = sorted(KATALOG_AGENTOW.glob('*.md'))
    except OSError:
        pass
    if not zrodla and not agenci:
        return None
    baza = HUB_ROOT / 'eadmin-skille'
    # P1-4: odcisk liczony z ZAWARTOSCI (nazwa + mtime + rozmiar SKILL.md oraz
    # lista agentow), nie z samych nazw skilli. Ten sam odcisk = ta sama
    # zawartosc, wiec katalog mozna BEZPIECZNIE wspoldzielic miedzy
    # rownoleglymi biegami zamiast kasowac go przy kazdym starcie.
    skladniki = []
    for nazwa in sorted(zrodla):
        try:
            st_sk = (zrodla[nazwa] / 'SKILL.md').stat()
            skladniki.append(f'{nazwa}:{int(st_sk.st_mtime)}:{st_sk.st_size}')
        except OSError:
            skladniki.append(f'{nazwa}:?')
    for pa in agenci:
        try:
            st_ag = pa.stat()
            skladniki.append(
                f'a/{pa.name}:{int(st_ag.st_mtime)}:{st_ag.st_size}')
        except OSError:
            skladniki.append(f'a/{pa.name}:?')
    skrot = hashlib.sha1('|'.join(skladniki).encode()).hexdigest()[:12]
    rt = baza / f'_runtime-{skrot}'
    try:
        # Sprzatanie starych zestawow (bez biezacego). P1-4: prog podniesiony
        # ponad maksymalny limit biegu — przy progu 3600 s bieg u granicy
        # LIMIT_MAX_S tracil wtyczke pod soba.
        for w in baza.glob('_runtime*'):
            if w.name != rt.name and w.is_dir():
                try:
                    if time.time() - w.stat().st_mtime > LIMIT_MAX_S + 600:
                        shutil.rmtree(w, ignore_errors=True)
                except OSError:
                    pass
    except OSError:
        pass
    # P1-4: katalog biezacego zestawu NIE jest kasowany. Jesli istnieje i jest
    # kompletny — uzywamy go; odswiezamy tylko mtime, zeby petla wiekowa nie
    # zebrala zestawu bedacego w ciaglym uzyciu.
    if _runtime_kompletny(rt, zrodla, agenci):
        try:
            os.utime(rt, None)
        except OSError:
            pass
        return str(rt)
    # Budowa do katalogu tymczasowego i atomowa podmiana przez rename —
    # rownolegly bieg nigdy nie widzi katalogu w stanie posrednim.
    tmp_rt = baza / (f'_runtime-{skrot}.tmp-{os.getpid()}-'
                     f'{threading.get_ident()}')
    try:
        shutil.rmtree(tmp_rt, ignore_errors=True)
        (tmp_rt / '.claude-plugin').mkdir(parents=True)
        (tmp_rt / '.claude-plugin' / 'plugin.json').write_text(json.dumps({
            'name': 'danaco-skille',
            'description': 'Skille wybrane przez Operatora dla tej sesji',
            'version': '1.0.0'}, ensure_ascii=False), encoding='utf-8')
        (tmp_rt / 'skills').mkdir()
        for nazwa, kat in zrodla.items():
            os.symlink(kat, tmp_rt / 'skills' / nazwa)
        if agenci:
            (tmp_rt / 'agents').mkdir()
            for pa in agenci:
                # kopiujemy (nie symlink) — loader agentów nie czyta dowiązań
                shutil.copy2(pa, tmp_rt / 'agents' / pa.name)
    except OSError:
        shutil.rmtree(tmp_rt, ignore_errors=True)
        return None
    try:
        os.rename(tmp_rt, rt)
    except OSError:
        # Katalog docelowy juz istnieje: albo zbudowal go rownolegly bieg
        # (wtedy jest kompletny i po prostu z niego korzystamy), albo zostal
        # niekompletny smiec po awarii — dopiero wtedy go podmieniamy.
        if _runtime_kompletny(rt, zrodla, agenci):
            shutil.rmtree(tmp_rt, ignore_errors=True)
            return str(rt)
        try:
            shutil.rmtree(rt, ignore_errors=True)
            os.rename(tmp_rt, rt)
        except OSError:
            shutil.rmtree(tmp_rt, ignore_errors=True)
            return None
    return str(rt)


def _mcp_konfig_biegu(konektory_wylaczone: list) -> str | None:
    """Filtruje konfiguracja/mcp-eadmin.json wg wyłączeń Operatora (per sesja).

    Brak pliku / brak serwerów po filtrze → None. Wynik zapisywany do pliku
    tymczasowego (bieg czyta go raz przy starcie procesu)."""
    try:
        dane = json.loads(PLIK_MCP_EADMIN.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    serwery = dane.get('mcpServers')
    if not isinstance(serwery, dict) or not serwery:
        return None
    wybrane = {n: v for n, v in serwery.items()
               if n not in set(konektory_wylaczone or [])}
    if not wybrane:
        return None
    fd, sciezka = tempfile.mkstemp(prefix='eadmin-mcp-', suffix='.json')
    with os.fdopen(fd, 'w', encoding='utf-8') as fh:
        json.dump({'mcpServers': wybrane}, fh, ensure_ascii=False)
    return sciezka


def obsluz_konektory_wykaz(handler) -> None:
    """GET /api/eadmin/konektory-wykaz — nazwy serwerów MCP z konfiguracji."""
    try:
        dane = json.loads(PLIK_MCP_EADMIN.read_text(encoding='utf-8'))
        nazwy = sorted((dane.get('mcpServers') or {}).keys())
    except (OSError, ValueError):
        nazwy = []
    handler._json({'ok': True, 'konektory': nazwy})


def obsluz_skille_wykaz(handler) -> None:
    """GET /api/eadmin/skille-wykaz — nazwy skilli możliwych do włączenia."""
    handler._json({'ok': True, 'skille': sorted(_zrodla_skilli().keys())})


def _odcisk_konfiguracji() -> tuple:
    """mtime instrukcji/tożsamości/harnessu — zmiana w ustawieniach Huba musi
    ODTWORZYĆ trwałą sesję (prompt systemowy i harness zamrażane na starcie)."""
    wyn = []
    for pl in (PLIK_INSTRUKCJI, PLIK_TOZSAMOSC, PLIK_HARNESS,
               PLIK_KONTRAKTOWA, PLIK_MCP_EADMIN, KATALOG_AGENTOW,
               HUB_ROOT / 'eadmin-skille'):
        try:
            wyn.append(int(pl.stat().st_mtime))
        except OSError:
            wyn.append(0)
    # przełączenie SUBSKRYPCJI (konta) musi odtworzyć żywą sesję — inaczej
    # trwały proces jechałby dalej na starym koncie mimo zmiany w panelu
    try:
        import _subskrypcje
        wyn.append(_subskrypcje.resolwuj('eadmin')['katalog'])
    except Exception:
        wyn.append('')
    return tuple(wyn)


def _parsuj_effort(dane: dict) -> str:
    """Poziom wysiłku ('' = domyślny). Nieznana wartość → '' (miękko).

    P2-20: odrzucenie wartości zostawia ślad w dzienniku usługi.

    Poziom `ultracode` świadomie NIE jest w EFFORTY — to tryb sesji terminala
    interaktywnego, nie wartość flagi `--effort`. Pozycja do rozstrzygnięcia
    przez człowieka. Patrz 12-decyzje-backend.md."""
    surowe = str(dane.get('effort') or '').strip().lower()
    if surowe and surowe not in EFFORTY:
        log.warning('P2-20: odrzucony poziom wysilku %r (dozwolone: %s) — '
                    'bieg pojdzie bez flagi --effort',
                    surowe, ', '.join(EFFORTY))
        return ''
    return surowe


def _parsuj_srodowiska(dane: dict) -> tuple[list, str | None]:
    """Zwraca (lista_srodowisk_zdalnych, blad|None).

    Operator zaznacza fajkami WIELE środowisk ('srodowiska': [id, ...]);
    danaco-system (lokalne) jest zawsze dostępne i pomijane na liście.
    Kompatybilnie przyjmujemy też stare pojedyncze pole 'srodowisko'.
    Pusta lista = tylko lokalnie (dzisiejsze zachowanie)."""
    surowe = dane.get('srodowiska')
    if not isinstance(surowe, list):
        surowe = [dane.get('srodowisko')]
    idy = []
    for sid in surowe:
        sid = str(sid or '').strip()
        if sid and sid != 'danaco-system' and sid not in idy:
            idy.append(sid)
    if not idy:
        return [], None
    try:
        import _srodowiska
    except Exception:  # noqa: BLE001 — brak modułu nie może wywalić czatu
        return [], 'Moduł środowisk niedostępny na serwerze.'
    wynik = []
    for sid in idy:
        srod = _srodowiska.wg_id(sid)
        if srod is None:
            return [], f'Nieznane środowisko: {sid!r}.'
        if not srod.get('dostepne'):
            return [], (f'Środowisko „{srod.get("nazwa") or sid}” jest '
                        f'niedostępne: {srod.get("powod") or "brak połączenia"}.')
        if srod.get('typ') != 'ssh' or not srod.get('adres'):
            return [], (f'Środowisko „{srod.get("nazwa") or sid}” nie wspiera '
                        f'jeszcze biegów (typ: {srod.get("typ")}).')
        wynik.append(srod)
    return wynik, None


def _blok_srodowiska_zdalnego(srodowiska: list) -> str:
    """Doklejka do promptu: zaznaczone środowiska zdalne (fajki Operatora)."""
    if not srodowiska:
        return ''
    linie = ['\n\n[ŚRODOWISKA PRACY]',
             'Operator zaznaczył środowiska, na których masz pracować '
             '(logowanie kluczem, bez hasła):']
    for srod in srodowiska:
        linie.append(f'- „{srod.get("nazwa")}” (id: {srod.get("id")}): '
                     f'`ssh {srod.get("adres")}`')
    linie.append('Pracę na tych maszynach wykonuj przez ssh/scp; hostów '
                 'spoza tej listy i siatki danaco NIE dotykaj. Gdy zadanie '
                 'dotyczy plików, wykonuj je na właściwej maszynie zdalnej, '
                 'lokalnie na danaco-system tylko przygotowuj polecenia.')
    return '\n'.join(linie)


def _slug_projektu(katalog: str) -> str:
    """Nazwa katalogu projektu w profilu claude (projects/<slug>): / i . → -."""
    return re.sub(r'[^A-Za-z0-9_-]', '-', str(katalog))


def _przenies_transkrypt_sesji(sesja: str, katalog: str) -> bool:
    """KONTYNUACJA SESJI PO PRZEŁĄCZENIU KONTA.

    Transkrypty sesji (--resume) żyją w katalogu profilu konta. Gdy Operator
    przełączy subskrypcję, wznowienie nie znalazłoby transkryptu w nowym
    profilu — więc przed biegiem dogrywamy go kopią z profilu, w którym
    sesja powstała. Kopia (nie przeniesienie): oryginał zostaje nietknięty."""
    if not sesja:
        return False
    try:
        import _subskrypcje
        aktywny = Path(_subskrypcje.resolwuj('eadmin')['katalog'])
        slug = _slug_projektu(katalog)
        cel = aktywny / 'projects' / slug / f'{sesja}.jsonl'
        if cel.exists():
            return False
        for prof in _subskrypcje.lista_profili():
            zrodlo = Path(prof['katalog']) / 'projects' / slug / f'{sesja}.jsonl'
            if zrodlo.exists() and zrodlo != cel:
                cel.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(zrodlo, cel)
                return True
    except Exception:  # noqa: BLE001 — brak transkryptu obsłuży fallback resume
        pass
    return False


def _miejsce_eadmin(miejsce: str = MIEJSCE_BIEGU) -> miejsce_code_cli.PolecenieMiejsca:
    """Konfiguracja Code CLI biegu (pilot/hub-eadmin) albo trwałej sesji (pilot/hub-eadmin-strumien), pobierana przy każdym starcie:
    zmiana miejsca działa od następnej wiadomości."""
    return miejsce_code_cli.wczytaj(miejsce)


def _ustawienia_z_miejsca(miejsce: miejsce_code_cli.PolecenieMiejsca, ustawienia: dict) -> dict:
    """Ustawienia biegu: ustawienia miejsca jako podstawa, pod ustawieniami zbudowanymi z uprawnień i harnessu."""
    return miejsce_code_cli.scal_ustawienia(miejsce.ustawienia(), ustawienia)


def _czysty_id(wartosc) -> str:
    return re.sub(r'[^A-Za-z0-9_\-.]', '', str(wartosc or ''))[:80]


# P2-17: _katalogi_wykluczone() jest wolane przy KAZDYM sprawdzeniu sciezki
# (do 18 razy na jeden POST czatu) i za kazdym razem czyta profile z dysku.
# Wynik zmienia sie tylko przy ich edycji, wiec trzymamy go w buforze
# krotkotrwalym; fundament statyczny jest w kazdym wyniku, wiec bufor nie
# oslabia ochrony.
_WYKLUCZONE_TTL_S = 30.0
_wykluczone_bufor: dict = {'do': 0.0, 'zbior': None}
_wykluczone_blokada = threading.Lock()


def _katalogi_wykluczone() -> set:
    """Bufor wyniku _katalogi_wykluczone_swieze() na _WYKLUCZONE_TTL_S."""
    teraz = time.monotonic()
    with _wykluczone_blokada:
        zbior = _wykluczone_bufor['zbior']
        if zbior is not None and teraz < _wykluczone_bufor['do']:
            return zbior
    swieze = _katalogi_wykluczone_swieze()
    with _wykluczone_blokada:
        _wykluczone_bufor['zbior'] = swieze
        _wykluczone_bufor['do'] = time.monotonic() + _WYKLUCZONE_TTL_S
    return swieze


def _katalogi_wykluczone_swieze() -> set:
    """Zbiór realpath katalogów WYKLUCZONYCH z przeglądarki i z dostępu —
    zawierają sekrety (.credentials.json / oauth-token).

    Fundament statyczny (zawsze): KONFIG_EADMIN i oba katalogi .claude.
    Import _subskrypcje jest miękki, więc awaria modułu NIGDY nie zmniejsza
    wykluczenia. Patrz 12-decyzje-backend.md."""
    surowe = [str(KONFIG_EADMIN),
              '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/home/.claude',
              '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/claude-profiles/hub']
    try:
        import _subskrypcje  # lazy/miękko — brak modułu nie może wywalić kontroli
        for p in _subskrypcje.lista_profili():
            kat = (p or {}).get('katalog') if isinstance(p, dict) else None
            if kat:
                surowe.append(str(kat))
    except Exception:  # noqa: BLE001 — fail-safe: zachowaj wykluczenie statyczne
        pass
    wykluczone = set()
    for s in surowe:
        try:
            wykluczone.add(os.path.realpath(s))
        except (OSError, ValueError):
            continue
    return wykluczone


def _sciezka_dozwolona(sciezka: str) -> str | None:
    """Kanonizuje ścieżkę i sprawdza białą listę korzeni.
    Zwraca ścieżkę rzeczywistą albo None (poza środowiskiem)."""
    surowa = str(sciezka or '').strip()
    # Wymagamy ścieżki BEZWZGLĘDNEJ. Wejście względne zostałoby przez
    # os.path.realpath sklejone z katalogiem roboczym procesu backendu
    # (/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja) i mogłoby fałszywie przejść białą listę
    # korzeni — tak np. domena „hub.danaco-core.pl" rozwiązywała się do
    # /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja/hub.danaco-core.pl (mylący dead-end).
    if not surowa or not os.path.isabs(surowa):
        return None
    try:
        rzeczywista = os.path.realpath(surowa)
    except (OSError, ValueError):
        return None
    # Wykluczenie bezpieczenstwa: katalogi konfiguracji Claude zawieraja
    # sekrety, a leza fizycznie pod dozwolonymi korzeniami — bez tego
    # wykluczenia bylyby widoczne w przegladarce katalogow i mozliwe do
    # wybrania jako katalog roboczy biegu. Rowna wykluczonemu albo pod nim
    # → ODRZUC.
    for wykluczony in _katalogi_wykluczone():
        if rzeczywista == wykluczony or rzeczywista.startswith(wykluczony + '/'):
            return None
    for korzen in KORZENIE_DOZWOLONE:
        if rzeczywista == korzen or rzeczywista.startswith(korzen + '/'):
            return rzeczywista
    return None


# Nazwy plikow niosacych sekrety. Katalogi sekretow zatrzymuje
# _katalogi_wykluczone(), ale te pliki leza LUZEM pod dozwolonymi korzeniami
# (np. /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/.env z tokenem serwisowym) i sama biala lista korzeni
# ich nie blokuje. Dopasowanie po NAZWIE pliku, niezaleznie od katalogu.
PLIKI_SEKRETNE = frozenset({
    '.env', '.credentials.json', '.auth-sesje.json', 'oauth-token',
    'id_rsa', 'id_ed25519', 'id_ecdsa',
})
ROZSZERZENIA_SEKRETNE = ('.pem', '.key')


def _plik_sekretny(sciezka: str) -> bool:
    """True, gdy plik niesie sekret i NIE wolno wydac jego tresci przez HTTP."""
    dol = os.path.basename(str(sciezka or '')).lower()
    if dol in PLIKI_SEKRETNE or dol.startswith('.env.'):
        return True
    return dol.endswith(ROZSZERZENIA_SEKRETNE)


def _skrot(tekst, limit: int = LIMIT_SKROTU) -> str:
    tekst = re.sub(r'\s+', ' ', str(tekst or '')).strip()
    return tekst if len(tekst) <= limit else tekst[:limit - 1].rstrip() + '…'


def _skrot_wejscia(nazwa: str, wejscie: dict) -> str:
    """Jednolinijkowy opis wywołania narzędzia do transkryptu platformy."""
    wejscie = wejscie if isinstance(wejscie, dict) else {}
    if nazwa == 'Bash':
        return _skrot(wejscie.get('command'))
    if nazwa in ('Read', 'Write', 'Edit', 'NotebookEdit'):
        return _skrot(wejscie.get('file_path') or wejscie.get('notebook_path'))
    if nazwa in ('Grep', 'Glob'):
        czesci = [wejscie.get('pattern'), wejscie.get('path')]
        return _skrot(' — '.join(str(c) for c in czesci if c))
    if nazwa == 'Agent':
        return _skrot(wejscie.get('description') or wejscie.get('prompt'))
    try:
        return _skrot(json.dumps(wejscie, ensure_ascii=False))
    except (TypeError, ValueError):
        return ''


def _skrot_wyniku(zawartosc) -> str:
    """Skrót treści tool_result (string albo lista bloków tekstowych)."""
    if isinstance(zawartosc, str):
        return _skrot(zawartosc)
    if isinstance(zawartosc, list):
        czesci = []
        for blok in zawartosc:
            if isinstance(blok, dict) and blok.get('type') == 'text':
                czesci.append(str(blok.get('text') or ''))
        return _skrot(' '.join(czesci))
    return ''


# ── uprawnienia: plik ustawień permissions (warstwa TWARDA) ─────────────────

def _regula_sciezki(katalog: str) -> str:
    """Ścieżka absolutna w regule permissions — składnia `//…` jak
    w działających plikach konfiguracja/pamiec-tryby/*.settings.json."""
    return '//' + katalog.lstrip('/')


def _zbuduj_ustawienia(uprawnienia: dict, katalog: str,
                       dodatkowe: list[str],
                       narzedzia_wylaczone: list | None = None) -> dict:
    allow = ['Read', 'Grep', 'Glob']
    deny = []
    udost = uprawnienia.get('udostepnienie') or {}
    zapisywalne: list[str] = []
    if uprawnienia.get('zapis'):
        # pamiec-eadmin — własna pamięć aplikacji, w trybie RW zawsze pisalna
        zapisywalne += [katalog, str(PAMIEC_EADMIN), *dodatkowe]
    if udost.get('tryb') == 'rw' and udost.get('sciezka'):
        # katalog udostępniony przez Operatora w trybie RW — pisalny
        # niezależnie od trybu zapisu okna (jawna decyzja Operatora,
        # ograniczona do poddrzewa mirrora)
        zapisywalne.append(str(udost['sciezka']))
    if zapisywalne:
        for kat in zapisywalne:
            r = _regula_sciezki(kat)
            allow += [f'Write({r}/**)', f'Edit({r}/**)',
                      f'NotebookEdit({r}/**)']
        # Zapis poza regułami allow nie jest dopuszczany (tryb -p: brak
        # reguły = odmowa); newralgiczne lokalizacje dodatkowo jawnie:
        deny += ['Write(~/.claude/**)', 'Edit(~/.claude/**)',
                 'Write(~/.claude.json)', 'Edit(~/.claude.json)']
    else:
        deny += ['Write', 'Edit', 'NotebookEdit']
    if udost.get('tryb') == 'ro' and udost.get('sciezka'):
        # udostępnienie RO: zapis do mirrora jawnie zakazany także regułą
        # (obrona w głąb — drugą warstwą jest chmod a-w na mirrorze)
        r = _regula_sciezki(str(udost['sciezka']))
        deny += [f'Write({r}/**)', f'Edit({r}/**)', f'NotebookEdit({r}/**)']
    if uprawnienia.get('powloka'):
        # Bash bez ograniczenia ścieżkowego — pełne zaufanie (adnotacja w UI).
        allow.append('Bash')
    else:
        deny.append('Bash')
    # HARNESS Z USTAWIEŃ HUBA: dodatkowe reguły i klucze settings z
    # konfiguracja/harness-eadmin.json (attribution, hooks, includeGit…).
    h = _harness()
    for r in (h.get('allow') or []):
        if isinstance(r, str) and r and r not in allow:
            allow.append(r)
    for r in (h.get('deny') or []):
        if isinstance(r, str) and r and r not in deny:
            deny.append(r)
    for n in (narzedzia_wylaczone or []):
        if n in NARZEDZIA_PRZELACZALNE and n not in deny:
            deny.append(n)         # goła nazwa = narzędzie znika z kontekstu
    # BARIERA TOKENÓW (P0-1): katalogi konfiguracji kont Claude są niedostępne
    # w KAŻDYM biegu — także do odczytu i także gdy leżą pod katalogiem
    # roboczym. Reguła nie zależy od trybu zapisu ani od harnessu.
    for _tajny in sorted(_katalogi_wykluczone()):
        _r = _regula_sciezki(_tajny)
        for _n in ('Read', 'Write', 'Edit', 'NotebookEdit'):
            _reg = f'{_n}({_r}/**)'
            if _reg not in deny:
                deny.append(_reg)
    ustawienia = {'permissions': {'allow': allow, 'deny': deny}}
    if isinstance(h.get('settings'), dict):
        for k, v in h['settings'].items():
            if k != 'permissions':          # reguły wyłącznie przez allow/deny
                ustawienia[k] = v
    return ustawienia


def _zapisz_ustawienia_tmp(ustawienia: dict) -> Path:
    fd, nazwa = tempfile.mkstemp(prefix='eadmin-ustawienia-',
                                 suffix='.settings.json')
    with os.fdopen(fd, 'w', encoding='utf-8') as plik:
        json.dump(ustawienia, plik, ensure_ascii=False, indent=1)
    return Path(nazwa)


# ── prompt systemowy: instrukcja + blok [ŚRODOWISKO] (warstwa MIĘKKA) ──────

def _prefiks_tozsamosci() -> str:
    """Blok [TOŻSAMOŚĆ ROZMÓWCY] jako wstawka po instrukcji (pusty gdy brak)."""
    try:
        t = PLIK_TOZSAMOSC.read_text(encoding='utf-8').strip()
    except OSError:
        t = ''
    return ('\n\n' + t) if t else ''


def _blok_kontraktowy() -> str:
    """Dodatkowa INSTRUKCJA KONTRAKTOWA Danaco Pilota (z konfiguracji)."""
    try:
        t = PLIK_KONTRAKTOWA.read_text(encoding='utf-8').strip()
    except OSError:
        t = ''
    return ('\n\n' + t) if t else ''


def _tresc_instrukcji() -> str:
    try:
        return PLIK_INSTRUKCJI.read_text(encoding='utf-8').strip()
    except OSError:
        return ''


def _blok_srodowiska(katalog: str, uprawnienia: dict,
                     dodatkowe: list[str]) -> str:
    zapis = bool(uprawnienia.get('zapis'))
    powloka = bool(uprawnienia.get('powloka'))
    ssh = bool(uprawnienia.get('serwery_ssh'))
    opis_zapisu = ('RW — zapis dozwolony wyłącznie w katalogu roboczym '
                   'i katalogach dodatkowych' if zapis else
                   'RO — tylko odczyt, wszystkie zapisy plikowe '
                   'zablokowane technicznie')
    opis_powloki = ('tak' if powloka
                    else 'nie — narzędzie Bash zablokowane technicznie')
    linie = [
        '[ŚRODOWISKO] — stan na bieżącą wiadomość (nadrzędny wobec '
        'wcześniejszych ustaleń rozmowy):',
        f'- Katalog roboczy: {katalog}',
        f'- Tryb zapisu: {opis_zapisu}',
        f'- Powłoka (Bash): {opis_powloki}',
    ]
    if powloka:
        linie.append(
            '- Programy Danaco (grafika, wideo, dźwięk, 3D, dokumenty, '
            'kod, dane, web, devops, AI; ponad 1000 poleceń) są '
            'WYŁĄCZNIE na danaco-nexus; na tym serwerze ich nie ma i nie '
            'wolno ich tu instalować. Znajdziesz je i uruchomisz '
            'narzędziami MCP `danaco-programy` (szukaj → opis → uruchom), '
            'które liczą na nexusie i odsyłają wyniki.')
    if ssh:
        linie.append('- Dostęp SSH do serwerów: tak — danaco-nexus: '
                     f'{SSH_DANACO_NEXUS} (klucz skonfigurowany). VPS '
                     'danaco-data, danaco-web i danaco-system są wyłączone '
                     '(ich usługi działają na tym serwerze).')
        linie.append('- Programy Danaco są WYŁĄCZNIE na danaco-nexus '
                     '(/danaco-nexus/danaco-programs): szukaj ich i uruchamiaj narzędziami '
                     'MCP danaco-programy (szukaj → opis → uruchom) albo przez '
                     f'{SSH_DANACO_NEXUS}. Nie instaluj programów na tym serwerze.')
    else:
        linie.append('- Dostęp SSH do serwerów: nie.')
        if powloka:
            linie.append('  ZAKAZ: mimo dostępnej powłoki NIE wolno Ci '
                         'nawiązywać połączeń ssh/scp/rsync z żadnym hostem.')
    if dodatkowe:
        linie.append('- Katalogi dodatkowe (dostępne obok roboczego): '
                     + '; '.join(dodatkowe))
    else:
        linie.append('- Katalogi dodatkowe: brak.')
    udost = uprawnienia.get('udostepnienie') or {}
    if udost.get('sciezka'):
        if udost.get('tryb') == 'rw':
            linie.append(f"- Katalog udostępniony przez Właściciela z jego "
                         f"komputera: {udost['sciezka']} — tryb RW (odczyt "
                         f"i zapis); zmiany w nim wrócą na komputer "
                         f"Właściciela synchronizacją zwrotną.")
        else:
            linie.append(f"- Katalog udostępniony przez Właściciela z jego "
                         f"komputera: {udost['sciezka']} — tryb RO (TYLKO "
                         f"ODCZYT); jakikolwiek zapis, zmiana lub usunięcie "
                         f"w tym katalogu są ZABRONIONE i zablokowane "
                         f"technicznie.")
    linie.append(f'- Pamięć własna: {PAMIEC_EADMIN}/ '
                 + ('(RW — notatki .md, jeden fakt = jeden plik).' if zapis
                    else '(w trybie RO bez zapisu).')
                 + ' Pamięć czatu bocznego LexExpert '
                   '(/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec/** i akta spraw _pamiec/**) wolno '
                   'Ci CZYTAĆ do celów nadzoru; nie zapisujesz tam nic.')
    return '\n'.join(linie)


def _udostepnienie_wiadomosci(dane: dict) -> dict | None:
    """Aktywne udostępnienie katalogu Operatora dla rozmowy wskazanej
    polem `udostepnienie` żądania (hub_udostepnienia). Zwraca
    {'sciezka','tryb'} albo None; miękko — awaria modułu nie może
    zablokować czatu (bieg pójdzie wtedy bez udostępnienia)."""
    id_udost = _czysty_id(dane.get('udostepnienie'))
    if not id_udost:
        return None
    try:
        import hub_udostepnienia
        udo = hub_udostepnienia.aktywne('eadmin', id_udost)
    except Exception:  # noqa: BLE001 — celowo szeroko (moduł opcjonalny)
        return None
    if not udo:
        return None
    return {'sciezka': udo['sciezka'], 'tryb': udo['tryb']}


# ── dziennik ─────────────────────────────────────────────────────────────────
# P2-6: zapis szeregowany dwiema warstwami (blokada w procesie + flock) —
# przeplecione wiersze czynily rekord kosztu niesparsowalnym.
# P2-9: rotacja generacji, bo dziennik jest append-only bez konca.
DZIENNIK_MAX_B = 5 * 1024 * 1024      # prog rotacji biezacego dziennika
DZIENNIK_GENERACJE = 3                # ile generacji .1 … .N trzymamy
_dziennik_blokada = threading.Lock()


def _rotuj_dziennik_bez_blokady() -> None:
    """Roluje dziennik, gdy przekroczyl DZIENNIK_MAX_B. Wolane WYLACZNIE
    spod _dziennik_blokada. Best-effort — awaria rotacji nie moze przerwac
    zapisu rekordu."""
    try:
        if PLIK_DZIENNIKA.stat().st_size < DZIENNIK_MAX_B:
            return
    except OSError:
        return
    try:
        najstarsza = PLIK_DZIENNIKA.with_name(
            PLIK_DZIENNIKA.name + f'.{DZIENNIK_GENERACJE}')
        najstarsza.unlink(missing_ok=True)
        for i in range(DZIENNIK_GENERACJE - 1, 0, -1):
            zrodlo = PLIK_DZIENNIKA.with_name(PLIK_DZIENNIKA.name + f'.{i}')
            if zrodlo.exists():
                os.replace(zrodlo, PLIK_DZIENNIKA.with_name(
                    PLIK_DZIENNIKA.name + f'.{i + 1}'))
        os.replace(PLIK_DZIENNIKA,
                   PLIK_DZIENNIKA.with_name(PLIK_DZIENNIKA.name + '.1'))
        log.info('P2-9: dziennik %s zrolowany (prog %s B)',
                 PLIK_DZIENNIKA, DZIENNIK_MAX_B)
    except OSError:
        log.exception('P2-9: nieudana rotacja dziennika %s', PLIK_DZIENNIKA)


def _dopisz_dziennik(rekord: dict) -> None:
    try:
        # Serializacja PRZED otwarciem pliku: niesserializowalny rekord nie
        # moze zostawic po sobie pustego, zablokowanego deskryptora.
        wiersz = json.dumps(rekord, ensure_ascii=False) + '\n'
    except (TypeError, ValueError):
        log.exception('P1-5: rekord dziennika niesserializowalny')
        return
    try:
        PLIK_DZIENNIKA.parent.mkdir(parents=True, exist_ok=True)
        with _dziennik_blokada:
            _rotuj_dziennik_bez_blokady()
            with open(PLIK_DZIENNIKA, 'a', encoding='utf-8') as dz:
                try:
                    fcntl.flock(dz.fileno(), fcntl.LOCK_EX)
                except OSError:
                    # system plikow bez obslugi flock — zostaje sama blokada
                    # wewnatrzprocesowa (dotychczasowe zachowanie)
                    log.debug('P2-6: flock niedostepny dla %s',
                              PLIK_DZIENNIKA, exc_info=True)
                try:
                    dz.write(wiersz)
                    dz.flush()
                finally:
                    try:
                        fcntl.flock(dz.fileno(), fcntl.LOCK_UN)
                    except OSError:
                        pass
    except OSError:
        log.exception('P1-5: nie dopisano do dziennika %s', PLIK_DZIENNIKA)


# ── bieg: czytnik stream-json → kolejka zdarzeń SSE ─────────────────────────

def _wyslij(bieg: dict, zdarzenie: str, dane: dict) -> None:
    """Wklada zdarzenie do kolejki SSE biegu.

    P2-5: kolejka jest OGRANICZONA. Gdy nikt jej nie drenuje (brak
    podlaczonego klienta SSE), porzucamy paczke NAJSTARSZYCH zdarzen i
    wkladamy biezace — bieg nigdy sie na kolejce nie blokuje, a pamiec nie
    rosnie bez konca."""
    ladunek = (zdarzenie, json.dumps(dane, ensure_ascii=False))
    kolejka = bieg['kolejka']
    try:
        kolejka.put_nowait(ladunek)
        return
    except queue.Full:
        pass
    porzucone = 0
    while porzucone < SSE_KOLEJKA_UPUST:
        try:
            kolejka.get_nowait()
            porzucone += 1
        except queue.Empty:
            break
    bieg['porzucone_zdarzenia'] = (bieg.get('porzucone_zdarzenia') or 0) + porzucone
    log.warning('P2-5: kolejka SSE pelna (%s) — porzucono %s najstarszych '
                'zdarzen; nikt nie slucha strumienia biegu',
                SSE_KOLEJKA_MAX, porzucone)
    try:
        kolejka.put_nowait(ladunek)
    except queue.Full:
        # nie da sie zwolnic miejsca (drenaz odbiera i natychmiast oddaje) —
        # gubimy JEDNO zdarzenie zamiast blokowac watek biegu
        log.warning('P2-5: zdarzenie %s biegu porzucone — kolejka nadal pelna',
                    zdarzenie)


def _klasyfikuj_czynnosc(nazwa: str, wej: dict) -> tuple[str, str, str]:
    """Klasyfikacja czynności narzędziowej dla żywego podglądu w UI
    (zakładka „Czynności"): zwraca (operacja, plik, kategoria).
    operacja: odczyt/zapis/polecenie/subagent/siec/inne.
    kategoria ścieżki/polecenia: pamiec/log/git/readme/notatka/''."""
    plik = ''
    if nazwa in ('Read', 'Write', 'Edit', 'NotebookEdit'):
        plik = str(wej.get('file_path') or wej.get('notebook_path') or '')
    elif nazwa in ('Grep', 'Glob'):
        plik = str(wej.get('path') or '')
    if nazwa in ('Write', 'Edit', 'NotebookEdit'):
        operacja = 'zapis'
    elif nazwa in ('Read', 'Grep', 'Glob', 'LS'):
        operacja = 'odczyt'
    elif nazwa == 'Bash':
        operacja = 'polecenie'
    elif nazwa == 'Agent':
        operacja = 'subagent'
    elif nazwa in ('WebFetch', 'WebSearch'):
        operacja = 'siec'
    else:
        operacja = 'inne'
    kategoria = ''
    if nazwa == 'Bash':
        polecenie = str(wej.get('command') or '').strip()
        if polecenie == 'git' or polecenie.startswith('git '):
            kategoria = 'git'
        # Zadnej innej kategorii z tresci polecenia - dopasowywanie
        # podciagow (np. slowo 'memory' w argumentach) dawalo falszywe
        # plakietki (rewizja 16.07).
        return operacja, plik, kategoria
    dol = plik.lower()
    if dol:
        segmenty = [czesc for czesc in dol.split('/') if czesc]
        nazwa_pliku = segmenty[-1] if segmenty else ''
        if ('danaco-pilot' in segmenty or 'pamiec-eadmin' in segmenty
                or 'pamiec' in segmenty
                or nazwa_pliku == 'memory.md'):
            kategoria = 'pamiec'
        elif '.git' in segmenty:
            kategoria = 'git'
        elif nazwa_pliku.startswith('readme'):
            kategoria = 'readme'
        elif (nazwa_pliku.endswith('.log') or dol.startswith('/var/log/')
                or 'dziennik' in segmenty or 'logi' in segmenty):
            kategoria = 'log'
        elif nazwa_pliku.endswith('.md') or nazwa_pliku.endswith('.txt'):
            kategoria = 'notatka'
    return operacja, plik, kategoria


def _przetworz_linie(bieg: dict, linia: str) -> bool:
    """Jedno zdarzenie stream-json → zdarzenie SSE. True = był `result`."""
    try:
        zd = json.loads(linia)
    except ValueError:
        return False
    typ = zd.get('type')
    if typ == 'system' and zd.get('subtype') == 'init':
        bieg['sesja'] = zd.get('session_id') or bieg.get('sesja')
        _wyslij(bieg, 'init', {
            'model': zd.get('model'),
            'sesja': bieg.get('sesja'),
            'narzedzia': len(zd.get('tools') or []),
            'katalog': zd.get('cwd'),
        })
    elif typ == 'assistant':
        for blok in (zd.get('message') or {}).get('content') or []:
            if not isinstance(blok, dict):
                continue
            if blok.get('type') == 'text' and blok.get('text'):
                _wyslij(bieg, 'text', {'tekst': blok['text']})
            elif blok.get('type') == 'thinking' and blok.get('thinking'):
                # E-1b: mysl modelu na zywo. Pelna tresc, bez skracania -
                # spojnie z 'text' powyzej. Blok zjawia sie dopiero gdy
                # cala linia stdout jest kompletna (nie token-po-tokenie).
                _wyslij(bieg, 'myslenie', {'tekst': blok['thinking']})
            elif blok.get('type') == 'tool_use':
                nazwa = str(blok.get('name') or 'narzędzie')
                wej = blok.get('input') if isinstance(blok.get('input'),
                                                      dict) else {}
                # Faza C1 (F1/F3): pełna ścieżka pliku tworzonego/edytowanego
                # przez model — do dziennika (kolumna „zmienione pliki") oraz
                # chipów pobrania w UI. Addytywne; semantyka strumienia bez zmian.
                sciezka_pliku = ''
                if nazwa in ('Write', 'Edit', 'NotebookEdit'):
                    sciezka_pliku = str(wej.get('file_path')
                                        or wej.get('notebook_path') or '')
                    if sciezka_pliku:
                        lista = bieg.setdefault('zmienione_pliki', [])
                        if sciezka_pliku not in lista:
                            lista.append(sciezka_pliku)
                # E-3b: licznik subagentow dla panelu Background tasks -
                # tylko zliczanie uzyc Task, NIE parsowanie isSidechain
                # (pole niezweryfikowane empirycznie w tym srodowisku).
                if nazwa == 'Agent':
                    bieg.setdefault('subagenci', []).append({
                        'opis': str(wej.get('description') or '')[:200],
                    })
                operacja, plik_czyn, kategoria = _klasyfikuj_czynnosc(
                    nazwa, wej)
                _wyslij(bieg, 'narzedzie', {
                    'nazwa': nazwa,
                    'wejscie': _skrot_wejscia(nazwa, wej),
                    'sciezka': sciezka_pliku,
                    'operacja': operacja,
                    'plik': plik_czyn,
                    'kategoria': kategoria,
                    'id_wywolania': str(blok.get('id') or ''),
                })
    elif typ == 'user':
        for blok in (zd.get('message') or {}).get('content') or []:
            if isinstance(blok, dict) and blok.get('type') == 'tool_result':
                _wyslij(bieg, 'wynik_narzedzia', {
                    'skrot': _skrot_wyniku(blok.get('content')),
                    'blad': bool(blok.get('is_error')),
                    'id_wywolania': str(blok.get('tool_use_id') or ''),
                })
    elif typ == 'result':
        bieg['wynik'] = zd
        return True
    return False


def _zdrowie_kanalu() -> dict:
    """P1-7: stan zdrowia aktywnego profilu kanalu 'eadmin' — BEZ sekretow.
    Import miekki: brak modulu nie moze wywalic endpointu statusu."""
    try:
        import _subskrypcje
        return _subskrypcje.zdrowie('eadmin')
    except Exception:  # noqa: BLE001 — status nie moze padac przez subskrypcje
        log.exception('P1-7: nie odczytano zdrowia kanalu eadmin')
        return {'kanal': 'eadmin', 'sprawny': True, 'nieznane': True,
                'powod': 'Modul subskrypcji niedostepny — stanu nie zbadano.'}


def _email_kanalu() -> str:
    """Adres aktywnego profilu kanalu 'eadmin' do komunikatu (albo pusty)."""
    try:
        import _subskrypcje
        return str(_subskrypcje.zdrowie('eadmin').get('email') or '')
    except Exception:  # noqa: BLE001
        log.exception('P1-7: nie odczytano e-maila aktywnego profilu')
        return ''


def _status_http_wyniku(wynik: dict) -> int | None:
    """Zwraca kod HTTP z wyniku biegu JAKO LICZBE, gdy jest jednoznaczny.

    Regresja W2-B1: rozpoznanie limitu musi opierac sie na polu strukturalnym
    `api_error_status`, nie na podciagu w tresci bledu. Akceptujemy wylacznie
    wartosc bedaca w calosci kodem HTTP; cokolwiek innego → None.
    """
    surowy = wynik.get('api_error_status')
    if isinstance(surowy, bool):          # bool jest podklasa int — odrzuc
        return None
    if isinstance(surowy, int):
        return surowy if 100 <= surowy <= 599 else None
    if isinstance(surowy, float):        # JSON potrafi oddac 429.0
        if surowy.is_integer() and 100 <= surowy <= 599:
            return int(surowy)
        return None
    tekst = str(surowy or '').strip()
    if not re.fullmatch(r'[1-5]\d{2}', tekst):
        return None
    return int(tekst)


def _typ_bledu_wyniku(wynik: dict) -> str:
    """Znormalizowany TYP bledu zwrocony przez CLI (pole strukturalne).

    Sprawdzamy `error.type` / `error_type` / `type` — czyli miejsca, w ktorych
    CLI podaje maszynowy identyfikator bledu (np. 'rate_limit_error',
    'authentication_error'). NIE przeszukujemy wolnego tekstu.
    """
    kandydaci = []
    blad = wynik.get('error')
    if isinstance(blad, dict):
        kandydaci.append(blad.get('type'))
    kandydaci.append(wynik.get('error_type'))
    kandydaci.append(wynik.get('type'))
    for k in kandydaci:
        if isinstance(k, str) and k.strip():
            niski = k.strip().lower()
            # 'type' bywa etykieta koperty stream-json ('result', 'system') —
            # bierzemy pod uwage wylacznie nazwy zakonczone na _error.
            if niski.endswith('_error'):
                return niski
    return ''


def _blad_kierunkowy(wynik: dict, tekst: str) -> str | None:
    """P1-7: mapuje wyczerpanie limitu (429) i wygasniecie tokenu OAuth na
    komunikat ze wskazowka. Zwraca None, gdy sygnal jest inny albo NIEPEWNY —
    wtedy Operator dostaje surowy blad.

    Regresja W2-B1: decyduje wylacznie sygnal strukturalny (kod 429 albo typ
    'rate_limit_error'); dopasowanie po tresci dawalo falszywe komunikaty.
    """
    status = _status_http_wyniku(wynik)
    typ = _typ_bledu_wyniku(wynik)

    if status == 429 or typ == 'rate_limit_error':
        reset = None
        # Szukamy w tekscie ORYGINALNYM (nie zmalym) i bierzemy JEDEN token,
        # zeby nie wciagnac do komunikatu ogona sklejonego z etykiety.
        dop = re.search(r'reset[a-z]*\s*(?:at|:)?\s*([^\s.;,]{3,40})',
                        tekst or '', re.IGNORECASE)
        if dop:
            reset = dop.group(1).strip().rstrip('.;,')
        try:
            import _subskrypcje
            # Wpis MA TERMIN WAZNOSCI (TTL) — nie ma sciezki bez wyjscia.
            _subskrypcje.oznacz_wyczerpanie('eadmin', reset)
        except Exception:  # noqa: BLE001 — odnotowanie stanu jest best-effort
            log.exception('P1-7: nie udalo sie odnotowac wyczerpania limitu')
        email = _email_kanalu()
        return _skrot(
            'Limit konta ' + (f'{email} ' if email else '')
            + 'został wyczerpany. Przełącz subskrypcję w Ustawieniach '
            + (f'albo spróbuj po {reset}.' if reset
               else 'albo spróbuj ponownie po zresetowaniu limitu.'), 400)

    # Wygasly/nieprawidlowy token: 401 albo maszynowy typ authentication_error.
    # Wolnego tekstu NIE przeszukujemy — 'session expired' potrafi paść
    # w treści odpowiedzi modelu albo w logu narzędzia.
    if status == 401 or typ == 'authentication_error':
        return _skrot(
            'Token roczny kanału Danaco Pilota wygasł albo jest '
            'nieprawidłowy — odnów go poleceniem `claude setup-token` '
            'i wgraj w Ustawieniach (Subskrypcje).', 400)
    return None


def _blad_z_wyniku(wynik: dict) -> str:
    """Zbuduj realny komunikat błędu z wyniku claude: result → errors[] →
    api_error_status/subtype. Nigdy samo „Błąd biegu." gdy jest konkret."""
    res = str(wynik.get('result') or '').strip()
    czesci_err = []
    erry = wynik.get('errors')
    if isinstance(erry, list):
        for e in erry:
            if isinstance(e, dict):
                czesci_err.append(str(e.get('message') or e.get('error')
                                      or json.dumps(e, ensure_ascii=False)))
            elif e:
                czesci_err.append(str(e))
    elif isinstance(erry, str) and erry.strip():
        czesci_err.append(erry.strip())
    tekst_err = '; '.join(c for c in czesci_err if c).strip()
    etykieta = str(wynik.get('api_error_status')
                   or wynik.get('subtype') or '').strip()
    rdzen = res or tekst_err or etykieta
    # P1-7: komunikaty KIERUNKOWE zamiast surowego ciagu — Operator musi
    # wiedziec, co zrobic, a nie tylko ze bieg padl.
    kierunkowy = _blad_kierunkowy(wynik, f'{res} {tekst_err} {etykieta}')
    if kierunkowy:
        return kierunkowy
    if not rdzen:
        return 'Błąd biegu.'
    if etykieta and etykieta.lower() not in rdzen.lower():
        return _skrot(f'Błąd biegu ({etykieta}): {rdzen}', 400)
    return _skrot(f'Błąd biegu: {rdzen}', 400)


# P2-25: wzorce rozpoznajace bledna sesje --resume. Kazdy wzorzec jest pelna
# fraza diagnostyczna CLI, ktorej nie da sie napisac przypadkiem po polsku ani
# w kodzie — dopasowanie idzie po tekscie z TRESCIA ODPOWIEDZI MODELU, wiec
# luzne slowo „resume" uruchamialo drugi, platny proces claude od zera.
_FRAZY_ZLEJ_SESJI = (
    '--resume',
    'no conversation found',
    'session not found',
    'no such session',
    'not a valid session',
    'valid session id',
    'invalid session id',
    'is not a uuid',
    'session id does not match',
)


def _blad_wskazuje_zla_sesje(wynik: dict) -> bool:
    """Czy błąd wskazuje na nieprawidłową sesję --resume."""
    try:
        tekst = (str(wynik.get('result') or '') + ' '
                 + json.dumps(wynik.get('errors') or '',
                              ensure_ascii=False)).lower()
    except (TypeError, ValueError):
        tekst = str(wynik.get('result') or '').lower()
    return any(w in tekst for w in _FRAZY_ZLEJ_SESJI)


def _bez_resume(wywolanie: list) -> list:
    """Kopia wywołania claude bez flagi --resume i jej argumentu.

    P2-22: razem z --resume znika --fork-session. Ta flaga dziala WYLACZNIE
    przy wznawianiu („When resuming, create a new session ID") — zostawiona
    w wywolaniu bez --resume byla bezprzedmiotowa, a w kolejnych wydaniach CLI
    mogla stac sie bledem uzycia i wywalic caly fallback."""
    out = []
    i = 0
    while i < len(wywolanie):
        if wywolanie[i] == '--resume':
            i += 2
            continue
        if wywolanie[i] == '--fork-session':
            i += 1
            continue
        out.append(wywolanie[i])
        i += 1
    return out


def _ubij_drzewo(proces, sygnal=signal.SIGTERM) -> None:
    """P1-2: sygnal do CALEJ grupy procesow biegu (claude + Bash + ssh +
    subagenci). Procesy startuja z start_new_session=True, wiec sa liderami
    wlasnej grupy.

    Gdy grupa okaze sie grupa samego Huba, sygnalizujemy WYLACZNIE ten jeden
    PID — usluga nigdy nie sygnalizuje wlasnej grupy."""
    if proces is None:
        return
    try:
        pgid = os.getpgid(proces.pid)
    except (ProcessLookupError, PermissionError, OSError):
        pgid = None
    try:
        wlasna = os.getpgid(0)
    except OSError:
        wlasna = None
    if pgid is not None and pgid != wlasna:
        try:
            os.killpg(pgid, sygnal)
            return
        except ProcessLookupError:
            log.debug('P1-2: grupa %s juz nie istnieje', pgid)
        except (PermissionError, OSError):
            log.warning('P1-2: killpg(%s, %s) nieudany — sygnalizuje sam PID',
                        pgid, sygnal, exc_info=True)
    try:
        if sygnal == signal.SIGKILL:
            proces.kill()
        else:
            proces.terminate()
    except OSError:
        log.debug('P1-2: proces %s juz nie zyje', getattr(proces, 'pid', '?'),
                  exc_info=True)


def _ubij_drzewo_z_eskalacja(proces, opoznienie: float = 5.0) -> None:
    """P1-2: SIGTERM do grupy, a po `opoznienie` sekundach SIGKILL, jesli
    cokolwiek z drzewa jeszcze zyje. Nie blokuje watku wolajacego."""
    _ubij_drzewo(proces, signal.SIGTERM)

    def _dobij():
        try:
            if proces.poll() is None:
                log.warning('P1-2: eskalacja do SIGKILL po %.1f s', opoznienie)
                _ubij_drzewo(proces, signal.SIGKILL)
        except Exception:  # noqa: BLE001 — watek zegara nie moze rzucac
            log.exception('P1-2: nieudana eskalacja SIGKILL')

    zegar = threading.Timer(opoznienie, _dobij)
    zegar.daemon = True
    zegar.start()


def _ogon_stderr(bieg: dict, ile_znakow: int = 400) -> str:
    """Bezpiecznie sklada ogon stderr zebrany przez watek drenujacy (P1-3).

    Regresja W2-B2: `join` po deque, do ktorej wciaz dopisuje watek, daje
    RuntimeError „deque mutated during iteration" — wyjatek nielapany przez
    dotychczasowa klauzule, ktory ucinal epilog biegu. Stad migawka
    z ponowieniem i pusty napis zamiast wyjatku.
    """
    zrodlo = bieg.get('stderr_ogon')
    if not zrodlo:
        return ''
    for _ in range(3):
        try:
            wiersze = list(zrodlo)
        except RuntimeError:
            # kolekcja zmieniona w trakcie iteracji — sprobuj jeszcze raz
            time.sleep(0.05)
            continue
        except Exception:  # noqa: BLE001 — ogon bledu nie moze uciac epilogu
            log.exception('P1-3: nie odczytano ogona stderr')
            return ''
        try:
            return '\n'.join(str(w) for w in wiersze).strip()[-ile_znakow:]
        except Exception:  # noqa: BLE001
            log.exception('P1-3: nie zlozono ogona stderr')
            return ''
    log.warning('P1-3: ogon stderr niedostepny (kolekcja wciaz zmieniana)')
    return ''


def _czytaj_bieg(id_biegu: str, bieg: dict, limit_s: int) -> None:
    """Wątek czytający stdout procesu claude (stream-json linia po linii).
    Faza D-fix: przy błędzie „nieprawidłowa sesja --resume" ponawia bieg RAZ
    bez --resume (świeża sesja) i używa jego wyniku; utwardza komunikat błędu."""

    # P1-3: ogon stderr zbierany NA BIEZACO przez watek drenujacy — bez tego
    # zapis procesu claude blokuje sie po zapelnieniu bufora potoku (64 KB).
    bieg['stderr_ogon'] = collections.deque(maxlen=40)

    def _cykl(proces) -> bool:
        """Uzbraja limit czasu, drenuje stdout, sprząta proces. Zwraca byl_wynik."""
        def _ubij_po_limicie():
            bieg['limit_przekroczony'] = True
            # P1-2: cala grupa procesow biegu, nie sam PID claude.
            _ubij_drzewo_z_eskalacja(proces)
        budzik = threading.Timer(limit_s, _ubij_po_limicie)
        budzik.daemon = True
        budzik.start()

        def _drenuj_stderr(p):
            """P1-3: stderr musi byc czytany W TRAKCIE biegu. Wzorzec
            przeniesiony ze sciezki strumieniowej (_czytaj_stderr)."""
            try:
                for wiersz in p.stderr:
                    wiersz = wiersz.strip()
                    if wiersz:
                        bieg['stderr_ogon'].append(wiersz)
            except (OSError, ValueError):
                # potok zamkniety razem z procesem — normalne domkniecie
                log.debug('P1-3: drenaz stderr zakonczony (potok zamkniety)',
                          exc_info=True)
            except Exception:  # noqa: BLE001 — watek nie moze paskudnie zginac
                log.exception('P1-3: drenaz stderr biegu %s', id_biegu)

        watek_err = threading.Thread(target=_drenuj_stderr, args=(proces,),
                                     name='eadmin-stderr', daemon=True)
        watek_err.start()
        byl = False
        try:
            for linia in proces.stdout:
                linia = linia.strip()
                if linia and _przetworz_linie(bieg, linia):
                    byl = True
        except (OSError, ValueError):
            log.warning('P1-5: przerwany odczyt stdout biegu %s', id_biegu,
                        exc_info=True)
        finally:
            budzik.cancel()
            try:
                proces.wait(timeout=10)
            except (subprocess.TimeoutExpired, OSError):
                # P1-2: dobij cala grupe — inaczej zostaja bash/ssh/subagenci.
                log.warning('P1-2: proces biegu %s nie zakonczyl sie w 10 s '
                            '— dobijam grupe SIGKILL', id_biegu)
                try:
                    _ubij_drzewo(proces, signal.SIGKILL)
                except Exception:  # noqa: BLE001 — sprzatanie nie moze rzucac
                    log.exception('P1-2: nieudane dobicie grupy biegu %s',
                                  id_biegu)
            try:
                watek_err.join(timeout=2)  # P1-3: domkniecie drenazu stderr
            except RuntimeError:
                log.exception('P1-3: join watku stderr biegu %s', id_biegu)
            # P2-18: JAWNE zamkniecie obu potokow. Bez tego deskryptory
            # pierwszego procesu wisialy do czasu, az odsmiecacz zabral obiekt
            # Popen — a przy FALLBACKU SESJI `bieg['proces']` jest podmieniany
            # na nowy proces, wiec ostatnia referencja do starego znikala
            # dopiero przypadkiem. Zamykamy PO join() watku stderr, zeby nie
            # wyrwac mu potoku spod odczytu.
            for _potok in (proces.stdout, proces.stderr):
                if _potok is None:
                    continue
                try:
                    _potok.close()
                except (OSError, ValueError):
                    log.debug('P2-18: potok biegu %s juz zamkniety',
                              id_biegu, exc_info=True)
        return byl

    byl_wynik = False
    fallback = False
    try:
        byl_wynik = _cykl(bieg['proces'])
        # ── FALLBACK SESJI ──────────────────────────────────────────────────
        # Nieprawidłowa sesja --resume kończy bieg z is_error i (zwykle) pustym
        # result — zabijałaby każdą kolejną wiadomość w tej rozmowie. Ponów RAZ
        # bez --resume, tym samym promptem/ustawieniami (świeża sesja).
        wynik0 = bieg.get('wynik') or {}
        uzyto_resume = '--resume' in (bieg.get('wywolanie') or [])
        if (uzyto_resume and byl_wynik and wynik0.get('is_error')
                and not bieg.get('przerwano')
                and not bieg.get('limit_przekroczony')
                and _blad_wskazuje_zla_sesje(wynik0)):
            nowe_wyw = _bez_resume(bieg.get('wywolanie') or [])
            program = (nowe_wyw or [None])[0]
            if program and nowe_wyw:
                _wyslij(bieg, 'text', {'tekst':
                        '\n[system] Sesja rozmowy była nieważna — ponawiam '
                        'bez wznawiania (świeża sesja)…\n'})
                bieg['wynik'] = None
                bieg['wywolanie'] = nowe_wyw
                try:
                    proces2 = subprocess.Popen(
                        nowe_wyw, cwd=bieg.get('katalog'),
                        env=bieg.get('srodowisko') or _srodowisko_eadmin(),
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                        text=True, encoding='utf-8', errors='replace',
                        start_new_session=True)   # P1-2: wlasna grupa procesow
                except OSError:
                    log.exception('Fallback sesji biegu %s: nie wystartowal '
                                  'ponowny proces claude', id_biegu)
                    proces2 = None
                if proces2 is not None:
                    bieg['proces'] = proces2
                    fallback = True
                    byl_wynik = _cykl(proces2)
    except Exception:
        log.exception('P1-5: bieg %s przerwany wyjatkiem w petli czytnika',
                      id_biegu)
    finally:
        # ── EPILOG BIEGU ────────────────────────────────────────────────────
        # Regresja W2-B2: nieobsluzony wyjatek potrafil UCIAC epilog — bez
        # zdarzenia `koniec`, wpisu w dzienniku i domknietego rekordu zadania,
        # z trwalym wyciekiem wpisu w `_BIEGI`. Kazdy krok epilogu jest wiec
        # osobno zabezpieczony, a `zakonczony` ustawiamy w `finally`.
        try:
            # sprzątanie pliku ustawień biegu (tmp) — po ewentualnym ponowieniu
            try:
                for plik in (bieg.get('pliki_tmp')
                             or [bieg.get('plik_ustawien')]):
                    if not plik:
                        continue
                    try:
                        Path(plik).unlink(missing_ok=True)
                    except OSError:
                        log.exception('P1-1: nie usunieto pliku tmp %s', plik)
            except Exception:  # noqa: BLE001 — sprzatanie nie moze uciac epilogu
                log.exception('P1-1: sprzatanie plikow tmp biegu %s', id_biegu)

            wynik = bieg.get('wynik') or {}
            przerwano = bool(bieg.get('przerwano'))
            blad = None
            try:
                if bieg.get('limit_przekroczony'):
                    blad = f'Przekroczono limit czasu biegu ({limit_s} s).'
                elif przerwano:
                    blad = 'Bieg przerwany przez Właściciela.'
                elif not byl_wynik:
                    koncowka = _ogon_stderr(bieg)
                    blad = ('Proces claude zakończył się bez wyniku'
                            + (f': {koncowka}' if koncowka else '.'))
                elif wynik.get('is_error'):
                    blad = _blad_z_wyniku(wynik)
            except Exception:  # noqa: BLE001 — komunikat nie moze uciac epilogu
                log.exception('P1-5: nie zbudowano komunikatu bledu biegu %s',
                              id_biegu)
                if blad is None:
                    blad = 'Błąd biegu.'

            podsum_snap = {'mozna_cofnac': False, 'liczba': 0}
            try:
                podsum_snap = _snapshot_po(bieg) or podsum_snap
            except Exception:
                log.exception('P2-1: snapshot po biegu %s', id_biegu)
                podsum_snap = {'mozna_cofnac': False, 'liczba': 0}

            ok_biegu = bool(byl_wynik and not wynik.get('is_error')
                            and not przerwano
                            and not bieg.get('limit_przekroczony'))
            log.info('KONIEC biegu %s: ok=%s przerwano=%s limit=%s '
                     'fallback=%s koszt=%s blad=%s',
                     id_biegu, ok_biegu, przerwano,
                     bool(bieg.get('limit_przekroczony')), fallback,
                     wynik.get('total_cost_usd'), blad or '-')

            # W2-B1 (b): udany bieg jest dowodem, ze limit konta znow dziala —
            # kasujemy odnotowane wyczerpanie BEZ restartu uslugi.
            if ok_biegu:
                try:
                    import _subskrypcje
                    _subskrypcje.wyczysc_wyczerpanie('eadmin')
                except Exception:  # noqa: BLE001 — best-effort
                    log.exception('P1-7: nie wyczyszczono stanu wyczerpania')

            # (1) zdarzenie `koniec` — front bez niego zostaje z wiszaca karta
            try:
                _wyslij(bieg, 'koniec', {
                    'ok': ok_biegu,
                    'sesja': wynik.get('session_id') or bieg.get('sesja'),
                    'koszt_usd': wynik.get('total_cost_usd'),
                    'tury': wynik.get('num_turns'),
                    'czas_s': round(time.monotonic() - bieg['start'], 1),
                    'przerwano': przerwano,
                    'blad': blad,
                    'fallback_sesji': fallback,
                    'mozna_cofnac': bool(podsum_snap.get('mozna_cofnac')),
                    'zmienione': int(podsum_snap.get('liczba') or 0),
                })
            except Exception:  # noqa: BLE001
                log.exception('W2-B2: nie wyslano zdarzenia koniec biegu %s',
                              id_biegu)

            # (2) wpis do dziennika
            # P2-9: rekord niesie STAN biegu i tresc bledu. Do tej pory
            # dziennik nie mial ani jednego pola stanu — biegu zakonczonego
            # bledem nie dalo sie w nim odnalezc (dokladnie te same wartosci
            # co w rekordzie zadania: zakonczony / blad / przerwany).
            _stan_biegu = ('przerwany' if przerwano
                           else ('blad' if blad else 'zakonczony'))
            try:
                _dopisz_dziennik({
                    'czas': datetime.now().isoformat(timespec='seconds'),
                    'id_biegu': id_biegu,
                    'stan': _stan_biegu,
                    'blad': blad,
                    'sesja': wynik.get('session_id') or bieg.get('sesja'),
                    'katalog': bieg.get('katalog'),
                    'uprawnienia': bieg.get('uprawnienia'),
                    'model': bieg.get('model') or 'domyślny',
                    'koszt': wynik.get('total_cost_usd'),
                    'tury': wynik.get('num_turns'),
                    # P3-6: czas trwania biegu szedl WYLACZNIE do zdarzenia
                    # SSE 'koniec', wiec z dziennika nie dalo sie policzyc
                    # ani latencji biegow, ani zysku z sesji trwalej.
                    'czas_s': round(time.monotonic() - bieg['start'], 1),
                    'przerwano': przerwano,
                    'fallback_sesji': fallback,
                    'zmienione_pliki': bieg.get('zmienione_pliki') or [],
                })
            except Exception:  # noqa: BLE001
                log.exception('W2-B2: nie dopisano dziennika biegu %s',
                              id_biegu)

            # (3) domkniecie rekordu zadania
            if bieg.get('plik_zadania'):
                try:
                    _zakoncz_zadanie(Path(bieg['plik_zadania']), {
                        'stan': 'przerwany' if przerwano
                                else ('blad' if blad else 'zakonczony'),
                        'koniec': datetime.now().isoformat(timespec='seconds'),
                        'sesja': wynik.get('session_id') or bieg.get('sesja'),
                        'koszt_usd': wynik.get('total_cost_usd'),
                        'tury': wynik.get('num_turns'),
                        'przerwano': przerwano,
                        'liczba_subagentow': len(bieg.get('subagenci') or []),
                        'mozna_cofnac': bool(podsum_snap.get('mozna_cofnac')),
                        'zmienione': int(podsum_snap.get('liczba') or 0),
                    })
                except Exception:
                    log.exception('W2-B2: nie domknieto rekordu zadania %s',
                                  bieg.get('plik_zadania'))
        except Exception:  # noqa: BLE001 — ostatnia zapora epilogu
            log.exception('W2-B2: wyjatek w epilogu biegu %s', id_biegu)
        finally:
            # Bez tego wpis biegu zostaje w _BIEGI NA ZAWSZE (sprzatanie
            # obejmuje wylacznie biegi oznaczone jako zakonczone).
            bieg['zakonczony'] = True


def _sprzatnij_stare_biegi() -> None:
    """Zakończone biegi bez podłączonego strumienia nie mogą wisieć w pamięci
    bez końca — po 30 min od startu wpis znika z rejestru."""
    prog = time.monotonic() - 1800
    with _biegi_blokada:
        for klucz in [k for k, b in _BIEGI.items()
                      if b.get('zakonczony') and b['start'] < prog]:
            _BIEGI.pop(klucz, None)


# ── T0 krok 2: trwała sesja strumieniowa (za FLAGĄ) ─────────────────────────

def _odcisk_kontekstu(katalog: str, uprawnienia: dict, model: str,
                      sesja: str | None, effort: str = '',
                      srodowisko: str = '', tryb_uprawnien: str = '',
                      skille: str = '*', ekstra: str = '') -> tuple:
    """Porównywalny 'odcisk kontekstu' trwałej sesji strumieniowej.

    Obejmuje WSZYSTKO, co przy klasycznej ścieżce budowane jest per wiadomość,
    a w trwałej sesji zamrażane RAZ przy starcie procesu: katalog roboczy,
    znormalizowane uprawnienia (zapis/powloka/serwery_ssh + POSORTOWANE
    dodatkowe_katalogi → wpływają na --settings, --add-dir i blok [ŚRODOWISKO]),
    model oraz sesja(resume). Gdy odcisk bieżącego requestu różni się od
    zapisanego w rejestrze — sesję trzeba ODTWORZYĆ (a nie reużyć)."""
    return (
        katalog,
        bool(uprawnienia.get('zapis')),
        bool(uprawnienia.get('powloka')),
        bool(uprawnienia.get('serwery_ssh')),
        tuple(sorted(uprawnienia.get('dodatkowe_katalogi') or [])),
        # udostępniony katalog Operatora (ścieżka+tryb) — zmiana/odłączenie
        # wymusza odtworzenie sesji (nowe --settings/--add-dir/[ŚRODOWISKO])
        tuple(sorted((uprawnienia.get('udostepnienie') or {}).items())),
        model or '',
        effort or '',
        srodowisko or '',
        tryb_uprawnien or '',
        skille,
        ekstra,
        _odcisk_konfiguracji(),
        sesja or '',
    )


def _zamknij_wpis_sesji(wpis: dict | None) -> None:
    """Zamyka proces sesji i sprząta jej pliki tymczasowe (best-effort)."""
    if not wpis:
        return
    obj = wpis.get('obj')
    if obj is not None:
        try:
            obj.zamknij(timeout=3)
        except Exception:
            pass
    for p in (wpis.get('pliki_tmp') or []):
        try:
            Path(p).unlink(missing_ok=True)
        except OSError:
            pass


def _sprzatnij_stare_sesje() -> None:
    """Usuwa trwałe sesje strumieniowe martwe albo bezczynne > _SESJA_IDLE_S.
    Zamykanie procesów odbywa się POZA blokadą rejestru."""
    prog = time.monotonic() - _SESJA_IDLE_S
    do_zamkniecia: list[dict] = []
    with _sesje_blokada:
        for klucz in list(_SESJE_STRUMIENIOWE.keys()):
            wpis = _SESJE_STRUMIENIOWE.get(klucz) or {}
            obj = wpis.get('obj')
            martwa = (obj is None) or (not obj.zyje)
            stara = float(wpis.get('ostatnia') or 0) < prog
            if martwa or stara:
                _SESJE_STRUMIENIOWE.pop(klucz, None)
                do_zamkniecia.append(wpis)
    for wpis in do_zamkniecia:
        _zamknij_wpis_sesji(wpis)


def _czytaj_ture_strumien(id_biegu: str, bieg: dict, sesja_obj,
                          id_rozmowy: str, limit_s: int) -> None:
    """Drenuje kolejkę TRWAŁEJ sesji dla JEDNEJ tury i przepycha zdarzenia do
    bieg['kolejka'] w formacie obsluz_strumien — reużywając _przetworz_linie na
    zdarzeniu 'surowe' (pełny słownik linii). Turę kończy 'result' (wynik) LUB
    śmierć procesu / limit / STOP. Format SSE bajtowo zgodny ze ścieżką klasyczną."""
    byl_wynik = False
    stderr_ogon: list[str] = []
    koniec_ts = time.monotonic() + limit_s
    try:
        while True:
            if bieg.get('przerwano'):
                try:
                    sesja_obj.zamknij(timeout=2)
                except Exception:
                    pass
                break
            pozostalo = koniec_ts - time.monotonic()
            if pozostalo <= 0:
                bieg['limit_przekroczony'] = True
                try:
                    sesja_obj.zamknij(timeout=2)
                except Exception:
                    pass
                break
            try:
                typ, d = sesja_obj.kolejka.get(timeout=min(pozostalo, 1.0))
            except queue.Empty:
                if not sesja_obj.zyje:
                    break
                continue
            if typ == 'surowe':
                # ta sama funkcja co ścieżka klasyczna → identyczny format SSE
                try:
                    if _przetworz_linie(bieg,
                                        json.dumps(d, ensure_ascii=False)):
                        byl_wynik = True
                        break
                except Exception:
                    # Milczenie tutaj gubilo cala linie wyjscia modelu bez sladu.
                    log.exception('P1-5: nie przetworzono linii biegu %s',
                                  bieg.get('id'))
            elif typ == 'stderr':
                try:
                    stderr_ogon.append(str((d or {}).get('linia') or ''))
                    del stderr_ogon[:-40]
                except Exception:
                    pass
            elif typ == 'martwy':
                break
            # zdarzenia zmapowane (text/myslenie/narzedzie/wynik/init) świadomie
            # pomijamy — 'surowe' + _przetworz_linie daje pełny, zgodny obraz.
    finally:
        wynik = bieg.get('wynik') or {}
        przerwano = bool(bieg.get('przerwano'))
        blad = None
        if bieg.get('limit_przekroczony'):
            blad = f'Przekroczono limit czasu biegu ({limit_s} s).'
        elif przerwano:
            blad = 'Bieg przerwany przez Właściciela.'
        elif not byl_wynik:
            ogon = ' '.join(x for x in stderr_ogon if x).strip()[-400:]
            blad = ('Proces claude zakończył się bez wyniku'
                    + (f': {ogon}' if ogon else '.'))
        elif wynik.get('is_error'):
            blad = _blad_z_wyniku(wynik)

        # cykl życia trwałej sesji: padła/przerwana/limit → usuń (następna tura
        # ją odtworzy); żywa → zaktualizuj znacznik aktywności.
        martwa = przerwano or bieg.get('limit_przekroczony') or (
            not sesja_obj.zyje)
        wpis_do_zamkniecia = None
        with _sesje_blokada:
            wpis = _SESJE_STRUMIENIOWE.get(id_rozmowy)
            if wpis and wpis.get('obj') is sesja_obj:
                if martwa:
                    _SESJE_STRUMIENIOWE.pop(id_rozmowy, None)
                    wpis_do_zamkniecia = wpis
                else:
                    wpis['ostatnia'] = time.monotonic()
                    # tura tego biegu skończona → zwolnij znacznik aktywnej tury,
                    # by kolejna wiadomość startowała NOWY bieg (nie inject).
                    if wpis.get('aktywny_bieg') == id_biegu:
                        wpis['aktywny_bieg'] = None
        if wpis_do_zamkniecia is not None:
            _zamknij_wpis_sesji(wpis_do_zamkniecia)

        _wyslij(bieg, 'koniec', {
            'ok': byl_wynik and not wynik.get('is_error')
                  and not przerwano and not bieg.get('limit_przekroczony'),
            'sesja': wynik.get('session_id') or bieg.get('sesja')
                     or getattr(sesja_obj, 'sesja', None),
            'koszt_usd': wynik.get('total_cost_usd'),
            'tury': wynik.get('num_turns'),
            'czas_s': round(time.monotonic() - bieg['start'], 1),
            'przerwano': przerwano,
            'blad': blad,
            'fallback_sesji': False,
            'mozna_cofnac': False,
            'zmienione': 0,
        })
        bieg['zakonczony'] = True
        _dopisz_dziennik({
            'czas': datetime.now().isoformat(timespec='seconds'),
            'id_biegu': id_biegu,
            # P2-9: parytet ze sciezka klasyczna — dziennik niesie STAN biegu
            # i tresc bledu, inaczej biegu zakonczonego bledem nie da sie
            # w nim odnalezc.
            'stan': ('przerwany' if przerwano
                     else ('blad' if blad else 'zakonczony')),
            'blad': blad,
            'sesja': wynik.get('session_id') or bieg.get('sesja')
                     or getattr(sesja_obj, 'sesja', None),
            'katalog': bieg['katalog'],
            'uprawnienia': bieg['uprawnienia'],
            'model': bieg['model'] or 'domyślny',
            'koszt': wynik.get('total_cost_usd'),
            # P2-27: w sciezce strumieniowej `result` zwykle nie niesie
            # total_cost_usd (rozliczenie idzie za cala trwala sesje), wiec
            # zapisujemy surowe `usage` tury — daje liczbe tokenow bez kwoty.
            'zuzycie': wynik.get('usage'),
            'tury': wynik.get('num_turns'),
            # P3-6: parytet ze sciezka klasyczna — czas tury w dzienniku.
            'czas_s': round(time.monotonic() - bieg['start'], 1),
            'przerwano': przerwano,
            'strumien': True,
            'id_rozmowy': id_rozmowy,
            'zmienione_pliki': bieg.get('zmienione_pliki') or [],
        })


def _obsluz_czat_strumien(handler, dane: dict, id_rozmowy: str) -> None:
    """POST /api/eadmin/czat — ścieżka TRWAŁEJ sesji strumieniowej (T0 krok 2).
    Aktywna tylko przy DANACO_EADMIN_STREAM=on i gdy request niesie
    id_rozmowy. Walidacja, prompt, ustawienia i środowisko budowane tak samo
    jak w obsluz_czat; wyjście płynie tym samym SSE."""
    # ── walidacja (parytet z obsluz_czat) ──────────────────────────────────
    wiadomosc = (dane.get('wiadomosc') or '').strip()
    if not wiadomosc:
        handler._json({'ok': False, 'blad': 'Pusta wiadomość.'}, 400)
        return
    id_biegu = _czysty_id(dane.get('id_biegu'))
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return
    surowy_katalog = str(dane.get('katalog_roboczy') or '').strip()
    if not surowy_katalog:
        handler._json({'ok': False,
                       'blad': 'Podaj katalog roboczy — ścieżkę bezwzględną, '
                               'np. /danaco-server/danaco-projects.'}, 400)
        return
    if not os.path.isabs(surowy_katalog):
        handler._json({'ok': False,
                       'blad': 'Katalog roboczy musi być ścieżką bezwzględną, '
                               f'np. /danaco-server/danaco-projects (otrzymano: {surowy_katalog}).'},
                      400)
        return
    katalog = _sciezka_dozwolona(surowy_katalog)
    if not katalog:
        handler._json({'ok': False,
                       'blad': 'Katalog roboczy poza dozwolonymi korzeniami '
                               f'({", ".join(KORZENIE_DOZWOLONE)}).'}, 400)
        return
    if not os.path.isdir(katalog):
        handler._json({'ok': False,
                       'blad': f'Katalog roboczy nie istnieje albo nie jest '
                               f'katalogiem: {katalog}'}, 400)
        return
    upr_we = dane.get('uprawnienia') or {}
    if not isinstance(upr_we, dict):
        upr_we = {}
    dodatkowe: list[str] = []
    for pozycja in (upr_we.get('dodatkowe_katalogi') or [])[:16]:
        kat = _sciezka_dozwolona(pozycja)
        if not kat or not os.path.isdir(kat):
            handler._json({'ok': False,
                           'blad': f'Katalog dodatkowy niedozwolony albo '
                                   f'nieistniejący: {pozycja}'}, 400)
            return
        if kat != katalog and kat not in dodatkowe:
            dodatkowe.append(kat)
    uprawnienia = {'zapis': bool(upr_we.get('zapis')),
                   'powloka': bool(upr_we.get('powloka')),
                   'serwery_ssh': bool(upr_we.get('serwery_ssh')),
                   'dodatkowe_katalogi': dodatkowe}
    # Udostępniony katalog Operatora (hub_udostepnienia) — wpływa na
    # --settings (RW), --add-dir, blok [ŚRODOWISKO] i odcisk kontekstu.
    udost = _udostepnienie_wiadomosci(dane)
    if udost:
        uprawnienia['udostepnienie'] = udost
    model = (dane.get('model') or '').strip()
    if model and model not in MODELE:
        handler._json({'ok': False, 'blad': f'Nieznany model: {model!r}. '
                       f'Dozwolone: {", ".join(MODELE)}.'}, 400)
        return
    sesja = _czysty_id(dane.get('sesja'))
    effort = _parsuj_effort(dane)
    tryb_uprawnien = str(dane.get('tryb_uprawnien') or '').strip()
    if tryb_uprawnien == 'manual':
        tryb_uprawnien = 'default'
    if tryb_uprawnien and tryb_uprawnien not in TRYBY_UPRAWNIEN:
        handler._json({'ok': False,
                       'blad': f'Nieznany tryb uprawnień: {tryb_uprawnien!r}. '
                               f'Dozwolone: {", ".join(TRYBY_UPRAWNIEN)}.'}, 400)
        return
    fork_sesji = bool(dane.get('fork_sesji'))
    narzedzia_wylaczone = [n for n in (dane.get('narzedzia_wylaczone') or [])
                           if n in NARZEDZIA_PRZELACZALNE]
    konektory_wylaczone = [str(x) for x in
                           (dane.get('konektory_wylaczone') or [])
                           if isinstance(x, str)]
    skille_wybrane = dane.get('skille')
    if isinstance(skille_wybrane, list):
        skille_wybrane = [n for n in (
            _sanityzuj_nazwe_skilla(x) for x in skille_wybrane) if n]
    else:
        skille_wybrane = None      # brak pola (stary front) → wszystkie
    srodowiska_zdalne, blad_srod = _parsuj_srodowiska(dane)
    if blad_srod:
        handler._json({'ok': False, 'blad': blad_srod}, 400)
        return
    if srodowiska_zdalne and not uprawnienia.get('serwery_ssh'):
        handler._json({'ok': False,
                       'blad': 'Środowisko zdalne wymaga włączonego '
                               'uprawnienia „SSH do serwerów”.'}, 400)
        return
    try:
        limit_s = int(dane.get('limit_s') or LIMIT_DOMYSLNY_S)
    except (TypeError, ValueError):
        limit_s = LIMIT_DOMYSLNY_S
    limit_s = max(LIMIT_MIN_S, min(LIMIT_MAX_S, limit_s))
    # z7 (2026-07-30): przestarzały front (karta załadowana przed zmianą
    # ustawień) potrafi przysłać stary, NIŻSZY limit — biegi z agentami tła
    # były wtedy ubijane po 600 s w połowie pracy. Serwer podnosi limit do
    # wartości zapisanej w ustawieniach (nigdy nie obniża tego z żądania).
    try:
        _limit_ust = int(_ustawienia_wczytaj().get('limit_czasu_s') or 0)
        if LIMIT_MIN_S <= _limit_ust <= LIMIT_MAX_S:
            limit_s = max(limit_s, _limit_ust)
    except Exception as blad:
        # Cichy blad zostawial limit z zadania, czyli mogl ubic bieg wczesniej.
        log.warning('P1-5: nie odczytano limitu czasu z ustawien (%s) — zostaje %s s',
                    blad, limit_s)
    try:
        miejsce = _miejsce_eadmin(MIEJSCE_STRUMIENIA)
    except miejsce_code_cli.BladMiejsca as blad:
        handler._json({'ok': False, 'blad': str(blad)}, 500)
        return
    program = miejsce.program
    instrukcja = _tresc_instrukcji()
    if not instrukcja:
        handler._json({'ok': False,
                       'blad': f'Brak instrukcji systemowej: '
                               f'{PLIK_INSTRUKCJI}'}, 500)
        return

    if sesja:
        _przenies_transkrypt_sesji(sesja, katalog)
    _sprzatnij_stare_biegi()
    _sprzatnij_stare_sesje()
    # P2-12: sprzatanie okresowe bylo WYLACZNIE w sciezce klasycznej — po
    # przelaczeniu instalacji na sesje strumieniowe snapshoty, rekordy zadan
    # i katalog kopii przestaly byc w ogole rotowane.
    for _sprzatanie, _etykieta in ((_sprzataj_snapshoty, 'snapshotow'),
                                   (_sprzataj_zadania, 'rekordow zadan'),
                                   (_sprzataj_kopie, 'kopii')):
        try:
            _sprzatanie()
        except Exception:  # noqa: BLE001 — sprzatanie nie przerywa startu tury
            log.exception('P2-12: sprzatanie %s przed tura %s',
                          _etykieta, id_biegu)
    if not _zajmij_id_biegu(id_biegu):   # P2-19
        handler._json({'ok': False,
                       'blad': f'Bieg {id_biegu} już trwa.'}, 409)
        return

    # ── get-or-RECREATE trwałej sesji dla tej rozmowy ──────────────────────
    # Reużywamy proces WYŁĄCZNIE, gdy żyje i jego odcisk kontekstu jest
    # identyczny z requestem; inaczej zamykamy starą sesję i tworzymy nową,
    # żeby zmiana uprawnień lub katalogu nie weszła do starej.
    # Zamknięcie odkładamy POZA blokadę, by nie trzymać jej przez terminację.
    srodowisko = _srodowisko_eadmin(miejsce)
    odcisk = _odcisk_kontekstu(katalog, uprawnienia, model, sesja, effort,
                               ','.join(sorted(w['id'] for w in srodowiska_zdalne)),
                               tryb_uprawnien,
                               ','.join(sorted(skille_wybrane))
                               if skille_wybrane is not None else '*',
                               ','.join(sorted(narzedzia_wylaczone)) + '|'
                               + ','.join(sorted(konektory_wylaczone)) + '|'
                               + ('fork' if fork_sesji else ''))

    # ── KROK 4A: MID-TURN INJECTION ────────────────────────────────────────
    # Gdy dla rozmowy JUŻ TRWA tura, nie startujemy drugiego biegu — dwa wątki
    # wyrywałyby sobie zdarzenia z jednej kolejki i `result` rozjechałby SSE.
    # Wiadomość wstrzykujemy do żywej sesji, o ile kontekst jest identyczny;
    # zmiana kontekstu w trakcie tury → ODMOWA.
    with _sesje_blokada:
        _wpis_ist = _SESJE_STRUMIENIOWE.get(id_rozmowy)
        _aktywny = (_wpis_ist or {}).get('aktywny_bieg')
        _obj_ist = (_wpis_ist or {}).get('obj')
        _odcisk_ist = (_wpis_ist or {}).get('odcisk')
    if _aktywny:
        with _biegi_blokada:
            _bieg_akt = _BIEGI.get(_aktywny)
        _tura_trwa = (_bieg_akt is not None
                      and not _bieg_akt.get('zakonczony')
                      and not _bieg_akt.get('przerwano'))
        if _tura_trwa:
            if (_obj_ist is not None and _obj_ist.zyje
                    and _odcisk_ist is not None
                    and _odcisk_ist[:-1] == odcisk[:-1]):
                try:
                    _obj_ist.wyslij(wiadomosc)
                except Exception as blad:  # noqa: BLE001
                    _zwolnij_id_biegu(id_biegu)      # P2-19
                    handler._json({'ok': False,
                                   'blad': f'Wstrzyknięcie w trakcie tury: '
                                           f'{blad}'}, 500)
                    return
                with _sesje_blokada:
                    _w = _SESJE_STRUMIENIOWE.get(id_rozmowy)
                    if _w is not None:
                        _w['ostatnia'] = time.monotonic()
                _zwolnij_id_biegu(id_biegu)          # P2-19
                handler._json({'ok': True, 'id_biegu': _aktywny,
                               'wstrzykniete': True, 'id_rozmowy': id_rozmowy,
                               'strumien': True, 'katalog': katalog,
                               'uprawnienia': uprawnienia})
                return
            _zwolnij_id_biegu(id_biegu)              # P2-19
            handler._json({'ok': False, 'wstrzykniecie_odrzucone': True,
                           'blad': 'Tura trwa, a kontekst (katalog/uprawnienia/'
                                   'model) uległ zmianie — poczekaj na '
                                   'zakończenie bieżącej tury.'}, 409)
            return

    wpis_do_zamkniecia_start = None
    with _sesje_blokada:
        wpis = _SESJE_STRUMIENIOWE.get(id_rozmowy)
        obj = wpis.get('obj') if wpis else None
        martwa = (obj is None) or (not obj.zyje)
        zmiana_kontekstu = (wpis is not None
                            and wpis.get('odcisk') != odcisk)
        if wpis is not None and (martwa or zmiana_kontekstu):
            # wyrzuć starą z rejestru; zamknięcie POZA blokadą (patrz niżej)
            _SESJE_STRUMIENIOWE.pop(id_rozmowy, None)
            wpis_do_zamkniecia_start = wpis
            wpis = None
            obj = None
        if obj is None:
            # nowa/odtworzona sesja: system-prompt-file + settings jak obsluz_czat.
            # Prompt = instrukcja + tożsamość + [ŚRODOWISKO] bieżącej tury (dla
            # trwałej sesji prompt systemowy jest ustalany raz, przy starcie).
            prompt = (instrukcja + _blok_kontraktowy() + _prefiks_tozsamosci() + '\n\n'
                      + _blok_srodowiska(katalog, uprawnienia, dodatkowe)
                      + _blok_srodowiska_zdalnego(srodowiska_zdalne))
            try:
                plik_ustawien = _zapisz_ustawienia_tmp(_ustawienia_z_miejsca(
                    miejsce, _zbuduj_ustawienia(uprawnienia, katalog, dodatkowe,
                                                narzedzia_wylaczone)))
            except (OSError, miejsce_code_cli.BladMiejsca) as blad:
                _zwolnij_id_biegu(id_biegu)          # P2-19
                handler._json({'ok': False,
                               'blad': f'Plik ustawień biegu: {blad}'}, 500)
                return
            fd_prompt, nazwa_prompt = tempfile.mkstemp(
                prefix='eadmin-sysprompt-', suffix='.txt')
            with os.fdopen(fd_prompt, 'w', encoding='utf-8') as plik_prompt:
                plik_prompt.write(prompt)
            dod_add_dir = list(dodatkowe)
            if uprawnienia.get('udostepnienie'):
                dod_add_dir.append(uprawnienia['udostepnienie']['sciezka'])
            # P2-2: konfiguracja MCP tej sesji przechodzi przez TEN SAM filtr
            # konektorow, co sciezka klasyczna. Do tej pory modul
            # _eadmin_strumien doklejal sobie mcp-lexai.json NA SZTYWNO,
            # z pominieciem wyboru Operatora — odznaczenie konektora w UI nie
            # mialo w tej sciezce zadnego skutku.
            _mcp_s = _mcp_konfig_biegu(konektory_wylaczone)
            try:
                obj = _eadmin_strumien.SesjaStrumieniowa(
                    katalog, program=program, przedrostek=miejsce.przedrostek,
                    system_prompt_file=nazwa_prompt,
                    settings_file=str(plik_ustawien),
                    resume=(sesja or None), model=(model or None),
                    effort=(effort or None),
                    permission_mode=(tryb_uprawnien or None),
                    mcp_config=_mcp_s,          # P2-2 (None → brak MCP)
                    strict_mcp_config=True,     # P2-4
                    dodatkowe_argumenty=([a for a in
                                          (_harness().get('argumenty_cli') or [])
                                          if isinstance(a, str) and a]
                                         + list(miejsce.argumenty)
                                         + (['--plugin-dir', _skille_rt_s]
                                            if (_skille_rt_s := _przebuduj_skille_runtime(skille_wybrane))
                                            else [])
                                         + (['--fork-session']
                                            if (fork_sesji and sesja) else [])),
                    dodatkowe_katalogi=dod_add_dir, env=srodowisko)
                obj.start()
            except Exception as blad:  # noqa: BLE001
                for p in (nazwa_prompt, str(plik_ustawien),
                          _mcp_s):              # P2-13
                    if not p:
                        continue
                    try:
                        Path(p).unlink(missing_ok=True)
                    except OSError:
                        log.exception('P1-1: nie usunieto pliku tmp %s', p)
                _zwolnij_id_biegu(id_biegu)          # P2-19
                handler._json({'ok': False,
                               'blad': f'Uruchomienie sesji strumieniowej: '
                                       f'{blad}'}, 500)
                return
            wpis = {'obj': obj, 'ostatnia': time.monotonic(),
                    'katalog': katalog, 'odcisk': odcisk,
                    # P2-13: plik MCP sesji ginie razem z sesja
                    'pliki_tmp': ([nazwa_prompt, str(plik_ustawien)]
                                  + ([_mcp_s] if _mcp_s else [])),
                    'aktywny_bieg': None}
            _SESJE_STRUMIENIOWE[id_rozmowy] = wpis
        else:
            wpis['ostatnia'] = time.monotonic()
    # zamknięcie starej sesji (martwej/o innym kontekście) — poza blokadą
    if wpis_do_zamkniecia_start is not None:
        _zamknij_wpis_sesji(wpis_do_zamkniecia_start)

    # ── wstrzyknięcie tury ─────────────────────────────────────────────────
    try:
        obj.wyslij(wiadomosc)
    except Exception as blad:  # noqa: BLE001 — proces mógł paść między get a zapisem
        wpis_do_zamkniecia = None
        with _sesje_blokada:
            biezacy = _SESJE_STRUMIENIOWE.get(id_rozmowy)
            if biezacy and biezacy.get('obj') is obj:
                _SESJE_STRUMIENIOWE.pop(id_rozmowy, None)
                wpis_do_zamkniecia = biezacy
        _zamknij_wpis_sesji(wpis_do_zamkniecia)
        _zwolnij_id_biegu(id_biegu)                  # P2-19
        handler._json({'ok': False,
                       'blad': f'Wstrzyknięcie wiadomości: {blad}'}, 500)
        return

    # ── wpis biegu (SSE tej tury) + wątek drenujący ────────────────────────
    # 'proces' = Popen sesji: pozwala istniejącemu obsluz_stop (który woła
    # bieg['proces'].terminate()) DZIAŁAĆ BEZ ZMIAN — STOP zamyka proces sesji,
    # a następna tura ją odtworzy.
    bieg = {'proces': obj.proces, 'kolejka': queue.Queue(maxsize=SSE_KOLEJKA_MAX),
            'przerwano': False, 'zakonczony': False,
            'start': time.monotonic(),
            'sesja': (getattr(obj, 'sesja', None) or sesja or None),
            'katalog': katalog, 'uprawnienia': uprawnienia, 'model': model,
            'effort': effort or None,
            'srodowisko_pracy': ([w['id'] for w in srodowiska_zdalne] or ['danaco-system']),
            'wynik': None, 'limit_przekroczony': False,
            'zmienione_pliki': [], 'subagenci': [],
            # P3-8: klucz obecny takze tutaj — do tej pory konsument _BIEGI
            # musial znac dwie odmiany slownika (klasyczna miala go, ta nie).
            'tryb_uprawnien': tryb_uprawnien or 'default',
            'id_rozmowy': id_rozmowy, 'strumien': True, 'sesja_obj': obj}
    _zarejestruj_bieg(id_biegu, bieg)    # P2-19: wpis + zdjęcie rezerwacji
    # zajmij znacznik aktywnej tury: od teraz kolejna wiadomość tej rozmowy
    # pójdzie ścieżką mid-turn (inject), a nie wystartuje drugiego biegu.
    with _sesje_blokada:
        _w = _SESJE_STRUMIENIOWE.get(id_rozmowy)
        if _w is not None and _w.get('obj') is obj:
            _w['aktywny_bieg'] = id_biegu
    watek = threading.Thread(
        target=_czytaj_ture_strumien,
        args=(id_biegu, bieg, obj, id_rozmowy, limit_s),
        name=f'eadmin-strumien-{id_biegu}', daemon=True)
    watek.start()
    handler._json({'ok': True, 'id_biegu': id_biegu, 'katalog': katalog,
                   'uprawnienia': uprawnienia, 'limit_s': limit_s,
                   'strumien': True, 'id_rozmowy': id_rozmowy})


# ── endpointy ────────────────────────────────────────────────────────────────

def obsluz_czat(handler, dane: dict) -> None:
    """POST /api/eadmin/czat — start biegu; zdarzenia płyną strumieniem SSE."""
    if _STRUMIEN_WLACZONY and _eadmin_strumien is not None:
        _idr = _czysty_id(dane.get('id_rozmowy'))
        if _idr:
            return _obsluz_czat_strumien(handler, dane, _idr)
    wiadomosc = (dane.get('wiadomosc') or '').strip()
    if not wiadomosc:
        handler._json({'ok': False, 'blad': 'Pusta wiadomość.'}, 400)
        return
    # ustalenie audytu „Treść wiadomości Operatora trafia do `argv`”: twarde ograniczenie dlugosci — wiadomosc trafia do argv procesu
    # claude, a powyzej limitu jadra bieg padal bez zrozumialego komunikatu.
    _dl_wiadomosci = len(wiadomosc.encode('utf-8'))
    if _dl_wiadomosci > LIMIT_WIADOMOSCI_B:
        handler._json({'ok': False,
                       'blad': f'Wiadomość ma {_dl_wiadomosci} bajtów i '
                               f'przekracza limit {LIMIT_WIADOMOSCI_B} bajtów '
                               '— zapisz treść do pliku w katalogu roboczym '
                               'i wskaż go w poleceniu.'}, 413)
        return
    id_biegu = _czysty_id(dane.get('id_biegu'))
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return

    surowy_katalog = str(dane.get('katalog_roboczy') or '').strip()
    if not surowy_katalog:
        handler._json({'ok': False,
                       'blad': 'Podaj katalog roboczy — ścieżkę bezwzględną, '
                               'np. /danaco-server/danaco-projects.'}, 400)
        return
    if not os.path.isabs(surowy_katalog):
        handler._json({'ok': False,
                       'blad': 'Katalog roboczy musi być ścieżką bezwzględną, '
                               f'np. /danaco-server/danaco-projects (otrzymano: {surowy_katalog}).'},
                      400)
        return
    katalog = _sciezka_dozwolona(surowy_katalog)
    if not katalog:
        handler._json({'ok': False,
                       'blad': 'Katalog roboczy poza dozwolonymi korzeniami '
                               f'({", ".join(KORZENIE_DOZWOLONE)}).'}, 400)
        return
    if not os.path.isdir(katalog):
        handler._json({'ok': False,
                       'blad': f'Katalog roboczy nie istnieje albo nie jest '
                               f'katalogiem: {katalog}'}, 400)
        return

    upr_we = dane.get('uprawnienia') or {}
    if not isinstance(upr_we, dict):
        upr_we = {}
    dodatkowe: list[str] = []
    for pozycja in (upr_we.get('dodatkowe_katalogi') or [])[:16]:
        kat = _sciezka_dozwolona(pozycja)
        if not kat or not os.path.isdir(kat):
            handler._json({'ok': False,
                           'blad': f'Katalog dodatkowy niedozwolony albo '
                                   f'nieistniejący: {pozycja}'}, 400)
            return
        if kat != katalog and kat not in dodatkowe:
            dodatkowe.append(kat)
    uprawnienia = {'zapis': bool(upr_we.get('zapis')),
                   'powloka': bool(upr_we.get('powloka')),
                   'serwery_ssh': bool(upr_we.get('serwery_ssh')),
                   'dodatkowe_katalogi': dodatkowe}
    # Udostępniony katalog Operatora (hub_udostepnienia) — wpływa na
    # --settings (RW), --add-dir, blok [ŚRODOWISKO] i odcisk kontekstu.
    udost = _udostepnienie_wiadomosci(dane)
    if udost:
        uprawnienia['udostepnienie'] = udost

    model = (dane.get('model') or '').strip()
    if model and model not in MODELE:
        handler._json({'ok': False, 'blad': f'Nieznany model: {model!r}. '
                       f'Dozwolone: {", ".join(MODELE)}.'}, 400)
        return
    sesja = _czysty_id(dane.get('sesja'))
    effort = _parsuj_effort(dane)
    tryb_uprawnien = str(dane.get('tryb_uprawnien') or '').strip()
    if tryb_uprawnien == 'manual':
        tryb_uprawnien = 'default'
    if tryb_uprawnien and tryb_uprawnien not in TRYBY_UPRAWNIEN:
        handler._json({'ok': False,
                       'blad': f'Nieznany tryb uprawnień: {tryb_uprawnien!r}. '
                               f'Dozwolone: {", ".join(TRYBY_UPRAWNIEN)}.'}, 400)
        return
    fork_sesji = bool(dane.get('fork_sesji'))
    narzedzia_wylaczone = [n for n in (dane.get('narzedzia_wylaczone') or [])
                           if n in NARZEDZIA_PRZELACZALNE]
    konektory_wylaczone = [str(x) for x in
                           (dane.get('konektory_wylaczone') or [])
                           if isinstance(x, str)]
    skille_wybrane = dane.get('skille')
    if isinstance(skille_wybrane, list):
        skille_wybrane = [n for n in (
            _sanityzuj_nazwe_skilla(x) for x in skille_wybrane) if n]
    else:
        skille_wybrane = None      # brak pola (stary front) → wszystkie
    srodowiska_zdalne, blad_srod = _parsuj_srodowiska(dane)
    if blad_srod:
        handler._json({'ok': False, 'blad': blad_srod}, 400)
        return
    if srodowiska_zdalne and not uprawnienia.get('serwery_ssh'):
        handler._json({'ok': False,
                       'blad': 'Środowisko zdalne wymaga włączonego '
                               'uprawnienia „SSH do serwerów”.'}, 400)
        return
    try:
        limit_s = int(dane.get('limit_s') or LIMIT_DOMYSLNY_S)
    except (TypeError, ValueError):
        limit_s = LIMIT_DOMYSLNY_S
    limit_s = max(LIMIT_MIN_S, min(LIMIT_MAX_S, limit_s))
    # z7 (2026-07-30): przestarzały front (karta załadowana przed zmianą
    # ustawień) potrafi przysłać stary, NIŻSZY limit — biegi z agentami tła
    # były wtedy ubijane po 600 s w połowie pracy. Serwer podnosi limit do
    # wartości zapisanej w ustawieniach (nigdy nie obniża tego z żądania).
    try:
        _limit_ust = int(_ustawienia_wczytaj().get('limit_czasu_s') or 0)
        if LIMIT_MIN_S <= _limit_ust <= LIMIT_MAX_S:
            limit_s = max(limit_s, _limit_ust)
    except Exception as blad:
        # Cichy blad zostawial limit z zadania, czyli mogl ubic bieg wczesniej.
        log.warning('P1-5: nie odczytano limitu czasu z ustawien (%s) — zostaje %s s',
                    blad, limit_s)

    try:
        miejsce = _miejsce_eadmin(MIEJSCE_BIEGU)
    except miejsce_code_cli.BladMiejsca as blad:
        handler._json({'ok': False, 'blad': str(blad)}, 500)
        return
    program = miejsce.program
    instrukcja = _tresc_instrukcji()
    if not instrukcja:
        # fail-closed: bez instrukcji nie składamy promptu zastępczego
        handler._json({'ok': False,
                       'blad': f'Brak instrukcji systemowej: '
                               f'{PLIK_INSTRUKCJI}'}, 500)
        return

    if sesja:
        _przenies_transkrypt_sesji(sesja, katalog)
    _sprzatnij_stare_biegi()
    if not _zajmij_id_biegu(id_biegu):   # P2-19
        handler._json({'ok': False,
                       'blad': f'Bieg {id_biegu} już trwa.'}, 409)
        return

    prompt = (instrukcja + _blok_kontraktowy() + _prefiks_tozsamosci() + '\n\n'
              + _blok_srodowiska(katalog, uprawnienia, dodatkowe)
              + _blok_srodowiska_zdalnego(srodowiska_zdalne))
    try:
        plik_ustawien = _zapisz_ustawienia_tmp(_ustawienia_z_miejsca(
            miejsce, _zbuduj_ustawienia(uprawnienia, katalog, dodatkowe,
                                        narzedzia_wylaczone)))
    except (OSError, miejsce_code_cli.BladMiejsca) as blad:
        _zwolnij_id_biegu(id_biegu)      # P2-19: start nieudany
        handler._json({'ok': False,
                       'blad': f'Plik ustawień biegu: {blad}'}, 500)
        return

    # Prompt plikiem, nie literałem argv — jądro limituje pojedynczy
    # argument execve do 128 KB (MAX_ARG_STRLEN); prewencyjnie, spójnie
    # z pozostałymi dwoma kanałami.
    fd_prompt, nazwa_prompt = tempfile.mkstemp(prefix='eadmin-sysprompt-',
                                               suffix='.txt')
    with os.fdopen(fd_prompt, 'w', encoding='utf-8') as plik_prompt:
        plik_prompt.write(prompt)
    wywolanie = [program, *miejsce.przedrostek, '-p', wiadomosc,
                 '--output-format', 'stream-json', '--verbose',
                 '--system-prompt-file', nazwa_prompt,
                 '--settings', str(plik_ustawien)]
    if sesja:
        wywolanie += ['--resume', sesja]
        if fork_sesji:
            wywolanie += ['--fork-session']   # nowa gałąź — oryginał nietknięty
    wywolanie += ['--model', MODEL_WYMUSZONY]
    if effort:
        wywolanie += ['--effort', effort]
    if tryb_uprawnien:
        wywolanie += ['--permission-mode', tryb_uprawnien]
    _skille_rt = _przebuduj_skille_runtime(skille_wybrane)
    if _skille_rt:
        wywolanie += ['--plugin-dir', _skille_rt]
    _mcp = _mcp_konfig_biegu(konektory_wylaczone)
    if _mcp:
        wywolanie += ['--mcp-config', _mcp]
    # P2-4: bieg NIE dziedziczy serwerow MCP z katalogu roboczego. Bez tej
    # flagi `claude` doklada wszystko, co znajdzie w `.mcp.json` katalogu
    # Operatora. Z flaga liczy sie wylacznie to, co poda Hub przez
    # --mcp-config.
    wywolanie += ['--strict-mcp-config']
    for _a in (_harness().get('argumenty_cli') or []):
        if isinstance(_a, str) and _a:
            wywolanie.append(_a)
    wywolanie += list(miejsce.argumenty)
    for kat in dodatkowe:
        wywolanie += ['--add-dir', kat]
    if uprawnienia.get('udostepnienie'):
        wywolanie += ['--add-dir', uprawnienia['udostepnienie']['sciezka']]

    # G6 (Faza C2b): snapshot katalogu roboczego PRZED biegiem RW — umożliwia
    # późniejsze cofnięcie zmian. Addytywne, best-effort: awaria snapshotu
    # NIGDY nie przerywa biegu. Tworzony tylko dla biegów z prawem zapisu.
    try:
        _sprzataj_snapshoty()
    except Exception:  # noqa: BLE001 — sprzatanie nie moze przerwac startu
        log.exception('P1-5: sprzatanie snapshotow przed biegiem %s', id_biegu)
    try:
        _sprzataj_zadania()
    except Exception:  # noqa: BLE001
        log.exception('P1-5: sprzatanie rekordow zadan przed biegiem %s',
                      id_biegu)
    try:
        _sprzataj_kopie()          # P2-10: rotacja aplikacja/_backups
    except Exception:  # noqa: BLE001
        log.exception('P2-10: rotacja kopii przed biegiem %s', id_biegu)
    snapshot_dir = None
    if uprawnienia.get('zapis'):
        try:
            snapshot_dir = _snapshot_przed(id_biegu, katalog)
        except Exception:
            snapshot_dir = None

    srodowisko = _srodowisko_eadmin(miejsce)
    try:
        proces = subprocess.Popen(
            wywolanie, cwd=katalog, env=srodowisko,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding='utf-8', errors='replace',
            start_new_session=True)   # P1-2: wlasna grupa procesow biegu
    except OSError as blad:
        log.exception('START biegu nieudany (katalog=%s, model=%s)',
                      katalog, MODEL_WYMUSZONY)
        for _p in (str(plik_ustawien), nazwa_prompt):
            try:
                Path(_p).unlink(missing_ok=True)
            except OSError:
                log.exception('Sprzatanie po nieudanym starcie: %s', _p)
        _zwolnij_id_biegu(id_biegu)      # P2-19: start nieudany
        handler._json({'ok': False, 'blad': f'Uruchomienie: {blad}'}, 500)
        return

    bieg = {'proces': proces, 'kolejka': queue.Queue(maxsize=SSE_KOLEJKA_MAX),
            'przerwano': False, 'zakonczony': False,
            'start': time.monotonic(), 'sesja': sesja or None,
            'plik_ustawien': str(plik_ustawien),
            # P1-1: pliki tymczasowe biegu sprzatane w finally _czytaj_bieg;
            # klucz zgodny ze sciezka strumieniowa.
            # P2-13: doklada sie tu rowniez odfiltrowana konfiguracja MCP,
            # ktorej dotad nikt nie kasowal.
            'pliki_tmp': ([nazwa_prompt, str(plik_ustawien)]
                          + ([_mcp] if _mcp else [])),
            'katalog': katalog,
            'uprawnienia': uprawnienia, 'model': model, 'wynik': None,
            'effort': effort or None,
            'tryb_uprawnien': tryb_uprawnien or 'default',
            'srodowisko_pracy': ([w['id'] for w in srodowiska_zdalne] or ['danaco-system']),
            'limit_przekroczony': False, 'snapshot_dir': snapshot_dir,
            'zmienione_pliki': [], 'wywolanie': list(wywolanie),
            'srodowisko': srodowisko}
    _zarejestruj_bieg(id_biegu, bieg)    # P2-19: wpis + zdjęcie rezerwacji
    try:
        bieg['plik_zadania'] = str(_utworz_zadanie(id_biegu, bieg))
    except Exception:
        log.exception('P1-5: nie zalozono rekordu zadania dla biegu %s',
                      id_biegu)
        bieg['plik_zadania'] = None
    watek = threading.Thread(target=_czytaj_bieg,
                             args=(id_biegu, bieg, limit_s),
                             name=f'eadmin-bieg-{id_biegu}', daemon=True)
    watek.start()
    log.info('START biegu %s: katalog=%s model=%s limit=%s s pid=%s',
             id_biegu, katalog, MODEL_WYMUSZONY, limit_s,
             getattr(proces, 'pid', '?'))
    handler._json({'ok': True, 'id_biegu': id_biegu, 'katalog': katalog,
                   'uprawnienia': uprawnienia, 'limit_s': limit_s})


def obsluz_strumien(handler, id_biegu: str) -> None:
    """GET /api/eadmin/strumien/<id_biegu> — SSE zdarzeń biegu NA ŻYWO."""
    id_biegu = _czysty_id(id_biegu)
    with _biegi_blokada:
        bieg = _BIEGI.get(id_biegu)
    if bieg is None:
        handler._error(404, f'Brak biegu {id_biegu} (zakończony albo '
                            'nieznany).')
        return
    try:
        handler.send_response(200)
        handler.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        handler.send_header('Cache-Control', 'no-cache, no-store')
        handler.send_header('Connection', 'keep-alive')
        # Strumień SSE nie ma Content-Length: po jego końcu połączenie musi
        # zostać zamknięte, inaczej klient nie dostanie EOF (HTTP/1.0 + keep-alive).
        handler.close_connection = True
        handler.send_header('X-Accel-Buffering', 'no')
        handler.end_headers()
        handler.wfile.write(b'retry: 3000\n\n')
        handler.wfile.flush()
    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
        return
    try:
        while True:
            try:
                zdarzenie, dane = bieg['kolejka'].get(timeout=SSE_KEEPALIVE_S)
            except queue.Empty:
                # keep-alive komentarzem SSE co SSE_KEEPALIVE_S
                handler.wfile.write(b': keep-alive\n\n')
                handler.wfile.flush()
                continue
            handler.wfile.write(
                f'event: {zdarzenie}\ndata: {dane}\n\n'.encode('utf-8'))
            handler.wfile.flush()
            if zdarzenie == 'koniec':
                break
    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError,
            OSError):
        pass
    finally:
        # sprzątanie rejestru po zdrenowaniu (bieg zakończony) — przy zerwaniu
        # połączenia w trakcie biegu wpis zostaje (STOP nadal możliwy).
        with _biegi_blokada:
            if _BIEGI.get(id_biegu) is bieg and bieg.get('zakonczony'):
                _BIEGI.pop(id_biegu, None)


def obsluz_stop(handler, dane: dict) -> None:
    """POST /api/eadmin/stop — {id_biegu} → terminate procesu claude."""
    id_biegu = _czysty_id(dane.get('id_biegu'))
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return
    # P2-7: CALY odczyt stanu biegu — `zakonczony` oraz referencja do procesu
    # — idzie POD blokada, jednym zamachem. `_czytaj_bieg` podmienia
    # `bieg['proces']` w fallbacku sesji, wiec STOP potrafil trafic w proces,
    # ktory przestal juz byc procesem tego biegu.
    with _biegi_blokada:
        bieg = _BIEGI.get(id_biegu)
        if bieg is not None:
            bieg['przerwano'] = True
            zakonczony = bool(bieg.get('zakonczony'))
            proces_biegu = bieg.get('proces')
        else:
            zakonczony, proces_biegu = True, None
    if bieg is None or zakonczony:
        handler._json({'ok': False,
                       'blad': 'Brak trwającego biegu o tym id_biegu.'}, 404)
        return
    # P1-2: STOP konczy CALA grupe procesow biegu (claude wraz z potomstwem),
    # z eskalacja do SIGKILL po 5 s.
    try:
        _ubij_drzewo_z_eskalacja(proces_biegu)
    except (OSError, KeyError, AttributeError):
        log.exception('P1-2: STOP biegu %s — nie ubito drzewa procesow',
                      id_biegu)
    handler._json({'ok': True, 'przerwano': True, 'id_biegu': id_biegu})


def obsluz_drzewo(handler) -> None:
    """GET /api/eadmin/drzewo?sciezka=… — listing katalogu (tylko odczyt).
    Sanityzacja: realpath + biała lista korzeni; poza korzeniami → 400."""
    zapytanie = urllib.parse.parse_qs(
        urllib.parse.urlparse(handler.path).query)
    surowa = (zapytanie.get('sciezka') or [KORZENIE_DOZWOLONE[0]])[0]
    sciezka = _sciezka_dozwolona(urllib.parse.unquote(surowa))
    if not sciezka:
        handler._json({'ok': False,
                       'blad': 'Ścieżka poza dozwolonymi korzeniami '
                               f'({", ".join(KORZENIE_DOZWOLONE)}).',
                       'korzenie': list(KORZENIE_DOZWOLONE)}, 400)
        return
    if not os.path.isdir(sciezka):
        handler._json({'ok': False,
                       'blad': f'Nie jest katalogiem: {sciezka}'}, 400)
        return
    pozycje = []
    obciete = False
    try:
        with os.scandir(sciezka) as wpisy:
            for wpis in wpisy:
                try:
                    katalogowy = wpis.is_dir(follow_symlinks=False)
                    rozmiar = 0 if katalogowy else wpis.stat(
                        follow_symlinks=False).st_size
                except OSError:
                    continue
                pozycje.append({'nazwa': wpis.name,
                                'typ': 'katalog' if katalogowy else 'plik',
                                'rozmiar': rozmiar})
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Odczyt katalogu: {blad}'}, 500)
        return
    pozycje.sort(key=lambda p: (p['typ'] != 'katalog',
                                p['nazwa'].lower()))
    if len(pozycje) > LIMIT_POZYCJI_DRZEWA:
        pozycje = pozycje[:LIMIT_POZYCJI_DRZEWA]
        obciete = True
    nadrzedny = os.path.dirname(sciezka)
    handler._json({'ok': True, 'sciezka': sciezka,
                   'nadrzedny': nadrzedny if _sciezka_dozwolona(nadrzedny)
                   else None,
                   'pozycje': pozycje, 'obciete': obciete,
                   'korzenie': list(KORZENIE_DOZWOLONE)})


# ── P2-24: kontrola zgodnosci CLI po aktualizacji ───────────────────────────
# Instalacja `claude` nie jest przypieta, wiec wersja moze zmienic sie bez
# naszego udzialu, a z nia znikna flagi, na ktorych stoi bieg. Odpowiedz:
# DISABLE_AUTOUPDATER oraz sonda, ktorej wynik idzie w /status.
# Ponizej flagi widoczne w `claude --help`.
FLAGI_WYMAGANE = (
    '-p', '--output-format', '--verbose',
    '--settings', '--resume', '--fork-session', '--model', '--effort',
    '--permission-mode', '--plugin-dir', '--mcp-config',
    '--strict-mcp-config', '--add-dir', '--input-format',
)
# Flagi UKRYTE (`hideHelp` w CLI): dzialaja, ale nie ma ich w `--help`, wiec
# sonda ich NIE sprawdza — ich zniknieciu towarzyszylby blad startu biegu,
# nie cicha zmiana zachowania. Trzymane tu, zeby lista uzywanych flag byla
# w jednym miejscu.
FLAGI_UKRYTE = ('--system-prompt-file',)
_zgodnosc_cache: dict = {'wersja': None, 'wynik': None}
_zgodnosc_blokada = threading.Lock()


def _zgodnosc_cli(program: str, wersja: str) -> dict:
    """Sprawdza, czy `claude --help` zna KAZDA flage z FLAGI_WYMAGANE.

    Wynik buforowany per wersja CLI — sonda uruchamia sie raz po kazdej
    zmianie wersji, a nie przy kazdym odpytaniu statusu."""
    with _zgodnosc_blokada:
        if _zgodnosc_cache['wersja'] == wersja and _zgodnosc_cache['wynik']:
            return _zgodnosc_cache['wynik']
    try:
        w = subprocess.run([program, '--help'], capture_output=True,
                           text=True, timeout=30, env=_srodowisko_eadmin())
        pomoc = (w.stdout or '') + (w.stderr or '')
    except (subprocess.TimeoutExpired, OSError) as blad:
        log.warning('P2-24: nie odczytano `claude --help`: %s', blad)
        return {'ok': None, 'wersja': wersja,
                'blad': f'claude --help: {type(blad).__name__}'}
    brakujace = [f for f in FLAGI_WYMAGANE if f not in pomoc]
    wynik = {'ok': not brakujace, 'wersja': wersja,
             'sprawdzone': len(FLAGI_WYMAGANE), 'brakujace': brakujace,
             'nieprobowane': list(FLAGI_UKRYTE),
             'efforty_znane': [e for e in EFFORTY if e in pomoc]}
    if brakujace:
        log.error('P2-24: CLI %s NIE ZNA flag uzywanych przez modul: %s',
                  wersja, ', '.join(brakujace))
    with _zgodnosc_blokada:
        _zgodnosc_cache['wersja'] = wersja
        _zgodnosc_cache['wynik'] = wynik
    return wynik


def _hosty_konfig() -> dict:
    """konfiguracja/eadmin-hosty.json z nałożeniem na domyślne."""
    hosty = json.loads(json.dumps(HOSTY_DOMYSLNE))   # głęboka kopia
    try:
        dane = json.loads(PLIK_HOSTOW.read_text(encoding='utf-8'))
        for klucz, wpis in (dane or {}).items():
            if klucz in hosty and isinstance(wpis, dict):
                hosty[klucz].update(wpis)
    except (OSError, ValueError):
        # Bez tego wykaz srodowisk cicho tracil dane hostow.
        log.warning('P1-5: nie wczytano danych hostow — wykaz srodowisk '
                    'bez uzupelnien', exc_info=True)
    return hosty


def _test_ssh(adres: str, limit: int = 6) -> tuple[bool, str]:
    """`ssh -o BatchMode=yes <adres> hostname` — (ok, hostname/błąd)."""
    czesci = adres.split()
    cel = czesci[-1] if czesci else adres
    try:
        wynik = subprocess.run(
            ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5',
             cel, 'hostname'],
            capture_output=True, text=True, timeout=limit)
    except subprocess.TimeoutExpired:
        return False, f'przekroczono limit {limit} s'
    except OSError as blad:
        return False, str(blad)
    if wynik.returncode == 0:
        return True, (wynik.stdout or '').strip()
    return False, _skrot((wynik.stderr or 'błąd połączenia').strip(), 160)


def obsluz_status(handler) -> None:
    """GET /api/eadmin/status — łączność claude + hosty (test SSH na żywo)."""
    # P2-5: odsmiecanie rejestru _BIEGI bylo wolane tylko przy starcie biegu.
    # Status i lista zadan sa odpytywane cyklicznie, wiec GC ma teraz stale
    # tetno niezalezne od biegow.
    _sprzatnij_stare_biegi()
    miejsce, blad_miejsca = None, ''
    try:
        miejsce = _miejsce_eadmin()
    except miejsce_code_cli.BladMiejsca as blad:
        blad_miejsca = str(blad)
    program = miejsce.program_cli if miejsce else None
    claude_info = {'ok': False, 'program': program}
    if program:
        try:
            w = subprocess.run([program, '--version'], capture_output=True,
                               text=True, timeout=20, env=_srodowisko_eadmin(miejsce))
            _wersja = (w.stdout or w.stderr).strip()
            claude_info = {'ok': w.returncode == 0, 'program': program,
                           'wersja': _wersja}
            # P2-24: sonda flag — buforowana per wersja CLI
            try:
                claude_info['zgodnosc'] = _zgodnosc_cli(program, _wersja)
            except Exception:  # noqa: BLE001 — status musi sie wyswietlic
                log.exception('P2-24: sonda zgodnosci CLI')
        except (subprocess.TimeoutExpired, OSError) as blad:
            claude_info = {'ok': False, 'program': program,
                           'blad': f'claude --version: {blad}'}
    else:
        claude_info['blad'] = blad_miejsca

    hosty_cfg = _hosty_konfig()
    hosty = []
    # danaco-system — maszyna lokalna procesu Hub: zawsze ok.
    hosty.append({'id': 'danaco-system',
                  'etykieta': hosty_cfg['danaco-system']['etykieta'],
                  'stan': 'ok', 'szczegoly': 'serwer lokalny'})
    # danaco-nexus — realny test ssh (BatchMode, timeout 6 s).
    ok, info = _test_ssh(hosty_cfg['danaco-nexus']['dostep'])
    hosty.append({'id': 'danaco-nexus',
                  'etykieta': hosty_cfg['danaco-nexus']['etykieta'],
                  'stan': 'ok' if ok else 'blad',
                  'szczegoly': info,
                  'dostep': hosty_cfg['danaco-nexus']['dostep']})
    # komputer-operatora — dopóki brak hosta w konfiguracji: wymaga
    # konfiguracji (dostępu NIE symulujemy).
    pc = hosty_cfg['komputer-operatora']
    if (pc.get('dostep') or '').strip():
        ok, info = _test_ssh(pc['dostep'])
        hosty.append({'id': 'komputer-operatora',
                      'etykieta': pc['etykieta'],
                      'stan': 'ok' if ok else 'blad',
                      'szczegoly': info, 'dostep': pc['dostep']})
    else:
        hosty.append({'id': 'komputer-operatora',
                      'etykieta': pc['etykieta'],
                      'stan': 'wymaga-konfiguracji',
                      'szczegoly': pc.get('podpowiedz', ''),
                      'dostep': ''})

    handler._json({'ok': True, 'claude': claude_info, 'hosty': hosty,
                   'modele': list(MODELE),
                   'korzenie': list(KORZENIE_DOZWOLONE),
                   'limit_domyslny_s': LIMIT_DOMYSLNY_S,
                   'instrukcja': PLIK_INSTRUKCJI.name,
                   'instrukcja_jest': bool(_tresc_instrukcji()),
                   # KROK 3: zdolność trybu strumieniowego (mid-turn injection).
                   # Front bramkuje na tym POST-through zamiast kolejki; przy OFF
                   # zachowanie identyczne jak dotąd (wiadomość „wpada w kolejkę").
                   'strumien': bool(_STRUMIEN_WLACZONY
                                    and _eadmin_strumien is not None),
                   # P1-7: zdrowie aktywnego profilu — front moze ostrzec
                   # PRZED startem dlugiego biegu, a nie dopiero po nim.
                   'subskrypcja': _zdrowie_kanalu()})


# ═══════════════════════════════════════════════════════════════════════════
# FAZA C1 — FALA 1: wymiana plików, ustawienia, dziennik, licznik zużycia.
# Stdlib-only; endpointy przez adaptery serwer_hub → _ROUTES_NOWE.
# ═══════════════════════════════════════════════════════════════════════════

# ── F1: wymiana plików w oknie ──────────────────────────────────────────────
LIMIT_WGRYWANIA_B = 25 * 1024 * 1024        # 25 MB (spójnie z czatem)
PODKATALOG_WGRANE = '_zalaczniki_eadmin'    # gdzie backend składa wgrane pliki
# Zakres rozszerzeń dopuszczonych do wgrania — szerszy niż w czacie, bo
# Danaco Pilot pracuje z konfiguracją/kodem/certyfikatami infrastruktury.
ROZSZERZENIA_WGRYWANE = {
    '.pdf', '.docx', '.doc', '.odt', '.rtf', '.txt', '.md', '.markdown',
    '.csv', '.tsv', '.json', '.yaml', '.yml', '.toml', '.ini', '.conf',
    '.cfg', '.log', '.xml', '.html', '.htm', '.css', '.js', '.py', '.sh',
    '.sql', '.service', '.timer', '.env', '.pem', '.crt', '.pub', '.key',
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico',
    '.zip', '.tar', '.gz', '.tgz',
}


def _sanityzuj_nazwe(nazwa) -> str:
    """Czysty basename bez path traversal i znaków sterujących (wzór z czatu)."""
    nazwa = os.path.basename(str(nazwa or '').replace('\\', '/')).strip()
    nazwa = re.sub(r'[^0-9A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ ._\-()]+', '_', nazwa)
    nazwa = nazwa.strip(' .')
    return nazwa[:120] or 'plik'


def obsluz_plik(handler, dane: dict) -> None:
    """POST /api/eadmin/plik — wgranie pliku (base64) do katalogu roboczego
    rozmowy albo katalogu dodatkowego. Zapisuje BACKEND, nie model, więc nie
    przechodzi przez reguły permissions biegu.

    Bezpieczeństwo: realpath + biała lista korzeni, sanityzacja nazwy, limit
    25 MB, zapis do _zalaczniki_eadmin/ bez nadpisywania."""
    nazwa = _sanityzuj_nazwe(dane.get('nazwa'))
    rozszerzenie = Path(nazwa).suffix.lower()
    # Właściciel (2026-07-16): dozwolone WSZYSTKIE rodzaje plików — whitelista
    # rozszerzeń zniesiona na wyraźne polecenie. Chronią: sanityzacja nazwy,
    # limit rozmiaru, brak nadpisywania i to, że pliki są tylko składowane.
    if not nazwa:
        handler._json({'ok': False, 'blad': 'Brak poprawnej nazwy pliku.'}, 400)
        return
    baza = _sciezka_dozwolona(dane.get('katalog_docelowy')
                              or dane.get('katalog_roboczy'))
    if not baza:
        handler._json({'ok': False,
                       'blad': 'Katalog docelowy poza dozwolonymi korzeniami '
                               f'({", ".join(KORZENIE_DOZWOLONE)}).'}, 400)
        return
    if not os.path.isdir(baza):
        handler._json({'ok': False,
                       'blad': f'Katalog docelowy nie istnieje: {baza}'}, 400)
        return
    surowe = str(dane.get('content_base64') or '')
    if len(surowe) > LIMIT_WGRYWANIA_B * 4 // 3 + 16:
        handler._json({'ok': False, 'blad': 'Plik przekracza limit 25 MB.'}, 413)
        return
    try:
        tresc = base64.b64decode(surowe, validate=True)
    except (ValueError, TypeError):
        handler._json({'ok': False, 'blad': 'Niepoprawne content_base64.'}, 400)
        return
    if not tresc:
        handler._json({'ok': False, 'blad': 'Pusty plik.'}, 400)
        return
    if len(tresc) > LIMIT_WGRYWANIA_B:
        handler._json({'ok': False, 'blad': 'Plik przekracza limit 25 MB.'}, 413)
        return
    katalog = Path(baza) / PODKATALOG_WGRANE
    try:
        katalog.mkdir(parents=True, exist_ok=True)
        cel = katalog / nazwa
        licznik = 1
        trzon = Path(nazwa).stem
        while cel.exists():
            cel = katalog / f'{trzon} ({licznik}){rozszerzenie}'
            licznik += 1
        cel.write_bytes(tresc)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis pliku: {blad}'}, 500)
        return
    handler._json({'ok': True, 'sciezka': str(cel), 'nazwa': cel.name,
                   'bajty': len(tresc)})


# ── F2: menu ustawień + konfiguracja platformy ─────────────────────────────
PLIK_USTAWIEN = KONFIGURACJA / 'eadmin-ustawienia.json'
_KATALOG_KOPII = BASE / '_backups'

# ── P2-10: rotacja katalogu kopii ───────────────────────────────────────────
# Katalog _backups nie mial ZADNEJ rotacji. Rotujemy WYLACZNIE kopie zakladane
# automatycznie przez kod Huba, rozpoznawane po scislym wzorcu nazwy — kopie
# reczne, katalogi i wszystko poza wzorcem sa NIETYKALNE.
# W kazdej grupie zostaje minimum najnowszych plikow.
KOPIE_MAX_NA_GRUPE = 20
KOPIE_MIN_NA_GRUPE = 5        # zostaje zawsze, niezaleznie od wieku
KOPIE_RETENCJA_DNI = 60
# grupa = rodzina kopii tego samego zrodla
_WZORCE_KOPII_AUTOMATYCZNYCH = (
    # serwer_hub._save_settings → settings_YYYYMMDD_HHMMSS.json
    (re.compile(r'^settings_\d{8}_\d{6}\.json$'), 'settings'),
    # serwer_hub._backup_vault_throttled → vault_YYYYMMDD_HHMMSS.json
    (re.compile(r'^vault_\d{8}_\d{6}\.json$'), 'vault'),
    # obsluz_ustawienia_zapis → eadmin-ustawienia.YYYYMMDD-HHMMSS.json
    (re.compile(r'^eadmin-ustawienia\.\d{8}-\d{6}\.json$'),
     'eadmin-ustawienia'),
    # obsluz_konfiguracja_zapis → konfiguracja-<nazwa>.<ts>
    # serwer_hub._handle_admin_agenty_zapis → konfiguracja-agenty.<ts>.json
    # Rozszerzenie po znaczniku czasu tylko jako typ pliku (json/txt/md);
    # nazwy z dopiskiem opisowym to kopie RECZNE i automat ich nie rusza.
    (re.compile(r'^konfiguracja-(?P<grupa>.+?)'
                r'\.\d{8}-\d{6}(?:\.(?:json|txt|md))?$'), None),
)


def _grupa_kopii(nazwa: str) -> str | None:
    """Nazwa grupy rotacyjnej dla pliku kopii albo None (plik nietykalny)."""
    for wzor, stala in _WZORCE_KOPII_AUTOMATYCZNYCH:
        dop = wzor.match(nazwa)
        if not dop:
            continue
        if stala:
            return stala
        try:
            return 'konfiguracja-' + dop.group('grupa')
        except IndexError:
            return None
    return None


def _sprzataj_kopie() -> None:
    """P2-10: rotacja automatycznych kopii w aplikacja/_backups.

    Best-effort, wzorem _sprzataj_snapshoty/_sprzataj_zadania: kazdy blad
    jest logowany, ale nigdy nie przerywa obslugi zadania."""
    try:
        if not _KATALOG_KOPII.is_dir():
            return
        wpisy = [w for w in os.scandir(_KATALOG_KOPII) if w.is_file()]
    except OSError:
        log.exception('P2-10: nie odczytano katalogu kopii %s', _KATALOG_KOPII)
        return
    grupy: dict[str, list] = {}
    for w in wpisy:
        grupa = _grupa_kopii(w.name)
        if grupa:
            grupy.setdefault(grupa, []).append(w)
    prog = time.time() - KOPIE_RETENCJA_DNI * 86400
    usuniete = 0
    for grupa, pliki in grupy.items():
        # najnowsze pierwsze; nazwa niesie znacznik czasu, wiec sortowanie po
        # nazwie jest odporne na zmiane mtime przy kopiowaniu katalogu
        pliki.sort(key=lambda w: w.name, reverse=True)
        for i, w in enumerate(pliki):
            if i < KOPIE_MIN_NA_GRUPE:
                continue
            if i >= KOPIE_MAX_NA_GRUPE:
                do_usuniecia = True
            else:
                try:
                    do_usuniecia = w.stat().st_mtime < prog
                except OSError:
                    do_usuniecia = False
            if not do_usuniecia:
                continue
            try:
                os.unlink(w.path)
                usuniete += 1
            except OSError:
                log.exception('P2-10: nie usunieto kopii %s', w.path)
    if usuniete:
        log.info('P2-10: rotacja kopii — usunieto %s plikow z %s',
                 usuniete, _KATALOG_KOPII)


ROZMIAR_CZCIONKI_MIN, ROZMIAR_CZCIONKI_MAX = 11, 20
USTAWIENIA_DOMYSLNE = {
    'model_domyslny': '',       # '' = model domyślny konta
    'uprawnienia': {'zapis': False, 'powloka': False, 'serwery_ssh': False},
    'katalog_startowy': '',     # '' = brak (UI wybierze korzeń poglądowo)
    'rozmiar_czcionki': 13,     # px transkryptu
    'limit_czasu_s': LIMIT_DOMYSLNY_S,
}


# `_ustawienia_wczytaj` woła się przy każdym żądaniu. Bez wartownika uszkodzony
# plik dawałby wpis w dzienniku na każde z nich — szum zamiast diagnozy.
_ustawienia_ostatni_blad = None


def _ustawienia_wczytaj() -> dict:
    """eadmin-ustawienia.json z nałożeniem na domyślne (tylko znane klucze).
    Brak/uszkodzenie pliku → kopia domyślnych."""
    dane = json.loads(json.dumps(USTAWIENIA_DOMYSLNE))   # głęboka kopia
    try:
        if PLIK_USTAWIEN.is_file():
            surowe = json.loads(PLIK_USTAWIEN.read_text(encoding='utf-8'))
            if isinstance(surowe, dict):
                if isinstance(surowe.get('model_domyslny'), str):
                    dane['model_domyslny'] = surowe['model_domyslny']
                upr = surowe.get('uprawnienia')
                if isinstance(upr, dict):
                    for k in ('zapis', 'powloka', 'serwery_ssh'):
                        if k in upr:
                            dane['uprawnienia'][k] = bool(upr[k])
                if isinstance(surowe.get('katalog_startowy'), str):
                    dane['katalog_startowy'] = surowe['katalog_startowy']
                if isinstance(surowe.get('rozmiar_czcionki'), (int, float)):
                    dane['rozmiar_czcionki'] = int(surowe['rozmiar_czcionki'])
                if isinstance(surowe.get('limit_czasu_s'), (int, float)):
                    dane['limit_czasu_s'] = int(surowe['limit_czasu_s'])
    except (OSError, ValueError) as blad:
        # Uszkodzony plik cicho cofal ustawienia Operatora do domyslnych.
        global _ustawienia_ostatni_blad
        opis = f'{type(blad).__name__}: {blad}'
        if opis != _ustawienia_ostatni_blad:
            _ustawienia_ostatni_blad = opis
            log.warning('P1-5: nie wczytano ustawien z %s (%s) — zostaja domyslne',
                        PLIK_USTAWIEN, opis)
    return dane


def _ustawienia_zapisz(dane: dict) -> str | None:
    """Atomowy zapis eadmin-ustawienia.json (tmp + os.replace). Zwraca None
    albo tekst błędu."""
    # P3-9: plik posredni ma UNIKALNA nazwe (mkstemp), a nie stala
    # '<plik>.tmp' — dwa rownolegle zapisy pisaly do jednego pliku
    # posredniego i mogly przemieszac tresc. Wzorzec przeniesiony
    # z _subskrypcje._zapisz_stan_atomowo (tmp + fsync + os.replace).
    try:
        KONFIGURACJA.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix='.' + PLIK_USTAWIEN.name + '.',
                                   dir=str(KONFIGURACJA))
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as fh:
                fh.write(json.dumps(dane, ensure_ascii=False, indent=2) + '\n')
                fh.flush()
                os.fsync(fh.fileno())
            os.chmod(tmp, 0o644)
            os.replace(tmp, PLIK_USTAWIEN)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise
        return None
    except OSError as blad:
        return f'{type(blad).__name__}: {blad}'


def obsluz_ustawienia_get(handler) -> None:
    """GET /api/eadmin/ustawienia — bieżąca konfiguracja platformy + metadane
    (dozwolone modele, korzenie, zakresy). Tworzy plik z domyślnymi przy
    pierwszym odczycie."""
    dane = _ustawienia_wczytaj()
    if not PLIK_USTAWIEN.is_file():
        _ustawienia_zapisz(dane)
    handler._json({'ok': True, 'plik': str(PLIK_USTAWIEN), 'ustawienia': dane,
                   'modele': list(MODELE),
                   'korzenie': list(KORZENIE_DOZWOLONE),
                   'rozmiar_min': ROZMIAR_CZCIONKI_MIN,
                   'rozmiar_max': ROZMIAR_CZCIONKI_MAX,
                   'limit_min_s': LIMIT_MIN_S, 'limit_max_s': LIMIT_MAX_S})


def obsluz_ustawienia_zapis(handler, dane: dict) -> None:
    """POST /api/eadmin/ustawienia — walidacja + backup + zapis atomowy.
    Nowe rozmowy dziedziczą te domyślne (egzekwuje frontend eadmin.js)."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    nowe = _ustawienia_wczytaj()
    bledy = []

    if 'model_domyslny' in dane:
        m = str(dane.get('model_domyslny') or '').strip()
        if m and m not in MODELE:
            bledy.append(f'model_domyslny: dozwolone „" (domyślny) albo '
                         f'{", ".join(MODELE)}.')
        else:
            nowe['model_domyslny'] = m

    if 'uprawnienia' in dane:
        upr = dane.get('uprawnienia')
        if not isinstance(upr, dict):
            bledy.append('uprawnienia: oczekiwano obiektu.')
        else:
            for k in ('zapis', 'powloka', 'serwery_ssh'):
                if k in upr:
                    nowe['uprawnienia'][k] = bool(upr[k])

    if 'katalog_startowy' in dane:
        kat = str(dane.get('katalog_startowy') or '').strip()
        if not kat:
            nowe['katalog_startowy'] = ''
        else:
            rz = _sciezka_dozwolona(kat)
            if not rz or not os.path.isdir(rz):
                bledy.append('katalog_startowy: poza dozwolonymi korzeniami '
                             'albo nie jest katalogiem.')
            else:
                nowe['katalog_startowy'] = rz

    if 'rozmiar_czcionki' in dane:
        try:
            r = int(dane.get('rozmiar_czcionki'))
        except (TypeError, ValueError):
            r = None
        if r is None or not (ROZMIAR_CZCIONKI_MIN <= r <= ROZMIAR_CZCIONKI_MAX):
            bledy.append(f'rozmiar_czcionki: liczba {ROZMIAR_CZCIONKI_MIN}'
                         f'–{ROZMIAR_CZCIONKI_MAX}.')
        else:
            nowe['rozmiar_czcionki'] = r

    if 'limit_czasu_s' in dane:
        try:
            l = int(dane.get('limit_czasu_s'))
        except (TypeError, ValueError):
            l = None
        if l is None or not (LIMIT_MIN_S <= l <= LIMIT_MAX_S):
            bledy.append(f'limit_czasu_s: liczba {LIMIT_MIN_S}–{LIMIT_MAX_S}.')
        else:
            nowe['limit_czasu_s'] = l

    if bledy:
        handler._json({'ok': False, 'blad': 'Walidacja: ' + '; '.join(bledy)},
                      400)
        return

    kopia = None
    try:
        if PLIK_USTAWIEN.is_file():
            _KATALOG_KOPII.mkdir(parents=True, exist_ok=True)
            ts = datetime.now().strftime('%Y%m%d-%H%M%S')
            kopia = _KATALOG_KOPII / f'eadmin-ustawienia.{ts}.json'
            shutil.copy2(PLIK_USTAWIEN, kopia)
    except OSError:
        kopia = None
    blad = _ustawienia_zapisz(nowe)
    if blad:
        handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
        return
    handler._json({'ok': True, 'ustawienia': nowe,
                   'kopia': kopia.name if kopia else None})


# ── Subskrypcje: przełączanie profilu konta Claude per kanał (eadmin/harvey) ─
# Backend cienki nad modułem _subskrypcje. NIGDY nie zwraca tokenów ani ścieżek
# katalogów sekretów. Własna, wąska lista kanałów, żeby komunikat błędu nie
# zależał od wewnętrznych struktur _subskrypcje.
_KANALY_SUBSKRYPCJI = ('eadmin', 'harvey')


def obsluz_subskrypcje_get(handler) -> None:
    """GET /api/eadmin/subskrypcje — lista profili + aktywne per kanał.
    Zwraca WYŁĄCZNIE id/email/zalogowany (bez tokenów, bez ścieżek sekretów).
    Awaria modułu _subskrypcje → 500 z komunikatem BEZ sekretów."""
    try:
        import _subskrypcje
        profile_surowe = _subskrypcje.lista_profili()
        aktywne = _subskrypcje.aktywne()
    except Exception:  # noqa: BLE001 — moduł opcjonalny; nie ujawniamy szczegółów
        handler._json({'ok': False,
                       'blad': 'Moduł subskrypcji niedostępny.'}, 500)
        return
    profile = []
    for p in (profile_surowe or []):
        if not isinstance(p, dict):
            continue
        profile.append({
            'id': p.get('id'),
            'email': p.get('email'),
            'zalogowany': bool(p.get('zalogowany')),
        })
    handler._json({'ok': True, 'profile': profile,
                   'aktywne': {
                       'eadmin': (aktywne or {}).get('eadmin'),
                       'harvey': (aktywne or {}).get('harvey'),
                   }})


def obsluz_subskrypcje_ustaw(handler, dane: dict) -> None:
    """POST /api/eadmin/subskrypcje {kanal, id_profilu} — przełącz aktywny profil
    kanału. Walidacja kanału po WŁASNEJ liście; błąd → 400 z komunikatem BEZ
    sekretów. Zwraca nową mapę aktywnych (bez tokenów/ścieżek)."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    kanal = str(dane.get('kanal') or '').strip()
    if kanal not in _KANALY_SUBSKRYPCJI:
        handler._json({'ok': False,
                       'blad': f'Nieznany kanał: {kanal!r}. Dozwolone: '
                               f'{", ".join(_KANALY_SUBSKRYPCJI)}.'}, 400)
        return
    try:
        import _subskrypcje
    except Exception:  # noqa: BLE001
        log.exception('Moduł _subskrypcje niedostępny przy POST subskrypcje')
        handler._json({'ok': False,
                       'blad': 'Moduł subskrypcji niedostępny.'}, 500)
        return

    # W2-B1 (b): DROGA WYJŚCIA ze stanu „kanał wyczerpany" BEZ restartu usługi.
    # {kanal, wyczysc_limit: true} kasuje odnotowane wyczerpanie limitu, nie
    # zmieniając aktywnego profilu. Przed Falą 1.1 jedyną drogą był restart
    # całej usługi — stan nie miał ani TTL, ani kasowania.
    if dane.get('wyczysc_limit'):
        try:
            skasowano = bool(_subskrypcje.wyczysc_wyczerpanie(kanal))
        except Exception:  # noqa: BLE001
            log.exception('P1-7: nie wyczyszczono stanu wyczerpania kanalu %s',
                          kanal)
            handler._json({'ok': False,
                           'blad': 'Nie udało się wyczyścić stanu limitu.'},
                          500)
            return
        log.info('P1-7: Operator wyczyscil stan wyczerpania kanalu %s '
                 '(bylo odnotowane: %s)', kanal, skasowano)
        handler._json({'ok': True, 'kanal': kanal,
                       'wyczyszczono': skasowano,
                       'subskrypcja': _zdrowie_kanalu()})
        return

    id_profilu = str(dane.get('id_profilu') or '').strip()
    if not id_profilu:
        handler._json({'ok': False,
                       'blad': 'Brak id_profilu.'}, 400)
        return
    try:
        aktywne = _subskrypcje.ustaw(kanal, id_profilu)
    except ValueError as blad:
        # Komunikaty ValueError z _subskrypcje dotyczą kanału/profilu i NIE
        # zawierają tokenów ani treści sekretów — bezpieczne do zwrócenia.
        handler._json({'ok': False, 'blad': str(blad)}, 400)
        return
    except Exception:  # noqa: BLE001 — nie ujawniamy szczegółów wewnętrznych
        log.exception('Nie zapisano stanu subskrypcji kanalu %s', kanal)
        handler._json({'ok': False,
                       'blad': 'Nie udało się zapisać stanu subskrypcji.'}, 500)
        return
    # W2-B1 (b): przełączenie profilu to nowe konto — stary stan wyczerpania
    # przestaje obowiązywać. Bez tego komunikat „limit wyczerpany" trwał także
    # po zrobieniu dokładnie tego, co sam zalecał.
    try:
        _subskrypcje.wyczysc_wyczerpanie(kanal)
    except Exception:  # noqa: BLE001 — best-effort
        log.exception('P1-7: nie wyczyszczono wyczerpania po zmianie profilu')
    handler._json({'ok': True,
                   'aktywne': {
                       'eadmin': (aktywne or {}).get('eadmin'),
                       'harvey': (aktywne or {}).get('harvey'),
                   }})


# ── F3: dziennik + F4: zużycie (agregacja z pamiec-eadmin/dziennik-eadmin) ──

def _czytaj_dziennik_ogon(n: int) -> list:
    """Ostatnie n rekordów JSONL dziennika Danaco Pilota, od najnowszych.
    Uszkodzone linie pomijane; brak pliku → []."""
    try:
        if not PLIK_DZIENNIKA.is_file():
            return []
        linie = PLIK_DZIENNIKA.read_text(encoding='utf-8',
                                         errors='replace').splitlines()
    except OSError:
        return []
    out = []
    for lin in reversed(linie):
        lin = lin.strip()
        if not lin:
            continue
        try:
            rek = json.loads(lin)
        except ValueError:
            continue
        if isinstance(rek, dict):
            out.append(rek)
        if len(out) >= n:
            break
    return out


KONFIG_EDYTOWALNE = {
    'instrukcja-eadmin.txt': 'Instrukcja systemowa Danaco Pilota '
                             '(pełny prompt systemowy biegu)',
    'instrukcja-kontraktowa-eadmin.txt': 'Instrukcja kontraktowa — doklejana '
                                         'po instrukcji systemowej',
    'tozsamosc-rozmowcy.txt': 'Tożsamość rozmówcy — blok [TOŻSAMOŚĆ ROZMÓWCY]',
    'harness-eadmin.json': 'Harness biegu: env (m.in. pamięć harnessu, '
                           'ENABLE_TOOL_SEARCH), argumenty CLI, allow/deny, '
                           'settings (attribution, hooks itd.)',
    'mcp-eadmin.json': 'Konektory (serwery MCP) Danaco Pilota — format '
                       '{"mcpServers": {"nazwa": {...}}}',
}
AGENT_NAZWA_RE = re.compile(r'^[A-Za-z0-9_-]{1,64}\.md$')


def obsluz_konfiguracja_get(handler) -> None:
    """GET /api/eadmin/konfiguracja — pliki konfiguracji promptu i harnessu."""
    pliki = []
    for nazwa, opis in KONFIG_EDYTOWALNE.items():
        p = KONFIGURACJA / nazwa
        wpis = {'nazwa': nazwa, 'opis': opis, 'istnieje': False,
                'rozmiar': 0, 'mtime': None, 'tresc': ''}
        try:
            if p.is_file():
                st = p.stat()
                wpis.update({'istnieje': True, 'rozmiar': st.st_size,
                             'mtime': int(st.st_mtime),
                             'tresc': p.read_text(encoding='utf-8',
                                                  errors='replace')})
        except OSError:
            pass
        pliki.append(wpis)
    agenci = []
    try:
        KATALOG_AGENTOW.mkdir(parents=True, exist_ok=True)
        for pa in sorted(KATALOG_AGENTOW.glob('*.md')):
            st = pa.stat()
            agenci.append({'nazwa': pa.name, 'rozmiar': st.st_size,
                           'mtime': int(st.st_mtime),
                           'tresc': pa.read_text(encoding='utf-8',
                                                 errors='replace')})
    except OSError:
        pass
    handler._json({'ok': True, 'katalog': str(KONFIGURACJA), 'pliki': pliki,
                   'agenci': agenci})


def obsluz_konfiguracja_zapis(handler, dane: dict) -> None:
    """POST /api/eadmin/konfiguracja {plik, tresc} — zapis z kopią i walidacją.

    Wyłącznie pliki z KONFIG_EDYTOWALNE (żadnych ścieżek od klienta); .json
    musi parsować się jako obiekt. Kopia do _backups; zapis atomowy. Zmiana
    obowiązuje od NASTĘPNEJ wiadomości (odcisk konfiguracji odtwarza sesje)."""
    nazwa = str(dane.get('plik') or '').strip()
    tresc = dane.get('tresc')
    # subagenci: agenci/<nazwa>.md — zapis i usuwanie definicji agentów
    if nazwa.startswith('agenci/'):
        baza = nazwa[len('agenci/'):]
        if not AGENT_NAZWA_RE.match(baza):
            handler._json({'ok': False,
                           'blad': f'Zła nazwa agenta: {baza!r} '
                                   '(dozwolone [A-Za-z0-9_-].md).'}, 400)
            return
        KATALOG_AGENTOW.mkdir(parents=True, exist_ok=True)
        cel = KATALOG_AGENTOW / baza
        if dane.get('usun'):
            try:
                cel.unlink(missing_ok=True)
            except OSError as blad:
                handler._json({'ok': False, 'blad': f'Usunięcie: {blad}'}, 500)
                return
            handler._json({'ok': True, 'plik': nazwa, 'usunieto': True})
            return
        if not isinstance(tresc, str):
            handler._json({'ok': False,
                           'blad': 'Pole "tresc" (string) jest wymagane.'}, 400)
            return
        try:
            tmp = cel.with_name(cel.name + '.tmp')
            tmp.write_text(tresc, encoding='utf-8')
            os.replace(tmp, cel)
        except OSError as blad:
            handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
            return
        handler._json({'ok': True, 'plik': nazwa,
                       'rozmiar': len(tresc.encode('utf-8')),
                       'uwaga': 'obowiązuje od następnej wiadomości'})
        return
    if nazwa not in KONFIG_EDYTOWALNE:
        handler._json({'ok': False, 'blad': f'Nieznany plik: {nazwa!r}.'}, 404)
        return
    if not isinstance(tresc, str):
        handler._json({'ok': False,
                       'blad': 'Pole "tresc" (string) jest wymagane.'}, 400)
        return
    if len(tresc) > 1_000_000:
        handler._json({'ok': False,
                       'blad': 'Treść zbyt duża (limit 1 000 000 znaków).'}, 413)
        return
    if nazwa.endswith('.json'):
        try:
            if not isinstance(json.loads(tresc or '{}'), dict):
                raise ValueError('oczekiwano obiektu JSON')
        except ValueError as blad:
            handler._json({'ok': False,
                           'blad': f'Niepoprawny JSON: {blad}'}, 400)
            return
    plik = KONFIGURACJA / nazwa
    kopia = None
    try:
        if plik.is_file():
            ts = time.strftime('%Y%m%d-%H%M%S')
            kopia = HUB_ROOT / 'aplikacja' / '_backups' / f'konfiguracja-{nazwa}.{ts}'
            kopia.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(plik, kopia)
        tmp = plik.with_name(plik.name + '.tmp')
        tmp.write_text(tresc, encoding='utf-8')
        os.replace(tmp, plik)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
        return
    handler._json({'ok': True, 'plik': nazwa,
                   'rozmiar': len(tresc.encode('utf-8')),
                   'kopia': (kopia.name if kopia else None),
                   'uwaga': 'obowiązuje od następnej wiadomości'})


def obsluz_srodowiska(handler, odswiez: bool = False) -> None:
    """GET /api/eadmin/srodowiska[?odswiez=1] — lista środowisk pracy.

    odswiez=1 → dodatkowo synchronizacja maszyn z API OVH (wolniejsze).
    NIGDY nie zwraca kluczy API. Awaria modułu → 500 bez sekretów."""
    try:
        import _srodowiska
        srodowiska, blad_ovh = _srodowiska.lista(odswiez=odswiez)
    except Exception:  # noqa: BLE001
        handler._json({'ok': False,
                       'blad': 'Moduł środowisk niedostępny.'}, 500)
        return
    handler._json({'ok': True, 'srodowiska': srodowiska,
                   'blad_ovh': blad_ovh})


def obsluz_dziennik(handler) -> None:
    """GET /api/eadmin/dziennik — ostatnie 200 wpisów rejestru czynności
    (od najnowszych). Toleruje brak pliku i uszkodzone linie."""
    handler._json({'ok': True, 'plik': str(PLIK_DZIENNIKA),
                   'istnieje': PLIK_DZIENNIKA.is_file(),
                   'wpisy': _czytaj_dziennik_ogon(200)})


def _koszt_rekordu(rek: dict) -> float:
    wartosc = rek.get('koszt_usd', rek.get('koszt'))
    try:
        return float(wartosc or 0)
    except (TypeError, ValueError):
        return 0.0


def _czas_rekordu(rek: dict):
    try:
        return datetime.fromisoformat(str(rek.get('czas')))
    except (TypeError, ValueError):
        return None


def _agreguj(wpisy: list, pred) -> dict:
    koszt = 0.0
    tury = 0
    biegi = 0
    przerwane = 0
    for rek in wpisy:
        c = _czas_rekordu(rek)
        if c is None or not pred(c):
            continue
        biegi += 1
        koszt += _koszt_rekordu(rek)
        try:
            tury += int(rek.get('tury') or 0)
        except (TypeError, ValueError):
            pass
        if rek.get('przerwano'):
            przerwane += 1
    return {'koszt_usd': round(koszt, 4), 'tury': tury,
            'biegi': biegi, 'przerwane': przerwane}


def obsluz_zuzycie(handler) -> None:
    """GET /api/eadmin/zuzycie — UCZCIWY licznik: sumy koszt_usd i tur z
    dziennika Danaco Pilota w oknach dziś / ten tydzień / ten miesiąc oraz
    orientacyjne okno 5 h. JAWNIE oznaczone jako miara lokalna — NIE jest to
    oficjalne saldo Anthropic (API subskrypcji go nie udostępnia)."""
    wpisy = _czytaj_dziennik_ogon(5000)
    teraz = datetime.now()
    dzis = teraz.date()
    poniedzialek = (teraz - timedelta(days=teraz.weekday())).date()
    granica_5h = teraz - timedelta(hours=5)
    okno = {
        'dzis': _agreguj(wpisy, lambda c: c.date() == dzis),
        'tydzien': _agreguj(wpisy, lambda c: c.date() >= poniedzialek),
        'miesiac': _agreguj(wpisy, lambda c: c.year == teraz.year
                            and c.month == teraz.month),
        'okno_5h': _agreguj(wpisy, lambda c: c >= granica_5h),
    }
    biegi_dzis = okno['dzis']['biegi']
    koszt_dzis = okno['dzis']['koszt_usd']
    tempo = {
        'sredni_koszt_biegu_dzis': round(koszt_dzis / biegi_dzis, 4)
                                    if biegi_dzis else 0,
        'biegi_dzis': biegi_dzis,
    }
    handler._json({
        'ok': True,
        'zrodlo': str(PLIK_DZIENNIKA),
        'lacznie_biegow': len(wpisy),
        'dzis': okno['dzis'], 'tydzien': okno['tydzien'],
        'miesiac': okno['miesiac'], 'okno_5h': okno['okno_5h'],
        'tempo': tempo,
        'okno_5h_reset_iso': (granica_5h + timedelta(hours=5)).isoformat(
            timespec='minutes'),
        'uwaga': ('Zużycie liczone LOKALNIE z dziennika Danaco Pilota. '
                  'Oficjalne saldo i limity planu Max — w ustawieniach konta '
                  'na claude.ai. Okna 5 h / tydzień są orientacyjne.'),
    })


# ═══════════════════════════════════════════════════════════════════════════
# FAZA C2 — FALA 2: panel pamięci (G5) + cofanie zmian biegów RW (G6).
# Stdlib-only; rdzeń biegu nietknięty poza dwoma hakami snapshotu.
# ═══════════════════════════════════════════════════════════════════════════

# ── G5: panel pamięci Danaco Pilota (pamiec-eadmin/*.md) ─────────────────
# Przegląd + edycja + kasowanie WYŁĄCZNIE do kosza (NIGDY twarde rm).
# Izolacja pamięci (reguły deny na pamiec-eadmin dla Harveya/obserwatora)
# pozostaje NIETKNIĘTA — panel operuje serwerowo w procesie Hub, nie zmienia
# reguł permissions żadnego innego agenta.
KOSZ_EADMIN = PAMIEC_EADMIN / '_kosz'
LIMIT_TRESCI_PAMIECI_B = 1 * 1024 * 1024        # 1 MB na plik notatki
LIMIT_ZAJAWKI = 180
# Pliki, których panel NIE pokazuje ani nie edytuje: dziennik (osobny widok
# „Dziennik", tylko odczyt) oraz cokolwiek spoza płaskiej listy *.md.
PLIKI_UKRYTE_PAMIEC = {'dziennik-eadmin.jsonl'}


def _sanityzuj_nazwe_md(nazwa) -> str | None:
    """Czysty basename .md bez traversalu i znaków sterujących. None = odrzut."""
    baza = os.path.basename(str(nazwa or '').replace('\\', '/')).strip()
    if not baza or baza.startswith('.'):
        return None
    baza = re.sub(r'[^0-9A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ ._\-()]+', '_', baza)
    baza = baza.strip(' .')
    if not baza:
        return None
    if not baza.lower().endswith('.md'):
        baza += '.md'
    baza = baza[:120]
    if baza in PLIKI_UKRYTE_PAMIEC:
        return None
    return baza


def _sciezka_pamieci(nazwa) -> Path | None:
    """Waliduje nazwę i zwraca ścieżkę WEWNĄTRZ PAMIEC_EADMIN (bez _kosz).
    Kanonizacja realpath + sprawdzenie granicy katalogu (anty-traversal)."""
    baza = _sanityzuj_nazwe_md(nazwa)
    if not baza:
        return None
    cel = PAMIEC_EADMIN / baza
    try:
        rzecz = os.path.realpath(cel)
    except (OSError, ValueError):
        return None
    korzen = os.path.realpath(PAMIEC_EADMIN)
    if rzecz != os.path.join(korzen, baza):
        return None
    # nie pozwól celować w _kosz ani podkatalogi
    if os.path.dirname(rzecz) != korzen:
        return None
    return Path(rzecz)


def _lista_pamieci() -> list[dict]:
    """Płaska lista notatek *.md w pamiec-eadmin (bez _kosz i plików ukrytych),
    od najnowszej. Każda: {nazwa, mtime, mtime_iso, bajty, zajawka}."""
    out = []
    try:
        with os.scandir(PAMIEC_EADMIN) as wpisy:
            for wpis in wpisy:
                if not wpis.is_file(follow_symlinks=False):
                    continue
                if wpis.name in PLIKI_UKRYTE_PAMIEC:
                    continue
                if not wpis.name.lower().endswith('.md'):
                    continue
                try:
                    st = wpis.stat(follow_symlinks=False)
                except OSError:
                    continue
                zajawka = ''
                try:
                    with open(wpis.path, 'r', encoding='utf-8',
                              errors='replace') as pl:
                        surowa = pl.read(LIMIT_ZAJAWKI * 4)
                    zajawka = _skrot(surowa, LIMIT_ZAJAWKI)
                except OSError:
                    pass
                out.append({
                    'nazwa': wpis.name,
                    'mtime': st.st_mtime,
                    'mtime_iso': datetime.fromtimestamp(
                        st.st_mtime).isoformat(timespec='seconds'),
                    'bajty': st.st_size,
                    'zajawka': zajawka,
                })
    except OSError:
        return []
    out.sort(key=lambda p: p['mtime'], reverse=True)
    return out


def obsluz_pamiec_get(handler) -> None:
    """GET /api/eadmin/pamiec — lista notatek; z ?plik=<nazwa> pełna treść.
    Tylko odczyt; dziennik i pliki spoza *.md niedostępne."""
    zapytanie = urllib.parse.parse_qs(
        urllib.parse.urlparse(handler.path).query)
    plik = (zapytanie.get('plik') or [''])[0]
    if plik:
        sciezka = _sciezka_pamieci(urllib.parse.unquote(plik))
        if not sciezka:
            handler._json({'ok': False,
                           'blad': 'Niedozwolona nazwa pliku pamięci.'}, 400)
            return
        if not sciezka.is_file():
            handler._json({'ok': False,
                           'blad': f'Plik nie istnieje: {sciezka.name}'}, 404)
            return
        try:
            tresc = sciezka.read_text(encoding='utf-8', errors='replace')
            st = sciezka.stat()
        except OSError as blad:
            handler._json({'ok': False, 'blad': f'Odczyt: {blad}'}, 500)
            return
        handler._json({'ok': True, 'nazwa': sciezka.name, 'tresc': tresc,
                       'bajty': st.st_size,
                       'mtime_iso': datetime.fromtimestamp(
                           st.st_mtime).isoformat(timespec='seconds')})
        return
    handler._json({'ok': True, 'katalog': str(PAMIEC_EADMIN),
                   'pliki': _lista_pamieci()})


def obsluz_pamiec_zapis(handler, dane: dict) -> None:
    """POST /api/eadmin/pamiec — zapis/edycja treści notatki .md (atomowo).
    {nazwa, tresc} → {ok, nazwa, bajty}. Tworzy plik, jeśli nie istnieje."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    sciezka = _sciezka_pamieci(dane.get('nazwa'))
    if not sciezka:
        handler._json({'ok': False,
                       'blad': 'Niedozwolona nazwa pliku (dozwolone *.md, '
                               'bez ścieżek).'}, 400)
        return
    tresc = dane.get('tresc')
    if not isinstance(tresc, str):
        handler._json({'ok': False, 'blad': 'Pole „tresc" musi być tekstem.'},
                      400)
        return
    if len(tresc.encode('utf-8')) > LIMIT_TRESCI_PAMIECI_B:
        handler._json({'ok': False,
                       'blad': 'Treść notatki przekracza limit 1 MB.'}, 413)
        return
    try:
        PAMIEC_EADMIN.mkdir(parents=True, exist_ok=True)
        tmp = sciezka.with_name(sciezka.name + '.tmp')
        tmp.write_text(tresc, encoding='utf-8')
        os.replace(tmp, sciezka)
        st = sciezka.stat()
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
        return
    handler._json({'ok': True, 'nazwa': sciezka.name, 'bajty': st.st_size,
                   'mtime_iso': datetime.fromtimestamp(
                       st.st_mtime).isoformat(timespec='seconds')})


def obsluz_pamiec_kosz(handler, dane: dict) -> None:
    """POST /api/eadmin/pamiec/kosz — przeniesienie notatki DO KOSZA
    (pamiec-eadmin/_kosz/<ts>-<nazwa>). NIGDY twarde rm. {nazwa} → {ok, kosz}."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    sciezka = _sciezka_pamieci(dane.get('nazwa'))
    if not sciezka:
        handler._json({'ok': False,
                       'blad': 'Niedozwolona nazwa pliku pamięci.'}, 400)
        return
    if not sciezka.is_file():
        handler._json({'ok': False,
                       'blad': f'Plik nie istnieje: {sciezka.name}'}, 404)
        return
    try:
        KOSZ_EADMIN.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime('%Y%m%d-%H%M%S')
        cel = KOSZ_EADMIN / f'{ts}-{sciezka.name}'
        licznik = 1
        while cel.exists():
            cel = KOSZ_EADMIN / f'{ts}-{licznik}-{sciezka.name}'
            licznik += 1
        shutil.move(str(sciezka), str(cel))
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Przeniesienie do kosza: {blad}'},
                      500)
        return
    handler._json({'ok': True, 'nazwa': sciezka.name, 'kosz': cel.name})


# ── G6: snapshoty katalogu roboczego + cofanie zmian biegu RW ───────────────
KATALOG_SNAPSHOTOW = HUB_ROOT / '_eadmin_snapshoty'
SNAP_MAX_PLIKOW = 3000
SNAP_MAX_PLIK_B = 8 * 1024 * 1024               # 8 MB — większych nie kopiujemy
SNAP_MAX_TOTAL_B = 200 * 1024 * 1024            # 200 MB łącznie na snapshot
SNAP_RETENCJA_DNI = 14                          # sprzątanie starych snapshotów
SNAP_MAX_KATALOGOW = 120                        # oraz twardy limit liczby
SNAP_POMIN_KATALOGI = {
    '.git', 'node_modules', '__pycache__', '.venv', 'venv', 'dist', 'build',
    '.cache', '.mypy_cache', '.pytest_cache', '_kosz',
    '_eadmin_snapshoty', '_backups', '_backups_archiwum',
}

# ── E-3: trwaly rejestr biegow (Background tasks) ──────────────────────────
# Jeden maly plik JSON PER BIEG zamiast jednego rosnacego pliku z globalnym
# lockiem — biegi z roznych kart ida rownolegle. Nazwa niesie znacznik czasu,
# wiec listowanie nie wymaga otwierania zawartosci.
KATALOG_ZADAN = PAMIEC_EADMIN / 'zadania'   # dawniej HUB_ROOT/_eadmin_zadania
ZADANIA_RETENCJA_DNI = 180
# P2 (rotacja rekordow zadan): dawny limit 20 000 plikow nie mial zwiazku
# z rzeczywistoscia (247 rekordow w chwili zmiany) i nigdy by nie zadzialal.
# 5000 to realny sufit, ktory zatrzyma niekontrolowany przyrost.
ZADANIA_MAX_PLIKOW = 5000
ZADANIA_MAX_SKANOWANIE = 5000    # twardy limit plikow przegladanych na 1 zapytanie listy


def _snapshot_przed(id_biegu: str, katalog: str) -> str | None:
    """Kopia listy+treści plików katalogu roboczego PRZED biegiem RW.
    Zwraca ścieżkę katalogu snapshotu albo None. Limity twarde (liczba/rozmiar
    plików i sumaryczny) — po przekroczeniu snapshot jest „obcięty" i część
    plików pozostaje nieobjęta (cofnięcie ich zgłosi jako nieobjęte)."""
    id_czysty = _czysty_id(id_biegu)
    if not id_czysty:
        return None
    baza = os.path.realpath(katalog)
    sdir = KATALOG_SNAPSHOTOW / id_czysty
    przed = sdir / 'przed'
    przed.mkdir(parents=True, exist_ok=True)
    pliki_rel: list[str] = []
    obciete = False
    total = 0
    for korzen, katalogi, pliki in os.walk(baza):
        # przycinamy zejście w ciężkie/nieistotne katalogi (in-place)
        katalogi[:] = [k for k in katalogi if k not in SNAP_POMIN_KATALOGI
                       and not os.path.islink(os.path.join(korzen, k))]
        for nazwa in pliki:
            zrodlo = os.path.join(korzen, nazwa)
            if os.path.islink(zrodlo):
                continue
            try:
                st = os.stat(zrodlo)
            except OSError:
                continue
            if len(pliki_rel) >= SNAP_MAX_PLIKOW or total >= SNAP_MAX_TOTAL_B:
                obciete = True
                break
            if st.st_size > SNAP_MAX_PLIK_B:
                obciete = True           # zbyt duży — nieobjęty
                continue
            rel = os.path.relpath(zrodlo, baza)
            cel = przed / rel
            try:
                cel.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(zrodlo, cel)
            except OSError:
                obciete = True
                continue
            pliki_rel.append(rel)
            total += st.st_size
        if obciete and (len(pliki_rel) >= SNAP_MAX_PLIKOW
                        or total >= SNAP_MAX_TOTAL_B):
            break
    manifest = {
        'id_biegu': id_czysty,
        'czas': datetime.now().isoformat(timespec='seconds'),
        'katalog': baza,
        'obciete': obciete,
        'pliki': pliki_rel,
    }
    try:
        (sdir / 'manifest.json').write_text(
            json.dumps(manifest, ensure_ascii=False), encoding='utf-8')
    except OSError:
        return None
    return str(sdir)


def _snapshot_po(bieg: dict) -> dict:
    """Po biegu: dla plików faktycznie zmienionych (Write/Edit ze strumienia)
    wylicz stan sprzed i zapisz zmiany.json; przytnij `przed/` do plików
    przywracalnych (oszczędność miejsca). Zwraca {mozna_cofnac, liczba}."""
    sdir = bieg.get('snapshot_dir')
    if not sdir:
        return {'mozna_cofnac': False, 'liczba': 0}
    sdir = Path(sdir)
    manifest_p = sdir / 'manifest.json'
    try:
        manifest = json.loads(manifest_p.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {'mozna_cofnac': False, 'liczba': 0}
    baza = os.path.realpath(manifest.get('katalog') or bieg.get('katalog'))
    obciete = bool(manifest.get('obciete'))
    zbior_przed = set(manifest.get('pliki') or [])
    zmienione = bieg.get('zmienione_pliki') or []
    zmiany = []
    keep_rel = set()
    for abs_p in zmienione:
        try:
            rzecz = os.path.realpath(abs_p)
        except (OSError, ValueError):
            continue
        rel = os.path.relpath(rzecz, baza)
        if rel.startswith('..') or os.path.isabs(rel):
            zmiany.append({'sciezka': rzecz, 'rel': rel,
                           'stan': 'poza-katalogiem'})
            continue
        if rel in zbior_przed:
            zmiany.append({'sciezka': rzecz, 'rel': rel,
                           'stan': 'przywracalny'})
            keep_rel.add(rel)
        elif obciete:
            # snapshot niepełny — nie wiemy, czy plik istniał; nie ruszamy.
            zmiany.append({'sciezka': rzecz, 'rel': rel, 'stan': 'nieobjety'})
        else:
            zmiany.append({'sciezka': rzecz, 'rel': rel, 'stan': 'nowy'})
    # przytnij `przed/` — zostają tylko pliki przywracalne
    przed = sdir / 'przed'
    try:
        for korzen, _kat, pliki in os.walk(str(przed), topdown=False):
            for nazwa in pliki:
                pelna = os.path.join(korzen, nazwa)
                rel = os.path.relpath(pelna, str(przed))
                if rel not in keep_rel:
                    try:
                        os.unlink(pelna)
                    except OSError:
                        pass
            if korzen != str(przed):
                try:
                    os.rmdir(korzen)
                except OSError:
                    pass
    except OSError:
        pass
    zmiany_doc = {
        'id_biegu': manifest.get('id_biegu'),
        'czas': datetime.now().isoformat(timespec='seconds'),
        'katalog': baza,
        'zmiany': zmiany,
    }
    try:
        (sdir / 'zmiany.json').write_text(
            json.dumps(zmiany_doc, ensure_ascii=False), encoding='utf-8')
    except OSError:
        # Rejestr zmian biegu przepadal bez sladu — a to on mowi, co bieg ruszyl.
        log.warning('P1-5: nie zapisano zmiany.json w %s', sdir, exc_info=True)
    dzialalne = sum(1 for z in zmiany
                    if z['stan'] in ('przywracalny', 'nowy'))
    return {'mozna_cofnac': dzialalne > 0, 'liczba': dzialalne}


def _sprzataj_snapshoty() -> None:
    """Snapshoty starsze niż SNAP_RETENCJA_DNI albo ponad SNAP_MAX_KATALOGOW
    (najstarsze) — usuwane. Best-effort."""
    try:
        if not KATALOG_SNAPSHOTOW.is_dir():
            return
        wpisy = [w for w in os.scandir(KATALOG_SNAPSHOTOW) if w.is_dir()]
    except OSError:
        log.exception('P2-15: nie odczytano katalogu snapshotow %s',
                      KATALOG_SNAPSHOTOW)
        return
    prog = time.time() - SNAP_RETENCJA_DNI * 86400

    # P2-15: klucz sortowania wolal stat() POZA blokiem try — zniknięcie
    # katalogu miedzy scandir a sort (rownolegly bieg, recznie sprzatajacy
    # Operator) wywalalo OSError w srodku sort() i przerywalo CALE sprzatanie
    # po cichu. Teraz stat() jest odporny: brak katalogu → wiek 0 (traktowany
    # jak najstarszy, i tak zaraz zniknie z listy do usuniecia).
    def _wiek(wpis) -> float:
        try:
            return wpis.stat().st_mtime
        except OSError:
            return 0.0

    wpisy.sort(key=_wiek)
    nadmiar = max(0, len(wpisy) - SNAP_MAX_KATALOGOW)
    for i, w in enumerate(wpisy):
        try:
            stary = w.stat().st_mtime < prog
        except OSError:
            stary = False
        if i < nadmiar or stary:
            shutil.rmtree(w.path, ignore_errors=True)


def obsluz_cofnij(handler, dane: dict) -> None:
    """POST /api/eadmin/cofnij — przywróć pliki katalogu roboczego do stanu
    sprzed biegu {id_biegu}. Przywraca treść plików zmienionych, usuwa pliki
    utworzone w biegu. WYŁĄCZNIE w obrębie katalogu roboczego (bezpiecznie)."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    id_biegu = _czysty_id(dane.get('id_biegu'))
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return
    sdir = KATALOG_SNAPSHOTOW / id_biegu
    zmiany_p = sdir / 'zmiany.json'
    if not zmiany_p.is_file():
        handler._json({'ok': False,
                       'blad': 'Brak snapshotu tego biegu (bieg jeszcze trwa, '
                               'nie zmieniał plików albo snapshot wygasł).'},
                      404)
        return
    try:
        doc = json.loads(zmiany_p.read_text(encoding='utf-8'))
    except (OSError, ValueError) as blad:
        handler._json({'ok': False, 'blad': f'Odczyt snapshotu: {blad}'}, 500)
        return
    baza = os.path.realpath(doc.get('katalog') or '')
    przed = sdir / 'przed'
    przywrocone, usuniete, pominiete = [], [], []
    for zm in (doc.get('zmiany') or []):
        rzecz = os.path.realpath(str(zm.get('sciezka') or ''))
        rel = str(zm.get('rel') or '')
        stan = zm.get('stan')
        # twarde ograniczenie: działamy TYLKO w katalogu roboczym
        if not baza or not (rzecz == baza or rzecz.startswith(baza + os.sep)):
            pominiete.append({'sciezka': rzecz, 'powod': 'poza katalogiem'})
            continue
        if stan == 'przywracalny':
            zrodlo = przed / rel
            if not zrodlo.is_file():
                pominiete.append({'sciezka': rzecz,
                                  'powod': 'brak kopii w snapshocie'})
                continue
            try:
                os.makedirs(os.path.dirname(rzecz), exist_ok=True)
                shutil.copy2(str(zrodlo), rzecz)
                przywrocone.append(rzecz)
            except OSError as blad:
                pominiete.append({'sciezka': rzecz, 'powod': str(blad)})
        elif stan == 'nowy':
            try:
                if os.path.isfile(rzecz):
                    os.unlink(rzecz)
                    usuniete.append(rzecz)
                else:
                    pominiete.append({'sciezka': rzecz,
                                      'powod': 'plik już nie istnieje'})
            except OSError as blad:
                pominiete.append({'sciezka': rzecz, 'powod': str(blad)})
        else:
            pominiete.append({'sciezka': rzecz,
                              'powod': 'nieobjęty snapshotem (bez zmian)'})
    handler._json({'ok': True, 'id_biegu': id_biegu, 'katalog': baza,
                   'przywrocone': przywrocone, 'usuniete': usuniete,
                   'pominiete': pominiete})


# ═══════════════════════════════════════════════════════════════════════════
# FUNKCJA 1 — BIBLIOTEKA SKRYPTÓW DANACO PILOTA
# ═══════════════════════════════════════════════════════════════════════════
# Zapis, lista, usunięcie do kosza i uruchomienie skryptów .sh/.py.
# Obrona w głąb — patrz 12-decyzje-backend.md.
EADMIN_BIBLIOTEKA = HUB_ROOT / 'eadmin-biblioteka'
KOSZ_BIBLIOTEKI = EADMIN_BIBLIOTEKA / '_kosz'
LIMIT_SKRYPTU_B = 512 * 1024                       # 512 kB na skrypt
ROZSZERZENIA_SKRYPTOW = {'.sh', '.py'}
NAZWA_SKRYPTU_RE = re.compile(r'^[A-Za-z0-9_-]+\.(sh|py)$')
LIMIT_WYJSCIA_ZNAKI = 200_000                      # przycięcie stdout/stderr do UI
LIMIT_URUCHOM_MIN_S, LIMIT_URUCHOM_MAX_S = 5, 1800
LIMIT_URUCHOM_DOMYSLNY_S = 300


def _sanityzuj_nazwe_skryptu(nazwa) -> str | None:
    """Czysty basename skryptu; ODRZUCA wejścia ze znakami ścieżki (anty-traversal)."""
    surowa = str(nazwa or '').strip()
    if '/' in surowa or '\\' in surowa or '..' in surowa:
        return None
    baza = os.path.basename(surowa)
    if not NAZWA_SKRYPTU_RE.match(baza):
        return None
    return baza


def _sciezka_skryptu(nazwa) -> Path | None:
    """Waliduje nazwę i zwraca ścieżkę WEWNĄTRZ EADMIN_BIBLIOTEKA (płasko).
    Kanonizacja realpath + granica katalogu (anty-traversal / anty-symlink)."""
    baza = _sanityzuj_nazwe_skryptu(nazwa)
    if not baza:
        return None
    cel = EADMIN_BIBLIOTEKA / baza
    try:
        rzecz = os.path.realpath(cel)
    except (OSError, ValueError):
        return None
    korzen = os.path.realpath(EADMIN_BIBLIOTEKA)
    if os.path.dirname(rzecz) != korzen or os.path.basename(rzecz) != baza:
        return None
    return Path(rzecz)


def _lista_skryptow() -> list[dict]:
    """Płaska lista skryptów *.sh/*.py w bibliotece (bez _kosz), od najnowszego."""
    out = []
    try:
        with os.scandir(EADMIN_BIBLIOTEKA) as wpisy:
            for wpis in wpisy:
                if not wpis.is_file(follow_symlinks=False):
                    continue
                if not NAZWA_SKRYPTU_RE.match(wpis.name):
                    continue
                try:
                    st = wpis.stat(follow_symlinks=False)
                except OSError:
                    continue
                zajawka = ''
                try:
                    with open(wpis.path, 'r', encoding='utf-8',
                              errors='replace') as pl:
                        zajawka = _skrot(pl.read(LIMIT_ZAJAWKI * 4), LIMIT_ZAJAWKI)
                except OSError:
                    pass
                out.append({
                    'nazwa': wpis.name,
                    'typ': os.path.splitext(wpis.name)[1].lower().lstrip('.'),
                    'mtime': st.st_mtime,
                    'mtime_iso': datetime.fromtimestamp(
                        st.st_mtime).isoformat(timespec='seconds'),
                    'bajty': st.st_size,
                    'zajawka': zajawka,
                })
    except OSError:
        return []
    out.sort(key=lambda p: p['mtime'], reverse=True)
    return out


def obsluz_biblioteka_get(handler) -> None:
    """GET /api/eadmin/biblioteka — lista skryptów; z ?plik=<nazwa> pełna treść."""
    zapytanie = urllib.parse.parse_qs(
        urllib.parse.urlparse(handler.path).query)
    plik = (zapytanie.get('plik') or [''])[0]
    if plik:
        sciezka = _sciezka_skryptu(urllib.parse.unquote(plik))
        if not sciezka:
            handler._json({'ok': False,
                           'blad': 'Niedozwolona nazwa skryptu.'}, 400)
            return
        if not sciezka.is_file():
            handler._json({'ok': False,
                           'blad': f'Skrypt nie istnieje: {sciezka.name}'}, 404)
            return
        try:
            tresc = sciezka.read_text(encoding='utf-8', errors='replace')
            st = sciezka.stat()
        except OSError as blad:
            handler._json({'ok': False, 'blad': f'Odczyt: {blad}'}, 500)
            return
        handler._json({'ok': True, 'nazwa': sciezka.name, 'tresc': tresc,
                       'bajty': st.st_size,
                       'mtime_iso': datetime.fromtimestamp(
                           st.st_mtime).isoformat(timespec='seconds')})
        return
    handler._json({'ok': True, 'katalog': str(EADMIN_BIBLIOTEKA),
                   'skrypty': _lista_skryptow()})


def obsluz_biblioteka_zapis(handler, dane: dict) -> None:
    """POST /api/eadmin/biblioteka — zapis/edycja skryptu {nazwa, tresc}
    (atomowo). Tworzy plik, jeśli nie istnieje."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    sciezka = _sciezka_skryptu(dane.get('nazwa'))
    if not sciezka:
        handler._json({'ok': False,
                       'blad': 'Niedozwolona nazwa skryptu (dozwolone: '
                               '[A-Za-z0-9_-] oraz rozszerzenie .sh lub .py).'},
                      400)
        return
    tresc = dane.get('tresc')
    if not isinstance(tresc, str):
        handler._json({'ok': False, 'blad': 'Pole „tresc" musi być tekstem.'},
                      400)
        return
    if len(tresc.encode('utf-8')) > LIMIT_SKRYPTU_B:
        handler._json({'ok': False,
                       'blad': 'Skrypt przekracza limit 512 kB.'}, 413)
        return
    try:
        EADMIN_BIBLIOTEKA.mkdir(parents=True, exist_ok=True)
        tmp = sciezka.with_name(sciezka.name + '.tmp')
        tmp.write_text(tresc, encoding='utf-8')
        os.replace(tmp, sciezka)
        try:
            os.chmod(sciezka, 0o700)
        except OSError:
            pass
        st = sciezka.stat()
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
        return
    _dopisz_dziennik({'czas': datetime.now().isoformat(timespec='seconds'),
                      'typ': 'biblioteka-zapis', 'skrypt': sciezka.name,
                      'bajty': st.st_size})
    handler._json({'ok': True, 'nazwa': sciezka.name, 'bajty': st.st_size,
                   'mtime_iso': datetime.fromtimestamp(
                       st.st_mtime).isoformat(timespec='seconds')})


def obsluz_biblioteka_usun(handler, dane: dict) -> None:
    """POST /api/eadmin/biblioteka/usun — przeniesienie skryptu DO KOSZA
    (eadmin-biblioteka/_kosz/<ts>-<nazwa>). NIGDY twarde rm."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    sciezka = _sciezka_skryptu(dane.get('nazwa'))
    if not sciezka:
        handler._json({'ok': False,
                       'blad': 'Niedozwolona nazwa skryptu.'}, 400)
        return
    if not sciezka.is_file():
        handler._json({'ok': False,
                       'blad': f'Skrypt nie istnieje: {sciezka.name}'}, 404)
        return
    try:
        KOSZ_BIBLIOTEKI.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime('%Y%m%d-%H%M%S')
        cel = KOSZ_BIBLIOTEKI / f'{ts}-{sciezka.name}'
        licznik = 1
        while cel.exists():
            cel = KOSZ_BIBLIOTEKI / f'{ts}-{licznik}-{sciezka.name}'
            licznik += 1
        shutil.move(str(sciezka), str(cel))
    except OSError as blad:
        handler._json({'ok': False,
                       'blad': f'Przeniesienie do kosza: {blad}'}, 500)
        return
    _dopisz_dziennik({'czas': datetime.now().isoformat(timespec='seconds'),
                      'typ': 'biblioteka-usun', 'skrypt': sciezka.name,
                      'kosz': cel.name})
    handler._json({'ok': True, 'nazwa': sciezka.name, 'kosz': cel.name})


def obsluz_biblioteka_uruchom(handler, dane: dict) -> None:
    """POST /api/eadmin/biblioteka/uruchom — URUCHOMIENIE skryptu biblioteki.
    Bramka: dozwolone WYŁĄCZNIE gdy okno ma włączone uprawnienie „Powłoka
    (Bash)"; bez niego 403. Uruchamiany jest wyłącznie zapisany skrypt po
    nazwie, cwd = katalog roboczy okna, shell=False, z limitem czasu."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    # ── BRAMKA: uprawnienie „Powłoka (Bash)" ────────────────────────────────
    # P2-8: bramka czytala `powloka` wylacznie z ciala zadania, czyli z danych
    # klienta — kazdy, kto mogl wyslac POST, mogl wyslac {"powloka": true}.
    # Teraz musza zgodzic sie DWA zrodla: stan serwera (eadmin-ustawienia.json)
    # oraz deklaracja okna w zadaniu.
    try:
        powloka_serwera = bool(
            (_ustawienia_wczytaj().get('uprawnienia') or {}).get('powloka'))
    except Exception:  # noqa: BLE001 — fail-closed: brak pewnosci = odmowa
        log.exception('P2-8: nie odczytano ustawien serwera — odmowa')
        powloka_serwera = False
    if not powloka_serwera:
        handler._json({'ok': False, 'kod_odmowy': 'brak_powloki_serwer',
                       'blad': 'Uruchamianie skryptów jest wyłączone '
                               'w ustawieniach platformy (Ustawienia → '
                               'Uprawnienia domyślne → „Powłoka (Bash)"). '
                               'Deklaracja z okna nie wystarcza.'}, 403)
        return
    upr = dane.get('uprawnienia')
    if not isinstance(upr, dict):
        upr = {}
    powloka = bool(upr.get('powloka', dane.get('powloka')))
    if not powloka:
        handler._json({'ok': False, 'kod_odmowy': 'brak_powloki',
                       'blad': 'Uruchamianie skryptów wymaga włączonego '
                               'uprawnienia „Powłoka (Bash)" w tym oknie '
                               'Danaco Pilota. Włącz Bash w panelu '
                               'Środowisko i spróbuj ponownie.'}, 403)
        return
    sciezka = _sciezka_skryptu(dane.get('nazwa'))
    if not sciezka:
        handler._json({'ok': False,
                       'blad': 'Niedozwolona nazwa skryptu '
                               '(path traversal odrzucony).'}, 400)
        return
    if not sciezka.is_file():
        handler._json({'ok': False,
                       'blad': f'Skrypt nie istnieje w bibliotece: '
                               f'{sciezka.name}'}, 404)
        return
    # dodatkowa asercja granicy: realpath MUSI zostać w katalogu biblioteki
    rzecz = os.path.realpath(sciezka)
    korzen = os.path.realpath(EADMIN_BIBLIOTEKA)
    if os.path.dirname(rzecz) != korzen:
        handler._json({'ok': False,
                       'blad': 'Skrypt poza katalogiem biblioteki — odmowa.'},
                      400)
        return
    katalog = _sciezka_dozwolona(dane.get('katalog_roboczy'))
    if not katalog:
        handler._json({'ok': False,
                       'blad': 'Katalog roboczy poza dozwolonymi korzeniami '
                               f'({", ".join(KORZENIE_DOZWOLONE)}).'}, 400)
        return
    if not os.path.isdir(katalog):
        handler._json({'ok': False,
                       'blad': f'Katalog roboczy nie istnieje: {katalog}'}, 400)
        return
    try:
        limit_s = int(dane.get('limit_s') or LIMIT_URUCHOM_DOMYSLNY_S)
    except (TypeError, ValueError):
        limit_s = LIMIT_URUCHOM_DOMYSLNY_S
    limit_s = max(LIMIT_URUCHOM_MIN_S, min(LIMIT_URUCHOM_MAX_S, limit_s))
    rozsz = os.path.splitext(rzecz)[1].lower()
    if rozsz == '.py':
        interp = shutil.which('python3') or 'python3'
    elif rozsz == '.sh':
        interp = shutil.which('bash') or '/bin/bash'
    else:
        handler._json({'ok': False,
                       'blad': f'Nieobsługiwany typ skryptu: {rozsz}'}, 400)
        return
    srod = dict(os.environ)
    srod.setdefault('HOME', str(Path.home()))
    t0 = time.monotonic()
    przerwano = False
    try:
        proc = subprocess.run([interp, rzecz], cwd=katalog, env=srod,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              timeout=limit_s)
        kod = proc.returncode
        out = proc.stdout.decode('utf-8', 'replace')
        err = proc.stderr.decode('utf-8', 'replace')
    except subprocess.TimeoutExpired as e:
        przerwano = True
        kod = None
        raw_out = e.stdout if isinstance(e.stdout, (bytes, bytearray)) else b''
        raw_err = e.stderr if isinstance(e.stderr, (bytes, bytearray)) else b''
        out = raw_out.decode('utf-8', 'replace')
        err = (raw_err.decode('utf-8', 'replace')
               + f'\n[przerwano: przekroczono limit {limit_s} s]').strip()
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Uruchomienie: {blad}'}, 500)
        return
    czas_s = round(time.monotonic() - t0, 2)
    przyciete = False
    if len(out) > LIMIT_WYJSCIA_ZNAKI:
        out = out[:LIMIT_WYJSCIA_ZNAKI]
        przyciete = True
    if len(err) > LIMIT_WYJSCIA_ZNAKI:
        err = err[:LIMIT_WYJSCIA_ZNAKI]
        przyciete = True
    _dopisz_dziennik({'czas': datetime.now().isoformat(timespec='seconds'),
                      'typ': 'biblioteka-uruchom',
                      'skrypt': os.path.basename(rzecz), 'katalog': katalog,
                      'powloka': True, 'kod_wyjscia': kod,
                      'przerwano': przerwano, 'czas_s': czas_s})
    handler._json({'ok': (kod == 0) and not przerwano,
                   'nazwa': os.path.basename(rzecz), 'kod': kod,
                   'przerwano': przerwano, 'czas_s': czas_s,
                   'stdout': out, 'stderr': err, 'przyciete': przyciete,
                   'katalog': katalog})


# ═══════════════════════════════════════════════════════════════════════════
# FUNKCJA 2 — UPLOAD SKILLI (katalog przejściowy)
# ═══════════════════════════════════════════════════════════════════════════
# Wgranie skilla (ZIP z SKILL.md) do IZOLOWANEGO katalogu EADMIN_SKILLE.
# To NIE jest katalog runtime — skill nie wchodzi do obiegu bez decyzji.
EADMIN_SKILLE = HUB_ROOT / 'eadmin-skille'
KOSZ_SKILLE = EADMIN_SKILLE / '_kosz'
LIMIT_SKILLA_ZIP_B = 20 * 1024 * 1024              # 20 MB archiwum
LIMIT_SKILLA_ROZPAK_B = 50 * 1024 * 1024           # 50 MB rozpakowane
LIMIT_SKILLA_WPISOW = 2000
NAZWA_SKILLA_RE = re.compile(r'^[A-Za-z0-9_-]{1,64}$')


def _sanityzuj_nazwe_skilla(nazwa) -> str | None:
    surowa = str(nazwa or '').strip()
    if '/' in surowa or '\\' in surowa or '..' in surowa:
        return None
    baza = os.path.basename(surowa)
    if not NAZWA_SKILLA_RE.match(baza):
        return None
    return baza


def _katalog_skilla(nazwa) -> Path | None:
    """Waliduje nazwę i zwraca katalog WEWNĄTRZ EADMIN_SKILLE (anty-traversal)."""
    baza = _sanityzuj_nazwe_skilla(nazwa)
    if not baza:
        return None
    cel = EADMIN_SKILLE / baza
    try:
        rzecz = os.path.realpath(cel)
    except (OSError, ValueError):
        return None
    korzen = os.path.realpath(EADMIN_SKILLE)
    if os.path.dirname(rzecz) != korzen or os.path.basename(rzecz) != baza:
        return None
    return Path(rzecz)


def _info_skilla(kat: Path) -> dict:
    plikow = 0
    bajty = 0
    ma_skill = False
    try:
        for root, _dirs, files in os.walk(kat):
            for f in files:
                plikow += 1
                try:
                    bajty += os.path.getsize(os.path.join(root, f))
                except OSError:
                    pass
                if f == 'SKILL.md':
                    ma_skill = True
    except OSError:
        pass
    try:
        mtime_iso = datetime.fromtimestamp(
            kat.stat().st_mtime).isoformat(timespec='seconds')
    except OSError:
        mtime_iso = ''
    return {'nazwa': kat.name, 'plikow': plikow, 'bajty': bajty,
            'ma_skill_md': ma_skill, 'mtime_iso': mtime_iso}


def _lista_skilli() -> list[dict]:
    out = []
    try:
        with os.scandir(EADMIN_SKILLE) as wpisy:
            for wpis in wpisy:
                if not wpis.is_dir(follow_symlinks=False):
                    continue
                if wpis.name.startswith('.') or wpis.name == '_kosz':
                    continue
                out.append(_info_skilla(Path(wpis.path)))
    except OSError:
        return []
    out.sort(key=lambda p: p.get('mtime_iso') or '', reverse=True)
    return out


def obsluz_skille_get(handler) -> None:
    """GET /api/eadmin/skille — lista wgranych skilli (katalog przejściowy)."""
    handler._json({'ok': True, 'katalog': str(EADMIN_SKILLE),
                   'skille': _lista_skilli(),
                   'uwaga': 'Katalog przejściowy — skille tu wgrane nie są '
                            'automatycznie aktywne w żadnym agencie.'})


def obsluz_skille_upload(handler, dane: dict) -> None:
    """POST /api/eadmin/skille — wgranie skilla jako archiwum ZIP (base64)
    z obowiązkowym plikiem SKILL.md. Bezpieczna ekstrakcja do EADMIN_SKILLE/<nazwa>.
    ŻADNEGO wykonania. {nazwa, content_base64} → {ok, skill}."""
    import io
    import zipfile
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    kat = _katalog_skilla(dane.get('nazwa'))
    if not kat:
        handler._json({'ok': False,
                       'blad': 'Niedozwolona nazwa skilla (dozwolone: '
                               '[A-Za-z0-9_-], do 64 znaków).'}, 400)
        return
    if kat.exists():
        handler._json({'ok': False,
                       'blad': f'Skill „{kat.name}" już istnieje — usuń go '
                               f'najpierw albo użyj innej nazwy.'}, 409)
        return
    surowe = str(dane.get('content_base64') or '')
    if not surowe:
        handler._json({'ok': False,
                       'blad': 'Brak zawartości archiwum (content_base64).'}, 400)
        return
    if len(surowe) > LIMIT_SKILLA_ZIP_B * 4 // 3 + 64:
        handler._json({'ok': False,
                       'blad': 'Archiwum przekracza limit 20 MB.'}, 413)
        return
    try:
        blob = base64.b64decode(surowe, validate=True)
    except (ValueError, TypeError):
        handler._json({'ok': False, 'blad': 'Niepoprawne content_base64.'}, 400)
        return
    if len(blob) > LIMIT_SKILLA_ZIP_B:
        handler._json({'ok': False,
                       'blad': 'Archiwum przekracza limit 20 MB.'}, 413)
        return
    if not zipfile.is_zipfile(io.BytesIO(blob)):
        handler._json({'ok': False,
                       'blad': 'Oczekiwano archiwum ZIP zawierającego '
                               'SKILL.md.'}, 400)
        return
    EADMIN_SKILLE.mkdir(parents=True, exist_ok=True)
    tmp_kat = EADMIN_SKILLE / ('.tmp-' + kat.name + '-'
                               + datetime.now().strftime('%H%M%S%f'))
    korzen_tmp = os.path.realpath(tmp_kat)
    try:
        with zipfile.ZipFile(io.BytesIO(blob)) as zf:
            wpisy = zf.infolist()
            if len(wpisy) > LIMIT_SKILLA_WPISOW:
                handler._json({'ok': False,
                               'blad': 'Archiwum ma zbyt wiele plików.'}, 400)
                return
            suma = 0
            ma_skill_md = False
            for zi in wpisy:
                nm = zi.filename
                czesci = nm.replace('\\', '/').split('/')
                if nm.startswith('/') or '..' in czesci:
                    handler._json({'ok': False,
                                   'blad': f'Odrzucono: niebezpieczna ścieżka '
                                           f'w archiwum: {nm}'}, 400)
                    return
                if (zi.external_attr >> 16) & 0o170000 == 0o120000:
                    handler._json({'ok': False,
                                   'blad': f'Odrzucono: dowiązanie '
                                           f'symboliczne w archiwum: {nm}'}, 400)
                    return
                suma += zi.file_size
                if suma > LIMIT_SKILLA_ROZPAK_B:
                    handler._json({'ok': False,
                                   'blad': 'Rozpakowany rozmiar przekracza '
                                           'limit 50 MB.'}, 400)
                    return
                if os.path.basename(nm.rstrip('/')) == 'SKILL.md':
                    ma_skill_md = True
            if not ma_skill_md:
                handler._json({'ok': False,
                               'blad': 'Archiwum nie zawiera pliku SKILL.md — '
                                       'to nie jest poprawny skill.'}, 400)
                return
            os.makedirs(korzen_tmp, exist_ok=True)
            for zi in wpisy:
                nm = zi.filename
                docel = os.path.realpath(os.path.join(korzen_tmp, nm))
                if not (docel == korzen_tmp
                        or docel.startswith(korzen_tmp + os.sep)):
                    raise ValueError(f'zip-slip: {nm}')
                if nm.endswith('/'):
                    os.makedirs(docel, exist_ok=True)
                    continue
                os.makedirs(os.path.dirname(docel), exist_ok=True)
                with zf.open(zi) as zrod, open(docel, 'wb') as wy:
                    shutil.copyfileobj(zrod, wy, length=256 * 1024)
        os.replace(korzen_tmp, os.path.realpath(kat))
    except (OSError, ValueError, zipfile.BadZipFile) as blad:
        try:
            if os.path.isdir(korzen_tmp):
                shutil.rmtree(korzen_tmp, ignore_errors=True)
        except OSError:
            pass
        handler._json({'ok': False,
                       'blad': f'Rozpakowanie skilla: '
                               f'{type(blad).__name__}: {blad}'}, 500)
        return
    info = _info_skilla(kat)
    _dopisz_dziennik({'czas': datetime.now().isoformat(timespec='seconds'),
                      'typ': 'skill-upload', 'skill': kat.name,
                      'plikow': info.get('plikow')})
    handler._json({'ok': True, 'nazwa': kat.name, 'skill': info,
                   'uwaga': 'Skill trafił do katalogu przejściowego (staging) '
                            'i NIE jest automatycznie aktywny w żadnym agencie. '
                            'Aktywacja wymaga osobnej, świadomej decyzji.'})


def obsluz_skille_usun(handler, dane: dict) -> None:
    """POST /api/eadmin/skille/usun — przeniesienie skilla DO KOSZA
    (eadmin-skille/_kosz/<ts>-<nazwa>). NIGDY twarde rm."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    kat = _katalog_skilla(dane.get('nazwa'))
    if not kat:
        handler._json({'ok': False, 'blad': 'Niedozwolona nazwa skilla.'}, 400)
        return
    if not kat.is_dir():
        handler._json({'ok': False,
                       'blad': f'Skill nie istnieje: {kat.name}'}, 404)
        return
    try:
        KOSZ_SKILLE.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime('%Y%m%d-%H%M%S')
        cel = KOSZ_SKILLE / f'{ts}-{kat.name}'
        licznik = 1
        while cel.exists():
            cel = KOSZ_SKILLE / f'{ts}-{licznik}-{kat.name}'
            licznik += 1
        shutil.move(str(kat), str(cel))
    except OSError as blad:
        handler._json({'ok': False,
                       'blad': f'Przeniesienie do kosza: {blad}'}, 500)
        return
    _dopisz_dziennik({'czas': datetime.now().isoformat(timespec='seconds'),
                      'typ': 'skill-usun', 'skill': kat.name, 'kosz': cel.name})
    handler._json({'ok': True, 'nazwa': kat.name, 'kosz': cel.name})

# ═══════════════════════════════════════════════════════════════════════════
# E-1: TRANSKRYPT NATYWNYCH SESJI CLI — pelne myslenie i dane narzedzi.
# Czytamy gotowy plik .jsonl, bo SSE swiadomie tnie te dane na zywo.
# ═══════════════════════════════════════════════════════════════════════════

def _znajdz_plik_transkryptu(session_id: str) -> Path | None:
    """Odnajduje <session_id>.jsonl pod KATALOG_PROJEKTOW_EADMIN. Nazwa pliku
    JEST identyfikatorem sesji, wiec glob po podkatalogach-cwd-slug jest tani
    (nie wymaga indeksu). _czysty_id() usuwa wszelkie separatory sciezek, wiec
    wynik nigdy nie wychodzi poza jeden poziom podkatalogow tego korzenia."""
    sid = _czysty_id(session_id)
    if not sid:
        return None
    for korzen in _katalogi_projektow_eadmin():
        try:
            trafienie = next(korzen.glob(f'*/{sid}.jsonl'), None)
        except OSError:
            continue
        if trafienie is not None:
            return trafienie
    return None


def _katalogi_projektow_eadmin() -> list:
    """Katalogi projects/ wszystkich profili kanału eadmin: najpierw AKTYWNY
    profil subskrypcji, potem pozostałe, na końcu KATALOG_PROJEKTOW_EADMIN.

    Audyt 07.10.2026: po przełączeniu kanału na profil .claude-eadmin-core
    (29.09.2026) nowe sesje i transkrypty żyły tylko tam, a historia sesji
    i odczyt transkryptu patrzyły wyłącznie w stały .claude-eadmin/projects —
    nowe sesje były w panelu niewidoczne. Import _subskrypcje jest miękki."""
    kandydaci = []
    try:
        import _subskrypcje
        kandydaci.append(Path(_subskrypcje.resolwuj('eadmin')['katalog']) / 'projects')
        for prof in _subskrypcje.lista_profili():
            # tylko profile Pilota (.claude-eadmin*) — ~/.claude to kanał czatu
            # (harvey) i inne usługi z tym samym HOME; ich sesje nie są Pilota
            if Path(prof['katalog']).name.startswith('.claude-eadmin'):
                kandydaci.append(Path(prof['katalog']) / 'projects')
    except Exception:  # noqa: BLE001 — awaria modułu = tylko katalog stały
        pass
    kandydaci.append(KATALOG_PROJEKTOW_EADMIN)
    wynik, widziane = [], set()
    for k in kandydaci:
        try:
            klucz = str(k.resolve())
        except OSError:
            klucz = str(k)
        if klucz in widziane or not k.is_dir():
            continue
        widziane.add(klucz)
        wynik.append(k)
    return wynik


def _iteruj_zdarzenia_jsonl(sciezka: Path):
    """Generator: czyta plik transkryptu linia po linii jako rekordy JSON.
    Uszkodzone linie sa pomijane (nie przerywaja calego odczytu)."""
    with sciezka.open('r', encoding='utf-8') as plik:
        for linia in plik:
            linia = linia.strip()
            if not linia:
                continue
            try:
                yield json.loads(linia)
            except ValueError:
                continue


def _zdarzenie_transkryptu(typ_rekordu: str, blok: dict, czas, indeks: int) -> dict | None:
    """Mapuje pojedynczy blok content[] (assistant/user) na ustrukturyzowane
    zdarzenie transkryptu. Kazdy blok przycinany do LIMIT_ZNAKOW_ZDARZENIA,
    z jawna flaga `obciete` (klient decyduje czy dociagnac pelna tresc)."""
    def _przytnij(tekst):
        tekst = str(tekst or '')
        if len(tekst) > LIMIT_ZNAKOW_ZDARZENIA:
            return tekst[:LIMIT_ZNAKOW_ZDARZENIA], True
        return tekst, False

    typ_bloku = blok.get('type') if isinstance(blok, dict) else None

    if typ_bloku == 'thinking' and blok.get('thinking'):
        tresc, obciete = _przytnij(blok['thinking'])
        return {'i': indeks, 'typ': 'thinking', 'czas': czas, 'watek': 'glowny',
                'tresc': {'tekst': tresc}, 'znakow': len(str(blok['thinking'])),
                'obciete': obciete}

    if typ_bloku == 'text' and blok.get('text'):
        tresc, obciete = _przytnij(blok['text'])
        return {'i': indeks, 'typ': 'text', 'czas': czas, 'watek': 'glowny',
                'tresc': {'tekst': tresc}, 'znakow': len(str(blok['text'])),
                'obciete': obciete}

    if typ_bloku == 'tool_use':
        surowe = json.dumps(blok.get('input') or {}, ensure_ascii=False)
        tresc, obciete = _przytnij(surowe)
        return {'i': indeks, 'typ': 'tool_use', 'czas': czas, 'watek': 'glowny',
                'tresc': {'nazwa': blok.get('name') or 'narzędzie', 'wejscie': tresc},
                'znakow': len(surowe), 'obciete': obciete}

    if typ_bloku == 'tool_result':
        surowa = blok.get('content')
        if isinstance(surowa, list):
            surowa = '\n'.join(
                str(c.get('text', '')) if isinstance(c, dict) else str(c)
                for c in surowa)
        surowa = surowa if surowa is not None else ''
        tresc, obciete = _przytnij(surowa)
        return {'i': indeks, 'typ': 'tool_result', 'czas': czas, 'watek': 'glowny',
                'tresc': {'wynik': tresc, 'blad': bool(blok.get('is_error'))},
                'znakow': len(str(surowa)), 'obciete': obciete}

    return None


def obsluz_transkrypt(handler, session_id: str) -> None:
    """GET /api/eadmin/transkrypt/<session_id>?limit=&od= — pelny transkrypt
    sesji (myslenie + nieuciete dane narzedzi), czytany z natywnego pliku CLI.
    Serwer NIE filtruje wg trybu widoku (Normal/Thinking/Verbose/Summary) -
    zwraca wszystko ustrukturyzowane, klient renderuje wedlug wybranego trybu."""
    try:
        q = urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
        limit = min(int((q.get('limit') or ['500'])[0]), LIMIT_ZDARZEN_TRANSKRYPTU)
        limit = max(limit, 1)
        od = max(int((q.get('od') or ['0'])[0]), 0)
    except (ValueError, TypeError):
        handler._json({'ok': False, 'blad': 'Nieprawidłowe parametry limit/od.'}, 400)
        return

    sid = _czysty_id(session_id)
    if not sid:
        handler._json({'ok': False, 'blad': 'Nieprawidłowy identyfikator sesji.'}, 400)
        return

    plik = _znajdz_plik_transkryptu(sid)
    if not plik or not plik.is_file():
        handler._json({'ok': False,
                       'blad': 'Transkrypt tej sesji nie istnieje (mógł zostać '
                               'usunięty albo sesja jeszcze nic nie zapisała).'}, 404)
        return

    zdarzenia = []
    licznik = 0
    liczba_total = 0
    try:
        for rekord in _iteruj_zdarzenia_jsonl(plik):
            typ_rek = rekord.get('type') if isinstance(rekord, dict) else None
            if typ_rek not in ('assistant', 'user'):
                continue
            wiadomosc = rekord.get('message') if isinstance(rekord, dict) else None
            bloki = (wiadomosc or {}).get('content') if isinstance(wiadomosc, dict) else None
            if not isinstance(bloki, list):
                continue
            for blok in bloki:
                zdarzenie = _zdarzenie_transkryptu(typ_rek, blok, rekord.get('timestamp'), liczba_total)
                if zdarzenie is None:
                    continue
                liczba_total += 1
                if (liczba_total - 1) < od or licznik >= limit:
                    continue
                zdarzenia.append(zdarzenie)
                licznik += 1
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Odczyt transkryptu: {blad}'}, 500)
        return

    nastepny = (od + licznik) if (od + licznik) < liczba_total else None
    handler._json({'ok': True, 'sesja': sid, 'plik': str(plik),
                   'rozmiar_b': plik.stat().st_size,
                   'liczba_zdarzen_total': liczba_total,
                   'zdarzenia': zdarzenia, 'od_nastepny': nastepny})

# ═══════════════════════════════════════════════════════════════════════════
# E-3: REJESTR ZADAN (Background tasks) — trwaly, jeden plik JSON per bieg.
# ═══════════════════════════════════════════════════════════════════════════

def _zapisz_zadanie_atomowo(sciezka: Path, rekord: dict) -> None:
    # P3-9: nazwa pliku posredniego byla STALA ('<bieg>.json.tmp'), wiec
    # dwa domkniecia tego samego rekordu deptaly sobie po jednym pliku.
    # mkstemp daje nazwe unikalna; celowo BEZ rozszerzenia .json, zeby
    # plik posredni nie wpadl do listowania rejestru zadan.
    sciezka.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix='.zadanie-', dir=str(sciezka.parent))
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as fh:
            fh.write(json.dumps(rekord, ensure_ascii=False, indent=1))
            fh.flush()
            os.fsync(fh.fileno())
        os.chmod(tmp, 0o644)
        os.replace(tmp, sciezka)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _plik_zadania(id_biegu: str) -> Path:
    znacznik = datetime.now().strftime('%Y%m%d-%H%M%S')
    return KATALOG_ZADAN / f'{znacznik}-{_czysty_id(id_biegu)}.json'


def _utworz_zadanie(id_biegu: str, bieg: dict) -> Path:
    """Zapisuje rekord startowy biegu (stan='biegnie'). Wołane synchronicznie
    w obsluz_czat, PRZED startem wątku czytającego — plik istnieje zanim
    jakikolwiek inny wątek mógłby próbować go aktualizować."""
    sciezka = _plik_zadania(id_biegu)
    _zapisz_zadanie_atomowo(sciezka, {
        'id_biegu': id_biegu, 'sesja': bieg.get('sesja'),
        'katalog': bieg.get('katalog'), 'uprawnienia': bieg.get('uprawnienia'),
        'model': bieg.get('model') or 'domyślny', 'stan': 'biegnie',
        'start': datetime.now().isoformat(timespec='seconds'), 'koniec': None,
        'koszt_usd': None, 'tury': None, 'przerwano': False,
        'liczba_subagentow': 0, 'watek_glowny': True,
    })
    return sciezka


def _zakoncz_zadanie(sciezka: Path, aktualizacje: dict) -> None:
    """Scala pola końcowe biegu do istniejącego rekordu zadania. Best-effort —
    brak pliku (np. sprzątnięty retencją w trakcie długiego biegu) nie jest błędem."""
    try:
        rekord = json.loads(sciezka.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return
    rekord.update(aktualizacje)
    try:
        _zapisz_zadanie_atomowo(sciezka, rekord)
    except OSError:
        pass


def _lista_zadan(stan: str | None = None, katalog_prefiks: str | None = None,
                 sesja: str | None = None, limit: int = 200,
                 przed_znacznikiem: str | None = None) -> tuple[list[dict], str | None]:
    """Skanuje KATALOG_ZADAN, sortuje malejąco po nazwie pliku (niesie znacznik
    czasu), paginuje. Zwraca (dopasowane_rekordy, nastepny_kursor)."""
    try:
        nazwy = sorted(
            (e.name for e in os.scandir(KATALOG_ZADAN)
             if e.is_file() and e.name.endswith('.json')), reverse=True)
    except OSError:
        return [], None
    if przed_znacznikiem:
        nazwy = [n for n in nazwy if n < przed_znacznikiem]

    wynik: list[dict] = []
    nastepny = None
    for skanowane, nazwa in enumerate(nazwy):
        if skanowane >= ZADANIA_MAX_SKANOWANIE:
            nastepny = nazwa
            break
        if len(wynik) >= limit:
            nastepny = nazwa
            break
        try:
            rek = json.loads((KATALOG_ZADAN / nazwa).read_text(encoding='utf-8'))
        except (OSError, ValueError):
            continue
        if stan and rek.get('stan') != stan:
            continue
        if katalog_prefiks and not str(rek.get('katalog') or '').startswith(katalog_prefiks):
            continue
        if sesja and rek.get('sesja') != sesja:
            continue
        wynik.append(rek)
    return wynik, nastepny


def _sprzataj_zadania() -> None:
    """Zadania starsze niż ZADANIA_RETENCJA_DNI albo ponad ZADANIA_MAX_PLIKOW
    (najstarsze) — usuwane. Best-effort, wzorem _sprzataj_snapshoty."""
    try:
        if not KATALOG_ZADAN.is_dir():
            return
        wpisy = [w for w in os.scandir(KATALOG_ZADAN) if w.is_file()]
    except OSError:
        return
    prog = time.time() - ZADANIA_RETENCJA_DNI * 86400
    wpisy.sort(key=lambda w: w.name)
    nadmiar = max(0, len(wpisy) - ZADANIA_MAX_PLIKOW)
    for i, w in enumerate(wpisy):
        try:
            stary = w.stat().st_mtime < prog
        except OSError:
            stary = False
        if i < nadmiar or stary:
            try:
                os.unlink(w.path)
            except OSError:
                pass

def domknij_osierocone_zadania() -> int:
    """P2-11: TRWALE domyka rekordy zadan wiszace w stanie 'biegnie'.

    Wolane RAZ, przy zaladowaniu modulu — zaden bieg tego procesu jeszcze nie
    wystartowal, wiec kazdy rekord 'biegnie' na dysku jest osierocony po
    poprzednim zyciu uslugi. Wczesniej naprawiano to tylko prezentacyjnie.

    Zwraca liczbe domknietych rekordow. Best-effort."""
    domkniete = 0
    try:
        if not KATALOG_ZADAN.is_dir():
            return 0
        nazwy = sorted(e.name for e in os.scandir(KATALOG_ZADAN)
                       if e.is_file() and e.name.endswith('.json'))
    except OSError:
        log.exception('P2-11: nie odczytano katalogu zadan %s', KATALOG_ZADAN)
        return 0
    for nazwa in nazwy:
        sciezka = KATALOG_ZADAN / nazwa
        try:
            rekord = json.loads(sciezka.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            log.debug('P2-11: pominiety nieczytelny rekord zadania %s',
                      sciezka, exc_info=True)
            continue
        if not isinstance(rekord, dict) or rekord.get('stan') != 'biegnie':
            continue
        rekord.update({
            'stan': 'przerwany',
            'przerwano': True,
            'domniemanie': 'restart_uslugi',
            'koniec': rekord.get('koniec')
                      or datetime.now().isoformat(timespec='seconds'),
        })
        try:
            _zapisz_zadanie_atomowo(sciezka, rekord)
            domkniete += 1
        except OSError:
            log.exception('P2-11: nie domknieto rekordu zadania %s', sciezka)
    if domkniete:
        log.info('P2-11: domknieto %s osieroconych rekordow biegow '
                 '(stan biegnie → przerwany)', domkniete)
    return domkniete


def obsluz_zadania(handler) -> None:
    """GET /api/eadmin/zadania — lista biegow: aktywne z pamieci + historia
    z dysku, dedup po id_biegu. Aktywne biegi maja juz swoj plik na dysku,
    wiec merge z pamieci to wylacznie siatka bezpieczenstwa na wypadek
    nieudanego zapisu pliku startowego."""
    _sprzatnij_stare_biegi()          # P2-5: GC rejestru niezalezny od biegow
    q = urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
    stan = (q.get('stan') or [None])[0]
    katalog_prefiks = (q.get('katalog') or [None])[0]
    sesja = (q.get('sesja') or [None])[0]
    przed = (q.get('przed') or [None])[0]
    try:
        limit = min(max(int((q.get('limit') or ['100'])[0]), 1), 500)
    except (ValueError, TypeError):
        limit = 100

    zadania_z_dysku, nastepny = _lista_zadan(
        stan=stan, katalog_prefiks=katalog_prefiks, sesja=sesja,
        limit=limit, przed_znacznikiem=przed)
    widziane = {z['id_biegu'] for z in zadania_z_dysku if z.get('id_biegu')}

    with _biegi_blokada:
        biegi_zywe = set(_BIEGI.keys())
    # Osierocone: plik na dysku mowi 'biegnie', ale proces juz nie istnieje w
    # PAMIECI TEGO procesu Huba (np. usluga zrestartowana w trakcie biegu -
    # podprocesy claude zginely razem z poprzednim procesem-rodzicem).
    # Czysto prezentacyjne — plik na dysku pozostaje nietkniety.
    for z in zadania_z_dysku:
        if z.get('stan') == 'biegnie' and z.get('id_biegu') not in biegi_zywe:
            z['stan'] = 'przerwany'
            z['przerwano'] = True
            z['domniemanie'] = 'restart_uslugi'

    aktywne = []
    if not stan or stan == 'biegnie':
        with _biegi_blokada:
            biegi_migawka = list(_BIEGI.items())
        for id_biegu, bieg in biegi_migawka:
            if bieg.get('zakonczony') or id_biegu in widziane:
                continue
            if katalog_prefiks and not str(bieg.get('katalog') or '').startswith(katalog_prefiks):
                continue
            if sesja and bieg.get('sesja') != sesja:
                continue
            aktywne.append({
                'id_biegu': id_biegu, 'sesja': bieg.get('sesja'),
                'katalog': bieg.get('katalog'), 'uprawnienia': bieg.get('uprawnienia'),
                'model': bieg.get('model') or 'domyślny', 'stan': 'biegnie',
                'start': None, 'koniec': None, 'koszt_usd': None, 'tury': None,
                'przerwano': False,
                'liczba_subagentow': len(bieg.get('subagenci') or []),
                'watek_glowny': True,
            })

    handler._json({'ok': True, 'zadania': aktywne + zadania_z_dysku,
                   'nastepny_kursor': nastepny})

# ═══════════════════════════════════════════════════════════════════════════
# E-4: PANEL „FILES" — agregacja zmian calej sesji + podglad tresci przed/po.
# Reuzywa G6 (_eadmin_snapshoty/<id_biegu>/zmiany.json) - zero nowego
# mechanizmu sledzenia zmian.
# ═══════════════════════════════════════════════════════════════════════════

LIMIT_PODGLAD_B = 2_000_000


def _zbierz_pliki_sesji(sesje: list) -> tuple[list, str | None]:
    """Agreguje zmienione pliki ze WSZYSTKICH biegow nalezacych do ktorejkolwiek
    z podanych sesji (fallback --resume moze zmienic session_id w trakcie jednej
    karty UI, wiec akceptujemy liste). Dedup po `rel`: zachowuje NAJNOWSZY stan,
    liczy przez ile biegow plik przeszedl."""
    katalog_wspolny = None
    per_rel: dict = {}
    for sesja_surowa in sesje:
        sesja = _czysty_id(sesja_surowa)
        if not sesja:
            continue
        zadania, _ = _lista_zadan(sesja=sesja, limit=ZADANIA_MAX_SKANOWANIE)
        for zad in zadania:
            id_biegu = _czysty_id(zad.get('id_biegu'))
            if not id_biegu:
                continue
            sdir = KATALOG_SNAPSHOTOW / id_biegu
            zmiany_p = sdir / 'zmiany.json'
            if not zmiany_p.is_file():
                continue
            try:
                doc = json.loads(zmiany_p.read_text(encoding='utf-8'))
            except (OSError, ValueError):
                continue
            if katalog_wspolny is None:
                katalog_wspolny = doc.get('katalog')
            czas_biegu = zad.get('koniec') or zad.get('start') or ''
            for zm in (doc.get('zmiany') or []):
                rel = str(zm.get('rel') or '')
                if not rel:
                    continue
                wpis = per_rel.get(rel)
                if wpis is None:
                    wpis = {'rel': rel, 'sciezka_abs': zm.get('sciezka'),
                            'stan': zm.get('stan'), 'ostatnia_zmiana': czas_biegu,
                            'id_biegu_ostatni': id_biegu, 'wersje': 0,
                            'snapshot_dostepny': (sdir / 'przed' / rel).is_file()}
                    per_rel[rel] = wpis
                wpis['wersje'] += 1
                if czas_biegu >= (wpis.get('ostatnia_zmiana') or ''):
                    wpis['ostatnia_zmiana'] = czas_biegu
                    wpis['id_biegu_ostatni'] = id_biegu
                    wpis['stan'] = zm.get('stan')
                    wpis['sciezka_abs'] = zm.get('sciezka')
                    wpis['snapshot_dostepny'] = (sdir / 'przed' / rel).is_file()
    return list(per_rel.values()), katalog_wspolny


def obsluz_pliki_sesji(handler) -> None:
    """GET /api/eadmin/pliki?sesja=id1,id2 — zagregowana lista plikow
    zmienionych we wszystkich biegach podanych sesji."""
    q = urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
    surowe = (q.get('sesja') or [''])[0]
    sesje = [s.strip() for s in surowe.split(',') if s.strip()]
    if not sesje:
        handler._json({'ok': False, 'blad': 'Brak parametru sesja.'}, 400)
        return
    pliki, katalog = _zbierz_pliki_sesji(sesje)
    pliki.sort(key=lambda p: p.get('ostatnia_zmiana') or '', reverse=True)
    handler._json({'ok': True, 'katalog': katalog, 'pliki': pliki})


def _tresc_do_podgladu(sciezka: Path) -> tuple:
    """Probuje odczytac plik jako UTF-8 do podgladu. Zwraca
    (tresc|None, czy_binarny, czy_przyciete)."""
    try:
        surowe = sciezka.read_bytes()
    except OSError:
        return None, False, False
    przyciete = len(surowe) > LIMIT_PODGLAD_B
    if przyciete:
        surowe = surowe[:LIMIT_PODGLAD_B]
    try:
        return surowe.decode('utf-8'), False, przyciete
    except UnicodeDecodeError:
        return None, True, False


def obsluz_snapshot_plik(handler) -> None:
    """GET /api/eadmin/snapshot/plik?id_biegu=&rel= — treść pliku przed/po
    zmianie danego biegu (podgląd/diff w panelu Files). Walidacja TWARDA:
    `rel` musi występować w zmiany.json TEGO id_biegu (nigdy dowolna ścieżka
    z żądania) + ponowna walidacja realpath wewnątrz katalogu biegu."""
    q = urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
    id_biegu = _czysty_id((q.get('id_biegu') or [''])[0])
    rel_zadane = (q.get('rel') or [''])[0]
    if not id_biegu or not rel_zadane:
        handler._json({'ok': False, 'blad': 'Wymagane parametry id_biegu i rel.'}, 400)
        return

    sdir = KATALOG_SNAPSHOTOW / id_biegu
    zmiany_p = sdir / 'zmiany.json'
    if not zmiany_p.is_file():
        handler._json({'ok': False, 'snapshot_wygasl': True,
                       'blad': 'Snapshot tego biegu wygasł albo nie istnieje.'}, 404)
        return
    try:
        doc = json.loads(zmiany_p.read_text(encoding='utf-8'))
    except (OSError, ValueError) as blad:
        handler._json({'ok': False, 'blad': f'Odczyt snapshotu: {blad}'}, 500)
        return

    pasujace = next((zm for zm in (doc.get('zmiany') or [])
                     if str(zm.get('rel') or '') == rel_zadane), None)
    if pasujace is None:
        handler._json({'ok': False,
                       'blad': 'Ta ścieżka nie figuruje w zmianach tego biegu.'}, 404)
        return

    baza = os.path.realpath(doc.get('katalog') or '')
    obecna_abs = os.path.realpath(str(pasujace.get('sciezka') or ''))
    if not baza or not (obecna_abs == baza or obecna_abs.startswith(baza + os.sep)):
        handler._json({'ok': False, 'blad': 'Ścieżka poza katalogiem roboczym biegu.'}, 403)
        return

    stan = pasujace.get('stan')
    przed = {'tresc': None, 'binarny': False, 'przyciete': False}
    if stan == 'przywracalny':
        tresc, binarny, przyciete = _tresc_do_podgladu(sdir / 'przed' / rel_zadane)
        przed = {'tresc': tresc, 'binarny': binarny, 'przyciete': przyciete}

    obecnie = {'tresc': None, 'binarny': False, 'przyciete': False}
    if os.path.isfile(obecna_abs):
        tresc, binarny, przyciete = _tresc_do_podgladu(Path(obecna_abs))
        obecnie = {'tresc': tresc, 'binarny': binarny, 'przyciete': przyciete}

    handler._json({'ok': True, 'stan': stan, 'przed': przed, 'obecnie': obecnie})

# ═══════════════════════════════════════════════════════════════════════════
# E-2: SESJE SERWEROWE Z HISTORIA — lista z tytulami z natywnych
# transkryptow CLI. NIE zastepuje localStorage, tylko dostarcza historie.
# ═══════════════════════════════════════════════════════════════════════════

_CACHE_SESJI: dict = {}   # session_id -> (mtime_pliku, metadane)


def _metadane_sesji_z_jsonl(sciezka: Path) -> dict | None:
    """Metadane sesji: tytul (ai-title, z fallbackiem), cwd, czas rozpoczecia.
    Czyta tylko poczatek pliku (ai-title zwykle pojawia sie wczesnie) +
    ewentualnie koniec (spozniony ai-title), nie caly plik."""
    tytul = None
    cwd = None
    rozpoczeto = None
    pierwsza_wiadomosc = None
    try:
        with sciezka.open('r', encoding='utf-8') as plik:
            for i, linia in enumerate(plik):
                if i >= 40:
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
                if rozpoczeto is None and rek.get('timestamp'):
                    rozpoczeto = rek['timestamp']
                if cwd is None and rek.get('cwd'):
                    cwd = rek['cwd']
                if rek.get('type') == 'ai-title' and rek.get('aiTitle'):
                    tytul = rek['aiTitle']
                if pierwsza_wiadomosc is None and rek.get('type') == 'user':
                    tresc = (rek.get('message') or {}).get('content')
                    if isinstance(tresc, str):
                        pierwsza_wiadomosc = tresc
                    elif isinstance(tresc, list):
                        for blok in tresc:
                            if isinstance(blok, dict) and blok.get('type') == 'text':
                                pierwsza_wiadomosc = blok.get('text')
                                break
    except OSError:
        return None

    if tytul is None:
        try:
            with sciezka.open('r', encoding='utf-8') as plik:
                ostatnie = plik.readlines()[-5:]
            for linia in ostatnie:
                try:
                    rek = json.loads(linia.strip())
                except ValueError:
                    continue
                if isinstance(rek, dict) and rek.get('type') == 'ai-title' and rek.get('aiTitle'):
                    tytul = rek['aiTitle']
                    break
        except OSError:
            pass

    if tytul is None and pierwsza_wiadomosc:
        tytul = str(pierwsza_wiadomosc).strip()[:60]

    try:
        stat = sciezka.stat()
    except OSError:
        return None

    return {
        'session_id': sciezka.stem,
        'tytul': tytul or '(bez tytułu)',
        'cwd': cwd,
        'rozpoczeto': rozpoczeto,
        'ostatnia_aktywnosc': datetime.fromtimestamp(stat.st_mtime).isoformat(timespec='seconds'),
        'rozmiar_b': stat.st_size,
    }


def _lista_sesji_eadmin(limit: int = 100, katalog_prefiks: str | None = None,
                        q: str | None = None) -> tuple:
    """Skan projects/*/*.jsonl, cache w pamieci procesu (invalidacja po mtime
    pliku). Zwraca (posortowana_lista[:limit], liczba_dopasowan_total)."""
    dopasowane = []
    podkatalogi = []
    for korzen in _katalogi_projektow_eadmin():
        try:
            podkatalogi.extend(d for d in korzen.iterdir() if d.is_dir())
        except OSError:
            continue
    widziane_sid = set()
    for podk in podkatalogi:
        try:
            pliki = list(podk.glob('*.jsonl'))
        except OSError:
            continue
        for plik in pliki:
            try:
                mtime = plik.stat().st_mtime
            except OSError:
                continue
            sid = plik.stem
            # ta sama sesja bywa skopiowana do kilku profili (kontynuacja po
            # przełączeniu konta) — liczy się pierwsza, czyli z profilu aktywnego
            if sid in widziane_sid:
                continue
            widziane_sid.add(sid)
            zapamietane = _CACHE_SESJI.get(sid)
            if zapamietane and zapamietane[0] == mtime:
                metadane = zapamietane[1]
            else:
                metadane = _metadane_sesji_z_jsonl(plik)
                if metadane is None:
                    continue
                _CACHE_SESJI[sid] = (mtime, metadane)
            if katalog_prefiks and not str(metadane.get('cwd') or '').startswith(katalog_prefiks):
                continue
            if q and q.lower() not in str(metadane.get('tytul') or '').lower():
                continue
            dopasowane.append(metadane)
    dopasowane.sort(key=lambda m: m.get('ostatnia_aktywnosc') or '', reverse=True)
    return dopasowane[:limit], len(dopasowane)


def obsluz_sesje(handler) -> None:
    """GET /api/eadmin/sesje?limit=&katalog=&q= — lista sesji Danaco Pilota
    z prawdziwymi tytulami, czytana z natywnych transkryptow CLI."""
    q_parsed = urllib.parse.parse_qs(urllib.parse.urlparse(handler.path).query)
    try:
        limit = min(max(int((q_parsed.get('limit') or ['100'])[0]), 1), 500)
    except (ValueError, TypeError):
        limit = 100
    katalog_prefiks = (q_parsed.get('katalog') or [None])[0]
    fraza = (q_parsed.get('q') or [None])[0]
    sesje, total = _lista_sesji_eadmin(limit=limit, katalog_prefiks=katalog_prefiks, q=fraza)
    handler._json({'ok': True, 'liczba_total': total, 'sesje': sesje})


# ═══════════════════════════════════════════════════════════════════════════
# FAZA 1 (KOKPIT) — DWIE TABLICE KOKPITU DANACO PILOTA + TRWAŁOŚĆ
# ═══════════════════════════════════════════════════════════════════════════
# Model danych, trwałość i bariery bezpieczeństwa tablic opisuje
# 12-decyzje-backend.md. Stdlib-only; poza dziennikiem biegów.
KATALOG_TABLIC = BASE / '_tablice'
_tablice_blokada = threading.Lock()

TABLICE = ('wymiana', 'kolejka')
STATUSY = ('do_zrobienia', 'w_trakcie', 'zrobione', 'czeka_na_ciebie')
# priorytet zadania; 'pierwszy' jest SINGLETONEM w obrębie rozmowy
# (w danej rozmowie najwyżej jedno zadanie może być 'pierwszy').
PRIORYTETY = ('normalny', 'pilne', 'pierwszy')

LIMIT_NAGLOWKA = 200
LIMIT_OPISU = 5000
LIMIT_TEKSTU_PYTANIA = 4000
LIMIT_TEKSTU_ODPOWIEDZI = 8000
LIMIT_ZADAN_NA_ROZMOWE = 500
LIMIT_ZALEZNOSCI = 100
LIMIT_ZALACZNIKOW = 100
LIMIT_PYTAN = 200
LIMIT_ODPOWIEDZI = 200


def _teraz_iso() -> str:
    return datetime.now().isoformat(timespec='seconds')


def _tekst_pola(wartosc, limit: int) -> str:
    """Czyści pole tekstowe: normalizuje końce linii, usuwa znaki sterujące
    (poza \\n i \\t), przycina do limitu. Zwraca '' dla None/pustego."""
    t = str(wartosc if wartosc is not None else '')
    t = t.replace('\r\n', '\n').replace('\r', '\n')
    t = ''.join(ch for ch in t if ch in '\n\t' or ord(ch) >= 32)
    return t.strip()[:limit]


def _lista_zaleznosci(surowe) -> list:
    """Sanityzuje listę identyfikatorów zależności (bez duplikatów, z limitem)."""
    out: list[str] = []
    if isinstance(surowe, list):
        for x in surowe[:LIMIT_ZALEZNOSCI]:
            xid = _czysty_id(x)
            if xid and xid not in out:
                out.append(xid)
    return out


def _sciezka_tablicy(id_rozmowy) -> Path | None:
    """Waliduje id_rozmowy i zwraca ścieżkę <id>.json WEWNĄTRZ KATALOG_TABLIC.
    Kanonizacja realpath + asercja granicy katalogu (anty-traversal)."""
    ident = _czysty_id(id_rozmowy)
    if not ident:
        return None
    cel = KATALOG_TABLIC / f'{ident}.json'
    try:
        rzecz = os.path.realpath(cel)
    except (OSError, ValueError):
        return None
    korzen = os.path.realpath(KATALOG_TABLIC)
    if os.path.dirname(rzecz) != korzen or os.path.basename(rzecz) != f'{ident}.json':
        return None
    return Path(rzecz)


def _pusta_tablica(ident: str) -> dict:
    teraz = _teraz_iso()
    return {'id_rozmowy': ident, 'wersja': 1, 'nastepny_id': 1,
            'utworzono': teraz, 'zaktualizowano': teraz, 'zadania': []}


def _wczytaj_tablice(sciezka: Path, ident: str) -> dict:
    """Wczytuje strukturę tablic rozmowy; brak/uszkodzenie pliku → pusta."""
    try:
        if sciezka.is_file():
            dane = json.loads(sciezka.read_text(encoding='utf-8'))
            if isinstance(dane, dict) and isinstance(dane.get('zadania'), list):
                dane.setdefault('id_rozmowy', ident)
                dane.setdefault('wersja', 1)
                dane.setdefault('nastepny_id', len(dane['zadania']) + 1)
                dane.setdefault('utworzono', _teraz_iso())
                return dane
    except (OSError, ValueError):
        pass
    return _pusta_tablica(ident)


def _zapisz_tablice(sciezka: Path, dane: dict) -> str | None:
    """Atomowy zapis struktury tablic (tmp + os.replace). None albo tekst błędu."""
    try:
        KATALOG_TABLIC.mkdir(parents=True, exist_ok=True)
        dane['zaktualizowano'] = _teraz_iso()
        tmp = sciezka.with_name(sciezka.name + '.tmp')
        tmp.write_text(json.dumps(dane, ensure_ascii=False, indent=1),
                       encoding='utf-8')
        os.replace(tmp, sciezka)
        return None
    except OSError as blad:
        return f'{type(blad).__name__}: {blad}'


def _widok_tablic(dane: dict) -> dict:
    """Rozdziela zadania na obie tablice, sortuje po (kolejnosc, utworzono).
    Zwraca {'wymiana': [...], 'kolejka': [...]}."""
    out: dict = {'wymiana': [], 'kolejka': []}
    for z in dane.get('zadania') or []:
        _normalizuj_zadanie(z)          # gwarantuje priorytet/kontrola w GET
        tab = z.get('tablica')
        if tab in out:
            out[tab].append(z)
    for tab in out:
        out[tab].sort(key=lambda z: (z.get('kolejnosc', 0),
                                     z.get('utworzono') or ''))
    return out


def _znajdz_zadanie(dane: dict, id_zadania) -> dict | None:
    idz = str(id_zadania)
    for z in dane.get('zadania') or []:
        if str(z.get('id')) == idz:
            return z
    return None


def _normalizuj_zadanie(z: dict) -> None:
    """Gwarantuje obecność list oraz pól priorytet/kontrola (odporność na
    starsze/ręcznie edytowane pliki bez tych pól → wartości domyślne)."""
    for klucz in ('zaleznosci', 'zalaczniki', 'pytania', 'odpowiedzi'):
        if not isinstance(z.get(klucz), list):
            z[klucz] = []
    if z.get('priorytet') not in PRIORYTETY:
        z['priorytet'] = 'normalny'
    z['kontrola'] = bool(z.get('kontrola', False))


def _wymus_singleton_pierwszy(dane: dict, zadanie: dict) -> None:
    """SINGLETON: w rozmowie tylko `zadanie` może mieć priorytet='pierwszy';
    każde inne zadanie z 'pierwszy' → demote na 'normalny'. Wywoływać WEWNĄTRZ
    sekcji krytycznej (_tablice_blokada), w tej samej transakcji co zapis."""
    for inne in dane.get('zadania') or []:
        if inne is not zadanie and inne.get('priorytet') == 'pierwszy':
            inne['priorytet'] = 'normalny'


def _rozmowa_lub_blad(handler, surowy) -> tuple:
    """(ident, sciezka) albo (None, None) po odpowiedzeniu 400."""
    sciezka = _sciezka_tablicy(surowy)
    if not sciezka:
        handler._json({'ok': False,
                       'blad': 'Nieprawidłowe albo brakujące id_rozmowy.'}, 400)
        return None, None
    return _czysty_id(surowy), sciezka


KATALOG_SPOOL = KATALOG_TABLIC / '_spool'
LIMIT_PLIKOW_SPOOL = 200


def _importuj_spool(dane: dict, ident: str) -> bool:
    """Kanał Danaco Pilota → tablice. Danaco Pilot odkłada pliki JSON do
    _tablice/_spool/; konsumujemy je WEWNĄTRZ _tablice_blokada, w tej samej
    transakcji co zapis tablic. Nieprawidłowe pliki → .odrzucony, żeby nie
    blokowały kolejnych. Formaty: 12-decyzje-backend.md.
    Zwraca True, gdy cokolwiek zmieniono."""
    try:
        pliki = sorted(KATALOG_SPOOL.glob('*.json'))[:LIMIT_PLIKOW_SPOOL]
    except OSError:
        return False
    zmieniono = False
    for plik in pliki:
        try:
            wpis = json.loads(plik.read_text(encoding='utf-8'))
            if not isinstance(wpis, dict):
                raise ValueError('oczekiwano obiektu')
            if _czysty_id(wpis.get('id_rozmowy')) != ident:
                continue                     # cudza rozmowa — zostaw dla niej
            typ = wpis.get('typ')
            if typ == 'punkt':
                nag = _tekst_pola(wpis.get('naglowek'), LIMIT_NAGLOWKA)
                if not nag:
                    raise ValueError('pusty naglowek')
                nid = int(dane.get('nastepny_id') or 1)
                dane['zadania'].append({
                    'id': f'z{nid}', 'tablica': 'wymiana', 'naglowek': nag,
                    'opis': _tekst_pola(wpis.get('opis'), LIMIT_OPISU),
                    'status': 'czeka_na_ciebie', 'zaleznosci': [],
                    'zalaczniki': [], 'pytania': [], 'odpowiedzi': [],
                    'utworzono': _teraz_iso(), 'zaktualizowano': _teraz_iso(),
                    'kolejnosc': nid, 'priorytet': 'normalny',
                    'kontrola': False})
                dane['nastepny_id'] = nid + 1
            elif typ == 'pytanie':
                z = _znajdz_zadanie(dane, wpis.get('id_zadania'))
                tekst = _tekst_pola(wpis.get('tekst'), LIMIT_TEKSTU_PYTANIA)
                if z is None or not tekst:
                    raise ValueError('brak zadania albo pusty tekst')
                _normalizuj_zadanie(z)
                z['pytania'].append({'tekst': tekst, 'dodano': _teraz_iso()})
                z['status'] = 'czeka_na_ciebie'
                z['zaktualizowano'] = _teraz_iso()
            elif typ == 'status':
                z = _znajdz_zadanie(dane, wpis.get('id_zadania'))
                s = str(wpis.get('status') or '').strip()
                if z is None or s not in STATUSY:
                    raise ValueError('brak zadania albo zły status')
                z['status'] = s
                z['zaktualizowano'] = _teraz_iso()
            else:
                raise ValueError(f'nieznany typ: {typ!r}')
            plik.unlink(missing_ok=True)
            zmieniono = True
        except Exception:
            try:
                plik.rename(plik.with_suffix('.odrzucony'))
            except OSError:
                pass
    return zmieniono


def obsluz_tablice(handler) -> None:
    """GET /api/eadmin/tablice?id_rozmowy=… → {ok, id_rozmowy, wymiana:[…],
    kolejka:[…], liczba}. Brak pliku rozmowy → puste tablice (nie błąd).
    Przy okazji konsumuje spool Danaco Pilota (_tablice/_spool/*.json)."""
    zapytanie = urllib.parse.parse_qs(
        urllib.parse.urlparse(handler.path).query)
    surowy = (zapytanie.get('id_rozmowy') or [''])[0]
    ident, sciezka = _rozmowa_lub_blad(handler, surowy)
    if not ident:
        return
    with _tablice_blokada:
        d = _wczytaj_tablice(sciezka, ident)
        if _importuj_spool(d, ident):
            d['zaktualizowano'] = _teraz_iso()
            _zapisz_tablice(sciezka, d)     # błąd zapisu nie blokuje odczytu
        widok = _widok_tablic(d)
    handler._json({'ok': True, 'id_rozmowy': ident,
                   'liczba': len(d.get('zadania') or []), **widok})


def obsluz_tablice_zadanie_nowe(handler, dane: dict) -> None:
    """POST /api/eadmin/tablice/zadanie — utwórz zadanie na wskazanej tablicy.
    {id_rozmowy, tablica, naglowek, opis?, zaleznosci?, priorytet?, kontrola?}
    → nadaje id, kolejnosc na koniec tablicy, status='do_zrobienia'.
    priorytet='pierwszy' jest singletonem w obrębie rozmowy."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    ident, sciezka = _rozmowa_lub_blad(handler, dane.get('id_rozmowy'))
    if not ident:
        return
    tablica = str(dane.get('tablica') or '').strip()
    if tablica not in TABLICE:
        handler._json({'ok': False,
                       'blad': f'Pole „tablica" musi być jednym z: '
                               f'{", ".join(TABLICE)}.'}, 400)
        return
    naglowek = _tekst_pola(dane.get('naglowek'), LIMIT_NAGLOWKA)
    if not naglowek:
        handler._json({'ok': False,
                       'blad': 'Pole „naglowek" jest wymagane.'}, 400)
        return
    opis = _tekst_pola(dane.get('opis'), LIMIT_OPISU)
    zaleznosci = _lista_zaleznosci(dane.get('zaleznosci'))
    priorytet = str(dane.get('priorytet') or 'normalny').strip() or 'normalny'
    if priorytet not in PRIORYTETY:
        handler._json({'ok': False,
                       'blad': f'Pole „priorytet" musi być jednym z: '
                               f'{", ".join(PRIORYTETY)}.'}, 400)
        return
    kontrola = bool(dane.get('kontrola', False))
    with _tablice_blokada:
        d = _wczytaj_tablice(sciezka, ident)
        if len(d.get('zadania') or []) >= LIMIT_ZADAN_NA_ROZMOWE:
            handler._json({'ok': False,
                           'blad': f'Osiągnięto limit {LIMIT_ZADAN_NA_ROZMOWE} '
                                   f'zadań w tej rozmowie.'}, 409)
            return
        n = int(d.get('nastepny_id') or 1)
        d['nastepny_id'] = n + 1
        teraz = _teraz_iso()
        kolejnosc = 1 + max([z.get('kolejnosc', 0) for z in d['zadania']
                             if z.get('tablica') == tablica] or [0])
        zadanie = {
            'id': f'z{n}', 'tablica': tablica, 'naglowek': naglowek,
            'opis': opis, 'status': 'do_zrobienia', 'zaleznosci': zaleznosci,
            'zalaczniki': [], 'pytania': [], 'odpowiedzi': [],
            'utworzono': teraz, 'zaktualizowano': teraz, 'kolejnosc': kolejnosc,
            'priorytet': priorytet, 'kontrola': kontrola,
        }
        d['zadania'].append(zadanie)
        if priorytet == 'pierwszy':
            _wymus_singleton_pierwszy(d, zadanie)
        blad = _zapisz_tablice(sciezka, d)
        if blad:
            handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
            return
        widok = _widok_tablic(d)
    handler._json({'ok': True, 'zadanie': zadanie, **widok})


def obsluz_tablice_zadanie_aktualizuj(handler, id_zadania, dane: dict) -> None:
    """POST /api/eadmin/tablice/zadanie/<id>/aktualizuj — aktualizuj pola
    zadania. {id_rozmowy, status?, naglowek?, opis?, kolejnosc?, tablica?,
    zaleznosci?, priorytet?, kontrola?}. Brak pola do zmiany → 400.
    priorytet='pierwszy' jest singletonem w obrębie rozmowy."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    ident, sciezka = _rozmowa_lub_blad(handler, dane.get('id_rozmowy'))
    if not ident:
        return
    with _tablice_blokada:
        d = _wczytaj_tablice(sciezka, ident)
        z = _znajdz_zadanie(d, id_zadania)
        if z is None:
            handler._json({'ok': False,
                           'blad': f'Zadanie {id_zadania} nie istnieje w tej '
                                   f'rozmowie.'}, 404)
            return
        _normalizuj_zadanie(z)
        zmieniono = False
        if 'status' in dane:
            s = str(dane.get('status') or '').strip()
            if s not in STATUSY:
                handler._json({'ok': False,
                               'blad': f'Pole „status" musi być jednym z: '
                                       f'{", ".join(STATUSY)}.'}, 400)
                return
            z['status'] = s
            zmieniono = True
        if 'naglowek' in dane:
            nowy = _tekst_pola(dane.get('naglowek'), LIMIT_NAGLOWKA)
            if not nowy:
                handler._json({'ok': False,
                               'blad': 'Pole „naglowek" nie może być puste.'},
                              400)
                return
            z['naglowek'] = nowy
            zmieniono = True
        if 'opis' in dane:
            z['opis'] = _tekst_pola(dane.get('opis'), LIMIT_OPISU)
            zmieniono = True
        if 'kolejnosc' in dane:
            try:
                k = int(dane.get('kolejnosc'))
            except (TypeError, ValueError):
                handler._json({'ok': False,
                               'blad': 'Pole „kolejnosc" musi być liczbą.'}, 400)
                return
            z['kolejnosc'] = max(0, min(k, 1_000_000))
            zmieniono = True
        if 'tablica' in dane:
            t = str(dane.get('tablica') or '').strip()
            if t not in TABLICE:
                handler._json({'ok': False,
                               'blad': f'Pole „tablica" musi być jednym z: '
                                       f'{", ".join(TABLICE)}.'}, 400)
                return
            z['tablica'] = t
            zmieniono = True
        if 'zaleznosci' in dane:
            z['zaleznosci'] = _lista_zaleznosci(dane.get('zaleznosci'))
            zmieniono = True
        if 'priorytet' in dane:
            p = str(dane.get('priorytet') or '').strip()
            if p not in PRIORYTETY:
                handler._json({'ok': False,
                               'blad': f'Pole „priorytet" musi być jednym z: '
                                       f'{", ".join(PRIORYTETY)}.'}, 400)
                return
            z['priorytet'] = p
            if p == 'pierwszy':                 # SINGLETON w tej samej transakcji
                _wymus_singleton_pierwszy(d, z)
            zmieniono = True
        if 'kontrola' in dane:
            z['kontrola'] = bool(dane.get('kontrola'))
            zmieniono = True
        if not zmieniono:
            handler._json({'ok': False,
                           'blad': 'Brak pól do aktualizacji (status, naglowek, '
                                   'opis, kolejnosc, tablica, zaleznosci, '
                                   'priorytet, kontrola).'}, 400)
            return
        z['zaktualizowano'] = _teraz_iso()
        blad = _zapisz_tablice(sciezka, d)
        if blad:
            handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
            return
        widok = _widok_tablic(d)
    handler._json({'ok': True, 'zadanie': z, **widok})


def obsluz_tablice_zadanie_zalacznik(handler, id_zadania, dane: dict) -> None:
    """POST /api/eadmin/tablice/zadanie/<id>/zalacznik — dopnij plik do zadania.
    {id_rozmowy, nazwa, sciezka}. Ścieżka walidowana białą listą korzeni i musi
    wskazywać istniejący plik."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    ident, sciezka = _rozmowa_lub_blad(handler, dane.get('id_rozmowy'))
    if not ident:
        return
    nazwa = _sanityzuj_nazwe(dane.get('nazwa'))
    rzecz = _sciezka_dozwolona(dane.get('sciezka'))
    if not rzecz:
        handler._json({'ok': False,
                       'blad': 'Ścieżka załącznika poza dozwolonymi korzeniami '
                               f'({", ".join(KORZENIE_DOZWOLONE)}).'}, 400)
        return
    if not os.path.isfile(rzecz):
        handler._json({'ok': False,
                       'blad': f'Załącznik nie jest istniejącym plikiem: '
                               f'{rzecz}'}, 400)
        return
    with _tablice_blokada:
        d = _wczytaj_tablice(sciezka, ident)
        z = _znajdz_zadanie(d, id_zadania)
        if z is None:
            handler._json({'ok': False,
                           'blad': f'Zadanie {id_zadania} nie istnieje w tej '
                                   f'rozmowie.'}, 404)
            return
        _normalizuj_zadanie(z)
        if len(z['zalaczniki']) >= LIMIT_ZALACZNIKOW:
            handler._json({'ok': False,
                           'blad': f'Osiągnięto limit {LIMIT_ZALACZNIKOW} '
                                   f'załączników w zadaniu.'}, 409)
            return
        zal = {'nazwa': nazwa, 'sciezka': rzecz, 'ts': _teraz_iso()}
        z['zalaczniki'].append(zal)
        z['zaktualizowano'] = _teraz_iso()
        blad = _zapisz_tablice(sciezka, d)
        if blad:
            handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
            return
        widok = _widok_tablic(d)
    handler._json({'ok': True, 'zadanie': z, 'zalacznik': zal, **widok})


def obsluz_tablice_zadanie_pytanie(handler, id_zadania, dane: dict) -> None:
    """POST /api/eadmin/tablice/zadanie/<id>/pytanie — dopisz PYTANIE Danaco Pilota
    do Operatora i ustaw status='czeka_na_ciebie'. {id_rozmowy, tekst}."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    ident, sciezka = _rozmowa_lub_blad(handler, dane.get('id_rozmowy'))
    if not ident:
        return
    tekst = _tekst_pola(dane.get('tekst'), LIMIT_TEKSTU_PYTANIA)
    if not tekst:
        handler._json({'ok': False,
                       'blad': 'Pole „tekst" pytania jest wymagane.'}, 400)
        return
    with _tablice_blokada:
        d = _wczytaj_tablice(sciezka, ident)
        z = _znajdz_zadanie(d, id_zadania)
        if z is None:
            handler._json({'ok': False,
                           'blad': f'Zadanie {id_zadania} nie istnieje w tej '
                                   f'rozmowie.'}, 404)
            return
        _normalizuj_zadanie(z)
        if len(z['pytania']) >= LIMIT_PYTAN:
            handler._json({'ok': False,
                           'blad': f'Osiągnięto limit {LIMIT_PYTAN} pytań '
                                   f'w zadaniu.'}, 409)
            return
        pytanie = {'tekst': tekst, 'ts': _teraz_iso()}
        z['pytania'].append(pytanie)
        z['status'] = 'czeka_na_ciebie'
        z['zaktualizowano'] = _teraz_iso()
        blad = _zapisz_tablice(sciezka, d)
        if blad:
            handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
            return
        widok = _widok_tablic(d)
    handler._json({'ok': True, 'zadanie': z, 'pytanie': pytanie, **widok})


def obsluz_tablice_zadanie_odpowiedz(handler, id_zadania, dane: dict) -> None:
    """POST /api/eadmin/tablice/zadanie/<id>/odpowiedz — dopnij ODPOWIEDŹ
    Operatora (tekst i/albo sciezka pliku) i — jeśli zadanie było
    'czeka_na_ciebie' — PRZYWRÓĆ status do 'do_zrobienia' (powrót do kolejki).
    {id_rozmowy, tekst?, sciezka?}."""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    ident, sciezka = _rozmowa_lub_blad(handler, dane.get('id_rozmowy'))
    if not ident:
        return
    tekst = _tekst_pola(dane.get('tekst'), LIMIT_TEKSTU_ODPOWIEDZI)
    sciezka_zal = None
    if dane.get('sciezka'):
        rzecz = _sciezka_dozwolona(dane.get('sciezka'))
        if not rzecz:
            handler._json({'ok': False,
                           'blad': 'Ścieżka odpowiedzi poza dozwolonymi '
                                   f'korzeniami ({", ".join(KORZENIE_DOZWOLONE)}).'},
                          400)
            return
        if not os.path.isfile(rzecz):
            handler._json({'ok': False,
                           'blad': f'Plik odpowiedzi nie istnieje: {rzecz}'}, 400)
            return
        sciezka_zal = rzecz
    if not tekst and not sciezka_zal:
        handler._json({'ok': False,
                       'blad': 'Odpowiedź musi zawierać „tekst" albo „sciezka".'},
                      400)
        return
    with _tablice_blokada:
        d = _wczytaj_tablice(sciezka, ident)
        z = _znajdz_zadanie(d, id_zadania)
        if z is None:
            handler._json({'ok': False,
                           'blad': f'Zadanie {id_zadania} nie istnieje w tej '
                                   f'rozmowie.'}, 404)
            return
        _normalizuj_zadanie(z)
        if len(z['odpowiedzi']) >= LIMIT_ODPOWIEDZI:
            handler._json({'ok': False,
                           'blad': f'Osiągnięto limit {LIMIT_ODPOWIEDZI} '
                                   f'odpowiedzi w zadaniu.'}, 409)
            return
        odp = {'ts': _teraz_iso()}
        if tekst:
            odp['tekst'] = tekst
        if sciezka_zal:
            odp['sciezka'] = sciezka_zal
        z['odpowiedzi'].append(odp)
        wrocilo_do_kolejki = False
        if z.get('status') == 'czeka_na_ciebie':
            z['status'] = 'do_zrobienia'
            wrocilo_do_kolejki = True
        z['zaktualizowano'] = _teraz_iso()
        blad = _zapisz_tablice(sciezka, d)
        if blad:
            handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
            return
        widok = _widok_tablic(d)
    handler._json({'ok': True, 'zadanie': z, 'odpowiedz': odp,
                   'wrocilo_do_kolejki': wrocilo_do_kolejki, **widok})


def obsluz_tablice_zadanie_usun(handler, id_zadania, dane: dict) -> None:
    """POST /api/eadmin/tablice/zadanie/<id>/usun — usuń zadanie z tablic
    rozmowy. {id_rozmowy}. (Twarde usunięcie wpisu z pliku rozmowy.)"""
    if not isinstance(dane, dict):
        handler._json({'ok': False, 'blad': 'Oczekiwano obiektu JSON.'}, 400)
        return
    ident, sciezka = _rozmowa_lub_blad(handler, dane.get('id_rozmowy'))
    if not ident:
        return
    idz = str(id_zadania)
    with _tablice_blokada:
        d = _wczytaj_tablice(sciezka, ident)
        przed = len(d.get('zadania') or [])
        d['zadania'] = [z for z in (d.get('zadania') or [])
                        if str(z.get('id')) != idz]
        if len(d['zadania']) == przed:
            handler._json({'ok': False,
                           'blad': f'Zadanie {id_zadania} nie istnieje w tej '
                                   f'rozmowie.'}, 404)
            return
        blad = _zapisz_tablice(sciezka, d)
        if blad:
            handler._json({'ok': False, 'blad': f'Zapis: {blad}'}, 500)
            return
        widok = _widok_tablic(d)
    handler._json({'ok': True, 'usuniete': idz, **widok})



# ═══════════════════════════════════════════════════════════════════════════
# START MODULU — jednorazowa naprawa stanu na dysku.
# Modul ladowany jest leniwie, przy pierwszym zadaniu HTTP, gdy zaden bieg
# tego procesu jeszcze nie istnieje: kazdy rekord 'biegnie' jest osierocony
# po poprzednim zyciu uslugi (P2-11). Best-effort.
try:
    domknij_osierocone_zadania()
except Exception:  # noqa: BLE001 — start modulu musi sie udac zawsze
    log.exception('P2-11: nieudane domkniecie osieroconych rekordow biegow')
