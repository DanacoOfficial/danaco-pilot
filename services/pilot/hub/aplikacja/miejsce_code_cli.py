# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Wiersz polecenia Claude z miejsc Code CLI (`danaco-code-cli command pilot/<miejsce>`).

Miejsca Hub (czat boczny, bieg i trwała sesja Danaco Pilota) są nakładkami: model, wysiłek, narzędzia, tryb uprawnień i źródła
ustawień wybiera aplikacja według żądania, a miejsce dokłada program z magazynu Code CLI, ustawienia do scalenia (aplikacja ma
pierwszeństwo), zmienne środowiska oraz opcjonalnie serwery MCP; instrukcję składa Hub. Gdy polecenia miejsca nie da się pobrać, bieg nie
startuje: aplikacja nie ma drugiej, zapasowej konfiguracji ani programu z `PATH`.
"""

import json
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

CODE_CLI = os.environ.get('DANACO_CODE_CLI', '/usr/local/sbin/danaco-code-cli')
# Launcher wspólnego kodu Code CLI: konfigurację podaje próba na sucho `--check <profil>`, proces startuje
# `launcher --profile <profil> -- …`; środowisko, ustawienia i poświadczenie bramy składa launcher, nie aplikacja.
NAZWA_LAUNCHERA = 'danaco-code-cli-launcher'
CZAS_POLECENIA_S = 20.0
MAKS_POWODU = 300
PREFIKS_BLEDU = 'danaco-code-cli: '
# Flagi, które nakładka może dołożyć do wywołania aplikacji (serwery MCP i wtyczka miejsca); resztę (model, narzędzia, tryb,
# źródła ustawień) wybiera aplikacja, a instrukcję składa Hub (tresc.zrodlo: aplikacja): druga flaga instrukcji w poleceniu
# zastąpiłaby instrukcję Hub.
FLAGI_NAKLADKI = ('--mcp-config', '--plugin-dir')
WZOR_MIEJSCA = re.compile(r'^[a-z0-9][a-z0-9-]{0,62}/[a-z0-9][a-z0-9-]{0,62}$')


class BladMiejsca(Exception):
    """Konfiguracja miejsca jest niedostępna albo niepoprawna; komunikat nie zawiera sekretów."""


@dataclass(frozen=True)
class PolecenieMiejsca:
    miejsce: str
    program: str
    argumenty: tuple
    zmienne: tuple
    plik_ustawien: str
    # Argumenty miejsca przed flagami nakładki: miejsce z `katalog_startowy: sesje` (danaco-config 3025c07f0, 17.10.2026)
    # ma program session-start, a silnik CLI jako pierwszy argument. Wywołanie składa się z programu, przedrostka
    # i dopiero reszty (`-p`, treść, flagi aplikacji, `argumenty`). `argumenty` zawierają same flagi nakładki.
    przedrostek: tuple = ()
    # Miejsce uruchamiane przez launcher wspólny: bez zmiennych i pliku ustawień miejsca, bez tokenu w środowisku.
    launcher: bool = False

    @property
    def program_cli(self) -> str:
        """Program CLI do wywołań bez sesji (`--version`, `--help`): silnik z przedrostka albo sam program."""
        if self.launcher:
            return self.program
        return self.przedrostek[-1] if self.przedrostek else self.program

    def zmienne_biegu(self) -> dict:
        """Zmienne miejsca bez pól do uzupełnienia przez uruchomienie (`<…>`)."""
        return {k: v for k, v in self.zmienne if not v.startswith('<')}

    def ustawienia(self) -> dict:
        """Ustawienia miejsca do scalenia pod ustawieniami aplikacji (`scal_ustawienia(miejsce.ustawienia(), ustawienia_aplikacji)`)."""
        if self.launcher:
            return {}
        try:
            dane = json.loads(Path(self.plik_ustawien).read_text(encoding='utf-8'))
        except (OSError, ValueError) as blad:
            raise BladMiejsca(f'ustawienia miejsca {self.miejsce} są nieczytelne ({type(blad).__name__})') from blad
        if not isinstance(dane, dict):
            raise BladMiejsca(f'ustawienia miejsca {self.miejsce} nie są obiektem JSON')
        return dane


def scal_ustawienia(podstawa: dict, nadrzedne: dict) -> dict:
    """Obiekty scalane rekurencyjnie, pozostałe wartości (także listy) zastępowane wartością `nadrzedne`."""
    wynik = dict(podstawa)
    for klucz, wartosc in nadrzedne.items():
        if isinstance(wartosc, dict) and isinstance(wynik.get(klucz), dict):
            wynik[klucz] = scal_ustawienia(wynik[klucz], wartosc)
        else:
            wynik[klucz] = wartosc
    return wynik


def _blad(miejsce: str, opis: str) -> BladMiejsca:
    return BladMiejsca(f'konfiguracja Code CLI miejsca {miejsce} jest niepoprawna: {opis}')


def _nieznane_flagi(argumenty: list) -> list:
    return sorted({a for a in argumenty if a.startswith('--') and a not in FLAGI_NAKLADKI})


def z_danych(dane, miejsce: str) -> PolecenieMiejsca:
    """Sprawdza wynik `danaco-code-cli command` miejsca-nakładki i zwraca go jako `PolecenieMiejsca`."""
    if not isinstance(dane, dict):
        raise _blad(miejsce, 'wynik nie jest obiektem JSON')
    program, argumenty, zmienne, ustawienia = dane.get('program'), dane.get('argumenty'), dane.get('zmienne'), dane.get('ustawienia')
    if dane.get('tryb') != 'nakladka':
        raise _blad(miejsce, 'miejsce nie jest nakładką (rodzaj sesja-wlasciciela-aplikacja)')
    if not isinstance(program, str) or not os.path.isabs(program):
        raise _blad(miejsce, 'brak bezwzględnej ścieżki programu')
    if not isinstance(argumenty, list) or not all(isinstance(a, str) for a in argumenty):
        raise _blad(miejsce, 'argumenty nie są listą tekstów')
    if not isinstance(zmienne, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in zmienne.items()):
        raise _blad(miejsce, 'zmienne nie są słownikiem tekstów')
    if not isinstance(ustawienia, str) or not os.path.isabs(ustawienia):
        raise _blad(miejsce, 'brak bezwzględnej ścieżki pliku ustawień')
    przedrostek = []
    for argument in argumenty:
        if argument.startswith('-'):
            break
        przedrostek.append(argument)
    argumenty = argumenty[len(przedrostek):]
    obce = _nieznane_flagi(argumenty)
    if obce:
        raise _blad(miejsce, f'argumenty {", ".join(obce)} wybiera aplikacja, nakładka ich nie dokłada')
    nieustawione = sorted(k for k, v in zmienne.items() if v.startswith('<'))
    if nieustawione:
        raise _blad(miejsce, f'zmienne bez wartości, których aplikacja nie ustawia: {", ".join(nieustawione)}')
    if not os.access(program, os.X_OK):
        raise BladMiejsca(f'program Claude Code miejsca {miejsce} ({program}) nie istnieje albo nie jest wykonywalny')
    for silnik in przedrostek:
        # Przed flagami stoją wyłącznie programy (silnik CLI dla programu session-start).
        if not os.path.isabs(silnik):
            raise _blad(miejsce, f'argument {silnik[:80]} przed flagami nie jest bezwzględną ścieżką programu')
        if not os.access(silnik, os.X_OK):
            raise BladMiejsca(f'silnik CLI miejsca {miejsce} ({silnik}) nie istnieje albo nie jest wykonywalny')
    return PolecenieMiejsca(miejsce, program, tuple(argumenty), tuple(sorted(zmienne.items())), ustawienia, tuple(przedrostek))


def _powod(tekst: str) -> str:
    wiersze = [w.strip() for w in tekst.splitlines() if w.strip()]
    return (wiersze[-1] if wiersze else 'brak opisu błędu').removeprefix(PREFIKS_BLEDU)[:MAKS_POWODU]


def z_proby_launchera(dane, miejsce: str, launcher: str) -> PolecenieMiejsca:
    """Wynik `launcher --check <profil>` jako `PolecenieMiejsca`: proces startuje `launcher --profile <profil> -- …`."""
    if not isinstance(dane, dict) or dane.get('result') != 'ok':
        raise _blad(miejsce, 'próba na sucho launchera nie zwróciła wyniku ok')
    if dane.get('profile') != miejsce:
        raise _blad(miejsce, f'próba na sucho dotyczy innego profilu ({dane.get("profile")!r})')
    if not isinstance(dane.get('account'), str) or not dane['account']:
        raise _blad(miejsce, 'próba na sucho nie podaje konta profilu')
    if not os.access(launcher, os.X_OK):
        raise BladMiejsca(f'launcher Danaco Code CLI ({launcher}) nie istnieje albo nie jest wykonywalny')
    return PolecenieMiejsca(miejsce, launcher, (), (), '', przedrostek=('--profile', miejsce, '--'), launcher=True)


def wczytaj(miejsce: str, code_cli: str = '', uruchom=subprocess.run) -> PolecenieMiejsca:
    """Pobiera wiersz polecenia miejsca; każdy problem kończy się `BladMiejsca`."""
    code_cli = code_cli or CODE_CLI
    if not WZOR_MIEJSCA.match(miejsce):
        raise _blad(miejsce, 'nazwa miejsca nie ma postaci projekt/miejsce')
    try:
        wynik = uruchom([code_cli, '--check' if os.path.basename(code_cli) == NAZWA_LAUNCHERA else 'command', miejsce], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                        stdin=subprocess.DEVNULL, timeout=CZAS_POLECENIA_S, check=False,
                        env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'LC_ALL': 'C.UTF-8'})
    except FileNotFoundError as blad:
        raise BladMiejsca(f'brak polecenia {code_cli}, z którego aplikacja bierze konfigurację Code CLI') from blad
    except subprocess.TimeoutExpired as blad:
        raise BladMiejsca(f'{code_cli} nie podało konfiguracji miejsca {miejsce} w ciągu {CZAS_POLECENIA_S:g} s') from blad
    except OSError as blad:
        raise BladMiejsca(f'nie udało się uruchomić {code_cli} ({blad.strerror})') from blad
    if wynik.returncode != 0:
        raise BladMiejsca(f'konfiguracja Code CLI miejsca {miejsce} jest niedostępna: '
                          + _powod(wynik.stderr.decode('utf-8', errors='replace')))
    try:
        dane = json.loads(wynik.stdout)
    except ValueError as blad:
        raise _blad(miejsce, 'wynik nie jest poprawnym JSON') from blad
    if os.path.basename(code_cli) == NAZWA_LAUNCHERA:
        return z_proby_launchera(dane, miejsce, code_cli)
    return z_danych(dane, miejsce)
