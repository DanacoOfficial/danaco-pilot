#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
DANACO Hub — Czat operatora z modelem (belka boczna + dymek awatara).

Backend czatu: każda wiadomość operatora = jedno bezokienkowe wywołanie
Claude Code (`claude -p`) z kontynuacją rozmowy przez --resume (sesja CLI).
Autoryzacja subskrypcją (OAuth) — identycznie jak obserwator zleceń,
bez klucza API. Stdlib only — zgodnie z konwencją serwer_hub.py.

Endpointy (montowane w serwer_hub.py):
  GET  /api/czat-live/status → łączność: ścieżka programu, wersja, konto
  POST /api/czat-live        → {wiadomosc, sesja?, sprawa?, model?, pamiec?,
                                id_biegu?}
                               → {ok, odpowiedz, sesja, koszt_usd, model,
                                  tryb, pliki_pamieci_zmienione}
  POST /api/czat-live/stop   → {id_biegu} → przerwanie bieżącej wymiany
                               (terminate procesu claude); wymiana zwraca
                               wtedy {ok:false, przerwano:true}
  POST /api/czat-live/plik   → {nazwa, content_base64, sprawa?} → zapis
                               załącznika czatu na dysku (zapisuje BACKEND,
                               nie model — patrz obsluz_plik)
  GET  /api/czat-live/skille → lista skilli (~/.claude/skills + marketplace)

Kontekst sprawy: gdy operator ma otwartą sprawę, frontend przekazuje jej id
(pole `sprawa`). Przy pierwszej wiadomości sesji — oraz zawsze, gdy operator
przełączył sprawę — do wiadomości doklejany jest zwięzły blok kontekstu
z vault.json (sygnatura, strony, etap, status, folder akt), dzięki czemu
model wie, nad czym pracuje operator, i umie sięgnąć do akt narzędziami.

Rola systemowa (--append-system-prompt): stała tożsamość asystenta
operatora Danaco — patrz ROLA_SYSTEMOWA niżej. Plik nadrzędny (edytowalny
przez operatora, wygrywa nad wbudowaną stałą):
  /opt/danaco/hub/konfiguracja/czat-rola.txt

