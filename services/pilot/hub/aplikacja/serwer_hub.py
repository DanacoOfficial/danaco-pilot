#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
DANACO Hub — Mini-serwer lokalny.
Bez zewnętrznych zależności — stdlib only. Działa z `python serwer_hub.py`.

Wykaz endpointów i konfiguracji: robocze/audyt-pilot/13-decyzje-serwer-hub.md
§Nagłówek serwera — endpointy i konfiguracja.
"""

import os
import sys
import json
import shutil
import time
import re
import hmac
import traceback          # P2-16: pelny slad awarii adaptera do journala
import urllib.parse
from pathlib import Path
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from threading import Lock
import threading
import queue

# ─── KONFIG ──────────────────────────────────────────────────────
BASE = Path(__file__).parent
SPRAWY_DIR = Path(os.environ.get('DANACO_SPRAWY_DIR', BASE.parent / 'Katalog spraw procesowych'))
# Vault leży w danych Huba: katalog wydania jest tylko do odczytu, a obok vault.json
# powstają vault.json.lock (blokada międzyprocesowa) i plik tymczasowy zapisu atomowego.
VAULT = Path(os.environ.get('DANACO_VAULT', '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/app/vault.json'))
# K7 (DEC-3): domyślny shell = BEZWARUNKOWO redesign (jedyne produkcyjne UI), NIE legacy.
# Legacy DanacoHub.html (zawierał POPULOWANY DOC_PELNE = 18 fikcyjnych dokumentów sprawy
# Kowalski) jest kasowany przez inny zespół — fallback do niego USUNIĘTY, by serwer nie
# wskazywał na nieistniejący/atrapowy plik. Override wyłącznie przez env DANACO_HUB.
_DEFAULT_HUB = BASE / 'DanacoHub.redesign.html'
HUB_HTML = Path(os.environ.get('DANACO_HUB', _DEFAULT_HUB))
# audyt v2 #39: twardy limit ciała żądania (DoS pamięciowy). Konfigurowalny;
# domyślnie 256 MiB — mieści duży skan akt w content_base64, ale capuje nadużycie.
MAX_BODY = int(os.environ.get('DANACO_MAX_BODY_MB', '256')) * 1024 * 1024
PORT = int(os.environ.get('DANACO_PORT', 18765))

# ─── DanacoMost — skrzynka zleceń HUB↔Claude (obieg lokalny z silnikiem) ──────
# HUB zapisuje zlecenia operatora do _mcp_inbox; Claude (klient MCP pluginu) je
# drenuje i wykonuje narzędziami serwera, po czym odkłada wynik do _mcp_outbox.
MCP_INBOX = Path(os.environ.get('DANACO_MCP_INBOX', BASE.parent / '_mcp_inbox'))
MCP_OUTBOX = Path(os.environ.get('DANACO_MCP_OUTBOX', BASE.parent / '_mcp_outbox'))

# ─── MOST czat→silnik (handoff Harveya do pełnej procedury) ──────────────────
# Producent zdarzeń (obserwator_zlecen.py) i konsument SSE to RÓŻNE procesy →
# strumień idzie przez PLIK, nie przez pamięć. Kolejność zmiennych env dla
# katalogu wyników musi być identyczna jak w obserwatorze.
# 13-decyzje-serwer-hub.md §Most czat→silnik.
MOST_STRUMIENIE = Path(os.environ.get('DANACO_HUB_STRUMIENIE', str(BASE.parent / 'strumienie')))


def _most_wyniki_dir() -> Path:
    """Katalog wyników mostu — priorytet zmiennych env identyczny z
    integracja/obserwator_zlecen.py:katalog_wynikow() (MCP_OUTBOX już istnieje
    jako stała modułu, ale z INNĄ wartością domyślą — tu trzeba dokładnie
    powtórzyć logikę obserwatora, nie skrót przez MCP_OUTBOX)."""
    for klucz in ('DANACO_MCP_OUTBOX', 'DANACO_HUB_WYNIKI'):
        wartosc = (os.environ.get(klucz) or '').strip()
        if wartosc:
            return Path(wartosc)
    return BASE.parent / 'wyniki'


# Stałe modułu (nie lokalne), żeby testy podmieniały je na małe wartości.
# W trybie blokującym .jsonl nie powstaje wcale, a wynik ląduje dopiero po
# biegu — stąd osobny, długi MOST_SSE_LIMIT_WYNIK_S.
# 13-decyzje-serwer-hub.md §Strojenie pętli SSE mostu.

MOST_SSE_KROK_S = 0.5                    # krok pollingu pliku .jsonl
MOST_SSE_KEEPALIVE_S = 15.0              # komentarz SSE ': keep-alive' co ile
MOST_SSE_LIMIT_START_S = 30.0            # czekanie na pierwszy zapis .jsonl
MOST_SSE_LIMIT_NIEAKTYWNOSCI_S = 300.0   # bez nowej linii → strumień martwy
MOST_SSE_LIMIT_WYNIK_S = 1830.0          # maks. oczekiwanie na wynik bez .jsonl


def _most_znormalizuj_pliki(rec: dict) -> dict:
    """Znormalizowana kopia wyniku mostu: pole 'pliki' (ścieżki wytworzonych
    dokumentów, kształt zależny od silnika — string albo dict) dostaje jednolite
    {nazwa, sciezka, url}, gdzie url = istniejący GET /api/czat-live/pobierz
    (ta sama biała lista korzeni co dziś — link nie omija kontroli dostępu)."""
    surowe = rec.get('pliki') if isinstance(rec, dict) else None
    if not isinstance(surowe, list):
        return rec
    znorm = []
    for wpis in surowe:
        if isinstance(wpis, str):
            sciezka, baza = wpis, {}
        elif isinstance(wpis, dict):
            sciezka = (wpis.get('sciezka') or wpis.get('plik')
                      or wpis.get('path') or '')
            baza = dict(wpis)
        else:
            continue
        if not sciezka:
            continue
        baza['nazwa'] = baza.get('nazwa') or os.path.basename(str(sciezka))
        baza['sciezka'] = sciezka
        baza['url'] = '/api/czat-live/pobierz?p=' + urllib.parse.quote(str(sciezka))
        znorm.append(baza)
    rec = dict(rec)
    rec['pliki'] = znorm
    return rec


# Jedno źródło prawdy presetów = SILNIK (danaco_most/skrzynka.py PRESETY). HUB
# MUSI akceptować dokładnie ten kanon, inaczej przycisk padnie na 400 (Nieznany
# preset) zanim trafi do skrzynki.
# 13-decyzje-serwer-hub.md §Presety mostu — kanon i trzy grupy.
# Decyzja Właściciela 15.09.2026: analiza spraw wyłącznie w oknie rozmowy,
# bez biegów modelu w tle. Skrzynka zleceń (/api/inbox) i handoff czatu do
# silnika (/api/czat-live/uruchom-silnik) odmawiają przyjęcia zlecenia, dopóki
# DANACO_ANALIZA_W_TLE nie zostanie świadomie ustawione na 1 (obserwator jest
# zatrzymany — przyjęte zlecenie nigdy by się nie wykonało).
ANALIZA_W_TLE = os.environ.get('DANACO_ANALIZA_W_TLE', '0') == '1'
KOMUNIKAT_BEZ_TLA = ('Analiza w tle jest wyłączona decyzją Właściciela (15.09.2026). '
                     'Poprowadź analizę w oknie czatu Harveya — model przedstawi plan '
                     'i będzie pracował etapami, za Twoją zgodą.')

MCP_PRESETY = (
    # ── (1) Kanon 11 — przyciski HUB (most-hub/presety_hub.json) ──
    # kanon SLOWNIK_NAZW_FINAL §F: nowe slugi + stare (mapa/karta) jako aliasy zgodności
    'analiza_pelna', 'mapa_sprawy', 'karta_sprawy', 'mapa', 'karta', 'analiza', 'dossier', 'pismo', 'ewidencja',
    'opis_pulpit', 'streszczenia', 'terminarz', 'kalendarz', 'doreczenie',
    # ── (2) Sterujące / wewnętrzne (checkpointy linia/werdykt/brief, etapy, delta) ──
    'audyt', 'terminy', 'akcept_brief', 'akcept_linia', 'akcept_werdykt', 'etap',
    'metadane', 'aktualizacja', 'wokanda',
    # N8 Typ E (C-3): reanaliza zakresowa strategii bez restartu sprawy.
    'czat_reanalizuj',
    # ── (3) Rozszerzone HUB (wykonawca: Claude wg promptu watchera;
    #        autoryzacja = kliknięcie operatora w UI, kontrakt: most_watcher.PROMPT)
    # Parametry presetów: 13-decyzje-serwer-hub.md §Presety mostu.
    'dokument', 'zlecenie', 'lex', 'stan_sprawy',
)


def _mcp_now():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')


def _mcp_job_id(sygnatura):
    rdzen = re.sub(r'[^\w\-.]', '', re.sub(r'\s+', '_', (sygnatura or '').strip().replace('/', '-'))) or 'sprawa'
    stamp = _mcp_now().replace(':', '-').replace('+', '_')
    return f'job_{stamp}_{rdzen}_{os.urandom(2).hex()}'


MCP_DOKUMENTY_LIMIT = 200          # limit bezpieczeństwa wpisów w parametry.dokumenty
MCP_DOKUMENTY_EXTS = ('.pdf', '.docx', '.txt', '.md')
# Pomijamy GIGANTYCZNE skany (np. 37 MB „akta sprawy.pdf" = pełen skan duplikujący
# pojedyncze dokumenty). Re-OCR takiego pliku przy każdym zleceniu zawieszał presety
# czytające akta (ewidencja/terminarz/streszczenia) → timeout watchera. Treść jest
# w mniejszych dokumentach + sidecarach OCR. Próg: env DANACO_MCP_DOK_MAX_MB (domyślnie 12).
MCP_DOK_MAX_BYTES = int(os.environ.get('DANACO_MCP_DOK_MAX_MB', '12')) * 1024 * 1024
# Presety pracujące z REJESTRU/ARTEFAKTÓW sprawy (a nie z surowych akt) — NIE doklejamy
# im listy dokumentów. Re-odczyt/OCR wielkich skanów (np. 37 MB „akta sprawy.pdf")
# przy każdym zleceniu zawieszał nawet lekkie presety i kończył się timeoutem
# watchera (BLAD). Te presety syntezują stan z projekcji sprawy + istniejących artefaktów.
MCP_PRESETY_BEZ_DOKUMENTOW = {
    'opis_pulpit', 'stan_sprawy', 'audyt', 'etap',
    'akcept_brief', 'akcept_linia', 'akcept_werdykt',
    'doreczenie',  # operuje na parametry.doreczenie (data/typ/rezim), nie na aktach
    'czat_reanalizuj',  # reanaliza zakresowa: pracuje z istniejącej analizy/sekcji, nie z surowych akt (C-3)
}


def _mcp_dokumenty_sprawy(case_folder):
    """Lista dokumentów sprawy do wzbogacenia zlecenia mostu.

    Wykonawca (Claude przez zdalny silnik MCP) nie ma narzędzia listowania
    katalogów — bez enumeracji plików zlecenia typu 'metadane' padały.
    Zwraca None gdy folder sprawy nie istnieje.
    Zakres skanu: 13-decyzje-serwer-hub.md §Lista dokumentów sprawy."""
    if not case_folder:
        return None
    case_dir = SPRAWY_DIR / case_folder
    if not case_dir.is_dir():
        return None
    wpisy = []
    try:
        for p in sorted(case_dir.rglob('*')):
            if len(wpisy) >= MCP_DOKUMENTY_LIMIT:
                break
            try:
                if not p.is_file():
                    continue
                rel_parent = p.parent.relative_to(case_dir)
                if any(part.startswith('_') for part in rel_parent.parts):
                    continue   # foldery techniczne (_claude, _lex, _usuniete...)
                if p.name.lower().endswith('.ocr.txt'):
                    continue   # sidecar OCR — oznaczany przy pliku macierzystym
                if p.suffix.lower() not in MCP_DOKUMENTY_EXTS:
                    continue
                rozmiar = p.stat().st_size
                if rozmiar > MCP_DOK_MAX_BYTES:
                    continue   # gigantyczny skan (pełne akta) — re-OCR zawiesza zlecenie;
                               # treść jest w mniejszych plikach + sidecarach OCR
                wpis = {'nazwa': p.name,
                        'sciezka': str(p.resolve()),
                        'podkatalog': rel_parent.as_posix() if rel_parent.parts else '',
                        'rozmiar': rozmiar}
                if (p.parent / (p.name + '.ocr.txt')).is_file():
                    wpis['ocr_sidecar'] = True
                wpisy.append(wpis)
            except OSError:
                continue
    except OSError:
        return None
    return wpisy


def _mcp_inbox_zapisz(case_folder, sygnatura, preset, parametry, punkt_kontrolny):
    """Atomowy zapis zlecenia do _mcp_inbox/<job_id>.json (kontrakt DanacoMost/SKRZYNKA.md)."""
    job_id = _mcp_job_id(sygnatura)
    parametry = dict(parametry or {})
    if 'dokumenty' not in parametry and preset not in MCP_PRESETY_BEZ_DOKUMENTOW:
        # Wzbogacenie kontraktu: wykonawca bez narzędzia listowania katalogów
        # dostaje gotową enumerację plików sprawy (None → folder nie istnieje,
        # zlecenie zapisywane bez wzbogacenia jak dotychczas). Presety z
        # MCP_PRESETY_BEZ_DOKUMENTOW pomijamy — pracują z rejestru, nie z akt.
        dokumenty = _mcp_dokumenty_sprawy(case_folder)
        if dokumenty is not None:
            parametry['dokumenty'] = dokumenty
    job = {'id': job_id, 'case_folder': case_folder, 'sygnatura': sygnatura,
           'preset': preset, 'parametry': parametry,
           'punkt_kontrolny': bool(punkt_kontrolny), 'utworzono': _mcp_now(),
           'status': 'NOWE'}
    MCP_INBOX.mkdir(parents=True, exist_ok=True)
    tmp = MCP_INBOX / (job_id + '.tmp')
    tmp.write_text(json.dumps(job, ensure_ascii=False, indent=2), encoding='utf-8')
    os.replace(tmp, MCP_INBOX / (job_id + '.json'))
    return job


def _mcp_lista(katalog):
    """Lista wiadomości (pełne payloady JSON) ze skrzynki — posortowana po nazwie."""
    out = []
    if Path(katalog).is_dir():
        for p in sorted(Path(katalog).glob('*.json')):
            try:
                out.append(json.loads(p.read_text(encoding='utf-8')))
            except Exception as e:
                # Uszkodzony <job>.json nie może znikać bez śladu — zostaw wpis w logu.
                _audit_log('skrzynka_uszkodzona', f'{p.name} | {type(e).__name__}: {e}')
    return out


MCP_RETENCJA_DNI = int(os.environ.get('DANACO_MCP_RETENCJA_DNI', '7'))
MCP_ARCHIWUM = Path(os.environ.get('DANACO_MCP_ARCHIWUM', BASE.parent / '_mcp_archiwum'))


def _mcp_rotacja():
    """Cykl życia skrzynek: domknięte zlecenia (inbox: GOTOWE/BLAD; outbox: OK/BLAD)
    starsze niż MCP_RETENCJA_DNI przenosi do _mcp_archiwum/<inbox|outbox>/.

    Bez rotacji każdy GET /api/*-mcp parsował rosnące bez limitu skrzynki.
    CZEKA_NA_OPERATORA i NOWE/PRZETWARZANE nigdy nie są ruszane.
    13-decyzje-serwer-hub.md §Rotacja skrzynek MCP."""
    prog_s = MCP_RETENCJA_DNI * 86400
    teraz = time.time()
    przeniesione = 0
    for katalog, koncowe in ((MCP_INBOX, ('GOTOWE', 'BLAD')),
                             (MCP_OUTBOX, ('OK', 'BLAD'))):
        if not katalog.is_dir():
            continue
        cel = MCP_ARCHIWUM / katalog.name.lstrip('_')
        for p in katalog.glob('*.json'):
            try:
                if teraz - p.stat().st_mtime < prog_s:
                    continue
                rec = json.loads(p.read_text(encoding='utf-8'))
                if rec.get('status') not in koncowe:
                    continue
                cel.mkdir(parents=True, exist_ok=True)
                os.replace(p, cel / p.name)
                przeniesione += 1
            except Exception as e:
                _audit_log('mcp_rotacja_blad', f'{p.name} | {type(e).__name__}: {e}')
                continue
    if przeniesione:
        _audit_log('mcp_rotacja', f'zarchiwizowano {przeniesione} plików (> {MCP_RETENCJA_DNI} dni)')
    return przeniesione
BACKUP_DIR = BASE / '_backups'
BACKUP_DIR.mkdir(exist_ok=True)
SETTINGS = BASE / 'settings.json'
SZABLONY_DIR = BASE / 'szablony'
SZABLONY_DIR.mkdir(exist_ok=True)
PISMA_LOKALNE_DEFAULT = BASE.parent / 'Pisma'   # domyślny folder lokalnego zapisu
LOG_FILE = BASE / '_audit.log'

# ─── OUTBOX (artefakty Claude pobrane z chatu) ──────────────────
# Folder z artefaktami które Claude.ai wytworzył (pobrane przez user'a).
# Domyślnie: ~/Downloads (Windows: C:\Users\<user>\Downloads ≡ "Pobrane" w eksploratorze)
# Można nadpisać env DANACO_OUTBOX_DIR (np. wskazać dedykowany folder)
OUTBOX_DIR = Path(os.environ.get('DANACO_OUTBOX_DIR', Path.home() / 'Downloads'))
# AUDYT U-9: zapewnij istnienie katalogu outbox. Na VPS skonfigurowany
# /home/danaco/Downloads bywał nieobecny (outbox_exists:false) → funkcja
# wysyłki/most mogła nie działać. Tworzymy idempotentnie, błąd ignorujemy.
try:
    OUTBOX_DIR.mkdir(parents=True, exist_ok=True)
except Exception:
    pass
# Akceptowane rozszerzenia artefaktów Claude
OUTBOX_EXTS = {'.md', '.markdown', '.txt', '.json'}
# Filtry nazwy — gdy chcemy ograniczyć wykrywanie tylko do plików Claude'a
# (frontend może też filtrować). Pusta lista = wszystkie pliki z OUTBOX_EXTS.
OUTBOX_NAME_HINTS = ['danaco', 'analiza', 'sprawa', 'claude', 'brief',
                     'strategia', 'pismo', 'audyt', 'compas', 'ratio',
                     'pozew', 'agent-', 'agent_', 'vs', 'ochrona', 'akta',
                     'zarzut', 'memorandum', 'apelacja', 'zazalenie',
                     'protokol', 'opinia', 'wniosek', 'odwolanie']

class VaultLockTimeout(Exception):
    """Podnoszone gdy blokada vaulta nie została zdobyta w trybie fail_closed=True.
    Handler HTTP łapie to i zwraca 503 VAULT_ZAJETY zamiast ryzykować zapis bez blokady."""
    pass


# Timeout zdobycia blokady plikowej vaulta (sekundy). Env DANACO_LOCK_TIMEOUT_S (domyślnie 10.0).
try:
    VAULT_LOCK_TIMEOUT_S = float(os.environ.get('DANACO_LOCK_TIMEOUT_S', '10.0'))
except (TypeError, ValueError):
    VAULT_LOCK_TIMEOUT_S = 10.0


class _VaultFileLock:
    """Blokada vaulta: wątkowa + MIĘDZYPROCESOWA przez plik `vault.json.lock`.

    Sam threading.Lock nie chronił przed zapisem z procesu serwera MCP pluginu.
    fail_closed=True (ścieżki MUTUJĄCE) podnosi VaultLockTimeout zamiast zapisu
    bez blokady; False (ODCZYT) degraduje się z ostrzeżeniem.
    13-decyzje-serwer-hub.md §Blokada vaulta."""

    _shared_t = Lock()   # współdzielony mutex wątkowy (klasowy)

    def __init__(self, fail_closed: bool = False):
        self._t = _VaultFileLock._shared_t
        self._fail_closed = fail_closed

    def _lock_path(self):
        return Path(str(VAULT) + '.lock')

    def __enter__(self):
        self._t.acquire()
        self._mam = False
        lock = self._lock_path()
        koniec = time.monotonic() + VAULT_LOCK_TIMEOUT_S
        while True:
            try:
                fd = os.open(str(lock), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                os.write(fd, str(os.getpid()).encode())
                os.close(fd)
                self._mam = True
                return self
            except FileExistsError:
                try:
                    if time.time() - lock.stat().st_mtime > 30.0:
                        lock.unlink()
                        continue
                except OSError:
                    pass
                if time.monotonic() >= koniec:
                    if self._fail_closed:
                        self._t.release()
                        raise VaultLockTimeout('blokada plikowa vault zajęta (inny proces trzyma vault.json.lock)')
                    print('[vault-lock] timeout blokady plikowej — kontynuuję '
                          '(inny proces trzyma vault.json.lock)', flush=True)
                    return self
                time.sleep(0.1)
            except OSError:
                if self._fail_closed:
                    self._t.release()
                    raise VaultLockTimeout('nie można założyć blokady plikowej vault (OSError)')
                return self   # np. katalog vaulta jeszcze nie istnieje — bez blokady plikowej

    def __exit__(self, *exc):
        try:
            if self._mam:
                self._lock_path().unlink(missing_ok=True)
        except OSError:
            pass
        self._t.release()
        return False


# F-K3: domyślnie FAIL-CLOSED. Po timeoucie blokady ścieżka MUTUJĄCA vault
# podnosi VaultLockTimeout (→ 503 VAULT_ZAJETY) zamiast pisać bez blokady —
# koniec ryzyka zgubionego zapisu (np. zarejestrowanego terminu).
# 13-decyzje-serwer-hub.md §Blokada vaulta.
VAULT_LOCK = _VaultFileLock(fail_closed=True)
# audyt v2 #48: OSOBNA instancja read-only dla CZYSTYCH GET-ów czytających vault.
# Pod kontencją >10 s GET degraduje się łagodnie zamiast zwracać 503; ścieżki
# MUTUJĄCE ZOSTAJĄ na VAULT_LOCK fail_closed=True.
VAULT_LOCK_RO = _VaultFileLock(fail_closed=False)
SETTINGS_LOCK = Lock()
OCR_LOCK = Lock()  # serializacja OCR: jeden tesseract/pdfplumber naraz (anti-thrash)

# ═════════════════════════════════════════════════════════════
#  Bulk OCR — JEDNO zadanie w tle, przeżywa przeładowania klienta.
#  Klient: POST /api/ocr/bulk-start (idempotentny) → poll /api/ocr/bulk-status
#  → POST /api/ocr/bulk-cancel. Eliminuje „zombie" porzucone przy reloadzie.
# ═════════════════════════════════════════════════════════════
BULK_OCR_LOCK = Lock()
BULK_OCR = {
    'running': False, 'total': 0, 'done': 0, 'ok': 0, 'fail': 0,
    'current': '', 'cancel': False, 'started_ts': 0.0, 'finished_ts': 0.0,
    'last_error': '',
}
_BULK_OCR_EXTS = {'.pdf', '.jpg', '.jpeg', '.png', '.tif', '.tiff'}

# Cache odchudzonego vault.json (bez ocr_text), kluczowany po mtime pliku.
_VAULT_SLIM = {'mtime': -1.0, 'data': b''}

def _bulk_ocr_collect(targets=None):
    """Lista dok. (case_id, folder, doc_id, nazwa, file_path, rozmiar_kb) PDF/obraz bez ocr_text — małe pierwsze.
    Gdy `targets` (lista {folder, id}) podane — TYLKO te dokumenty (zakres bieżącego widoku klienta)."""
    want = None
    if targets:
        want = set()
        for t in (targets or []):
            if isinstance(t, dict) and t.get('id'):
                want.add(((t.get('folder') or ''), t.get('id')))
    out = []
    try:
        with VAULT_LOCK:
            v = json.loads(VAULT.read_text(encoding='utf-8'))
    except Exception:
        return out
    for c in v.get('cases', []) or []:
        folder = c.get('folder') or ''
        cid = c.get('id') or folder
        for d in c.get('dokumenty', []) or []:
            raw = (d.get('ext') or '').lower()
            ext = raw if raw.startswith('.') else ('.' + raw if raw else '')
            if ext not in _BULK_OCR_EXTS:
                continue
            if (d.get('ocr_text') or '').strip():
                continue
            if want is not None and (folder, d.get('id')) not in want:
                continue
            rel = d.get('sciezka_wzgledna') or ''
            fp = SPRAWY_DIR / folder / rel
            out.append((cid, folder, d.get('id'), d.get('nazwa', ''), fp, (d.get('rozmiar_kb') or 0)))
    out.sort(key=lambda r: r[5])  # małe pliki najpierw → licznik rusza od razu
    return out

def _kill_ocr_procs_briefly():
    """Przez ~4 s ubija procesy tesseract/pdftoppm — wymusza szybkie przerwanie
    bieżącego dokumentu OCR po naciśnięciu „Anuluj" (łapie też próby fallback)."""
    import subprocess as _sp
    import time as _t
    for _ in range(8):
        for name in ('tesseract', 'pdftoppm'):
            try:
                _sp.run(['pkill', '-9', '-x', name], capture_output=True)
            except Exception:
                pass
        _t.sleep(0.5)

def _bulk_ocr_worker(lang='pol+eng', targets=None):
    items = _bulk_ocr_collect(targets)
    with BULK_OCR_LOCK:
        BULK_OCR.update(total=len(items), done=0, ok=0, fail=0, current='', last_error='')
    for cid, folder, doc_id, nazwa, fp, _kb in items:
        with BULK_OCR_LOCK:
            if BULK_OCR['cancel']:
                break
            BULK_OCR['current'] = nazwa
        ok = False
        try:
            if skaner_mod and fp.exists():
                with OCR_LOCK:
                    result = skaner_mod.extract_text_from_file(fp, lang=lang)
                if result.get('success'):
                    text = result['text']
                    method = result.get('method', 'ocr')
                    pages = result.get('pages', 1)
                    try:
                        sc = fp.with_suffix(fp.suffix + '.ocr.txt')
                        sc.write_text(f'# OCR: {fp.name}\n# Metoda: {method}\n# Stron: {pages}\n\n{text}', encoding='utf-8')
                    except Exception as e:
                        _audit_log('ocr_sidecar_blad', f'{fp.name} | {type(e).__name__}: {e}')
                    with VAULT_LOCK:
                        v = json.loads(VAULT.read_text(encoding='utf-8'))
                        for c in v.get('cases', []) or []:
                            if c.get('id') == cid or c.get('folder') == folder:
                                for d in c.get('dokumenty', []) or []:
                                    if d.get('id') == doc_id:
                                        d['ocr_text'] = text
                                        d['ocr_method'] = method
                                        d['ocr_pages'] = pages
                                        break
                                break
                        _backup_vault_throttled()
                        tmp = VAULT.with_suffix('.tmp')
                        tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
                        tmp.replace(VAULT)
                    ok = True
        except Exception as e:
            with BULK_OCR_LOCK:
                BULK_OCR['last_error'] = str(e)[:200]
        with BULK_OCR_LOCK:
            BULK_OCR['done'] += 1
            if ok:
                BULK_OCR['ok'] += 1
            else:
                BULK_OCR['fail'] += 1
    with BULK_OCR_LOCK:
        cancelled = BULK_OCR['cancel']
        BULK_OCR['running'] = False
        BULK_OCR['current'] = ''
        BULK_OCR['cancel'] = False
        BULK_OCR['finished_ts'] = time.time()
        snap = (BULK_OCR['done'], BULK_OCR['ok'], BULK_OCR['fail'])
    _audit_log('bulk_ocr', f'done={snap[0]} ok={snap[1]} fail={snap[2]} cancel={cancelled}')

# Domyślne ustawienia aplikacji (przy pierwszym uruchomieniu zapisywane do settings.json)
DEFAULT_SETTINGS = {
    'operator': {
        'imie': '', 'nazwisko': '', 'tytul_zawodowy': '',
        'kancelaria': '', 'adres': '', 'kod_pocztowy': '', 'miasto': '',
        'telefon': '', 'email': '', 'edoreczenia': '',
        'numer_wpisu': '',
    },
    'sciezki': {
        'sprawy_dir': str(SPRAWY_DIR),
        'pisma_eksport': str(PISMA_LOKALNE_DEFAULT),
    },
    'ui': {
        'motyw': 'light',          # light|dark
        'czcionka_edytora': 'Cambria',
        'rozmiar_czcionki': 14,
    },
    'claude': {
        'domyslny_preset': 'pelny',
        'auto_log_sesji': True,
        'dolaczaj_szablon_domyslny': True,    # czy w eksporcie kontekstu dolewać domyślny szablon
    },
    'backup': {
        'auto_backup_zmian': True,
    },
    # ─── DANACO CORE CRS — konfiguracja silnika ────────────────────
    # Odzwierciedla SKILL.md (wersja 7.0): tryby pracy, rygory pism, 10 agentów + 5 modułów,
    # 7 bramek audytu, punkty kontrolne operatora, progi LEX, format wymiany z Claude.ai.
    'crs': {
        # Sekcja 1 — reżim CRS globalny (defaulty dla nowych spraw)
        'tryb_pracy': 'STANDARD',          # STANDARD | EMERGENCY | PREVIEW | PRODUKCJA | AUDYT
        'domyslny_rygor': 'rygor',         # liberalny | rygor | sciezka_sn
        'domyslny_rezim': 'KPC',           # KPC | KPK | KPA | PPSA | OP | KP
        'wymuszaj_szablony_docx': True,    # 10 obligatoryjnych szablonów per agent
        'jezyk': 'pl',                     # pl | pl_latin (cytowania łacińskie)
        'lokalizacja_silnika': '',         # ścieżka do paczki danaco-core-crs/

        # Sekcja 2 — Pipeline agentowy (10 agentów eksperckich + 5 modułów)
        'agenci': {
            'agent-0-orchestrator':       {'aktywny': True, 'instrukcje': ''},
            'agent-1-mapa':               {'aktywny': True, 'instrukcje': ''},
            'agent-1-karta':              {'aktywny': True, 'instrukcje': ''},
            'agent-2-dekonstrukcja':      {'aktywny': True, 'instrukcje': ''},
            'agent-3-lex':                {'aktywny': True, 'instrukcje': ''},
            'agent-4-subsumpcja-klasyczna':{'aktywny': True, 'instrukcje': ''},
            'agent-5-subsumpcja-kreatywna':{'aktywny': True, 'instrukcje': ''},
            'agent-6-contra':             {'aktywny': True, 'instrukcje': ''},
            'agent-7-brief':              {'aktywny': True, 'instrukcje': ''},
            'agent-8-redaktor':           {'aktywny': True, 'instrukcje': ''},
            'agent-9-audyt':              {'aktywny': True, 'instrukcje': ''},
            # Moduły dodatkowe (5)
            'danaco-strategia':           {'aktywny': True, 'instrukcje': ''},
            'danaco-mowa':                {'aktywny': True, 'instrukcje': ''},
            'danaco-egzekucja':           {'aktywny': True, 'instrukcje': ''},
            'danaco-koszty':              {'aktywny': True, 'instrukcje': ''},
            'danaco-zarzuty':             {'aktywny': True, 'instrukcje': ''},
        },

        # Sekcja 3 — Audit Gate 0-6 (siedem bramek jakości)
        # KRYTYCZNA = blokada pisma | WYSOKA = ostrzeżenie | INFO = log | OFF = wyłączone
        'gates': {
            'gate0_rezim':              True,
            'gate1_dopuszczalnosc':     True,
            'gate2_pokrycie_dowodowe':  'KRYTYCZNA',
            'gate3_lex_trace':          True,
            'gate4_formalia_brief':     True,
            'gate5_zarzuty':            'auto',      # auto = on dla apelacji/zażalenia | on | off
            'gate6_styl':               True,
        },

        # Sekcja 4 — Punkty kontrolne operatora
        'punkty_kontrolne': {
            'auto_pauza_agent7_brief': True,        # SKILL.md: obligatoryjny punkt kontrolny ante redactionem
            'auto_pauza_agent9_audyt': True,        # pokaż raport audytu przed złożeniem
            'powiadom_termin_lt48h':   True,        # auto-rekomendacja trybu EMERGENCY
        },

        # Sekcja 5 — LEX (warstwa autorytetu)
        'lex': {
            'lokalizacja_baz':       '',            # ścieżka do bazy LEX (jeśli osobno od silnika)
            'wymuszaj_lex_trace':    True,
            'progi_override': {                     # pusty obiekt = używaj progów z SKILL.md sekcja 6
                # 'liberalny': {'pokaz_artykul': 3, 'wzmocnij': 5, ...}
            },
        },

        # Sekcja 6 — Format wymiany z Claude.ai
        'format_wymiany': {
            'tryb_eksportu':       'brief_z_aktami',  # brief | brief_z_aktami (z OCR)
            'auto_otworz_claude':  True,
        },
    },
}


def _deep_merge_defaults(base: dict, defaults: dict) -> dict:
    """Deep-merge: dla każdej brakującej sekcji z `defaults` dopisz ją do `base`.
       Istniejące wartości w `base` mają pierwszeństwo (user-defined > default).
       Stosowane przy każdym _load_settings — gwarantuje, że nowe sekcje (np. crs)
       dodane do DEFAULT_SETTINGS są widoczne nawet w starym pliku settings.json."""
    out = dict(base)
    for k, v in (defaults or {}).items():
        if k not in out:
            out[k] = (dict(v) if isinstance(v, dict) else (list(v) if isinstance(v, list) else v))
        elif isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge_defaults(out[k], v)
    return out


def _load_settings():
    if not SETTINGS.exists():
        return dict(DEFAULT_SETTINGS)
    try:
        loaded = json.loads(SETTINGS.read_text(encoding='utf-8'))
    except Exception:
        return dict(DEFAULT_SETTINGS)
    # Deep-merge defaults — gwarantuje że stare settings.json bez sekcji 'crs'
    # dostaje brakujące klucze (bez nadpisywania istniejących wartości).
    return _deep_merge_defaults(loaded, DEFAULT_SETTINGS)


def _save_settings(data: dict):
    with SETTINGS_LOCK:
        # F-05: backup settings.json przed nadpisaniem (analogicznie do backupu vault).
        # Zła deserializacja/utrata pól z UI jest odwracalna z _backups/.
        if SETTINGS.exists():
            try:
                ts = datetime.now().strftime('%Y%m%d_%H%M%S')
                shutil.copy2(SETTINGS, BACKUP_DIR / f'settings_{ts}.json')
            except Exception as e:
                print(f'[save_settings] backup: {e}')
        tmp = SETTINGS.with_suffix('.tmp')
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
        tmp.replace(SETTINGS)


_OSTATNI_BACKUP_VAULT = {'ts': 0.0}

def _backup_vault_throttled(min_odstep_s: float = 60.0) -> bool:
    """Kopia bezpieczeństwa vaulta przed mutacją — z koalescencją.

    Seria szybkich mutacji (np. sync z mostu, edycja wielu pól) tworzyła
    kilkanaście kopii na minutę i zaśmiecała _backups/. Jedna kopia na
    min_odstep_s wystarcza: każda mutacja i tak zapisuje vault atomowo,
    a kopie służą wyłącznie odzyskiwaniu. Zwraca True jeśli kopię wykonano."""
    tmp = None
    try:
        teraz = time.monotonic()
        if teraz - _OSTATNI_BACKUP_VAULT['ts'] < min_odstep_s:
            return False
        if VAULT.exists():
            ts = datetime.now().strftime('%Y%m%d_%H%M%S')
            dest = BACKUP_DIR / f'vault_{ts}.json'
            # audyt v2 #20: zapis ATOMOWY (tmp → os.replace) + walidacja JSON kopii.
            # Poprzednie backupy bywały URWANE w połowie (niesparsowalne) — brak
            # ważnego punktu przywracania. Promujemy tylko kopię, która się parsuje.
            tmp = BACKUP_DIR / f'.vault_{ts}.json.tmp'
            shutil.copy2(VAULT, tmp)
            with open(tmp, 'r', encoding='utf-8') as _f:
                json.load(_f)  # walidacja — ValueError gdy urwane
            os.replace(tmp, dest)
            tmp = None
            _OSTATNI_BACKUP_VAULT['ts'] = teraz
            return True
    except (OSError, ValueError):
        if tmp is not None:
            try:
                tmp.unlink()
            except OSError:
                pass
    return False


def _audit_log(action: str, detail: str = ''):
    try:
        ts = datetime.now(timezone.utc).isoformat()
        with open(LOG_FILE, 'a', encoding='utf-8') as f:
            f.write(f'{ts} | {action} | {detail}\n')
    except Exception:
        pass


def _safe_content_disposition(filename: str, disposition: str = 'attachment') -> str:
    """Buduje nagłówek Content-Disposition bezpieczny dla nazw plików z polskimi znakami.

    http.server używa latin-1 do nagłówków — 'ą' w filename kończy się błędem
    kodowania. Wg RFC 5987 zwracamy filename= (ASCII fallback) i
    filename*=UTF-8'' (oryginał, preferowany przez przeglądarki).
    13-decyzje-serwer-hub.md §Content-Disposition."""
    pl_map = str.maketrans({
        'ą':'a','ć':'c','ę':'e','ł':'l','ń':'n','ó':'o','ś':'s','ź':'z','ż':'z',
        'Ą':'A','Ć':'C','Ę':'E','Ł':'L','Ń':'N','Ó':'O','Ś':'S','Ź':'Z','Ż':'Z',
    })
    ascii_name = filename.translate(pl_map)
    # Usuń pozostałe znaki spoza ASCII (np. greckie, cyrylica) — zamień na '_'
    ascii_name = ''.join(c if ord(c) < 128 else '_' for c in ascii_name)
    # Escape cudzysłowów w nazwie ASCII
    ascii_name = ascii_name.replace('"', '_').replace('\\', '_')
    # Wersja UTF-8 — percent-encoded
    utf8_encoded = urllib.parse.quote(filename, safe='')
    return f'{disposition}; filename="{ascii_name}"; filename*=UTF-8\'\'{utf8_encoded}'

# ─── Pola tablicowe dopisywalne przez POST /api/case/{id}/append/{field} ─
# (osobiste narzędzie procesowe — bez CRM klientów, bez rozliczeń)
# Wartość = prefiks ID wpisu. Opis pól: 13-decyzje-serwer-hub.md
# §Pola tablicowe sprawy — kanon APPEND_FIELDS.
APPEND_FIELDS = {
    'stan_faktyczny':  'SF',
    'zarzuty':         'Z',
    'dowody':          'DW',
    'strategia':       'ST',
    'ryzyka':          'RZ',
    'terminy':         'T',
    'korespondencja':  'KR',
    'pisma':           'P',
    'sesje_claude':    'SC',
    'orzecznictwo':    'OR',
    'notatki_sprawy':  'N',
    'dziennik':        'DZ',
    'todo':            'TD',
    'watki':           'W',
    # === Danaco Core CRS 7.0 — pola pipeline'u silnika ===
    'lex_trace':       'LT',
    'audyt_log':       'AU',
    'kandydaci_armaty':'KA',
    'kontrargumenty':  'KG',
    'subsumpcja_kreatywna':'SK',
    'subsumpcja_kotwice':'SA',
    'warianty_pvp':    'PVP',
    'mowa_przesluchania':'MP',
    'plan_dlugoterminowy':'PD',
    'koszty_kalkulacja':'KK',
    'zarzuty_zaskarzenia':'ZZ',
    'egzekucja_plan':  'EG',
}

# Typy pism w wątku (z hint'ami do auto-detekcji z nazwy)
PISMO_TYPY = {
    'pozew':              {'lab': 'Pozew', 'role': 'inicjujący', 'kw': ['pozew']},
    'odpowiedz_na_pozew': {'lab': 'Odpowiedź na pozew', 'role': 'odpowiedź', 'kw': ['odpowiedz na pozew','odpowiedź na pozew']},
    'replika':            {'lab': 'Replika', 'role': 'replika', 'kw': ['replika']},
    'duplika':            {'lab': 'Duplika', 'role': 'duplika', 'kw': ['duplika']},
    'apelacja':           {'lab': 'Apelacja', 'role': 'inicjujący', 'kw': ['apelacja','apelacyjn']},
    'odpowiedz_na_apelacje': {'lab': 'Odpowiedź na apelację', 'role': 'odpowiedź', 'kw': ['odpowiedz na apelac','odpowiedź na apelac']},
    'zazalenie':          {'lab': 'Zażalenie', 'role': 'inicjujący', 'kw': ['zazalenie','zażalenie']},
    'odpowiedz_na_zazalenie': {'lab': 'Odpowiedź na zażalenie', 'role': 'odpowiedź', 'kw': ['odpowiedz na zazal','odpowiedź na zażal']},
    'wniosek':            {'lab': 'Wniosek', 'role': 'inicjujący', 'kw': ['wniosek']},
    'postanowienie':      {'lab': 'Postanowienie', 'role': 'rozstrzygnięcie', 'kw': ['postanowien']},
    'wyrok':              {'lab': 'Wyrok / nakaz', 'role': 'rozstrzygnięcie', 'kw': ['wyrok','nakaz']},
    'uzasadnienie':       {'lab': 'Uzasadnienie', 'role': 'uzupełnienie', 'kw': ['uzasadnien']},
    'wezwanie':           {'lab': 'Wezwanie/zawiadomienie', 'role': 'doręczenie', 'kw': ['wezwan','zawiadomien']},
    'sprzeciw':           {'lab': 'Sprzeciw', 'role': 'inicjujący', 'kw': ['sprzeciw']},
    'akt_oskarzenia':     {'lab': 'Akt oskarżenia', 'role': 'inicjujący', 'kw': ['akt oskarż','akt oskarz']},
    'oplata':             {'lab': 'Opłata sądowa', 'role': 'opłata', 'kw': ['uksc','opłata','oplata']},
    'skarga_kasacyjna':   {'lab': 'Skarga kasacyjna', 'role': 'inicjujący', 'kw': ['skarga kasacyjna','kasacja']},
    'skarga_wsa':         {'lab': 'Skarga WSA/NSA', 'role': 'inicjujący', 'kw': ['skarga']},
    'pismo_procesowe':    {'lab': 'Pismo procesowe', 'role': '—', 'kw': ['pismo']},
    'inne':               {'lab': 'Inne', 'role': '—', 'kw': []},
}

def detect_pismo_typ(nazwa: str) -> str:
    """Wykrywa typ pisma z nazwy pliku lub tytułu (najbardziej szczegółowy najpierw)."""
    n = (nazwa or '').lower()
    priority_order = [
        'odpowiedz_na_pozew','odpowiedz_na_apelacje','odpowiedz_na_zazalenie',
        'skarga_kasacyjna','akt_oskarzenia',
        'apelacja','zazalenie','sprzeciw','skarga_wsa','pozew','wniosek',
        'replika','duplika','postanowienie','wyrok','uzasadnienie',
        'wezwanie','oplata','pismo_procesowe',
    ]
    for t in priority_order:
        for kw in PISMO_TYPY.get(t, {}).get('kw', []):
            if kw in n:
                return t
    return 'inne'


# audyt v2 #7: pola AUTORSTWA SILNIKA trafiają do vaulta WYŁĄCZNIE kanałem
# sync-back z realnego audytu (gate.py / .danaco-index), NIGDY ścieżką CRM/czat,
# gdzie werdykt „PASS" wyciągany jest regexem z prozy. Wpis ścieżką merge jest
# odrzucany (fałszywie zielone bramki na pulpicie).
# 13-decyzje-serwer-hub.md §Pola autorstwa silnika.
POLA_SILNIKA_TYLKO = frozenset({
    'audyt_gate', 'bramy', 'lex_trace_ok',
    'dowody', 'ryzyka', 'subsumpcja_kotwice', 'warianty_pvp',
    'kandydaci_armaty', 'linie_orzecznicze', 'przepisy_bazowe',
    'orzecznictwo', 'scoring', 'armata_glowna', 'armata_zapasowa',
    'synteza_strategiczna', 'kontrargumenty',
})


def deep_merge(dst: dict, src: dict) -> dict:
    """Rekurencyjny merge src do dst. Tablice — zastępowane (nie konkatenowane)."""
    for k, v in src.items():
        if isinstance(v, dict) and isinstance(dst.get(k), dict):
            deep_merge(dst[k], v)
        else:
            dst[k] = v
    return dst

# Walidacja ścieżek (bezpieczeństwo — żadnych ../)
def safe_path(base: Path, rel: str) -> Path | None:
    p = (base / rel).resolve()
    try:
        p.relative_to(base.resolve())
    except ValueError:
        return None
    return p

CONTENT_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.htm':  'text/html; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.pdf':  'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.doc':  'application/msword',
    '.odt':  'application/vnd.oasis.opendocument.text',
    '.rtf':  'application/rtf',
    '.txt':  'text/plain; charset=utf-8',
    '.md':   'text/plain; charset=utf-8',
    '.jpg':  'image/jpeg',  '.jpeg': 'image/jpeg',
    '.png':  'image/png',
    '.webp': 'image/webp',
    '.gif':  'image/gif',
    '.svg':  'image/svg+xml',
    '.ico':  'image/x-icon',
    '.css':  'text/css',
    '.js':   'application/javascript',
    '.woff2':'font/woff2',
    '.woff': 'font/woff',
    '.ttf':  'font/ttf',
    '.otf':  'font/otf',
}

# ─── INDEKSER (zaimportowany inline) ─────────────────────────────
try:
    from index_sprawy import scan_case_folder
except Exception:
    scan_case_folder = None

# ─── DOCX GENERATOR (zaimportowany inline) ───────────────────────
try:
    from docx_minimal import build_docx, html_to_blocks, md_to_blocks, build_komparycja_blocks, docx_to_html
except Exception as e:
    build_docx = None
    docx_to_html = None
    print(f'[OSTRZEŻENIE] docx_minimal nie załadowany: {e}')

# ─── MODUŁ SKANER + OCR ──────────────────────────────────────────
try:
    import skaner as skaner_mod
except Exception as e:
    skaner_mod = None
    print(f'[OSTRZEŻENIE] skaner nie załadowany: {e}')

# ─── MODUŁ STEROWANIA SKANEREM (WIA via PowerShell) ──────────────
try:
    import skaner_device as skaner_dev
except Exception as e:
    skaner_dev = None
    print(f'[OSTRZEŻENIE] skaner_device nie załadowany: {e}')

# ─── MODUŁ STEROWANIA SKANEREM (eSCL/AirScan REST — HP MFP) ───────
# Alternatywa dla WIA — daje wyniki identyczne z HP Smart. WIA driver HP MFP
# ignoruje shading calibration i zwraca szum sensora zamiast tekstu — eSCL nie ma
# tego problemu, używa wbudowanego pipeline'u skanera.
try:
    import skaner_escl as skaner_escl_mod
except Exception as e:
    skaner_escl_mod = None
    print(f'[OSTRZEŻENIE] skaner_escl nie załadowany: {e}')

# ─── MODUŁ LEX — biblioteka materiałów prawnych ───────────────────
try:
    import lex as lex_mod
    lex_mod.set_root(BASE)
except Exception as e:
    lex_mod = None
    print(f'[OSTRZEŻENIE] lex nie załadowany: {e}')

# ─── MODUŁ POCZTA — klient mailowy IMAP/SMTP ─────────────────────
try:
    import poczta as poczta_mod
    # Uruchom tła: skaner kolejki wysyłki + snooze wakeup
    try:
        poczta_mod.start_background_scanner()
        print('[OK] poczta: skaner tła uruchomiony (kolejka + snooze)')
    except Exception as _e:
        print(f'[OSTRZEŻENIE] poczta: skaner tła nie uruchomił się: {_e}')
except Exception as e:
    poczta_mod = None
    print(f'[OSTRZEŻENIE] poczta nie załadowana: {e}')

# ─── MODUŁ POCZTA PDF — eksport wiadomości/historii do PDF ───────
try:
    import poczta_pdf as poczta_pdf_mod
except Exception as e:
    poczta_pdf_mod = None
    print(f'[OSTRZEŻENIE] poczta_pdf nie załadowany: {e}')

# ─── MODUŁ BIBLIOTEKA — wzory pism + materiały pomocnicze (storage na dysku) ──
try:
    import biblioteka as biblioteka_mod
except Exception as e:
    biblioteka_mod = None
    print(f'[OSTRZEŻENIE] biblioteka nie załadowana: {e}')

# ─── MODUŁ KONWERTER LO — tryb wierny DOCX↔HTML↔PDF (LibreOffice) ──
try:
    import konwerter_lo as konwerter_lo_mod
except Exception as e:
    konwerter_lo_mod = None
    print(f'[OSTRZEŻENIE] konwerter_lo nie załadowany: {e}')

# ─── MODUŁ ARTEFAKTY — pliki Claude w katalogu sprawy ─────────────
try:
    import artefakty as artefakty_mod
    artefakty_mod.set_root(SPRAWY_DIR)
except Exception as e:
    artefakty_mod = None
    print(f'[OSTRZEŻENIE] artefakty nie załadowany: {e}')

# ─── MODUŁ PISMO SZABLON — eksport DOCX/PDF przez szablony pluginu ──
try:
    import pismo_szablon as pismo_szablon_mod
except Exception as e:
    pismo_szablon_mod = None
    print(f'[OSTRZEŻENIE] pismo_szablon nie załadowany: {e}')

# ─── MODUŁ BEZPIECZEŃSTWO — backupy, restore, Windows Hello, archive ──
try:
    import bezpieczenstwo as bezp_mod
except Exception as e:
    bezp_mod = None
    print(f'[OSTRZEŻENIE] bezpieczenstwo nie załadowany: {e}')

# ─── MODUŁ INTEGRALNOŚĆ — audyt spójności danych ──────────────────
try:
    import integralnosc as integ_mod
except Exception as e:
    integ_mod = None
    print(f'[OSTRZEŻENIE] integralnosc nie załadowany: {e}')

# ─── MODUŁ ENGINE CLIENT — most do silnika danaco-core-crs (MCP-1) ───
# DEPRECATED (K6): brak izolacji, drugi kontrakt zapisu, plugin i tak zdalny
# po MCP HTTPS. JEDEN KANAŁ SILNIKA = most plikowy (POST /api/inbox + GET
# /api/outbox-mcp). Modułu NIE usuwamy — kompatybilność wsteczna.
# 13-decyzje-serwer-hub.md §Engine client — kanał wycofany.
try:
    import engine_client as engine_mod
    if engine_mod.is_available():
        print(f'[ENGINE][DEPRECATED] Silnik in-process dostępny: {len(engine_mod.list_modules())} modułów w {engine_mod.ENGINE_DIR} — kanał WYCOFYWANY (K6), używaj /api/inbox + /api/outbox-mcp')
    else:
        print(f'[ENGINE][DEPRECATED] Silnik in-process niedostępny (brak {engine_mod.ENGINE_DIR}) — kanał WYCOFYWANY (K6)')
except Exception as e:
    engine_mod = None
    print('[ENGINE] Kanal in-process wylaczony (K6, DEPRECATED) — jedyny kanal silnika to most plikowy /api/inbox + /api/outbox-mcp')

# Jednorazowy znacznik, by ostrzeżenie deprecacji /api/engine/* trafiło do logu/audytu
# raz na proces (a nie przy każdym żądaniu) — sygnał operacyjny „ktoś jeszcze używa kanału B".
_ENGINE_DEPRECATION_LOGGED = {'flag': False}


def _engine_deprecation_warn(endpoint: str):
    """K6: oznacz wywołanie kanału in-process (Tor B) jako przestarzałe. Ostrzeżenie
    w logu (raz/proces) + wpis audytu (zawsze) — most plikowy jest jedynym kanałem
    docelowym. Nie blokuje wywołania (kompatybilność), tylko odradza."""
    if not _ENGINE_DEPRECATION_LOGGED['flag']:
        print(f'[ENGINE][DEPRECATED] {endpoint} — kanał in-process WYCOFYWANY (K6). '
              f'UI powinno używać POST /api/inbox + GET /api/outbox-mcp (most plikowy).')
        _ENGINE_DEPRECATION_LOGGED['flag'] = True
    try:
        _audit_log('engine_deprecated', f'{endpoint} | kanał in-process (K6) — użyj /api/inbox')
    except Exception:
        pass

# ─── MODUŁ SYNC-BACK — odbicie wyniku silnika in-process do vault.cases[] ───
try:
    import sync_back as sync_back_mod
except Exception as e:
    sync_back_mod = None
    print(f'[OSTRZEŻENIE] sync_back nie załadowany: {e}')


# ═══════════════════════════════════════════════════════════════════════════
# N7 — DANACO PULPIT: projekcja 17 sekcji vault 2.2 (MASTER §6.3, Dok.2 §7.1)
# ═══════════════════════════════════════════════════════════════════════════

# Kanon nazw 2.2 reużywamy z sync_back_mod — jedno źródło prawdy (K10);
# fallback = lokalna kopia awaryjna. 13-decyzje-serwer-hub.md §Pulpit.
_VAULT_2_2_SEKCJE_FALLBACK = (
    "ewidencja", "terminy", "chronologia", "akta", "briefing", "lex",
    "watki", "czat_historia", "notatki_operatora", "koszty", "dowody",
    "ryzyko", "prognoza_scenariusze", "ugoda", "gate_raport", "artefakty",
)
_POLA_SYNC_DO_SEKCJI_FALLBACK = {
    "terminy": "terminy", "kalendarium": "chronologia", "opis_pulpit": "ewidencja",
    "streszczenia": "akta", "dowody": "dowody", "ryzyka": "ryzyko",
    "scoring": "prognoza_scenariusze", "artefakty": "artefakty",
    "audyt_gate": "gate_raport", "bramy": "gate_raport",
    "armata_glowna": "briefing", "armata_zapasowa": "briefing",
    "synteza_strategiczna": "briefing", "subsumpcja_kotwice": "briefing",
    "kandydaci_armaty": "briefing", "warianty_pvp": "briefing",
    "kontrargumenty": "ryzyko", "linie_orzecznicze": "lex",
    "przepisy_bazowe": "lex", "orzecznictwo": "lex",
}
# Tryby pulpitu (MASTER §5 N7: {tryb:"pelny|delta|streszczenia_akt|terminy"}).
_PULPIT_TRYBY = ('pelny', 'delta', 'streszczenia_akt', 'terminy')
# Podzbiory sekcji per tryb wąski (delta/terminy/streszczenia_akt). 'pelny' = wszystkie 17.
_PULPIT_TRYB_SEKCJE = {
    'terminy': ('terminy', 'chronologia'),
    'streszczenia_akt': ('akta', 'ewidencja'),
    # 'delta' = sekcje, które zmieniają się najczęściej w toku etapu (briefing/ryzyko/
    # prognoza/ugoda/gate/artefakty/lex) + terminy. Pełny zestaw nadal pod 'pelny'.
    'delta': ('terminy', 'briefing', 'lex', 'ryzyko', 'prognoza_scenariusze',
              'ugoda', 'gate_raport', 'artefakty'),
}
# Placeholdery (Dok.2 §7.1 kolumna „Placeholder gdy wymaga_uzupelnienia:true").
_PULPIT_PLACEHOLDERY = {
    'ewidencja': 'Uzupełnij strony i WPS',
    'terminy': 'Brak zarejestrowanych terminów',
    'chronologia': 'Chronologia do uzupełnienia',
    'akta': 'Wczytaj akta',
    'briefing': 'Strategia w toku',
    'lex': 'Analiza prawna do uzupełnienia',
    'watki': 'Brak wątków wpadkowych',
    'czat_historia': 'Brak rozmów',
    'notatki_operatora': 'Brak notatek',
    'koszty': 'Kosztorys do uzupełnienia',
    'dowody': 'Mapa dowodowa do uzupełnienia',
    'ryzyko': 'Macierz ryzyk do uzupełnienia',
    'prognoza_scenariusze': 'Prognoza do uzupełnienia',
    'ugoda': 'Widełki ugodowe do uzupełnienia',
    'gate_raport': 'Brak raportu bramek',
    'artefakty': 'Brak pism',
}


def _pulpit_sekcje():
    return list(getattr(sync_back_mod, 'VAULT_2_2_SEKCJE', None) or _VAULT_2_2_SEKCJE_FALLBACK)


def _pulpit_mapa_pol():
    return dict(getattr(sync_back_mod, 'POLA_SYNC_DO_SEKCJI_2_2', None) or _POLA_SYNC_DO_SEKCJI_FALLBACK)


def _pulpit_pusta(wartosc) -> bool:
    """True = sekcja bez treści (→ wymaga_uzupelnienia / światło szare)."""
    return wartosc in (None, '', [], {}, ())


# ─── STEMPEL 2.2 PO STRONIE HUB ─────────────────────────────────────────────
# PO CO: append/merge dopisują dane, ale meta.sekcje_status przeliczał dotąd
# tylko reindex i sync-back — zapis w HUB zostawiał stan pozorny. Mapę
# sekcja→pola reużywamy z index_sprawy.py (brak dryfu K10).
# 13-decyzje-serwer-hub.md §Stempel 2.2 po stronie HUB.
try:
    from index_sprawy import SEKCJA_2_2_ZRODLA as SEKCJE_2_2_POLA_ZRODLOWE
    from index_sprawy import _ma_tresc as _stempel_ma_tresc
except Exception:
    # Kopia awaryjna — LUSTRO index_sprawy.SEKCJA_2_2_ZRODLA (kanon tam).
    SEKCJE_2_2_POLA_ZRODLOWE = {
        'ewidencja':           ('identyfikacja', 'klient_dane', 'sprawa_dane', 'opis_pulpit'),
        'terminy':             ('terminy',),
        'chronologia':         ('kalendarium', 'dziennik', 'timeline_as_proof', 'stan_faktyczny'),
        'akta':                ('dokumenty', 'karta_kompletnosc', 'streszczenia'),
        'briefing':            ('synteza_strategiczna', 'armata_glowna', 'armata_zapasowa',
                                'brief_pisma', 'subsumpcja_kotwice', 'kandydaci_armaty',
                                'warianty_pvp', 'strategia'),
        'lex':                 ('przepisy_bazowe', 'komentarze_lex', 'linie_orzecznicze',
                                'lex_trace', 'orzecznictwo'),
        'watki':               ('watki',),
        'czat_historia':       ('sesje_claude', 'czat_historia'),
        'notatki_operatora':   ('notatki_sprawy', 'notatki_operatora'),
        'koszty':              ('koszty_kalkulacja',),
        'dowody':              ('dowody', 'dowody_zabezpieczone'),
        'ryzyko':              ('ryzyka', 'ryzyka_koncowe', 'kontrargumenty', 'macierz_ryzyka'),
        'prognoza_scenariusze': ('prognoza_scenariusze', 'scoring', 'plan_dlugoterminowy'),
        'ugoda':               ('ugoda',),
        'gate_raport':         ('audyt_log', 'audyt_gate', 'bramy', 'gate_raport'),
        'artefakty':           ('artefakty', 'pisma', 'liczba_artefaktow'),
    }

    def _stempel_ma_tresc(wart):
        """Kopia awaryjna index_sprawy._ma_tresc — czy wartość niesie realną
        treść (pusty szkielet/scaffold {tytul:'',norma:''} ≠ treść)."""
        if wart in (None, '', [], {}, ()):
            return False
        if isinstance(wart, dict):
            return any(not (k.startswith('_') or k == 'status') and _stempel_ma_tresc(v)
                       for k, v in wart.items())
        if isinstance(wart, list):
            return any(_stempel_ma_tresc(x) for x in wart)
        if isinstance(wart, str):
            return wart.strip() not in ('', 'pending', '—', '— do uzupełnienia')
        return True


def stempel_2_2(case: dict, sekcja: str = None) -> list:
    """Przelicza case['meta']['sekcje_status'][sek]['wymaga_uzupelnienia']
    ze STANU FAKTYCZNEGO pól źródłowych — semantyka IDENTYCZNA z reindexem.
    sekcja=None → przelicz wszystkie sekcje kanonu.
    Zwraca listę sekcji, którym stempel ZMIENIŁ wartość — logi raportują wtedy
    tylko realne rozjazdy. 13-decyzje-serwer-hub.md §Stempel 2.2."""
    if not isinstance(case, dict):
        return []
    sekcje = [sekcja] if sekcja else list(SEKCJE_2_2_POLA_ZRODLOWE)
    meta = case.get('meta')
    if not isinstance(meta, dict):
        meta = {}
        case['meta'] = meta
    status = meta.get('sekcje_status')
    if not isinstance(status, dict):
        status = {}
        meta['sekcje_status'] = status
    zmienione = []
    for sek in sekcje:
        # .get(sek, (sek,)) — jak w index_sprawy: sekcja spoza mapy liczy się
        # z własnego klucza (tolerancja przyszłych sekcji bez wywrotki zapisu).
        zrodla = SEKCJE_2_2_POLA_ZRODLOWE.get(sek, (sek,))
        zasilona = any(_stempel_ma_tresc(case.get(p)) for p in zrodla)
        wpis = status.get(sek)
        if not isinstance(wpis, dict):
            wpis = {}
            status[sek] = wpis
        nowa = not zasilona
        if wpis.get('wymaga_uzupelnienia') != nowa:
            zmienione.append(sek)
        wpis['wymaga_uzupelnienia'] = nowa
    return zmienione


def _sekcje_dla_pola(pole: str) -> set:
    """Które sekcje 2.2 zasila dane pole rekordu? (odwrócenie mapy źródeł
    + pole będące sekcją wprost). PO CO: handlery append/merge stemplują
    tylko sekcje faktycznie dotknięte zapisem — nie nadpisują hurtem
    stempli położonych przez reindex/sync-back w pozostałych sekcjach."""
    sekcje = {s for s, pola in SEKCJE_2_2_POLA_ZRODLOWE.items() if pole in pola}
    if pole in SEKCJE_2_2_POLA_ZRODLOWE:
        sekcje.add(pole)
    return sekcje


def _pulpit_status_sekcji(case: dict, sekcja: str, mapa: dict) -> bool:
    """Zwraca wymaga_uzupelnienia dla jednej sekcji 2.2.
    Priorytet: (1) meta.sekcje_status[sekcja].wymaga_uzupelnienia zapisane przez
    stempel_2_2 — autorytatywne; (2) gdy brak statusu (stary schemat
    10-sekcyjny) — wyliczenie z pól źródłowych.
    13-decyzje-serwer-hub.md §Stempel 2.2 po stronie HUB.
    """
    meta = case.get('meta') if isinstance(case.get('meta'), dict) else {}
    status = meta.get('sekcje_status') if isinstance(meta.get('sekcje_status'), dict) else {}
    wpis = status.get(sekcja)
    if isinstance(wpis, dict) and 'wymaga_uzupelnienia' in wpis:
        return bool(wpis['wymaga_uzupelnienia'])
    # Fallback wyliczeniowy (tolerancja starego schematu)
    if not _pulpit_pusta(case.get(sekcja)):
        return False
    for pole, sek in mapa.items():
        if sek == sekcja and not _pulpit_pusta(case.get(pole)):
            return False
    return True


def _pulpit_swiatlo_terminy(case: dict) -> str:
    """Sygnał świateł dla sekcji 'terminy' (Dok.2 §6.2/§7.1 🔴🟡🟢).
    Bierze najgorsze (najmniejsze dni_pozostalo) światło spośród terminów;
    'szary' gdy brak terminów. Czyta pola 'swiatlo'/'dni_pozostalo' z terminu."""
    terminy = case.get('terminy')
    if not isinstance(terminy, list) or not terminy:
        return 'szary'
    porzadek = {'czerwony': 0, 'red': 0, 'zolty': 1, 'żółty': 1, 'yellow': 1,
                'zielony': 2, 'green': 2}
    najgorsze = 'zielony'
    rank = 2
    for t in terminy:
        if not isinstance(t, dict):
            continue
        s = str(t.get('swiatlo') or '').lower()
        if s in porzadek and porzadek[s] < rank:
            rank = porzadek[s]; najgorsze = s
    return {0: 'czerwony', 1: 'zolty', 2: 'zielony'}.get(rank, 'szary')


def _pulpit_projekcja(case: dict, tryb: str = 'pelny') -> dict:
    """Buduje projekcję 17 sekcji vault 2.2 dla jednej sprawy (N7).
    Zwraca {meta, tryb, sekcje:{<sekcja>:{wymaga_uzupelnienia, placeholder?, swiatlo?,
    dane}}} — UI renderuje wprost. Placeholder (Dok.2 §7.3) gdy wymaga_uzupelnienia.
    NIE mutuje vaulta (czysty odczyt → R-4 nie dotyczy trybu pasywnego)."""
    sekcje_all = _pulpit_sekcje()
    if tryb in _PULPIT_TRYB_SEKCJE:
        sekcje = [s for s in sekcje_all if s in set(_PULPIT_TRYB_SEKCJE[tryb])]
    else:
        sekcje = sekcje_all
    mapa = _pulpit_mapa_pol()
    meta = case.get('meta') if isinstance(case.get('meta'), dict) else {}
    out_sekcje = {}
    for sekcja in sekcje:
        wymaga = _pulpit_status_sekcji(case, sekcja, mapa)
        dane = case.get(sekcja)
        # Projekcja płaska: gdy klucz sekcji pusty, ale są pola płaskie POLA_SYNC
        # zmapowane na sekcję — dołączamy je jako 'zrodla_plaskie' (kompatybilność
        # ze schematem 10-sekcyjnym; UI woli klucz sekcji, ale ma czym renderować).
        zrodla = {}
        if _pulpit_pusta(dane):
            for pole, sek in mapa.items():
                if sek == sekcja and not _pulpit_pusta(case.get(pole)):
                    zrodla[pole] = case.get(pole)
        wpis = {'wymaga_uzupelnienia': wymaga,
                'dane': dane if not _pulpit_pusta(dane) else (zrodla or None)}
        if zrodla:
            wpis['zrodla_plaskie'] = list(zrodla.keys())
        if wymaga:
            wpis['placeholder'] = _PULPIT_PLACEHOLDERY.get(sekcja, 'Do uzupełnienia')
        if sekcja == 'terminy':
            wpis['swiatlo'] = _pulpit_swiatlo_terminy(case)
        out_sekcje[sekcja] = wpis
    return {
        'sygnatura': case.get('sygnatura') or case.get('id') or '',
        'folder': case.get('folder') or case.get('id') or '',
        'tryb': tryb,
        'api_version': case.get('api_version') or getattr(sync_back_mod, 'VAULT_API_VERSION', '4'),
        'schema_wersja': (meta.get('schema_wersja')
                          or getattr(sync_back_mod, 'VAULT_SCHEMA_WERSJA', '2.2')),
        'meta': {
            'etap_biezacy': meta.get('etap_biezacy') or case.get('etap') or '',
            'stan': meta.get('stan') or case.get('stan') or '',
            'wersja': meta.get('wersja'),
            'data_ostatniego_syncu': meta.get('data_ostatniego_syncu')
                                     or case.get('zaktualizowano') or '',
        },
        'sekcje': out_sekcje,
    }


# ═══════════════════════════════════════════════════════════════════════════
# N8 — DANACO CHAT: szyna SSE + mapowanie typów A–D na presety mostu
# ═══════════════════════════════════════════════════════════════════════════

# Kolejka na klienta (user_id); publish() rozsyła do wszystkich jego kolejek.
# 13-decyzje-serwer-hub.md §Czat — szyna SSE.
_SSE_KEEPALIVE_S = float(os.environ.get('DANACO_SSE_KEEPALIVE_S', '20'))
_sse_lock = threading.Lock()
_sse_klienci = {}   # user_id -> list[queue.Queue]


def _sse_subskrybuj(user_id: str) -> queue.Queue:
    q = queue.Queue(maxsize=200)
    with _sse_lock:
        _sse_klienci.setdefault(user_id, []).append(q)
    return q


def _sse_odsubskrybuj(user_id: str, q: queue.Queue):
    with _sse_lock:
        lst = _sse_klienci.get(user_id)
        if lst and q in lst:
            lst.remove(q)
            if not lst:
                _sse_klienci.pop(user_id, None)


def _sse_publish(user_id: str, event: str, data: dict):
    """Rozsyła zdarzenie SSE do wszystkich strumieni danego operatora.
    Best-effort: pełna kolejka klienta (wolny odbiorca) → pomijamy go bez wywracania
    nadawcy. user_id='*' = broadcast do wszystkich (np. wskaźnik postępu pipeline)."""
    paczka = (event, json.dumps(data, ensure_ascii=False))
    with _sse_lock:
        cele = []
        if user_id == '*':
            for lst in _sse_klienci.values():
                cele.extend(lst)
        else:
            cele.extend(_sse_klienci.get(user_id, []))
    for q in cele:
        try:
            q.put_nowait(paczka)
        except queue.Full:
            pass


# Mapowanie typów czatu A–D → preset mostu (kanał plikowy _mcp_inbox). Typ E
# (reanaliza zakresowa) celowo POMINIĘTY — to M2.
# Tabela typów: 13-decyzje-serwer-hub.md §Czat — szyna SSE i mapowanie typów.
_CZAT_TYP_PRESET = {
    'A': 'stan_sprawy', 'zapytanie': 'stan_sprawy',
    'B': 'metadane', 'korekta_danych': 'metadane',
    'C': 'dokument', 'korekta_artefaktu': 'dokument',
    'D': 'etap', 'zlecenie_etapu': 'etap',
}

# ═══════════════════════════════════════════════════════════════════════════
# N8 TYP E — REANALIZA ZAKRESOWA (C-3): GUARD_SEKCJI + osobny licznik ZAWRÓĆ
# ═══════════════════════════════════════════════════════════════════════════

# Sekcje chronione są nietykalne; licznik ZAWRÓĆ jest OSOBNY (inaczej trzecia
# korekta dałaby fałszywą eskalację). 13-decyzje-serwer-hub.md §Reanaliza.

# Mapa zakresów (scope → komponenty danaco-*). 'strategia' to kanon z C-3.
_CZAT_REANALIZA_PRESET = 'czat_reanalizuj'
_CZAT_REANALIZA_ZAKRESY = {
    'strategia': ['danaco-contra', 'danaco-trigger', 'danaco-sedzia'],
    'lex':       ['danaco-lex', 'danaco-orzecznictwo', 'danaco-ratio'],
    'ryzyko':    ['danaco-contra', 'danaco-zarzuty'],
    'ugoda':     ['danaco-ugoda', 'danaco-prognoza'],
    'prognoza':  ['danaco-prognoza', 'danaco-ratio'],
}
# GUARD_SEKCJI — sekcje, do których reanaliza NIE MOŻE pisać (C-3 sekcje_chronione).
_CZAT_REANALIZA_SEKCJE_CHRONIONE = ('terminy', 'ewidencja', 'akta', 'meta')
# Sekcje pisalne w reanalizie (C-3 sekcje_pisalne) — strategia dotyka briefing/ryzyko.
_CZAT_REANALIZA_SEKCJE_PISALNE = ('briefing', 'ryzyko', 'prognoza_scenariusze', 'ugoda', 'lex')

# Osobny licznik ZAWRÓĆ dla reanalizy (per sprawa, NIE współdzielony z pipeline).
# Trzymany w pamięci procesu HUB — most/silnik prowadzi własny pipeline-owy licznik
# w vault; ten chroni operatora przed fałszywą eskalacją UI „3× ZAWRÓĆ" przy
# kolejnych korektach Typ E. Próg z env (domyślnie 3, jak kanon C-3 1/3..3/3).
_CZAT_REANALIZA_ZAWROC_PROG = int(os.environ.get('DANACO_REANALIZA_ZAWROC_PROG', '3'))
_czat_reanaliza_zawroc = {}       # case_folder -> int (liczba reanaliz Typ E)
_czat_reanaliza_lock = threading.Lock()


def _czat_reanaliza_zawroc_inkrementuj(case_folder: str) -> dict:
    """Zwiększa OSOBNY licznik ZAWRÓĆ reanalizy dla sprawy i zwraca stan.
    {licznik, prog, eskalacja:bool}. eskalacja=True gdy licznik osiągnął próg
    (UI może pokazać ostrzeżenie „3× ZAWRÓĆ — rozważ pełny restart"), ale HUB
    NIE blokuje — to sygnał, nie twardy STOP (kanon: osobny od pipeline)."""
    with _czat_reanaliza_lock:
        n = _czat_reanaliza_zawroc.get(case_folder, 0) + 1
        _czat_reanaliza_zawroc[case_folder] = n
    return {'licznik': n, 'prog': _CZAT_REANALIZA_ZAWROC_PROG,
            'eskalacja': n >= _CZAT_REANALIZA_ZAWROC_PROG}


def _czat_reanaliza_zawroc_stan(case_folder: str) -> dict:
    with _czat_reanaliza_lock:
        n = _czat_reanaliza_zawroc.get(case_folder, 0)
    return {'licznik': n, 'prog': _CZAT_REANALIZA_ZAWROC_PROG,
            'eskalacja': n >= _CZAT_REANALIZA_ZAWROC_PROG}


# ═══════════════════════════════════════════════════════════════════════════
# N5 — DANACO WOKANDA: projekcja portfelowa (MASTER §5 N5, Dok.2 §6.4)
# ═══════════════════════════════════════════════════════════════════════════

# Czysty ODCZYT vaulta (R-4: tryb pasywny). NP-1 stagnacja: brak nadchodzącego
# terminu + brak czynności > prog dni. 13-decyzje-serwer-hub.md §Wokanda.
NP1_STAGNACJA_PROG_DNI = int(os.environ.get('DANACO_STAGNACJA_PROG_DNI', '30'))


def _wokanda_parse_data(s):
    """ISO 'YYYY-MM-DD'[...] → date | None (tolerancyjnie, jak reszta HUB)."""
    if not s:
        return None
    try:
        return datetime.fromisoformat(str(s)[:19]).date()
    except Exception:
        try:
            return datetime.fromisoformat(str(s)[:10]).date()
        except Exception:
            return None


def _wokanda_swiatlo_dni(dni):
    """Mapowanie dni_pozostalo → światło (Dok.2 §6.1): ≤3 czerwony, ≤7 zolty,
    >7 zielony; None → szary (brak terminu / wymaga_uzupelnienia)."""
    if dni is None:
        return 'szary'
    if dni <= 3:
        return 'czerwony'
    if dni <= 7:
        return 'zolty'
    return 'zielony'


def _wokanda_najblizszy_termin(case: dict, today):
    """Najbliższy NADCHODZĄCY termin sprawy → (dni_pozostalo, termin_dict) lub
    (None, None). Czyta vault.terminy[] (pole 'data' ISO, jak terminy_skanuj/N2).
    Bierze najmniejsze nieujemne delta; jeśli wszystkie minęły → najmniej spóźniony
    (delta ujemna) traktujemy jako 'przeterminowany' i też zwracamy (czerwony)."""
    terminy = case.get('terminy')
    if not isinstance(terminy, list):
        return None, None
    najblizszy = None
    najdni = None
    for t in terminy:
        if not isinstance(t, dict):
            continue
        d = _wokanda_parse_data(t.get('data') or t.get('data_uplywu') or t.get('data_uplywu_iso'))
        if d is None:
            continue
        delta = (d - today).days
        # Preferuj najbliższy nadchodzący; jeśli brak nadchodzących, zachowaj
        # najmniej spóźniony (największe delta ujemne) jako sygnał czerwony.
        if najdni is None:
            najdni = delta; najblizszy = t
        elif delta >= 0 and (najdni < 0 or delta < najdni):
            najdni = delta; najblizszy = t
        elif delta < 0 and najdni < 0 and delta > najdni:
            najdni = delta; najblizszy = t
    return najdni, najblizszy


def _wokanda_stagnacja(case: dict, today, ma_nadchodzacy_termin: bool, prog: int):
    """NP-1: sprawa stagnuje, gdy NIE ma nadchodzącego terminu i ostatnia czynność
    była > prog dni temu. Zwraca {stagnuje:bool, dni:int|None}. 'dni' = ile dni bez
    ruchu (od ostatnia_czynnosc / meta.data_ostatniego_syncu / zaktualizowano)."""
    if ma_nadchodzacy_termin:
        return {'stagnuje': False, 'dni': None}
    meta = case.get('meta') if isinstance(case.get('meta'), dict) else {}
    zrodlo = (case.get('ostatnia_czynnosc') or meta.get('data_ostatniego_syncu')
              or case.get('zaktualizowano') or '')
    d = _wokanda_parse_data(zrodlo)
    if d is None:
        # Brak znacznika czynności i brak terminu → traktujemy jako nieokreślone,
        # NIE oznaczamy fałszywej stagnacji (mogłaby zaśmiecić portfel).
        return {'stagnuje': False, 'dni': None}
    dni = (today - d).days
    return {'stagnuje': dni > prog, 'dni': dni}


def _wokanda_projekcja_sprawy(case: dict, today, prog: int) -> dict:
    """Jeden wiersz wokandy (Dok.2 §6.4): sygnatura, strony, etap, najbliższy termin,
    sygnał (światło), stagnacja. NIE mutuje vaulta (R-4: tryb pasywny)."""
    meta = case.get('meta') if isinstance(case.get('meta'), dict) else {}
    najdni, termin = _wokanda_najblizszy_termin(case, today)
    ma_termin = najdni is not None and najdni >= 0
    swiatlo = _wokanda_swiatlo_dni(najdni)
    stag = _wokanda_stagnacja(case, today, ma_termin, prog)
    return {
        'id': case.get('id') or case.get('folder') or '',
        'folder': case.get('folder') or case.get('id') or '',
        'sygnatura': case.get('sygnatura') or '—',
        'strony': (case.get('klient') or case.get('strony')
                   or meta.get('strony') or '—'),
        'etap': (meta.get('etap_biezacy') or case.get('etap') or '—'),
        'stan': (meta.get('stan') or case.get('stan') or ''),
        'najblizszy_termin': ({
            'data': (termin.get('data') if isinstance(termin, dict) else None),
            'opis': (termin.get('opis') if isinstance(termin, dict) else None),
            'dni_pozostalo': najdni,
        } if termin is not None else None),
        'dni_pozostalo': najdni,
        'swiatlo': swiatlo,
        'stagnacja': stag,
    }


def _wokanda_sort_key(wiersz: dict):
    """Sortuj po dni_pozostalo rosnąco; sprawy bez terminu (None) na koniec.
    (None → +inf, by terminy najpilniejsze były na górze — Dok.2 sortuj: dni_pozostalo ▴)."""
    dni = wiersz.get('dni_pozostalo')
    return (1, 0) if dni is None else (0, dni)


# ─── INBOX / OUTBOX — most JSON HUB ↔ Claude/silnik (MCP-2) ──────
# Lokalizacja: w SPRAWY_DIR/_outbox/ i SPRAWY_DIR/_inbox/ (lub fallback do BASE)
INBOX_VAULT_DIR = SPRAWY_DIR / '_inbox'
OUTBOX_VAULT_DIR = SPRAWY_DIR / '_outbox'

try:
    INBOX_VAULT_DIR.mkdir(parents=True, exist_ok=True)
    OUTBOX_VAULT_DIR.mkdir(parents=True, exist_ok=True)
except Exception as _e:
    print(f'[OSTRZEŻENIE] Nie udało się utworzyć _inbox/_outbox w {SPRAWY_DIR}: {_e}')


def _ob_create_request(case_folder: str, tool: str, params: dict) -> dict:
    """Zapisuje zlecenie do vault/_outbox/ — audit trail każdego wywołania silnika.
    Returns dict z meta (id, path)."""
    try:
        import secrets
        rid = f'OB-{datetime.now().strftime("%Y%m%d-%H%M%S")}-{secrets.token_hex(3)}'
        rec = {
            'id': rid,
            'case_folder': case_folder,
            'tool': tool,
            'params': params,
            'kind': 'engine_call',
            'created_at': datetime.now().isoformat(),
            'status': 'processing',
        }
        fp = OUTBOX_VAULT_DIR / f'{rid}.json'
        fp.write_text(json.dumps(rec, ensure_ascii=False, indent=2), encoding='utf-8')
        return {'id': rid, 'path': str(fp)}
    except Exception as e:
        print(f'[_ob_create_request] {e}')
        return {}


def _ob_save_response(case_folder: str, tool: str, result: dict):
    """Aktualizuje ostatnie zlecenie dla tej pary case+tool z wynikiem."""
    try:
        # Znajdź NAJNOWSZY plik OB-* dla tego case+tool który ma status=processing
        candidates = sorted(OUTBOX_VAULT_DIR.glob('OB-*.json'),
                            key=lambda p: p.stat().st_mtime, reverse=True)
        for fp in candidates[:10]:  # sprawdzaj 10 najnowszych
            try:
                rec = json.loads(fp.read_text(encoding='utf-8'))
                if rec.get('case_folder') == case_folder and rec.get('tool') == tool \
                   and rec.get('status') == 'processing':
                    rec['status'] = result.get('status', 'done')
                    rec['result'] = result
                    rec['completed_at'] = datetime.now().isoformat()
                    fp.write_text(json.dumps(rec, ensure_ascii=False, indent=2), encoding='utf-8')
                    return
            except Exception:
                continue
        # Jeśli nie znaleziono pasującego processing — utwórz nowy „standalone result"
        import secrets
        rid = f'OB-RES-{datetime.now().strftime("%Y%m%d-%H%M%S")}-{secrets.token_hex(3)}'
        rec = {
            'id': rid,
            'case_folder': case_folder,
            'tool': tool,
            'kind': 'engine_result',
            'status': result.get('status', 'done'),
            'result': result,
            'completed_at': datetime.now().isoformat(),
        }
        fp = OUTBOX_VAULT_DIR / f'{rid}.json'
        fp.write_text(json.dumps(rec, ensure_ascii=False, indent=2), encoding='utf-8')
    except Exception as e:
        print(f'[_ob_save_response] {e}')


# ─── SESJE AUTORYZACJI (Windows Hello) — trwałe (przetrwanie restartu) ────
# Format: {session_token: {'verified_at_iso': ..., 'expires_iso': ...}}
# Plik POZA repo git (katalog hub/). Logika weryfikacji/TTL/lock BEZ ZMIAN —
# dodane tylko ładowanie przy starcie i atomowy zapis po mutacji.
# 13-decyzje-serwer-hub.md §Sesje autoryzacji.
import secrets as _secrets
import threading as _threading

# Ścieżka pliku stanu sesji — konfigurowalna; domyślnie w danych Huba (data/hub),
# bo katalog wydania (current/…) jest tylko do odczytu. Prawa pliku 600 (tylko właściciel).
AUTH_SESJE_PLIK = Path(os.environ.get('DANACO_AUTH_SESJE_PLIK', '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/.auth-sesje.json'))
AUTH_LOCK = _threading.Lock()
# TTL sesji (min) — auto-lock po bezczynności. Nowy env DANACO_AUTH_TTL_MIN ma
# pierwszeństwo; zgodność wstecz z DANACO_SESSION_TTL_MIN; domyślnie 480 = 8 h.
AUTH_SESSION_TTL_MIN = int(os.environ.get('DANACO_AUTH_TTL_MIN')
                           or os.environ.get('DANACO_SESSION_TTL_MIN')
                           or '480')

# Throttling zapisu przy sliding-refresh (poprawność zachowana: starszy expires_iso
# nadal jest ważny, więc pominięcie części zapisów odświeżenia nie szkodzi).
_AUTH_PERSIST_THROTTLE_S = 30.0
_auth_last_persist = 0.0


def _auth_load_sessions():
    """Wczytuje sesje z pliku trwałości przy starcie, ODRZUCAJĄC wpisy wygasłe.
    Odporne na brak/uszkodzenie/niepełność pliku → zwraca pusty słownik (nie crash)."""
    try:
        if not AUTH_SESJE_PLIK.exists():
            return {}
        with open(AUTH_SESJE_PLIK, 'r', encoding='utf-8') as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return {}
        now = datetime.now()
        out = {}
        for token, sess in data.items():
            try:
                if not isinstance(sess, dict) or 'expires_iso' not in sess:
                    continue
                if now > datetime.fromisoformat(sess['expires_iso']):
                    continue  # wygasła — pomiń
                out[token] = sess
            except Exception:
                continue  # uszkodzony pojedynczy wpis — pomiń, nie przerywaj
        return out
    except Exception as e:
        print(f'[_auth_load_sessions] pominięto uszkodzony/nieczytelny plik sesji: {type(e).__name__}: {e}')
        return {}


def _auth_save_sessions_locked():
    """Atomowy zapis AUTH_SESSIONS do pliku trwałości (tmp + os.replace, prawa 600).
    UWAGA: wołać przy TRZYMANYM AUTH_LOCK — funkcja NIE pobiera locka (unika
    zakleszczenia z threading.Lock, który nie jest reentrantny). Błąd zapisu nie
    przerywa działania auth (best-effort — stan w pamięci pozostaje źródłem prawdy)."""
    global _auth_last_persist
    try:
        snapshot = dict(AUTH_SESSIONS)
        tmp = f'{AUTH_SESJE_PLIK}.tmp.{os.getpid()}'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(snapshot, f, ensure_ascii=False)
        os.chmod(tmp, 0o600)
        os.replace(tmp, str(AUTH_SESJE_PLIK))
        try:
            os.chmod(str(AUTH_SESJE_PLIK), 0o600)
        except Exception:
            pass
        _auth_last_persist = time.monotonic()
    except Exception as e:
        print(f'[_auth_save_sessions] błąd zapisu pliku sesji: {type(e).__name__}: {e}')


# Inicjalizacja AUTH_SESSIONS: wczytaj z dysku (odrzucając wygasłe) → przetrwanie restartu.
AUTH_SESSIONS = _auth_load_sessions()


def _auth_create_session():
    """Tworzy nowy token sesji autoryzacji (po pomyślnym Hello)."""
    token = _secrets.token_urlsafe(32)
    now = datetime.now()
    with AUTH_LOCK:
        AUTH_SESSIONS[token] = {
            'verified_at_iso': now.isoformat(),
            'expires_iso': (now + timedelta(minutes=AUTH_SESSION_TTL_MIN)).isoformat(),
        }
        _auth_save_sessions_locked()   # nowa sesja — zapis natychmiastowy
    return token


def _auth_check_session(token):
    """Sprawdza czy token jest ważny + przedłuża TTL przy aktywności."""
    if not token:
        return False
    with AUTH_LOCK:
        sess = AUTH_SESSIONS.get(token)
        if not sess:
            return False
        try:
            expires = datetime.fromisoformat(sess['expires_iso'])
            if datetime.now() > expires:
                # Wygasła — usuń
                del AUTH_SESSIONS[token]
                _auth_save_sessions_locked()   # usunięcie — zapis natychmiastowy
                return False
            # Przedłuż TTL — sliding expiration
            sess['expires_iso'] = (datetime.now() + timedelta(minutes=AUTH_SESSION_TTL_MIN)).isoformat()
            # Zapis odświeżenia z throttlingiem (poprawność: starszy expires też ważny).
            if time.monotonic() - _auth_last_persist >= _AUTH_PERSIST_THROTTLE_S:
                _auth_save_sessions_locked()
        except Exception:
            return False
    return True


def _auth_revoke(token):
    if not token:
        return
    with AUTH_LOCK:
        if AUTH_SESSIONS.pop(token, None) is not None:
            _auth_save_sessions_locked()   # lock/usunięcie — zapis natychmiastowy


# Importy z datetime używane w funkcjach sesji
from datetime import timedelta


# ─── BRAMKA LOGOWANIA UI (wdrożenie chmurowe) — hasło argon2 + cookie sesji ──
# FAIL-CLOSED: brak/niezdefiniowany DANACO_REQUIRE_LOGIN = bramka WŁĄCZONA.
# Opt-out tylko lokalnie, jawną wartością falsy.
# 13-decyzje-serwer-hub.md §Bramka logowania UI.
DANACO_REQUIRE_LOGIN = os.environ.get('DANACO_REQUIRE_LOGIN', '1').lower() not in ('0', 'false', 'no', 'off')
DANACO_OPERATOR_PASSWORD_HASH = os.environ.get('DANACO_OPERATOR_PASSWORD_HASH', '')
DANACO_ARGON2_PEPPER = os.environ.get('DANACO_ARGON2_PEPPER', '')
DANACO_COOKIE_SECURE = os.environ.get('DANACO_COOKIE_SECURE', '1').lower() in ('1', 'true', 'yes', 'on')
# Token serwisowy dla wewnętrznego ruchu (connector MCP → HUB po localhost). Omija bramkę UI.
# Caddy z zewnątrz NIE przepuści nagłówka X-Danaco-Service (czyścimy go w Caddyfile).
DANACO_SERVICE_TOKEN = os.environ.get('DANACO_SERVICE_TOKEN', '')
SESS_COOKIE = 'danaco_sess'
try:
    from argon2 import PasswordHasher as _ArgonPH
    from argon2.exceptions import VerifyMismatchError as _ArgonMismatch
    _ARGON = _ArgonPH()
except Exception:
    _ARGON = None
    _ArgonMismatch = Exception

# Ścieżki dostępne BEZ logowania (sama strona logowania + jej API + health + passkey).
# UWAGA: /api/auth/login-pin to DEDYKOWANE logowanie PIN-em (rate-limit jak pin/verify);
# pin/set i pin/usun celowo pozostają ZA bramką.
# LIMIT PRÓB LOGOWANIA (15.09.2026, audyt przed uruchomieniem): logowanie hasłem
# nie miało żadnego limitu. Licznik nieudanych prób per adres klienta
# (za Caddy — pierwszy X-Forwarded-For, który Caddy ustawia sam), w pamięci
# procesu: LOGOWANIE_LIMIT prób w oknie LOGOWANIE_OKNO_S → blokada adresu na
# LOGOWANIE_BLOKADA_S. Udane logowanie zeruje licznik adresu.
import threading as _threading_logowanie
LOGOWANIE_LIMIT = int(os.environ.get('DANACO_LOGOWANIE_LIMIT', '5'))
LOGOWANIE_OKNO_S = int(os.environ.get('DANACO_LOGOWANIE_OKNO_S', '900'))
LOGOWANIE_BLOKADA_S = int(os.environ.get('DANACO_LOGOWANIE_BLOKADA_S', '900'))
_LOGOWANIE_PROBY: dict = {}
_logowanie_blokada = _threading_logowanie.Lock()


def _klient_adres(handler) -> str:
    adres = (handler.client_address or ('?',))[0]
    if adres in ('127.0.0.1', '::1'):
        xff = (handler.headers.get('X-Forwarded-For') or '').split(',')[0].strip()
        if xff:
            return xff[:64]
    return str(adres)[:64]


def _logowanie_zablokowane(adres: str) -> int:
    """Sekundy do końca blokady adresu (0 = wolno próbować)."""
    teraz = time.time()
    with _logowanie_blokada:
        wpis = _LOGOWANIE_PROBY.get(adres)
        if not wpis:
            return 0
        if wpis.get('do', 0) > teraz:
            return int(wpis['do'] - teraz) + 1
        return 0


def _logowanie_niepowodzenie(adres: str) -> None:
    teraz = time.time()
    with _logowanie_blokada:
        if len(_LOGOWANIE_PROBY) > 5000:
            for k in [k for k, v in _LOGOWANIE_PROBY.items() if v.get('do', 0) < teraz and teraz - v.get('od', 0) > LOGOWANIE_OKNO_S]:
                _LOGOWANIE_PROBY.pop(k, None)
        wpis = _LOGOWANIE_PROBY.setdefault(adres, {'od': teraz, 'n': 0, 'do': 0})
        if teraz - wpis['od'] > LOGOWANIE_OKNO_S:
            wpis.update({'od': teraz, 'n': 0})
        wpis['n'] += 1
        if wpis['n'] >= LOGOWANIE_LIMIT:
            wpis['do'] = teraz + LOGOWANIE_BLOKADA_S
            wpis.update({'od': teraz, 'n': 0})


def _logowanie_sukces(adres: str) -> None:
    with _logowanie_blokada:
        _LOGOWANIE_PROBY.pop(adres, None)


_PUBLIC_EXACT = {'/login', '/api/auth/login-haslo', '/api/auth/login-pin',
                 '/api/auth/pierwsze-haslo', '/api/auth/pierwsze-status',
                 '/api/health', '/api/auth/status',
                 '/api/auth/webauthn/auth/begin', '/api/auth/webauthn/auth/complete',
                 '/api/auth/webauthn/status', '/api/auth/hello'}


# ═══════════════════════════════════════════════════════════════════════════
# WARSTWA TABLICY TRAS — tylko dla NOWYCH endpointów (Dok.2 §3.2 routing tablicowy)
# ═══════════════════════════════════════════════════════════════════════════

# Istniejącego if-chain NIE przepisujemy; w tablicy _guard jest DOMYŚLNIE
# WYMAGANY — brak wpisu = brak trasy, nie da się zapomnieć bramki.
# 13-decyzje-serwer-hub.md §Tablica tras.
_ROUTES_NOWE = (
    # N7 — Danaco Pulpit (projekcja 17 sekcji vault 2.2)
    {'metoda': 'GET',  'wzorzec': r'^/api/pulpit$',                 'handler': '_serve_pulpit',      'wymaga_auth': True},
    # N5 — Danaco Wokanda (projekcja portfelowa: dni_pozostalo/swiatlo/stagnacja)
    {'metoda': 'GET',  'wzorzec': r'^/api/wokanda$',                'handler': '_serve_wokanda',     'wymaga_auth': True},
    # N8 — Danaco Chat (SSE strumień + wiadomość operatora A–D)
    {'metoda': 'GET',  'wzorzec': r'^/czat/stream/([A-Za-z0-9_\-.]+)$', 'handler': '_serve_czat_stream', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat$',                   'handler': '_handle_czat',       'wymaga_auth': True},
    # N8 Typ E — reanaliza zakresowa (C-3: GUARD_SEKCJI + osobny licznik ZAWRÓĆ)
    {'metoda': 'POST', 'wzorzec': r'^/api/czat/reanalizuj$',        'handler': '_handle_czat_reanalizuj', 'wymaga_auth': True},
    # N9 — Czat na żywo (belka boczna + dymek awatara): bezpośrednie,
    # synchroniczne wywołanie Claude Code (hub_czat.py), NIE kanał mostu —
    # odpowiedź w sekundach, kontynuacja rozmowy przez sesję CLI (--resume).
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-live/status$',       'handler': '_serve_czat_live_status', 'wymaga_auth': True},
    # ETAP 7 — podgląd pamięci modeli (system + sprawa); toleruje brak katalogów
    {'metoda': 'GET',  'wzorzec': r'^/api/pamiec/system$',           'handler': '_serve_pamiec_system',    'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/pamiec/sprawa/([^/]+)$',   'handler': '_serve_pamiec_sprawa',    'wymaga_auth': True},
    # ETAP 8 — panel administracyjny (Ustawienia → Administracja Danaco)
    {'metoda': 'GET',  'wzorzec': r'^/api/admin/instrukcje$',        'handler': '_serve_admin_instrukcje', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/admin/instrukcje/([a-z0-9-]+)$', 'handler': '_handle_admin_instrukcja_zapis', 'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/admin/parametry$',         'handler': '_serve_admin_parametry',  'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/admin/parametry$',         'handler': '_handle_admin_parametry', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/admin/pamiec/usun$',       'handler': '_handle_admin_pamiec_usun', 'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/admin/dziennik$',          'handler': '_serve_admin_dziennik',   'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-live$',              'handler': '_handle_czat_live',       'wymaga_auth': True},
    # CZAT v2 — STOP biegu, załączniki, lista skilli (adaptery → hub_czat)
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-live/podglad/([A-Za-z0-9_\-.]+)$', 'handler': '_serve_czat_live_podglad', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-live/stop$',         'handler': '_handle_czat_live_stop',  'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-live/pauza$',        'handler': '_handle_czat_live_pauza', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-live/wznow$',        'handler': '_handle_czat_live_wznow', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-live/plik$',         'handler': '_handle_czat_live_plik',  'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-live/skille$',       'handler': '_serve_czat_live_skille', 'wymaga_auth': True},
    # SYNCHRONIZACJA ROZMÓW między urządzeniami (hub_czat_rozmowy)
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-live/rozmowy$',      'handler': '_serve_czat_live_rozmowy', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-live/rozmowy$',      'handler': '_handle_czat_live_rozmowy', 'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-live/pobierz$',      'handler': '_serve_czat_live_pobierz', 'wymaga_auth': True},
    # MOST czat→silnik — handoff Harveya do pełnej procedury
    # w silniku (obserwator, skill most-hub, preset 'etap'), strumień SSE NA ŻYWO
    # (tail pliku strumienie/<job_id>.jsonl — obserwator to OSOBNY proces, tu
    # NIE uruchamiamy modelu) i pobranie wyniku zlecenia. Adaptery → hub_czat
    # (uruchom-silnik) / metody klasy niżej (strumien, wynik — dostęp do wfile).
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-live/uruchom-silnik$',        'handler': '_handle_czat_live_uruchom_silnik', 'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/most/strumien/([A-Za-z0-9_\-.]+)$', 'handler': '_serve_most_strumien',             'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/most/wynik/([A-Za-z0-9_\-.]+)$',    'handler': '_serve_most_wynik',                'wymaga_auth': True},
    # FAZA A — okna decyzyjne Senior Partnera (Harvey): lista spraw czekających
    # na decyzję Operatora + zapis decyzji (wznowienie biegu obsługuje obserwator
    # przez rejestr okien). Adaptery → hub_decyzje. Wszystkie wymaga_auth=True.
    {'metoda': 'GET',  'wzorzec': r'^/api/okna-decyzyjne$',         'handler': '_serve_okna_decyzyjne',   'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/okna-decyzyjne/([A-Za-z0-9_\-.]+)/odpowiedz$', 'handler': '_handle_okno_decyzyjne_odpowiedz', 'wymaga_auth': True},
    # DANACO PILOT DANACO GROUP — osobne pełne okno (eadmin.html) + API
    # modułu (hub_eadmin.py): bieg claude stream-json → SSE, drzewo katalogów,
    # status hostów, STOP. Wszystkie trasy wymaga_auth=True (fail-closed).
    {'metoda': 'GET',  'wzorzec': r'^/eadmin$',                     'handler': '_serve_eadmin_html',     'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/czat$',            'handler': '_handle_eadmin_czat',    'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/strumien/([A-Za-z0-9_\-.]+)$', 'handler': '_serve_eadmin_strumien', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/stop$',            'handler': '_handle_eadmin_stop',    'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/drzewo$',          'handler': '_serve_eadmin_drzewo',   'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/status$',          'handler': '_serve_eadmin_status',   'wymaga_auth': True},
    # FAZA C1 fala 1 — wymiana plików (F1), ustawienia (F2), dziennik (F3),
    # licznik zużycia (F4). Wszystkie wymaga_auth=True (fail-closed).
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/plik$',            'handler': '_handle_eadmin_plik',      'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/pobierz$',         'handler': '_serve_eadmin_pobierz',    'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/ustawienia$',      'handler': '_serve_eadmin_ustawienia', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/ustawienia$',      'handler': '_handle_eadmin_ustawienia','wymaga_auth': True},
    # Subskrypcje — przełączanie profilu konta Claude per kanał (bez sekretów).
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/srodowiska$',      'handler': '_serve_eadmin_srodowiska','wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/konfiguracja$',    'handler': '_serve_eadmin_konfiguracja','wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/skille-wykaz$',    'handler': '_serve_eadmin_skille_wykaz','wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/konektory-wykaz$', 'handler': '_serve_eadmin_konektory_wykaz','wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/konfiguracja$',    'handler': '_handle_eadmin_konfiguracja','wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/subskrypcje$',     'handler': '_serve_eadmin_subskrypcje','wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/subskrypcje$',     'handler': '_handle_eadmin_subskrypcje','wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/dziennik$',        'handler': '_serve_eadmin_dziennik',   'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/zuzycie$',         'handler': '_serve_eadmin_zuzycie',    'wymaga_auth': True},
    # FAZA C2 fala 2 (wariant bezpieczny) — panel pamięci (G5) + cofanie zmian
    # biegu RW / snapshoty (G6). Wszystkie wymaga_auth=True (fail-closed).
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/pamiec$',          'handler': '_serve_eadmin_pamiec',      'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/pamiec$',          'handler': '_handle_eadmin_pamiec',     'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/pamiec/kosz$',     'handler': '_handle_eadmin_pamiec_kosz','wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/cofnij$',          'handler': '_handle_eadmin_cofnij',     'wymaga_auth': True},
    # FUNKCJA 1 — BIBLIOTEKA SKRYPTÓW DANACO PILOTA (lista/zapis/usuń/uruchom).
    # Uruchomienie bramkowane uprawnieniem „Powłoka (Bash)" okna. wymaga_auth=True.
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/biblioteka$',         'handler': '_serve_eadmin_biblioteka',          'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/biblioteka$',         'handler': '_handle_eadmin_biblioteka',         'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/biblioteka/usun$',    'handler': '_handle_eadmin_biblioteka_usun',    'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/biblioteka/uruchom$', 'handler': '_handle_eadmin_biblioteka_uruchom', 'wymaga_auth': True},
    # FUNKCJA 2 — UPLOAD SKILLI (katalog przejściowy, bez auto-podpięcia). wymaga_auth=True.
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/skille$',             'handler': '_serve_eadmin_skille',              'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/skille$',             'handler': '_handle_eadmin_skille_upload',      'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/skille/usun$',        'handler': '_handle_eadmin_skille_usun',        'wymaga_auth': True},
    # E-1 — transkrypt natywnej sesji CLI (myslenie + pelne dane narzedzi).
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/transkrypt/([A-Za-z0-9_\-.]+)$', 'handler': '_serve_eadmin_transkrypt', 'wymaga_auth': True},
    # E-3 — rejestr biegow (Background tasks): aktywne + historyczne.
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/zadania$',       'handler': '_serve_eadmin_zadania',    'wymaga_auth': True},
    # E-4 — panel Files: lista zmienionych plikow calej sesji + podglad przed/po.
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/pliki$',         'handler': '_serve_eadmin_pliki',         'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/snapshot/plik$', 'handler': '_serve_eadmin_snapshot_plik', 'wymaga_auth': True},
    # E-2 - sesje serwerowe z historia (prawdziwe tytuly z ai-title).
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/sesje$',         'handler': '_serve_eadmin_sesje',         'wymaga_auth': True},
    # KOKPIT — tablice zadan (lista + operacje na zadaniu: nowe/aktualizuj/
    # zalacznik/pytanie/odpowiedz/usun). Handlery w hub_eadmin.obsluz_tablice*.
    {'metoda': 'GET',  'wzorzec': r'^/api/eadmin/tablice$',                                          'handler': '_serve_eadmin_tablice',            'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/tablice/zadanie$',                                  'handler': '_handle_eadmin_tablice_nowe',      'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/tablice/zadanie/([A-Za-z0-9_\-.]+)/aktualizuj$',    'handler': '_handle_eadmin_tablice_aktualizuj','wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/tablice/zadanie/([A-Za-z0-9_\-.]+)/zalacznik$',     'handler': '_handle_eadmin_tablice_zalacznik', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/tablice/zadanie/([A-Za-z0-9_\-.]+)/pytanie$',       'handler': '_handle_eadmin_tablice_pytanie',   'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/tablice/zadanie/([A-Za-z0-9_\-.]+)/odpowiedz$',     'handler': '_handle_eadmin_tablice_odpowiedz', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/eadmin/tablice/zadanie/([A-Za-z0-9_\-.]+)/usun$',          'handler': '_handle_eadmin_tablice_usun',      'wymaga_auth': True},
    # UDOSTĘPNIANIE KATALOGU OPERATORA — mirror katalogu z komputera
    # Operatora per rozmowa czatu (Harvey i Danaco Pilot), tryb RO/RW, manifest
    # + synchronizacja zwrotna. Adaptery → hub_udostepnienia. Wszystkie
    # trasy wymaga_auth=True (fail-closed).
    {'metoda': 'POST', 'wzorzec': r'^/api/udostepnienia/zaloz$',    'handler': '_handle_udostepnienia_zaloz',    'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/udostepnienia/wgraj$',    'handler': '_handle_udostepnienia_wgraj',    'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/udostepnienia/manifest$', 'handler': '_handle_udostepnienia_manifest', 'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/udostepnienia/pobierz$',  'handler': '_serve_udostepnienia_pobierz',   'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/udostepnienia/tryb$',     'handler': '_handle_udostepnienia_tryb',     'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/udostepnienia/odlacz$',   'handler': '_handle_udostepnienia_odlacz',   'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/udostepnienia/stan$',     'handler': '_handle_udostepnienia_stan',     'wymaga_auth': True},
    # PANEL KONFIGURACJI CZATU HARVEYA (hub-czat-ustawienia.js) — parametry
    # agentowe, instrukcje, tryby pamięci, skille, zapisy modelu, historia
    # natywnych sesji CLI i logi. Adaptery → hub_czat_konfig. Wszystkie
    # operacje plikowe po białych listach nazw; usunięcia wyłącznie do kosza.
    # Wszystkie trasy wymaga_auth=True (fail-closed).
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/agenty$',                 'handler': '_serve_czat_konfig_agenty',        'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-konfig/agenty$',                 'handler': '_handle_czat_konfig_agenty',       'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/instrukcje$',             'handler': '_serve_czat_konfig_instrukcje',    'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/instrukcje/([a-z-]+)$',   'handler': '_serve_czat_konfig_instrukcja',    'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-konfig/instrukcje/([a-z-]+)$',   'handler': '_handle_czat_konfig_instrukcja',   'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/tryby$',                  'handler': '_serve_czat_konfig_tryby',         'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/tryby/([a-z]+)$',         'handler': '_serve_czat_konfig_tryb',          'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-konfig/tryby/([a-z]+)$',         'handler': '_handle_czat_konfig_tryb',         'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/skille$',                 'handler': '_serve_czat_konfig_skille',        'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-konfig/skille/wgraj$',           'handler': '_handle_czat_konfig_skille_wgraj', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-konfig/skille/usun$',            'handler': '_handle_czat_konfig_skille_usun',  'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/zapisy$',                 'handler': '_serve_czat_konfig_zapisy',        'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/pamiec-drzewo$',          'handler': '_serve_czat_konfig_pamiec_drzewo', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-konfig/pamiec-usun$',            'handler': '_handle_czat_konfig_pamiec_usun',  'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/sesje$',                  'handler': '_serve_czat_konfig_sesje',         'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/transkrypt/([A-Za-z0-9-]+)$', 'handler': '_serve_czat_konfig_transkrypt', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/czat-konfig/sesje-usun$',             'handler': '_handle_czat_konfig_sesje_usun',   'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/eksport/([A-Za-z0-9-]+)$', 'handler': '_serve_czat_konfig_eksport',      'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/audyt$',                  'handler': '_serve_czat_konfig_audyt',         'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/czat-konfig/dziennik-obserwatora$',   'handler': '_serve_czat_konfig_dziennik_obs',  'wymaga_auth': True},
    # TERMINAL (PTY) Danaco Pilota — sesje powłoki bash na PTY + strumień
    # SSE wyjścia. Adaptery → hub_terminal; vendor xterm serwowany trasą
    # /vendor/xterm/<plik>. Wszystkie trasy wymaga_auth=True (fail-closed).
    {'metoda': 'GET',  'wzorzec': r'^/terminal$',                              'handler': '_serve_terminal_html',     'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/vendor/xterm/([A-Za-z0-9_.\-]+)$',       'handler': '_serve_vendor_xterm',      'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/terminal/start$',                    'handler': '_handle_terminal_start',   'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/terminal/wejscie$',                  'handler': '_handle_terminal_wejscie', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/terminal/rozmiar$',                  'handler': '_handle_terminal_rozmiar', 'wymaga_auth': True},
    {'metoda': 'GET',  'wzorzec': r'^/api/terminal/strumien/([A-Za-z0-9_\-.]+)$', 'handler': '_serve_terminal_strumien', 'wymaga_auth': True},
    {'metoda': 'POST', 'wzorzec': r'^/api/terminal/zamknij$',                  'handler': '_handle_terminal_zamknij', 'wymaga_auth': True},
)
_ROUTES_NOWE_COMPILED = tuple(
    {**r, 're': re.compile(r['wzorzec'])} for r in _ROUTES_NOWE
)


def _route_dopasuj(metoda: str, path: str):
    """Dopasowuje (metoda, path) do tablicy NOWYCH tras. Zwraca (wpis, match) lub
    (None, None). Trasy nie z tablicy obsługuje istniejący if-chain (kompatybilność)."""
    for r in _ROUTES_NOWE_COMPILED:
        if r['metoda'] == metoda:
            m = r['re'].match(path)
            if m:
                return r, m
    return None, None


# ═══════════════════════════════════════════════════════════════════════════
# ETAP 7/8 — PAMIĘĆ MODELI (podgląd) + PANEL ADMINISTRACYJNY (Ustawienia)
# ═══════════════════════════════════════════════════════════════════════════

# Źródła danych tworzy RÓWNOLEGLE inny moduł — funkcje niżej TOLERUJĄ brak
# katalogów i plików. Czysty odczyt; kasowanie tylko do _kosza.
# 13-decyzje-serwer-hub.md §Pamięć modeli.
PAMIEC_DIR = Path(os.environ.get('DANACO_PAMIEC_DIR', BASE.parent / 'pamiec'))
PAMIEC_SYSTEM_DIR = PAMIEC_DIR / 'system'
PAMIEC_KOSZ_DIR = PAMIEC_DIR / '_kosz'
PAMIEC_DZIENNIK = PAMIEC_DIR / 'dziennik.jsonl'
KONFIG_DIR = Path(os.environ.get('DANACO_KONFIG_DIR', BASE.parent / 'konfiguracja'))

# Whitelist plików instrukcji NA SZTYWNO — żadnych ścieżek od klienta.
ADMIN_INSTRUKCJE_WHITELIST = ('instrukcja-systemowa', 'instrukcja-kontraktowa', 'instrukcja-jezykowa',
                              'instrukcja-czat', 'instrukcja-obserwator', 'czat-rola', 'instrukcja-eadmin',
                              'tozsamosc-rozmowcy')
AGENTY_PLIK = KONFIG_DIR / 'agenty.json'
AGENTY_DOMYSLNE = {
    'czat': {'model_domyslny': '', 'limit_czasu_s': 300,
             'domyslny_tryb_pamieci': 'sesja'},
    'obserwator': {'model': '', 'limit_czasu_s': 1800},
}
AGENTY_MODELE = ('', 'domyslny', 'haiku', 'sonnet', 'opus', 'fable')
AGENTY_TRYBY_PAMIECI = ('sesja', 'system', 'sprawa', 'incognito')


def _iso_mtime(st_mtime):
    try:
        return datetime.fromtimestamp(st_mtime).isoformat(timespec='seconds')
    except Exception:
        return None


def _pamiec_wpisy(katalog):
    """Lista wpisów pamięci (*.md) z katalogu: {plik, tytul, mtime, mtime_iso,
    rozmiar, zajawka}. Tytuł = pierwsza linia '#...' albo nazwa pliku; zajawka
    = pierwsze ~200 znaków treści. Sort malejąco po mtime. Brak katalogu → []."""
    wpisy = []
    try:
        katalog = Path(katalog)
        if not katalog.is_dir():
            return []
        for p in katalog.iterdir():
            if not (p.is_file() and p.suffix.lower() == '.md'):
                continue
            try:
                st = p.stat()
                tresc = p.read_text(encoding='utf-8', errors='replace')
            except OSError:
                continue
            tytul = p.stem
            for lin in tresc.splitlines():
                lin = lin.strip()
                if lin.startswith('#'):
                    tytul = lin.lstrip('#').strip() or p.stem
                    break
                if lin:
                    break   # pierwsza niepusta linia nie jest nagłówkiem → nazwa pliku
            zajawka = ' '.join(tresc.split())[:200]
            wpisy.append({'plik': p.name, 'tytul': tytul,
                          'mtime': int(st.st_mtime), 'mtime_iso': _iso_mtime(st.st_mtime),
                          'rozmiar': st.st_size, 'zajawka': zajawka})
    except OSError:
        return []
    wpisy.sort(key=lambda w: w['mtime'], reverse=True)
    return wpisy


def _dziennik_ogon(plik, n):
    """Ostatnie n linii JSONL sparsowanych, od najnowszych. Uszkodzone linie
    pomijane; brak pliku → []."""
    try:
        plik = Path(plik)
        if not plik.is_file():
            return []
        linie = plik.read_text(encoding='utf-8', errors='replace').splitlines()
    except OSError:
        return []
    out = []
    for lin in reversed(linie):
        lin = lin.strip()
        if not lin:
            continue
        try:
            rekord = json.loads(lin)
        except Exception:
            continue
        if isinstance(rekord, dict):
            out.append(rekord)
        if len(out) >= n:
            break
    return out


def _pamiec_folder_sprawy(folder):
    """Walidacja folderu sprawy dla ścieżek pamięci. Zwraca Path katalogu sprawy
    albo None. Bez path traversal: os.path.normpath + prefix check + wymóg, by
    folder był BEZPOŚREDNIM dzieckiem Katalogu spraw procesowych."""
    try:
        folder = urllib.parse.unquote(str(folder or '')).strip()
    except Exception:
        return None
    if (not folder or folder in ('.', '..')
            or '/' in folder or '\\' in folder or '\x00' in folder):
        return None
    try:
        baza = str(SPRAWY_DIR.resolve())
        norm = os.path.normpath(os.path.join(baza, folder))
        if not norm.startswith(baza + os.sep):
            return None
        if os.path.dirname(norm) != baza:
            return None
        kandydat = Path(norm)
        if not kandydat.is_dir():
            return None
        return kandydat
    except OSError:
        return None


def _agenty_wczytaj():
    """Czyta konfiguracja/agenty.json z nałożeniem na domyślne (tylko znane
    klucze). Brak/uszkodzenie pliku → kopie domyślnych."""
    dane = json.loads(json.dumps(AGENTY_DOMYSLNE))   # głęboka kopia
    try:
        if AGENTY_PLIK.is_file():
            surowe = json.loads(AGENTY_PLIK.read_text(encoding='utf-8'))
            if isinstance(surowe, dict):
                for sekcja, pola in dane.items():
                    zrodlo = surowe.get(sekcja)
                    if isinstance(zrodlo, dict):
                        for k in pola:
                            if k in zrodlo:
                                pola[k] = zrodlo[k]
    except Exception:
        pass
    return dane


def _agenty_zapisz(dane):
    """Atomowy zapis agenty.json (tmp + os.replace). Zwraca None albo tekst błędu."""
    try:
        KONFIG_DIR.mkdir(parents=True, exist_ok=True)
        tmp = AGENTY_PLIK.with_name(AGENTY_PLIK.name + '.tmp')
        tmp.write_text(json.dumps(dane, ensure_ascii=False, indent=2) + '\n',
                       encoding='utf-8')
        os.replace(tmp, AGENTY_PLIK)
        return None
    except OSError as e:
        return f'{type(e).__name__}: {e}'


def _verify_operator_password(haslo):
    if not DANACO_OPERATOR_PASSWORD_HASH or _ARGON is None:
        return False
    try:
        _ARGON.verify(DANACO_OPERATOR_PASSWORD_HASH, (haslo or '') + DANACO_ARGON2_PEPPER)
        return True
    except _ArgonMismatch:
        return False
    except Exception:
        return False


# Plik środowiska usługi — cel utrwalenia hasła ustawionego przy pierwszym
# uruchomieniu (formularz na /login, dopóki hasło nie jest ustawione).
_ENV_PLIK = os.environ.get('DANACO_HUB_ENV', '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/.env')


def _zapisz_haslo_do_env(skrot, pieprz):
    """Utrwala skrót hasła operatora i pieprz w pliku środowiska usługi
    (atomowo, prawa 0600), by przetrwały restart. Zwraca None albo tekst
    błędu. Wartości pozostałych pozycji pliku nie są zmieniane."""
    try:
        linie = []
        if os.path.exists(_ENV_PLIK):
            with open(_ENV_PLIK, encoding='utf-8') as p:
                linie = p.read().splitlines()

        def ustaw(lin, klucz, wartosc):
            prefiks = klucz + '='
            lin = [l for l in lin if not l.startswith(prefiks)]
            lin.append(prefiks + wartosc)
            return lin

        linie = ustaw(linie, 'DANACO_OPERATOR_PASSWORD_HASH', skrot)
        linie = ustaw(linie, 'DANACO_ARGON2_PEPPER', pieprz)
        linie = ustaw(linie, 'DANACO_REQUIRE_LOGIN', '1')
        tymczasowy = _ENV_PLIK + '.tmp'
        with open(tymczasowy, 'w', encoding='utf-8') as p:
            p.write('\n'.join(linie) + '\n')
        os.chmod(tymczasowy, 0o600)
        os.replace(tymczasowy, _ENV_PLIK)
        return None
    except Exception as e:
        return str(e)


def _session_cookie(token):
    """Buduje nagłówek Set-Cookie sesji UI — wspólny dla hasła, PIN-u i Windows Hello."""
    cookie = (f'{SESS_COOKIE}={token}; HttpOnly; SameSite=Lax; Path=/; '
              f'Max-Age={AUTH_SESSION_TTL_MIN * 60}')
    if DANACO_COOKIE_SECURE:
        cookie += '; Secure'
    return cookie


# Strona bramki logowania — trzy metody (hasło operatora / PIN / klucz dostępu).
# Layout wzorowany na ekranie blokady aplikacji (hub-lockscreen.js): kolorystyka Danaco
# (zieleń #1A4D2E, złoto #aa8748), karta na gradientowym tle, język polski.
_LOGIN_PAGE = """<!doctype html><html lang="pl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Danaco HUB — logowanie</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
    font-family:'Inter',system-ui,'Segoe UI',sans-serif;
    background:radial-gradient(circle at 30% 20%, #1A4D2E 0%, #0c1f14 60%, #050a07 100%)}
  .card{position:relative;background:rgba(255,255,255,0.96);border-radius:20px;
    padding:42px 48px 30px;max-width:440px;width:92%;text-align:center;
    box-shadow:0 32px 96px rgba(0,0,0,.40),0 4px 16px rgba(0,0,0,.20);
    border:1px solid rgba(170,135,72,.30)}
  .logo{font-size:52px;line-height:1;margin-bottom:12px;filter:drop-shadow(0 2px 8px rgba(170,135,72,.30))}
  h1{font:500 28px/1.2 'Cormorant Garamond',Georgia,serif;color:#0c1f14;margin:0 0 6px;letter-spacing:.5px}
  .sub{font:600 12px 'Inter',system-ui;color:#aa8748;text-transform:uppercase;letter-spacing:.15em;margin-bottom:22px}
  .btn-hello{display:inline-flex;align-items:center;gap:10px;padding:12px 26px;width:100%;
    box-sizing:border-box;justify-content:center;
    background:transparent;color:#1A4D2E;border:1px solid rgba(26,77,46,.45);border-radius:12px;
    font:600 13.5px 'Inter',system-ui;cursor:pointer;transition:background .18s ease,color .18s ease}
  .btn-hello:hover:not([disabled]){background:#1A4D2E;color:#fff}
  .btn-hello:disabled{opacity:.6;cursor:wait}
  .sep{position:relative;margin:20px 0 13px;font:500 11px 'Inter',system-ui;color:#999;
    text-transform:uppercase;letter-spacing:.12em}
  .sep::before,.sep::after{content:'';position:absolute;top:50%;width:34%;height:1px;background:rgba(0,0,0,.10)}
  .sep::before{left:0}.sep::after{right:0}
  .row{display:flex;gap:8px}
  input{flex:1;padding:11px 14px;border:1px solid #ddd;border-radius:8px;
    font:500 14px 'Inter',system-ui;background:#fafafa;color:#222;box-sizing:border-box;
    transition:border-color .15s;min-width:0}
  #pin{font-family:'JetBrains Mono',monospace;letter-spacing:.15em;text-align:center}
  input:focus{outline:none;border-color:#aa8748;background:#fff}
  input:disabled{opacity:.5}
  .btn-gold{padding:11px 18px;background:transparent;color:#aa8748;border:1px solid #aa8748;
    border-radius:8px;font:600 13px 'Inter',system-ui;cursor:pointer;transition:all .15s;white-space:nowrap}
  .btn-gold:hover:not([disabled]){background:#aa8748;color:#fff}
  .btn-gold:disabled{opacity:.5;cursor:wait}
  .btn-glowny{background:linear-gradient(135deg,#1A4D2E,#2D6A4F);color:#fff;border-color:#1A4D2E;
    box-shadow:0 6px 20px rgba(26,77,46,.30)}
  .btn-glowny:hover:not([disabled]){background:#143d24;color:#fff}
  .status{min-height:22px;margin:14px 0 2px;font:400 12.5px 'Inter',system-ui}
  .st-info{color:#aa8748}.st-ok{color:#4a7a60}.st-err{color:#a04040}
  .note{margin-top:16px;padding:10px 14px;border-radius:8px;background:rgba(170,135,72,.08);
    border:1px solid rgba(170,135,72,.25);font:400 11.5px/1.55 'Inter',system-ui;color:#6a5a3a;text-align:left}
  .foot{margin-top:18px;padding-top:14px;border-top:1px solid rgba(0,0,0,.08);
    font:400 11px 'Inter',system-ui;color:#8a8a8a}
</style></head><body>
<div class="card">
  <div class="logo">⚖️</div>
  <h1>Danaco HUB</h1>
  <div class="sub">Dostęp chroniony — zaloguj się</div>

  <div class="row" id="row-haslo">
    <input type="password" id="haslo" autocomplete="current-password" placeholder="Hasło operatora"
           onkeydown="if(event.key==='Enter'){event.preventDefault();hasloLogin()}">
    <button class="btn-gold btn-glowny" id="btn-haslo" onclick="hasloLogin()">Zaloguj</button>
  </div>

  <div class="sep" id="sep-pin"><span style="background:rgba(255,255,255,.96);padding:0 12px;position:relative">lub kod PIN</span></div>
  <div class="row" id="row-pin">
    <input type="password" id="pin" inputmode="numeric" autocomplete="off" placeholder="Kod PIN" maxlength="32"
           onkeydown="if(event.key==='Enter'){event.preventDefault();pinLogin()}">
    <button class="btn-gold" id="btn-pin" onclick="pinLogin()">🔢 Zaloguj</button>
  </div>

  <div class="sep" id="sep-klucz"><span style="background:rgba(255,255,255,.96);padding:0 12px;position:relative">lub klucz dostępu</span></div>
  <button class="btn-hello" id="btn-hello" onclick="hello()">
    <span>🔑</span><span>Zaloguj kluczem dostępu</span>
  </button>

  <!-- Pierwsze uruchomienie: widoczne TYLKO dopóki hasło operatora nie jest
       ustawione (o widoczności rozstrzyga /api/auth/pierwsze-status). -->
  <div id="pierwsze" style="display:none">
    <div class="note" style="margin-top:0;margin-bottom:14px">🔐 <b>Pierwsze uruchomienie.</b>
      Nadaj hasło operatora — będzie odtąd jedynym kluczem do Huba.
      Minimum 8 znaków, wpisz dwa razy to samo.</div>
    <div class="row" style="margin-bottom:8px">
      <input type="password" id="ph1" autocomplete="new-password" placeholder="Nowe hasło (min. 8 znaków)"
             onkeydown="if(event.key==='Enter'){event.preventDefault();document.getElementById('ph2').focus()}">
    </div>
    <div class="row">
      <input type="password" id="ph2" autocomplete="new-password" placeholder="Powtórz to samo hasło"
             onkeydown="if(event.key==='Enter'){event.preventDefault();pierwszeUstaw()}">
      <button class="btn-gold" id="btn-pierwsze" onclick="pierwszeUstaw()">Ustaw i wejdź</button>
    </div>
  </div>

  <div class="status" id="st"></div>
  <div class="foot">Tajemnica adwokacka (art. 6 ust. 1 PoA) · Danaco HUB</div>
</div>
<script>
function st(cls,msg){document.getElementById('st').innerHTML='<span class="st-'+cls+'">'+msg+'</span>'}
function finish(j){try{localStorage.setItem('danaco_auth_token',j.token)}catch(_){}
  st('ok','✓ Zalogowano. Otwieram HUB…');setTimeout(function(){location.href='/'},350)}
// ── helpery base64url ↔ ArrayBuffer (WebAuthn) ──
function b2a(b64u){b64u=b64u.replace(/-/g,'+').replace(/_/g,'/');while(b64u.length%4)b64u+='=';
  var bin=atob(b64u),buf=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i);return buf.buffer}
function a2b(buf){var b=new Uint8Array(buf),s='';for(var i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);
  return btoa(s).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')}
// ── Klucz dostępu (WebAuthn) ──
async function hello(){
  var btn=document.getElementById('btn-hello');btn.disabled=true;st('info','🔐 Otwieram klucz dostępu…');
  try{
    if(!window.PublicKeyCredential)throw new Error('Przeglądarka nie wspiera WebAuthn');
    var br=await fetch('/api/auth/webauthn/auth/begin',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    var bj=await br.json();
    if(!br.ok)throw new Error(bj.error||'Brak zarejestrowanego klucza — zaloguj się hasłem i zarejestruj klucz w ustawieniach');
    var o=bj.options;o.challenge=b2a(o.challenge);
    if(o.allowCredentials)o.allowCredentials=o.allowCredentials.map(function(c){c.id=b2a(c.id);return c});
    var cred=await navigator.credentials.get({publicKey:o});
    var cj={id:cred.id,rawId:a2b(cred.rawId),type:cred.type,response:{
      authenticatorData:a2b(cred.response.authenticatorData),clientDataJSON:a2b(cred.response.clientDataJSON),
      signature:a2b(cred.response.signature),
      userHandle:cred.response.userHandle?a2b(cred.response.userHandle):null},
      clientExtensionResults:cred.getClientExtensionResults?cred.getClientExtensionResults():{}};
    var cr=await fetch('/api/auth/webauthn/auth/complete',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({credential:cj})});
    var jj=await cr.json();
    if(cr.ok&&jj.verified)finish(jj);else throw new Error(jj.error||'Weryfikacja nieudana');
  }catch(e){var m=e.message||e.name;
    if(e.name==='NotAllowedError')m='Anulowano albo klucz nie pasuje do tej domeny (zarejestruj ponownie po zalogowaniu).';
    st('err','✗ '+m)}
  btn.disabled=false;
}
// ── PIN (dedykowany publiczny endpoint z rate-limitem) ──
async function pinLogin(){
  var inp=document.getElementById('pin'),btn=document.getElementById('btn-pin');
  var pin=inp.value.trim();if(!pin){st('err','✗ Wpisz PIN');inp.focus();return}
  btn.disabled=true;inp.disabled=true;st('info','🔢 Sprawdzam PIN…');
  try{
    var r=await fetch('/api/auth/login-pin',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({pin:pin})});
    var j=await r.json().catch(function(){return{}});
    if(r.ok&&j.verified)return finish(j);
    if(r.status===429)throw new Error(j.error||'Zbyt wiele nieudanych prób — odczekaj 5 min.');
    var left=(j.attempts_left!=null)?' (zostało prób: '+j.attempts_left+')':'';
    throw new Error((j.error||'Niepoprawny PIN')+left);
  }catch(e){st('err','✗ '+(e.message||e))}
  inp.value='';inp.disabled=false;btn.disabled=false;inp.focus();
}
// ── Hasło operatora ──
async function hasloLogin(){
  var inp=document.getElementById('haslo'),btn=document.getElementById('btn-haslo');
  if(!inp.value){st('err','✗ Wpisz hasło');inp.focus();return}
  btn.disabled=true;st('info','Sprawdzam hasło…');
  var r=await fetch('/api/auth/login-haslo',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({haslo:inp.value})});
  if(r.ok){finish(await r.json())}else{st('err','✗ Błędne hasło.');btn.disabled=false;inp.focus()}
}
// ── Pierwsze uruchomienie: ustawienie hasła operatora z przeglądarki ──
async function pierwszeUstaw(){
  var h=document.getElementById('ph1').value,p=document.getElementById('ph2').value;
  if(h.length<8){st('err','✗ Hasło musi mieć co najmniej 8 znaków');return}
  if(h!==p){st('err','✗ Dwa wpisy się różnią — wpisz oba jeszcze raz');return}
  var btn=document.getElementById('btn-pierwsze');btn.disabled=true;st('info','Zapisuję hasło…');
  try{
    var r=await fetch('/api/auth/pierwsze-haslo',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({haslo:h,powtorka:p})});
    var j=await r.json().catch(function(){return{}});
    if(r.ok)return finish(j);
    throw new Error(j.error||('Błąd '+r.status));
  }catch(e){st('err','✗ '+(e.message||e))}
  btn.disabled=false;
}
// Tryb pierwszego uruchomienia: schowaj pola logowania, pokaż nadanie hasła.
fetch('/api/auth/pierwsze-status',{cache:'no-store'}).then(function(r){return r.json()}).then(function(s){
  if(!s.wymaga_pierwszego)return;
  ['btn-hello','sep-klucz','sep-pin','row-pin','row-haslo'].forEach(function(id){
    var el=document.getElementById(id);if(el)el.style.display='none'});
  document.querySelector('.sub').textContent='Pierwsze uruchomienie — nadaj hasło';
  document.getElementById('pierwsze').style.display='block';
  document.getElementById('ph1').focus();
}).catch(function(){});
// Ukryj sekcję PIN gdy PIN nie ustawiony; wyłącz Hello gdy brak credentials
fetch('/api/auth/webauthn/status',{cache:'no-store'}).then(function(r){return r.json()}).then(function(s){
  // AUDYT U-1: nowy minimalny payload zwraca boole (pin_available/webauthn_available);
  // czytamy je, z fallbackiem na stare pola (pin_set/liczba) dla zgodności wstecz.
  var pinOk=(s.pin_available!==undefined)?s.pin_available:s.pin_set;
  var waOk=(s.webauthn_available!==undefined)?s.webauthn_available:s.liczba;
  if(!pinOk){document.getElementById('sep-pin').style.display='none';
    document.getElementById('row-pin').style.display='none'}
  if(!waOk){var b=document.getElementById('btn-hello');b.disabled=true;
    b.title='Brak zarejestrowanego klucza — zaloguj się hasłem i zarejestruj klucz w ustawieniach'}
}).catch(function(){});
</script></body></html>"""


# ─── CORS (AUDYT U-3/U-7) ───────────────────────────────────────
# Zamiast otwartego "*" — allowlista origin: localhost/127.0.0.1/::1, domena
# HUB (DANACO_HUB_DOMAIN) i DANACO_CORS_ORIGINS. Bez Allow-Credentials →
# ciasteczko sesji nie leci cross-origin.
# 13-decyzje-serwer-hub.md §CORS — allowlista origin.
_CORS_EXTRA = set(o.strip() for o in (os.environ.get('DANACO_CORS_ORIGINS', '') or '').split(',') if o.strip())
_HUB_DOMAIN = (os.environ.get('DANACO_HUB_DOMAIN', 'hub.danaco-core.pl') or '').strip().lower()


def _cors_allow_origin(origin):
    if not origin:
        return ''
    try:
        host = (urllib.parse.urlparse(origin).hostname or '').lower()
    except Exception:
        return ''
    if host in ('localhost', '127.0.0.1', '::1'):
        return origin
    if _HUB_DOMAIN and host == _HUB_DOMAIN:
        return origin
    if origin in _CORS_EXTRA:
        return origin
    return ''


# P3-3: log dostepu HTTP to jedna linia na KAZDE zadanie — ok. 20 tys.
# wierszy na dobe robocza, ktore wypychaja tresc diagnostyczna z journala.
# Domyslnie logujemy wylacznie odpowiedzi 4xx/5xx; pelny log dostepu wraca
# po ustawieniu DANACO_HUB_LOG_DOSTEP=on w srodowisku uslugi.
_LOG_DOSTEP_PELNY = (os.environ.get('DANACO_HUB_LOG_DOSTEP', '') or ''
                     ).strip().lower() in ('1', 'on', 'tak', 'true', 'yes')


class Handler(BaseHTTPRequestHandler):
    # AUDYT U-5: nie ujawniaj wersji BaseHTTP/Python w nagłówku Server.
    server_version = 'Danaco'
    sys_version = ''

    def version_string(self):
        return 'Danaco'

    def log_message(self, fmt, *args):
        sys.stdout.write(f"[{datetime.now().strftime('%H:%M:%S')}] {self.address_string()} — {fmt%args}\n")

    # P3-3: wycisza log dostepu dla odpowiedzi udanych (2xx/3xx). Bledy
    # (4xx/5xx) loguja sie ZAWSZE, a log_message zostaje nietkniety, wiec
    # log_error i komunikaty aplikacji ida do journala jak dotad.
    def log_request(self, code='-', size='-'):
        if _LOG_DOSTEP_PELNY:
            super().log_request(code, size)
            return
        try:
            kod = int(getattr(code, 'value', code))
        except (TypeError, ValueError):
            kod = 0
        if kod >= 400:
            super().log_request(code, size)

    def _set_headers(self, code=200, ctype='application/json; charset=utf-8', extra=None):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        # AUDYT U-3/U-7: CORS tylko dla dozwolonych origin (zamiast "*"),
        # zawężone metody do faktycznie obsługiwanych. Brak Allow-Credentials.
        _aco = _cors_allow_origin(self.headers.get('Origin', ''))
        if _aco:
            self.send_header('Access-Control-Allow-Origin', _aco)
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Auth-Token')
        # extra może nadpisać politykę cache (statyczne pliki używają no-cache + 304);
        # domyślnie API odpowiada bez jakiegokolwiek cache.
        if not (extra and 'Cache-Control' in extra):
            self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            self.send_header('Pragma', 'no-cache')
            self.send_header('Expires', '0')
        if extra:
            for k, v in extra.items():
                self.send_header(k, v)
        # Sliding cookie sesji UI: odśwież Max-Age przy autoryzowanej odpowiedzi
        # (ustawiane w _is_authed; jednorazowo na żądanie — keep-alive nie
        # przenosi stanu na kolejne żądania, bo _is_authed zeruje pole).
        # Nie dublujemy, gdy odpowiedź sama ustawia Set-Cookie (logowanie).
        _ref = getattr(self, '_auth_cookie_refresh', None)
        if _ref and not (extra and 'Set-Cookie' in extra):
            self.send_header('Set-Cookie', _ref)
            self._auth_cookie_refresh = None
        self.end_headers()

    # ── P2-16: czy na to zadanie poszla juz odpowiedz? ──────────────────
    # Gdy naglowki juz poszly (SSE, przerwany zapis ciala), a adapter wolal
    # _error(500, ...), do gniazda leciala DRUGA odpowiedz HTTP: sklejone
    # ramki i rozjazd kolejki keep-alive. Znacznik ustawia sam send_response.
    # 13-decyzje-serwer-hub.md §Znacznik wysłanej odpowiedzi.
    def handle_one_request(self):
        self._odpowiedziano = False
        return super().handle_one_request()

    def send_response(self, code, message=None):
        self._odpowiedziano = True
        return super().send_response(code, message)

    def _blad_adaptera(self, etykieta: str, wyj: BaseException) -> None:
        """P2-16: jedyna droga zgloszenia awarii adaptera modulu.

        1. Pelny slad (z trescia wyjatku i sciezkami) idzie do journala.
        2. Do klienta trafia komunikat BEZ tresci wyjatku — dotad w ciele 500
           ladowaly bezwzglednie sciezki serwera i fragmenty konfiguracji.
        3. Gdy odpowiedz juz poszla, NIE wysylamy drugiej."""
        try:
            sys.stdout.write(
                f"[{datetime.now().strftime('%H:%M:%S')}] BLAD ADAPTERA "
                f"{etykieta}: {type(wyj).__name__}: {wyj}\n")
            traceback.print_exc(file=sys.stdout)
            sys.stdout.flush()
        except Exception:  # noqa: BLE001 — logowanie nie moze rzucac
            pass
        if getattr(self, '_odpowiedziano', False):
            return
        try:
            self._error(500, f'{etykieta}: blad wewnetrzny modulu '
                             f'({type(wyj).__name__}). Szczegoly w dzienniku '
                             f'uslugi.')
        except Exception:  # noqa: BLE001 — klient mogl juz zniknac
            pass

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False, indent=2).encode('utf-8')
        try:
            self._set_headers(code)
            self.wfile.write(body)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            # Klient zamknął połączenie zanim zdążyliśmy odpowiedzieć — log cicho
            pass

    def _error(self, code, msg):
        # Tłumi wyjątki gdy klient już się rozłączył (typowe przy AbortController.abort()
        # albo zamknięciu karty w przeglądarce w trakcie żądania).
        try:
            self._json({'error': msg}, code)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass

    def do_OPTIONS(self):
        self._set_headers(204)

    # P3-2: bez tej metody stdlib odpowiada na HEAD kodem 501 'Unsupported
    # method' — na zewnatrz czyta sie to jako awarie serwera, nie jako
    # metode nieobslugiwana. Tresc odpowiedzi powstaje wprost w do_GET,
    # wiec taniego 200-bez-ciala tu nie ma; zwracamy poprawne 405 z Allow.
    def do_HEAD(self):
        self.send_response(405)
        self.send_header('Allow', 'GET, POST, DELETE, OPTIONS')
        self.send_header('Content-Length', '0')
        self.end_headers()

    # ─── Bramka logowania (chmura) ───────────────────────────
    def _cookie_token(self):
        raw = self.headers.get('Cookie', '') or ''
        for part in raw.split(';'):
            if '=' in part:
                k, v = part.strip().split('=', 1)
                if k == SESS_COOKIE:
                    return v.strip()
        return ''

    def _is_authed(self):
        # Sliding cookie: rejestr przedłuża TTL przy aktywności, ale cookie
        # miało sztywny Max-Age od LOGOWANIA — przeglądarka kasowała je
        # w trakcie pracy. Odświeżamy Max-Age tylko gdy autoryzacja przyszła
        # z cookie (X-Auth-Token nie ustanawia cookie).
        # 13-decyzje-serwer-hub.md §Sliding cookie sesji.
        self._auth_cookie_refresh = None
        hdr_tok = self.headers.get('X-Auth-Token', '') or ''
        cookie_tok = self._cookie_token()
        tok = hdr_tok or cookie_tok
        ok = _auth_check_session(tok)
        if ok and cookie_tok and tok == cookie_tok:
            self._auth_cookie_refresh = _session_cookie(cookie_tok)
        return ok

    def _guard(self, path):
        """True = żądanie zablokowane (odpowiedź już wysłana)."""
        # Reset flagi sliding-cookie na starcie każdego żądania (keep-alive
        # współdzieli instancję handlera między żądaniami tego samego klienta).
        self._auth_cookie_refresh = None
        if not DANACO_REQUIRE_LOGIN:
            return False
        # Ruch serwisowy (connector MCP po localhost) — token z hub.env.
        # audyt v2 #47: porównanie constant-time (hmac.compare_digest), nie ==,
        # by nie wyciekać tokenu kanałem czasowym (spójnie z PIN/WebAuthn).
        if DANACO_SERVICE_TOKEN and hmac.compare_digest(
                self.headers.get('X-Danaco-Service', '') or '', DANACO_SERVICE_TOKEN):
            return False
        if path in _PUBLIC_EXACT or path == '/login':
            return False
        if self._is_authed():
            return False
        # niezalogowany: API/dane → 401; nawigacja HTML → przekierowanie na /login
        if path.startswith('/api') or path == '/vault.json' or path.startswith('/pliki'):
            self._error(401, 'Wymagane logowanie')
        else:
            try:
                self._set_headers(302, 'text/html; charset=utf-8', {'Location': '/login'})
            except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                pass
        return True

    def do_DELETE(self):
        try:
            path = urllib.parse.urlparse(self.path).path
            if self._guard(path):
                return

            # ─── POCZTA DELETE ──────────────────────────────────
            # DELETE /api/poczta/accounts?id=acct_xxx — usuń konto
            if path == '/api/poczta/accounts':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('id', [''])[0] or '').strip()
                if not acct_id: self._error(400, 'Brak id'); return
                ok = poczta_mod.delete_konto(acct_id)
                if ok:
                    _audit_log('poczta_acct_delete', acct_id)
                    self._json({'status': 'ok'})
                else:
                    self._error(404, 'Konto nie znalezione')
                return
            # DELETE /api/poczta/folder?acct=X&name=Y — usuń folder
            if path == '/api/poczta/folder':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                name = (q.get('name', [''])[0] or '').strip()
                if not acct_id or not name: self._error(400, 'Brak acct/name'); return
                self._json(poczta_mod.delete_folder(acct_id, name))
                return
            # DELETE /api/poczta/message?acct=X&folder=...&uid=Y — usuń wiadomość
            if path == '/api/poczta/message':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                folder = (q.get('folder', ['INBOX'])[0] or 'INBOX').strip()
                uid = (q.get('uid', [''])[0] or '').strip()
                if not acct_id or not uid: self._error(400, 'Brak acct/uid'); return
                ok = poczta_mod.delete_message(acct_id, folder, uid)
                self._json({'ok': ok})
                return

            m = re.match(r'^/api/szablony/([^/]+)$', path)
            if m:
                nazwa = urllib.parse.unquote(m.group(1))
                self._delete_szablon(nazwa)
                return
            # DELETE /api/skaner/upload/{id} — usuń upload z repo
            m = re.match(r'^/api/skaner/upload/([^/]+)$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                ok = skaner_mod.delete_upload(uid)
                if ok:
                    self._json({'status': 'ok', 'deleted': uid})
                else:
                    self._error(404, f'Upload nie znaleziony: {uid}')
                return

            # DELETE /api/biblioteka/item/{id} — usuń pozycję biblioteki
            m = re.match(r'^/api/biblioteka/item/([^/]+)$', path)
            if m:
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                item_id = urllib.parse.unquote(m.group(1))
                ok = biblioteka_mod.delete_item(item_id)
                if ok:
                    _audit_log('biblioteka_delete', item_id)
                    self._json({'status': 'ok', 'deleted': item_id})
                else:
                    self._error(404, f'Pozycja nie znaleziona: {item_id}')
                return

            # DELETE /api/skaner/stage/{session_id} — wyczyść sesję stagingu (anulowanie)
            m = re.match(r'^/api/skaner/stage/([^/]+)$', path)
            if m:
                sid = urllib.parse.unquote(m.group(1))
                if not skaner_dev:
                    self._error(500, 'Moduł skaner_device niezaładowany'); return
                from pathlib import Path as _P
                sdir = skaner_dev.SCAN_TMP_DIR / sid
                skaner_dev.cleanup_session(str(sdir))
                self._json({'status': 'ok', 'deleted': sid})
                return

            # DELETE /api/case/{id}/artefakt?p=<relPath> — usuń artefakt (md+json+docx)
            m = re.match(r'^/api/case/([^/]+)/artefakt$', path)
            if m:
                if not artefakty_mod:
                    self._error(500, 'Moduł artefakty niezaładowany'); return
                cid = urllib.parse.unquote(m.group(1))
                _, case = self._find_case(cid)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {cid}'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                rel = (q.get('p') or [''])[0]
                if not rel:
                    self._error(400, 'Brak parametru p'); return
                ok = artefakty_mod.delete_artefakt(case.get('folder'), rel)
                if not ok:
                    self._error(404, f'Plik nie znaleziony: {rel}'); return
                # Usuń też wpis z vault.cases[].artefakty[] (match po pliku)
                with VAULT_LOCK:
                    if VAULT.exists():
                        try:
                            v = json.loads(VAULT.read_text(encoding='utf-8'))
                            for c in v.get('cases', []):
                                if c.get('id') == cid or c.get('folder') == case.get('folder'):
                                    arts = c.get('artefakty', [])
                                    c['artefakty'] = [a for a in arts
                                        if (a.get('plik_md') != rel and a.get('plik_docx') != rel and a.get('plik_json') != rel)]
                                    c['liczba_artefaktow'] = len(c['artefakty'])
                                    break
                            tmp = VAULT.with_suffix('.tmp')
                            tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
                            tmp.replace(VAULT)
                        except Exception as e:
                            # Plik artefaktu już usunięto, ale vault.cases[].artefakty[]
                            # NIE został zaktualizowany → desynchronizacja. Nie połykamy cicho:
                            # log + 500 (operator/UI musi wiedzieć, że vault i dysk się rozjechały).
                            _audit_log('artefakt_vault_desync', f'{cid} | {rel} | {type(e).__name__}: {e}')
                            self._error(500, f'ARTEFAKT_VAULT_DESYNC: plik usunięty, ale wpis vault nie został zaktualizowany ({type(e).__name__})')
                            return
                _audit_log('artefakt_delete', f'{cid} | {rel}')
                self._json({'status': 'ok', 'deleted': rel})
                return

            # DELETE /api/case/{id} — usuń CAŁĄ sprawę z aplikacji.
            # Bezpiecznie: wpis znika z vault (z backupem vault przed zapisem),
            # a folder akt jest przenoszony do SPRAWY_DIR/_usuniete/<ts>_<folder>
            # (prefiks _ → reindeks i skan spójności go ignorują; do odzyskania ręcznie).
            m = re.match(r'^/api/case/([^/]+)$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                with VAULT_LOCK:
                    if not VAULT.exists():
                        self._error(404, 'vault missing'); return
                    v = json.loads(VAULT.read_text(encoding='utf-8'))
                    target = None
                    for c in v.get('cases', []):
                        if c.get('id') == case_id or c.get('folder') == case_id:
                            target = c; break
                    if not target:
                        self._error(404, f'Sprawa nie znaleziona: {case_id}'); return
                    folder = target.get('folder') or ''
                    # 1. Backup vault przed operacją
                    ts = datetime.now().strftime('%Y%m%d_%H%M%S')
                    try:
                        shutil.copy2(VAULT, BACKUP_DIR / f'vault_{ts}_przed_usunieciem.json')
                    except Exception:
                        pass
                    # 2. Usuń wpis z vault
                    v['cases'] = [c for c in v.get('cases', []) if c is not target]
                    v['liczba_spraw'] = len(v['cases'])
                    tmp = VAULT.with_suffix('.tmp')
                    tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
                    tmp.replace(VAULT)
                # 3. Przenieś folder akt do _usuniete (poza lockiem — operacja dyskowa)
                moved = ''
                if folder:
                    src = SPRAWY_DIR / folder
                    if src.exists() and src.is_dir():
                        dst_dir = SPRAWY_DIR / '_usuniete'
                        dst_dir.mkdir(parents=True, exist_ok=True)
                        dst = dst_dir / f'{ts}_{folder}'
                        try:
                            shutil.move(str(src), str(dst))
                            moved = str(dst)
                        except Exception as e:
                            moved = f'BLAD przenoszenia: {e}'
                _audit_log('case_delete', f'{case_id} | folder={folder} | moved={bool(moved)}')
                self._json({'status': 'ok', 'deleted': case_id, 'folder_przeniesiony_do': moved})
                return

            # DELETE /api/lex/{id} — usuń materiał LEX
            m = re.match(r'^/api/lex/([^/]+)$', path)
            if m:
                if not lex_mod:
                    self._error(500, 'Moduł lex niezaładowany'); return
                lid = urllib.parse.unquote(m.group(1))
                ok = lex_mod.delete_item(lid)
                if ok:
                    _audit_log('lex_delete', lid)
                    self._json({'status': 'ok', 'deleted': lid})
                else:
                    self._error(404, f'LEX item nie znaleziony: {lid}')
                return

            # DELETE /api/case/{case_id}/document/{doc_id} — usuń dokument ze sprawy.
            # Plik fizyczny przenoszony do _backups (nie kasowany trwale), wpis usuwany z vault.cases[].dokumenty.
            m = re.match(r'^/api/case/([^/]+)/document/([^/]+)$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                doc_id = urllib.parse.unquote(m.group(2))
                self._delete_case_document(case_id, doc_id)
                return

            # ─── PHASE 2: nowe moduły — DELETE endpointy ───────────────
            # DELETE /api/poczta/kontakty?id=...
            if path == '/api/poczta/kontakty':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                kid = q.get('id', [''])[0]
                if not kid: self._error(400, 'Brak id'); return
                self._json(poczta_mod.delete_kontakt(kid)); return

            # DELETE /api/poczta/tagi?id=...
            if path == '/api/poczta/tagi':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                tid = q.get('id', [''])[0]
                if not tid: self._error(400, 'Brak id'); return
                self._json(poczta_mod.delete_tag(tid)); return

            # DELETE /api/poczta/snippets?id=...
            if path == '/api/poczta/snippets':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                sid = q.get('id', [''])[0]
                if not sid: self._error(400, 'Brak id'); return
                self._json(poczta_mod.delete_snippet(sid)); return

            # DELETE /api/poczta/signatures?acct=X&id=Y
            if path == '/api/poczta/signatures':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                self._json(poczta_mod.delete_signature(
                    q.get('acct', [''])[0], q.get('id', [''])[0])); return

            # DELETE /api/poczta/virtual?id=...
            if path == '/api/poczta/virtual':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                vid = q.get('id', [''])[0]
                if not vid: self._error(400, 'Brak id'); return
                self._json(poczta_mod.delete_virtual_folder(vid)); return

            self._error(404, f'Not found: DELETE {path}')
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault chwilowo zablokowany przez inny zapis — ponów żądanie')
            return
        except Exception as e:
            self._error(500, f'Server error: {e}')

    def do_GET(self):
        try:
            path = urllib.parse.urlparse(self.path).path
            # Strona logowania (publiczna)
            if path == '/login':
                try:
                    self._set_headers(200, 'text/html; charset=utf-8')
                    self.wfile.write(_LOGIN_PAGE.encode('utf-8'))
                except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                    pass
                return
            if self._guard(path):
                return
            # ── WARSTWA TABLICY TRAS (nowe endpointy) — addytywnie PRZED if-chain ──
            # _guard już przeszedł (fail-closed). Tablica niesie nowe trasy N7/N8 z
            # jawnym wymaga_auth; brak wpisu → spada do istniejącego if-chain niżej.
            _r, _m = _route_dopasuj('GET', path)
            if _r is not None:
                if _r['wymaga_auth'] and self._guard(path):
                    return   # defensywnie (już bramkowane wyżej) — fail-closed
                getattr(self, _r['handler'])(*_m.groups())
                return
            # ROOT → Hub HTML
            if path == '/' or path == '/index.html':
                self._serve_file(HUB_HTML)
                return
            # Vault
            # /vault.json → wersja ODCHUDZONA (bez ocr_text) dla szybkiego bootstrapu UI.
            if path == '/vault.json':
                if not VAULT.exists():
                    self._error(404, 'vault.json not found - run /api/reindex')
                    return
                self._serve_vault_slim()
                return
            # /api/vault, /api/vault-full → PEŁNY vault (z ocr_text) — dla widoku Akt/wyszukiwarki.
            if path == '/api/vault' or path == '/api/vault-full':
                if not VAULT.exists():
                    self._error(404, 'vault.json not found - run /api/reindex')
                    return
                self._serve_file(VAULT)
                return
            # Health
            if path == '/api/health':
                # AUDYT U-2: publicznie wyłącznie {status:"ok"}. Ścieżki/topologia
                # (sprawy_dir, outbox_dir, *_exists, czas, nazwa konta) ujawniane
                # dopiero po zalogowaniu. Bramkujemy realnym wymuszeniem logowania
                # (DANACO_REQUIRE_LOGIN) — lokalnie (gate off) zawsze pełny payload.
                hp = {'status': 'ok'}
                if (not DANACO_REQUIRE_LOGIN) or self._is_authed():
                    hp.update({
                        'sprawy_dir': str(SPRAWY_DIR),
                        'sprawy_exists': SPRAWY_DIR.exists(),
                        'vault_exists': VAULT.exists(),
                        'outbox_dir': str(OUTBOX_DIR),
                        'outbox_exists': OUTBOX_DIR.exists(),
                        'time': datetime.now(timezone.utc).isoformat(),
                    })
                self._json(hp)
                return

            # /api/outbox/list — lista artefaktów Claude w folderze Pobrane
            if path == '/api/outbox/list':
                self._serve_outbox_list()
                return

            # /api/outbox/read?file=<name> — treść pliku artefaktu
            if path == '/api/outbox/read':
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                fname = (qs.get('file') or [''])[0]
                self._serve_outbox_read(fname)
                return

            # DanacoMost — GET skrzynek MCP (obieg dwukierunkowy z silnikiem przez Claude)
            # /api/outbox-mcp — odpowiedzi silnika (wynik zleceń); /api/inbox-mcp — kolejka zleceń
            if path == '/api/outbox-mcp':
                self._json({'items': _mcp_lista(MCP_OUTBOX)})
                return
            if path == '/api/inbox-mcp':
                self._json({'items': _mcp_lista(MCP_INBOX)})
                return

            # ─── N7 DANACO PULPIT (GET /api/pulpit), N5 DANACO WOKANDA
            #     (GET /api/wokanda) i N8 DANACO CHAT (SSE GET /czat/stream/<user_id>)
            #     są dyspozycjonowane przez WARSTWĘ TABLICY TRAS na początku do_GET
            #     (_ROUTES_NOWE / _route_dopasuj). Tu nie ma gałęzi if — jeden punkt
            #     dyspozycji = brak ryzyka rozjazdu.

            # ─── Zaległe wyniki Claude — hurtowe pobranie ───────────────
            # Marker czasu ostatniego pobrania: _backups/.marker_zalegle (epoch float).
            # /api/zalegle-info → lista plików nowszych niż marker (bez pobierania)
            # /api/zalegle-zip  → ZIP tych plików + aktualizacja markera
            if path == '/api/zalegle-info' or path == '/api/zalegle-zip':
                marker_f = BACKUP_DIR / '.marker_zalegle'
                try:
                    marker = float(marker_f.read_text().strip()) if marker_f.exists() else 0.0
                except Exception:
                    marker = 0.0
                zalegle = []  # (sciezka_w_zip, Path)
                # 1. Odpowiedzi silnika (_mcp_outbox)
                if MCP_OUTBOX.is_dir():
                    for p in sorted(MCP_OUTBOX.glob('*.json')):
                        if p.stat().st_mtime > marker:
                            zalegle.append(('outbox/' + p.name, p))
                # 2. Artefakty Claude w sprawach (_claude/**)
                if SPRAWY_DIR.exists():
                    for case_dir in SPRAWY_DIR.iterdir():
                        if not case_dir.is_dir() or case_dir.name.startswith(('_', '.')):
                            continue
                        cl = case_dir / '_claude'
                        if not cl.is_dir():
                            continue
                        for fp in cl.rglob('*'):
                            if fp.is_file() and fp.stat().st_mtime > marker:
                                rel = fp.relative_to(SPRAWY_DIR)
                                zalegle.append((str(rel).replace('\\', '/'), fp))
                if path == '/api/zalegle-info':
                    self._json({
                        'marker': datetime.fromtimestamp(marker).isoformat() if marker else None,
                        'liczba': len(zalegle),
                        'pliki': [z[0] for z in zalegle[:200]],
                    })
                    return
                # ZIP
                import io as _io, zipfile as _zipfile
                buf = _io.BytesIO()
                with _zipfile.ZipFile(buf, 'w', _zipfile.ZIP_DEFLATED) as zf:
                    for arc, fp in zalegle:
                        try:
                            zf.write(fp, arc)
                        except Exception:
                            pass
                data = buf.getvalue()
                # Aktualizuj marker DOPIERO po zbudowaniu archiwum
                try:
                    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
                    marker_f.write_text(str(time.time()), encoding='utf-8')
                except Exception:
                    pass
                _audit_log('zalegle_zip', f'plikow={len(zalegle)} rozmiar={len(data)}')
                try:
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/zip')
                    fname = 'Claude_zalegle_' + datetime.now().strftime('%Y%m%d_%H%M') + '.zip'
                    self.send_header('Content-Disposition', f'attachment; filename="{fname}"')
                    self.send_header('Content-Length', str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                    pass
                return
            # /api/case/{id}/pismo/{pid}/docx — wygeneruj DOCX pisma
            m = re.match(r'^/api/case/([^/]+)/pismo/([^/]+)/docx$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                pismo_id = urllib.parse.unquote(m.group(2))
                self._serve_pismo_docx(case_id, pismo_id, with_komparycja=True)
                return

            # /api/case/{id}/pismo/{pid}/docx_raw — DOCX bez komparycji (sama treść)
            m = re.match(r'^/api/case/([^/]+)/pismo/([^/]+)/docx_raw$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                pismo_id = urllib.parse.unquote(m.group(2))
                self._serve_pismo_docx(case_id, pismo_id, with_komparycja=False)
                return

            # /api/case/{id}/memorandum/docx — memorandum klient z danych sprawy
            m = re.match(r'^/api/case/([^/]+)/memorandum/docx$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._serve_memorandum_docx(case_id)
                return

            # BLOK 5: GET /api/case/{id}/spis-akt.docx — spis akt sprawy jako DOCX
            m = re.match(r'^/api/case/([^/]+)/spis-akt\.docx$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._serve_spis_akt_docx(case_id)
                return

            # BLOK 5: GET /api/case/{id}/archive.zip — pełne archiwum sprawy (pliki + meta.json)
            m = re.match(r'^/api/case/([^/]+)/archive\.zip$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._serve_case_archive_zip(case_id)
                return

            # /api/case/{id}/watki — agregacja wątków pism w sprawie
            m = re.match(r'^/api/case/([^/]+)/watki$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._serve_watki(case_id)
                return

            # /api/case/{id}/attachments — lista załączników z folderu sprawy
            m = re.match(r'^/api/case/([^/]+)/attachments$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._serve_attachments(case_id)
                return

            # /api/case/{id}/attachment-content?path=... — odczyt zawartości pliku
            m = re.match(r'^/api/case/([^/]+)/attachment-content$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                rel = (qs.get('path', [''])[0] or '').strip()
                self._serve_attachment_content(case_id, rel)
                return

            # /api/case/{id}/akta-tekst.md — pełna treść dokumentów akt jako
            # plain text. Krytyczne dla wywołań Claude.ai: bez tego Agent-1
            # nie ma materiału do ekstrakcji faktów z pinpointami.
            # 13-decyzje-serwer-hub.md §Akta sprawy jako tekst.
            m = re.match(r'^/api/case/([^/]+)/akta-tekst\.md$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                max_chars = int(qs.get('max_chars',['120000'])[0] or '120000')
                self._serve_akta_tekst(case_id, max_chars=max_chars)
                return

            # /api/pismo-typy — meta: lista znanych typów pism
            if path == '/api/pismo-typy':
                self._json({'typy': [{'k': k, 'lab': v['lab'], 'role': v['role']} for k, v in PISMO_TYPY.items()]})
                return

            # /api/pismo/szablony-docx — dostępność szablonów DOCX pluginu (Pismo Studio)
            if path == '/api/pismo/szablony-docx':
                if not pismo_szablon_mod:
                    self._error(500, 'Moduł pismo_szablon niezaładowany'); return
                self._json(pismo_szablon_mod.szablony_info())
                return

            # /api/pismo/szablon-tresc?wariant=pelny|krotki — treść szablonu DOCX
            # pluginu skonwertowana do HTML edytora (struktura A–J, placeholdery [..]).
            if path == '/api/pismo/szablon-tresc':
                if not pismo_szablon_mod:
                    self._error(500, 'Moduł pismo_szablon niezaładowany'); return
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                wariant = (qs.get('wariant', ['pelny'])[0] or 'pelny').strip()
                fp = pismo_szablon_mod.szablon_path(wariant)
                if not fp:
                    self._error(404, f'Szablon DOCX niedostępny (wariant={wariant}). '
                                     f'Katalog: {pismo_szablon_mod.szablony_dir()}'); return
                # Tryb wierny (LibreOffice) — pełne zachowanie układu szablonu;
                # ?tryb=prosty wymusza starą ekstrakcję strukturalną.
                tryb_q = (qs.get('tryb', [''])[0] or '').strip()
                if tryb_q != 'prosty' and konwerter_lo_mod and konwerter_lo_mod.dostepny():
                    try:
                        html = konwerter_lo_mod.docx_to_html_wierny(fp.read_bytes())
                        self._json({'status': 'ok', 'wariant': wariant, 'plik': fp.name,
                                    'html': html, 'tryb': 'wierny'})
                        return
                    except Exception as e:
                        print(f'[konwerter_lo] szablon-tresc fallback: {e}')
                if not docx_to_html:
                    self._error(500, 'docx_minimal niedostępny'); return
                html = docx_to_html(fp.read_bytes())
                self._json({'status': 'ok', 'wariant': wariant, 'plik': fp.name, 'html': html})
                return

            # /api/case/{id}/komentarze-pisma — komentarze operatora do pisma
            # (plik <sprawa>/komentarze_pisma.json — widoczny dla silnika/Claude)
            m = re.match(r'^/api/case/([^/]+)/komentarze-pisma$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                # audyt v2 #48: czysty GET (odczyt) → blokada read-only (fail_closed=False),
                # by kontencja >10 s degradowała łagodnie zamiast 503.
                with VAULT_LOCK_RO:
                    _, case = self._find_case(case_id)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {case_id}'); return
                fp = SPRAWY_DIR / (case.get('folder') or case_id) / 'komentarze_pisma.json'
                if fp.is_file():
                    try:
                        self._json(json.loads(fp.read_text(encoding='utf-8')))
                    except Exception as e:
                        self._error(500, f'Plik komentarzy uszkodzony: {e}')
                else:
                    self._json({'komentarze': [], 'aktualizacja': None})
                return

            # /api/settings — odczyt globalnych ustawień aplikacji
            if path == '/api/settings':
                # F-02: NIE wystawiamy materiału wrażliwego w payloadzie ustawień.
                # webauthn.pin_hash (hash PIN) i webauthn.credentials (klucze passkey)
                # mają dedykowane endpointy /api/auth/* — tu zwracamy głęboką kopię bez nich.
                _cfg = json.loads(json.dumps(_load_settings()))  # deep copy (JSON-serializowalne)
                _wa = _cfg.get('webauthn')
                if isinstance(_wa, dict):
                    _wa.pop('pin_hash', None)
                    _wa.pop('credentials', None)
                    # Zostaw tylko bezpieczne statusy (bool) zamiast surowych sekretów.
                    _wa['pin_set'] = bool((_load_settings().get('webauthn') or {}).get('pin_hash'))
                    _wa['webauthn_available'] = len((_load_settings().get('webauthn') or {}).get('credentials') or []) > 0
                self._json(_cfg)
                return

            # /api/szablony — lista wszystkich szablonów (z folderu szablony/)
            if path == '/api/szablony':
                self._list_szablony()
                return

            # /api/szablony/{nazwa}/render?case_id=X — szablon z podstawionymi placeholderami
            # ({{SYGNATURA}}, {{REZIM}}, {{SAD_ORGAN}}, {{STRONY}}, {{ROLA_OPERATORA}}, {{ETAP}},
            #  {{RYGOR}}, {{TERMIN_ROZPRAWY}}, {{WERSJA_NASTEPNA}}, {{POPRZEDNIA_WERSJA}}, {{SYGNATURA_SAFE}}).
            # Zwraca: {meta, tresc_renderowana, podstawienia_uzyte}.
            m = re.match(r'^/api/szablony/([^/]+)/render$', path)
            if m:
                nazwa = urllib.parse.unquote(m.group(1))
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                case_id = (q.get('case_id', [''])[0] or '').strip()
                self._render_szablon(nazwa, case_id)
                return

            # /api/szablony/{nazwa} — odczyt konkretnego szablonu
            m = re.match(r'^/api/szablony/([^/]+)$', path)
            if m:
                nazwa = urllib.parse.unquote(m.group(1))
                self._serve_szablon(nazwa)
                return

            # /api/analityka — przeliczone statystyki (cache-busted, świeże)
            if path == '/api/analityka':
                self._serve_analityka()
                return

            # /api/audit-log — odczyt dziennika audytowego (ostatnie N linii)
            if path == '/api/audit-log':
                self._serve_audit_log()
                return

            # ─── SKANER OCR ──────────────────────────────────────
            if path == '/api/skaner/capabilities':
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                caps = skaner_mod.detect_capabilities()
                caps['hints'] = skaner_mod.install_hints()
                # Dodaj informacje o urządzeniu WIA
                caps['wia_available'] = bool(skaner_dev and skaner_dev.IS_WINDOWS and skaner_dev.PS_AVAILABLE)
                self._json(caps); return

            # /api/skaner/devices — lista skanerów WIA
            if path == '/api/skaner/devices':
                if not skaner_dev:
                    self._error(500, 'Moduł skaner_device niezaładowany'); return
                self._json(skaner_dev.list_devices()); return

            # /api/skaner/hotfolder/status — stan hot-folder watch
            if path == '/api/skaner/hotfolder/status':
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                self._json(skaner_mod.hotfolder_status()); return

            # /api/skaner/registry.docx — rejestr repo do DOCX
            if path == '/api/skaner/registry.docx':
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                data = skaner_mod.export_registry_docx()
                if not data:
                    self._error(500, 'Rejestr nieudany'); return
                ts = datetime.now().strftime('%Y%m%d_%H%M')
                fname = f'Rejestr_skanera_{ts}.docx'
                self.send_response(200)
                self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
                self.send_header('Content-Disposition', f'attachment; filename="{fname}"')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return

            # /api/skaner/upload/{id}/export.zip — paczka ZIP (oryginał + OCR + meta + eksport)
            m = re.match(r'^/api/skaner/upload/([^/]+)/export\.zip$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                data = skaner_mod.export_upload_zip(uid)
                if not data:
                    self._error(404, 'Upload nie znaleziony lub błąd ZIP'); return
                u = skaner_mod.get_upload(uid) or {}
                nazwa = re.sub(r'[^A-Za-z0-9._\-]+', '_', (u.get('metadane', {}).get('nazwa_robocza') or u.get('oryg_nazwa') or uid))[:60]
                fname = f'{nazwa}.zip'
                self.send_response(200)
                self.send_header('Content-Type', 'application/zip')
                self.send_header('Content-Disposition', f'attachment; filename="{fname}"')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return

            # /api/skaner/stage/{session_id}/info — informacje o sesji stagingu
            m = re.match(r'^/api/skaner/stage/([^/]+)/info$', path)
            if m:
                sid = urllib.parse.unquote(m.group(1))
                if not skaner_dev:
                    self._error(500, 'Moduł skaner_device niezaładowany'); return
                from pathlib import Path as _P
                sdir = skaner_dev.SCAN_TMP_DIR / sid
                self._json(skaner_dev.stage_session_info(str(sdir))); return

            # /api/skaner/stage/{session_id}/page/{filename} — serwowanie strony lub miniatury
            m = re.match(r'^/api/skaner/stage/([^/]+)/page/([^/]+)$', path)
            if m:
                sid = urllib.parse.unquote(m.group(1))
                fname = urllib.parse.unquote(m.group(2))
                if not skaner_dev:
                    self._error(500, 'Moduł skaner_device niezaładowany'); return
                fp = skaner_dev.stage_serve_page(sid, fname)
                if not fp:
                    self._error(404, 'Strona nie znaleziona'); return
                self._serve_file(fp); return

            if path == '/api/skaner/uploads':
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                self._json({'uploads': skaner_mod.list_uploads()}); return

            # ─── BIBLIOTEKA (wzory pism + materiały pomocnicze) ───
            # GET /api/biblioteka/list?kind=wzory|materialy
            if path == '/api/biblioteka/list':
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                kind = (qs.get('kind') or [None])[0]
                self._json({'items': biblioteka_mod.list_items(kind)}); return

            # GET /api/biblioteka/file/{id}[?dl=1] — surowy plik (podgląd/druk/pobranie)
            m = re.match(r'^/api/biblioteka/file/([^/]+)$', path)
            if m:
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                item_id = urllib.parse.unquote(m.group(1))
                it = biblioteka_mod.get_item(item_id)
                fp = biblioteka_mod.item_path(item_id)
                if not it or not fp:
                    self._error(404, 'Plik nie znaleziony'); return
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                dl = (qs.get('dl') or ['0'])[0] == '1'
                ctype = CONTENT_TYPES.get(it.get('ext', ''), 'application/octet-stream')
                data = fp.read_bytes()
                self.send_response(200)
                self.send_header('Content-Type', ctype)
                if dl:
                    fn = urllib.parse.quote(it.get('oryg_nazwa') or fp.name)
                    self.send_header('Content-Disposition', f"attachment; filename*=UTF-8''{fn}")
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data); return

            # GET /api/biblioteka/file/{id}/pdf — DOCX→PDF (podgląd/druk docx)
            m = re.match(r'^/api/biblioteka/file/([^/]+)/pdf$', path)
            if m:
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                item_id = urllib.parse.unquote(m.group(1))
                pdf = biblioteka_mod.to_pdf_bytes(item_id)
                if not pdf:
                    self._error(503, 'Konwersja do PDF niedostępna (zainstaluj LibreOffice) lub typ niewspierany'); return
                self.send_response(200)
                self.send_header('Content-Type', 'application/pdf')
                self.send_header('Content-Length', str(len(pdf)))
                self.end_headers()
                self.wfile.write(pdf); return

            # GET /api/biblioteka/file/{id}/html — treść do edytora (DOCX→HTML)
            m = re.match(r'^/api/biblioteka/file/([^/]+)/html$', path)
            if m:
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                item_id = urllib.parse.unquote(m.group(1))
                # DOCX → tryb wierny (LibreOffice): tabele/ramki wzorów sądowych
                # zachowane 1:1; ?tryb=prosty wymusza starą ekstrakcję.
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                tryb_q = (qs.get('tryb', [''])[0] or '').strip()
                it_h = biblioteka_mod.get_item(item_id)
                fp_h = biblioteka_mod.item_path(item_id)
                if (it_h and fp_h and it_h.get('ext') == '.docx' and tryb_q != 'prosty'
                        and konwerter_lo_mod and konwerter_lo_mod.dostepny()):
                    try:
                        html = konwerter_lo_mod.docx_to_html_wierny(fp_h.read_bytes())
                        self._json({'html': html, 'tryb': 'wierny'}); return
                    except Exception as e:
                        print(f'[konwerter_lo] biblioteka/html fallback: {e}')
                html = biblioteka_mod.get_html(item_id)
                if html is None:
                    self._error(415, 'Ten typ pliku nie jest edytowalny w przeglądarce'); return
                self._json({'html': html}); return

            # ─── LEX (biblioteka materiałów prawnych) ───
            if path == '/api/lex/items':
                if not lex_mod:
                    self._error(500, 'Moduł lex niezaładowany'); return
                self._json({'items': lex_mod.list_items(), 'kategorie': list(lex_mod.KATEGORIE)}); return

            # ─── POCZTA (klient mailowy IMAP/SMTP) ───────────────────────
            # GET /poczta — serwuje aplikację klienta
            if path == '/poczta':
                fp = BASE / 'poczta_app.html'
                if fp.exists():
                    self._serve_file(fp); return
                self._error(404, 'poczta_app.html nie znaleziony'); return
            # GET /poczta_client.js — JS klienta
            if path == '/poczta_client.js':
                fp = BASE / 'poczta_client.js'
                if fp.exists():
                    self._serve_file(fp); return
                self._error(404); return
            # GET /poczta_client.css — CSS klienta
            if path == '/poczta_client.css':
                fp = BASE / 'poczta_client.css'
                if fp.exists():
                    self._serve_file(fp); return
                self._error(404); return

            # GET /assets/... — fonty, ikony, statyczne zasoby
            # Dozwolone tylko pliki wewnątrz katalogu BASE/assets, bez path traversal
            if path.startswith('/assets/'):
                rel = path[len('/assets/'):]
                # Blokuj próby path traversal
                if '..' in rel or rel.startswith('/') or rel.startswith('\\'):
                    self._error(403, 'Forbidden'); return
                fp = (BASE / 'assets' / rel).resolve()
                # Upewnij się że plik jest faktycznie pod BASE/assets/
                assets_root = (BASE / 'assets').resolve()
                try:
                    fp.relative_to(assets_root)
                except ValueError:
                    self._error(403, 'Forbidden'); return
                if fp.exists() and fp.is_file():
                    # Cache headers dla fontów/ikon (1 tydzień)
                    self._serve_file(fp); return
                self._error(404, f'Asset not found: {rel}'); return

            # GET /favicon.ico — ikonka karty przeglądarki
            if path == '/favicon.ico':
                fp = BASE / 'assets' / 'favicon.ico'
                if fp.exists():
                    self._serve_file(fp); return
                # Fallback — pusta odpowiedź (lepsze niż 404 spamujące konsolę)
                self._set_headers(204, 'image/x-icon')
                return
            # GET /api/poczta/presets — lista presetów dostawców
            if path == '/api/poczta/presets':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                self._json({'presets': poczta_mod.PROVIDER_PRESETS}); return
            # GET /api/poczta/accounts — lista kont (bez haseł)
            if path == '/api/poczta/accounts':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                self._json({'accounts': poczta_mod.load_konta()}); return
            # GET /api/poczta/folders?acct=X
            if path == '/api/poczta/folders':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                if not acct_id: self._error(400, 'Brak parametru acct'); return
                self._json({'folders': poczta_mod.list_folders(acct_id)}); return
            # GET /api/poczta/messages?acct=X&folder=INBOX&limit=50&offset=0&search=foo
            if path == '/api/poczta/messages':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                folder = (q.get('folder', ['INBOX'])[0] or 'INBOX').strip()
                limit = int(q.get('limit', ['50'])[0] or 50)
                offset = int(q.get('offset', ['0'])[0] or 0)
                search = (q.get('search', [''])[0] or '').strip()
                if not acct_id: self._error(400, 'Brak parametru acct'); return
                self._json(poczta_mod.fetch_folder(acct_id, folder, limit, offset, search)); return
            # GET /api/poczta/message?acct=X&folder=INBOX&uid=Y
            if path == '/api/poczta/message':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                folder = (q.get('folder', ['INBOX'])[0] or 'INBOX').strip()
                uid = (q.get('uid', [''])[0] or '').strip()
                if not acct_id or not uid: self._error(400, 'Brak acct/uid'); return
                self._json(poczta_mod.fetch_message(acct_id, folder, uid)); return
            # GET /api/poczta/attachment?acct=X&folder=...&uid=Y&index=N
            if path == '/api/poczta/attachment':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                folder = (q.get('folder', ['INBOX'])[0] or 'INBOX').strip()
                uid = (q.get('uid', [''])[0] or '').strip()
                index = int(q.get('index', ['0'])[0] or 0)
                if not acct_id or not uid: self._error(400, 'Brak acct/uid'); return
                att = poczta_mod.fetch_attachment(acct_id, folder, uid, index)
                if not att: self._error(404, 'Załącznik nie znaleziony'); return
                ctype = att.get('content_type', 'application/octet-stream')
                self._set_headers(200, ctype, {
                    'Content-Disposition': _safe_content_disposition(att['filename'], 'attachment')
                })
                self.wfile.write(att['bytes'])
                return
            # GET /api/poczta/signature?acct=X
            if path == '/api/poczta/signature':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                if not acct_id: self._error(400, 'Brak acct'); return
                self._json({'html': poczta_mod.load_signature(acct_id)}); return
            # GET /api/poczta/prefs?acct=X — wczytaj preferencje
            if path == '/api/poczta/prefs':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                self._json({'prefs': poczta_mod.load_prefs(acct_id)}); return
            # GET /api/poczta/rules?acct=X — wczytaj reguły
            if path == '/api/poczta/rules':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                self._json({'rules': poczta_mod.load_rules(acct_id)}); return
            # GET /api/poczta/search?acct=X&folder=Y&q=text — fulltext search
            if path == '/api/poczta/search':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                folder = (q.get('folder', ['INBOX'])[0] or 'INBOX').strip()
                query = (q.get('q', [''])[0] or '').strip()
                if not acct_id or not query: self._error(400, 'Brak acct/q'); return
                self._json(poczta_mod.search_fulltext(acct_id, folder, query)); return
            # GET /api/poczta/unread?acct=X&folder=Y — liczba nieprzeczytanych
            if path == '/api/poczta/unread':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                folder = (q.get('folder', ['INBOX'])[0] or 'INBOX').strip()
                self._json({'count': poczta_mod.get_unread_count(acct_id, folder)}); return
            # GET /api/poczta/export?acct=X&folder=Y — eksport mbox
            if path == '/api/poczta/export':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                folder = (q.get('folder', ['INBOX'])[0] or 'INBOX').strip()
                if not acct_id: self._error(400, 'Brak acct'); return
                data = poczta_mod.export_folder_mbox(acct_id, folder)
                if data is None: self._error(500, 'Eksport nieudany'); return
                fname = f'{folder.replace("/","_")}.mbox'
                self._set_headers(200, 'application/mbox', {
                    'Content-Disposition': _safe_content_disposition(fname, 'attachment')
                })
                self.wfile.write(data)
                return

            # ─── PHASE 2: nowe moduły — GET endpointy ──────────────────
            # GET /api/poczta/kontakty — lista wszystkich kontaktów
            if path == '/api/poczta/kontakty':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                self._json({'kontakty': poczta_mod.load_kontakty()}); return

            # GET /api/poczta/kontakty/autocomplete?q=jan
            if path == '/api/poczta/kontakty/autocomplete':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                prefix = (q.get('q', [''])[0] or '').strip()
                limit = int(q.get('limit', ['10'])[0] or 10)
                self._json({'wyniki': poczta_mod.autocomplete_adresy(prefix, limit)}); return

            # GET /api/poczta/kontakty/export-vcf
            if path == '/api/poczta/kontakty/export-vcf':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                content = poczta_mod.export_kontakty_vcf()
                self._set_headers(200, 'text/vcard; charset=utf-8', {
                    'Content-Disposition': _safe_content_disposition('kontakty.vcf', 'attachment'),
                })
                self.wfile.write(content.encode('utf-8'))
                return

            # GET /api/poczta/tagi — definicje + przypisania
            if path == '/api/poczta/tagi':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                self._json(poczta_mod.load_tagi()); return

            # GET /api/poczta/tagi/for?acct=X&folder=Y&uid=Z
            if path == '/api/poczta/tagi/for':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                self._json({'tagi': poczta_mod.get_tags_for(
                    q.get('acct', [''])[0], q.get('folder', [''])[0], q.get('uid', [''])[0])})
                return

            # GET /api/poczta/pin — wszystkie przypięte
            if path == '/api/poczta/pin':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                self._json(poczta_mod.load_pin()); return

            # GET /api/poczta/snooze?acct=X&folder=Y
            if path == '/api/poczta/snooze':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = q.get('acct', [''])[0]; folder = q.get('folder', [''])[0]
                if acct_id and folder:
                    self._json({'snoozed': poczta_mod.get_snoozed_for_folder(acct_id, folder)})
                else:
                    self._json(poczta_mod.load_snooze())
                return

            # GET /api/poczta/blocklist
            if path == '/api/poczta/blocklist':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                self._json({'lista': poczta_mod.load_blocklist()}); return

            # GET /api/poczta/mute
            if path == '/api/poczta/mute':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                self._json({'lista': poczta_mod.load_mute()}); return

            # GET /api/poczta/snippets
            if path == '/api/poczta/snippets':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                self._json({'snippety': poczta_mod.load_snippets()}); return

            # GET /api/poczta/signatures?acct=X — lista wszystkich stopek
            if path == '/api/poczta/signatures':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = q.get('acct', [''])[0]
                self._json({'signatures': poczta_mod.list_signatures(acct_id)}); return

            # GET /api/poczta/kolejka — lista zaplanowanych wysyłek
            if path == '/api/poczta/kolejka':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                self._json({'kolejka': poczta_mod.load_kolejka()}); return

            # GET /api/poczta/virtual — wirtualne foldery
            if path == '/api/poczta/virtual':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                self._json({'virtual': poczta_mod.load_virtual_folders()}); return

            # GET /api/poczta/duplikaty?acct=X — znajdź duplikaty folderów
            if path == '/api/poczta/duplikaty':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                if not acct_id: self._error(400, 'Brak acct'); return
                self._json(poczta_mod.find_duplicate_folders(acct_id)); return

            # GET /api/poczta/export-pdf?acct=X&folder=Y[&uid=Z][&thread=msgid][&scope=folder]
            # uid → pojedynczy mail; thread → wątek; scope=folder lub brak uid → cała historia
            if path == '/api/poczta/export-pdf':
                if not poczta_pdf_mod:
                    self._error(500, 'Moduł eksportu PDF niezaładowany (brak fpdf2)'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                folder = (q.get('folder', ['INBOX'])[0] or 'INBOX').strip()
                uid = (q.get('uid', [''])[0] or '').strip()
                thread = (q.get('thread', [''])[0] or '').strip()
                scope = (q.get('scope', [''])[0] or '').strip()
                limit = int(q.get('limit', ['200'])[0] or 200)
                if not acct_id: self._error(400, 'Brak acct'); return
                try:
                    if thread:
                        data = poczta_pdf_mod.export_thread_pdf(acct_id, folder, thread)
                        fname = f'watek_{folder.replace("/","_").replace(".","_")}.pdf'
                    elif uid and scope != 'folder':
                        data = poczta_pdf_mod.export_message_pdf(acct_id, folder, uid)
                        fname = f'wiadomosc_{uid}.pdf'
                    else:
                        data = poczta_pdf_mod.export_folder_pdf(acct_id, folder, limit=limit)
                        fname = f'historia_{folder.replace("/","_").replace(".","_")}.pdf'
                    if not data:
                        self._error(404, 'Brak danych do eksportu (pusta wiadomość/folder)'); return
                    self._set_headers(200, 'application/pdf', {
                        'Content-Disposition': _safe_content_disposition(fname, 'attachment'),
                    })
                    self.wfile.write(data)
                    _audit_log('poczta_export_pdf', f'{acct_id} | {folder} | uid={uid} thread={thread} ({len(data)} B)')
                except Exception as e:
                    self._error(500, f'Błąd eksportu PDF: {e}')
                return

            # GET /api/poczta/unified?limit=N — zunifikowana skrzynka wszystkich kont
            if path == '/api/poczta/unified':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                limit = int(q.get('limit', ['30'])[0] or 30)
                self._json(poczta_mod.fetch_unified(limit_per_acct=limit)); return

            # GET /api/poczta/diagnoza?acct=X — pełna diagnoza konta
            if path == '/api/poczta/diagnoza':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = (q.get('acct', [''])[0] or '').strip()
                if not acct_id: self._error(400, 'Brak acct'); return
                self._json(poczta_mod.diagnose_account(acct_id)); return

            # GET /api/poczta/link-sprawy?acct=X&folder=Y&uid=Z
            if path == '/api/poczta/link-sprawy':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                acct_id = q.get('acct', [''])[0]; folder = q.get('folder', [''])[0]
                uid = q.get('uid', [''])[0]; sprawa_id = q.get('sprawa', [''])[0]
                if sprawa_id:
                    self._json({'emaile': poczta_mod.emails_for_sprawa(sprawa_id)}); return
                if acct_id and folder and uid:
                    self._json({'link': poczta_mod.get_email_link(acct_id, folder, uid)}); return
                self._json(poczta_mod.load_link_sprawy()); return

            m = re.match(r'^/api/lex/([^/]+)/file$', path)
            if m:
                if not lex_mod:
                    self._error(500, 'Moduł lex niezaładowany'); return
                lid = urllib.parse.unquote(m.group(1))
                fp = lex_mod.get_file_path(lid)
                if not fp:
                    self._error(404, f'LEX item nie ma pliku: {lid}'); return
                self._serve_file(fp); return

            m = re.match(r'^/api/lex/([^/]+)$', path)
            if m:
                if not lex_mod:
                    self._error(500, 'Moduł lex niezaładowany'); return
                lid = urllib.parse.unquote(m.group(1))
                it = lex_mod.get_item(lid)
                if not it:
                    self._error(404, f'LEX item nie znaleziony: {lid}'); return
                self._json(it); return

            # ─── ARTEFAKTY (Claude.ai) ─────────────────────────
            # GET /api/case/{id}/artefakty → lista wszystkich artefaktów
            m = re.match(r'^/api/case/([^/]+)/artefakty$', path)
            if m:
                if not artefakty_mod:
                    self._error(500, 'Moduł artefakty niezaładowany'); return
                cid = urllib.parse.unquote(m.group(1))
                _, case = self._find_case(cid)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {cid}'); return
                # Łączymy artefakty z _claude/ (wklejone z czatu) z eksportami silnika
                # zapisanymi w vault.cases[].artefakty[] (PDF-y z danaco-canvas/), aby
                # operator widział KOMPLET wytworzonych dokumentów, nie tylko ręczne.
                if hasattr(artefakty_mod, 'list_artefakty_polaczone'):
                    items = artefakty_mod.list_artefakty_polaczone(case.get('folder'), case)
                else:
                    items = artefakty_mod.list_artefakty(case.get('folder'))
                self._json({'artefakty': items, 'case_folder': case.get('folder')})
                return

            # GET /api/case/{id}/artefakt-file?p=<relPath> — strumieniuj plik artefaktu (md/json/docx)
            m = re.match(r'^/api/case/([^/]+)/artefakt-file$', path)
            if m:
                if not artefakty_mod:
                    self._error(500, 'Moduł artefakty niezaładowany'); return
                cid = urllib.parse.unquote(m.group(1))
                _, case = self._find_case(cid)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {cid}'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                rel = (q.get('p') or [''])[0]
                if not rel:
                    self._error(400, 'Brak parametru p (ścieżka pliku)'); return
                fp = artefakty_mod.get_artefakt_path(case.get('folder'), rel)
                if not fp:
                    self._error(404, f'Plik nie znaleziony: {rel}'); return
                # Dla DOCX wymuszamy download (attachment) — inline by się nie otworzył w przeglądarce
                if fp.suffix.lower() == '.docx':
                    data = fp.read_bytes()
                    self._set_headers(200,
                        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                        {'Content-Disposition': f'attachment; filename="{fp.name}"'})
                    self.wfile.write(data)
                else:
                    self._serve_file(fp)
                return

            # GET /api/case/{id}/canvas-file?f=<nazwa> — strumieniuj plik eksportu silnika
            # z <sprawa>/danaco-canvas/ (PDF-y Mapa/Karta/Analiza/Memorandum z vault.artefakty[]).
            # Sanityzacja: dozwolona tylko nazwa pliku, blokada ../ i wyjścia poza danaco-canvas/.
            m = re.match(r'^/api/case/([^/]+)/canvas-file$', path)
            if m:
                if not artefakty_mod:
                    self._error(500, 'Moduł artefakty niezaładowany'); return
                cid = urllib.parse.unquote(m.group(1))
                _, case = self._find_case(cid)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {cid}'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                fname = (q.get('f') or [''])[0]
                if not fname:
                    self._error(400, 'Brak parametru f (nazwa pliku)'); return
                fp = artefakty_mod.get_canvas_file_path(case.get('folder'), fname)
                if not fp:
                    self._error(404, f'Plik nie znaleziony w danaco-canvas/: {fname}'); return
                # DOCX wymuszamy jako download (jak w artefakt-file); PDF/MD inline.
                if fp.suffix.lower() == '.docx':
                    data = fp.read_bytes()
                    self._set_headers(200,
                        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                        {'Content-Disposition': f'attachment; filename="{fp.name}"'})
                    self.wfile.write(data)
                else:
                    self._serve_file(fp)
                return

            # GET /api/case/{id}/artefakt-pdf?p=<relPathDocx> — konwertuj DOCX→PDF (LibreOffice) i zwróć
            m = re.match(r'^/api/case/([^/]+)/artefakt-pdf$', path)
            if m:
                if not artefakty_mod:
                    self._error(500, 'Moduł artefakty niezaładowany'); return
                cid = urllib.parse.unquote(m.group(1))
                _, case = self._find_case(cid)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {cid}'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                rel = (q.get('p') or [''])[0]
                if not rel:
                    self._error(400, 'Brak parametru p'); return
                fp = artefakty_mod.get_artefakt_path(case.get('folder'), rel)
                if not fp or fp.suffix.lower() != '.docx':
                    self._error(404, f'DOCX nie znaleziony: {rel}'); return
                pdf_bytes = artefakty_mod.docx_to_pdf(fp)
                if not pdf_bytes:
                    self._error(503, 'Konwersja DOCX→PDF niedostępna. Zainstaluj LibreOffice lub użyj przycisku „Drukuj" w przeglądarce.')
                    return
                self._set_headers(200, 'application/pdf',
                    {'Content-Disposition': f'attachment; filename="{fp.stem}.pdf"'})
                self.wfile.write(pdf_bytes)
                return

            # /api/skaner/upload/{id}/file — pobranie surowego pliku
            m = re.match(r'^/api/skaner/upload/([^/]+)/file$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._serve_skaner_file(uid); return

            # /api/skaner/upload/{id}/export.md
            m = re.match(r'^/api/skaner/upload/([^/]+)/export\.md$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._serve_skaner_export(uid, 'md'); return

            # /api/skaner/upload/{id}/export.docx
            m = re.match(r'^/api/skaner/upload/([^/]+)/export\.docx$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._serve_skaner_export(uid, 'docx'); return

            # /api/skaner/upload/{id}/export.pdf [?cover=1 | ?searchable=1]
            m = re.match(r'^/api/skaner/upload/([^/]+)/export\.pdf$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                with_cover = qs.get('cover', ['0'])[0] in ('1', 'true', 'yes')
                searchable = qs.get('searchable', ['0'])[0] in ('1', 'true', 'yes')
                lang = qs.get('lang', ['pol+eng'])[0]
                self._serve_skaner_export(uid, 'pdf', with_cover=with_cover, searchable=searchable, lang=lang); return

            # /api/skaner/upload/{id}/claude-prompt — buduje prompt do clipboard
            m = re.match(r'^/api/skaner/upload/([^/]+)/claude-prompt$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                prompt = skaner_mod.build_claude_prompt(uid)
                self._set_headers(200, 'text/plain; charset=utf-8')
                self.wfile.write(prompt.encode('utf-8'))
                return

            # /api/skaner/upload/{id} — odczyt metadanych jednego uploadu
            m = re.match(r'^/api/skaner/upload/([^/]+)$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                u = skaner_mod.get_upload(uid)
                if not u:
                    self._error(404, f'Upload nie znaleziony: {uid}'); return
                # Dorzuć liczbę stron PDF
                u = dict(u)
                u['pages'] = skaner_mod.pdf_page_count(uid)
                self._json(u); return

            # /api/case/{id}
            m = re.match(r'^/api/case/(.+)$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._serve_case(case_id)
                return

            # ─── ENGINE — most do silnika danaco-core-crs (MCP-1) ───────────
            # ⚠️ DEPRECATED (K6): kanał in-process (Tor B) wycofywany — patrz blok ładowania
            # engine_mod. To endpointy DIAGNOSTYCZNE (status/tools) — nie wykonują zleceń,
            # więc nie logują audytu deprecacji per żądanie (poll). Kanał docelowy: most plikowy.
            # GET /api/engine/status → diagnostyka silnika
            if path == '/api/engine/status':
                if not engine_mod:
                    self._json({'available': False, 'error': 'engine_client niezaładowany'}); return
                try:
                    self._json(engine_mod.engine_status())
                except Exception as e:
                    self._json({'available': False, 'error': str(e)})
                return

            # GET /api/engine/tools → lista dostępnych narzędzi (run_brief, run_audit, ...)
            if path == '/api/engine/tools':
                if not engine_mod:
                    # Kanał in-process wycofany (K6) — to stan oczekiwany, nie błąd serwera.
                    self._json({'tools': [], 'available': False, 'error': 'engine_client niezaładowany'}); return
                self._json({'tools': engine_mod.list_tools()})
                return

            # GET /api/outbox-vault → lista zleceń wysłanych z HUB (przeglądalnia audytowa)
            if path == '/api/outbox-vault':
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                case_filter = q.get('case', [''])[0]
                limit = int(q.get('limit', ['50'])[0])
                items = []
                if OUTBOX_VAULT_DIR.exists():
                    files = sorted(OUTBOX_VAULT_DIR.glob('OB-*.json'),
                                   key=lambda p: p.stat().st_mtime, reverse=True)
                    for fp in files[:limit]:
                        try:
                            rec = json.loads(fp.read_text(encoding='utf-8'))
                            if case_filter and rec.get('case_folder') != case_filter:
                                continue
                            # Pomiń pełen result w listingu — tylko meta
                            items.append({
                                'id': rec.get('id'),
                                'case_folder': rec.get('case_folder'),
                                'tool': rec.get('tool'),
                                'kind': rec.get('kind'),
                                'status': rec.get('status'),
                                'created_at': rec.get('created_at'),
                                'completed_at': rec.get('completed_at', ''),
                                'duration_ms': (rec.get('result') or {}).get('duration_ms')
                                               or (rec.get('result') or {}).get('total_duration_ms', 0),
                            })
                        except Exception:
                            continue
                self._json({'items': items, 'count': len(items),
                            'sciezka': str(OUTBOX_VAULT_DIR)})
                return

            # GET /api/outbox-vault/{id} → szczegóły konkretnego zlecenia
            m = re.match(r'^/api/outbox-vault/([A-Za-z0-9_\-]+)$', path)
            if m:
                rid = m.group(1)
                fp = OUTBOX_VAULT_DIR / f'{rid}.json'
                if not fp.exists():
                    self._error(404, f'Nie znaleziono: {rid}'); return
                try:
                    self._json(json.loads(fp.read_text(encoding='utf-8')))
                except Exception as e:
                    self._error(500, str(e))
                return

            # GET /api/inbox-vault → lista zleceń przychodzących (Claude → HUB)
            if path == '/api/inbox-vault':
                items = []
                if INBOX_VAULT_DIR.exists():
                    for fp in sorted(INBOX_VAULT_DIR.glob('IB-*.json'),
                                      key=lambda p: p.stat().st_mtime, reverse=True):
                        try:
                            rec = json.loads(fp.read_text(encoding='utf-8'))
                            items.append({
                                'id': rec.get('id'),
                                'case_folder': rec.get('case_folder'),
                                'kind': rec.get('kind'),
                                'status': rec.get('status'),
                                'from_agent': rec.get('from_agent'),
                                'created_at': rec.get('created_at'),
                            })
                        except Exception:
                            continue
                self._json({'items': items, 'count': len(items),
                            'sciezka': str(INBOX_VAULT_DIR)})
                return

            # ─── #43: BEZPIECZEŃSTWO + INTEGRALNOŚĆ (Pozostałe ustawienia) ───
            # GET /api/backupy → lista backupów vault.json
            if path == '/api/backupy':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                backup_dir = BASE / '_backups'
                items = bezp_mod.list_backups(backup_dir)
                self._json({'backupy': items, 'liczba': len(items), 'sciezka': str(backup_dir)})
                return

            # GET /api/integralnosc/skan → audyt spójności
            if path == '/api/integralnosc/skan':
                if not integ_mod: self._error(500, 'Moduł integralnosc niezaładowany'); return
                lex_dir = BASE / '_lex' if (BASE / '_lex').exists() else None
                result = integ_mod.scan_integrity(VAULT, SPRAWY_DIR, lex_dir)
                self._json(result)
                return

            # GET /api/archiwum-zip[?include_backups=1] → pełny eksport ZIP
            if path.startswith('/api/archiwum-zip'):
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                inc_backups = q.get('include_backups', ['0'])[0] == '1'
                lex_dir = BASE / '_lex'
                szablony_dir = BASE / 'szablony'
                audit_log = BASE / '_audit.log'
                try:
                    zip_bytes = bezp_mod.stream_archive_zip(
                        BASE, SPRAWY_DIR, VAULT, SETTINGS, lex_dir,
                        szablony_dir, audit_log, include_backups=inc_backups)
                    fname = f'DanacoHub_archiwum_{datetime.now().strftime("%Y%m%d_%H%M%S")}.zip'
                    self._set_headers(200, 'application/zip', {
                        'Content-Disposition': _safe_content_disposition(fname, 'attachment'),
                        'Content-Length': str(len(zip_bytes)),
                    })
                    self.wfile.write(zip_bytes)
                except Exception as e:
                    self._error(500, f'ZIP eksport failed: {e}')
                return

            # GET /api/statystyki → counters + disk usage
            if path == '/api/statystyki':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                lex_dir = BASE / '_lex'
                backup_dir = BASE / '_backups'
                stats = bezp_mod.collect_stats(BASE, SPRAWY_DIR, VAULT, lex_dir, backup_dir)
                self._json(stats)
                return

            # GET /api/kosz → lista elementów w koszu
            if path == '/api/kosz':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                items = bezp_mod.kosz_list(VAULT)
                self._json({'items': items, 'liczba': len(items)})
                return

            # GET /api/auth/webauthn/status — lista credentials + status PIN-u
            if path == '/api/auth/webauthn/status':
                cfg = _load_settings()
                auth_cfg = cfg.get('webauthn', {})
                creds = auth_cfg.get('credentials', [])
                # AUDYT U-1: niezalogowanym zwracamy WYŁĄCZNIE boole — bez liczby
                # passkeyów, etykiet urządzeń, znaczników czasu i id poświadczeń
                # (chroni przed profilowaniem operatora i korelacją aktywności).
                # Pełny inwentarz (zarządzanie passkey w ustawieniach) tylko po
                # zalogowaniu. Bramka po DANACO_REQUIRE_LOGIN — lokalnie pełny payload.
                if DANACO_REQUIRE_LOGIN and not self._is_authed():
                    self._json({
                        'webauthn_available': len(creds) > 0,
                        'pin_available': bool(auth_cfg.get('pin_hash')),
                    })
                    return
                public_creds = [
                    {
                        'credential_id_short': (c.get('credential_id','')[:24] + '…'),
                        'label': c.get('label',''),
                        'registered_at': c.get('registered_at',''),
                        'last_used': c.get('last_used',''),
                    }
                    for c in creds
                ]
                self._json({
                    'liczba': len(creds),
                    'credentials': public_creds,
                    # PIN zapasowy
                    'pin_set': bool(auth_cfg.get('pin_hash')),
                    'pin_set_at': auth_cfg.get('pin_set_at', ''),
                    'pin_last_used': auth_cfg.get('pin_last_used', ''),
                })
                return

            # GET /api/auth/pierwsze-status → czy trwa pierwsze uruchomienie
            # (hasło operatora jeszcze nie ustawione; strona /login pokazuje
            # wtedy formularz ustawienia hasła zamiast pól logowania).
            if path == '/api/auth/pierwsze-status':
                self._json({'wymaga_pierwszego':
                            not DANACO_OPERATOR_PASSWORD_HASH})
                return

            # GET /api/auth/status → czy zalogowany
            if path == '/api/auth/status':
                token = self.headers.get('X-Auth-Token', '')
                valid = _auth_check_session(token)
                # Sprawdź czy lock włączony w settings
                cfg = _load_settings()
                lock_enabled = bool(cfg.get('lock_screen', {}).get('enabled', False))
                self._json({
                    'lock_enabled': lock_enabled,
                    'authenticated': valid if lock_enabled else True,
                    'session_ttl_min': AUTH_SESSION_TTL_MIN,
                })
                return

            # /pliki/{relative_path}
            m = re.match(r'^/pliki/(.+)$', path)
            if m:
                rel = urllib.parse.unquote(m.group(1))
                self._serve_file_from_sprawy(rel)
                return
            # Inne pliki (DanacoHub.html, vault.json itp.)
            if path.startswith('/'):
                local = BASE / path.lstrip('/')
                # F-K9: denylista wrażliwych plików — nawet ZALOGOWANY operator nie
                # pobiera przez static-catch-all sekretów/źródeł (settings.json z danymi
                # osobowymi, _poczta_konta.json z hasłami, *.py źródła, *.env, *.key, *.db).
                _nazwa = local.name.lower()
                _wrazliwy = (_nazwa in ('settings.json', '_poczta_konta.json', 'secrets.json', 'oauth.db')
                             or _nazwa.endswith(('.py', '.env', '.key', '.pid', '.lock', '.db')))
                if (local.exists() and local.is_file()
                        and local.parent.resolve() == BASE.resolve()
                        and not _wrazliwy):
                    self._serve_file(local)
                    return
            self._error(404, f'Not found: {path}')
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault chwilowo zablokowany przez inny zapis — ponów żądanie')
            return
        except Exception as e:
            self._error(500, f'Server error: {e}')

    def do_POST(self):
        try:
            path = urllib.parse.urlparse(self.path).path
            try:
                length = int(self.headers.get('Content-Length', 0))
            except (TypeError, ValueError):
                self._error(400, 'Nieprawidłowy Content-Length'); return
            # audyt v2 #39: twardy limit ciała żądania — bez niego rfile.read(length)
            # + json.loads alokuje dowolnie dużo pamięci (DoS przez zalogowanego
            # klienta/konektor: gigantyczny content_base64 lub /api/vault).
            if length > MAX_BODY:
                self._error(413, f'Ciało żądania > limitu ({MAX_BODY} B)'); return
            body_raw = self.rfile.read(length) if length else b''

            # Pierwsze uruchomienie (publiczne, JEDNORAZOWE): ustawienie hasła
            # operatora z przeglądarki, dopóki ŻADNE hasło nie jest ustawione.
            # Po zapisaniu skrótu ścieżka trwale odmawia (403). Osłona okna
            # czasowego: opcjonalna allowlista adresów.
            # 13-decyzje-serwer-hub.md §Bramka logowania UI.
            if path == '/api/auth/pierwsze-haslo':
                global DANACO_OPERATOR_PASSWORD_HASH, DANACO_ARGON2_PEPPER
                if DANACO_OPERATOR_PASSWORD_HASH:
                    self._error(403, 'Hasło operatora jest już ustawione'); return
                if _ARGON is None:
                    self._error(500, 'Brak modułu argon2 w środowisku usługi'); return
                ip = self.client_address[0]
                if ip in ('127.0.0.1', '::1'):
                    xff = (self.headers.get('X-Forwarded-For') or '').split(',')[0].strip()
                    if xff:
                        ip = xff
                allowlista = [a.strip() for a in
                              os.environ.get('DANACO_PIERWSZE_HASLO_IP', '').split(',')
                              if a.strip()]
                if allowlista and ip not in allowlista:
                    _audit_log('pierwsze_haslo', f'odmowa: adres {ip}')
                    self._error(403, 'Pierwsze ustawienie hasła dozwolone tylko '
                                     'ze stanowiska Operatora'); return
                try:
                    data = json.loads(body_raw or b'{}')
                except Exception:
                    data = {}
                haslo = data.get('haslo') or ''
                if len(haslo) < 8:
                    self._error(400, 'Hasło musi mieć co najmniej 8 znaków'); return
                if haslo != (data.get('powtorka') or ''):
                    self._error(400, 'Dwa wpisy hasła się różnią'); return
                pieprz = DANACO_ARGON2_PEPPER or _secrets.token_hex(16)
                skrot = _ARGON.hash(haslo + pieprz)
                blad = _zapisz_haslo_do_env(skrot, pieprz)
                if blad:
                    self._error(500, f'Nie udało się utrwalić hasła: {blad}'); return
                DANACO_OPERATOR_PASSWORD_HASH = skrot
                DANACO_ARGON2_PEPPER = pieprz
                _audit_log('pierwsze_haslo', 'ok')
                token = _auth_create_session()
                try:
                    self._set_headers(200, extra={'Set-Cookie': _session_cookie(token)})
                    self.wfile.write(json.dumps({'status': 'ok', 'token': token},
                                                ensure_ascii=False).encode('utf-8'))
                except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                    pass
                return

            # Logowanie hasłem (publiczne) — argon2 → sesja + cookie
            if path == '/api/auth/login-haslo':
                _adres = _klient_adres(self)
                _zostalo = _logowanie_zablokowane(_adres)
                if _zostalo:
                    _audit_log('login_haslo_blokada', _adres)
                    self._error(429, f'Zbyt wiele nieudanych prób logowania. Spróbuj za {_zostalo} s.'); return
                try:
                    data = json.loads(body_raw or b'{}')
                except Exception:
                    data = {}
                if _verify_operator_password(data.get('haslo', '')):
                    _logowanie_sukces(_adres)
                    token = _auth_create_session()
                    try:
                        self._set_headers(200, extra={'Set-Cookie': _session_cookie(token)})
                        self.wfile.write(json.dumps({'status': 'ok', 'token': token},
                                                    ensure_ascii=False).encode('utf-8'))
                    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                        pass
                    _audit_log('login_haslo', 'ok')
                else:
                    _logowanie_niepowodzenie(_adres)
                    _audit_log('login_haslo_blad', _adres)
                    self._error(401, 'Błędne hasło')
                return

            # Logowanie PIN-em (publiczne) — dedykowany endpoint bramki /login.
            # Weryfikacja pin_hash + TEN SAM rate-limit co /api/auth/pin/verify
            # (wspólne liczniki pin_failed_count/pin_lockout_until w settings) →
            # 5 nieudanych prób = lockout 5 min niezależnie od użytego endpointu.
            # pin/set i pin/usun pozostają ZA bramką (nie są publiczne).
            if path == '/api/auth/login-pin':
                if not bezp_mod:
                    self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                _adres_pin = _klient_adres(self)
                _zostalo_pin = _logowanie_zablokowane(_adres_pin)
                if _zostalo_pin:
                    _audit_log('login_pin_blokada', _adres_pin)
                    self._error(429, f'Zbyt wiele nieudanych prób. Spróbuj za {_zostalo_pin} s.'); return
                try:
                    import time as _time
                    try:
                        data = json.loads(body_raw or b'{}')
                    except Exception:
                        data = {}
                    pin = (data.get('pin') or '').strip()
                    if not pin:
                        self._error(400, 'Wymagane: pin'); return
                    cfg = _load_settings()
                    auth_cfg = cfg.setdefault('webauthn', {})
                    pin_hash = auth_cfg.get('pin_hash')
                    if not pin_hash:
                        self._error(400, 'PIN nie ustawiony'); return
                    lockout_until = auth_cfg.get('pin_lockout_until', 0)
                    now = _time.time()
                    if lockout_until > now:
                        rem = int(lockout_until - now)
                        self._error(429, f'Zbyt wiele nieudanych prób. Spróbuj za {rem}s.'); return
                    if bezp_mod.verify_pin(pin, pin_hash):
                        _logowanie_sukces(_adres_pin)
                        auth_cfg.pop('pin_failed_count', None)
                        auth_cfg.pop('pin_lockout_until', None)
                        auth_cfg['pin_last_used'] = datetime.now().isoformat()
                        _save_settings(cfg)
                        token = _auth_create_session()
                        _audit_log('login_pin', 'ok')
                        try:
                            self._set_headers(200, extra={'Set-Cookie': _session_cookie(token)})
                            self.wfile.write(json.dumps(
                                {'status': 'ok', 'verified': True, 'token': token},
                                ensure_ascii=False).encode('utf-8'))
                        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                            pass
                    else:
                        _logowanie_niepowodzenie(_adres_pin)
                        fc = int(auth_cfg.get('pin_failed_count', 0)) + 1
                        auth_cfg['pin_failed_count'] = fc
                        if fc >= 5:
                            auth_cfg['pin_lockout_until'] = now + 300
                            auth_cfg['pin_failed_count'] = 0
                            _audit_log('pin_lockout', '5 nieudanych prób (login-pin) — lockout 5 min')
                        else:
                            _audit_log('login_pin_fail', f'try {fc}/5')
                        _save_settings(cfg)
                        self._json({'status': 'fail', 'verified': False,
                                    'attempts_left': max(0, 5 - fc)}, 401)
                except Exception as e:
                    self._error(500, f'login-pin: {type(e).__name__}: {e}')
                return

            # audyt v2 #24: auto-lock MUSI unieważnić sesję SERWEROWO. Wcześniej
            # blokada bezczynności była kosmetyczna (klient pokazywał overlay, ale
            # token zostawał ważny → obejście przez DevTools/bezpośredni call /api/*).
            # Klient woła to na auto-lock; odblokowanie tworzy nową sesję (pin/webauthn).
            if path == '/api/auth/lock':
                tok = self.headers.get('X-Auth-Token', '') or self._cookie_token()
                _auth_revoke(tok)
                _audit_log('auth_lock', 'sesja unieważniona (auto-lock)')
                self._json({'status': 'ok', 'locked': True})
                return

            if self._guard(path):
                return

            # ── WARSTWA TABLICY TRAS (nowe endpointy POST) — addytywnie PRZED if-chain ──
            # _guard już przeszedł (fail-closed). Nowe trasy N8 (POST /api/czat) z jawnym
            # wymaga_auth; brak wpisu → spada do istniejącego if-chain niżej. Handler POST
            # dostaje (grupy_regex..., body_raw) — czat nie ma grup, więc samo body_raw.
            _r, _m = _route_dopasuj('POST', path)
            if _r is not None:
                if _r['wymaga_auth'] and self._guard(path):
                    return   # defensywnie (już bramkowane wyżej) — fail-closed
                getattr(self, _r['handler'])(*_m.groups(), body_raw)
                return

            # POST /api/vault — zapis całego vault.json
            if path == '/api/vault':
                self._save_vault(body_raw)
                return

            # POST /api/settings — zapis ustawień (deep merge)
            if path == '/api/settings':
                self._save_settings_endpoint(body_raw)
                return

            # POST /api/szablony/{nazwa} — utwórz/nadpisz szablon
            m = re.match(r'^/api/szablony/([^/]+)$', path)
            if m:
                nazwa = urllib.parse.unquote(m.group(1))
                self._save_szablon(nazwa, body_raw)
                return

            # POST /api/pismo/save-local — zapis DOCX/MD na dysk (do folderu z settings)
            if path == '/api/pismo/save-local':
                self._save_pismo_local(body_raw)
                return

            # POST /api/pismo/import — konwersja DOCX/MD/HTML/TXT (base64) → HTML edytora
            if path == '/api/pismo/import':
                self._import_pismo(body_raw)
                return

            # POST /api/pismo/import-docx — import DOCX w trybie WIERNYM (LibreOffice):
            # pełne zachowanie tabel/ramek/stylów (wzory sądowe, formularze).
            # body: {nazwa, content_base64} → {status, html, tytul, tryb:'wierny'}
            if path == '/api/pismo/import-docx':
                self._import_docx_wierny(body_raw)
                return

            # POST /api/pismo/eksport — DOCX/PDF pisma przez szablon DOCX pluginu
            # body: {tytul, tresc (html|md), format: 'docx'|'pdf', wariant: 'pelny'|'krotki', page?}
            if path == '/api/pismo/eksport':
                self._eksport_pismo_szablon(body_raw)
                return

            # POST /api/case/{id}/komentarze-pisma — zapis komentarzy operatora do pisma.
            # body: {komentarze: [{id, pismo, sekcja, fragment, tresc, status, autor, ts}]}
            # Zapis do <sprawa>/komentarze_pisma.json (źródło prawdy, widoczne dla
            # silnika/Claude przez narzędzia sprawa_*) + metryka w vault.
            m = re.match(r'^/api/case/([^/]+)/komentarze-pisma$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._zapisz_komentarze_pisma(case_id, body_raw)
                return

            # POST /api/case/{id}/upload-file — dołącz plik do folderu sprawy
            m = re.match(r'^/api/case/([^/]+)/upload-file$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._upload_attachment(case_id, body_raw)
                return

            # POST /api/case/new — utworzenie nowej sprawy (folder + wpis vault)
            if path == '/api/case/new':
                self._create_new_case(body_raw)
                return

            # POST /api/case/{id}/append/{field} — dopisz element do tablicy
            m = re.match(r'^/api/case/([^/]+)/append/([a-z_]+)$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                field = m.group(2)
                self._append_to_case(case_id, field, body_raw)
                return

            # POST /api/case/{id}/merge — deep-merge patch sprawy
            m = re.match(r'^/api/case/([^/]+)/merge$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._patch_case(case_id, body_raw, deep=True)
                return

            # POST /api/case/{id} — shallow patch (kompatybilność wsteczna)
            m = re.match(r'^/api/case/([^/]+)$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                self._patch_case(case_id, body_raw, deep=False)
                return

            # POST /api/reindex
            if path == '/api/reindex':
                self._reindex()
                return

            # ─── ENGINE — wywołanie silnika danaco-core-crs (MCP-1) ─────
            # POST /api/engine/run — body {tool, case_folder, params?}
            # ⚠️ DEPRECATED (K6): kanał in-process. UI → POST /api/inbox + GET /api/outbox-mcp.
            if path == '/api/engine/run':
                _engine_deprecation_warn('POST /api/engine/run')
                # DEC-2: kanał HTTP-engine WYCOFANY — most plikowy jest jedynym kanałem.
                # Czysty 410 zamiast 500 z wyjątku silnika. Escape hatch: env DANACO_ENGINE_INPROCESS=1.
                if not os.environ.get('DANACO_ENGINE_INPROCESS'):
                    self._error(410, 'Kanał /api/engine/run wycofany (DEC-2). Użyj mostu: POST /api/inbox (zlecenie) + GET /api/outbox-mcp (wynik).'); return
                if not engine_mod:
                    self._error(500, 'engine_client niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    tool = p.get('tool', '')
                    case_folder = p.get('case_folder', '')
                    params = p.get('params', {})
                    if not tool:
                        self._error(400, 'Wymagane: tool'); return
                    # Zapisz zlecenie w _outbox (audit trail)
                    _ob_create_request(case_folder, tool, params)
                    # Wywołaj silnik (synchronicznie — operacja zazwyczaj <30s)
                    result = engine_mod.engine_run(
                        tool=tool, case_folder=case_folder, params=params,
                        vault_path=VAULT, sprawy_dir=SPRAWY_DIR
                    )
                    # Zapisz wynik w _outbox jako artefakt
                    _ob_save_response(case_folder, tool, result)
                    # B-02: odbicie wyniku kanału IN-PROCESS silnika do vault.cases[]
                    # (wcześniej sync_back był martwy — zlecenia HTTP nie aktualizowały vaulta).
                    # Best-effort pod blokadą VAULT_LOCK; błąd LOGUJEMY, nie wywracamy odpowiedzi silnika.
                    if sync_back_mod and case_folder:
                        try:
                            _sb = sync_back_mod.sync_back(VAULT, SPRAWY_DIR, case_folder, vault_lock=VAULT_LOCK)
                            if not _sb.get('ok'):
                                _audit_log('sync_back_run', f'{case_folder} | NIEUDANE | {_sb.get("powod")}')
                        except Exception as _sbe:
                            _audit_log('sync_back_run', f'{case_folder} | WYJATEK | {type(_sbe).__name__}: {_sbe}')
                    _audit_log('engine_run', f'{tool} | {case_folder} | {result.get("status")} | {result.get("duration_ms")}ms')
                    self._json(result)
                except Exception as e:
                    self._error(500, f'engine/run failed: {type(e).__name__}: {e}')
                return

            # POST /api/engine/case_run — body {case_folder, pipeline?}
            # pipeline: 'bootstrap'|'analiza'|'pismo'|'audyt' lub lista narzędzi
            # ⚠️ DEPRECATED (K6): kanał in-process. UI → POST /api/inbox + GET /api/outbox-mcp.
            if path == '/api/engine/case_run':
                _engine_deprecation_warn('POST /api/engine/case_run')
                # DEC-2: kanał HTTP-engine WYCOFANY — most plikowy jest jedynym kanałem.
                if not os.environ.get('DANACO_ENGINE_INPROCESS'):
                    self._error(410, 'Kanał /api/engine/case_run wycofany (DEC-2). Użyj mostu: POST /api/inbox (zlecenie) + GET /api/outbox-mcp (wynik).'); return
                if not engine_mod:
                    self._error(500, 'engine_client niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    case_folder = p.get('case_folder', '')
                    pipeline = p.get('pipeline', 'bootstrap')
                    if not case_folder:
                        self._error(400, 'Wymagane: case_folder'); return
                    _ob_create_request(case_folder, f'case_run:{pipeline}', {})
                    result = engine_mod.case_run(
                        case_folder=case_folder, pipeline=pipeline,
                        vault_path=VAULT, sprawy_dir=SPRAWY_DIR
                    )
                    _ob_save_response(case_folder, f'case_run:{pipeline}', result)
                    # B-02: odbicie wyniku kanału IN-PROCESS silnika do vault.cases[]
                    # (wcześniej sync_back był martwy — zlecenia HTTP nie aktualizowały vaulta).
                    # Best-effort pod blokadą VAULT_LOCK; błąd LOGUJEMY, nie wywracamy odpowiedzi silnika.
                    if sync_back_mod and case_folder:
                        try:
                            _sb = sync_back_mod.sync_back(VAULT, SPRAWY_DIR, case_folder, vault_lock=VAULT_LOCK)
                            if not _sb.get('ok'):
                                _audit_log('sync_back_case_run', f'{case_folder} | NIEUDANE | {_sb.get("powod")}')
                        except Exception as _sbe:
                            _audit_log('sync_back_case_run', f'{case_folder} | WYJATEK | {type(_sbe).__name__}: {_sbe}')
                    _audit_log('engine_case_run', f'{case_folder} | {pipeline} | {result.get("status")} | {result.get("total_duration_ms")}ms')
                    self._json(result)
                except Exception as e:
                    self._error(500, f'engine/case_run failed: {type(e).__name__}: {e}')
                return

            # ─── DanacoMost — zlecenie operatora do skrzynki _mcp_inbox ──
            # POST /api/inbox — body {case_folder, sygnatura, preset, parametry?, punkt_kontrolny?}.
            # HUB tylko ZAPISUJE zlecenie; wykonaniem zajmuje się Claude (klient MCP), który
            # drenuje skrzynkę (hub_inbox_lista) i odbija wynik do vault.json (hub_sync_vault).
            if path == '/api/inbox':
                if not ANALIZA_W_TLE:
                    _audit_log('mcp_inbox_odmowa', 'analiza w tle wyłączona')
                    self._error(409, KOMUNIKAT_BEZ_TLA); return
                try:
                    p = json.loads(body_raw or b'{}')
                    case_folder = (p.get('case_folder') or '').strip()
                    sygnatura = (p.get('sygnatura') or '').strip()
                    preset = (p.get('preset') or '').strip()
                    if not case_folder or not preset:
                        self._error(400, 'Wymagane: case_folder, preset'); return
                    if preset not in MCP_PRESETY:
                        self._error(400, f'Nieznany preset: {preset}. Dozwolone: {", ".join(MCP_PRESETY)}'); return
                    job = _mcp_inbox_zapisz(case_folder, sygnatura, preset,
                                            p.get('parametry') or {}, p.get('punkt_kontrolny'))
                    _audit_log('mcp_inbox', f'{job["id"]} | {preset} | {case_folder}')
                    try:
                        _mcp_rotacja()   # cykl życia skrzynek przy okazji akcji operatora
                    except Exception:
                        pass
                    self._json({'ok': True, **job})
                except Exception as e:
                    self._error(500, f'inbox failed: {type(e).__name__}: {e}')
                return

            # ─── N8 DANACO CHAT — wiadomość operatora (POST /api/czat, typy A–D)
            #     oraz Typ E reanaliza (POST /api/czat/reanalizuj, C-3) ──
            #     Dyspozycjonowane przez WARSTWĘ TABLICY TRAS na początku do_POST
            #     (_ROUTES_NOWE / _route_dopasuj → _handle_czat / _handle_czat_reanalizuj).
            #     Bez gałęzi if tutaj — jeden punkt dyspozycji.

            # ─── #43: BEZPIECZEŃSTWO POST endpoints ─────────────────────
            # POST /api/backupy/restore — body {plik:"vault_XXX.json"}
            if path == '/api/backupy/restore':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    payload = json.loads(body_raw or b'{}')
                    fname = (payload.get('plik') or '').strip()
                    if not fname:
                        self._error(400, 'Wymagane: plik'); return
                    backup_dir = BASE / '_backups'
                    res = bezp_mod.restore_backup(backup_dir, VAULT, fname)
                    _audit_log('backup_restore', f'{fname} | spraw={res.get("liczba_spraw_przywroconych")}')
                    self._json({'status': 'ok', **res})
                except FileNotFoundError as e:
                    self._error(404, str(e))
                except ValueError as e:
                    self._error(400, str(e))
                except Exception as e:
                    self._error(500, f'Restore failed: {e}')
                return

            # POST /api/backupy/rotacja — body {max_total?: int, policy?: 'tiered'}
            if path == '/api/backupy/rotacja':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    payload = json.loads(body_raw or b'{}')
                    res = bezp_mod.rotate_backups(BASE / '_backups', payload)
                    _audit_log('backup_rotate', f'removed={res["removed"]} kept={res["kept"]}')
                    self._json({'status': 'ok', **res})
                except Exception as e:
                    self._error(500, f'Rotacja failed: {e}')
                return

            # POST /api/vault/import — body JSON: cały nowy vault.json
            # UWAGA: nadpisuje obecną bazę! Najpierw safety snapshot.
            if path == '/api/vault/import':
                try:
                    data = json.loads(body_raw or b'{}')
                    if not isinstance(data, dict) or 'cases' not in data:
                        self._error(400, 'JSON musi zawierać klucz "cases"'); return
                    # Bug (weryfikacja v2): import pisał vault POZA VAULT_LOCK (lost update
                    # przy współbieżnym sync/edycji) i bez strażnika pustki — import
                    # {cases:[]} kasował całą bazę. Strażnik pustki + zapis pod VAULT_LOCK.
                    _new_cases = data.get('cases')
                    if not isinstance(_new_cases, list) or len(_new_cases) == 0:
                        self._error(400, 'Odmowa: import pustej listy "cases" skasowałby bazę spraw.'); return
                    with _VaultFileLock(fail_closed=True):
                        # Safety snapshot obecnego vault (pod blokadą — spójny)
                        backup_dir = BASE / '_backups'
                        backup_dir.mkdir(exist_ok=True)
                        if VAULT.exists():
                            safety = backup_dir / f'vault_PRE_IMPORT_{datetime.now().strftime("%Y%m%d_%H%M%S")}.json'
                            shutil.copy2(VAULT, safety)
                        # Zapis nowego vault (atomowo)
                        tmp = VAULT.with_suffix('.tmp')
                        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
                        tmp.replace(VAULT)
                    _audit_log('vault_import', f'cases={len(_new_cases)}')
                    self._json({'status': 'ok', 'cases_imported': len(_new_cases)})
                except VaultLockTimeout:
                    self._error(503, 'VAULT_ZAJETY: vault blokowany przez inny zapis — spróbuj ponownie'); return
                except Exception as e:
                    self._error(500, f'Import failed: {e}')
                return

            # POST /api/integralnosc/napraw — body {fixes: ['remove_broken_doc_refs', ...]}
            if path == '/api/integralnosc/napraw':
                if not integ_mod: self._error(500, 'Moduł integralnosc niezaładowany'); return
                try:
                    payload = json.loads(body_raw or b'{}')
                    fixes = payload.get('fixes', [])
                    if not isinstance(fixes, list) or not fixes:
                        self._error(400, 'Wymagane: fixes (lista akcji)'); return
                    lex_dir = BASE / '_lex' if (BASE / '_lex').exists() else None
                    # Najpierw skan
                    problems = integ_mod.scan_integrity(VAULT, SPRAWY_DIR, lex_dir)
                    # Backup przed naprawą
                    if VAULT.exists():
                        backup_dir = BASE / '_backups'
                        backup_dir.mkdir(exist_ok=True)
                        shutil.copy2(VAULT, backup_dir / f'vault_PRE_AUTOFIX_{datetime.now().strftime("%Y%m%d_%H%M%S")}.json')
                    res = integ_mod.autofix_integrity(VAULT, SPRAWY_DIR, lex_dir, problems, fixes)
                    _audit_log('integralnosc_autofix', f'fixes={fixes} fixed={res["fixed"]}')
                    self._json({'status': 'ok', **res})
                except Exception as e:
                    self._error(500, f'Autofix failed: {e}')
                return

            # POST /api/kosz/restore — body {typ, case_folder, id?}
            if path == '/api/kosz/restore':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    res = bezp_mod.kosz_restore(VAULT, p.get('typ'), p.get('case_folder'), p.get('id'))
                    _audit_log('kosz_restore', f'{p.get("typ")} {p.get("case_folder")} {p.get("id","")}')
                    self._json({'status': 'ok', **res})
                except Exception as e:
                    self._error(500, f'Kosz restore failed: {e}')
                return

            # POST /api/kosz/purge — body {typ, case_folder, id?}
            if path == '/api/kosz/purge':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    res = bezp_mod.kosz_purge(VAULT, SPRAWY_DIR, p.get('typ'), p.get('case_folder'), p.get('id'))
                    _audit_log('kosz_purge', f'{p.get("typ")} {p.get("case_folder")} {p.get("id","")}')
                    self._json({'status': 'ok', **res})
                except Exception as e:
                    self._error(500, f'Kosz purge failed: {e}')
                return

            # POST /api/cache/wyczysc — body {dry_run?: bool}
            if path == '/api/cache/wyczysc':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    res = bezp_mod.clean_cache(dry_run=bool(p.get('dry_run', False)))
                    if not res['dry_run']:
                        _audit_log('cache_clean', f'removed={res["removed"]} freed_mb={res["freed_mb"]}')
                    self._json({'status': 'ok', **res})
                except Exception as e:
                    self._error(500, f'Cache clean failed: {e}')
                return

            # POST /api/auth/hello — wywołaj Windows Hello prompt, zwróć session token jeśli OK
            if path == '/api/auth/hello':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    prompt = p.get('prompt', 'Danaco HUB — autentykacja')
                    res = bezp_mod.windows_hello_verify(prompt)
                    if res.get('verified'):
                        token = _auth_create_session()
                        _audit_log('auth_hello_ok', 'Windows Hello verified')
                        self._json({'status': 'ok', 'verified': True, 'token': token, **res})
                    else:
                        _audit_log('auth_hello_fail', f'{res.get("status")}: {res.get("detail","")}')
                        self._json({'status': 'fail', **res})
                except Exception as e:
                    self._error(500, f'Hello failed: {e}')
                return

            # POST /api/auth/logout — unieważnij token
            if path == '/api/auth/logout':
                try:
                    p = json.loads(body_raw or b'{}')
                    _auth_revoke(p.get('token', ''))
                    self._json({'status': 'ok'})
                except Exception as e:
                    self._error(500, str(e))
                return

            # ─── WEBAUTHN — Windows Hello przez przeglądarkę (RECOMMENDED) ──
            # Przeglądarka MA "package identity" wymagane przez Windows Hello —
            # w odróżnieniu od zwykłych procesów Pythona/PowerShell.
            def _rp_info():
                host_hdr = self.headers.get('Host', '127.0.0.1:18765')
                host = host_hdr.split(':')[0]
                fwd = self.headers.get('X-Forwarded-Proto', 'http')
                scheme = 'https' if fwd == 'https' else 'http'
                origin = f'{scheme}://{host_hdr}'
                # rp_id MUSI być domeną (bez portu). Localhost = 'localhost' (dev).
                # Dla produkcji bierzemy SKONFIGUROWANĄ domenę HUB (_HUB_DOMAIN)
                # deterministycznie — niezależnie od tego, jak proxy przepisze Host.
                # Passkey z rejestracji i z auth MUSZĄ mieć identyczny rp_id, inaczej
                # przeglądarka nie znajdzie dopasowanego klucza (NotAllowedError).
                if host in ('127.0.0.1', 'localhost'):
                    rp_id = 'localhost'
                else:
                    rp_id = _HUB_DOMAIN or host
                return rp_id, origin

            # POST /api/auth/webauthn/register/begin — body {user_name?}
            if path == '/api/auth/webauthn/register/begin':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    user_name = (p.get('user_name') or 'Operator').strip() or 'Operator'
                    rp_id, origin = _rp_info()
                    cfg = _load_settings()
                    auth_cfg = cfg.setdefault('webauthn', {})
                    if not auth_cfg.get('user_id'):
                        auth_cfg['user_id'] = _secrets.token_urlsafe(16)
                        _save_settings(cfg)
                    user_id_bytes = auth_cfg['user_id'].encode('utf-8')[:64]
                    opts = bezp_mod.webauthn_registration_options(
                        rp_id=rp_id, rp_name='Danaco HUB',
                        user_name=user_name, user_id=user_id_bytes,
                    )
                    self._json({'status': 'ok', 'options': opts, 'rp_id': rp_id, 'origin': origin})
                except Exception as e:
                    self._error(500, f'Webauthn register/begin: {type(e).__name__}: {e}')
                return

            # POST /api/auth/webauthn/register/complete — body {credential, label?}
            if path == '/api/auth/webauthn/register/complete':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    credential = p.get('credential')
                    label = (p.get('label') or 'Windows Hello').strip()
                    if not credential: self._error(400, 'Wymagane: credential'); return
                    rp_id, origin = _rp_info()
                    cred_data = bezp_mod.webauthn_registration_verify(credential, rp_id, origin)
                    cred_data['label'] = label
                    # Zapis powiązania rp_id/origin (diagnostyka + spójność z auth;
                    # wcześniejsze rekordy miały rp_id=None i nie dawało się ustalić,
                    # pod jaką domeną passkey powstał).
                    cred_data['rp_id'] = rp_id
                    cred_data['origin'] = origin
                    cfg = _load_settings()
                    creds = cfg.setdefault('webauthn', {}).setdefault('credentials', [])
                    if not any(c.get('credential_id') == cred_data['credential_id'] for c in creds):
                        creds.append(cred_data)
                    _save_settings(cfg)
                    _audit_log('webauthn_register', f'label={label} count={len(creds)}')
                    self._json({'status': 'ok', 'credential_id': cred_data['credential_id'], 'liczba_credentials': len(creds)})
                except ValueError as e:
                    self._error(400, str(e))
                except Exception as e:
                    self._error(500, f'Webauthn register/complete: {type(e).__name__}: {e}')
                return

            # POST /api/auth/webauthn/auth/begin — buduje challenge
            if path == '/api/auth/webauthn/auth/begin':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    cfg = _load_settings()
                    creds = cfg.get('webauthn', {}).get('credentials', [])
                    if not creds:
                        self._error(400, 'Brak zarejestrowanych credentials — zarejestruj Windows Hello'); return
                    allowed_ids = [c.get('credential_id') for c in creds if c.get('credential_id')]
                    rp_id, origin = _rp_info()
                    opts = bezp_mod.webauthn_auth_options(rp_id, allowed_ids)
                    self._json({'status': 'ok', 'options': opts, 'rp_id': rp_id, 'origin': origin})
                except Exception as e:
                    self._error(500, f'Webauthn auth/begin: {type(e).__name__}: {e}')
                return

            # POST /api/auth/webauthn/auth/complete — weryfikuje signature
            if path == '/api/auth/webauthn/auth/complete':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    credential = p.get('credential')
                    if not credential: self._error(400, 'Wymagane: credential'); return
                    cfg = _load_settings()
                    creds = cfg.setdefault('webauthn', {}).setdefault('credentials', [])
                    rp_id, origin = _rp_info()
                    res = bezp_mod.webauthn_auth_verify(credential, rp_id, origin, creds)
                    for c in creds:
                        if c.get('credential_id') == res['credential_id']:
                            # F-K9: anty-klon — gdy autentykator prowadzi licznik (>0),
                            # nowy sign_count MUSI wzrosnąć; równy/niższy = możliwy klon
                            # passkey → odmowa logowania. (nowy==0 = autentykator bez
                            # licznika — nie da się egzekwować, dopuszczamy.)
                            stary = int(c.get('sign_count') or 0)
                            nowy = int(res.get('new_sign_count') or 0)
                            if stary > 0 and nowy != 0 and nowy <= stary:
                                _audit_log('webauthn_klon_odrzucony',
                                           f'cred={res["credential_id"][:20]} stary={stary} nowy={nowy}')
                                self._error(401, 'WEBAUTHN_KLON: licznik podpisu nie wzrósł — '
                                            'możliwy sklonowany klucz; logowanie odrzucone')
                                return
                            c['sign_count'] = nowy
                            c['last_used'] = datetime.now().isoformat()
                            break
                    _save_settings(cfg)
                    token = _auth_create_session()
                    _audit_log('webauthn_auth_ok', f'cred={res["credential_id"][:20]}')
                    # Set-Cookie — logowanie Hello z bramki /login musi ustanowić sesję UI
                    # (nawigacja przeglądarki nie może dodać nagłówka X-Auth-Token).
                    try:
                        self._set_headers(200, extra={'Set-Cookie': _session_cookie(token)})
                        self.wfile.write(json.dumps(
                            {'status': 'ok', 'verified': True, 'token': token},
                            ensure_ascii=False).encode('utf-8'))
                    except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                        pass
                except ValueError as e:
                    self._error(400, str(e))
                except Exception as e:
                    self._error(500, f'Webauthn auth/complete: {type(e).__name__}: {e}')
                return

            # ─── PIN ZAPASOWY — fallback gdy Hello niedostępne ──────────
            # POST /api/auth/pin/set — body {pin, current_pin?} lub z X-Auth-Token w nagłówku
            if path == '/api/auth/pin/set':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    p = json.loads(body_raw or b'{}')
                    new_pin = (p.get('pin') or '').strip()
                    if not new_pin:
                        self._error(400, 'Wymagane: pin'); return
                    cfg = _load_settings()
                    auth_cfg = cfg.setdefault('webauthn', {})
                    existing_pin_hash = auth_cfg.get('pin_hash')
                    if existing_pin_hash:
                        tok = self.headers.get('X-Auth-Token', '')
                        current_pin = (p.get('current_pin') or '').strip()
                        if _auth_check_session(tok):
                            pass
                        elif current_pin and bezp_mod.verify_pin(current_pin, existing_pin_hash):
                            pass
                        else:
                            self._error(403, 'Aby zmienić PIN — zaloguj się lub podaj current_pin'); return
                    pin_hash = bezp_mod.set_pin(new_pin)
                    auth_cfg['pin_hash'] = pin_hash
                    auth_cfg['pin_set_at'] = datetime.now().isoformat()
                    _save_settings(cfg)
                    _audit_log('pin_set', 'PIN zapasowy ustawiony/zmieniony')
                    self._json({'status': 'ok', 'set_at': auth_cfg['pin_set_at']})
                except ValueError as e:
                    self._error(400, str(e))
                except Exception as e:
                    self._error(500, f'PIN set: {type(e).__name__}: {e}')
                return

            # POST /api/auth/pin/verify — body {pin}; rate-limited (5 prób → 5 min lockout)
            if path == '/api/auth/pin/verify':
                if not bezp_mod: self._error(500, 'Moduł bezpieczenstwo niezaładowany'); return
                try:
                    import time as _time
                    p = json.loads(body_raw or b'{}')
                    pin = (p.get('pin') or '').strip()
                    if not pin:
                        self._error(400, 'Wymagane: pin'); return
                    cfg = _load_settings()
                    auth_cfg = cfg.setdefault('webauthn', {})
                    pin_hash = auth_cfg.get('pin_hash')
                    if not pin_hash:
                        self._error(400, 'PIN nie ustawiony'); return
                    lockout_until = auth_cfg.get('pin_lockout_until', 0)
                    now = _time.time()
                    if lockout_until > now:
                        rem = int(lockout_until - now)
                        self._error(429, f'Zbyt wiele nieudanych prób. Spróbuj za {rem}s.'); return
                    if bezp_mod.verify_pin(pin, pin_hash):
                        auth_cfg.pop('pin_failed_count', None)
                        auth_cfg.pop('pin_lockout_until', None)
                        auth_cfg['pin_last_used'] = datetime.now().isoformat()
                        _save_settings(cfg)
                        token = _auth_create_session()
                        _audit_log('pin_verify_ok', 'PIN OK')
                        self._json({'status': 'ok', 'verified': True, 'token': token})
                    else:
                        fc = int(auth_cfg.get('pin_failed_count', 0)) + 1
                        auth_cfg['pin_failed_count'] = fc
                        if fc >= 5:
                            auth_cfg['pin_lockout_until'] = now + 300
                            auth_cfg['pin_failed_count'] = 0
                            _audit_log('pin_lockout', '5 nieudanych prób — lockout 5 min')
                        else:
                            _audit_log('pin_verify_fail', f'try {fc}/5')
                        _save_settings(cfg)
                        self._json({'status': 'fail', 'verified': False, 'attempts_left': max(0, 5 - fc)})
                except Exception as e:
                    self._error(500, f'PIN verify: {type(e).__name__}: {e}')
                return

            # POST /api/auth/pin/usun — wymaga autoryzacji
            if path == '/api/auth/pin/usun':
                try:
                    tok = self.headers.get('X-Auth-Token', '')
                    if not _auth_check_session(tok):
                        self._error(403, 'Wymagana autoryzacja'); return
                    cfg = _load_settings()
                    auth_cfg = cfg.setdefault('webauthn', {})
                    had = bool(auth_cfg.pop('pin_hash', None))
                    auth_cfg.pop('pin_set_at', None)
                    auth_cfg.pop('pin_last_used', None)
                    _save_settings(cfg)
                    _audit_log('pin_delete', f'usunięto={had}')
                    self._json({'status': 'ok', 'removed': had})
                except Exception as e:
                    self._error(500, f'PIN usun: {e}')
                return

            # POST /api/auth/webauthn/usun — usuwa credential (prefix matching)
            if path == '/api/auth/webauthn/usun':
                try:
                    p = json.loads(body_raw or b'{}')
                    cid = (p.get('credential_id_prefix', '') or '').rstrip('…').strip()
                    if not cid: self._error(400, 'Wymagane: credential_id_prefix'); return
                    cfg = _load_settings()
                    creds = cfg.setdefault('webauthn', {}).setdefault('credentials', [])
                    before = len(creds)
                    creds[:] = [c for c in creds if not c.get('credential_id','').startswith(cid)]
                    _save_settings(cfg)
                    _audit_log('webauthn_delete', f'removed={before-len(creds)}')
                    self._json({'status': 'ok', 'removed': before - len(creds)})
                except Exception as e:
                    self._error(500, f'Webauthn usun: {e}')
                return

            # ─── POCZTA (POST) ──────────────────────────────────
            # POST /api/poczta/accounts — dodaj/aktualizuj konto
            if path == '/api/poczta/accounts':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: cfg = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                try:
                    acct = poczta_mod.save_konto(cfg)
                    _audit_log('poczta_acct_save', f'{acct.get("id","?")} | {acct.get("email","?")}')
                    self._json({'status': 'ok', 'account': acct})
                except ValueError as e:
                    self._error(400, str(e))
                except Exception as e:
                    self._error(500, f'Błąd zapisu konta: {e}')
                return
            # POST /api/poczta/test — test połączenia IMAP+SMTP
            if path == '/api/poczta/test':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                acct_id = (payload.get('acct') or '').strip()
                if not acct_id: self._error(400, 'Brak acct'); return
                self._json(poczta_mod.test_connection(acct_id)); return
            # POST /api/poczta/send — wyślij wiadomość
            if path == '/api/poczta/send':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                acct_id = (payload.get('acct') or '').strip()
                if not acct_id: self._error(400, 'Brak acct'); return
                try:
                    result = poczta_mod.send_message(
                        acct_id,
                        to=payload.get('to', []),
                        subject=payload.get('subject', ''),
                        body_html=payload.get('body_html', ''),
                        body_text=payload.get('body_text', ''),
                        cc=payload.get('cc'),
                        bcc=payload.get('bcc'),
                        reply_to=payload.get('reply_to', ''),
                        in_reply_to=payload.get('in_reply_to', ''),
                        references=payload.get('references', ''),
                        attachments=payload.get('attachments', []),
                        append_signature=payload.get('append_signature', True),
                        priority=str(payload.get('priority', '3')),
                    )
                    _audit_log('poczta_send', f'{acct_id} | to={payload.get("to")} | subj={payload.get("subject","")[:80]}')
                    self._json(result)
                except Exception as e:
                    self._error(500, f'Błąd wysyłki: {e}')
                return
            # POST /api/poczta/flag — ustaw flagę (\Seen, \Flagged, \Deleted)
            if path == '/api/poczta/flag':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                ok = poczta_mod.set_flag(
                    payload.get('acct'), payload.get('folder'),
                    payload.get('uid'), payload.get('flag'),
                    bool(payload.get('value', True)))
                self._json({'ok': ok}); return
            # POST /api/poczta/move — przenieś do innego folderu
            if path == '/api/poczta/move':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                ok = poczta_mod.move_message(
                    payload.get('acct'), payload.get('src'),
                    payload.get('uid'), payload.get('dest'))
                self._json({'ok': ok}); return
            # POST /api/poczta/signature — zapisz stopkę HTML
            if path == '/api/poczta/signature':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                acct_id = (payload.get('acct') or '').strip()
                if not acct_id: self._error(400, 'Brak acct'); return
                ok = poczta_mod.save_signature(acct_id, payload.get('html', ''))
                self._json({'ok': ok}); return

            # ─── POCZTA: FOLDERY (CREATE/RENAME/EMPTY) ──────────
            # POST /api/poczta/folder/create
            if path == '/api/poczta/folder/create':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.create_folder(payload.get('acct'), payload.get('name', '')))
                return
            # POST /api/poczta/folder/rename
            if path == '/api/poczta/folder/rename':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.rename_folder(
                    payload.get('acct'), payload.get('old_name', ''), payload.get('new_name', '')))
                return
            # POST /api/poczta/folder/empty
            if path == '/api/poczta/folder/empty':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.empty_folder(payload.get('acct'), payload.get('folder', '')))
                return
            # POST /api/poczta/folder/ensure-standard — auto-twórz Sent/Drafts/Trash/Spam/Archive
            if path == '/api/poczta/folder/ensure-standard':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.ensure_standard_folders(payload.get('acct')))
                return
            # ─── POCZTA: AKCJE NA WIADOMOŚCIACH (spam/archive/trash) ───
            # POST /api/poczta/action — action: spam/archive/trash
            if path == '/api/poczta/action':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                acct_id = payload.get('acct')
                folder = payload.get('folder', 'INBOX')
                uid = payload.get('uid', '')
                action = payload.get('action', '')
                if action == 'spam':
                    self._json(poczta_mod.mark_spam(acct_id, folder, uid)); return
                if action == 'archive':
                    self._json(poczta_mod.archive_message(acct_id, folder, uid)); return
                if action == 'trash':
                    self._json(poczta_mod.move_to_trash(acct_id, folder, uid)); return
                self._error(400, f'Nieznana akcja: {action}'); return
            # POST /api/poczta/bulk — akcje na wielu wiadomościach
            if path == '/api/poczta/bulk':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.bulk_action(
                    payload.get('acct'), payload.get('folder', 'INBOX'),
                    payload.get('uids', []), payload.get('action', ''),
                    payload.get('target')))
                return
            # POST /api/poczta/draft — zapisz wersję roboczą
            if path == '/api/poczta/draft':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.save_draft(payload.get('acct'), payload))
                return
            # POST /api/poczta/prefs — zapisz preferencje użytkownika
            if path == '/api/poczta/prefs':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                acct_id = payload.get('acct') or '_global'
                prefs = payload.get('prefs', {})
                ok = poczta_mod.save_prefs(acct_id, prefs)
                self._json({'ok': ok}); return
            # POST /api/poczta/rules — zapisz reguły auto-action
            if path == '/api/poczta/rules':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                acct_id = payload.get('acct') or ''
                rules = payload.get('rules', [])
                ok = poczta_mod.save_rules(acct_id, rules)
                self._json({'ok': ok}); return
            # POST /api/poczta/rules/apply — uruchom reguły TERAZ
            if path == '/api/poczta/rules/apply':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.apply_rules(
                    payload.get('acct'), payload.get('folder', 'INBOX'),
                    payload.get('limit', 100)))
                return
            # POST /api/poczta/archive/auto — uruchom auto-archive
            if path == '/api/poczta/archive/auto':
                if not poczta_mod:
                    self._error(500, 'Moduł poczta niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.apply_auto_archive(
                    payload.get('acct'), int(payload.get('days', 30))))
                return

            # POST /api/poczta/scal-folder — scal src → dst, opcjonalnie usuń src
            if path == '/api/poczta/scal-folder':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                acct_id = (p.get('acct') or '').strip()
                src = p.get('src', '')
                dst = p.get('dst', '')
                delete_src = bool(p.get('delete_src', True))
                if not acct_id or not src or not dst:
                    self._error(400, 'Wymagane: acct, src, dst'); return
                result = poczta_mod.merge_folders(acct_id, src, dst, delete_src=delete_src)
                _audit_log('poczta_merge_folder', f'{acct_id} | {src} → {dst} | moved={result.get("moved")} deleted={result.get("deleted")}')
                self._json(result); return

            # ─── PHASE 2: nowe moduły — POST endpointy ─────────────────
            # POST /api/poczta/kontakty — dodaj/zaktualizuj kontakt
            if path == '/api/poczta/kontakty':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                if p.get('id'):
                    self._json(poczta_mod.update_kontakt(p['id'], p))
                else:
                    self._json(poczta_mod.add_kontakt(p))
                return

            # DELETE /api/poczta/kontakty?id=...  — obsługa w DO_DELETE niżej
            # POST /api/poczta/kontakty/import-vcf — body raw .vcf
            if path == '/api/poczta/kontakty/import-vcf':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try:
                    content = body_raw.decode('utf-8', errors='ignore') if body_raw else ''
                except Exception:
                    content = ''
                self._json(poczta_mod.import_kontakty_vcf(content)); return

            # POST /api/poczta/tagi — dodaj definicję taga
            if path == '/api/poczta/tagi':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.add_tag(p.get('nazwa', ''), p.get('kolor', '#aa8748'))); return

            # POST /api/poczta/tagi/assign — przypisz/usuń tag wiadomości
            if path == '/api/poczta/tagi/assign':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                op = p.get('op', 'add')
                fn = poczta_mod.assign_tag if op == 'add' else poczta_mod.unassign_tag
                self._json(fn(p.get('acct'), p.get('folder'), p.get('uid'), p.get('tag_id'))); return

            # POST /api/poczta/pin — toggle pin
            if path == '/api/poczta/pin':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.toggle_pin(p.get('acct'), p.get('folder'), p.get('uid'))); return

            # POST /api/poczta/snooze — uśpij wiadomość
            if path == '/api/poczta/snooze':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.snooze_message(
                    p.get('acct'), p.get('folder'), p.get('uid'), p.get('until'))); return

            # POST /api/poczta/unsnooze
            if path == '/api/poczta/unsnooze':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.unsnooze_message(p.get('acct'), p.get('folder'), p.get('uid'))); return

            # POST /api/poczta/block — zablokuj nadawcę
            if path == '/api/poczta/block':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.block_sender(p.get('email', ''), p.get('powod', ''))); return

            # POST /api/poczta/unblock
            if path == '/api/poczta/unblock':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.unblock_sender(p.get('email', ''))); return

            # POST /api/poczta/mute — wycisz wątek
            if path == '/api/poczta/mute':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                op = p.get('op', 'mute')
                if op == 'unmute':
                    self._json(poczta_mod.unmute_thread(p.get('temat', ''), p.get('acct', '')))
                else:
                    self._json(poczta_mod.mute_thread(p.get('temat', ''), p.get('acct', '')))
                return

            # POST /api/poczta/snippets — dodaj/zaktualizuj snippet
            if path == '/api/poczta/snippets':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                if p.get('id'):
                    self._json(poczta_mod.update_snippet(p['id'], p))
                else:
                    self._json(poczta_mod.add_snippet(p))
                return

            # POST /api/poczta/signatures — dodaj/zaktualizuj stopkę
            if path == '/api/poczta/signatures':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.save_signature(
                    p.get('acct'), p.get('id', 'default'), p.get('html', ''))); return

            # POST /api/poczta/kolejka — zaplanuj wysyłkę
            if path == '/api/poczta/kolejka':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.schedule_send(
                    p.get('acct'), p.get('dane', {}),
                    p.get('wyslac_o'), p.get('typ', 'scheduled')))
                return

            # POST /api/poczta/kolejka/cancel — anuluj zaplanowaną
            if path == '/api/poczta/kolejka/cancel':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.cancel_scheduled(p.get('id', ''))); return

            # POST /api/poczta/send-advanced — wysyłka z rozszerzonymi opcjami
            if path == '/api/poczta/send-advanced':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                acct = p.pop('acct', None)
                if not acct: self._error(400, 'Brak acct'); return
                self._json(poczta_mod.send_message_advanced(acct, p)); return

            # POST /api/poczta/virtual — dodaj wirtualny folder
            if path == '/api/poczta/virtual':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                self._json(poczta_mod.add_virtual_folder(p)); return

            # POST /api/poczta/link-sprawy — podlinkuj wiadomość do sprawy
            if path == '/api/poczta/link-sprawy':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                op = p.get('op', 'link')
                if op == 'unlink':
                    self._json(poczta_mod.unlink_email(p.get('acct'), p.get('folder'), p.get('uid')))
                else:
                    self._json(poczta_mod.link_email_to_sprawa(
                        p.get('acct'), p.get('folder'), p.get('uid'),
                        p.get('sprawa_id'), bool(p.get('manual', True))))
                return

            # POST /api/poczta/link-sprawy-skan — indeksacja: przeskanuj skrzynki
            # i auto-powiąż wiadomości ze sprawami (po sygnaturze/nazwie).
            if path == '/api/poczta/link-sprawy-skan':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                cases = []
                try:
                    v = json.loads(VAULT.read_text(encoding='utf-8'))
                    cases = [c for c in v.get('cases', []) if not c.get('_deleted')]
                except Exception:
                    pass
                try:
                    res = poczta_mod.auto_link_scan(cases)
                except Exception as e:
                    self._error(500, f'Skan powiązań nie powiódł się: {e}'); return
                _audit_log('poczta_link_skan', f"sprawdzono={res.get('sprawdzono')} powiazano={res.get('powiazano')}")
                self._json(res); return

            # POST /api/poczta/auto-link — AI heurystyka: znajdź sprawę
            if path == '/api/poczta/auto-link':
                if not poczta_mod: self._error(500, 'Moduł poczta niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                cases = []
                try:
                    v = json.loads(VAULT.read_text(encoding='utf-8'))
                    cases = v.get('cases', []) if isinstance(v, dict) else []
                except Exception:
                    cases = []
                sprawa_id = poczta_mod.auto_detect_sprawa(
                    p.get('temat', ''), p.get('tresc', ''), cases)
                self._json({'ok': True, 'sprawa_id': sprawa_id}); return

            # ─── LEX (POST) ─────────────────────────────────────
            # POST /api/lex/upload — body=raw bytes, headers: X-Filename, X-Kategoria, X-Opis (URI-enc)
            if path == '/api/lex/upload':
                if not lex_mod:
                    self._error(500, 'Moduł lex niezaładowany'); return
                if not body_raw:
                    self._error(400, 'Pusty plik'); return
                fname = self.headers.get('X-Filename', '') or 'lex.bin'
                try: fname = urllib.parse.unquote(fname)
                except Exception: pass
                kat = self.headers.get('X-Kategoria', 'Inne') or 'Inne'
                try: kat = urllib.parse.unquote(kat)
                except Exception: pass
                opis = self.headers.get('X-Opis', '') or ''
                try: opis = urllib.parse.unquote(opis)
                except Exception: pass
                mime = self.headers.get('Content-Type', '') or ''
                try:
                    it = lex_mod.save_file_item(fname, body_raw, opis=opis, kategoria=kat, mime=mime)
                    _audit_log('lex_upload_file', f'{it["id"]} {fname} ({len(body_raw)} B)')
                    self._json({'status': 'ok', 'item': it})
                except ValueError as e:
                    self._error(400, str(e))
                except Exception as e:
                    self._error(500, f'Błąd LEX upload: {e}')
                return

            # POST /api/lex/text — body JSON: {nazwa, tresc, opis?, kategoria?}
            if path == '/api/lex/text':
                if not lex_mod:
                    self._error(500, 'Moduł lex niezaładowany'); return
                try:
                    payload = json.loads(body_raw or b'{}')
                except Exception as e:
                    self._error(400, f'Invalid JSON: {e}'); return
                try:
                    it = lex_mod.save_text_item(
                        nazwa=payload.get('nazwa', ''),
                        tresc=payload.get('tresc', ''),
                        opis=payload.get('opis', ''),
                        kategoria=payload.get('kategoria', 'Inne'),
                        streszczenie=payload.get('streszczenie', ''),
                    )
                    _audit_log('lex_upload_text', f'{it["id"]} {it["nazwa"]} ({it["rozmiar_kb"]} KB)')
                    self._json({'status': 'ok', 'item': it})
                except ValueError as e:
                    self._error(400, str(e))
                except Exception as e:
                    self._error(500, f'Błąd LEX text: {e}')
                return

            # POST /api/lex/{id}/meta — patch (nazwa, opis, kategoria, cases[], tresc)
            m = re.match(r'^/api/lex/([^/]+)/meta$', path)
            if m:
                if not lex_mod:
                    self._error(500, 'Moduł lex niezaładowany'); return
                lid = urllib.parse.unquote(m.group(1))
                try:
                    patch = json.loads(body_raw or b'{}')
                except Exception as e:
                    self._error(400, f'Invalid JSON: {e}'); return
                if not isinstance(patch, dict):
                    self._error(400, 'Patch musi być obiektem'); return
                it = lex_mod.update_meta(lid, patch)
                if not it:
                    self._error(404, f'LEX item nie znaleziony: {lid}'); return
                _audit_log('lex_meta', f'{lid} fields={list(patch.keys())}')
                self._json({'status': 'ok', 'item': it})
                return

            # ─── ARTEFAKTY (POST) ──────────────────────────────
            # POST /api/case/{id}/artefakt — body JSON: {agent_key, md_content, preset_label?, title?}
            # Zapisuje md+json+docx do SPRAWY_DIR/<sprawa>/_claude/<agent>/v_N_TS.{md,json,docx}
            # i dopisuje wpis do vault.cases[].artefakty[]
            m = re.match(r'^/api/case/([^/]+)/artefakt$', path)
            if m:
                if not artefakty_mod:
                    self._error(500, 'Moduł artefakty niezaładowany'); return
                cid = urllib.parse.unquote(m.group(1))
                _, case = self._find_case(cid)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {cid}'); return
                try:
                    payload = json.loads(body_raw or b'{}')
                except Exception as e:
                    self._error(400, f'Invalid JSON: {e}'); return
                agent_key = (payload.get('agent_key') or '').strip()
                md_content = payload.get('md_content') or ''
                preset_label = payload.get('preset_label') or ''
                title = payload.get('title') or ''
                if not agent_key:
                    self._error(400, 'Wymagane: agent_key'); return
                try:
                    art = artefakty_mod.save_artefakt(
                        case.get('folder'), agent_key, md_content,
                        preset_label=preset_label, title=title)
                except Exception as e:
                    self._error(500, f'Błąd zapisu artefaktu: {e}'); return
                # Dopisz do vault.cases[].artefakty[]
                with VAULT_LOCK:
                    if VAULT.exists():
                        try:
                            v = json.loads(VAULT.read_text(encoding='utf-8'))
                            for c in v.get('cases', []):
                                if c.get('id') == cid or c.get('folder') == case.get('folder'):
                                    c.setdefault('artefakty', []).insert(0, art)
                                    if 'liczba_artefaktow' in c or True:
                                        c['liczba_artefaktow'] = len(c.get('artefakty', []))
                                    break
                            tmp = VAULT.with_suffix('.tmp')
                            tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
                            tmp.replace(VAULT)
                        except Exception as e:
                            print(f'[artefakt] vault update failed: {e}')
                _audit_log('artefakt_save', f'{cid} | {agent_key} | v{art.get("wersja")} | {art.get("rozmiar_md_zn")} zn')
                self._json({'status': 'ok', 'artefakt': art})
                return

            # POST /api/case/{id}/artefakt-upload-raw — body = surowe bajty pliku (bez base64/JSON)
            # Metadane w nagłówkach: X-Filename (URL-encoded), X-Agent-Key, X-Preset-Label, X-Title
            # Wspiera duże PDF/DOCX (kilkaset MB) bez ×1.33 overhead base64 i bez memory blow-up JSON.
            m = re.match(r'^/api/case/([^/]+)/artefakt-upload-raw$', path)
            if m:
                if not artefakty_mod:
                    self._error(500, 'Moduł artefakty niezaładowany'); return
                cid = urllib.parse.unquote(m.group(1))
                _, case = self._find_case(cid)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {cid}'); return
                # Metadane z nagłówków (URL-decoded żeby obsłużyć polskie znaki w nazwach)
                filename = urllib.parse.unquote(self.headers.get('X-Filename', '')).strip()
                explicit_agent = (self.headers.get('X-Agent-Key', '') or '').strip()
                preset_label = urllib.parse.unquote(self.headers.get('X-Preset-Label', '') or '')
                title = urllib.parse.unquote(self.headers.get('X-Title', '') or '') or filename
                if not filename:
                    self._error(400, 'Wymagany nagłówek: X-Filename'); return
                if not body_raw:
                    self._error(400, 'Brak ciała żądania — plik pusty'); return
                # body_raw to już bezpośrednio bajty pliku
                self._handle_artefakt_upload(case, cid, filename, body_raw, explicit_agent, preset_label, title)
                return

            # POST /api/case/{id}/artefakt-upload — body JSON: {filename, file_b64, agent_key?, preset_label?, title?}
            # Legacy endpoint (base64+JSON). Dla małych plików.
            # Zwraca: {artefakt, sekcje, agent_key_detected, md_extracted}
            m = re.match(r'^/api/case/([^/]+)/artefakt-upload$', path)
            if m:
                if not artefakty_mod:
                    self._error(500, 'Moduł artefakty niezaładowany'); return
                cid = urllib.parse.unquote(m.group(1))
                _, case = self._find_case(cid)
                if not case:
                    self._error(404, f'Sprawa nie znaleziona: {cid}'); return
                try:
                    payload = json.loads(body_raw or b'{}')
                except Exception as e:
                    self._error(400, f'Invalid JSON: {e}'); return
                filename = (payload.get('filename') or '').strip()
                file_b64 = payload.get('file_b64') or ''
                explicit_agent = (payload.get('agent_key') or '').strip()
                preset_label = payload.get('preset_label') or ''
                title = payload.get('title') or filename or ''
                if not filename or not file_b64:
                    self._error(400, 'Wymagane: filename + file_b64'); return
                try:
                    import base64
                    file_bytes = base64.b64decode(file_b64)
                except Exception as e:
                    self._error(400, f'Błąd base64: {e}'); return
                # Deleguj do wspólnego helpera (ten sam pipeline co raw)
                self._handle_artefakt_upload(case, cid, filename, file_bytes, explicit_agent, preset_label, title)
                return

            # ─── BIBLIOTEKA (POST) ──────────────────────────────
            # POST /api/biblioteka/upload?kind=&kategoria=  (X-Filename header, surowe bajty)
            if path == '/api/biblioteka/upload':
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                kind = (qs.get('kind') or ['materialy'])[0]
                kategoria = (qs.get('kategoria') or [''])[0]
                fname_raw = self.headers.get('X-Filename', '') or 'plik.bin'
                try: fname = urllib.parse.unquote(fname_raw)
                except Exception: fname = fname_raw
                mime = self.headers.get('Content-Type', '') or ''
                if not body_raw:
                    self._error(400, 'Pusty plik'); return
                try:
                    entry = biblioteka_mod.save_item(kind, fname, body_raw, kategoria=kategoria, mime=mime)
                    _audit_log('biblioteka_upload', f'{entry["id"]} {fname} kind={kind} ({len(body_raw)} B)')
                    self._json({'status': 'ok', 'item': entry})
                except ValueError as e:
                    self._error(400, str(e))
                except Exception as e:
                    self._error(500, f'Błąd uploadu: {e}')
                return

            # POST /api/biblioteka/text — utwórz pozycję tekstową {kind, nazwa, html, kategoria}
            if path == '/api/biblioteka/text':
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                try:
                    entry = biblioteka_mod.save_text_item(p.get('kind', 'materialy'),
                                                          p.get('nazwa', ''), p.get('html', ''),
                                                          kategoria=p.get('kategoria', ''))
                    self._json({'status': 'ok', 'item': entry})
                except Exception as e:
                    self._error(500, f'Błąd: {e}')
                return

            # POST /api/biblioteka/item/{id}/save-html — nadpisz treść (edycja) {html}
            m = re.match(r'^/api/biblioteka/item/([^/]+)/save-html$', path)
            if m:
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                item_id = urllib.parse.unquote(m.group(1))
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                it = biblioteka_mod.overwrite_html(item_id, p.get('html', ''))
                if not it: self._error(400, 'Nie można zapisać (typ nieedytowalny lub brak pozycji)'); return
                _audit_log('biblioteka_save_html', item_id)
                self._json({'status': 'ok', 'item': it}); return

            # POST /api/biblioteka/item/{id}/to-pdf — utwórz kopię PDF w bibliotece
            m = re.match(r'^/api/biblioteka/item/([^/]+)/to-pdf$', path)
            if m:
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                item_id = urllib.parse.unquote(m.group(1))
                it = biblioteka_mod.save_pdf_copy(item_id)
                if not it: self._error(503, 'Konwersja do PDF nieudana (zainstaluj LibreOffice) lub typ niewspierany'); return
                _audit_log('biblioteka_to_pdf', f'{item_id} -> {it["id"]}')
                self._json({'status': 'ok', 'item': it}); return

            # POST /api/biblioteka/item/{id}/attach — dołącz do sprawy {case_id, as_pdf?}
            m = re.match(r'^/api/biblioteka/item/([^/]+)/attach$', path)
            if m:
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                item_id = urllib.parse.unquote(m.group(1))
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                case_id = p.get('case_id', '')
                if not case_id: self._error(400, 'Wymagane: case_id'); return
                # audyt v2 #10: biblioteka.attach_to_case ma własny read-modify-write
                # vault.json — MUSI iść pod VAULT_LOCK, inaczej współbieżny sync/edycja
                # nadpisze cały plik (lost update — dopięty dokument znika).
                try:
                    with _VaultFileLock(fail_closed=True):
                        r = biblioteka_mod.attach_to_case(item_id, case_id, VAULT, SPRAWY_DIR, as_pdf=bool(p.get('as_pdf')))
                except VaultLockTimeout:
                    self._error(503, 'VAULT_ZAJETY: vault blokowany przez inny zapis — spróbuj ponownie'); return
                if r.get('success'):
                    _audit_log('biblioteka_attach', f'{item_id} -> {case_id} = {r.get("dokument_id")}')
                    self._json(r)
                else:
                    self._error(400, r.get('error', 'attach failed'))
                return

            # POST /api/biblioteka/item/{id}/meta — zmiana nazwa/kategoria {nazwa?, kategoria?}
            m = re.match(r'^/api/biblioteka/item/([^/]+)/meta$', path)
            if m:
                if not biblioteka_mod:
                    self._error(500, 'Moduł biblioteka niezaładowany'); return
                item_id = urllib.parse.unquote(m.group(1))
                try: p = json.loads(body_raw or b'{}')
                except Exception as e: self._error(400, f'Invalid JSON: {e}'); return
                it = biblioteka_mod.update_meta(item_id, p)
                if not it: self._error(404, 'Pozycja nie znaleziona'); return
                self._json({'status': 'ok', 'item': it}); return

            # ─── SKANER OCR (POST) ──────────────────────────────
            if path == '/api/skaner/upload':
                self._skaner_upload(body_raw); return

            # POST /api/skaner/scan — skanowanie z parametrami (WIA)
            if path == '/api/skaner/scan':
                self._skaner_scan(body_raw); return

            # POST /api/skaner/scan-dialog — natywny dialog Windows
            if path == '/api/skaner/scan-dialog':
                self._skaner_scan_dialog(); return

            # POST /api/skaner/scan-escl — skanowanie przez eSCL (HP REST API)
            # ZALECANE dla HP MFP — daje wyniki identyczne z HP Smart, omija WIA
            if path == '/api/skaner/scan-escl':
                self._skaner_scan_escl(body_raw); return

            # POST /api/skaner/escl-check — sprawdź czy IP wskazuje na działający eSCL
            if path == '/api/skaner/escl-check':
                self._skaner_escl_check(body_raw); return

            # POST /api/skaner/escl-status — bieżący stan skanera eSCL (Idle/ADF)
            if path == '/api/skaner/escl-status':
                self._skaner_escl_status(body_raw); return

            # POST /api/skaner/hotfolder/start — uruchom watch
            if path == '/api/skaner/hotfolder/start':
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                try: payload = json.loads(body_raw or b'{}')
                except: self._error(400, 'Invalid JSON'); return
                fp = (payload.get('path') or '').strip()
                interval = int(payload.get('interval_sec', 10))
                auto_case = (payload.get('auto_assign_case_id') or '').strip()
                auto_ocr = bool(payload.get('auto_ocr', False))
                r = skaner_mod.hotfolder_start(
                    fp, interval,
                    auto_assign_case_id=auto_case,
                    auto_ocr=auto_ocr,
                    vault_path=VAULT if auto_case else None,
                    sprawy_dir=SPRAWY_DIR if auto_case else None,
                )
                if r.get('success'): self._json(r)
                else: self._error(400, r.get('error', 'hotfolder start failed'))
                return

            # POST /api/skaner/hotfolder/stop
            if path == '/api/skaner/hotfolder/stop':
                if not skaner_mod:
                    self._error(500, 'Moduł skaner niezaładowany'); return
                self._json(skaner_mod.hotfolder_stop()); return

            # POST /api/skaner/stage/{session_id}/save — podział na pliki + zapis do repo
            m = re.match(r'^/api/skaner/stage/([^/]+)/save$', path)
            if m:
                sid = urllib.parse.unquote(m.group(1))
                self._skaner_stage_save(sid, body_raw); return

            # POST /api/skaner/stage/{session_id}/page/{filename}/rotate — obrót pojedynczej strony
            m = re.match(r'^/api/skaner/stage/([^/]+)/page/([^/]+)/rotate$', path)
            if m:
                sid = urllib.parse.unquote(m.group(1))
                fname = urllib.parse.unquote(m.group(2))
                if not skaner_dev:
                    self._error(500, 'Moduł skaner_device niezaładowany'); return
                try:
                    payload = json.loads(body_raw or b'{}')
                except Exception as e:
                    self._error(400, f'Invalid JSON: {e}'); return
                deg = int(payload.get('degrees', 90))
                r = skaner_dev.stage_rotate_page(sid, fname, deg)
                if r.get('success'):
                    self._json(r)
                else:
                    self._error(400, r.get('error', 'rotate failed'))
                return

            # POST /api/skaner/stage/{session_id}/page/{filename}/ocr — OCR per strona (podgląd)
            m = re.match(r'^/api/skaner/stage/([^/]+)/page/([^/]+)/ocr$', path)
            if m:
                sid = urllib.parse.unquote(m.group(1))
                fname = urllib.parse.unquote(m.group(2))
                if not skaner_dev:
                    self._error(500, 'Moduł skaner_device niezaładowany'); return
                try:
                    payload = json.loads(body_raw or b'{}')
                except Exception:
                    payload = {}
                lang = payload.get('lang', 'pol+eng')
                r = skaner_dev.stage_ocr_page(sid, fname, lang=lang)
                if r.get('success'):
                    self._json(r)
                else:
                    self._error(400, r.get('error', 'ocr failed'))
                return

            # POST /api/skaner/stage/{session_id}/page/{filename}/delete — trwałe kasowanie strony
            m = re.match(r'^/api/skaner/stage/([^/]+)/page/([^/]+)/delete$', path)
            if m:
                sid = urllib.parse.unquote(m.group(1))
                fname = urllib.parse.unquote(m.group(2))
                if not skaner_dev:
                    self._error(500, 'Moduł skaner_device niezaładowany'); return
                r = skaner_dev.stage_delete_page(sid, fname)
                if r.get('success'):
                    self._json(r)
                else:
                    self._error(400, r.get('error', 'delete failed'))
                return

            # POST /api/skaner/upload/{id}/ocr — uruchom OCR
            m = re.match(r'^/api/skaner/upload/([^/]+)/ocr$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._skaner_ocr(uid, body_raw); return

            # POST /api/case/{case_id}/document/{doc_id}/ocr — OCR dokumentu z akt sprawy
            m = re.match(r'^/api/case/([^/]+)/document/([^/]+)/ocr$', path)
            if m:
                case_id = urllib.parse.unquote(m.group(1))
                doc_id = urllib.parse.unquote(m.group(2))
                self._case_doc_ocr(case_id, doc_id, body_raw); return

            # Bulk OCR — jedno zadanie w tle (przeżywa przeładowania klienta)
            if path == '/api/ocr/bulk-start':
                self._bulk_ocr_start(body_raw); return
            if path == '/api/ocr/bulk-status':
                self._bulk_ocr_status(); return
            if path == '/api/ocr/bulk-cancel':
                self._bulk_ocr_cancel(); return

            # POST /api/skaner/upload/{id}/meta — patch metadanych
            m = re.match(r'^/api/skaner/upload/([^/]+)/meta$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._skaner_meta(uid, body_raw); return

            # POST /api/skaner/upload/{id}/manual-text — wklejony tekst (po Claude vision)
            m = re.match(r'^/api/skaner/upload/([^/]+)/manual-text$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._skaner_manual_text(uid, body_raw); return

            # POST /api/skaner/upload/{id}/rotate
            m = re.match(r'^/api/skaner/upload/([^/]+)/rotate$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._skaner_rotate(uid, body_raw); return

            # POST /api/skaner/upload/{id}/remove-pages
            m = re.match(r'^/api/skaner/upload/([^/]+)/remove-pages$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._skaner_remove_pages(uid, body_raw); return

            # POST /api/skaner/merge — łączenie wielu PDFów
            if path == '/api/skaner/merge':
                self._skaner_merge(body_raw); return

            # POST /api/skaner/upload/{id}/assign — przypisz do istniejącej sprawy
            m = re.match(r'^/api/skaner/upload/([^/]+)/assign$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._skaner_assign(uid, body_raw); return

            # POST /api/skaner/upload/{id}/create-case — utwórz nową sprawę
            m = re.match(r'^/api/skaner/upload/([^/]+)/create-case$', path)
            if m:
                uid = urllib.parse.unquote(m.group(1))
                self._skaner_create_case(uid, body_raw); return

            self._error(404, f'Not found: POST {path}')
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault chwilowo zablokowany przez inny zapis — ponów żądanie')
            return
        except Exception as e:
            self._error(500, f'Server error: {e}')

    # ─── handlers ──────────────────────────────────────────────
    # Rozszerzenia statyczne objęte walidacją warunkową (If-Modified-Since → 304).
    # Vault/JSON danych celowo poza listą — zawsze świeże, bez negocjacji.
    _STATIC_304_EXT = {'.js', '.css', '.woff2', '.ttf', '.png', '.ico', '.svg', '.jpg', '.jpeg'}

    # Kompresja gzip dla dużych odpowiedzi tekstowych (vault.json ~9 MB → ~1 MB).
    # Bez tego przeglądarka pobiera cały vault przy każdym ładowaniu → „Ładowanie…".
    _GZIP_EXTS = {'.json', '.js', '.html', '.htm', '.css', '.svg', '.txt', '.map', '.markdown', '.md'}
    def _gzip_maybe(self, data: bytes, ext: str, extra: dict):
        try:
            ae = (self.headers.get('Accept-Encoding') or '').lower()
            if 'gzip' in ae and ext.lower() in self._GZIP_EXTS and len(data) > 1024:
                import gzip as _gz
                body = _gz.compress(data, 6)
                e = dict(extra or {})
                e['Content-Encoding'] = 'gzip'
                e['Vary'] = 'Accept-Encoding'
                return body, e
        except Exception:
            pass
        return data, (extra or {})

    def _serve_vault_slim(self):
        """Serwuje vault.json BEZ ocr_text (7+ MB → ~1 MB) — szybki bootstrap UI.
        Pełny vault (z ocr_text) jest pod /api/vault-full (widok Akt)."""
        try:
            mt = VAULT.stat().st_mtime
        except Exception:
            self._serve_file(VAULT); return
        if _VAULT_SLIM.get('mtime') != mt:
            try:
                v = json.loads(VAULT.read_text(encoding='utf-8'))
                for c in v.get('cases', []) or []:
                    for d in c.get('dokumenty', []) or []:
                        t = d.get('ocr_text')
                        if t:
                            d['ocr_len'] = len(t)
                            d['ocr_text'] = ''
                _VAULT_SLIM['data'] = json.dumps(v, ensure_ascii=False).encode('utf-8')
                _VAULT_SLIM['mtime'] = mt
            except Exception as e:
                print(f'[vault_slim] {e}')
                self._serve_file(VAULT); return
        data = _VAULT_SLIM['data']
        body, extra = self._gzip_maybe(data, '.json', {'Cache-Control': 'no-cache'})
        try:
            self._set_headers(200, 'application/json; charset=utf-8', extra)
            self.wfile.write(body)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass

    def _serve_file(self, fp: Path):
        if not fp.exists():
            self._error(404, f'File not found: {fp.name}')
            return
        ext = fp.suffix.lower()
        ctype = CONTENT_TYPES.get(ext, 'application/octet-stream')
        try:
            if ext in self._STATIC_304_EXT:
                # Walidacja warunkowa: przy niezmienionym pliku odpowiadamy 304
                # bez treści — F5 nie pobiera ponownie ~1,5 MB skryptów i fontów,
                # a zmiana pliku na dysku natychmiast unieważnia kopię przeglądarki.
                mtime = fp.stat().st_mtime
                last_mod = time.strftime('%a, %d %b %Y %H:%M:%S GMT', time.gmtime(mtime))
                # Porównanie dokładne stringów (przeglądarka odsyła Last-Modified
                # wiernie) — bez parsowania dat, stref i DST.
                ims = (self.headers.get('If-Modified-Since') or '').strip()
                if ims and ims == last_mod:
                    self.send_response(304)
                    self.send_header('Last-Modified', last_mod)
                    self.send_header('Cache-Control', 'no-cache')
                    self.end_headers()
                    return
                data = fp.read_bytes()
                body, extra = self._gzip_maybe(data, ext, {
                    'Content-Disposition': _safe_content_disposition(fp.name, 'inline'),
                    'Last-Modified': last_mod,
                    # no-cache (a nie no-store): przeglądarka może przechować kopię,
                    # ale musi ją zrewalidować — dostanie 304 jeśli plik bez zmian.
                    'Cache-Control': 'no-cache',
                })
                self._set_headers(200, ctype, extra)
                self.wfile.write(body)
                return
            data = fp.read_bytes()
            _dod = {'Content-Disposition': _safe_content_disposition(fp.name, 'inline')}
            if ext in ('.html', '.htm'):
                # HTML BEZ no-cache było źródłem „zmiany nie widać": okno trzymało
                # stary eadmin.html ze starymi ?v → nowy JS nigdy nie wchodził.
                # no-cache = przeglądarka MUSI rewalidować HTML przy każdym wejściu.
                _dod['Cache-Control'] = 'no-cache'
            body, extra = self._gzip_maybe(data, ext, _dod)
            self._set_headers(200, ctype, extra)
            self.wfile.write(body)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            # Klient anulował pobieranie pliku (np. nawigacja w innej zakładce) — ignoruj
            pass

    def _serve_file_from_sprawy(self, rel: str):
        p = safe_path(SPRAWY_DIR, rel)
        if not p or not p.exists() or not p.is_file():
            self._error(404, f'File not in Sprawy: {rel}')
            return
        self._serve_file(p)

    # ─── N7 DANACO PULPIT ────────────────────────────────────────────
    def _serve_pulpit(self):
        """GET /api/pulpit?tryb=&case= → projekcja 17 sekcji vault 2.2 (MASTER §6.3).
        Czysty ODCZYT vaulta (tryb pasywny): nie bierze VAULT_LOCK do mutacji.
        Czytamy pod VAULT_LOCK krótko, by nie złapać połowicznego zapisu współbieżnego
        (R-4: writer to hub_sync_vault; my tylko czytamy spójny snapshot)."""
        try:
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            tryb = (q.get('tryb', ['pelny'])[0] or 'pelny').strip()
            if tryb not in _PULPIT_TRYBY:
                self._error(400, f'Nieznany tryb: {tryb}. Dozwolone: {", ".join(_PULPIT_TRYBY)}'); return
            case_id = (q.get('case', [''])[0] or '').strip()
            if not VAULT.exists():
                self._error(404, 'vault.json not found - run /api/reindex'); return
            # Snapshot vaulta pod lockiem (spójny odczyt, bez mutacji → R-4 OK).
            # audyt v2 #48: czysty GET → blokada read-only (fail_closed=False) — pod
            # kontencją >10 s degraduje łagodnie zamiast zwracać 503.
            with VAULT_LOCK_RO:
                v = json.loads(VAULT.read_text(encoding='utf-8'))
            cases = v.get('cases', []) or []
            if case_id:
                wybrana = None
                for c in cases:
                    if c.get('id') == case_id or c.get('folder') == case_id:
                        wybrana = c; break
                if wybrana is None:
                    # dopasowanie rozmyte (slug) — reużyj logiki _find_case na świeżym snapshot
                    def _norm(s):
                        return re.sub(r'[^a-z0-9]', '', str(s or '').lower())
                    nq = _norm(case_id)
                    if len(nq) >= 6:
                        for c in cases:
                            for pole in (c.get('id'), c.get('folder'), c.get('sygnatura'), c.get('klient')):
                                n = _norm(pole)
                                if n and (n == nq or nq in n or (len(n) >= 6 and n in nq)):
                                    wybrana = c; break
                            if wybrana is not None:
                                break
                if wybrana is None:
                    self._error(404, f'Sprawa nie znaleziona: {case_id}'); return
                self._json({'tryb': tryb, 'pulpit': _pulpit_projekcja(wybrana, tryb)})
                return
            # Bez case → projekcja wszystkich spraw (lista; UI wybiera).
            projekcje = [_pulpit_projekcja(c, tryb) for c in cases]
            self._json({'tryb': tryb, 'liczba_spraw': len(projekcje), 'sprawy': projekcje})
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault chwilowo zablokowany — ponów żądanie')
        except Exception as e:
            self._error(500, f'pulpit failed: {type(e).__name__}: {e}')

    # ─── N8 DANACO CHAT — strumień SSE ───────────────────────────────
    # ─── N9 — CZAT NA ŻYWO (belka boczna + dymek awatara) ─────────────
    # Osobny kanał od mostu N8: wiadomość operatora → JEDNO synchroniczne
    # wywołanie Claude Code z kontynuacją sesji (hub_czat.obsluz_czat).
    def _serve_czat_live_status(self):
        """GET /api/czat-live/status — łączność z Claude Code (0 tokenów)."""
        try:
            import hub_czat
            hub_czat.obsluz_status(self)
        except Exception as e:
            self._error(500, f'czat-live status: {type(e).__name__}: {e}')

    def _handle_czat_live(self, body_raw: bytes):
        """POST /api/czat-live — jedna wymiana czatu (claude -p, --resume)."""
        try:
            import hub_czat
            dane = json.loads(body_raw or b'{}')
            hub_czat.obsluz_czat(self, dane)
        except Exception as e:
            self._error(500, f'czat-live: {type(e).__name__}: {e}')

    def _handle_czat_live_stop(self, body_raw: bytes):
        """POST /api/czat-live/stop — przerwanie bieżącej wymiany {id_biegu}."""
        try:
            import hub_czat
            dane = json.loads(body_raw or b'{}')
            hub_czat.obsluz_stop(self, dane)
        except Exception as e:
            self._error(500, f'czat-live stop: {type(e).__name__}: {e}')

    def _handle_czat_live_pauza(self, body_raw: bytes):
        """POST /api/czat-live/pauza — wstrzymanie wymiany {id_biegu} (SIGSTOP)."""
        try:
            import hub_czat
            dane = json.loads(body_raw or b'{}')
            hub_czat.obsluz_pauza(self, dane)
        except Exception as e:
            self._error(500, f'czat-live pauza: {type(e).__name__}: {e}')

    def _handle_czat_live_wznow(self, body_raw: bytes):
        """POST /api/czat-live/wznow — wznowienie wymiany {id_biegu} (SIGCONT)."""
        try:
            import hub_czat
            dane = json.loads(body_raw or b'{}')
            hub_czat.obsluz_wznow(self, dane)
        except Exception as e:
            self._error(500, f'czat-live wznow: {type(e).__name__}: {e}')

    def _handle_czat_live_plik(self, body_raw: bytes):
        """POST /api/czat-live/plik — załącznik czatu (base64 → dysk serwera)."""
        try:
            import hub_czat
            dane = json.loads(body_raw or b'{}')
            hub_czat.obsluz_plik(self, dane)
        except Exception as e:
            self._error(500, f'czat-live plik: {type(e).__name__}: {e}')

    def _serve_czat_live_rozmowy(self):
        """GET /api/czat-live/rozmowy?od=N — rozmowy czatu zmienione po zapisie N (synchronizacja urządzeń)."""
        try:
            import hub_czat_rozmowy
            hub_czat_rozmowy.obsluz_get(self)
        except Exception as e:
            self._error(500, f'czat-live rozmowy: {type(e).__name__}: {e}')

    def _handle_czat_live_rozmowy(self, body_raw: bytes):
        """POST /api/czat-live/rozmowy — zmiany rozmów z urządzenia, scalenie, odpowiedź jak GET."""
        try:
            import hub_czat_rozmowy
            dane = json.loads(body_raw or b'{}')
            hub_czat_rozmowy.obsluz_post(self, dane)
        except Exception as e:
            self._error(500, f'czat-live rozmowy: {type(e).__name__}: {e}')

    def _serve_czat_live_skille(self):
        """GET /api/czat-live/skille — skille lokalne + marketplace."""
        try:
            import hub_czat
            hub_czat.obsluz_skille(self)
        except Exception as e:
            self._error(500, f'czat-live skille: {type(e).__name__}: {e}')

    def _serve_czat_live_pobierz(self):
        """GET /api/czat-live/pobierz?p=<sciezka> — pobranie/podgląd pliku
        wygenerowanego przez model (Harvey lub Danaco Pilot). Walidacja:
        realpath + biała lista korzeni (wzór hub_eadmin._sciezka_dozwolona);
        serwujemy wyłącznie zwykłe pliki, jako załącznik (attachment)."""
        try:
            _KORZ = ('/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/pamiec', '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/eadmin-memory',
                     '/danaco-server/danaco-projects', '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/home')
            # Audyt 07.10.2026: usunięte '/opt/danaco' (nie istnieje) i '/srv' (po przeprowadzce
            # to surowy dysk danych wszystkich kont, w tym sekretami).
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            surowa = (q.get('p') or [''])[0]
            if not surowa:
                self._error(400, 'Brak parametru p (ścieżka pliku).')
                return
            rzecz = os.path.realpath(urllib.parse.unquote(surowa))
            if not any(rzecz == k or rzecz.startswith(k + '/') for k in _KORZ):
                self._error(403, 'Ścieżka poza dozwolonymi korzeniami.')
                return
            fp = Path(rzecz)
            if not fp.is_file():
                self._error(404, f'Plik nie znaleziony: {fp.name}')
                return
            ctype = CONTENT_TYPES.get(fp.suffix.lower(), 'application/octet-stream')
            data = fp.read_bytes()
            self._set_headers(200, ctype, {
                'Content-Disposition': _safe_content_disposition(fp.name, 'attachment'),
                'Content-Length': str(len(data)),
            })
            self.wfile.write(data)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass
        except Exception as e:
            self._error(500, f'czat-live pobierz: {type(e).__name__}: {e}')

    # ─── MOST czat→silnik ──────────────────────────────────────────────
    def _serve_czat_live_podglad(self, id_biegu: str):
        """GET /api/czat-live/podglad/<id_biegu>?od=N — podgląd wymiany na żywo."""
        try:
            import hub_czat
            hub_czat.obsluz_podglad(self, id_biegu)
        except Exception as e:
            self._error(500, f'czat-live podglad: {type(e).__name__}: {e}')

    def _handle_czat_live_uruchom_silnik(self, body_raw: bytes):
        """POST /api/czat-live/uruchom-silnik — handoff Harveya do pełnej
        procedury silnika. Adapter cienki → hub_czat."""
        if not ANALIZA_W_TLE:
            _audit_log('uruchom_silnik_odmowa', 'analiza w tle wyłączona')
            self._error(409, KOMUNIKAT_BEZ_TLA)
            return
        try:
            import hub_czat
            dane = json.loads(body_raw or b'{}')
            hub_czat.obsluz_uruchom_silnik(self, dane)
        except Exception as e:
            self._error(500, f'czat-live uruchom-silnik: {type(e).__name__}: {e}')

    def _serve_most_strumien(self, job_id: str):
        """GET /api/most/strumien/<job_id>?od=<n> — SSE tailujące na żywo
        strumienie/<job_id>.jsonl.

        Producent jest procesem ODDZIELNYM — model TU NIE jest uruchamiany.
        Offset `od` = liczba linii już odebranych (reconnect bez duplikatów).
        13-decyzje-serwer-hub.md §Strumień SSE mostu — endpoint."""
        jid = re.sub(r'[^A-Za-z0-9_\-.]', '', str(job_id or ''))[:120]
        if not jid:
            self._error(400, 'Niepoprawny job_id.')
            return
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        try:
            od = int((q.get('od') or ['0'])[0])
        except (TypeError, ValueError):
            od = 0
        if od < 0:
            od = 0

        plik_strumienia = MOST_STRUMIENIE / f'{jid}.jsonl'
        plik_wyniku = _most_wyniki_dir() / f'{jid}.json'

        try:
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
            self.send_header('Cache-Control', 'no-cache, no-store')
            self.send_header('Connection', 'keep-alive')
            # Strumień SSE nie ma Content-Length: po jego końcu połączenie musi
            # zostać zamknięte, inaczej klient nie dostanie EOF (HTTP/1.0 + keep-alive).
            self.close_connection = True
            self.send_header('X-Accel-Buffering', 'no')   # bez buforowania proxy (Caddy)
            self.end_headers()
            self.wfile.write(b'retry: 3000\n\n')
            self.wfile.flush()
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            return

        # Czytane z atrybutów modułu przy KAŻDYM wywołaniu (nie stałe funkcji) —
        # testy podmieniają serwer_hub.MOST_SSE_* na małe wartości, żeby nie
        # czekać realnych 30 s / 5 min.
        KROK_S = MOST_SSE_KROK_S
        KEEPALIVE_S = MOST_SSE_KEEPALIVE_S
        LIMIT_START_S = MOST_SSE_LIMIT_START_S
        LIMIT_NIEAKTYWNOSCI_S = MOST_SSE_LIMIT_NIEAKTYWNOSCI_S
        LIMIT_WYNIK_S = MOST_SSE_LIMIT_WYNIK_S

        def _wyslij(zdarzenie: str, dane_surowe: str) -> None:
            self.wfile.write(
                f'event: {zdarzenie}\ndata: {dane_surowe}\n\n'.encode('utf-8'))
            self.wfile.flush()

        def _degraduj_do_wyniku(przyczyna: str | None = None) -> None:
            """Brak/martwy strumień — jedno zdarzenie 'koniec' z wyniku.json,
            albo (gdy i wyniku brak) zdarzenie 'koniec' z błędem, żeby front
            nie czekał w nieskończoność."""
            if not plik_wyniku.is_file():
                _wyslij('koniec', json.dumps({
                    'ok': False, 'status': 'BLAD', 'job_id': jid,
                    'przyczyna': przyczyna or 'Brak strumienia i wyniku zlecenia.',
                }, ensure_ascii=False))
                return
            try:
                rec = json.loads(plik_wyniku.read_text(encoding='utf-8'))
            except (OSError, ValueError) as e:
                _wyslij('koniec', json.dumps({
                    'ok': False, 'status': 'BLAD', 'job_id': jid,
                    'przyczyna': f'Odczyt wyniku: {type(e).__name__}: {e}',
                }, ensure_ascii=False))
                return
            _wyslij('koniec', json.dumps({
                'ok': rec.get('status') == 'OK', 'status': rec.get('status'),
                'wynik': rec.get('wynik'), 'job_id': jid,
                'pliki': rec.get('pliki'),
            }, ensure_ascii=False))

        try:
            # ── Faza 1: czekaj aż .jsonl się pojawi (bieg mógł jeszcze nie
            #    ruszyć) — degraduj natychmiast, jeśli wynik już gotowy.
            czekano = 0.0
            ost_keepalive = time.monotonic()
            while not plik_strumienia.is_file():
                if plik_wyniku.is_file():
                    _degraduj_do_wyniku()
                    return
                if czekano >= LIMIT_WYNIK_S:
                    _degraduj_do_wyniku('Zlecenie nie zapisało ani strumienia, ani '
                                        f'wyniku w ciągu {LIMIT_WYNIK_S:.0f} s.')
                    return
                time.sleep(KROK_S)
                czekano += KROK_S
                if time.monotonic() - ost_keepalive >= KEEPALIVE_S:
                    self.wfile.write(b': keep-alive\n\n')
                    self.wfile.flush()
                    ost_keepalive = time.monotonic()

            # ── Faza 2: tail linia po linii od offsetu `od`. Linie NIEPEŁNE
            #    (producent w trakcie zapisu) cofamy przez seek — nie liczymy
            #    ich jako odebrane, inaczej offset `od` przy reconnect by się
            #    rozjechał z realną liczbą kompletnych zdarzeń.
            numer_linii = 0
            nieaktywne_s = 0.0
            ost_keepalive = time.monotonic()
            with plik_strumienia.open('r', encoding='utf-8') as f:
                while True:
                    pozycja = f.tell()
                    linia = f.readline()
                    if not linia or not linia.endswith('\n'):
                        f.seek(pozycja)   # brak/niepełna linia — poczekaj na resztę
                        if time.monotonic() - ost_keepalive >= KEEPALIVE_S:
                            self.wfile.write(b': keep-alive\n\n')
                            self.wfile.flush()
                            ost_keepalive = time.monotonic()
                        time.sleep(KROK_S)
                        nieaktywne_s += KROK_S
                        if nieaktywne_s >= LIMIT_NIEAKTYWNOSCI_S:
                            _degraduj_do_wyniku('Strumień nieaktywny (timeout) — '
                                                'brak zdarzenia koniec.')
                            return
                        continue
                    nieaktywne_s = 0.0
                    numer_linii += 1
                    if numer_linii <= od:
                        continue   # klient już odebrał (reconnect z offsetem)
                    tresc_linii = linia.strip()
                    if not tresc_linii:
                        continue
                    try:
                        zdarzenie = json.loads(tresc_linii)
                    except ValueError:
                        continue   # niepoprawny JSON — pomiń, nie wywracaj strumienia
                    typ = zdarzenie.get('typ') or 'text'
                    _wyslij(typ, tresc_linii)
                    ost_keepalive = time.monotonic()
                    if typ == 'koniec':
                        return
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError, OSError):
            pass

    def _serve_most_wynik(self, job_id: str):
        """GET /api/most/wynik/<job_id> — treść wyniki/<job_id>.json,
        z listą `pliki` znormalizowaną na linki do istniejącego
        GET /api/czat-live/pobierz?p=... . 404 gdy brak wyniku."""
        jid = re.sub(r'[^A-Za-z0-9_\-.]', '', str(job_id or ''))[:120]
        if not jid:
            self._error(400, 'Niepoprawny job_id.')
            return
        plik = _most_wyniki_dir() / f'{jid}.json'
        if not plik.is_file():
            self._error(404, f'Brak wyniku dla job_id={jid}.')
            return
        try:
            rec = json.loads(plik.read_text(encoding='utf-8'))
        except (OSError, ValueError) as e:
            self._error(500, f'Odczyt wyniku: {type(e).__name__}: {e}')
            return
        self._json(_most_znormalizuj_pliki(rec))

    # ─── UDOSTĘPNIANIE KATALOGU OPERATORA — adaptery → hub_udostepnienia ───
    # Mirror katalogu z komputera Operatora per rozmowa (Harvey/Danaco Pilot);
    # front: czat-udostepnienia.js. Wzorzec cienkich adapterów jak wyżej.
    def _handle_udostepnienia_zaloz(self, body_raw: bytes):
        """POST /api/udostepnienia/zaloz — założenie/zastąpienie mirrora."""
        try:
            import hub_udostepnienia
            dane = json.loads(body_raw or b'{}')
            hub_udostepnienia.obsluz_zaloz(self, dane)
        except Exception as e:
            self._error(500, f'udostepnienia zaloz: {type(e).__name__}: {e}')

    def _handle_udostepnienia_wgraj(self, body_raw: bytes):
        """POST /api/udostepnienia/wgraj — paczka plików base64 → mirror."""
        try:
            import hub_udostepnienia
            dane = json.loads(body_raw or b'{}')
            hub_udostepnienia.obsluz_wgraj(self, dane)
        except Exception as e:
            self._error(500, f'udostepnienia wgraj: {type(e).__name__}: {e}')

    def _handle_udostepnienia_manifest(self, body_raw: bytes):
        """POST /api/udostepnienia/manifest — manifest mirrora (sync RW)."""
        try:
            import hub_udostepnienia
            dane = json.loads(body_raw or b'{}')
            hub_udostepnienia.obsluz_manifest(self, dane)
        except Exception as e:
            self._error(500, f'udostepnienia manifest: {type(e).__name__}: {e}')

    def _serve_udostepnienia_pobierz(self):
        """GET /api/udostepnienia/pobierz?typ=&rozmowa=&p= — plik z mirrora."""
        try:
            import hub_udostepnienia
            hub_udostepnienia.obsluz_pobierz(self)
        except (ConnectionAbortedError, ConnectionResetError,
                BrokenPipeError):
            pass
        except Exception as e:
            self._error(500, f'udostepnienia pobierz: {type(e).__name__}: {e}')

    def _handle_udostepnienia_tryb(self, body_raw: bytes):
        """POST /api/udostepnienia/tryb — przełączenie RO/RW mirrora."""
        try:
            import hub_udostepnienia
            dane = json.loads(body_raw or b'{}')
            hub_udostepnienia.obsluz_tryb(self, dane)
        except Exception as e:
            self._error(500, f'udostepnienia tryb: {type(e).__name__}: {e}')

    def _handle_udostepnienia_odlacz(self, body_raw: bytes):
        """POST /api/udostepnienia/odlacz — odłączenie (czyści mirror)."""
        try:
            import hub_udostepnienia
            dane = json.loads(body_raw or b'{}')
            hub_udostepnienia.obsluz_odlacz(self, dane)
        except Exception as e:
            self._error(500, f'udostepnienia odlacz: {type(e).__name__}: {e}')

    def _handle_udostepnienia_stan(self, body_raw: bytes):
        """POST /api/udostepnienia/stan — stan udostępnienia rozmowy."""
        try:
            import hub_udostepnienia
            dane = json.loads(body_raw or b'{}')
            hub_udostepnienia.obsluz_stan(self, dane)
        except Exception as e:
            self._error(500, f'udostepnienia stan: {type(e).__name__}: {e}')

    # ─── PANEL KONFIGURACJI CZATU HARVEYA — adaptery → hub_czat_konfig ─────
    # Cienkie adaptery (leniwy import, json.loads, except → _error 500);
    # cała logika i walidacja białych list w hub_czat_konfig.py.
    def _serve_czat_konfig_agenty(self):
        """GET /api/czat-konfig/agenty — sekcja `czat` agenty.json."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_agenty_get(self)
        except Exception as e:
            self._error(500, f'czat-konfig agenty: {type(e).__name__}: {e}')

    def _handle_czat_konfig_agenty(self, body_raw: bytes):
        """POST /api/czat-konfig/agenty — zapis sekcji `czat` (walidacja+kopia)."""
        try:
            import hub_czat_konfig
            dane = json.loads(body_raw or b'{}')
            hub_czat_konfig.obsluz_agenty_post(self, dane)
        except Exception as e:
            self._error(500, f'czat-konfig agenty: {type(e).__name__}: {e}')

    def _serve_czat_konfig_instrukcje(self):
        """GET /api/czat-konfig/instrukcje — lista plików instrukcji czatu."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_instrukcje_lista(self)
        except Exception as e:
            self._error(500, f'czat-konfig instrukcje: {type(e).__name__}: {e}')

    def _serve_czat_konfig_instrukcja(self, nazwa: str):
        """GET /api/czat-konfig/instrukcje/<nazwa> — treść instrukcji."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_instrukcja_get(self, nazwa)
        except Exception as e:
            self._error(500, f'czat-konfig instrukcja: {type(e).__name__}: {e}')

    def _handle_czat_konfig_instrukcja(self, nazwa: str, body_raw: bytes):
        """POST /api/czat-konfig/instrukcje/<nazwa> — zapis z kopią zapasową."""
        try:
            import hub_czat_konfig
            dane = json.loads(body_raw or b'{}')
            hub_czat_konfig.obsluz_instrukcja_post(self, nazwa, dane)
        except Exception as e:
            self._error(500, f'czat-konfig instrukcja: {type(e).__name__}: {e}')

    def _serve_czat_konfig_tryby(self):
        """GET /api/czat-konfig/tryby — tryby pamięci z parsowanym allow/deny."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_tryby_lista(self)
        except Exception as e:
            self._error(500, f'czat-konfig tryby: {type(e).__name__}: {e}')

    def _serve_czat_konfig_tryb(self, tryb: str):
        """GET /api/czat-konfig/tryby/<tryb> — treść pliku ustawień trybu."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_tryb_get(self, tryb)
        except Exception as e:
            self._error(500, f'czat-konfig tryb: {type(e).__name__}: {e}')

    def _handle_czat_konfig_tryb(self, tryb: str, body_raw: bytes):
        """POST /api/czat-konfig/tryby/<tryb> — zapis (walidacja JSON+kopia)."""
        try:
            import hub_czat_konfig
            dane = json.loads(body_raw or b'{}')
            hub_czat_konfig.obsluz_tryb_post(self, tryb, dane)
        except Exception as e:
            self._error(500, f'czat-konfig tryb: {type(e).__name__}: {e}')

    def _serve_czat_konfig_skille(self):
        """GET /api/czat-konfig/skille — rozszerzona lista skilli/pluginów."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_skille(self)
        except Exception as e:
            self._error(500, f'czat-konfig skille: {type(e).__name__}: {e}')

    def _handle_czat_konfig_skille_wgraj(self, body_raw: bytes):
        """POST /api/czat-konfig/skille/wgraj — instalacja skilla z uploadu."""
        try:
            import hub_czat_konfig
            dane = json.loads(body_raw or b'{}')
            hub_czat_konfig.obsluz_skille_wgraj(self, dane)
        except Exception as e:
            self._error(500, f'czat-konfig skille wgraj: {type(e).__name__}: {e}')

    def _handle_czat_konfig_skille_usun(self, body_raw: bytes):
        """POST /api/czat-konfig/skille/usun — własny skill do kosza."""
        try:
            import hub_czat_konfig
            dane = json.loads(body_raw or b'{}')
            hub_czat_konfig.obsluz_skille_usun(self, dane)
        except Exception as e:
            self._error(500, f'czat-konfig skille usun: {type(e).__name__}: {e}')

    def _serve_czat_konfig_zapisy(self):
        """GET /api/czat-konfig/zapisy — wpisy dziennika wymian Harveya."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_zapisy(self)
        except Exception as e:
            self._error(500, f'czat-konfig zapisy: {type(e).__name__}: {e}')

    def _serve_czat_konfig_pamiec_drzewo(self):
        """GET /api/czat-konfig/pamiec-drzewo — listing korzeni pamięci."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_pamiec_drzewo(self)
        except Exception as e:
            self._error(500, f'czat-konfig pamiec-drzewo: {type(e).__name__}: {e}')

    def _handle_czat_konfig_pamiec_usun(self, body_raw: bytes):
        """POST /api/czat-konfig/pamiec-usun — plik pamięci do kosza."""
        try:
            import hub_czat_konfig
            dane = json.loads(body_raw or b'{}')
            hub_czat_konfig.obsluz_pamiec_usun(self, dane)
        except Exception as e:
            self._error(500, f'czat-konfig pamiec-usun: {type(e).__name__}: {e}')

    def _serve_czat_konfig_sesje(self):
        """GET /api/czat-konfig/sesje — sesje CLI Harveya (projects)."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_sesje(self)
        except Exception as e:
            self._error(500, f'czat-konfig sesje: {type(e).__name__}: {e}')

    def _serve_czat_konfig_transkrypt(self, sid: str):
        """GET /api/czat-konfig/transkrypt/<sid> — sparsowany transkrypt."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_transkrypt(self, sid)
        except Exception as e:
            self._error(500, f'czat-konfig transkrypt: {type(e).__name__}: {e}')

    def _handle_czat_konfig_sesje_usun(self, body_raw: bytes):
        """POST /api/czat-konfig/sesje-usun — transkrypt sesji do kosza."""
        try:
            import hub_czat_konfig
            dane = json.loads(body_raw or b'{}')
            hub_czat_konfig.obsluz_sesje_usun(self, dane)
        except Exception as e:
            self._error(500, f'czat-konfig sesje-usun: {type(e).__name__}: {e}')

    def _serve_czat_konfig_eksport(self, sid: str):
        """GET /api/czat-konfig/eksport/<sid> — transkrypt jako plik .md."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_eksport(self, sid)
        except (ConnectionAbortedError, ConnectionResetError,
                BrokenPipeError):
            pass
        except Exception as e:
            self._error(500, f'czat-konfig eksport: {type(e).__name__}: {e}')

    def _serve_czat_konfig_audyt(self):
        """GET /api/czat-konfig/audyt — ogon _audit.log (parsowany)."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_audyt(self)
        except Exception as e:
            self._error(500, f'czat-konfig audyt: {type(e).__name__}: {e}')

    def _serve_czat_konfig_dziennik_obs(self):
        """GET /api/czat-konfig/dziennik-obserwatora — log obserwatora."""
        try:
            import hub_czat_konfig
            hub_czat_konfig.obsluz_dziennik_obserwatora(self)
        except Exception as e:
            self._error(500, f'czat-konfig dziennik-obs: {type(e).__name__}: {e}')

    # ─── FAZA A — OKNA DECYZYJNE SENIOR PARTNERA (Harvey) — adaptery ───────
    # Most skrzynka↔czat: obserwator rejestruje okno OCZEKUJE-NA-OPERATORA,
    # Operator odpowiada tu (pulpit/czat), a obserwator wznawia bieg (--resume).
    def _serve_okna_decyzyjne(self):
        """GET /api/okna-decyzyjne — lista spraw czekających na decyzję
        Operatora (stan 'czeka'). Czysty odczyt rejestru okien (hub_decyzje);
        toleruje pusty/nieistniejący rejestr (stan normalny)."""
        try:
            import hub_decyzje
            aktywne = hub_decyzje.lista(aktywne=True)
            czeka = [o for o in aktywne if o.get('stan') == hub_decyzje.STAN_CZEKA]
            self._json({'ok': True, 'okna': czeka, 'liczba': len(czeka),
                        'aktywne': aktywne})
        except Exception as e:
            self._error(500, f'okna-decyzyjne: {type(e).__name__}: {e}')

    def _handle_okno_decyzyjne_odpowiedz(self, oznaczenie, body_raw: bytes):
        """POST /api/okna-decyzyjne/<id>/odpowiedz — zapis decyzji Operatora.
        Ciało {decyzja | opcja} → rejestr okien: stan 'czeka' → 'odpowiedziano'.
        Wznowienie biegu (claude -p --resume <sesja>) wykonuje obserwator przy
        najbliższym przebiegu wznowień. Zdarzenie SSE best-effort (podpowiedź
        dla UI, że sprawa ruszyła)."""
        try:
            import hub_decyzje
            dane = json.loads(body_raw or b'{}')
            decyzja = str(dane.get('decyzja') or dane.get('opcja') or '').strip()
            if not decyzja:
                self._error(400, 'Pusta decyzja Operatora (pole decyzja/opcja).')
                return
            okno = hub_decyzje.zapisz_decyzje(str(oznaczenie), decyzja[:4000])
            if okno is None:
                self._error(404, 'Okno decyzyjne nie istnieje lub już nie '
                                 'oczekuje na decyzję Operatora.')
                return
            try:
                _sse_publish('*', 'okno_decyzyjne_odpowiedz',
                             {'id': okno.get('id'), 'stan': okno.get('stan'),
                              'sygnatura': okno.get('sygnatura')})
            except Exception:
                pass
            self._json({'ok': True, 'okno': okno})
        except Exception as e:
            self._error(500, f'okno-decyzyjne odpowiedz: {type(e).__name__}: {e}')

    # ─── TERMINAL (PTY) Danaco Pilota — cienkie adaptery → hub_terminal ─
    def _serve_terminal_html(self):
        """GET /terminal — pełnoekranowy terminal PTY (tylko po zalogowaniu)."""
        try:
            self._serve_file(BASE / 'terminal.html')
        except Exception as e:
            self._error(500, f'terminal html: {type(e).__name__}: {e}')

    def _serve_vendor_xterm(self, nazwa: str):
        """GET /vendor/xterm/<plik> — lokalne xterm.js/xterm.css/addon-fit.js."""
        try:
            if nazwa not in ('xterm.js', 'xterm.css', 'addon-fit.js'):
                self._error(404, f'Nie znaleziono: {nazwa}')
                return
            self._serve_file(BASE / 'vendor' / 'xterm' / nazwa)
        except Exception as e:
            self._error(500, f'vendor xterm: {type(e).__name__}: {e}')

    def _handle_terminal_start(self, body_raw: bytes):
        """POST /api/terminal/start {kolumny,wiersze} → {ok,id}."""
        try:
            import hub_terminal
            dane = json.loads(body_raw or b'{}')
            hub_terminal.obsluz_start(self, dane)
        except Exception as e:
            self._error(500, f'terminal start: {type(e).__name__}: {e}')

    def _handle_terminal_wejscie(self, body_raw: bytes):
        """POST /api/terminal/wejscie {id,dane_b64} → {ok}."""
        try:
            import hub_terminal
            dane = json.loads(body_raw or b'{}')
            hub_terminal.obsluz_wejscie(self, dane)
        except Exception as e:
            self._error(500, f'terminal wejscie: {type(e).__name__}: {e}')

    def _handle_terminal_rozmiar(self, body_raw: bytes):
        """POST /api/terminal/rozmiar {id,kolumny,wiersze} → {ok}."""
        try:
            import hub_terminal
            dane = json.loads(body_raw or b'{}')
            hub_terminal.obsluz_rozmiar(self, dane)
        except Exception as e:
            self._error(500, f'terminal rozmiar: {type(e).__name__}: {e}')

    def _serve_terminal_strumien(self, id_sesji: str):
        """GET /api/terminal/strumien/<id> — SSE wyjścia PTY NA ŻYWO."""
        try:
            import hub_terminal
            hub_terminal.obsluz_strumien(self, id_sesji)
        except Exception as e:
            self._error(500, f'terminal strumien: {type(e).__name__}: {e}')

    def _handle_terminal_zamknij(self, body_raw: bytes):
        """POST /api/terminal/zamknij {id} → {ok}."""
        try:
            import hub_terminal
            dane = json.loads(body_raw or b'{}')
            hub_terminal.obsluz_zamknij(self, dane)
        except Exception as e:
            self._error(500, f'terminal zamknij: {type(e).__name__}: {e}')

    # ─── DANACO PILOT DANACO GROUP — cienkie adaptery → hub_eadmin ──────
    def _serve_eadmin_html(self):
        """GET /eadmin — osobne pełne okno aplikacji Danaco Pilot."""
        try:
            import hub_eadmin
            self._serve_file(hub_eadmin.PLIK_HTML)
        except Exception as e:
            self._blad_adaptera('eadmin html', e)

    def _handle_eadmin_czat(self, body_raw: bytes):
        """POST /api/eadmin/czat — start biegu (claude stream-json → SSE)."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_czat(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin czat', e)

    def _serve_eadmin_strumien(self, id_biegu: str):
        """GET /api/eadmin/strumien/<id_biegu> — SSE zdarzeń biegu na żywo."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_strumien(self, id_biegu)
        except Exception as e:
            self._blad_adaptera('eadmin strumien', e)

    def _serve_eadmin_transkrypt(self, session_id: str):
        """GET /api/eadmin/transkrypt/<session_id> — pełny transkrypt sesji (E-1)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_transkrypt(self, session_id)
        except Exception as e:
            self._blad_adaptera('eadmin transkrypt', e)

    def _serve_eadmin_zadania(self):
        """GET /api/eadmin/zadania — lista biegów (aktywne + historia, E-3)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_zadania(self)
        except Exception as e:
            self._blad_adaptera('eadmin zadania', e)

    def _serve_eadmin_pliki(self):
        """GET /api/eadmin/pliki?sesja=id1,id2 — pliki zmienione w sesji (E-4)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_pliki_sesji(self)
        except Exception as e:
            self._blad_adaptera('eadmin pliki', e)

    def _serve_eadmin_snapshot_plik(self):
        """GET /api/eadmin/snapshot/plik?id_biegu=&rel= — treść przed/po (E-4)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_snapshot_plik(self)
        except Exception as e:
            self._blad_adaptera('eadmin snapshot plik', e)

    def _serve_eadmin_sesje(self):
        """GET /api/eadmin/sesje — lista sesji z historia (E-2)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_sesje(self)
        except Exception as e:
            self._blad_adaptera('eadmin sesje', e)

    # ─── KOKPIT — tablice zadan (adaptery → hub_eadmin.obsluz_tablice*) ───────
    def _serve_eadmin_tablice(self):
        """GET /api/eadmin/tablice — lista tablic/zadan kokpitu."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_tablice(self)
        except Exception as e:
            self._blad_adaptera('eadmin tablice', e)

    def _handle_eadmin_tablice_nowe(self, body_raw: bytes):
        """POST /api/eadmin/tablice/zadanie — utworzenie nowego zadania."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_tablice_zadanie_nowe(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin tablice nowe', e)

    def _handle_eadmin_tablice_aktualizuj(self, zid: str, body_raw: bytes):
        """POST /api/eadmin/tablice/zadanie/<zid>/aktualizuj — edycja zadania."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_tablice_zadanie_aktualizuj(self, zid, dane)
        except Exception as e:
            self._blad_adaptera('eadmin tablice aktualizuj', e)

    def _handle_eadmin_tablice_zalacznik(self, zid: str, body_raw: bytes):
        """POST /api/eadmin/tablice/zadanie/<zid>/zalacznik — dodanie załącznika."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_tablice_zadanie_zalacznik(self, zid, dane)
        except Exception as e:
            self._blad_adaptera('eadmin tablice zalacznik', e)

    def _handle_eadmin_tablice_pytanie(self, zid: str, body_raw: bytes):
        """POST /api/eadmin/tablice/zadanie/<zid>/pytanie — dodanie pytania."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_tablice_zadanie_pytanie(self, zid, dane)
        except Exception as e:
            self._blad_adaptera('eadmin tablice pytanie', e)

    def _handle_eadmin_tablice_odpowiedz(self, zid: str, body_raw: bytes):
        """POST /api/eadmin/tablice/zadanie/<zid>/odpowiedz — dodanie odpowiedzi."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_tablice_zadanie_odpowiedz(self, zid, dane)
        except Exception as e:
            self._blad_adaptera('eadmin tablice odpowiedz', e)

    def _handle_eadmin_tablice_usun(self, zid: str, body_raw: bytes):
        """POST /api/eadmin/tablice/zadanie/<zid>/usun — usunięcie zadania."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_tablice_zadanie_usun(self, zid, dane)
        except Exception as e:
            self._blad_adaptera('eadmin tablice usun', e)

    def _handle_eadmin_stop(self, body_raw: bytes):
        """POST /api/eadmin/stop — przerwanie biegu {id_biegu}."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_stop(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin stop', e)

    def _serve_eadmin_drzewo(self):
        """GET /api/eadmin/drzewo?sciezka=… — listing do wyboru środowiska."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_drzewo(self)
        except Exception as e:
            self._blad_adaptera('eadmin drzewo', e)

    def _serve_eadmin_status(self):
        """GET /api/eadmin/status — łączność claude + hosty (SSH test)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_status(self)
        except Exception as e:
            self._blad_adaptera('eadmin status', e)

    def _handle_eadmin_plik(self, body_raw: bytes):
        """POST /api/eadmin/plik — wgranie pliku do katalogu roboczego (base64)."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_plik(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin plik', e)

    def _serve_eadmin_pobierz(self):
        """GET /api/eadmin/pobierz?p=<sciezka> — pobranie pliku ze środowiska
        Danaco Pilota. Walidacja przez WSPÓLNĄ hub_eadmin._sciezka_dozwolona()
        (realpath, biała lista korzeni, katalogi wykluczone) oraz bariera na
        pliki sekretne, bo leżą luzem pod dozwolonymi korzeniami.
        13-decyzje-serwer-hub.md §Pobieranie plików Danaco Pilota."""
        try:
            import hub_eadmin
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            surowa = (q.get('p') or [''])[0]
            if not surowa:
                self._error(400, 'Brak parametru p (ścieżka pliku).'); return
            rzecz = hub_eadmin._sciezka_dozwolona(urllib.parse.unquote(surowa))
            if not rzecz or hub_eadmin._plik_sekretny(rzecz):
                # Jeden komunikat dla obu przypadków — nie zdradzamy, że pod
                # ścieżką leży plik z sekretem. Treści sekretu NIE logujemy.
                self._error(403, 'Ścieżka poza dozwolonymi korzeniami środowiska.')
                return
            fp = Path(rzecz)
            if not fp.is_file():
                self._error(404, f'Plik nie znaleziony: {fp.name}'); return
            ctype = CONTENT_TYPES.get(fp.suffix.lower(), 'application/octet-stream')
            data = fp.read_bytes()
            self._set_headers(200, ctype, {
                'Content-Disposition': _safe_content_disposition(fp.name, 'attachment'),
                'Content-Length': str(len(data)),
            })
            self.wfile.write(data)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass
        except PermissionError:
            self._error(403, 'Brak uprawnień procesu do odczytu pliku.')
        except Exception as e:
            self._blad_adaptera('eadmin pobierz', e)

    def _serve_eadmin_ustawienia(self):
        """GET /api/eadmin/ustawienia — konfiguracja platformy Danaco Pilota."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_ustawienia_get(self)
        except Exception as e:
            self._blad_adaptera('eadmin ustawienia', e)

    def _handle_eadmin_ustawienia(self, body_raw: bytes):
        """POST /api/eadmin/ustawienia — zapis konfiguracji platformy."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_ustawienia_zapis(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin ustawienia zapis', e)

    def _serve_eadmin_konektory_wykaz(self):
        """GET /api/eadmin/konektory-wykaz — serwery MCP do wyboru per sesja."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_konektory_wykaz(self)
        except Exception as e:
            self._blad_adaptera('eadmin konektory-wykaz', e)

    def _serve_eadmin_skille_wykaz(self):
        """GET /api/eadmin/skille-wykaz — skille do wyboru per sesja."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_skille_wykaz(self)
        except Exception as e:
            self._blad_adaptera('eadmin skille-wykaz', e)

    def _serve_eadmin_konfiguracja(self):
        """GET /api/eadmin/konfiguracja — pliki promptu/harnessu do edycji."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_konfiguracja_get(self)
        except Exception as e:
            self._blad_adaptera('eadmin konfiguracja', e)

    def _handle_eadmin_konfiguracja(self, body_raw: bytes):
        """POST /api/eadmin/konfiguracja {plik, tresc} — zapis z kopią."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_konfiguracja_zapis(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin konfiguracja zapis', e)

    def _serve_eadmin_srodowiska(self):
        """GET /api/eadmin/srodowiska[?odswiez=1] — środowiska pracy modelu."""
        try:
            import hub_eadmin
            from urllib.parse import urlparse, parse_qs
            zapytanie = parse_qs(urlparse(self.path).query)
            odswiez = (zapytanie.get('odswiez') or ['0'])[0] in ('1', 'tak', 'true')
            hub_eadmin.obsluz_srodowiska(self, odswiez=odswiez)
        except Exception as e:
            self._blad_adaptera('eadmin srodowiska', e)

    def _serve_eadmin_subskrypcje(self):
        """GET /api/eadmin/subskrypcje — profile + aktywne per kanał (bez sekretów)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_subskrypcje_get(self)
        except Exception as e:
            self._blad_adaptera('eadmin subskrypcje', e)

    def _handle_eadmin_subskrypcje(self, body_raw: bytes):
        """POST /api/eadmin/subskrypcje — {kanal, id_profilu} → przełącz profil."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_subskrypcje_ustaw(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin subskrypcje zapis', e)

    def _serve_eadmin_dziennik(self):
        """GET /api/eadmin/dziennik — rejestr czynności Danaco Pilota."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_dziennik(self)
        except Exception as e:
            self._blad_adaptera('eadmin dziennik', e)

    def _serve_eadmin_zuzycie(self):
        """GET /api/eadmin/zuzycie — licznik zużycia (lokalnie z dziennika)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_zuzycie(self)
        except Exception as e:
            self._blad_adaptera('eadmin zuzycie', e)

    # ─── FAZA C2 fala 2 — panel pamięci (G5) + cofanie zmian biegu RW (G6) ──
    def _serve_eadmin_pamiec(self):
        """GET /api/eadmin/pamiec — lista notatek pamięci (albo ?plik= treść)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_pamiec_get(self)
        except Exception as e:
            self._blad_adaptera('eadmin pamiec', e)

    def _handle_eadmin_pamiec(self, body_raw: bytes):
        """POST /api/eadmin/pamiec — zapis/edycja treści notatki .md."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_pamiec_zapis(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin pamiec zapis', e)

    def _handle_eadmin_pamiec_kosz(self, body_raw: bytes):
        """POST /api/eadmin/pamiec/kosz — przeniesienie notatki do kosza."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_pamiec_kosz(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin pamiec kosz', e)

    def _handle_eadmin_cofnij(self, body_raw: bytes):
        """POST /api/eadmin/cofnij — przywróć pliki katalogu roboczego ze
        snapshotu biegu {id_biegu} (rollback zmian RW)."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_cofnij(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin cofnij', e)

    # ─── FUNKCJA 1: biblioteka skryptów Danaco Pilota ─────────────────────
    def _serve_eadmin_biblioteka(self):
        """GET /api/eadmin/biblioteka — lista skryptów (albo ?plik= treść)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_biblioteka_get(self)
        except Exception as e:
            self._blad_adaptera('eadmin biblioteka', e)

    def _handle_eadmin_biblioteka(self, body_raw: bytes):
        """POST /api/eadmin/biblioteka — zapis skryptu {nazwa, tresc}."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_biblioteka_zapis(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin biblioteka zapis', e)

    def _handle_eadmin_biblioteka_usun(self, body_raw: bytes):
        """POST /api/eadmin/biblioteka/usun — przeniesienie skryptu do kosza."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_biblioteka_usun(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin biblioteka usun', e)

    def _handle_eadmin_biblioteka_uruchom(self, body_raw: bytes):
        """POST /api/eadmin/biblioteka/uruchom — uruchomienie skryptu biblioteki
        (wymaga włączonej „Powłoki (Bash)" w oknie Danaco Pilota)."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_biblioteka_uruchom(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin biblioteka uruchom', e)

    # ─── FUNKCJA 2: upload skilli (katalog przejściowy) ──────────────────────
    def _serve_eadmin_skille(self):
        """GET /api/eadmin/skille — lista wgranych skilli (staging)."""
        try:
            import hub_eadmin
            hub_eadmin.obsluz_skille_get(self)
        except Exception as e:
            self._blad_adaptera('eadmin skille', e)

    def _handle_eadmin_skille_upload(self, body_raw: bytes):
        """POST /api/eadmin/skille — wgranie skilla (ZIP z SKILL.md, base64)."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_skille_upload(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin skille upload', e)

    def _handle_eadmin_skille_usun(self, body_raw: bytes):
        """POST /api/eadmin/skille/usun — przeniesienie skilla do kosza."""
        try:
            import hub_eadmin
            dane = json.loads(body_raw or b'{}')
            hub_eadmin.obsluz_skille_usun(self, dane)
        except Exception as e:
            self._blad_adaptera('eadmin skille usun', e)

    def _serve_czat_stream(self, user_id: str):
        """GET /czat/stream/<user_id> → text/event-stream (Dok.2 §7.1/§7.2).
        Trzyma długie połączenie we własnym wątku (ThreadingHTTPServer): rejestruje
        kolejkę klienta, wypisuje zdarzenia z _sse_publish, keep-alive komentarzem
        co _SSE_KEEPALIVE_S. Rozłączenie klienta → cicho usuwamy kolejkę."""
        try:
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
            self.send_header('Cache-Control', 'no-cache, no-store')
            self.send_header('Connection', 'keep-alive')
            # Strumień SSE nie ma Content-Length: po jego końcu połączenie musi
            # zostać zamknięte, inaczej klient nie dostanie EOF (HTTP/1.0 + keep-alive).
            self.close_connection = True
            self.send_header('X-Accel-Buffering', 'no')   # wyłącz buforowanie proxy (Caddy/nginx)
            _aco = _cors_allow_origin(self.headers.get('Origin', ''))
            if _aco:
                self.send_header('Access-Control-Allow-Origin', _aco)
                self.send_header('Vary', 'Origin')
            self.end_headers()
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            return
        q = _sse_subskrybuj(user_id)
        try:
            # Zdarzenie powitalne — klient wie, że strumień żyje (i dostaje retry hint).
            self.wfile.write(b'retry: 3000\n')
            self.wfile.write(f'event: polaczono\ndata: {json.dumps({"user_id": user_id}, ensure_ascii=False)}\n\n'.encode('utf-8'))
            self.wfile.flush()
            _audit_log('czat_sse_open', user_id)
            while True:
                try:
                    event, data = q.get(timeout=_SSE_KEEPALIVE_S)
                    self.wfile.write(f'event: {event}\ndata: {data}\n\n'.encode('utf-8'))
                    self.wfile.flush()
                except queue.Empty:
                    # Keep-alive: komentarz SSE (linia z ':') — utrzymuje połączenie
                    # przez proxy/przeglądarkę bez generowania zdarzenia w kliencie.
                    self.wfile.write(b': keep-alive\n\n')
                    self.wfile.flush()
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError, OSError):
            pass
        finally:
            _sse_odsubskrybuj(user_id, q)
            try:
                _audit_log('czat_sse_close', user_id)
            except Exception:
                pass

    def _handle_czat(self, body_raw: bytes):
        """POST /api/czat — wiadomość operatora typ A–D → preset mostu (_mcp_inbox).
        Jeden kanał silnika (K6): czat NIE woła engine_client; zapisuje zlecenie do
        skrzynki plikowej jak /api/inbox i echo'uje wiadomość do strumienia SSE.
        13-decyzje-serwer-hub.md §Czat — wiadomość Operatora."""
        try:
            p = json.loads(body_raw or b'{}')
            user_id = (p.get('user_id') or 'operator').strip() or 'operator'
            typ = (p.get('typ') or '').strip()
            case_folder = (p.get('case_folder') or '').strip()
            sygnatura = (p.get('sygnatura') or '').strip()
            tresc = p.get('tresc') or ''
            parametry = dict(p.get('parametry') or {})
            if typ not in _CZAT_TYP_PRESET:
                self._error(400, f'Nieznany typ czatu: {typ!r}. Dozwolone A–D '
                                 f'(zapytanie/korekta_danych/korekta_artefaktu/zlecenie_etapu). '
                                 f'Typ E (reanaliza) → M2.'); return
            if not case_folder:
                self._error(400, 'Wymagane: case_folder'); return
            preset = _CZAT_TYP_PRESET[typ]
            # Treść operatora wędruje do parametrów zlecenia (wykonawca = Claude wg promptu).
            if tresc and 'tresc' not in parametry:
                parametry['tresc'] = tresc
            parametry.setdefault('zrodlo', 'czat')
            parametry.setdefault('user_id', user_id)
            parametry.setdefault('typ_czatu', typ)
            job = _mcp_inbox_zapisz(case_folder, sygnatura, preset, parametry, p.get('punkt_kontrolny'))
            _audit_log('czat_msg', f'{job["id"]} | typ={typ} → preset={preset} | {case_folder}')
            try:
                _mcp_rotacja()
            except Exception:
                pass
            # Echo do strumienia SSE operatora: jego wiadomość + status zlecenia w toku.
            _sse_publish(user_id, 'czat_wiadomosc', {
                'rola': 'operator', 'typ': typ, 'tresc': tresc,
                'job_id': job['id'], 'case_folder': case_folder,
                'status': 'CZEKA_NA_DANE', 'czas': _mcp_now(),
            })
            self._json({'ok': True, 'preset': preset, 'job_id': job['id'],
                        'status': 'CZEKA_NA_DANE', **job})
        except Exception as e:
            self._error(500, f'czat failed: {type(e).__name__}: {e}')

    # ─── N8 TYP E — REANALIZA ZAKRESOWA (C-3) ─────────────────────────
    def _handle_czat_reanalizuj(self, body_raw: bytes):
        """POST /api/czat/reanalizuj — zastrzeżenia (Typ E) → reanaliza wąskiego
        zakresu BEZ restartu sprawy (kontrakt C-3).
        body: {user_id?, case_folder, sygnatura?, scope|zakres, komponenty?[],
               sekcje_pisalne?[], tresc?, punkt_kontrolny?}.
        GUARD_SEKCJI i osobny licznik ZAWRÓĆ:
        13-decyzje-serwer-hub.md §Reanaliza zakresowa — typ E.
        """
        try:
            p = json.loads(body_raw or b'{}')
            user_id = (p.get('user_id') or 'operator').strip() or 'operator'
            case_folder = (p.get('case_folder') or '').strip()
            sygnatura = (p.get('sygnatura') or '').strip()
            scope = (p.get('scope') or p.get('zakres') or 'strategia').strip().lower()
            tresc = p.get('tresc') or ''
            if not case_folder:
                self._error(400, 'Wymagane: case_folder'); return
            if scope not in _CZAT_REANALIZA_ZAKRESY:
                self._error(400, f'Nieznany zakres reanalizy: {scope!r}. Dozwolone: '
                                 f'{", ".join(_CZAT_REANALIZA_ZAKRESY)}.'); return
            # Komponenty: domyślnie mapa zakresu; operator może zawęzić podzbiorem.
            komponenty = p.get('komponenty')
            if isinstance(komponenty, list) and komponenty:
                dozwolone = set(_CZAT_REANALIZA_ZAKRESY[scope])
                nieznane = [k for k in komponenty if k not in dozwolone]
                if nieznane:
                    self._error(400, f'Komponenty spoza zakresu {scope!r}: {nieznane}. '
                                     f'Dozwolone: {sorted(dozwolone)}'); return
                komponenty = list(komponenty)
            else:
                komponenty = list(_CZAT_REANALIZA_ZAKRESY[scope])
            # GUARD_SEKCJI — sekcje pisalne: domyślnie kanon zakresu; jawne wskazanie
            # sekcji CHRONIONEJ jako pisalnej jest odrzucane (operator nie obejdzie guardu).
            sekcje_pisalne = p.get('sekcje_pisalne')
            if isinstance(sekcje_pisalne, list) and sekcje_pisalne:
                kolizja = [s for s in sekcje_pisalne if s in _CZAT_REANALIZA_SEKCJE_CHRONIONE]
                if kolizja:
                    self._error(400, f'GUARD_SEKCJI: sekcje chronione nie mogą być pisalne: '
                                     f'{kolizja}. Chronione: {list(_CZAT_REANALIZA_SEKCJE_CHRONIONE)}'); return
                sekcje_pisalne = [s for s in sekcje_pisalne
                                  if s not in _CZAT_REANALIZA_SEKCJE_CHRONIONE]
            else:
                sekcje_pisalne = list(_CZAT_REANALIZA_SEKCJE_PISALNE)
            # Osobny licznik ZAWRÓĆ (C-3) — inkrementacja PER sprawa.
            zawroc = _czat_reanaliza_zawroc_inkrementuj(case_folder)
            # Kontrakt zlecenia C-3 (parametry mostu) — wykonawca (Claude) honoruje
            # GUARD_SEKCJI po swojej stronie; HUB deklaruje je wprost w zleceniu.
            parametry = dict(p.get('parametry') or {})
            parametry.update({
                'tryb': 'reanaliza_zakres',
                'scope': scope,
                'komponenty': komponenty,
                'sekcje_pisalne': sekcje_pisalne,
                'sekcje_chronione': list(_CZAT_REANALIZA_SEKCJE_CHRONIONE),
                'guard_sekcji': True,
                'licznik_zawroc': 'osobny',
                'zawroc': zawroc,
            })
            if tresc and 'tresc' not in parametry:
                parametry['tresc'] = tresc
            parametry.setdefault('zrodlo', 'czat')
            parametry.setdefault('user_id', user_id)
            parametry.setdefault('typ_czatu', 'E')
            job = _mcp_inbox_zapisz(case_folder, sygnatura, _CZAT_REANALIZA_PRESET,
                                    parametry, p.get('punkt_kontrolny'))
            _audit_log('czat_reanaliza',
                       f'{job["id"]} | scope={scope} komp={len(komponenty)} '
                       f'zawroc={zawroc["licznik"]}/{zawroc["prog"]} | {case_folder}')
            try:
                _mcp_rotacja()
            except Exception:
                pass
            _sse_publish(user_id, 'czat_wiadomosc', {
                'rola': 'operator', 'typ': 'E', 'tresc': tresc,
                'job_id': job['id'], 'case_folder': case_folder,
                'scope': scope, 'zawroc': zawroc,
                'sekcje_chronione': list(_CZAT_REANALIZA_SEKCJE_CHRONIONE),
                'status': 'CZEKA_NA_DANE', 'czas': _mcp_now(),
            })
            self._json({'ok': True, 'preset': _CZAT_REANALIZA_PRESET, 'job_id': job['id'],
                        'scope': scope, 'komponenty': komponenty,
                        'sekcje_pisalne': sekcje_pisalne,
                        'sekcje_chronione': list(_CZAT_REANALIZA_SEKCJE_CHRONIONE),
                        'guard_sekcji': True, 'zawroc': zawroc,
                        'status': 'CZEKA_NA_DANE', **job})
        except Exception as e:
            self._error(500, f'reanaliza failed: {type(e).__name__}: {e}')

    # ─── N5 DANACO WOKANDA — projekcja portfelowa ─────────────────────
    def _serve_wokanda(self):
        """GET /api/wokanda?horyzont=&filtr=&sort= → projekcja portfelowa (N5).
        Lista spraw z dni_pozostalo/swiatlo/stagnacja, sortowana po dni_pozostalo.
        Czysty ODCZYT vaulta pod VAULT_LOCK (R-4 OK). VaultLockTimeout→503.
        Parametry: 13-decyzje-serwer-hub.md §Wokanda — projekcja portfelowa."""
        try:
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            horyzont_raw = (q.get('horyzont', [''])[0] or '').strip()
            try:
                horyzont = int(horyzont_raw) if horyzont_raw else 0
            except ValueError:
                self._error(400, f'horyzont musi być liczbą dni (otrzymano: {horyzont_raw!r})'); return
            filtr = (q.get('filtr', [''])[0] or '').strip().lower()
            prog_stag = NP1_STAGNACJA_PROG_DNI
            if not VAULT.exists():
                self._error(404, 'vault.json not found - run /api/reindex'); return
            # audyt v2 #48: czysty GET (snapshot portfela) → blokada read-only
            # (fail_closed=False), by kontencja >10 s degradowała łagodnie zamiast 503.
            with VAULT_LOCK_RO:
                v = json.loads(VAULT.read_text(encoding='utf-8'))
            cases = v.get('cases', []) or []
            today = datetime.now().date()
            wiersze = []
            for c in cases:
                if filtr == 'aktywne':
                    st = ((c.get('sprawa_dane', {}) or {}).get('status_sprawy')
                          or (c.get('meta', {}) or {}).get('stan') or 'aktywna')
                    if str(st).lower() in ('zakonczona', 'zakończona', 'zarchiwizowana'):
                        continue
                wiersze.append(_wokanda_projekcja_sprawy(c, today, prog_stag))
            # Horyzont: filtruj po najbliższym terminie (zachowując stagnujące, by nie
            # zniknęły z radaru — Dok.2 §6.4: stagnacja to osobny sygnał uwagi).
            if horyzont > 0:
                wiersze = [w for w in wiersze
                           if (w['dni_pozostalo'] is not None and w['dni_pozostalo'] <= horyzont)
                           or w['stagnacja']['stagnuje']]
            wiersze.sort(key=_wokanda_sort_key)
            self._json({
                'horyzont_dni': horyzont,
                'filtr': filtr or 'wszystkie',
                'stagnacja_prog_dni': prog_stag,
                'liczba_spraw': len(wiersze),
                'wygenerowano': datetime.now(timezone.utc).isoformat(),
                'sprawy': wiersze,
            })
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault chwilowo zablokowany — ponów żądanie')
        except Exception as e:
            self._error(500, f'wokanda failed: {type(e).__name__}: {e}')

    # ─── ETAP 7 — PODGLĄD PAMIĘCI MODELI (pulpit główny + pulpit sprawy) ───
    def _serve_pamiec_system(self):
        """GET /api/pamiec/system → {wpisy:[...], dziennik:[...20]}. Czysty odczyt;
        brak katalogu pamięci / dziennika → puste listy (katalogi tworzy inny moduł)."""
        try:
            self._json({
                'wpisy': _pamiec_wpisy(PAMIEC_SYSTEM_DIR),
                'dziennik': _dziennik_ogon(PAMIEC_DZIENNIK, 20),
            })
        except Exception as e:
            self._error(500, f'pamiec-system failed: {type(e).__name__}: {e}')

    def _serve_pamiec_sprawa(self, folder):
        """GET /api/pamiec/sprawa/<folder> → pamięć sprawy (<folder>/_pamiec/*.md
        + dziennik.jsonl). Folder walidowany (bez path traversal); brak _pamiec →
        puste stany, brak folderu sprawy → 404."""
        try:
            katalog = _pamiec_folder_sprawy(folder)
            if katalog is None:
                self._error(404, f'Sprawa nie znaleziona: {folder}'); return
            pamiec = katalog / '_pamiec'
            self._json({
                'folder': katalog.name,
                'wpisy': _pamiec_wpisy(pamiec),
                'dziennik': _dziennik_ogon(pamiec / 'dziennik.jsonl', 20),
            })
        except Exception as e:
            self._error(500, f'pamiec-sprawa failed: {type(e).__name__}: {e}')

    # ─── ETAP 8 — PANEL ADMINISTRACYJNY (Ustawienia → Administracja Danaco) ───
    def _serve_admin_instrukcje(self):
        """GET /api/admin/instrukcje → lista 4 plików instrukcji z whitelisty
        (nazwa, plik, istnieje, rozmiar, mtime, treść). Brak pliku → treść pusta."""
        try:
            pliki = []
            for nazwa in ADMIN_INSTRUKCJE_WHITELIST:
                p = KONFIG_DIR / (nazwa + '.txt')
                wpis = {'nazwa': nazwa, 'plik': p.name, 'istnieje': False,
                        'rozmiar': 0, 'mtime': None, 'mtime_iso': None, 'tresc': ''}
                try:
                    if p.is_file():
                        st = p.stat()
                        wpis.update({'istnieje': True, 'rozmiar': st.st_size,
                                     'mtime': int(st.st_mtime),
                                     'mtime_iso': _iso_mtime(st.st_mtime),
                                     'tresc': p.read_text(encoding='utf-8',
                                                          errors='replace')})
                except OSError:
                    pass
                pliki.append(wpis)
            self._json({'katalog': str(KONFIG_DIR), 'pliki': pliki})
        except Exception as e:
            self._error(500, f'admin-instrukcje failed: {type(e).__name__}: {e}')

    def _handle_admin_instrukcja_zapis(self, nazwa, body_raw):
        """POST /api/admin/instrukcje/<nazwa> body {tresc} → zapis pliku instrukcji.
        Nazwa TYLKO z whitelisty (żadnych ścieżek od klienta). Przed zapisem kopia
        istniejącego pliku do _backups/konfiguracja-<nazwa>.<ts>; zapis atomowy."""
        try:
            if nazwa not in ADMIN_INSTRUKCJE_WHITELIST:
                self._error(404, f'Nieznany plik instrukcji: {nazwa}'); return
            try:
                dane = json.loads((body_raw or b'{}').decode('utf-8'))
            except Exception:
                self._error(400, 'Body musi być JSON: {"tresc": "..."}'); return
            tresc = dane.get('tresc') if isinstance(dane, dict) else None
            if not isinstance(tresc, str):
                self._error(400, 'Pole "tresc" (string) jest wymagane'); return
            if len(tresc) > 1_000_000:
                self._error(413, 'Treść zbyt duża (limit 1 000 000 znaków)'); return
            KONFIG_DIR.mkdir(parents=True, exist_ok=True)
            plik = KONFIG_DIR / (nazwa + '.txt')
            kopia = None
            if plik.is_file():
                ts = datetime.now().strftime('%Y%m%d-%H%M%S')
                kopia = BACKUP_DIR / f'konfiguracja-{nazwa}.{ts}'
                shutil.copy2(plik, kopia)
            tmp = plik.with_name(plik.name + '.tmp')
            tmp.write_text(tresc, encoding='utf-8')
            os.replace(tmp, plik)
            _audit_log('admin_instrukcja_zapis',
                       f'{plik.name} | {len(tresc)} znaków | kopia: '
                       f'{kopia.name if kopia else "— (plik nowy)"}')
            self._json({'status': 'ok', 'plik': plik.name,
                        'rozmiar': len(tresc.encode("utf-8")),
                        'kopia': kopia.name if kopia else None})
        except Exception as e:
            self._error(500, f'admin-instrukcja-zapis failed: {type(e).__name__}: {e}')

    def _serve_admin_parametry(self):
        """GET /api/admin/parametry → konfiguracja/agenty.json (utworzony z
        domyślnymi przy pierwszym odczycie). UWAGA: konfiguracja jest na razie
        stored-only — wpięcie w kanały czatu/obserwatora w przebiegu integracyjnym."""
        try:
            dane = _agenty_wczytaj()
            if not AGENTY_PLIK.is_file():
                blad = _agenty_zapisz(dane)
                if blad:
                    self._error(500, f'agenty.json init failed: {blad}'); return
            self._json({'plik': str(AGENTY_PLIK), 'parametry': dane,
                        'modele_dozwolone': list(AGENTY_MODELE),
                        'tryby_pamieci': list(AGENTY_TRYBY_PAMIECI),
                        'stored_only': True})
        except Exception as e:
            self._error(500, f'admin-parametry failed: {type(e).__name__}: {e}')

    def _handle_admin_parametry(self, body_raw):
        """POST /api/admin/parametry body {czat:{...}, obserwator:{...}} → walidacja
        typów + backup istniejącego agenty.json do _backups + zapis atomowy."""
        try:
            try:
                dane = json.loads((body_raw or b'{}').decode('utf-8'))
            except Exception:
                self._error(400, 'Body musi być poprawnym JSON'); return
            if not isinstance(dane, dict):
                self._error(400, 'Oczekiwano obiektu JSON {czat, obserwator}'); return
            nowe = _agenty_wczytaj()   # start od stanu bieżącego (merge częściowy)

            def _model(w):
                w = str(w or '').strip().lower()
                return w if w in AGENTY_MODELE else None

            def _limit(w, lo, hi):
                try:
                    w = int(w)
                except (TypeError, ValueError):
                    return None
                return w if lo <= w <= hi else None

            bledy = []
            czat = dane.get('czat')
            if czat is not None:
                if not isinstance(czat, dict):
                    bledy.append('czat: oczekiwano obiektu')
                else:
                    if 'model_domyslny' in czat:
                        m = _model(czat['model_domyslny'])
                        if m is None:
                            bledy.append(f'czat.model_domyslny: dozwolone {AGENTY_MODELE}')
                        else:
                            nowe['czat']['model_domyslny'] = m
                    if 'limit_czasu_s' in czat:
                        lim = _limit(czat['limit_czasu_s'], 10, 7200)
                        if lim is None:
                            bledy.append('czat.limit_czasu_s: liczba całkowita 10–7200')
                        else:
                            nowe['czat']['limit_czasu_s'] = lim
                    if 'domyslny_tryb_pamieci' in czat:
                        t = str(czat['domyslny_tryb_pamieci'] or '').strip().lower()
                        if t not in AGENTY_TRYBY_PAMIECI:
                            bledy.append(f'czat.domyslny_tryb_pamieci: dozwolone {AGENTY_TRYBY_PAMIECI}')
                        else:
                            nowe['czat']['domyslny_tryb_pamieci'] = t
            obs = dane.get('obserwator')
            if obs is not None:
                if not isinstance(obs, dict):
                    bledy.append('obserwator: oczekiwano obiektu')
                else:
                    if 'model' in obs:
                        m = _model(obs['model'])
                        if m is None:
                            bledy.append(f'obserwator.model: dozwolone {AGENTY_MODELE}')
                        else:
                            nowe['obserwator']['model'] = m
                    if 'limit_czasu_s' in obs:
                        lim = _limit(obs['limit_czasu_s'], 10, 86400)
                        if lim is None:
                            bledy.append('obserwator.limit_czasu_s: liczba całkowita 10–86400')
                        else:
                            nowe['obserwator']['limit_czasu_s'] = lim
            if bledy:
                self._error(400, 'Walidacja: ' + '; '.join(bledy)); return
            kopia = None
            if AGENTY_PLIK.is_file():
                ts = datetime.now().strftime('%Y%m%d-%H%M%S')
                kopia = BACKUP_DIR / f'konfiguracja-agenty.{ts}.json'
                shutil.copy2(AGENTY_PLIK, kopia)
            blad = _agenty_zapisz(nowe)
            if blad:
                self._error(500, f'agenty.json zapis failed: {blad}'); return
            _audit_log('admin_parametry_zapis',
                       f'agenty.json | kopia: {kopia.name if kopia else "— (plik nowy)"}')
            self._json({'status': 'ok', 'parametry': nowe,
                        'kopia': kopia.name if kopia else None, 'stored_only': True})
        except Exception as e:
            self._error(500, f'admin-parametry-zapis failed: {type(e).__name__}: {e}')

    def _handle_admin_pamiec_usun(self, body_raw):
        """POST /api/admin/pamiec/usun body {zakres:'system'|'sprawa', folder?, plik}
        → plik pamięci NIE jest kasowany, tylko przenoszony do pamiec/_kosz/<ts>-<plik>."""
        try:
            try:
                dane = json.loads((body_raw or b'{}').decode('utf-8'))
            except Exception:
                self._error(400, 'Body musi być poprawnym JSON'); return
            if not isinstance(dane, dict):
                self._error(400, 'Oczekiwano obiektu JSON'); return
            zakres = dane.get('zakres')
            plik = dane.get('plik')
            if zakres not in ('system', 'sprawa'):
                self._error(400, "Pole 'zakres' musi być 'system' albo 'sprawa'"); return
            if (not isinstance(plik, str) or not plik or plik.startswith('.')
                    or '/' in plik or '\\' in plik or '\x00' in plik
                    or not plik.lower().endswith('.md')):
                self._error(400, "Pole 'plik' musi być nazwą pliku *.md (bez ścieżek)"); return
            if zakres == 'system':
                zrodlo = PAMIEC_SYSTEM_DIR / plik
                opis_zakresu = 'system'
            else:
                katalog = _pamiec_folder_sprawy(dane.get('folder') or '')
                if katalog is None:
                    self._error(404, f'Sprawa nie znaleziona: {dane.get("folder")}'); return
                zrodlo = katalog / '_pamiec' / plik
                opis_zakresu = f'sprawa:{katalog.name}'
            if not zrodlo.is_file():
                self._error(404, f'Plik pamięci nie istnieje: {plik}'); return
            PAMIEC_KOSZ_DIR.mkdir(parents=True, exist_ok=True)
            ts = datetime.now().strftime('%Y%m%d-%H%M%S')
            cel = PAMIEC_KOSZ_DIR / f'{ts}-{plik}'
            licznik = 0
            while cel.exists():
                licznik += 1
                cel = PAMIEC_KOSZ_DIR / f'{ts}-{licznik}-{plik}'
            shutil.move(str(zrodlo), str(cel))
            _audit_log('admin_pamiec_kosz', f'{opis_zakresu} | {plik} → _kosz/{cel.name}')
            self._json({'status': 'ok', 'kosz': cel.name})
        except Exception as e:
            self._error(500, f'admin-pamiec-usun failed: {type(e).__name__}: {e}')

    def _serve_admin_dziennik(self):
        """GET /api/admin/dziennik → ostatnie 100 wpisów pamiec/dziennik.jsonl
        (od najnowszych). Brak pliku → pusty stan."""
        try:
            self._json({'plik': str(PAMIEC_DZIENNIK),
                        'istnieje': PAMIEC_DZIENNIK.is_file(),
                        'wpisy': _dziennik_ogon(PAMIEC_DZIENNIK, 100)})
        except Exception as e:
            self._error(500, f'admin-dziennik failed: {type(e).__name__}: {e}')

    def _find_case(self, case_id: str):
        """Zwraca (vault_dict, case_dict_ref) lub (None, None).
        Dopasowanie: najpierw ścisłe (id/folder), potem rozmyte — znormalizowane
        (tylko [a-z0-9]) porównanie z id/folder/sygnaturą/klientem. Pozwala to
        klientom MCP używać slugów (np. Patrycja_Mita_Prokuratura_Cieszyn)."""
        if not VAULT.exists():
            return None, None
        v = json.loads(VAULT.read_text(encoding='utf-8'))
        for c in v.get('cases', []):
            if c.get('id') == case_id or c.get('folder') == case_id:
                return v, c
        # Dopasowanie rozmyte
        def _norm(s):
            return re.sub(r'[^a-z0-9]', '', str(s or '').lower())
        q = _norm(case_id)
        if len(q) >= 6:
            for c in v.get('cases', []):
                for pole in (c.get('id'), c.get('folder'), c.get('sygnatura'), c.get('klient')):
                    n = _norm(pole)
                    if n and (n == q or q in n or (len(n) >= 6 and n in q)):
                        return v, c
            # Tokeny sluga (rozdzielone _ / -) — wszystkie muszą wystąpić w folderze
            tokeny = [t for t in re.split(r'[^0-9A-Za-zżźćńółęąśŻŹĆŃÓŁĘĄŚ]+', str(case_id)) if len(t) >= 3]
            if tokeny:
                for c in v.get('cases', []):
                    cel = _norm((c.get('folder') or '') + (c.get('sygnatura') or ''))
                    if all(_norm(t) in cel for t in tokeny):
                        return v, c
        return v, None

    def _handle_artefakt_upload(self, case, cid, filename, file_bytes, explicit_agent='', preset_label='', title=''):
        """Wspólny helper dla obu endpointów uploadu artefaktu (JSON+base64 oraz raw binary).
        Ekstrakcja MD (z PDF/DOCX/MD), wykrycie agenta, zapis przez artefakty.save_artefakt,
        aktualizacja vault.cases[].artefakty[]. Zwraca odpowiedź JSON.
        """
        lower = filename.lower()
        original_docx = None
        original_pdf = None
        md_content = ''
        if lower.endswith('.pdf'):
            # PDF — preferowany format. Tekst wyciągamy przez pdfplumber.
            original_pdf = file_bytes
            try:
                import io
                try:
                    import pdfplumber
                    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                        md_content = '\n\n'.join((p.extract_text() or '') for p in pdf.pages)
                except ImportError:
                    md_content = '(PDF wgrany — pdfplumber niedostępne, MD nie został wyciągnięty; sekcje będą puste)'
            except Exception as e:
                print(f'[upload] pdfplumber error: {e}')
                md_content = '(PDF wgrany — błąd parsowania)'
        elif lower.endswith('.docx'):
            try:
                md_content = artefakty_mod.docx_to_md(file_bytes)
            except Exception as e:
                self._error(500, f'Błąd parsowania DOCX: {e}'); return
            # KRYTYCZNE: zachowaj oryginalne bajty DOCX — zachowuje branding Danaco HUB
            original_docx = file_bytes
        elif lower.endswith(('.md', '.markdown', '.txt')):
            try:
                md_content = file_bytes.decode('utf-8', errors='replace')
            except Exception:
                md_content = ''
        else:
            self._error(400, 'Wspierane formaty: .pdf, .docx, .md, .markdown, .txt'); return

        if not md_content or len(md_content.strip()) < 10:
            # Dla PDF z samymi skanami (bez warstwy tekstowej) — pozwól zapisać sam plik PDF
            # bez wymagania ≥10 znaków tekstu. Sekcje będą puste, ale podgląd zadziała.
            if not original_pdf:
                self._error(400, 'Plik pusty albo nie da się wyciągnąć tekstu'); return
            md_content = '(PDF wgrany — brak warstwy tekstowej, sekcje niedostępne)'

        # Wykryj sekcje + agent_key (jeśli nie podano explicit)
        sekcje = artefakty_mod.parse_sections(md_content)
        sekcje_klucze = [k for k in sekcje.keys() if k != '_RAW']
        detected_agent = artefakty_mod.detect_agent_key(sekcje_klucze)
        agent_key = explicit_agent or detected_agent
        if not agent_key:
            # Dla PDF ze skanami / nieoczekiwaną strukturą — domyślnie do agent-1-bootstrap (Mapa)
            if original_pdf:
                agent_key = 'agent-1-bootstrap'
                detected_agent = agent_key
            else:
                self._error(400, 'Nie udało się wykryć którego agenta dotyczy artefakt — wskaż agent_key ręcznie. Wykryte sekcje: ' + ', '.join(sekcje_klucze[:10])); return

        # Zapisz artefakt (md+docx+pdf+json)
        try:
            art = artefakty_mod.save_artefakt(
                case.get('folder'), agent_key, md_content,
                preset_label=preset_label or f'Upload: {filename}',
                title=title or filename,
                original_docx_bytes=original_docx,
                original_pdf_bytes=original_pdf)
        except Exception as e:
            self._error(500, f'Błąd zapisu artefaktu: {e}'); return

        # Dopisz do vault.cases[].artefakty[] (zawsze) ORAZ — dla pism procesowych
        # (agent-7-brief / agent-8-redaktor) — także do vault.cases[].dokumenty[]
        # żeby pismo było widoczne i w sekcji „Pisma procesowe" i w „Aktach sprawy".
        SECTION_PISMO_AGENTS = {'agent-7-brief', 'agent-8-redaktor'}
        extra_doc_added = None
        with VAULT_LOCK:
            if VAULT.exists():
                try:
                    v = json.loads(VAULT.read_text(encoding='utf-8'))
                    for c in v.get('cases', []):
                        if c.get('id') == cid or c.get('folder') == case.get('folder'):
                            c.setdefault('artefakty', []).insert(0, art)
                            c['liczba_artefaktow'] = len(c.get('artefakty', []))
                            # Dla pism procesowych — dodaj wpis także do dokumenty[]
                            if agent_key in SECTION_PISMO_AGENTS:
                                # Wybierz priorytet pliku do dowiązania: PDF → DOCX → MD
                                rel_file = None
                                if art.get('plik_pdf'):   rel_file = f"_claude/{art['plik_pdf']}"
                                elif art.get('plik_docx'): rel_file = f"_claude/{art['plik_docx']}"
                                elif art.get('plik_md'):   rel_file = f"_claude/{art['plik_md']}"
                                if rel_file:
                                    # Rozmiar pliku w KB
                                    try:
                                        full_path = SPRAWY_DIR / case.get('folder') / rel_file
                                        rozmiar_kb = round(full_path.stat().st_size / 1024.0, 1)
                                    except Exception:
                                        rozmiar_kb = 0
                                    # Nazwa wyświetlana — tytuł artefaktu albo filename uploadu
                                    nazwa_doc = (title or filename or f'Pismo procesowe v{art.get("wersja","?")}').strip()
                                    # Nie duplikuj nazw — jeśli już ma rozszerzenie usuń, dodamy ext
                                    nazwa_doc_clean = re.sub(r'\.(pdf|docx|md|txt)$', '', nazwa_doc, flags=re.IGNORECASE)
                                    ext_part = '.' + rel_file.rsplit('.', 1)[-1].lower() if '.' in rel_file else ''
                                    nazwa_doc = nazwa_doc_clean + ext_part
                                    # Generuj kolejne D-XX (max+1 w tej sprawie)
                                    docs = c.setdefault('dokumenty', [])
                                    max_n = 0
                                    for d in docs:
                                        did = d.get('id') or ''
                                        if did.startswith('D-'):
                                            try:
                                                n = int(did[2:])
                                                if n > max_n: max_n = n
                                            except Exception: pass
                                    new_id = f'D-{max_n+1:02d}'
                                    extra_doc_added = {
                                        'id': new_id,
                                        'nazwa': nazwa_doc,
                                        'sciezka_wzgledna': rel_file,
                                        'rozmiar_kb': rozmiar_kb,
                                        'data_modyfikacji': datetime.now().strftime('%Y-%m-%d'),
                                        'ext': ext_part,
                                        'cat': 'wlasne',                  # Pismo wytworzone przez kancelarię
                                        'streszczenie': '',
                                        'kluczowy': False,
                                        'status': '',
                                        'deadline': '',
                                        'karty_od': None,
                                        'karty_do': None,
                                        'uwaga_prywatna': f'Pismo procesowe (Agent {agent_key.split("-")[1]}) — wersja {art.get("wersja","?")} z artefaktów Claude',
                                        'linki': [],
                                        '_src_artefakt': art.get('plik_pdf') or art.get('plik_docx') or art.get('plik_md'),
                                    }
                                    docs.append(extra_doc_added)
                                    c['liczba_dokumentow'] = len(docs)
                            break
                    tmp = VAULT.with_suffix('.tmp')
                    tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
                    tmp.replace(VAULT)
                except Exception as e:
                    print(f'[artefakt-upload] vault update failed: {e}')

        _audit_log('artefakt_upload', f'{cid} | {agent_key} | {filename} | {len(md_content)} zn | {len(sekcje_klucze)} sekcji | {len(file_bytes)/1024:.0f} kB' + (f' | +Akta:{extra_doc_added["id"]}' if extra_doc_added else ''))
        self._json({
            'status': 'ok',
            'artefakt': art,
            'sekcje': sekcje,
            'sekcje_klucze': sekcje_klucze,
            'agent_key_detected': detected_agent,
            'agent_key_used': agent_key,
            'md_extracted': md_content,
            'rozmiar_md_zn': len(md_content),
            'rozmiar_pliku_b': len(file_bytes),
            'doc_added_to_akta': extra_doc_added,  # None lub {id, nazwa, ...} jeśli to było pismo
        })

    # ─── OUTBOX: artefakty Claude w folderze Pobrane ──────────────
    def _serve_outbox_list(self):
        """Listuje pliki .md/.markdown/.txt/.json z OUTBOX_DIR.

        Sortowanie: od najnowszych (mtime DESC). Każdy wpis zawiera:
        nazwa, ścieżka (do read), rozmiar, mtime (ISO), preview pierwszych ~200 znaków.
        Flag 'hint_claude' (True/False) — heurystyka czy plik wygląda na artefakt Claude.
        """
        if not OUTBOX_DIR.exists():
            self._json({'status': 'no_dir', 'dir': str(OUTBOX_DIR), 'files': []})
            return
        files = []
        try:
            for fp in OUTBOX_DIR.iterdir():
                if not fp.is_file():
                    continue
                ext = fp.suffix.lower()
                if ext not in OUTBOX_EXTS:
                    continue
                try:
                    stat = fp.stat()
                except OSError:
                    continue
                name_lower = fp.name.lower()
                is_hint = any(h in name_lower for h in OUTBOX_NAME_HINTS)
                # Preview pierwszych ~250 znaków
                preview = ''
                try:
                    if ext in ('.md', '.markdown', '.txt'):
                        with fp.open('r', encoding='utf-8', errors='replace') as f:
                            preview = f.read(400)
                    elif ext == '.json':
                        preview = '(plik JSON — ' + str(stat.st_size) + ' B)'
                except Exception:
                    preview = '(nie udało się odczytać preview)'
                files.append({
                    'name': fp.name,
                    'size_kb': round(stat.st_size / 1024, 1),
                    'mtime': datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                    'mtime_epoch': int(stat.st_mtime),
                    'ext': ext,
                    'hint_claude': is_hint,
                    'preview': preview[:250],
                })
        except Exception as e:
            self._error(500, f'Outbox scan error: {e}')
            return
        # Sortuj od najnowszych
        files.sort(key=lambda x: x['mtime_epoch'], reverse=True)
        self._json({
            'status': 'ok',
            'dir': str(OUTBOX_DIR),
            'count': len(files),
            'files': files[:50],   # max 50 ostatnich
        })

    def _serve_outbox_read(self, filename: str):
        """Zwraca surową treść pliku z OUTBOX_DIR. Anty path-traversal — tylko nazwa pliku."""
        if not filename:
            self._error(400, 'Brak parametru file')
            return
        # Surowa walidacja — nazwa pliku, nie ścieżka
        if '/' in filename or '\\' in filename or '..' in filename:
            self._error(400, 'Nieprawidłowa nazwa pliku')
            return
        fp = OUTBOX_DIR / filename
        try:
            fp = fp.resolve()
            fp.relative_to(OUTBOX_DIR.resolve())  # raise jeśli poza
        except (ValueError, OSError):
            self._error(403, 'Plik poza dozwolonym folderem')
            return
        if not fp.exists() or not fp.is_file():
            self._error(404, f'Plik nie istnieje: {filename}')
            return
        if fp.suffix.lower() not in OUTBOX_EXTS:
            self._error(400, f'Rozszerzenie {fp.suffix} nieobsługiwane')
            return
        try:
            content = fp.read_text(encoding='utf-8', errors='replace')
        except Exception as e:
            self._error(500, f'Błąd odczytu: {e}')
            return
        self._json({
            'status': 'ok',
            'name': fp.name,
            'size_kb': round(fp.stat().st_size / 1024, 1),
            'content': content,
        })

    def _serve_pismo_docx(self, case_id: str, pismo_id: str, with_komparycja: bool = True):
        if not build_docx:
            self._error(500, 'docx_minimal niedostępny')
            return
        # audyt v2 #48: czysty GET (eksport DOCX, sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            _, case = self._find_case(case_id)
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}')
            return
        pismo = next((p for p in case.get('pisma', []) if p.get('id') == pismo_id), None)
        if not pismo:
            self._error(404, f'Pismo nie znalezione: {pismo_id}')
            return
        # Złóż listę bloków
        blocks = []
        if with_komparycja:
            blocks.extend(build_komparycja_blocks(case))
        # Tytuł pisma
        tytul = pismo.get('tytul') or pismo.get('typ', '').replace('_', ' ').upper() or 'PISMO'
        blocks.append({'type': 'h1', 'text': tytul})
        # Treść — albo HTML, albo markdown
        if pismo.get('tresc_html'):
            blocks.extend(html_to_blocks(pismo['tresc_html']))
        elif pismo.get('tresc_md'):
            blocks.extend(md_to_blocks(pismo['tresc_md']))
        elif pismo.get('tresc'):
            blocks.extend(md_to_blocks(pismo['tresc']))
        else:
            blocks.append({'type': 'p', 'text': '(brak treści pisma)'})
        # Stopka
        blocks.append({'type': 'spacer', 'text': ''})
        blocks.append({'type': 'p_right', 'text': '(podpis pełnomocnika)'})

        try:
            data = build_docx(blocks, meta={'title': tytul})
        except Exception as e:
            self._error(500, f'Generowanie DOCX nie powiodło się: {e}')
            return

        # Bezpieczna nazwa pliku do pobrania
        sygn_safe = re.sub(r'[^A-Za-z0-9_\-]+', '_', case.get('sygnatura', case_id))[:40]
        ts = datetime.now().strftime('%Y%m%d')
        fname = f'{sygn_safe}_{pismo_id}_{ts}.docx'
        self.send_response(200)
        self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
        self.send_header('Content-Disposition', f'attachment; filename="{fname}"')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def _serve_memorandum_docx(self, case_id: str):
        """Generuje memorandum klient z danych CRM sprawy."""
        if not build_docx:
            self._error(500, 'docx_minimal niedostępny')
            return
        # audyt v2 #48: czysty GET (memorandum, sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            _, case = self._find_case(case_id)
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}')
            return
        kd = case.get('klient_dane', {}) or {}
        klient_pelny = (kd.get('firma') if kd.get('typ') == 'firma' else
                       ((kd.get('imie', '') + ' ' + kd.get('nazwisko', '')).strip())) or case.get('klient', '—')

        blocks = []
        blocks.append({'type': 'p_right', 'text': f'Cieszyn, dnia {datetime.now().strftime("%d.%m.%Y")} r.'})
        blocks.append({'type': 'spacer', 'text': ''})
        blocks.append({'type': 'h1', 'text': 'MEMORANDUM'})
        blocks.append({'type': 'p_center', 'text': f'w sprawie: {case.get("sygnatura", "—")}'})
        blocks.append({'type': 'spacer', 'text': ''})
        blocks.append({'type': 'p', 'text': f'**Klient:** {klient_pelny}'})
        blocks.append({'type': 'p', 'text': f'**Sąd / Organ:** {case.get("sad", "—")}'})
        blocks.append({'type': 'p', 'text': f'**Rodzaj sprawy:** {case.get("rodzaj", "—")}'})
        blocks.append({'type': 'p', 'text': f'**Etap:** {case.get("etap", "—")}'})
        if case.get('strona_przeciw'):
            blocks.append({'type': 'p', 'text': f'**Strona przeciwna:** {case["strona_przeciw"]}'})
        blocks.append({'type': 'spacer', 'text': ''})

        if case.get('stan_faktyczny'):
            blocks.append({'type': 'h2', 'text': 'Stan faktyczny'})
            for f in case['stan_faktyczny']:
                data = f.get('data', '—')
                fakt = f.get('fakt') or f.get('t', '')
                pinpoint = f.get('pinpoint', '')
                line = f'{data} — {fakt}' + (f' ({pinpoint})' if pinpoint else '')
                blocks.append({'type': 'p_indent', 'text': '• ' + line})

        if case.get('zarzuty'):
            blocks.append({'type': 'h2', 'text': 'Zarzuty / podstawy prawne'})
            for z in case['zarzuty']:
                nr = z.get('nr', '?')
                podst = z.get('podstawa', '')
                tresc = z.get('tresc', '')
                blocks.append({'type': 'p_indent', 'text': f'{nr}. **{podst}** — {tresc}'})

        if case.get('strategia'):
            blocks.append({'type': 'h2', 'text': 'Strategia procesowa'})
            for s in case['strategia']:
                blocks.append({'type': 'h3', 'text': f'{s.get("wariant", "")} ({s.get("prawdopodobienstwo", "—")})'})
                if s.get('cel'):
                    blocks.append({'type': 'p', 'text': f'**Cel:** {s["cel"]}'})
                for k in s.get('kroki', []):
                    blocks.append({'type': 'p_indent', 'text': '• ' + k})

        if case.get('ryzyka'):
            blocks.append({'type': 'h2', 'text': 'Ryzyka'})
            for r in case['ryzyka']:
                poz = (r.get('poziom') or 'średnie').upper()
                blocks.append({'type': 'p_indent', 'text': f'• [{poz}] {r.get("opis", "")}'})

        if case.get('rekomendacja'):
            blocks.append({'type': 'h2', 'text': 'Rekomendacja'})
            blocks.append({'type': 'p', 'text': case['rekomendacja']})

        if case.get('terminy'):
            blocks.append({'type': 'h2', 'text': 'Najbliższe terminy'})
            for t in sorted(case['terminy'], key=lambda x: x.get('data', '')):
                rodzaj = t.get('rodzaj') or t.get('typ', '—')
                opis = t.get('opis') or t.get('label', '')
                blocks.append({'type': 'p_indent', 'text': f'• {t.get("data", "—")} — {rodzaj} — {opis}'})

        blocks.append({'type': 'spacer', 'text': ''})
        blocks.append({'type': 'p_right', 'text': 'adw. Dariusz Naharnowicz'})

        try:
            data = build_docx(blocks)
        except Exception as e:
            self._error(500, f'Generowanie memorandum nie powiodło się: {e}')
            return

        sygn_safe = re.sub(r'[^A-Za-z0-9_\-]+', '_', case.get('sygnatura', case_id))[:40]
        ts = datetime.now().strftime('%Y%m%d')
        fname = f'Memorandum_{sygn_safe}_{ts}.docx'
        self.send_response(200)
        self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
        self.send_header('Content-Disposition', f'attachment; filename="{fname}"')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def _serve_watki(self, case_id: str):
        """Agreguje pisma+dokumenty per wątek dla danej sprawy."""
        # audyt v2 #48: czysty GET (agregacja wątków, sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            _, case = self._find_case(case_id)
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}')
            return
        watki = case.get('watki') or []
        pisma = case.get('pisma') or []
        dokumenty = case.get('dokumenty') or []

        # Mapa wątków
        by_id = {w.get('id'): dict(w) for w in watki if w.get('id')}

        # Sieroty — pisma/dokumenty bez wątku idą do "_unassigned"
        for w in by_id.values():
            w['pisma'] = []
            w['dokumenty'] = []
        unassigned = {'id': '_unassigned', 'rodzaj': 'Bez wątku',
                      'pisma': [], 'dokumenty': [], 'is_orphan': True}

        for p in pisma:
            target = by_id.get(p.get('watek_id')) if p.get('watek_id') else None
            (target or unassigned)['pisma'].append({
                'id': p.get('id'), 'typ': p.get('pismo_typ') or detect_pismo_typ(p.get('tytul') or p.get('tresc_md','')),
                'tytul': p.get('tytul') or p.get('typ',''),
                'data': p.get('data') or p.get('_created_at','')[:10],
                'status': p.get('status'),
                'wersja': p.get('wersja'),
                'odpowiedz_na': p.get('odpowiedz_na'),
                'src': 'pisma',
            })
        for d in dokumenty:
            target = by_id.get(d.get('watek_id')) if d.get('watek_id') else None
            if not target and not d.get('watek_id'):
                continue  # nieprzypisany dokument nie idzie do _unassigned wątku (jest w aktach)
            arr = (target or unassigned)['dokumenty']
            arr.append({
                'id': d.get('id'),
                'typ': d.get('pismo_typ') or detect_pismo_typ(d.get('nazwa','')),
                'nazwa': d.get('nazwa'),
                'data': d.get('data_modyfikacji'),
                'cat': d.get('cat'),
                'odpowiedz_na': d.get('odpowiedz_na'),
                'src': 'dokumenty',
            })

        # Statystyki na wątek
        result = []
        for w in by_id.values():
            elems = w['pisma'] + w['dokumenty']
            elems_sorted = sorted(elems, key=lambda x: (x.get('data') or '9999'))
            w['elementy'] = elems_sorted
            w['liczba_pism'] = len(w['pisma'])
            w['liczba_dokumentow'] = len(w['dokumenty'])
            w['liczba_elementow'] = len(elems)
            ostatnie = elems_sorted[-1] if elems_sorted else None
            w['ostatnia_data'] = ostatnie.get('data') if ostatnie else None
            w['ostatni_typ'] = ostatnie.get('typ') if ostatnie else None
            result.append(w)

        # Sortuj wątki: po dacie ostatniego ruchu malejąco
        result.sort(key=lambda w: w.get('ostatnia_data') or '0000', reverse=True)

        # Dorzuć "Bez wątku" jeśli ma jakieś pisma
        if unassigned['pisma']:
            unassigned['elementy'] = sorted(unassigned['pisma'], key=lambda x: (x.get('data') or '9999'))
            unassigned['liczba_pism'] = len(unassigned['pisma'])
            unassigned['liczba_dokumentow'] = 0
            unassigned['liczba_elementow'] = unassigned['liczba_pism']
            result.append(unassigned)

        self._json({
            'case_id': case_id,
            'sygnatura': case.get('sygnatura'),
            'liczba_watkow': len([w for w in result if w.get('id') != '_unassigned']),
            'watki': result,
        })

    def _serve_case(self, case_id: str):
        if not VAULT.exists():
            self._error(404, 'vault.json missing')
            return
        # audyt v2 #48: czysty GET (szczegóły sprawy, sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            v = json.loads(VAULT.read_text(encoding='utf-8'))
        for c in v.get('cases', []):
            if c.get('id') == case_id or c.get('folder') == case_id:
                self._json(c)
                return
        self._error(404, f'Case not found: {case_id}')

    # ═════════════════════════════════════════════════════════════
    #  BLOK 5: Spis akt sprawy jako DOCX
    # ═════════════════════════════════════════════════════════════
    def _serve_spis_akt_docx(self, case_id: str):
        try:
            import docx_minimal
        except Exception as e:
            self._error(500, f'docx_minimal niezaładowany: {e}'); return
        # audyt v2 #48: czysty GET (spis akt DOCX, sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            if not VAULT.exists():
                self._error(404, 'vault.json missing'); return
            v = json.loads(VAULT.read_text(encoding='utf-8'))
        case = None
        for c in v.get('cases', []):
            if c.get('id') == case_id or c.get('folder') == case_id:
                case = c; break
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}'); return

        docs = case.get('dokumenty', []) or []
        sygn = case.get('sygnatura') or case.get('folder', '')
        klient = case.get('klient', '—')
        rodzaj = case.get('rodzaj', '')
        sad = case.get('sad') or case.get('organ') or ''

        cat_label = {
            'wlasne':'Własne', 'przeciw':'Strona przeciwna', 'sad':'Sąd',
            'zalaczniki':'Załącznik', 'lex':'LEX', 'inne':'Inne',
            'protok':'Protokół', 'bieg':'Biegły', 'nieprzypisany':'Nieprzypisany',
        }

        blocks = [
            {'type':'h1', 'text': 'Spis akt sprawy'},
            {'type':'p_center', 'text': sygn},
            {'type':'spacer'},
            {'type':'p', 'text': f'Klient / strona: {klient}'},
            {'type':'p', 'text': f'Rodzaj: {rodzaj}' if rodzaj else ''},
            {'type':'p', 'text': f'Sąd / organ: {sad}' if sad else ''},
            {'type':'p', 'text': f'Liczba dokumentów: {len(docs)}'},
            {'type':'p', 'text': f'Data wygenerowania: {datetime.now().strftime("%d.%m.%Y %H:%M")}'},
            {'type':'hr'},
            {'type':'spacer'},
        ]
        # Tabela jako lista — DOCX minimal nie ma natywnej tabeli, używamy formatowanej listy
        for i, d in enumerate(docs, 1):
            nazwa = d.get('nazwa', '?')
            cat = cat_label.get(d.get('cat', ''), d.get('cat', '—') or '—')
            data = d.get('data_modyfikacji') or d.get('data') or '—'
            karty_od = d.get('karty_od')
            karty_do = d.get('karty_do')
            pp = ''
            if karty_od:
                pp = f' (k. {karty_od}'
                if karty_do and karty_do != karty_od: pp += f'–{karty_do}'
                pp += ')'
            kl = ' ★' if d.get('kluczowy') else ''
            blocks.append({'type':'p_bold', 'text': f'{i}. {nazwa}{kl}{pp}'})
            blocks.append({'type':'p_indent', 'text': f'Kategoria: {cat} · Data: {data} · ID: {d.get("id","")}'})
            stres = (d.get('streszczenie') or '').strip()
            if stres:
                short = stres[:400] + ('…' if len(stres) > 400 else '')
                blocks.append({'type':'p_indent', 'text': f'Streszczenie: {short}'})
            blocks.append({'type':'spacer'})

        try:
            data_bytes = docx_minimal.build_docx(blocks, meta={'title': f'Spis akt — {sygn}'})
        except Exception as e:
            self._error(500, f'Błąd generowania DOCX: {e}'); return
        _audit_log('spis_akt_docx', f'{case_id} ({len(docs)} dok.)')
        self._set_headers(200, {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition': f'attachment; filename="spis_akt_{case_id[:30]}.docx"',
            'Content-Length': str(len(data_bytes)),
        })
        self.wfile.write(data_bytes)

    # ═════════════════════════════════════════════════════════════
    #  BLOK 5: ZIP archiwum sprawy (pliki + meta.json)
    # ═════════════════════════════════════════════════════════════
    def _serve_case_archive_zip(self, case_id: str):
        import zipfile, io
        # audyt v2 #48: czysty GET (archiwum ZIP sprawy, sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            if not VAULT.exists():
                self._error(404, 'vault.json missing'); return
            v = json.loads(VAULT.read_text(encoding='utf-8'))
        case = None
        for c in v.get('cases', []):
            if c.get('id') == case_id or c.get('folder') == case_id:
                case = c; break
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}'); return

        folder = case.get('folder') or ''
        case_dir = SPRAWY_DIR / folder
        buf = io.BytesIO()
        added = 0
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
            # Dodaj meta.json z pełnymi danymi sprawy z vault
            zf.writestr('meta.json', json.dumps(case, ensure_ascii=False, indent=2))
            # Skrót czytany przez człowieka
            sygn = case.get('sygnatura') or folder
            readme = (f'Archiwum sprawy: {sygn}\n'
                     f'Klient: {case.get("klient","—")}\n'
                     f'Folder: {folder}\n'
                     f'Liczba dokumentów: {len(case.get("dokumenty",[]))}\n'
                     f'Wygenerowano: {datetime.now().strftime("%Y-%m-%d %H:%M:%S")}\n')
            zf.writestr('README.txt', readme)
            # Dodaj fizyczne pliki z katalogu sprawy
            if case_dir.exists() and case_dir.is_dir():
                for fp in case_dir.rglob('*'):
                    if fp.is_file():
                        try:
                            rel = fp.relative_to(case_dir)
                            zf.write(str(fp), arcname=f'pliki/{rel}')
                            added += 1
                        except Exception:
                            continue
        zip_bytes = buf.getvalue()
        _audit_log('case_archive_zip', f'{case_id} ({added} plików, {len(zip_bytes)} B)')
        safe_folder = re.sub(r'[^A-Za-z0-9._\-]+', '_', folder)[:60]
        self._set_headers(200, {
            'Content-Type': 'application/zip',
            'Content-Disposition': f'attachment; filename="sprawa_{safe_folder}.zip"',
            'Content-Length': str(len(zip_bytes)),
        })
        self.wfile.write(zip_bytes)

    def _save_vault(self, body: bytes):
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}')
            return
        # WALIDACJA WEJŚCIA: vault MUSI być dict z listą 'cases' — inaczej NIE zapisujemy.
        if not (isinstance(data, dict) and 'cases' in data and isinstance(data['cases'], list)):
            self._error(400, 'WALIDACJA_VAULT: oczekiwano obiektu z listą "cases"')
            return
        # ?force=1 — świadome nadpisanie (np. celowe wyczyszczenie vaulta).
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        _force = (q.get('force', ['0'])[0] or '').lower() in ('1', 'true', 'yes', 'on')
        try:
            # fail_closed=True: ścieżka MUTUJĄCA — nie zapisujemy bez blokady plikowej.
            with _VaultFileLock(fail_closed=True):
                # STRAŻNIK PUSTKI: odrzuć zapis pustej listy cases, gdy istniejący vault ma
                # niepuste cases (chroni przed przypadkowym wykasowaniem bazy spraw) — chyba ?force=1.
                if not _force and len(data['cases']) == 0 and VAULT.exists():
                    try:
                        _stary = json.loads(VAULT.read_text(encoding='utf-8'))
                        if (_stary.get('cases') or []):
                            self._error(400, 'WALIDACJA_VAULT: pusta lista cases nadpisałaby niepusty vault (użyj ?force=1 aby wymusić)')
                            return
                    except Exception:
                        pass
                # STRAŻNIK OCR: UI dostaje /vault.json BEZ ocr_text. Gdyby ktoś zapisał
                # taki odchudzony vault z powrotem, wymazałby treść OCR z dysku. Dlatego
                # dla dokumentów bez ocr_text w zapisie — przywracamy ocr_text ze starego vaulta.
                if VAULT.exists():
                    try:
                        _old = json.loads(VAULT.read_text(encoding='utf-8'))
                        _old_ocr = {}
                        for c in _old.get('cases', []) or []:
                            for d in c.get('dokumenty', []) or []:
                                if (d.get('ocr_text') or '').strip():
                                    _old_ocr[(c.get('folder'), d.get('id'))] = (d.get('ocr_text'), d.get('ocr_method'), d.get('ocr_pages'))
                        if _old_ocr:
                            for c in data.get('cases', []) or []:
                                for d in c.get('dokumenty', []) or []:
                                    if not (d.get('ocr_text') or '').strip():
                                        hit = _old_ocr.get((c.get('folder'), d.get('id')))
                                        if hit:
                                            d['ocr_text'] = hit[0]
                                            if hit[1] is not None: d['ocr_method'] = hit[1]
                                            if hit[2] is not None: d['ocr_pages'] = hit[2]
                    except Exception as e:
                        print(f'[save_vault] ocr-guard: {e}')
                # Backup
                if VAULT.exists():
                    ts = datetime.now().strftime('%Y%m%d_%H%M%S')
                    shutil.copy2(VAULT, BACKUP_DIR / f'vault_{ts}.json')
                # Atomicznie
                tmp = VAULT.with_suffix('.tmp')
                tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
                tmp.replace(VAULT)
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault jest aktualnie blokowany przez inny zapis — spróbuj ponownie')
            return
        self._json({'status': 'ok', 'saved': str(VAULT)})

    def _patch_case(self, case_id: str, body: bytes, deep: bool = False):
        try:
            patch = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}')
            return
        if not isinstance(patch, dict):
            self._error(400, 'Patch must be a JSON object')
            return
        # ── STRAŻNIK EWIDENCJI ─────────────────────────────────────
        # Pola ewidencyjne (etap, status) opisują stan proceduralny po polsku.
        # Silnik NIE może ich nadpisywać statusem technicznym obiegu (ALL_CAPS
        # z podkreśleniami); taki zapis jest odrzucany z wpisem do audit logu,
        # reszta patcha przechodzi. 13-decyzje-serwer-hub.md §Strażnik ewidencji.
        for _pole in ('etap', 'status'):
            _w = patch.get(_pole)
            if isinstance(_w, str) and re.fullmatch(r'[A-Z0-9_]{3,}', _w.strip()):
                patch.pop(_pole, None)
                try:
                    _audit_log('ewidencja_guard', f'{case_id} | odrzucono {_pole}="{_w}" (status techniczny w polu ewidencyjnym)')
                except Exception:
                    pass
        # ── STRAŻNIK WERDYKTÓW SILNIKA (audyt v2 #7) ───────────────────
        # Pola autorstwa silnika (werdykty bramek + sekcje analityczne) NIE mogą
        # wejść ścieżką CRM/czat — werdykt „PASS" z regexa po prozie Claude
        # dawał fałszywie zielone bramki na pulpicie. Trafiają tylko sync-backiem.
        _odrzucone_silnik = [p for p in list(patch.keys()) if p in POLA_SILNIKA_TYLKO]
        for _pole in _odrzucone_silnik:
            patch.pop(_pole, None)
        if _odrzucone_silnik:
            try:
                _audit_log('silnik_guard', f'{case_id} | odrzucono pola silnika ze ścieżki merge: {_odrzucone_silnik}')
            except Exception:
                pass
        try:
            # fail_closed=True: ścieżka MUTUJĄCA — nie patchujemy bez blokady plikowej.
            with _VaultFileLock(fail_closed=True):
                if not VAULT.exists():
                    self._error(404, 'vault missing')
                    return
                v = json.loads(VAULT.read_text(encoding='utf-8'))
                updated_case = None
                for c in v.get('cases', []):
                    if c.get('id') == case_id or c.get('folder') == case_id:
                        if deep:
                            deep_merge(c, patch)
                        else:
                            c.update(patch)
                        # STEMPEL 2.2 po merge/patch: przelicz statusy sekcji
                        # dotkniętych polami patcha — zapis danych i stan
                        # sekcje_status mają wychodzić z handlera spójne.
                        _dotkniete = set()
                        for _pole in patch:
                            _dotkniete |= _sekcje_dla_pola(_pole)
                        for _sek in sorted(_dotkniete):
                            stempel_2_2(c, _sek)
                        c['_updated_at'] = datetime.now(timezone.utc).isoformat()
                        updated_case = c
                        break
                if updated_case is None:
                    self._error(404, f'Case not found: {case_id}')
                    return
                _backup_vault_throttled()
                tmp = VAULT.with_suffix('.tmp')
                tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
                tmp.replace(VAULT)
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault jest aktualnie blokowany przez inny zapis — spróbuj ponownie')
            return
        # Zwracamy pełny zaktualizowany obiekt sprawy — frontend aktualizuje
        # stan lokalny bez drugiego fetcha i bez ryzyka rozjazdu z vaultem.
        self._json({'status': 'ok', 'patched': case_id, 'deep': deep, 'case': updated_case})

    def _append_to_case(self, case_id: str, field: str, body: bytes):
        if field not in APPEND_FIELDS:
            self._error(400, f'Field "{field}" not appendable. Allowed: {sorted(APPEND_FIELDS)}')
            return
        try:
            entry = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}')
            return
        try:
            # fail_closed=True: ścieżka MUTUJĄCA — nie dopisujemy bez blokady plikowej.
            with _VaultFileLock(fail_closed=True):
                if not VAULT.exists():
                    self._error(404, 'vault missing')
                    return
                v = json.loads(VAULT.read_text(encoding='utf-8'))
                for c in v.get('cases', []):
                    if c.get('id') == case_id or c.get('folder') == case_id:
                        arr = c.setdefault(field, [])
                        if not isinstance(arr, list):
                            self._error(400, f'Field "{field}" exists but is not an array')
                            return
                        # Auto-id dla wpisu jeśli nie ma
                        if isinstance(entry, dict) and 'id' not in entry:
                            prefix = APPEND_FIELDS[field]
                            entry['id'] = f'{prefix}-{len(arr)+1:03d}'
                            entry['_created_at'] = datetime.now(timezone.utc).isoformat()
                        arr.append(entry)
                        # STEMPEL 2.2: dopisek zasila sekcję — przelicz jej status
                        # od razu, żeby panel nie świecił wymaga_uzupelnienia
                        # mimo istniejących danych (stan pozorny).
                        for _sek in _sekcje_dla_pola(field):
                            stempel_2_2(c, _sek)
                        c['_updated_at'] = datetime.now(timezone.utc).isoformat()
                        _backup_vault_throttled()
                        tmp = VAULT.with_suffix('.tmp')
                        tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
                        tmp.replace(VAULT)
                        self._json({'status': 'ok', 'appended_to': field,
                                    'entry_id': entry.get('id') if isinstance(entry, dict) else None,
                                    'case': c})
                        return
                self._error(404, f'Case not found: {case_id}')
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault jest aktualnie blokowany przez inny zapis — spróbuj ponownie')
            return

    def _create_new_case(self, body: bytes):
        """Tworzy folder w katalogu spraw + dopisuje wpis do vault.json.

        Body (JSON):
          folder           — pełna nazwa folderu (preferowana; klient buduje)
          strona, sygnatura, strona_przeciw, rodzaj, sad, notatka  — fallback
        """
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}')
            return

        sygnatura_raw = (data.get('sygnatura') or '').strip()

        # ── KANONIZACJA FOLDERU (fix ROZJAZD_NAZW_KATALOGU) ────────────────
        # Gdy sygnatura podana: folder = kanoniczny slug sygnatury — JEDNO
        # źródło prawdy nazwy katalogu HUB↔silnik (SKRZYNKA.md §kontrakt).
        # Reguła: spacja→_ slash→- (ta sama co rejestr._bezpieczna_nazwa).
        folder_name = ''
        if sygnatura_raw:
            _kanoniczny = ''
            try:
                if engine_mod:
                    _skrzynka = engine_mod._import_module('danaco_most.skrzynka')
                    _kanoniczny = _skrzynka.kanoniczny_folder(sygnatura_raw)
            except Exception as _e:
                print(f'[create_new_case] kanoniczny_folder via engine: {_e}')
            if not _kanoniczny:
                _s = sygnatura_raw.replace(' ', '_').replace('/', '-')
                _kanoniczny = re.sub(r'[^\w\-]', '_', _s).strip('_-') or 'sprawa'
            folder_name = _kanoniczny

        if not folder_name:
            folder_name = (data.get('folder') or '').strip()

        if not folder_name:
            # Fallback budowanie z części
            strona = (data.get('strona') or '').strip()
            sygn_slug = sygnatura_raw.replace('/', '-').replace(' ', '_') if sygnatura_raw else ''
            przeciw = (data.get('strona_przeciw') or '').strip()
            rodzaj = (data.get('rodzaj') or '').strip()
            if not strona and not sygn_slug:
                self._error(400, 'Wymagane pole: sygnatura lub strona')
                return
            parts = [p for p in [strona, sygn_slug, przeciw] if p]
            if rodzaj and rodzaj.lower() != 'inna': parts.append(rodzaj)
            folder_name = ' - '.join(parts) if parts else 'sprawa'

        # Walidacja: bezpieczna nazwa folderu (bez ../, ukrytych)
        if not folder_name or folder_name.startswith('.') or folder_name.startswith('_') \
                or '/' in folder_name or '\\' in folder_name or '..' in folder_name:
            self._error(400, f'Nieprawidłowa nazwa folderu: {folder_name}')
            return
        # Maks 200 znaków (Windows ma limit ~260 dla całej ścieżki)
        if len(folder_name) > 200:
            self._error(400, 'Nazwa folderu za długa (>200 znaków)')
            return

        if not SPRAWY_DIR.exists():
            self._error(500, f'Katalog spraw nie istnieje: {SPRAWY_DIR}')
            return

        target_dir = SPRAWY_DIR / folder_name
        if target_dir.exists():
            self._error(409, f'Folder już istnieje: {folder_name}')
            return

        try:
            target_dir.mkdir(parents=False, exist_ok=False)
            _audit_log('create_case', folder_name)
        except Exception as e:
            self._error(500, f'Nie udało się utworzyć folderu: {e}')
            return

        # Zbuduj wpis dla vault.json
        case_entry = None
        if scan_case_folder:
            try:
                case_entry = scan_case_folder(target_dir)
            except Exception as e:
                print(f'[create_new_case] scan_case_folder error: {e}')

        if not case_entry:
            # Minimalny wpis ręczny
            safe_id = re.sub(r'[^a-zA-Z0-9_]+', '_', folder_name)[:60]
            case_entry = {
                'id': safe_id,
                'folder': folder_name,
                'klient': (data.get('strona') or '—').strip(),
                'strona_przeciw': (data.get('strona_przeciw') or '—').strip(),
                'rodzaj': (data.get('rodzaj') or 'Inna').strip(),
                'rezim': '—',
                'rola': '—',
                'sygnatura': (data.get('sygnatura') or '— do uzupełnienia').strip(),
                'sad': (data.get('sad') or '— do uzupełnienia').strip(),
                'organ': None,
                'etap': '—',
                'status': 'active',
                'liczba_dokumentow': 0,
                'ostatnia_czynnosc': datetime.now().strftime('%Y-%m-%d'),
                'dokumenty': [],
                'klient_dane': {'typ': 'osoba', 'imie': '', 'nazwisko': '', 'firma': '',
                                'pesel': '', 'nip': '', 'krs': '', 'adres': '',
                                'kod_pocztowy': '', 'miasto': '', 'edoreczenia': '', 'notatka': ''},
                'sprawa_dane': {'wydzial': '', 'sedzia': '', 'pelnomocnik_przeciw': '',
                                'wps': '', 'data_wszczecia': datetime.now().strftime('%Y-%m-%d'),
                                'data_zakonczenia': '', 'status_sprawy': 'aktywna', 'rezultat': ''},
                'stan_faktyczny': [], 'zarzuty': [], 'strategia': [], 'ryzyka': [],
                'terminy': [], 'korespondencja': [], 'pisma': [], 'sesje_claude': [],
                'orzecznictwo': [], 'notatki_sprawy': [], 'dziennik': [], 'todo': [],
                'dowody': [],
            }
        else:
            # Dorzuć opcjonalne dane z formularza, jeśli scan ich nie wykrył
            if data.get('strona') and (not case_entry.get('klient') or case_entry['klient'] in ('—','')
                                        or case_entry.get('klient') == folder_name):
                case_entry['klient'] = data['strona'].strip()
            if data.get('sygnatura') and 'uzupe' in (case_entry.get('sygnatura') or '').lower():
                case_entry['sygnatura'] = data['sygnatura'].strip()
            if data.get('sad') and 'uzupe' in (case_entry.get('sad') or '').lower():
                case_entry['sad'] = data['sad'].strip()

        # Notatka startowa
        if data.get('notatka'):
            case_entry.setdefault('notatki_sprawy', []).append({
                'id': 'N-001',
                'data': datetime.now().strftime('%Y-%m-%d'),
                'tresc': data['notatka'].strip(),
                '_created_at': datetime.now(timezone.utc).isoformat(),
            })

        # Dopisz do vault.json
        with VAULT_LOCK:
            if VAULT.exists():
                ts = datetime.now().strftime('%Y%m%d_%H%M%S')
                shutil.copy2(VAULT, BACKUP_DIR / f'vault_beforeNewCase_{ts}.json')
                vault = json.loads(VAULT.read_text(encoding='utf-8'))
            else:
                vault = {'_meta': {'wersja_indeksu':'2.0', 'liczba_spraw':0}, 'cases':[]}
            # Sprawdź czy nie ma już sprawy o tym folderze
            for c in vault.get('cases', []):
                if c.get('folder') == folder_name:
                    self._error(409, 'Sprawa o tym folderze już istnieje w vault')
                    return
            vault.setdefault('cases', []).append(case_entry)
            vault['_meta']['liczba_spraw'] = len(vault['cases'])
            vault['_meta']['wygenerowano'] = datetime.now(timezone.utc).isoformat()
            tmp = VAULT.with_suffix('.tmp')
            tmp.write_text(json.dumps(vault, ensure_ascii=False, indent=2), encoding='utf-8')
            tmp.replace(VAULT)

        self._json({
            'status': 'ok',
            'case_id': case_entry.get('id'),
            'folder': folder_name,
            'liczba_spraw': len(vault['cases']),
        })

    def _reindex(self):
        """Reindex katalogu spraw — ZACHOWUJE dane CRM wprowadzone wcześniej.

        Strategia: dla każdej sprawy z reindexu, jeśli już istniała wcześniej w vault,
        merge'ujemy świeżo wyciągnięte pola "techniczne" (liczba_dokumentow, dokumenty,
        ostatnia_czynnosc) na wierzch starych pól CRM (klient_dane, finanse, kontakt, etc).
        """
        if not scan_case_folder:
            self._error(500, 'index_sprawy not available')
            return
        if not SPRAWY_DIR.exists():
            self._error(404, f'SPRAWY_DIR not found: {SPRAWY_DIR}')
            return

        # Pola które reindex NADPISUJE w całości (świeże dane z dysku, autoritatywne).
        # UWAGA: 'dokumenty' jest obsługiwane SPECJALNIE niżej — per-document merge
        # zachowuje metadane CRM (streszczenie, kluczowy, uwaga, ocr_text, ocr_method, cat).
        FRESH_FIELDS = {
            'liczba_dokumentow', 'ostatnia_czynnosc',
        }
        # Pola dokumentu które są METADANYMI CRM — wprowadzane przez użytkownika/Claude,
        # NIGDY nie nadpisywane reindeksem. Świeży scan z dysku dostarcza tylko fizyczne
        # właściwości pliku (nazwa, rozmiar, data_modyfikacji, ext, sciezka_wzgledna, id).
        DOC_CRM_FIELDS = (
            'streszczenie', 'kluczowy', 'uwaga', 'ocr_text', 'ocr_method',
            'cat', 'zrodlo', 'org', 'karty', '_skaner_upload_id',
            # BLOK 2: nowe pola CRM (ręczne metadane, NIE nadpisywane przez scan z dysku)
            'uwaga_prywatna', 'deadline', 'karty_od', 'karty_do', 'status',
            'hash_sha256', 'linki', 'wersje',
        )
        # Pola gdzie reindex zachowuje istniejącą wartość, jeśli była niepusta
        CONDITIONAL_FIELDS = {
            'sygnatura', 'sad', 'organ', 'strona_przeciw', 'rodzaj', 'rezim', 'rola', 'etap',
        }

        # Wczytaj poprzedni vault (jeśli istnieje)
        existing_cases_by_folder = {}
        with VAULT_LOCK:
            if VAULT.exists():
                try:
                    prev = json.loads(VAULT.read_text(encoding='utf-8'))
                    for c in prev.get('cases', []):
                        if c.get('folder'):
                            existing_cases_by_folder[c['folder']] = c
                except Exception:
                    pass

        merged_cases = []
        for entry in sorted(SPRAWY_DIR.iterdir()):
            if not entry.is_dir():
                continue
            if entry.name.startswith('.') or entry.name.startswith('_'):
                continue
            fresh = scan_case_folder(entry)
            prev_case = existing_cases_by_folder.get(fresh['folder'])

            if prev_case is None:
                # Nowa sprawa — bierzemy fresh w całości (CRM tablice są puste, ale obecne)
                merged_cases.append(fresh)
            else:
                # Istniejąca sprawa — start z prev, nadpisz FRESH_FIELDS, warunkowo CONDITIONAL
                merged = dict(prev_case)
                for k in FRESH_FIELDS:
                    if k in fresh:
                        merged[k] = fresh[k]

                # SPECJALNA OBSŁUGA 'dokumenty': merge per-doc. Świeży scan daje
                # aktualną listę plików, a CRM-metadane przenosimy z poprzedniego
                # vaulta po sciezka_wzgledna — jedynym stabilnym kluczu. Match po
                # ID usunięty: łączył D-NN różnych plików (podgląd otwierał zły
                # dokument). 13-decyzje-serwer-hub.md §Reindex — merge dokumentów.
                fresh_docs = fresh.get('dokumenty', []) or []
                prev_docs = prev_case.get('dokumenty', []) or []
                prev_by_path = {pd['sciezka_wzgledna']: pd for pd in prev_docs if pd.get('sciezka_wzgledna')}

                used_ids = set()
                max_n = 0
                for pd in prev_docs:
                    did = pd.get('id') or ''
                    if did:
                        used_ids.add(did)
                        if did.startswith('D-'):
                            try:
                                k = int(did[2:])
                                if k > max_n: max_n = k
                            except Exception:
                                pass

                def _next_free_id():
                    nonlocal max_n
                    while True:
                        max_n += 1
                        cand = f'D-{max_n:02d}'
                        if cand not in used_ids:
                            used_ids.add(cand)
                            return cand

                merged_docs = []
                for fd in fresh_docs:
                    prev_d = prev_by_path.get(fd.get('sciezka_wzgledna'))
                    if prev_d:
                        # Plik znany z dysku → zachowaj CRM-fields i stabilne ID z prev
                        for fld in DOC_CRM_FIELDS:
                            if prev_d.get(fld) and not fd.get(fld):
                                fd[fld] = prev_d[fld]
                        if prev_d.get('id'):
                            fd['id'] = prev_d['id']
                            used_ids.add(fd['id'])
                    else:
                        # Nowy plik → świeże unikalne ID (max+1 z bumpem przy kolizji)
                        # Świeże ID z indexera (D-{len+1}) jest IGNOROWANE — może kolidować z prev.
                        fd['id'] = _next_free_id()
                    merged_docs.append(fd)
                merged['dokumenty'] = merged_docs

                for k in CONDITIONAL_FIELDS:
                    prev_v = prev_case.get(k, '')
                    is_placeholder = (
                        not prev_v
                        or (isinstance(prev_v, str) and ('uzupe' in prev_v or prev_v in ('—', '-', '')))
                    )
                    if is_placeholder and fresh.get(k):
                        merged[k] = fresh[k]
                # CRM scaffolding: dodaj brakujące pola (puste) bez nadpisywania istniejących
                for k, default in fresh.items():
                    if k not in merged:
                        merged[k] = default
                merged['_reindexed_at'] = datetime.now(timezone.utc).isoformat()
                merged_cases.append(merged)

        vault = {
            '_meta': {
                'wersja_indeksu': '2.0',
                'wygenerowano': datetime.now(timezone.utc).isoformat(),
                'liczba_spraw': len(merged_cases),
                'crm_preserved': len(existing_cases_by_folder),
            },
            'cases': merged_cases,
        }
        with VAULT_LOCK:
            # Backup przed nadpisaniem
            if VAULT.exists():
                ts = datetime.now().strftime('%Y%m%d_%H%M%S')
                shutil.copy2(VAULT, BACKUP_DIR / f'vault_beforeReindex_{ts}.json')
            tmp = VAULT.with_suffix('.tmp')
            tmp.write_text(json.dumps(vault, ensure_ascii=False, indent=2), encoding='utf-8')
            tmp.replace(VAULT)
        self._json({
            'status': 'ok',
            'liczba_spraw': len(merged_cases),
            'zachowano_CRM_dla': len(existing_cases_by_folder),
        })

    # ═════════════════════════════════════════════════════════════
    #  SETTINGS — globalne ustawienia aplikacji (settings.json)
    # ═════════════════════════════════════════════════════════════
    def _save_settings_endpoint(self, body: bytes):
        try:
            patch = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        if not isinstance(patch, dict):
            self._error(400, 'Settings patch must be a JSON object'); return
        # Bug (weryfikacja v2): webauthn jako NIE-dict w patchu (null/string/lista)
        # nadpisywał całą sekcję webauthn przez deep_merge → KASOWAŁ pin_hash+
        # credentials (restore poniżej pomijał, bo wynik nie był dict → utrata auth).
        # Sekrety mają dedykowane endpointy /api/auth/* — nie-dict webauthn odrzucamy.
        if 'webauthn' in patch and not isinstance(patch.get('webauthn'), dict):
            patch.pop('webauthn', None)
        cur = _load_settings()
        # F-05: pin_hash i credentials passkey mają DEDYKOWANE endpointy /api/auth/*.
        # Merge z UI nie może ich skasować/wyzerować — wycinamy je z patcha,
        # a po merge przywracamy oryginalne wartości (deep_merge mógł podmienić sekcję).
        _wa_secret = {}
        _cur_wa = cur.get('webauthn')
        if isinstance(_cur_wa, dict):
            if 'pin_hash' in _cur_wa:
                _wa_secret['pin_hash'] = _cur_wa.get('pin_hash')
            if 'credentials' in _cur_wa:
                _wa_secret['credentials'] = _cur_wa.get('credentials')
        _patch_wa = patch.get('webauthn')
        if isinstance(_patch_wa, dict):
            _patch_wa.pop('pin_hash', None)
            _patch_wa.pop('credentials', None)
        deep_merge(cur, patch)
        if _wa_secret:
            _dst_wa = cur.setdefault('webauthn', {})
            if isinstance(_dst_wa, dict):
                _dst_wa.update(_wa_secret)
        _save_settings(cur)
        _audit_log('SETTINGS_SAVE', json.dumps(list(patch.keys())))
        # audyt v2 #4 (regresja F-02): NIE odsyłaj sekretów do przeglądarki —
        # zapis na dysk pełny, ale odpowiedź sanityzowana jak GET /api/settings.
        # Wcześniej echo {'settings': cur} zwracało webauthn.pin_hash + credentials
        # przy KAŻDYM zapisie ustawienia → sekret w globalu JS (XSS/DevTools).
        _bezp = json.loads(json.dumps(cur))
        _wa_out = _bezp.get('webauthn')
        if isinstance(_wa_out, dict):
            _ph = _wa_out.pop('pin_hash', None)
            _wa_out.pop('credentials', None)
            _wa_out['pin_set'] = bool(_ph)
        self._json({'status': 'ok', 'settings': _bezp})

    # ═════════════════════════════════════════════════════════════
    #  SZABLONY — pliki markdown w katalogu szablony/
    # ═════════════════════════════════════════════════════════════
    #  Każdy plik to <nazwa>.md z opcjonalnym YAML front-matter
    #  (nazwa, kategoria, opis, instrukcja_claude).
    #  Przykład: 13-decyzje-serwer-hub.md §Szablony markdown.
    def _list_szablony(self):
        items = []
        for fp in sorted(SZABLONY_DIR.glob('*.md')):
            try:
                content = fp.read_text(encoding='utf-8')
                meta = self._parse_szablon_meta(content)
                meta['plik'] = fp.name
                meta['rozmiar'] = fp.stat().st_size
                meta['modyfikacja'] = datetime.fromtimestamp(fp.stat().st_mtime).strftime('%Y-%m-%d %H:%M')
                items.append(meta)
            except Exception as e:
                items.append({'plik': fp.name, 'error': str(e)})
        self._json({'szablony': items, 'katalog': str(SZABLONY_DIR)})

    @staticmethod
    def _parse_szablon_meta(content: str) -> dict:
        meta = {'nazwa': '', 'kategoria': 'inne', 'opis': '', 'instrukcja_claude': ''}
        if content.startswith('---'):
            end = content.find('\n---', 3)
            if end > 0:
                fm = content[3:end].strip()
                for line in fm.split('\n'):
                    if ':' in line:
                        k, v = line.split(':', 1)
                        k = k.strip(); v = v.strip().strip('"').strip("'")
                        if k in meta:
                            meta[k] = v
        return meta

    def _serve_szablon(self, nazwa: str):
        safe = re.sub(r'[^a-zA-Z0-9_\-]', '_', nazwa)[:64]
        fp = SZABLONY_DIR / (safe if safe.endswith('.md') else safe + '.md')
        if not fp.exists():
            self._error(404, f'Szablon nie znaleziony: {nazwa}')
            return
        try:
            content = fp.read_text(encoding='utf-8')
            meta = self._parse_szablon_meta(content)
            self._json({
                'plik': fp.name,
                'meta': meta,
                'tresc': content,
            })
        except Exception as e:
            self._error(500, f'Błąd odczytu szablonu: {e}')

    def _render_szablon(self, nazwa: str, case_id: str):
        """Wczytuje szablon .md, podstawia placeholdery {{X}} z metadanych sprawy
           z vault.json oraz z query stringa (rodzaj_pisma, auto_brief i inne).
           Wykaz placeholderów: 13-decyzje-serwer-hub.md §Szablony markdown.
        """
        safe = re.sub(r'[^a-zA-Z0-9_\-]', '_', nazwa)[:64]
        fp = SZABLONY_DIR / (safe if safe.endswith('.md') else safe + '.md')
        if not fp.exists():
            self._error(404, f'Szablon nie znaleziony: {nazwa}'); return

        # Wczytaj treść + meta
        try:
            tresc = fp.read_text(encoding='utf-8')
        except Exception as e:
            self._error(500, f'Błąd odczytu szablonu: {e}'); return
        meta = self._parse_szablon_meta(tresc)

        # Wczytaj dane sprawy z vault.json
        vc = None
        case = None
        if case_id:
            try:
                v = json.loads(VAULT.read_text(encoding='utf-8')) if VAULT.exists() else {}
                for c in v.get('cases', []) or []:
                    if c.get('id') == case_id or c.get('folder') == case_id:
                        vc = c; case = c; break
            except Exception:
                pass

        # Wczytaj parametry z query (np. rodzaj_pisma dla szablonu „pismo_procesowe")
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        def qs(k, default=''):
            v = q.get(k, [''])
            return (v[0] if v else '') or default

        # Wczytaj rygor: vc.rygor → settings.crs.domyslny_rygor → 'rygor'
        rygor = (vc or {}).get('rygor') or (vc or {}).get('sprawa_dane', {}).get('rygor')
        if not rygor:
            try:
                settings = _load_settings()
                rygor = (settings.get('crs') or {}).get('domyslny_rygor') or 'rygor'
            except Exception:
                rygor = 'rygor'

        # Wczytaj reżim: vc.rezim → settings.crs.domyslny_rezim → 'KPC'
        rezim = (vc or {}).get('rezim') or (vc or {}).get('sprawa_dane', {}).get('rezim') or 'KPC'

        # Wersjonowanie artefaktów per szablon (kategoria szablonu = klucz folderu)
        kategoria = meta.get('kategoria') or 'inne'
        wersja_nastepna = '1'
        poprzednia_wersja = ''
        kontekst_poprz = ''
        if case_id and vc:
            try:
                if artefakty_mod:
                    arts = artefakty_mod.list_artefakty(vc.get('folder', ''))
                    # Artefakty są agentowane przez `agent_key` — szukamy po szablon-kategorii
                    matching = [a for a in arts if a.get('agent') == kategoria]
                    if matching:
                        # Wybierz max version
                        matching.sort(key=lambda x: int(x.get('wersja') or 0), reverse=True)
                        last = matching[0]
                        poprzednia_wersja = str(last.get('wersja') or '')
                        wersja_nastepna = str((int(last.get('wersja') or 0)) + 1)
                        # Wczytaj MD poprzedniej wersji jako kontekst
                        if last.get('plik_md'):
                            try:
                                p = artefakty_mod.get_artefakt_path(vc.get('folder', ''), last['plik_md'])
                                if p and p.exists():
                                    kontekst_poprz = p.read_text(encoding='utf-8')[:30000]
                            except Exception:
                                pass
            except Exception as e:
                print(f'[render_szablon] wersjonowanie błąd: {e}')

        # Strony — klient vs strona przeciwna
        klient = (vc or {}).get('klient') or (case or {}).get('klient') or ''
        przeciw = (vc or {}).get('strona_przeciw') or (case or {}).get('strona_przeciw') or ''
        strony = ' ↔ '.join([s for s in [klient, przeciw] if s]) or klient or '—'

        sygn = (vc or {}).get('sygnatura') or (case or {}).get('sygnatura') or '—'
        sygn_safe = re.sub(r'[^A-Za-z0-9_\-]+', '_', sygn).strip('_')[:60] or 'sprawa'
        rodzaj_pisma = qs('rodzaj_pisma', '')
        rodzaj_safe = re.sub(r'[^A-Za-z0-9_\-]+', '_', rodzaj_pisma).strip('_')[:40] if rodzaj_pisma else ''

        # Lokalizacja akt — bezwzględna ścieżka do folderu TEJ sprawy w katalogu spraw procesowych.
        # Claude odczytuje stąd WSZYSTKIE dokumenty (przez MCP danaco-core / filesystem).
        folder_sprawy = (vc or {}).get('folder') or (case or {}).get('folder') or ''
        try:
            katalog_spraw = str(SPRAWY_DIR.resolve())
        except Exception:
            katalog_spraw = str(SPRAWY_DIR)
        lokalizacja_akt = (str((SPRAWY_DIR / folder_sprawy).resolve()) if folder_sprawy else katalog_spraw)

        # Mapa placeholderów
        repl = {
            'SYGNATURA':                 sygn,
            'SYGNATURA_SAFE':            sygn_safe,
            'REZIM':                     rezim,
            'SAD_ORGAN':                 (vc or {}).get('sad') or (case or {}).get('sad') or '—',
            'STRONY':                    strony,
            'ROLA_OPERATORA':            (vc or {}).get('rola') or (case or {}).get('rola') or '—',
            'ETAP':                      (vc or {}).get('etap') or (case or {}).get('etap') or '—',
            'RYGOR':                     rygor,
            'FOLDER_SPRAWY':             folder_sprawy or '—',
            'KATALOG_SPRAW':             katalog_spraw,
            'LOKALIZACJA_AKT':           lokalizacja_akt,
            'TERMIN_ROZPRAWY':           qs('termin_rozprawy', '—'),
            'CEL_NA_ROZPRAWIE':          qs('cel_na_rozprawie', '—'),
            'KONTEKST_POPRZEDNIEJ_WERSJI': kontekst_poprz,
            'POPRZEDNIA_WERSJA':         poprzednia_wersja,
            'WERSJA_NASTEPNA':           wersja_nastepna,
            'RODZAJ_PISMA':              rodzaj_pisma,
            'RODZAJ_SAFE':               rodzaj_safe,
            'AUTO_BRIEF':                qs('auto_brief', 'NIE'),
            'INSTRUKCJA_OPERATORA':      qs('instrukcja_operatora', ''),
        }

        # Podstawienie {{KEY}} → wartość. Nie ruszamy treści w `code spans` (zostają jak są).
        out = tresc
        used = {}
        for k, v in repl.items():
            token = '{{' + k + '}}'
            if token in out:
                out = out.replace(token, str(v))
                used[k] = str(v)[:80]

        self._json({
            'plik': fp.name,
            'meta': meta,
            'tresc_renderowana': out,
            'tresc_szablonu': tresc,
            'podstawienia_uzyte': used,
            'case_id': case_id,
            'case_sygnatura': sygn,
            'kategoria': kategoria,
            'wersja_nastepna': wersja_nastepna,
            'poprzednia_wersja': poprzednia_wersja,
            'rozmiar_kontekstu_poprz': len(kontekst_poprz),
        })

    def _save_szablon(self, nazwa: str, body: bytes):
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        tresc = data.get('tresc', '')
        if not tresc.strip():
            self._error(400, 'Treść szablonu pusta'); return
        safe = re.sub(r'[^a-zA-Z0-9_\-]', '_', nazwa)[:64]
        if not safe.endswith('.md'):
            safe = safe + '.md'
        fp = SZABLONY_DIR / safe
        fp.write_text(tresc, encoding='utf-8')
        _audit_log('SZABLON_SAVE', safe)
        self._json({'status': 'ok', 'plik': safe})

    def _delete_szablon(self, nazwa: str):
        safe = re.sub(r'[^a-zA-Z0-9_\-]', '_', nazwa)[:64]
        fp = SZABLONY_DIR / (safe if safe.endswith('.md') else safe + '.md')
        if not fp.exists():
            self._error(404, f'Szablon nie znaleziony: {nazwa}')
            return
        # Backup przed usunięciem
        ts = datetime.now().strftime('%Y%m%d_%H%M%S')
        shutil.copy2(fp, BACKUP_DIR / f'szablon_{fp.stem}_{ts}.md')
        fp.unlink()
        _audit_log('SZABLON_DELETE', fp.name)
        self._json({'status': 'ok', 'usunieto': fp.name})

    # ═════════════════════════════════════════════════════════════
    #  POST /api/pismo/save-local — zapis pisma do lokalnego folderu
    #  Body JSON: {tytul, format(docx|md|html|txt), tresc, case_id (opcjonalnie)}
    # ═════════════════════════════════════════════════════════════
    def _save_pismo_local(self, body: bytes):
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        tytul = (data.get('tytul') or 'pismo').strip()
        fmt = (data.get('format') or 'docx').lower()
        tresc = data.get('tresc', '')
        case_id = data.get('case_id', '')
        if fmt not in ('docx', 'md', 'html', 'txt'):
            self._error(400, 'Format musi być: docx|md|html|txt'); return

        # Folder docelowy z settings
        settings = _load_settings()
        out_dir = Path(settings.get('sciezki', {}).get('pisma_eksport', str(PISMA_LOKALNE_DEFAULT)))
        try:
            out_dir.mkdir(parents=True, exist_ok=True)
        except Exception as e:
            self._error(500, f'Nie można utworzyć folderu zapisu: {e}'); return

        # Subfolder per-sprawa jeśli podano
        if case_id:
            safe_case = re.sub(r'[^A-Za-z0-9_\-]+', '_', case_id)[:64]
            out_dir = out_dir / safe_case
            try:
                out_dir.mkdir(parents=True, exist_ok=True)
            except Exception:
                pass

        # Safe filename
        safe_tytul = re.sub(r'[^A-Za-z0-9_\-\s]+', '', tytul).strip().replace(' ', '_')[:80] or 'pismo'
        ts = datetime.now().strftime('%Y%m%d_%H%M%S')
        fname = f'{safe_tytul}_{ts}.{fmt}'
        fp = out_dir / fname

        try:
            if fmt == 'docx':
                if not build_docx:
                    self._error(500, 'docx_minimal niedostępny'); return
                if data.get('blocks'):
                    blocks = data['blocks']
                else:
                    blocks = html_to_blocks(tresc) if '<' in tresc else md_to_blocks(tresc)
                page_cfg = data.get('page') or {}
                fp.write_bytes(build_docx(blocks, meta={'title': tytul}, page=page_cfg))
            elif fmt == 'md':
                # Konwersja HTML→MD jest poza scope (stdlib) — zapisujemy treść as-is.
                fp.write_text(tresc, encoding='utf-8')
            elif fmt == 'html':
                # Owijka w pełen dokument HTML
                html_doc = (
                    '<!DOCTYPE html><html lang="pl"><head><meta charset="UTF-8">'
                    '<title>' + tytul + '</title>'
                    '<style>body{font-family:Cambria,Georgia,serif;font-size:14px;line-height:1.7;max-width:820px;margin:40px auto;padding:0 24px;color:#1a1a24}'
                    'h1,h2,h3{font-family:Georgia,serif} table{border-collapse:collapse;width:100%} td,th{border:1px solid #ccc;padding:6px}</style>'
                    '</head><body>' + tresc + '</body></html>'
                )
                fp.write_text(html_doc, encoding='utf-8')
            else:  # txt
                # Strip HTML tags
                txt = re.sub(r'<[^>]+>', '', tresc)
                fp.write_text(txt, encoding='utf-8')
        except Exception as e:
            self._error(500, f'Błąd zapisu pliku: {e}')
            return

        _audit_log('PISMO_SAVE_LOCAL', f'{fname} | case={case_id}')
        self._json({
            'status': 'ok',
            'plik': fname,
            'sciezka': str(fp),
            'rozmiar': fp.stat().st_size,
        })

    # ═════════════════════════════════════════════════════════════
    #  PISMO STUDIO — eksport szablonowy + komentarze do poprawek
    # ═════════════════════════════════════════════════════════════
    def _eksport_pismo_szablon(self, body: bytes):
        """DOCX/PDF pisma budowany na szablonie DOCX pluginu (Pismo Studio)."""
        if not pismo_szablon_mod:
            self._error(500, 'Moduł pismo_szablon niezaładowany'); return
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        tytul = (data.get('tytul') or 'pismo').strip()
        tresc = data.get('tresc', '')
        fmt = (data.get('format') or 'docx').lower()
        wariant = (data.get('wariant') or 'pelny').strip()
        if fmt not in ('docx', 'pdf'):
            self._error(400, 'Format musi być: docx|pdf'); return
        # TRYB WIERNY — dokument zaimportowany z DOCX przez LibreOffice ma
        # WŁASNY layout (wzór sądowy): NIE przepuszczamy przez szablon A–J,
        # tylko konwertujemy HTML→DOCX / HTML→PDF z powrotem przez soffice.
        tryb = (data.get('tryb') or '').strip()
        if tryb == 'wierny' or (konwerter_lo_mod and konwerter_lo_mod.jest_wierny(tresc)):
            if not konwerter_lo_mod:
                self._error(503, 'Moduł konwerter_lo niezaładowany'); return
            if not konwerter_lo_mod.dostepny():
                self._error(503, 'LibreOffice (soffice) niedostępny — eksport wierny nieaktywny'); return
            try:
                full = konwerter_lo_mod.zloz_pelny_html(tresc, tytul)
                if fmt == 'pdf':
                    out = konwerter_lo_mod.html_to_pdf_wierny(full)
                    ctype, ext = 'application/pdf', 'pdf'
                else:
                    out = konwerter_lo_mod.html_to_docx_wierny(full)
                    ctype = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                    ext = 'docx'
            except Exception as e:
                self._error(500, f'Eksport wierny nieudany: {e}'); return
            safe_tytul = re.sub(r'[^A-Za-z0-9_\-\s]+', '', tytul).strip().replace(' ', '_')[:80] or 'pismo'
            fname = f'{safe_tytul}.{ext}'
            _audit_log('pismo_eksport_wierny', f'{fname} | tryb=wierny')
            try:
                self.send_response(200)
                self.send_header('Content-Type', ctype)
                self.send_header('Content-Disposition', _safe_content_disposition(fname))
                self.send_header('Content-Length', str(len(out)))
                self.send_header('X-Szablon-Uzyty', '1')
                self.send_header('X-Tryb', 'wierny')
                self.end_headers()
                self.wfile.write(out)
            except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                pass
            return
        if wariant not in ('pelny', 'krotki'):
            self._error(400, 'Wariant musi być: pelny|krotki'); return
        if not build_docx:
            self._error(500, 'docx_minimal niedostępny'); return
        blocks = html_to_blocks(tresc) if '<' in tresc else md_to_blocks(tresc)
        try:
            docx_bytes, szablon_uzyty = pismo_szablon_mod.eksport_docx(
                blocks, meta={'title': tytul}, page=data.get('page') or {}, wariant=wariant)
        except Exception as e:
            self._error(500, f'Błąd budowania DOCX: {type(e).__name__}: {e}'); return
        out, ctype, ext = docx_bytes, \
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'
        if fmt == 'pdf':
            if not artefakty_mod:
                self._error(500, 'Moduł artefakty (konwersja PDF) niezaładowany'); return
            import tempfile
            try:
                with tempfile.TemporaryDirectory() as td:
                    tmp_fp = Path(td) / 'pismo.docx'
                    tmp_fp.write_bytes(docx_bytes)
                    pdf = artefakty_mod.docx_to_pdf(tmp_fp)
                if not pdf:
                    self._error(500, 'Konwersja DOCX→PDF nie powiodła się (LibreOffice)'); return
                out, ctype, ext = pdf, 'application/pdf', 'pdf'
            except Exception as e:
                self._error(500, f'Błąd konwersji PDF: {type(e).__name__}: {e}'); return
        safe_tytul = re.sub(r'[^A-Za-z0-9_\-\s]+', '', tytul).strip().replace(' ', '_')[:80] or 'pismo'
        fname = f'{safe_tytul}.{ext}'
        _audit_log('pismo_eksport_szablon',
                   f'{fname} | wariant={wariant} | szablon={"TAK" if szablon_uzyty else "FALLBACK"}')
        try:
            self.send_response(200)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Disposition', _safe_content_disposition(fname))
            self.send_header('Content-Length', str(len(out)))
            self.send_header('X-Szablon-Uzyty', '1' if szablon_uzyty else '0')
            self.end_headers()
            self.wfile.write(out)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass

    def _zapisz_komentarze_pisma(self, case_id: str, body: bytes):
        """Zapis komentarzy operatora do <sprawa>/komentarze_pisma.json + metryka w vault."""
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        kom = data.get('komentarze')
        if not isinstance(kom, list):
            self._error(400, 'Wymagane: komentarze (lista)'); return
        czyste = []
        for i, k in enumerate(kom):
            if not isinstance(k, dict):
                continue
            czyste.append({
                'id': str(k.get('id') or f'K-{i+1:03d}'),
                'pismo': str(k.get('pismo') or ''),
                'sekcja': str(k.get('sekcja') or ''),
                'fragment': str(k.get('fragment') or '')[:600],
                'tresc': str(k.get('tresc') or ''),
                'status': (k.get('status') or 'OTWARTY').upper(),
                'autor': str(k.get('autor') or 'operator'),
                'ts': str(k.get('ts') or datetime.now(timezone.utc).astimezone()
                          .isoformat(timespec='seconds')),
            })
        with VAULT_LOCK:
            _, case = self._find_case(case_id)
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}'); return
        folder = case.get('folder') or case_id
        case_dir = SPRAWY_DIR / folder
        if not case_dir.is_dir():
            self._error(404, f'Folder sprawy nie istnieje: {folder}'); return
        ts = datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')
        payload = {
            'wersja': 1,
            'aktualizacja': ts,
            'instrukcja': ('Komentarze operatora do pisma (Pismo Studio HUB). '
                           'Po uwzględnieniu poprawki ustaw status=UWZGLEDNIONY '
                           'i zapisz plik. Statusy: OTWARTY | UWZGLEDNIONY | ODRZUCONY.'),
            'komentarze': czyste,
        }
        fp = case_dir / 'komentarze_pisma.json'
        tmp = fp.with_suffix('.tmp')
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf-8')
        tmp.replace(fp)
        # Metryka w vault (lekka — pełne dane w pliku sprawy)
        try:
            with VAULT_LOCK:
                v = json.loads(VAULT.read_text(encoding='utf-8'))
                for c in v.get('cases', []):
                    if c.get('id') == case_id or c.get('folder') == case_id:
                        c['komentarze_pisma'] = {
                            'liczba': len(czyste),
                            'otwarte': sum(1 for k in czyste if k['status'] == 'OTWARTY'),
                            'aktualizacja': ts,
                            'plik': 'komentarze_pisma.json',
                        }
                        c['_updated_at'] = datetime.now(timezone.utc).isoformat()
                        break
                tmpv = VAULT.with_suffix('.tmp')
                tmpv.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
                tmpv.replace(VAULT)
        except Exception as e:
            print(f'[komentarze_pisma] vault update failed: {e}')
        _audit_log('komentarze_pisma',
                   f'{case_id} | {len(czyste)} kom. ({sum(1 for k in czyste if k["status"]=="OTWARTY")} otwartych)')
        self._json({'status': 'ok', 'liczba': len(czyste), 'plik': str(fp.name),
                    'aktualizacja': ts})

    # ═════════════════════════════════════════════════════════════
    #  ZAŁĄCZNIKI Z AKT SPRAWY — listing + odczyt
    # ═════════════════════════════════════════════════════════════
    def _serve_attachments(self, case_id: str):
        """Zwraca listę plików z folderu sprawy (oraz wpisy z pól dokumenty/pisma vault)."""
        # audyt v2 #48: czysty GET (lista załączników, sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            _, case = self._find_case(case_id)
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}')
            return
        folder_name = case.get('folder') or case.get('id') or case_id
        case_dir = SPRAWY_DIR / folder_name
        files = []
        if case_dir.exists() and case_dir.is_dir():
            for fp in sorted(case_dir.rglob('*')):
                if fp.is_file() and not fp.name.startswith('.') and not fp.name.startswith('_'):
                    try:
                        rel = str(fp.relative_to(case_dir)).replace('\\', '/')
                        files.append({
                            'nazwa': fp.name,
                            'path': rel,
                            'rozmiar': fp.stat().st_size,
                            'ext': fp.suffix.lower().lstrip('.'),
                            'modyfikacja': datetime.fromtimestamp(fp.stat().st_mtime).strftime('%Y-%m-%d %H:%M'),
                        })
                    except Exception:
                        pass
        # Pisma z vault (wpisy bez plików fizycznych)
        pisma_meta = []
        for p in (case.get('pisma') or []):
            pisma_meta.append({
                'id': p.get('id'),
                'tytul': p.get('tytul') or '(pismo)',
                'data': p.get('data') or (p.get('_created_at') or '')[:10],
                'status': p.get('status'),
                'typ': p.get('pismo_typ'),
            })
        # Dokumenty meta z vault (jeśli są)
        dokum_meta = []
        for d in (case.get('dokumenty') or []):
            dokum_meta.append({
                'id': d.get('id'),
                'nazwa': d.get('nazwa') or '(dokument)',
                'cat': d.get('cat'),
                'data': d.get('data_modyfikacji'),
                'path': d.get('path') or d.get('plik'),
            })
        self._json({
            'case_id': case_id,
            'sygnatura': case.get('sygnatura'),
            'folder': str(case_dir),
            'files': files,
            'pisma': pisma_meta,
            'dokumenty': dokum_meta,
        })

    def _serve_attachment_content(self, case_id: str, rel: str):
        """Zwraca zawartość pliku z folderu sprawy — jako HTML (po konwersji) lub plain text."""
        if not rel:
            self._error(400, 'Brak parametru path'); return
        # audyt v2 #48: czysty GET (odczyt pliku załącznika) → blokada read-only.
        with VAULT_LOCK_RO:
            _, case = self._find_case(case_id)
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}'); return
        folder_name = case.get('folder') or case.get('id') or case_id
        case_dir = SPRAWY_DIR / folder_name
        fp = safe_path(case_dir, rel)
        if not fp or not fp.exists() or not fp.is_file():
            # Fallback: `path` to ID dokumentu (np. D-01) albo nazwa pliku z indeksu
            # vault.cases[].dokumenty — tak adresują pliki klienci MCP (case_file_read).
            szukane = rel.strip().lower()
            for d in (case.get('dokumenty') or []):
                kandydaci = {str(d.get('id') or '').lower(),
                             str(d.get('nazwa') or '').lower()}
                if szukane in kandydaci:
                    rel2 = d.get('sciezka_wzgledna') or d.get('nazwa') or ''
                    fp2 = safe_path(case_dir, rel2) if rel2 else None
                    if fp2 and fp2.exists() and fp2.is_file():
                        fp, rel = fp2, rel2
                    break
        if not fp or not fp.exists() or not fp.is_file():
            self._error(404, f'Plik nie znaleziony: {rel}'); return
        # Tryb RAW — klienci MCP (httpx) ooczekują surowych bajtów pliku z właściwym
        # content-type, nie koperty JSON dla UI. Wyzwalany ?raw=1 albo UA python-httpx.
        qs_all = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        ua = (self.headers.get('User-Agent') or '').lower()
        if (qs_all.get('raw', [''])[0] in ('1', 'true')) or 'httpx' in ua or 'python' in ua:
            self._serve_file(fp)
            return
        ext = fp.suffix.lower()
        try:
            if ext == '.docx' and docx_to_html:
                html = docx_to_html(fp.read_bytes())
                self._json({'format': 'html', 'content': html, 'nazwa': fp.name})
            elif ext in ('.md', '.markdown'):
                self._json({'format': 'md', 'content': fp.read_text(encoding='utf-8', errors='replace'), 'nazwa': fp.name})
            elif ext in ('.txt', '.log'):
                self._json({'format': 'txt', 'content': fp.read_text(encoding='utf-8', errors='replace'), 'nazwa': fp.name})
            elif ext in ('.html', '.htm'):
                html = fp.read_text(encoding='utf-8', errors='replace')
                # Wyciągnij body jeśli pełen HTML
                m = re.search(r'<body[^>]*>(.*?)</body>', html, re.S | re.I)
                if m:
                    html = m.group(1)
                self._json({'format': 'html', 'content': html, 'nazwa': fp.name})
            else:
                self._json({'format': 'binary', 'content': '', 'nazwa': fp.name,
                            'url': f'/pliki/{folder_name}/{rel}'})
        except Exception as e:
            self._error(500, f'Błąd odczytu: {e}')

    # ═════════════════════════════════════════════════════════════
    #  GET /api/case/{id}/akta-tekst.md — pełna treść akt jako markdown
    # ═════════════════════════════════════════════════════════════
    #  KLUCZOWE dla Claude.ai: bez tego widzi tylko METADANE dokumentów
    #  i odmawia ekstrakcji faktów z pinpointami.
    #  13-decyzje-serwer-hub.md §Akta sprawy jako tekst.
    def _serve_akta_tekst(self, case_id: str, max_chars: int = 200000):
        """
        Serwuje pełną zekstraktowaną treść akt sprawy jako markdown przez
        moduł akta_ekstraktor.py (DOCX, PDF, wykrywanie skanów).
        13-decyzje-serwer-hub.md §Akta sprawy jako tekst.
        """
        # audyt v2 #48: czysty GET (sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            _, case = self._find_case(case_id)
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}'); return
        folder_name = case.get('folder') or case.get('id') or case_id
        case_dir = SPRAWY_DIR / folder_name
        if not case_dir.exists():
            self._error(404, f'Folder sprawy nie istnieje: {folder_name}'); return

        # Wczytaj nasz wyspecjalizowany ekstraktor (osobny moduł, łatwo testowalny)
        try:
            import akta_ekstraktor
        except ImportError as e:
            self._error(500, f'Brak modułu akta_ekstraktor.py: {e}'); return

        # Buduj markdown
        sygn = case.get('sygnatura') or folder_name
        rezim = case.get('rezim') or '—'
        diag = akta_ekstraktor.diagnose()

        out = []
        out.append(f'# TREŚĆ AKT SPRAWY · {sygn}')
        out.append('')
        out.append(f'_Wygenerowano przez Danaco HUB · {datetime.now().isoformat()}_')
        out.append(f'_Folder: `{folder_name}` · Reżim: **{rezim}** · Etap: {case.get("etap","—")}_')
        out.append('')
        out.append('Ten dokument zawiera **pełną zekstraktowaną treść** dokumentów z akt sprawy.')
        out.append('Załącz go do Claude RAZEM z briefem (`*__agent-X-*.md`) — silnik danaco-core-crs')
        out.append('potrzebuje treści dokumentów do ekstrakcji faktów z pinpointami **D-XX/k.NN**.')
        out.append('')
        out.append('**Konwencja pinpointów:**')
        out.append('- `D-XX` = identyfikator dokumentu (z vault, np. D-01, D-02)')
        out.append('- `k. N` = numer karty/strony — oznaczony w treści jako `--- k. N ---`')
        out.append('- PDF: numer realnej strony pliku (pdfplumber)')
        out.append('- DOCX: numer kolejnego "page break" w dokumencie (przybliżenie)')
        out.append('')
        out.append(f'**Diagnostyka ekstraktorów (na serwerze):**')
        for k, v in diag.items():
            out.append(f'- {k}: {v}')
        out.append('')
        out.append('---')
        out.append('')

        # Lista dokumentów z vault (zachowuje D-XX numerację i kategorie)
        docs = case.get('dokumenty') or []
        # Jeśli vault jest świeży i nie ma dokumentów — wyszukaj w folderze
        if not docs:
            for f in sorted(case_dir.iterdir()):
                if f.is_file() and f.suffix.lower() in ('.docx','.pdf','.txt','.md') and not f.name.startswith('~$'):
                    docs.append({'id': f'D-{len(docs)+1:02d}', 'nazwa': f.name,
                                 'sciezka_wzgledna': f.name, 'cat': '?', 'ext': f.suffix.lower()})

        ekstrakcje = 0; pominiete = 0; skany = 0; total_znakow = 0
        for d in docs:
            d_id = d.get('id') or '?'
            nazwa = d.get('nazwa') or '?'
            cat = d.get('cat') or '?'
            kluczowy = d.get('kluczowy', False)
            rel = (d.get('sciezka_wzgledna') or nazwa).replace('\\','/')
            fp = case_dir / rel
            if not fp.exists():
                # Fallback: szukaj po nazwie
                cand = list(case_dir.glob(f'**/{nazwa}'))
                if cand:
                    fp = cand[0]
                else:
                    out.append(f'## {d_id} · {nazwa} `[{cat}]`')
                    out.append('_⚠ Plik nie znaleziony w folderze sprawy._')
                    out.append('')
                    pominiete += 1
                    continue

            r = akta_ekstraktor.extract_any(fp, max_chars=max_chars)
            # Nagłówek dokumentu
            star = ' ⭐' if kluczowy else ''
            out.append(f'## {d_id} · {nazwa} `[{cat}]`{star}')
            meta_bits = [
                f'_status:_ `{r["status"]}`',
                f'_metoda:_ `{r["metoda"]}`',
                f'_kart:_ {r["liczba_kart"]}',
                f'_znaków:_ {r["znakow"]:,}'.replace(',', ' '),
            ]
            out.append(' · '.join(meta_bits))
            if r['uwagi']:
                out.append(f'_⚠ Uwagi:_ {" · ".join(r["uwagi"])}')
            out.append('')
            if r['tekst']:
                # Fence ```text — chroni przed kolizją markdown wewnątrz dokumentu (np. ``` w treści)
                # Jeśli treść zawiera ``` — zwiększ rozmiar fence
                fence = '```'
                while fence in r['tekst']:
                    fence += '`'
                out.append(f'{fence}text')
                out.append(r['tekst'])
                out.append(fence)
                ekstrakcje += 1
                total_znakow += r['znakow']
                if r['status'] == 'skan_brak_ocr':
                    skany += 1
            else:
                out.append(f'_(brak treści — status: `{r["status"]}`)_')
                pominiete += 1
                if r['status'] == 'skan_brak_ocr':
                    skany += 1
            out.append('')

        # Statystyki — wstaw po sekcji wstępnej (po linii "---")
        stats = [
            f'**📊 STATYSTYKI EKSTRAKCJI:** {ekstrakcje}/{len(docs)} dokumentów zekstraktowano',
            f'· {pominiete} pominięte · {skany} skany (brak OCR)',
            f'· **{total_znakow:,}** znaków treści łącznie'.replace(',', ' '),
        ]
        if skany > 0:
            stats.append('')
            stats.append(f'⚠ **{skany} dokument(ów) to skany BEZ warstwy tekstowej.** Aby je zekstraktować:')
            stats.append('1. Zainstaluj Tesseract OCR (https://github.com/UB-Mannheim/tesseract/wiki) + dodaj do PATH')
            stats.append('2. `pip install pdf2image pytesseract pillow` + zainstaluj Poppler')
            stats.append('3. Lub: przepuść skany ręcznie przez OCR (np. Adobe Acrobat / ABBYY)')
        # Wstawiamy po nagłówku diagnostyki (przed `---`)
        idx_sep = None
        for i, line in enumerate(out):
            if line == '---':
                idx_sep = i
                break
        if idx_sep is not None:
            out.insert(idx_sep, ' '.join(stats[:3]))
            if len(stats) > 3:
                for j, line in enumerate(stats[3:], start=1):
                    out.insert(idx_sep + j, line)
            out.insert(idx_sep + len(stats), '')

        body = '\n'.join(out).encode('utf-8')
        # Bezpieczna nazwa pliku do nagłówka Content-Disposition
        sygn_safe = re.sub(r'[^A-Za-z0-9_\-]+', '_', sygn)[:40]
        filename = f'{sygn_safe}__akta-tekst.md'
        self.send_response(200)
        self.send_header('Content-Type', 'text/markdown; charset=utf-8')
        self.send_header('Content-Disposition', f'attachment; filename="{filename}"')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    # ═════════════════════════════════════════════════════════════
    #  DELETE /api/case/{case_id}/document/{doc_id} — usunięcie dokumentu
    # ═════════════════════════════════════════════════════════════
    #  Plik fizyczny idzie do _backups/deleted_<ts>_<nazwa> — nie kasujemy
    #  trwale. 13-decyzje-serwer-hub.md §Kasowanie dokumentu sprawy.
    def _delete_case_document(self, case_id: str, doc_id: str):
        with VAULT_LOCK:
            if not VAULT.exists():
                self._error(404, 'vault.json nie istnieje'); return
            try:
                v = json.loads(VAULT.read_text(encoding='utf-8'))
            except Exception as e:
                self._error(500, f'Błąd odczytu vault: {e}'); return

            case = None
            for c in v.get('cases', []):
                if c.get('id') == case_id or c.get('folder') == case_id:
                    case = c; break
            if not case:
                self._error(404, f'Sprawa nie znaleziona: {case_id}'); return

            docs = case.get('dokumenty', []) or []
            doc = next((d for d in docs if d.get('id') == doc_id), None)
            if not doc:
                self._error(404, f'Dokument {doc_id} nie znaleziony w sprawie {case_id}'); return

            # Backup vault
            ts = datetime.now().strftime('%Y%m%d_%H%M%S')
            try:
                shutil.copy2(VAULT, BACKUP_DIR / f'vault_{ts}.json')
            except Exception:
                pass  # nieblokujące

            # Przenieś plik do _backups (bezpieczna kopia)
            folder = case.get('folder') or ''
            rel = doc.get('sciezka_wzgledna') or ''
            moved_to = None
            if folder and rel:
                file_path = SPRAWY_DIR / folder / rel
                if file_path.exists() and file_path.is_file():
                    safe_name = re.sub(r'[^A-Za-z0-9._\- ąĄćĆęĘłŁńŃóÓśŚźŹżŻ]+', '_', file_path.name)[:120]
                    bkp = BACKUP_DIR / f'deleted_{ts}_{folder[:30]}_{safe_name}'
                    try:
                        shutil.move(str(file_path), str(bkp))
                        moved_to = str(bkp)
                    except Exception as e:
                        self._error(500, f'Nie mogę przenieść pliku: {e}'); return

            # Usuń wpis z vault
            case['dokumenty'] = [d for d in docs if d.get('id') != doc_id]
            case['liczba_dokumentow'] = len(case['dokumenty'])

            # Zapisz vault atomicznie
            tmp = VAULT.with_suffix('.tmp')
            tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
            tmp.replace(VAULT)

        _audit_log('case_doc_delete', f'{case_id}/{doc_id} ({doc.get("nazwa","?")}) -> {moved_to or "(brak pliku na dysku)"}')
        self._json({
            'status': 'ok',
            'deleted': doc_id,
            'nazwa': doc.get('nazwa', ''),
            'backup_path': moved_to,
        })

    # ═════════════════════════════════════════════════════════════
    #  POST /api/case/{case_id}/document/{doc_id}/ocr — OCR dokumentu z akt
    # ═════════════════════════════════════════════════════════════
    #  Body: {lang?: 'pol+eng', save_sidecar?: true}; wynik w ocr_text
    #  i ocr_method. 13-decyzje-serwer-hub.md §OCR dokumentu sprawy.
    def _case_doc_ocr(self, case_id: str, doc_id: str, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner (z funkcją OCR) niezaładowany'); return
        try:
            opts = json.loads(body or b'{}')
        except Exception:
            opts = {}
        lang = opts.get('lang', 'pol+eng')
        save_sidecar = bool(opts.get('save_sidecar', True))

        with VAULT_LOCK:
            if not VAULT.exists():
                self._error(404, 'vault.json missing'); return
            v = json.loads(VAULT.read_text(encoding='utf-8'))

        case = None
        for c in v.get('cases', []):
            if c.get('id') == case_id or c.get('folder') == case_id:
                case = c; break
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}'); return

        doc = next((d for d in case.get('dokumenty', []) or [] if d.get('id') == doc_id), None)
        if not doc:
            self._error(404, f'Dokument {doc_id} nie znaleziony'); return

        folder = case.get('folder') or ''
        rel = doc.get('sciezka_wzgledna') or ''
        file_path = SPRAWY_DIR / folder / rel
        if not file_path.exists():
            self._error(404, f'Plik nie istnieje: {file_path}'); return

        # Wywołaj uniwersalny OCR
        with OCR_LOCK:
            result = skaner_mod.extract_text_from_file(file_path, lang=lang)
        if not result.get('success'):
            _audit_log('case_doc_ocr', f'{case_id}/{doc_id} FAIL: {result.get("error","")}')
            self._json({'status': 'fail', 'success': False, 'error': result.get('error', 'OCR niepowodzenie'), 'method': result.get('method', '')})
            return

        text = result['text']
        method = result.get('method', 'ocr')
        pages = result.get('pages', 1)

        # Zapisz sidecar .ocr.txt obok pliku (opcjonalne)
        sidecar_path = None
        if save_sidecar:
            try:
                sc = file_path.with_suffix(file_path.suffix + '.ocr.txt')
                sc.write_text(
                    f'# OCR: {file_path.name}\n# Metoda: {method}\n# Stron: {pages}\n# Wygenerowano: {datetime.now().isoformat()}\n\n{text}',
                    encoding='utf-8'
                )
                sidecar_path = str(sc)
            except Exception as e:
                print(f'[OCR] Sidecar write fail: {e}')

        # Zapisz do vault
        with VAULT_LOCK:
            v = json.loads(VAULT.read_text(encoding='utf-8'))
            for c in v.get('cases', []):
                if c.get('id') == case_id or c.get('folder') == case_id:
                    for d in c.get('dokumenty', []) or []:
                        if d.get('id') == doc_id:
                            d['ocr_text'] = text
                            d['ocr_method'] = method
                            d['ocr_pages'] = pages
                            break
                    break
            # Backup (z koalescencją) + atomic save
            _backup_vault_throttled()
            tmp = VAULT.with_suffix('.tmp')
            tmp.write_text(json.dumps(v, ensure_ascii=False, indent=2), encoding='utf-8')
            tmp.replace(VAULT)

        _audit_log('case_doc_ocr', f'{case_id}/{doc_id} OK {method}/{pages}p/{len(text)}zn')
        self._json({
            'status': 'ok', 'success': True,
            'method': method, 'pages': pages, 'text_length': len(text),
            'sidecar': sidecar_path,
            'preview': text[:300],
        })

    # ── Bulk OCR (zadanie w tle) ──────────────────────────────────
    def _bulk_ocr_start(self, body: bytes):
        try:
            opts = json.loads(body or b'{}')
        except Exception:
            opts = {}
        lang = opts.get('lang', 'pol+eng')
        targets = opts.get('targets') if isinstance(opts.get('targets'), list) else None
        with BULK_OCR_LOCK:
            if BULK_OCR['running']:
                snap = {k: BULK_OCR[k] for k in ('running', 'total', 'done', 'ok', 'fail', 'current')}
                self._json({'status': 'ok', 'already_running': True, **snap}); return
            BULK_OCR.update(running=True, total=0, done=0, ok=0, fail=0, current='',
                            cancel=False, started_ts=time.time(), finished_ts=0.0, last_error='')
        _threading.Thread(target=_bulk_ocr_worker, args=(lang, targets), daemon=True).start()
        _audit_log('bulk_ocr', 'start')
        self._json({'status': 'ok', 'started': True})

    def _bulk_ocr_status(self):
        with BULK_OCR_LOCK:
            snap = {k: BULK_OCR[k] for k in ('running', 'total', 'done', 'ok', 'fail', 'current', 'cancel', 'last_error')}
        self._json({'status': 'ok', **snap})

    def _bulk_ocr_cancel(self):
        with BULK_OCR_LOCK:
            was = BULK_OCR['running']
            if was:
                BULK_OCR['cancel'] = True
        # Ubij bieżący OCR (tesseract/pdftoppm) żeby bieżący dokument przerwał się
        # natychmiast — inaczej wielostronicowy skan mieliłby się jeszcze kilka minut,
        # a worker sprawdza flagę cancel dopiero MIĘDZY dokumentami.
        if was:
            _threading.Thread(target=_kill_ocr_procs_briefly, daemon=True).start()
        self._json({'status': 'ok', 'cancelling': bool(was)})

    # ═════════════════════════════════════════════════════════════
    #  POST /api/case/{id}/upload-file — wgraj plik do folderu sprawy
    #  Body JSON: {nazwa, content_base64}
    # ═════════════════════════════════════════════════════════════
    def _upload_attachment(self, case_id: str, body: bytes):
        import base64
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        nazwa = (data.get('nazwa') or '').strip()
        b64 = data.get('content_base64') or ''
        if not nazwa or not b64:
            self._error(400, 'Wymagane: nazwa, content_base64'); return
        # Bezpieczna nazwa pliku
        safe_nazwa = re.sub(r'[^A-Za-z0-9._\- ąĄćĆęĘłŁńŃóÓśŚźŹżŻ]+', '_', nazwa)[:120]
        with VAULT_LOCK:
            _, case = self._find_case(case_id)
        if not case:
            self._error(404, f'Sprawa nie znaleziona: {case_id}'); return
        folder_name = case.get('folder') or case.get('id') or case_id
        case_dir = SPRAWY_DIR / folder_name
        if not case_dir.exists():
            try: case_dir.mkdir(parents=True, exist_ok=True)
            except Exception as e:
                self._error(500, f'Nie mogę utworzyć folderu sprawy: {e}'); return
        # Jeśli istnieje plik o tej nazwie — dopisz timestamp
        fp = case_dir / safe_nazwa
        if fp.exists():
            stem = fp.stem
            suf = fp.suffix
            ts = datetime.now().strftime('%Y%m%d_%H%M%S')
            fp = case_dir / f'{stem}_{ts}{suf}'
        try:
            blob = base64.b64decode(b64)
            fp.write_bytes(blob)
        except Exception as e:
            self._error(500, f'Błąd zapisu pliku: {e}'); return
        _audit_log('ATTACHMENT_UPLOAD', f'{case_id} | {fp.name} ({len(blob)} B)')
        self._json({'status': 'ok', 'plik': fp.name, 'sciezka': str(fp), 'rozmiar': len(blob)})

    # ═════════════════════════════════════════════════════════════
    #  POST /api/pismo/import-docx — import DOCX w trybie WIERNYM
    #  (LibreOffice headless; tabele/ramki formularzy zachowane 1:1)
    #  Body JSON: {nazwa, content_base64}
    # ═════════════════════════════════════════════════════════════
    def _import_docx_wierny(self, body: bytes):
        import base64
        if not konwerter_lo_mod:
            self._error(503, 'Moduł konwerter_lo niezaładowany'); return
        if not konwerter_lo_mod.dostepny():
            self._error(503, 'LibreOffice (soffice) niedostępny — tryb wierny nieaktywny'); return
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        nazwa = (data.get('nazwa') or 'import.docx').strip()
        raw_b64 = data.get('content_base64')
        if not raw_b64:
            self._error(400, 'Wymagane: content_base64 (DOCX)'); return
        try:
            blob = base64.b64decode(raw_b64)
        except Exception as e:
            self._error(400, f'Niepoprawny base64: {e}'); return
        try:
            html = konwerter_lo_mod.docx_to_html_wierny(blob)
        except Exception as e:
            self._error(500, f'Konwersja wierna nieudana: {e}'); return
        _audit_log('PISMO_IMPORT_WIERNY', f'{nazwa} ({len(blob)} B)')
        self._json({'status': 'ok', 'html': html, 'tytul': Path(nazwa).stem, 'tryb': 'wierny'})

    # ═════════════════════════════════════════════════════════════
    #  POST /api/pismo/import — konwersja pliku → HTML edytora
    #  Body JSON: {nazwa, format(docx|md|html|txt), content_base64 LUB content}
    # ═════════════════════════════════════════════════════════════
    def _import_pismo(self, body: bytes):
        import base64
        try:
            data = json.loads(body.decode('utf-8'))
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        nazwa = (data.get('nazwa') or 'import').strip()
        fmt = (data.get('format') or '').lower()
        if not fmt:
            # Spróbuj wykryć po rozszerzeniu
            ext = Path(nazwa).suffix.lower().lstrip('.')
            fmt = ext if ext in ('docx', 'md', 'html', 'txt') else 'txt'

        raw_b64 = data.get('content_base64')
        raw_txt = data.get('content')
        try:
            if fmt == 'docx':
                if not docx_to_html:
                    self._error(500, 'docx_minimal niedostępny'); return
                if not raw_b64:
                    self._error(400, 'DOCX wymaga content_base64'); return
                blob = base64.b64decode(raw_b64)
                html = docx_to_html(blob)
                self._json({'status': 'ok', 'html': html, 'tytul': Path(nazwa).stem})
            elif fmt == 'md':
                content = raw_txt or ''
                if not content and raw_b64:
                    content = base64.b64decode(raw_b64).decode('utf-8', errors='replace')
                blocks = md_to_blocks(content)
                # Konwersja blocks → HTML edytora
                html = self._blocks_to_html(blocks)
                self._json({'status': 'ok', 'html': html, 'tytul': Path(nazwa).stem})
            elif fmt == 'html':
                content = raw_txt or ''
                if not content and raw_b64:
                    content = base64.b64decode(raw_b64).decode('utf-8', errors='replace')
                m = re.search(r'<body[^>]*>(.*?)</body>', content, re.S | re.I)
                if m:
                    content = m.group(1)
                self._json({'status': 'ok', 'html': content, 'tytul': Path(nazwa).stem})
            elif fmt == 'txt':
                content = raw_txt or ''
                if not content and raw_b64:
                    content = base64.b64decode(raw_b64).decode('utf-8', errors='replace')
                paras = [p for p in content.split('\n\n') if p.strip()]
                html = ''.join(f'<p>{p.strip().replace(chr(10), "<br>")}</p>' for p in paras)
                self._json({'status': 'ok', 'html': html, 'tytul': Path(nazwa).stem})
            else:
                self._error(400, f'Nieobsługiwany format: {fmt}')
        except Exception as e:
            self._error(500, f'Błąd importu: {e}')

    @staticmethod
    def _blocks_to_html(blocks):
        out = []
        for b in blocks:
            t = b.get('type', 'p')
            txt = b.get('text', '')
            # inline ** ** → <strong>, * * → <em>, __ __ → <u>
            esc = txt.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
            esc = re.sub(r'\*\*([^*]+?)\*\*', r'<strong>\1</strong>', esc)
            esc = re.sub(r'__([^_]+?)__', r'<u>\1</u>', esc)
            esc = re.sub(r'(?<!\*)\*([^*\n]+?)\*(?!\*)', r'<em>\1</em>', esc)
            esc = esc.replace('\n', '<br>')
            if t in ('h1', 'h2', 'h3', 'h4'):
                out.append(f'<{t}>{esc}</{t}>')
            elif t == 'list':
                items = ''.join(f'<li>{re.sub(r"<br>", "", line)}</li>' for line in esc.split('<br>') if line.strip())
                out.append(f'<ul>{items}</ul>')
            elif t == 'ol':
                items = ''.join(f'<li>{re.sub(r"<br>", "", line)}</li>' for line in esc.split('<br>') if line.strip())
                out.append(f'<ol>{items}</ol>')
            elif t == 'p_center':
                out.append(f'<p style="text-align:center">{esc}</p>')
            elif t == 'p_right':
                out.append(f'<p style="text-align:right">{esc}</p>')
            elif t == 'p_justify':
                out.append(f'<p style="text-align:justify">{esc}</p>')
            elif t == 'hr':
                out.append('<hr>')
            elif t == 'spacer':
                out.append('<p><br></p>')
            else:
                out.append(f'<p>{esc}</p>')
        return '\n'.join(out)

    # ═════════════════════════════════════════════════════════════
    #  ANALITYKA — przeliczone statystyki z vault.json
    # ═════════════════════════════════════════════════════════════
    def _serve_analityka(self):
        if not VAULT.exists():
            self._json({'error': 'vault.json nie istnieje'}); return
        # audyt v2 #48: czysty GET (statystyki portfela, sam odczyt) → blokada read-only.
        with VAULT_LOCK_RO:
            v = json.loads(VAULT.read_text(encoding='utf-8'))
        cases = v.get('cases', [])

        today = datetime.now().date()
        today_iso = today.isoformat()

        # ── KPI podstawowe ──
        total_cases = len(cases)
        aktywne = sum(1 for c in cases if (c.get('sprawa_dane', {}).get('status_sprawy') or 'aktywna') == 'aktywna')
        zawieszone = sum(1 for c in cases if c.get('sprawa_dane', {}).get('status_sprawy') == 'zawieszona')
        zakonczone = sum(1 for c in cases if c.get('sprawa_dane', {}).get('status_sprawy') == 'zakonczona')
        total_docs = sum(c.get('liczba_dokumentow', 0) for c in cases)
        total_pism = sum(len(c.get('pisma', [])) for c in cases)
        total_wpisow_dziennika = sum(len(c.get('dziennik', [])) for c in cases)
        total_sesji_claude = sum(len(c.get('sesje_claude', [])) for c in cases)

        # ── TODO ──
        todo_open = 0; todo_done = 0
        for c in cases:
            for t in c.get('todo', []):
                if t.get('zakonczone'): todo_done += 1
                else: todo_open += 1

        # ── Terminy ──
        terminy_7 = 0; terminy_30 = 0; terminy_przeterminowane = 0
        rozprawy_najblizsze = []
        for c in cases:
            for t in c.get('terminy', []):
                d = t.get('data', '')
                if not d: continue
                try:
                    dt = datetime.fromisoformat(d).date()
                except Exception:
                    continue
                delta = (dt - today).days
                if delta < 0: terminy_przeterminowane += 1
                elif delta <= 7: terminy_7 += 1
                if 0 <= delta <= 30: terminy_30 += 1
                if (t.get('rodzaj') or '').lower() in ('rozprawa', 'posiedzenie') and delta >= 0:
                    rozprawy_najblizsze.append({
                        'data': d, 'dni': delta,
                        'sygnatura': c.get('sygnatura', '—'),
                        'opis': t.get('opis', ''),
                        'id': c.get('id', c.get('folder', '')),
                    })
        rozprawy_najblizsze.sort(key=lambda r: r['data'])
        rozprawy_najblizsze = rozprawy_najblizsze[:10]

        # ── Rozkłady (reżim, sąd, etap, rola) ──
        def count_by(key_fn):
            d = {}
            for c in cases:
                k = key_fn(c) or '(nieokreślone)'
                d[k] = d.get(k, 0) + 1
            return sorted(d.items(), key=lambda x: -x[1])

        rozklad_rezim = count_by(lambda c: c.get('rezim'))
        rozklad_etap = count_by(lambda c: c.get('etap'))
        rozklad_rola = count_by(lambda c: c.get('rola'))
        # Sąd zgrupowany po pierwszym członie (SR/SO/SA/Prokuratura...)
        def sad_grupa(c):
            s = (c.get('sad') or '').strip()
            if not s or s.startswith('—'): return '(brak)'
            return s.split()[0] if ' ' in s else s
        rozklad_sad = count_by(sad_grupa)

        # ── Top sprawy: najwięcej dokumentów ──
        top_docs = sorted(cases, key=lambda c: -c.get('liczba_dokumentow', 0))[:10]
        top_docs_list = [{
            'id': c.get('id', c.get('folder', '')),
            'sygnatura': c.get('sygnatura', '—'),
            'klient': c.get('klient', '—'),
            'docs': c.get('liczba_dokumentow', 0),
        } for c in top_docs]

        # ── Sprawy bez ruchu (najstarsze ostatnie_czynnosc) ──
        def days_since(d_iso):
            try:
                return (today - datetime.fromisoformat(d_iso).date()).days
            except Exception:
                return None
        stagnacja = []
        for c in cases:
            ds = days_since(c.get('ostatnia_czynnosc', ''))
            if ds is not None and ds > 30:
                stagnacja.append({
                    'id': c.get('id', c.get('folder', '')),
                    'sygnatura': c.get('sygnatura', '—'),
                    'klient': c.get('klient', '—'),
                    'dni': ds,
                })
        stagnacja.sort(key=lambda x: -x['dni'])
        stagnacja = stagnacja[:10]

        # ── Aktywność: wpisy dziennika per tydzień (ostatnie 12 tygodni) ──
        from collections import defaultdict
        weekly = defaultdict(int)
        for c in cases:
            for d in c.get('dziennik', []):
                ds = d.get('data', '')
                try:
                    dt = datetime.fromisoformat(ds).date()
                    iso_year, iso_week, _ = dt.isocalendar()
                    weekly[f'{iso_year}-W{iso_week:02d}'] += 1
                except Exception:
                    pass
        weekly_sorted = sorted(weekly.items())[-12:]

        # ── Pisma wytworzone — rozkład po statusie ──
        pisma_status = defaultdict(int)
        for c in cases:
            for p in c.get('pisma', []):
                pisma_status[p.get('status', 'draft')] += 1

        self._json({
            'wygenerowano': datetime.now(timezone.utc).isoformat(),
            'kpi': {
                'sprawy_total': total_cases,
                'sprawy_aktywne': aktywne,
                'sprawy_zawieszone': zawieszone,
                'sprawy_zakonczone': zakonczone,
                'dokumenty': total_docs,
                'pisma_wytworzone': total_pism,
                'wpisy_dziennika': total_wpisow_dziennika,
                'sesje_claude': total_sesji_claude,
                'todo_otwarte': todo_open,
                'todo_zrobione': todo_done,
                'terminy_7d': terminy_7,
                'terminy_30d': terminy_30,
                'terminy_przeterminowane': terminy_przeterminowane,
            },
            'rozklady': {
                'rezim': rozklad_rezim,
                'etap': rozklad_etap,
                'rola': rozklad_rola,
                'sad': rozklad_sad,
            },
            'top': {
                'najwiecej_dokumentow': top_docs_list,
                'najdluzej_bez_ruchu': stagnacja,
                'najblizsze_rozprawy': rozprawy_najblizsze,
            },
            'aktywnosc': {
                'tygodnie': weekly_sorted,
            },
            'pisma_status': sorted(pisma_status.items(), key=lambda x: -x[1]),
        })

    # ═════════════════════════════════════════════════════════════
    #  AUDIT LOG — odczyt ostatnich N linii
    # ═════════════════════════════════════════════════════════════
    def _serve_audit_log(self):
        if not LOG_FILE.exists():
            self._json({'log': []}); return
        try:
            lines = LOG_FILE.read_text(encoding='utf-8').strip().split('\n')[-200:]
            entries = []
            for ln in lines:
                parts = ln.split(' | ', 2)
                if len(parts) == 3:
                    entries.append({'ts': parts[0], 'action': parts[1], 'detail': parts[2]})
            self._json({'log': entries, 'plik': str(LOG_FILE)})
        except Exception as e:
            self._error(500, f'Błąd odczytu logu: {e}')

    # ═════════════════════════════════════════════════════════════
    #  SKANER OCR — handlery
    # ═════════════════════════════════════════════════════════════
    def _serve_skaner_file(self, uid: str):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        p = skaner_mod.upload_path(uid)
        if not p:
            self._error(404, f'Plik nie znaleziony: {uid}'); return
        self._serve_file(p)

    def _serve_skaner_export(self, uid: str, fmt: str, with_cover: bool = False,
                             searchable: bool = False, lang: str = 'pol+eng'):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        if fmt == 'md':
            data = skaner_mod.export_md(uid)
            if data is None:
                self._error(404, 'Upload nie znaleziony'); return
            ctype = 'text/markdown; charset=utf-8'
            ext = 'md'
        elif fmt == 'docx':
            data = skaner_mod.export_docx(uid)
            if data is None:
                self._error(500, 'Eksport DOCX nieudany (brak modułu docx_minimal lub upload)'); return
            ctype = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            ext = 'docx'
        elif fmt == 'pdf':
            if searchable:
                data = skaner_mod.export_pdf_searchable(uid, lang=lang)
                if data is None:
                    self._error(500, 'Searchable PDF nieudany (sprawdź Tesseract + pytesseract)'); return
            else:
                data = skaner_mod.export_pdf(uid, with_metadata_cover=with_cover)
                if data is None:
                    self._error(500, 'Eksport PDF nieudany (sprawdź czy plik istnieje + Pillow)'); return
            ctype = 'application/pdf'
            ext = 'pdf'
        else:
            self._error(400, f'Nieznany format: {fmt}'); return
        u = skaner_mod.get_upload(uid) or {}
        nazwa = re.sub(r'[^A-Za-z0-9._\-]+', '_', (u.get('metadane', {}).get('nazwa_robocza') or u.get('oryg_nazwa') or uid))[:60]
        fname = f'{nazwa}.{ext}'
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Disposition', f'attachment; filename="{fname}"')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def _skaner_upload(self, body: bytes):
        """Upload pliku. Body: surowe bajty pliku. Nazwa w nagłówku X-Filename (URI-encoded)."""
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        fname_raw = self.headers.get('X-Filename', '') or 'upload.bin'
        try:
            fname = urllib.parse.unquote(fname_raw)
        except Exception:
            fname = fname_raw
        mime = self.headers.get('Content-Type', '') or ''
        if not body:
            self._error(400, 'Pusty plik'); return
        try:
            entry = skaner_mod.save_upload(fname, body, mime=mime)
            _audit_log('skaner_upload', f'{entry["id"]} {fname} ({len(body)} B)')
            self._json({'status': 'ok', 'upload': entry})
        except ValueError as e:
            self._error(400, str(e))
        except Exception as e:
            self._error(500, f'Błąd uploadu: {e}')

    def _skaner_ocr(self, uid: str, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        try:
            opts = json.loads(body or b'{}')
        except Exception:
            opts = {}
        lang = opts.get('lang', 'pol+eng')
        with OCR_LOCK:
            result = skaner_mod.ocr_extract(uid, lang=lang)
        _audit_log('skaner_ocr', f'{uid} method={result.get("method")} success={result.get("success")}')
        self._json(result)

    def _skaner_meta(self, uid: str, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        try:
            patch = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        if not isinstance(patch, dict):
            self._error(400, 'Patch musi być obiektem'); return
        u = skaner_mod.update_meta(uid, patch)
        if not u:
            self._error(404, f'Upload nie znaleziony: {uid}'); return
        self._json({'status': 'ok', 'upload': u})

    def _skaner_manual_text(self, uid: str, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        try:
            payload = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        text = (payload.get('text') or '').strip()
        if not text:
            self._error(400, 'Pusty tekst'); return
        u = skaner_mod.set_manual_text(uid, text)
        if not u:
            self._error(404, f'Upload nie znaleziony: {uid}'); return
        self._json({'status': 'ok', 'upload': u})

    def _skaner_rotate(self, uid: str, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        try:
            payload = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        deg = int(payload.get('degrees', 90))
        page = payload.get('page')
        if page is None:
            r = skaner_mod.pdf_rotate_all(uid, deg)
        else:
            r = skaner_mod.pdf_rotate(uid, int(page), deg)
        _audit_log('skaner_rotate', f'{uid} page={page} deg={deg}')
        if r.get('success'):
            self._json(r)
        else:
            self._error(400, r.get('error', 'rotate failed'))

    def _skaner_remove_pages(self, uid: str, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        try:
            payload = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        pages = payload.get('pages') or []
        if not isinstance(pages, list) or not pages:
            self._error(400, 'pages musi być niepustą listą indeksów stron (0-based)'); return
        r = skaner_mod.pdf_remove_pages(uid, pages)
        _audit_log('skaner_remove_pages', f'{uid} pages={pages}')
        if r.get('success'):
            self._json(r)
        else:
            self._error(400, r.get('error', 'remove_pages failed'))

    def _skaner_merge(self, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        try:
            payload = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        ids = payload.get('upload_ids') or []
        output = payload.get('output_name') or 'merged.pdf'
        r = skaner_mod.pdf_merge(ids, output)
        _audit_log('skaner_merge', f'count={len(ids)} -> {r.get("new_upload_id")}')
        if r.get('success'):
            self._json(r)
        else:
            self._error(400, r.get('error', 'merge failed'))

    def _skaner_assign(self, uid: str, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        try:
            payload = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        case_id = payload.get('case_id')
        if not case_id:
            self._error(400, 'Brak case_id'); return
        # Konwersja docelowa: 'pdf' (obraz→PDF / PDF→kopia) lub 'pdf_cover' (PDF z stroną tytułową)
        convert_to = (payload.get('convert_to') or '').lower()
        if convert_to in ('pdf', 'pdf_cover'):
            with_cover = (convert_to == 'pdf_cover')
            pdf_bytes = skaner_mod.export_pdf(uid, with_metadata_cover=with_cover)
            if not pdf_bytes:
                self._error(500, 'Konwersja do PDF nie powiodła się'); return
            # Zapisujemy PDF do repo skanera jako *nowy* upload, a potem przypisujemy go (nie oryginał)
            u_orig = skaner_mod.get_upload(uid) or {}
            base_name = (u_orig.get('metadane', {}).get('nazwa_robocza')
                         or Path(u_orig.get('oryg_nazwa', 'skan')).stem)
            new_filename = re.sub(r'[^A-Za-z0-9._\- ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+', '_', base_name)[:80] + '.pdf'
            new_entry = skaner_mod.save_upload(new_filename, pdf_bytes, mime='application/pdf')
            # Przekopiuj metadane z oryginalnego uploadu (kategoria, organ, sygnatura, opis...)
            orig_meta = u_orig.get('metadane', {})
            skaner_mod.update_meta(new_entry['id'], {
                'metadane.kategoria': orig_meta.get('kategoria', 'wlasne'),
                'metadane.organ': orig_meta.get('organ', ''),
                'metadane.data_dokumentu': orig_meta.get('data_dokumentu', ''),
                'metadane.sygnatura': orig_meta.get('sygnatura', ''),
                'metadane.opis': orig_meta.get('opis', ''),
                'metadane.kluczowy': orig_meta.get('kluczowy', False),
                'ocr_text': u_orig.get('ocr_text', ''),
                'ocr_method': u_orig.get('ocr_method', ''),
                'ocr_status': u_orig.get('ocr_status', 'pending'),
                'ocr_pages': u_orig.get('ocr_pages'),
                '_converted_from': uid,
            })
            # Teraz przypisujemy NOWY upload (PDF) do sprawy.
            # audyt v2 #10: assign_to_case ma własny read-modify-write vault.json —
            # pod VAULT_LOCK (inaczej współbieżny zapis nadpisze cały plik).
            try:
                with _VaultFileLock(fail_closed=True):
                    r = skaner_mod.assign_to_case(
                        new_entry['id'], case_id, VAULT, SPRAWY_DIR,
                        override_filename=payload.get('override_filename', '') or new_filename,
                        keep_in_repo=bool(payload.get('keep_in_repo', False)),
                    )
            except VaultLockTimeout:
                self._error(503, 'VAULT_ZAJETY: vault blokowany przez inny zapis — spróbuj ponownie'); return
            # Oryginalny upload — usuwamy z repo chyba że user prosił "keep_in_repo" dla oryginału
            if not bool(payload.get('keep_in_repo', False)):
                try: skaner_mod.delete_upload(uid)
                except Exception: pass
            _audit_log('skaner_assign_pdf', f'{uid}→{new_entry["id"]}→case={case_id} cover={with_cover} success={r.get("success")}')
            if r.get('success'):
                r['converted_to'] = 'pdf' + (' + cover' if with_cover else '')
                self._json(r)
            else:
                self._error(400, r.get('error', 'assign failed'))
            return

        # Domyślna ścieżka — kopiowanie pliku bez konwersji.
        # audyt v2 #10: pod VAULT_LOCK (read-modify-write vault.json w module).
        try:
            with _VaultFileLock(fail_closed=True):
                r = skaner_mod.assign_to_case(
                    uid, case_id, VAULT, SPRAWY_DIR,
                    override_filename=payload.get('override_filename', ''),
                    keep_in_repo=bool(payload.get('keep_in_repo', False)),
                )
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault blokowany przez inny zapis — spróbuj ponownie'); return
        _audit_log('skaner_assign', f'{uid} -> {case_id} success={r.get("success")}')
        if r.get('success'):
            self._json(r)
        else:
            self._error(400, r.get('error', 'assign failed'))

    def _skaner_scan(self, body: bytes):
        """Skanowanie z parametrami WIA. Wynik trafia do STAGING, NIE od razu do repo.
        Frontend pokazuje miniatury, użytkownik dzieli na pliki i dopiero wtedy zapisuje."""
        if not skaner_dev:
            self._error(500, 'Moduł skaner_device niezaładowany'); return
        try:
            params = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        device_id = params.get('device_id')
        if not device_id:
            self._error(400, 'Brak device_id'); return
        # Skan jako oddzielne pliki — staging
        params['combine_pdf'] = False
        _audit_log('skaner_scan_start', f'dev={device_id[:50]} dpi={params.get("dpi")} src={params.get("source")}')
        result = skaner_dev.scan_document(device_id, params)
        if not result.get('success'):
            _audit_log('skaner_scan_fail', result.get('error', '?')[:120])
            self._error(500, result.get('error', 'Skanowanie nieudane')); return
        # Zbuduj informacje o sesji stagingu + miniatury
        info = skaner_dev.stage_session_info(result['session_dir'])
        info['scan_params'] = {
            'device_id': device_id,
            'dpi': params.get('dpi'),
            'source': params.get('source'),
            'color': params.get('color'),
        }
        _audit_log('skaner_scan_done', f'session={info.get("session_id")} pages={info.get("total_pages")}')
        self._json(info)

    def _skaner_scan_escl(self, body: bytes):
        """Skanowanie przez eSCL (HP REST API). Bypassuje WIA — wyniki identyczne z HP Smart.

        params: {ip, dpi, color, source, content_type, timeout}
        """
        if not skaner_escl_mod:
            self._error(500, 'Moduł skaner_escl niezaładowany'); return
        if not skaner_dev:
            self._error(500, 'Moduł skaner_device niezaładowany (potrzebny do stage_session_info)'); return
        try:
            params = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        ip = (params.get('ip') or '').strip()
        if not ip:
            self._error(400, 'Brak ip skanera (parameter "ip")'); return
        _audit_log('skaner_escl_scan_start',
                   f'ip={ip} dpi={params.get("dpi")} src={params.get("source")} color={params.get("color")}')
        result = skaner_escl_mod.escl_scan(ip, params)
        if not result.get('success'):
            _audit_log('skaner_escl_scan_fail', result.get('error', '?')[:120])
            self._error(500, result.get('error', 'Skanowanie eSCL nieudane')); return
        # Użyj tego samego stage_session_info co WIA — sesja kompatybilna
        info = skaner_dev.stage_session_info(result['session_dir'])
        info['scan_params'] = {
            'backend': 'escl',
            'ip': ip,
            'dpi': params.get('dpi'),
            'source': params.get('source'),
            'color': params.get('color'),
        }
        _audit_log('skaner_escl_scan_done',
                   f'session={info.get("session_id")} pages={info.get("total_pages")} pdfs={result.get("received_pdfs")}')
        self._json(info)

    def _skaner_escl_check(self, body: bytes):
        """Sprawdź czy IP wskazuje na działający skaner eSCL — capabilities, model, ADF/duplex."""
        if not skaner_escl_mod:
            self._error(500, 'Moduł skaner_escl niezaładowany'); return
        try:
            params = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        ip = (params.get('ip') or '').strip()
        if not ip:
            self._error(400, 'Brak ip'); return
        self._json(skaner_escl_mod.escl_check(ip))

    def _skaner_escl_status(self, body: bytes):
        """Bieżący stan skanera eSCL (Idle/Processing + AdfLoaded/Empty)."""
        if not skaner_escl_mod:
            self._error(500, 'Moduł skaner_escl niezaładowany'); return
        try:
            params = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        ip = (params.get('ip') or '').strip()
        if not ip:
            self._error(400, 'Brak ip'); return
        self._json(skaner_escl_mod.escl_status(ip))

    def _skaner_stage_save(self, sid: str, body: bytes):
        """Podział sesji skanu na N plików + zapis każdego do repo + opcjonalne przypisanie do sprawy."""
        if not skaner_dev or not skaner_mod:
            self._error(500, 'Brak modułów skaner/skaner_device'); return
        try:
            payload = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        groups = payload.get('groups', [])
        if not isinstance(groups, list) or not groups:
            self._error(400, 'Pusta lista grup (groups)'); return

        result = skaner_dev.stage_save_groups(
            sid, groups, save_upload_fn=skaner_mod.save_upload
        )
        if not result.get('success'):
            self._error(400, result.get('error', 'Stage save failed')); return

        # Dla każdego utworzonego pliku — meta + opcjonalne przypisanie do sprawy
        attached = []
        for created in result.get('created', []):
            upload_id = created['upload_id']
            # Ustaw notatkę/kategorię/nazwę
            meta_patch = {}
            if created.get('notatka'):
                meta_patch['metadane.opis'] = created['notatka']
            if created.get('kategoria'):
                meta_patch['metadane.kategoria'] = created['kategoria']
            # Nazwa robocza z nazwy pliku (bez rozszerzenia)
            try:
                meta_patch['metadane.nazwa_robocza'] = Path(created['oryg_nazwa']).stem
            except Exception:
                pass
            if meta_patch:
                skaner_mod.update_meta(upload_id, meta_patch)
            # Przypisanie do sprawy (opcjonalne)
            sprawa_id = created.get('sprawa_id', '').strip() if isinstance(created.get('sprawa_id'), str) else ''
            if sprawa_id:
                try:
                    # audyt v2 #10: pod VAULT_LOCK (read-modify-write vault.json).
                    with _VaultFileLock(fail_closed=True):
                        r = skaner_mod.assign_to_case(
                            upload_id, sprawa_id, VAULT, SPRAWY_DIR, keep_in_repo=False
                        )
                    if r.get('success'):
                        attached.append({'upload_id': upload_id, 'sprawa_id': sprawa_id, 'dokument_id': r.get('dokument_id')})
                except Exception as e:
                    print(f'[stage_save] assign error: {e}')

        # Wyczyść sesję skanu (pliki tymczasowe nie są już potrzebne)
        from pathlib import Path as _P
        sdir = skaner_dev.SCAN_TMP_DIR / sid
        skaner_dev.cleanup_session(str(sdir))

        _audit_log('skaner_stage_save', f'session={sid} groups={len(groups)} created={len(result["created"])} attached={len(attached)}')
        self._json({
            'success': True,
            'created': result['created'],
            'attached_to_cases': attached,
        })

    def _skaner_scan_dialog(self):
        """Otwiera natywny dialog Windows WIA. Wynik trafia do repo."""
        if not skaner_dev:
            self._error(500, 'Moduł skaner_device niezaładowany'); return
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        _audit_log('skaner_scan_dialog_start', '')
        result = skaner_dev.scan_with_dialog()
        if not result.get('success'):
            if result.get('cancelled'):
                self._json({'success': False, 'cancelled': True, 'error': 'Anulowane'}); return
            self._error(500, result.get('error', 'Dialog nieudany')); return
        imported = []
        for fp in result.get('files', []):
            try:
                fpath = Path(fp)
                if not fpath.exists():
                    continue
                data = fpath.read_bytes()
                entry = skaner_mod.save_upload(f'skan_dialog_{fpath.name}', data, mime=f'image/{fpath.suffix.lstrip(".")}')
                imported.append(entry)
            except Exception:
                pass
        if result.get('session_dir'):
            try:
                skaner_dev.cleanup_session(result['session_dir'])
            except Exception:
                pass
        _audit_log('skaner_scan_dialog_done', f'imported={len(imported)}')
        self._json({
            'success': True,
            'imported': [{'id': e['id'], 'oryg_nazwa': e['oryg_nazwa']} for e in imported],
            'first_upload_id': imported[0]['id'] if imported else None,
        })

    def _skaner_create_case(self, uid: str, body: bytes):
        if not skaner_mod:
            self._error(500, 'Moduł skaner niezaładowany'); return
        try:
            payload = json.loads(body or b'{}')
        except Exception as e:
            self._error(400, f'Invalid JSON: {e}'); return
        klient = (payload.get('klient') or '').strip()
        if not klient:
            self._error(400, 'Wymagane pole: klient (nazwa strony postępowania)'); return
        # audyt v2 #10: create_new_case ma własny read-modify-write vault.json —
        # pod VAULT_LOCK, inaczej współbieżny zapis nadpisze cały plik.
        try:
            with _VaultFileLock(fail_closed=True):
                r = skaner_mod.create_new_case(
                    uid,
                    klient=klient,
                    sygnatura=payload.get('sygnatura', ''),
                    rodzaj=payload.get('rodzaj', ''),
                    sad=payload.get('sad', ''),
                    vault_path=VAULT,
                    sprawy_dir=SPRAWY_DIR,
                )
        except VaultLockTimeout:
            self._error(503, 'VAULT_ZAJETY: vault blokowany przez inny zapis — spróbuj ponownie'); return
        _audit_log('skaner_create_case', f'{uid} klient={klient} success={r.get("success")}')
        if r.get('success'):
            self._json(r)
        else:
            self._error(400, r.get('error', 'create_case failed'))


def main():
    # Wymuszenie UTF-8 na stdout/stderr — polskie znaki + box drawing
    # nie działają w cp1250 (domyślny kodek polskiego Windows).
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass

    if not SPRAWY_DIR.exists():
        print(f'\n  ⚠ UWAGA: folder Sprawy procesowe nie istnieje:\n    {SPRAWY_DIR}\n')
        print(f'  Ustaw zmienną środowiskową DANACO_SPRAWY_DIR lub skopiuj plik obok folderu Sprawy procesowe.\n')

    append_list = ', '.join(sorted(APPEND_FIELDS.keys()))
    print(f"""
  ╔══════════════════════════════════════════════════════════╗
  ║   DANACO Hub — Mini-serwer lokalny                       ║
  ║   stdlib only · brak zewnętrznych zależności             ║
  ╚══════════════════════════════════════════════════════════╝

  Sprawy:   {SPRAWY_DIR}
  Vault:    {VAULT}
  HTML:     {HUB_HTML}
  Port:     {PORT}

  Otwórz w przeglądarce:
    http://localhost:{PORT}/

  Endpointy:
    GET  /                          → DanacoHub.html
    GET  /vault.json                → wszystkie sprawy
    GET  /api/health                → status
    GET  /api/case/{{id}}             → szczegóły sprawy
    POST /api/vault                 → zapis całego vault (z backup)
    POST /api/case/{{id}}             → shallow patch sprawy
    POST /api/case/{{id}}/merge       → DEEP MERGE patch sprawy (CRM, Claude import)
    POST /api/case/{{id}}/append/X    → dopisz wpis do tablicy X (zarzuty, finanse, kontakt...)
    POST /api/reindex               → przeindeksuj folder
    GET  /pliki/{{ścieżka}}           → pobierz plik PDF/DOCX z folderu Sprawy

  Pola tablicowe dla /append/:
    {append_list}

  Ctrl+C zatrzymuje serwer.
""")

    # ThreadingHTTPServer: każde żądanie we własnym wątku — długie operacje
    # (pipeline silnika, OCR, konwersja PDF) nie blokują pozostałych żądań UI.
    # Mutacje vaulta pozostają serializowane przez VAULT_LOCK (wątkowo i międzyprocesowo).
    server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n  Zatrzymano serwer.')
        server.server_close()


if __name__ == '__main__':
    main()