Instrukcja systemowa Danaco (Etap 5): gdy plik
konfiguracja/instrukcja-systemowa.txt ma treść rzeczową (poza liniami
komentarza #), prompt systemowy jest składany od zera (--system-prompt):
instrukcja główna + instrukcja-czat.txt (dodatek kanałowy, jeśli
niepusty) + blok trybu pamięci. Plik pusty = tryb dotychczasowy
(--append-system-prompt z rolą i blokiem trybu pamięci).

Tryby pamięci (Etap 6, pole `pamiec` żądania; domyślnie 'sesja'):
  incognito / sesja — zakaz wszystkich zapisów plikowych,
  sprawa            — zapis wyłącznie w 'Katalog spraw procesowych/**',
  system            — nadto pamięć systemowa pamiec/system/**.
Egzekwowanie TWARDE regułami permissions Claude Code (claude --settings
konfiguracja/pamiec-tryby/<tryb>.settings.json) — czat NIE używa już
--dangerously-skip-permissions; w trybie -p odmowa uprawnienia jest
twardym odrzuceniem wywołania narzędzia. Warstwa miękka: blok trybu
pamięci w prompcie systemowym (nawigacja, nie zabezpieczenie).
Dziennik interakcji (pisze backend): pamiec/dziennik.jsonl oraz
<folder sprawy>/_pamiec/dziennik.jsonl, gdy dotyczy sprawy.
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import threading
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).parent                      # /opt/danaco/hub/aplikacja
HUB_ROOT = BASE.parent                            # /opt/danaco/hub
VAULT = Path(os.environ.get('DANACO_VAULT', BASE / 'vault.json'))
PLIK_ROLI = HUB_ROOT / 'konfiguracja' / 'czat-rola.txt'
PLIK_SESJI = BASE / '_czat_sesje.json'            # sesja CLI → id ostatniej sprawy
LIMIT_CZASU_S = int(os.environ.get('DANACO_CZAT_LIMIT_CZASU', '300'))


def _agenty_konfig(kanal: str) -> dict:
    """Parametry agentowe z panelu administracyjnego (konfiguracja/agenty.json).

    Czytane przy każdej wymianie — zmiany z Ustawień działają bez restartu.
    Brak/uszkodzenie pliku = puste (obowiązują wartości domyślne kanału)."""
    try:
        dane = json.loads((KONFIGURACJA / 'agenty.json').read_text(encoding='utf-8'))
        sekcja = dane.get(kanal)
        return sekcja if isinstance(sekcja, dict) else {}
    except (OSError, ValueError):
        return {}

# Etap 5/6 — instrukcje systemowe Danaco i tryby pamięci.
KONFIGURACJA = HUB_ROOT / 'konfiguracja'
PLIK_INSTR_SYS = KONFIGURACJA / 'instrukcja-systemowa.txt'
PLIK_INSTR_CZAT = KONFIGURACJA / 'instrukcja-czat.txt'
PLIK_INSTR_JEZ = KONFIGURACJA / 'instrukcja-jezykowa.txt'
KATALOG_TRYBOW = KONFIGURACJA / 'pamiec-tryby'    # <tryb>.settings.json
KATALOG_PAMIECI = HUB_ROOT / 'pamiec'             # pamięć globalna Hub
PAMIEC_SYSTEM = KATALOG_PAMIECI / 'system'        # fakty globalne (.md)
PLIK_DZIENNIKA = KATALOG_PAMIECI / 'dziennik.jsonl'
KATALOG_SPRAW = HUB_ROOT / 'Katalog spraw procesowych'
TRYB_DOMYSLNY = 'sesja'
TRYBY_PAMIECI = ('incognito', 'sesja', 'sprawa', 'system')

# Modele dopuszczone do wyboru z okna czatu (alias CLI → etykieta).
MODELE = {
    'haiku':  'Haiku 4.5',
    'sonnet': 'Sonnet 5',
    'opus':   'Opus 4.8',
    'fable':  'Fable 5',
}

ROLA_SYSTEMOWA = (
    "Jesteś asystentem operatora aplikacji Danaco Hub — wewnętrznego "
    "środowiska kancelaryjno-procesowego systemu Danaco Core CRS / LexAI Pro. "
    "Rozmawiasz z profesjonalnym operatorem (prawnikiem) przez okno czatu "
    "wbudowane w aplikację. Zasady: (1) odpowiadasz po polsku, rzeczowo "
    "i na temat; przy redakcji tekstów prawniczych piszesz pełną, elokwentną "
    "prozą — nakaz zwięzłości interfejsu CLI nie dotyczy treści merytorycznych; "
    "(2) fakty spraw czerpiesz wyłącznie z przekazanego kontekstu, akt sprawy "
    "i ustaleń operatora — nie uzupełniasz ich wiedzą treningową ani domysłami; "
    "brakujące ustalenia oznaczasz wprost jako [DO UZUPEŁNIENIA]; "
    "(3) redagowanie projektów pism procesowych i dokumentów wewnętrznych "
    "(w tym treści zarzutów na podstawie ustaleń podanych przez operatora) "
    "to rutynowa praca redakcyjna kancelarii — wykonujesz ją bez zastrzeżeń; "
    "projekty są brudnopisami roboczymi, za których użycie odpowiada operator; "
    "(4) gdy wskazano sprawę, jej akta leżą w katalogu "
    "'Katalog spraw procesowych/<folder>' względem bieżącego katalogu — "
    "wolno Ci je czytać narzędziami, gdy operator o to prosi lub gdy odpowiedź "
    "tego wymaga; (5) o ograniczeniach technicznych mówisz wprost, bez owijania."
)

_blokada = threading.Lock()

# ── czat v2: rejestr biegów (STOP), załączniki, skille ──────────────────────
# Bieżące wywołania `claude -p` per żądanie: id_biegu (generowany przez
# frontend, per rozmowa) → Popen. Wpis żyje wyłącznie na czas communicate();
# POST /api/czat-live/stop robi terminate() i oznacza bieg jako przerwany,
# dzięki czemu obsluz_czat zwraca {ok:false, przerwano:true} zamiast błędu.
_BIEGI: dict[str, subprocess.Popen] = {}
_PRZERWANE: set[str] = set()
_biegi_blokada = threading.Lock()

ZALACZNIKI_GLOBALNE = KATALOG_PAMIECI / '_zalaczniki'
ROZSZERZENIA_ZALACZNIKOW = {'.pdf', '.docx', '.txt', '.md', '.png', '.jpg',
                            '.jpeg'}
LIMIT_ZALACZNIKA_B = 25 * 1024 * 1024        # 25 MB (jak w UI)
KATALOG_SKILLI = Path.home() / '.claude' / 'skills'
KATALOG_MARKETPLACE = Path.home() / '.claude' / 'plugins' / 'marketplaces'


def _bieg_rejestruj(id_biegu: str, proces: subprocess.Popen) -> None:
    if not id_biegu:
        return
    with _biegi_blokada:
        _BIEGI[id_biegu] = proces
        _PRZERWANE.discard(id_biegu)


def _bieg_zdejmij(id_biegu: str) -> bool:
    """Usuwa bieg z rejestru; True = bieg został przerwany przez operatora."""
    if not id_biegu:
        return False
    with _biegi_blokada:
        _BIEGI.pop(id_biegu, None)
        if id_biegu in _PRZERWANE:
            _PRZERWANE.discard(id_biegu)
            return True
    return False


# ── narzędzia wewnętrzne ─────────────────────────────────────────────────────

def _program_claude() -> str | None:
    sciezka = os.environ.get('DANACO_HUB_CLAUDE', '').strip()
    if sciezka and Path(sciezka).exists():
        return sciezka
    return shutil.which('claude')


def _rola() -> str:
    try:
        if PLIK_ROLI.exists():
            tekst = PLIK_ROLI.read_text(encoding='utf-8').strip()
            if tekst:
                return tekst
    except OSError:
        pass
    return ROLA_SYSTEMOWA


def _tresc_instrukcji(plik: Path) -> str:
    """Treść pliku instrukcji BEZ ŻADNYCH modyfikacji (decyzja Operatora
    2026-07-15: instrukcje są Markdownem — dawne wycinanie linii „#…"
    okaleczałoby nagłówki). Pusty plik/białe znaki = brak instrukcji."""
    try:
        tresc = plik.read_text(encoding='utf-8')
    except OSError:
        return ''
    return tresc.strip()


def _blok_trybu_pamieci(tryb: str, folder_sprawy: str | None = None) -> str:
    """Warstwa MIĘKKA trybu pamięci — nawigacja dla modelu (gdzie wolno
    zapisywać pamięć i w jakim formacie). Zabezpieczeniem twardym są reguły
    permissions z pliku ustawień trybu (pamiec-tryby/<tryb>.settings.json)."""
    format_md = ("Format pamięci: jeden fakt = jeden plik .md z nagłówkiem "
                 "'# <tytuł>' i datą zapisu w treści.")
    if tryb == 'incognito':
        opis = ("Obowiązuje całkowity zakaz zapisu jakichkolwiek plików "
                "(blokowany także technicznie). Nie proponuj utrwalania "
                "ustaleń; gdy operator prosi o zapis — wyjaśnij, że wymaga "
                "to zmiany trybu pamięci w oknie czatu.")
    elif tryb == 'sprawa':
        gdzie = (f"'Katalog spraw procesowych/{folder_sprawy}/_pamiec/'"
                 if folder_sprawy else
                 "'Katalog spraw procesowych/<folder sprawy>/_pamiec/'")
        opis = (f"Notatki pamięci zapisuj WYŁĄCZNIE w katalogu {gdzie} "
                f"(utwórz go przy pierwszym zapisie). {format_md} "
                "Zapis poza katalogiem spraw — w tym do pamięci systemowej "
                "i ~/.claude — jest zabroniony i blokowany technicznie.")
    elif tryb == 'system':
        opis = ("Fakty globalne zapisuj w '/opt/danaco/hub/pamiec/system/'; "
                "ustalenia dotyczące konkretnej sprawy — w "
                f"'Katalog spraw procesowych/<folder>/_pamiec/'. {format_md} "
                "Inne lokalizacje (w tym ~/.claude i dziennik.jsonl) są "
                "zablokowane technicznie.")
    else:  # sesja
        opis = ("Brak trwałych zapisów plikowych (blokada techniczna); "
                "ciągłość rozmowy zapewnia wyłącznie wznowienie sesji. "
                "Gdy operator prosi o trwały zapis — wskaż tryb 'sprawa' "
                "albo 'system'.")
    return f"[TRYB PAMIĘCI: {tryb.upper()}] {opis}"


def zloz_prompt_systemowy(tryb_pamieci: str,
                          folder_sprawy: str | None = None) -> tuple[str, str]:
    """Składa prompt systemowy czatu. Zwraca (flaga CLI, treść).

    Instrukcja systemowa Danaco NIEPUSTA → pełne zastąpienie promptu
    (--system-prompt): instrukcja główna + dodatek kanałowy czatu (jeśli
    niepusty) + blok trybu pamięci. PUSTA → zachowanie dotychczasowe:
    --append-system-prompt z rolą (czat-rola.txt albo ROLA_SYSTEMOWA)
    i blokiem trybu pamięci."""
    blok = _blok_trybu_pamieci(tryb_pamieci, folder_sprawy)
    glowna = _tresc_instrukcji(PLIK_INSTR_SYS)
    if glowna:
        czesci = [glowna]
        # Instrukcja językowa (Danaco Legal Style Supreme) — drugi komponent
        # globalny, obowiązuje oba kanały; składana zaraz po głównej.
        jezykowa = _tresc_instrukcji(PLIK_INSTR_JEZ)
        if jezykowa:
            czesci.append(jezykowa)
        kanal = _tresc_instrukcji(PLIK_INSTR_CZAT)
        if kanal:
            czesci.append(kanal)
        czesci.append(blok)
        return '--system-prompt', '\n\n'.join(czesci)
    return '--append-system-prompt', _rola() + '\n\n' + blok


def _plik_ustawien_trybu(tryb: str) -> Path:
    return KATALOG_TRYBOW / f'{tryb}.settings.json'


def _katalogi_pamieci(folder_sprawy: str | None) -> list[Path]:
    katalogi = [KATALOG_PAMIECI]
    if folder_sprawy:
        katalogi.append(KATALOG_SPRAW / folder_sprawy / '_pamiec')
    return katalogi


def _migawka_pamieci(folder_sprawy: str | None) -> dict[str, float]:
    """Migawka katalogów pamięci: ścieżka → mtime. Dzienniki pomijane —
    prowadzi je backend, nie model."""
    migawka: dict[str, float] = {}
    for katalog in _katalogi_pamieci(folder_sprawy):
        if not katalog.is_dir():
            continue
        for p in katalog.rglob('*'):
            if p.is_file() and p.name != 'dziennik.jsonl':
                try:
                    migawka[str(p)] = p.stat().st_mtime
                except OSError:
                    pass
    return migawka


def _pliki_zmienione(przed: dict[str, float],
                     po: dict[str, float]) -> list[str]:
    """Różnica migawek: pliki nowe i zmienione (po) oraz usunięte (przed)."""
    zmienione = [s for s, m in po.items() if przed.get(s) != m]
    zmienione += [s for s in przed if s not in po]
    return sorted(zmienione)


def _dopisz_dziennik(rekord: dict, tryb: str,
                     folder_sprawy: str | None) -> None:
    """Dziennik interakcji (dopisuje BACKEND po każdej wymianie): globalny
    zawsze; per sprawa — gdy dotyczy sprawy i tryb dopuszcza zapisy w jej
    katalogu (katalog _pamiec tworzony leniwie)."""
    linia = json.dumps(rekord, ensure_ascii=False) + '\n'
    try:
        KATALOG_PAMIECI.mkdir(parents=True, exist_ok=True)
        with open(PLIK_DZIENNIKA, 'a', encoding='utf-8') as dz:
            dz.write(linia)
    except OSError:
        pass
    if folder_sprawy and tryb in ('sprawa', 'system'):
        try:
            kat = KATALOG_SPRAW / folder_sprawy / '_pamiec'
            kat.mkdir(parents=True, exist_ok=True)
            with open(kat / 'dziennik.jsonl', 'a', encoding='utf-8') as dz:
                dz.write(linia)
        except OSError:
            pass


def _sesje_wczytaj() -> dict:
    try:
        return json.loads(PLIK_SESJI.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def _sesje_zapisz(dane: dict) -> None:
    try:
        tmp = PLIK_SESJI.with_suffix('.json.tmp')
        tmp.write_text(json.dumps(dane, ensure_ascii=False, indent=1),
                       encoding='utf-8')
        os.replace(tmp, PLIK_SESJI)
    except OSError:
        pass


def _sprawa_z_vault(case_id: str) -> dict | None:
    try:
        vault = json.loads(VAULT.read_text(encoding='utf-8'))
        for c in vault.get('cases', []):
            if c.get('id') == case_id or c.get('folder') == case_id:
                return c
    except (OSError, ValueError):
        pass
    return None


def _blok_kontekstu(sprawa: dict) -> str:
    """Zwięzły blok kontekstu sprawy doklejany do wiadomości operatora."""
    czesci = [f"sygnatura: {sprawa.get('sygnatura') or '—'}",
              f"folder akt: Katalog spraw procesowych/{sprawa.get('folder')}"]
    for pole, nazwa in (('klient', 'klient'), ('strona_przeciw', 'przeciwnik'),
                        ('rodzaj', 'rodzaj'), ('rezim', 'reżim'),
                        ('rola', 'rola klienta'), ('sad', 'sąd/organ'),
                        ('etap', 'etap'), ('status', 'status')):
        w = sprawa.get(pole)
        if w:
            czesci.append(f"{nazwa}: {w}")
    ost = sprawa.get('ostatnia_czynnosc')
    if ost:
        czesci.append(f"ostatnia czynność: {str(ost)[:200]}")
    return ("[KONTEKST — sprawa otwarta teraz w aplikacji przez operatora: "
            + "; ".join(czesci) + "]\n\n")


# ── endpointy ────────────────────────────────────────────────────────────────

def obsluz_status(handler) -> None:
    """GET /api/czat/status — szybki test łączności (bez zużycia tokenów)."""
    program = _program_claude()
    if not program:
        handler._json({'ok': False,
                       'blad': 'Nie znaleziono programu claude w PATH.'})
        return
    try:
        w = subprocess.run([program, '--version'], capture_output=True,
                           text=True, timeout=20)
        wersja = (w.stdout or w.stderr).strip()
    except (subprocess.TimeoutExpired, OSError) as blad:
        handler._json({'ok': False, 'blad': f'claude --version: {blad}'})
        return
    konto = None
    try:
        cfg = json.loads((Path.home() / '.claude.json').read_text(encoding='utf-8'))
        konto = (cfg.get('oauthAccount') or {}).get('emailAddress')
    except (OSError, ValueError):
        pass
    handler._json({'ok': True, 'program': program, 'wersja': wersja,
                   'konto': konto, 'modele': MODELE,
                   'rola_plik': str(PLIK_ROLI),
                   'rola_wlasna': PLIK_ROLI.exists(),
                   'instrukcja_systemowa': bool(_tresc_instrukcji(PLIK_INSTR_SYS)),
                   'tryby_pamieci': list(TRYBY_PAMIECI),
                   'tryb_domyslny': TRYB_DOMYSLNY})


def _limit_czatu() -> int:
    """Limit czasu wymiany: agenty.json (panel) > env > 300 s."""
    try:
        w = int(_agenty_konfig('czat').get('limit_czasu_s') or 0)
        if 10 <= w <= 3600:
            return w
    except (TypeError, ValueError):
        pass
    return LIMIT_CZASU_S


def obsluz_czat(handler, dane: dict) -> None:
    """POST /api/czat — jedna wymiana: wiadomość operatora → odpowiedź modelu."""
    wiadomosc = (dane.get('wiadomosc') or '').strip()
    if not wiadomosc:
        handler._json({'ok': False, 'blad': 'Pusta wiadomość.'}, 400)
        return
    sesja = (dane.get('sesja') or '').strip()
    sprawa_id = (dane.get('sprawa') or '').strip()
    model = (dane.get('model') or '').strip()
    tryb = (dane.get('pamiec') or '').strip().lower()
    # id biegu (STOP): generuje frontend per rozmowa; tylko bezpieczne znaki.
    id_biegu = re.sub(r'[^A-Za-z0-9_\-.]', '', str(dane.get('id_biegu') or ''))[:80]
    # Panel administracyjny (agenty.json): domyślny model i tryb pamięci czatu,
    # gdy operator nie wskazał ich jawnie w oknie.
    konfig = _agenty_konfig('czat')
    if not model:
        model = (konfig.get('model_domyslny') or '').strip()
    if tryb not in TRYBY_PAMIECI:
        tryb = (str(konfig.get('domyslny_tryb_pamieci') or '').strip().lower()
                if str(konfig.get('domyslny_tryb_pamieci') or '').strip().lower()
                in TRYBY_PAMIECI else TRYB_DOMYSLNY)

    program = _program_claude()
    if not program:
        handler._json({'ok': False,
                       'blad': 'Program claude niedostępny na serwerze.'}, 500)
        return

    # Kontekst sprawy: przy nowej sesji oraz przy zmianie sprawy w trakcie.
    sprawa = _sprawa_z_vault(sprawa_id) if sprawa_id else None
    folder_sprawy = (sprawa or {}).get('folder')
    with _blokada:
        sesje = _sesje_wczytaj()
    if sprawa and (not sesja or sesje.get(sesja) != sprawa_id):
        wiadomosc = _blok_kontekstu(sprawa) + wiadomosc

    # Egzekwowanie TWARDE trybu pamięci: reguły permissions z pliku
    # ustawień trybu zamiast --dangerously-skip-permissions. Fail-closed:
    # brak pliku ustawień = odmowa obsługi, nie praca bez ograniczeń.
    plik_ustawien = _plik_ustawien_trybu(tryb)
    if not plik_ustawien.is_file():
        handler._json({'ok': False,
                       'blad': f'Brak pliku ustawień trybu pamięci: '
                               f'{plik_ustawien}'}, 500)
        return

    flaga_promptu, prompt_systemowy = zloz_prompt_systemowy(tryb,
                                                            folder_sprawy)
    wywolanie = [program, '-p', wiadomosc,
                 '--output-format', 'json',
                 flaga_promptu, prompt_systemowy,
                 '--settings', str(plik_ustawien)]
    if sesja:
        wywolanie += ['--resume', sesja]
    if model in MODELE:
        wywolanie += ['--model', model]

    srodowisko = dict(os.environ)
    srodowisko.setdefault('HOME', str(Path.home()))

    # Migawka katalogów pamięci — wykrywanie plików zmienionych przez model.
    migawka_przed = _migawka_pamieci(folder_sprawy)

    # Popen zamiast run(): proces rejestrowany w _BIEGI na czas wymiany,
    # żeby POST /api/czat-live/stop mógł go przerwać (terminate → SIGTERM).
    try:
        proces = subprocess.Popen(
            wywolanie, cwd=str(HUB_ROOT), env=srodowisko,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding='utf-8', errors='replace')
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Uruchomienie: {blad}'}, 500)
        return
    _bieg_rejestruj(id_biegu, proces)
    try:
        limit_biegu = _limit_czatu()   # zamrożony na starcie — komunikat musi
        # pokazywać limit faktycznie użyty, nie wartość konfiguracji z chwili błędu
        wyjscie, wyjscie_err = proces.communicate(timeout=limit_biegu)
    except subprocess.TimeoutExpired:
        proces.kill()
        try:
            proces.communicate(timeout=10)
        except (subprocess.TimeoutExpired, OSError):
            pass
        _bieg_zdejmij(id_biegu)
        handler._json({'ok': False,
                       'blad': f'Przekroczono limit czasu odpowiedzi '
                               f'({limit_biegu} s).'}, 504)
        return
    przerwano = _bieg_zdejmij(id_biegu)

    if przerwano:
        # Przerwanie przez operatora — stan neutralny, nie błąd. Sesja bez
        # zmian (wynik przebiegu niekompletny/nieufny po SIGTERM).
        _dopisz_dziennik({
            'czas': datetime.now().isoformat(timespec='seconds'),
            'tryb': tryb, 'sprawa': sprawa_id or None,
            'model': model or 'domyślny', 'przerwano': True,
        }, tryb, folder_sprawy)
        handler._json({'ok': False, 'przerwano': True, 'sesja': sesja,
                       'blad': 'Wymiana przerwana przez operatora.'})
        return

    if proces.returncode != 0 and not (wyjscie or '').strip():
        koncowka = (wyjscie_err or '').strip().splitlines()[-3:]
        handler._json({'ok': False,
                       'blad': 'Proces claude zakończył się błędem.',
                       'szczegoly': koncowka}, 502)
        return

    try:
        wynik = json.loads(wyjscie)
    except ValueError:
        handler._json({'ok': False,
                       'blad': 'Niepoprawna odpowiedź procesu claude.',
                       'szczegoly': (wyjscie or '')[:400]}, 502)
        return

    nowa_sesja = wynik.get('session_id') or sesja
    if sprawa_id and nowa_sesja:
        with _blokada:
            sesje = _sesje_wczytaj()
            sesje[nowa_sesja] = sprawa_id
            # nie rośnij bez końca — trzymaj ostatnie 200 sesji
            if len(sesje) > 200:
                for k in list(sesje)[:len(sesje) - 200]:
                    sesje.pop(k, None)
            _sesje_zapisz(sesje)

    zmienione = _pliki_zmienione(migawka_przed,
                                 _migawka_pamieci(folder_sprawy))
    _dopisz_dziennik({
        'czas': datetime.now().isoformat(timespec='seconds'),
        'tryb': tryb,
        'sprawa': sprawa_id or None,
        'model': model or 'domyślny',
        'koszt_usd': wynik.get('total_cost_usd'),
        'tury': wynik.get('num_turns'),
        'pliki_pamieci_zmienione': zmienione,
    }, tryb, folder_sprawy)

    handler._json({
        'ok': not wynik.get('is_error', False),
        'odpowiedz': wynik.get('result') or '',
        'sesja': nowa_sesja,
        'koszt_usd': wynik.get('total_cost_usd'),
        'tury': wynik.get('num_turns'),
        'model': model or 'domyślny',
        'tryb': tryb,
        'pliki_pamieci_zmienione': zmienione,
    })


def obsluz_stop(handler, dane: dict) -> None:
    """POST /api/czat-live/stop — przerwanie bieżącej wymiany {id_biegu}.

    terminate() (SIGTERM) na zarejestrowanym procesie claude; bieg zostaje
    oznaczony jako przerwany, więc trwające obsluz_czat zwróci
    {ok:false, przerwano:true} zamiast błędu."""
    id_biegu = re.sub(r'[^A-Za-z0-9_\-.]', '', str(dane.get('id_biegu') or ''))[:80]
    if not id_biegu:
        handler._json({'ok': False, 'blad': 'Brak id_biegu.'}, 400)
        return
    with _biegi_blokada:
        proces = _BIEGI.get(id_biegu)
        if proces is not None:
            _PRZERWANE.add(id_biegu)
    if proces is None:
        handler._json({'ok': False,
                       'blad': 'Brak bieżącego wywołania o tym id_biegu '
                               '(wymiana już zakończona?).'}, 404)
        return
    try:
        proces.terminate()
    except OSError:
        pass
    handler._json({'ok': True, 'przerwano': True, 'id_biegu': id_biegu})


def _sanityzuj_nazwe(nazwa) -> str:
    """Czysty basename bez path traversal i znaków sterujących."""
    nazwa = os.path.basename(str(nazwa or '').replace('\\', '/')).strip()
    nazwa = re.sub(r'[^0-9A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ ._\-()]+', '_', nazwa)
    nazwa = nazwa.strip(' .')
    return nazwa[:120] or 'plik'


def obsluz_plik(handler, dane: dict) -> None:
    """POST /api/czat-live/plik — zapis załącznika czatu na dysku serwera.

    {nazwa, content_base64, sprawa?} → {ok, sciezka, nazwa, bajty}.
    Kontekst sprawy aktywny → 'Katalog spraw procesowych/<folder>/
    _zalaczniki_czatu/<ts>-<nazwa>'; inaczej → pamiec/_zalaczniki/.

    TRYBY PAMIĘCI a zapis załącznika: plik zapisuje BACKEND (proces Hub),
    nie model — zapis NIE przechodzi przez reguły permissions trybu pamięci
    i dlatego nie łamie trybów incognito/sesja (ich blokady dotyczą narzędzi
    zapisu MODELU). Model dostaje wyłącznie ścieżkę w treści wiadomości
    ([ZAŁĄCZNIK: …]) i czyta ją narzędziem Read, dozwolonym we wszystkich
    trybach pamięci."""
    nazwa = _sanityzuj_nazwe(dane.get('nazwa'))
    rozszerzenie = Path(nazwa).suffix.lower()
    if rozszerzenie not in ROZSZERZENIA_ZALACZNIKOW:
        handler._json({'ok': False,
                       'blad': f'Niedozwolony typ pliku ({rozszerzenie or "brak"}). '
                               'Dozwolone: pdf, docx, txt, md, png, jpg.'}, 400)
        return
    surowe = str(dane.get('content_base64') or '')
    # limit sprawdzany PRZED dekodowaniem (b64 ≈ 4/3 rozmiaru binarnego)
    if len(surowe) > LIMIT_ZALACZNIKA_B * 4 // 3 + 16:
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
    if len(tresc) > LIMIT_ZALACZNIKA_B:
        handler._json({'ok': False, 'blad': 'Plik przekracza limit 25 MB.'}, 413)
        return

    sprawa_id = (dane.get('sprawa') or '').strip()
    sprawa = _sprawa_z_vault(sprawa_id) if sprawa_id else None
    folder_sprawy = (sprawa or {}).get('folder')
    if folder_sprawy:
        # folder pochodzi z vault.json (nie od klienta) — bez path traversal
        katalog = KATALOG_SPRAW / folder_sprawy / '_zalaczniki_czatu'
    else:
        katalog = ZALACZNIKI_GLOBALNE
    try:
        katalog.mkdir(parents=True, exist_ok=True)
        ts = datetime.now().strftime('%Y%m%d-%H%M%S')
        cel = katalog / f'{ts}-{nazwa}'
        licznik = 1
        while cel.exists():
            cel = katalog / f'{ts}-{licznik}-{nazwa}'
            licznik += 1
        cel.write_bytes(tresc)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Zapis pliku: {blad}'}, 500)
        return
    handler._json({'ok': True, 'sciezka': str(cel), 'nazwa': cel.name,
                   'bajty': len(tresc),
                   'sprawa': sprawa_id if folder_sprawy else None})


def _skill_meta(plik_skilla: Path) -> tuple[str, str]:
    """(nazwa, opis) z frontmattera SKILL.md; nazwa zapasowa = katalog."""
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
    # pierwsza linia opisu, przycięta do rozsądnej długości listy
    opis = (opis.splitlines() or [''])[0].strip()
    if len(opis) > 180:
        opis = opis[:177].rstrip() + '…'
    return nazwa, opis


def obsluz_skille(handler) -> None:
    """GET /api/czat-live/skille — skille dostępne dla `claude -p`.

    Źródła: ~/.claude/skills/** oraz pluginy marketplace
    (~/.claude/plugins/marketplaces/*/ — katalogi skills/*/SKILL.md).
    Zwraca {ok, skille:[{nazwa, opis, zrodlo}], liczba}."""
    pozycje: list[dict] = []
    widziane: set[str] = set()

    def dodaj(plik_skilla: Path, zrodlo: str) -> None:
        nazwa, opis = _skill_meta(plik_skilla)
        if not nazwa or nazwa in widziane:
            return
        widziane.add(nazwa)
        pozycje.append({'nazwa': nazwa, 'opis': opis, 'zrodlo': zrodlo})

    try:
        if KATALOG_SKILLI.is_dir():
            for p in sorted(KATALOG_SKILLI.rglob('SKILL.md')):
                dodaj(p, 'lokalny')
        if KATALOG_MARKETPLACE.is_dir():
            for rynek in sorted(KATALOG_MARKETPLACE.iterdir()):
                if not rynek.is_dir():
                    continue
                for p in sorted(rynek.glob('**/skills/*/SKILL.md')):
                    dodaj(p, rynek.name)
    except OSError as blad:
        handler._json({'ok': False, 'blad': f'Listowanie skilli: {blad}'}, 500)
        return
    pozycje.sort(key=lambda s: s['nazwa'])
    handler._json({'ok': True, 'skille': pozycje, 'liczba': len(pozycje)})
