# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Wspólna pamięć e-Administratora — ODCZYT oraz ZAPIS notatek.

To ta sama warstwa, z której korzysta e-Admin w Hubie: katalog
/danaco-server/danaco-projects/danaco-pilot/environments/production/data/eadmin-memory (notatki .md, jeden fakt = jeden plik, oraz
dziennik biegów). Rdzeń UTWARDZONY udostępnia listowanie, odczyt ORAZ
kontrolowany zapis notatek — dzięki temu e-Administrator pamięta niezależnie
od tego, skąd pracuje (Lynx, Mail, mobil).

Zapis jest:
  • ATOMOWY — zapis do pliku tymczasowego w tym samym katalogu, potem
    os.replace() (nigdy połowicznie zapisanej notatki, nawet przy awarii),
  • JEDEN FAKT = JEDEN PLIK .md — z nagłówkiem H1 i datą UTC,
  • WALIDOWANY — nazwa sprowadzana do samego basename, dozwolone znaki,
    wymuszone rozszerzenie .md, brak path traversal ani dowiązań na zewnątrz.

Zabezpieczenia (odczyt i zapis):
  • wszystkie ścieżki kanonizowane i sprawdzane, że leżą POD katalogiem
    pamięci (obrona przed „../" i dowiązaniami wyprowadzającymi na zewnątrz),
  • listujemy/czytamy wyłącznie zwykłe pliki .md / .txt / .jsonl,
  • pojedynczy odczyt limitowany rozmiarem, zapis limitowany rozmiarem treści.
"""
from __future__ import annotations

import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path

MAKS_ODCZYT_B = 512 * 1024   # pojedynczy plik notatki ≤ 512 KB w odpowiedzi
MAKS_ZAPIS_B = 512 * 1024    # pojedyncza zapisywana notatka ≤ 512 KB
DOZWOLONE_ROZSZERZENIA = ('.md', '.txt', '.jsonl')
# Nazwy notatek: litery/cyfry ASCII, myślnik, podkreślenie, kropka. Bez spacji,
# ukośników, znaków sterujących — żeby nazwa była bezpieczna i przenośna.
WZORZEC_NAZWY = re.compile(r'^[A-Za-z0-9._-]+$')
MAKS_DLUGOSC_NAZWY = 120


class Pamiec:
    """Czytnik katalogu pamięci (read-only)."""

    def __init__(self, katalog: str):
        self.katalog = Path(katalog)
        try:
            self._korzen = os.path.realpath(str(self.katalog))
        except (OSError, ValueError):
            self._korzen = str(self.katalog)

    def _bezpieczna(self, nazwa: str) -> Path | None:
        """Kanonizuje `nazwa` względem korzenia i sprawdza, że nie wyszła poza."""
        nazwa = str(nazwa or '').strip().lstrip('/')
        if not nazwa:
            return None
        kandydat = os.path.realpath(os.path.join(self._korzen, nazwa))
        if kandydat != self._korzen and not kandydat.startswith(
                self._korzen + os.sep):
            return None
        return Path(kandydat)

    def istnieje(self) -> bool:
        return self.katalog.is_dir()

    def lista(self) -> dict:
        """Zwraca listę notatek (nazwa, rozmiar, czas modyfikacji)."""
        if not self.katalog.is_dir():
            return {'katalog': str(self.katalog), 'istnieje': False,
                    'notatki': []}
        notatki = []
        try:
            for wpis in sorted(self.katalog.iterdir()):
                if not wpis.is_file():
                    continue
                if wpis.suffix.lower() not in DOZWOLONE_ROZSZERZENIA:
                    continue
                try:
                    stat = wpis.stat()
                except OSError:
                    continue
                notatki.append({
                    'nazwa': wpis.name,
                    'rozmiar_b': stat.st_size,
                    'zmieniony': int(stat.st_mtime)})
        except OSError:
            pass
        return {'katalog': str(self.katalog), 'istnieje': True,
                'liczba': len(notatki), 'notatki': notatki}

    def czytaj(self, nazwa: str) -> dict:
        """Zwraca treść pojedynczej notatki (obcinana do MAKS_ODCZYT_B)."""
        sciezka = self._bezpieczna(nazwa)
        if sciezka is None:
            return {'ok': False, 'blad': 'Nazwa poza katalogiem pamięci.'}
        if sciezka.suffix.lower() not in DOZWOLONE_ROZSZERZENIA:
            return {'ok': False, 'blad': 'Niedozwolony typ pliku.'}
        if not sciezka.is_file():
            return {'ok': False, 'blad': f'Brak notatki: {nazwa}'}
        try:
            dane = sciezka.read_bytes()[:MAKS_ODCZYT_B]
            tresc = dane.decode('utf-8', errors='replace')
        except OSError as blad:
            return {'ok': False, 'blad': f'Odczyt: {blad}'}
        return {'ok': True, 'nazwa': sciezka.name, 'tresc': tresc,
                'obciete': sciezka.stat().st_size > MAKS_ODCZYT_B}

    # ── ZAPIS (utwardzenie) ─────────────────────────────────────────────────
    @staticmethod
    def _znormalizuj_nazwe(nazwa: str) -> str | None:
        """Sprowadza nazwę do bezpiecznego basename `*.md` albo zwraca None.

        Odrzuca path traversal (bierzemy WYŁĄCZNIE os.path.basename), puste
        nazwy, znaki spoza białej listy i nazwy nadmiernie długie. Wymusza
        rozszerzenie `.md` (jeden fakt = jedna notatka markdown)."""
        nazwa = str(nazwa or '').strip()
        if not nazwa:
            return None
        # Odrzucamy jakąkolwiek część ścieżki — liczy się tylko sama nazwa pliku.
        nazwa = os.path.basename(nazwa)
        if not nazwa or nazwa in ('.', '..'):
            return None
        # Wymuszenie rozszerzenia .md.
        rdzen, rozsz = os.path.splitext(nazwa)
        if rozsz.lower() != '.md':
            rdzen = nazwa
        if not rdzen or not WZORZEC_NAZWY.match(rdzen):
            return None
        wynik = rdzen + '.md'
        if len(wynik) > MAKS_DLUGOSC_NAZWY:
            return None
        return wynik

    def zapisz(self, nazwa: str, tresc: str, *, tytul: str | None = None,
               autor: str | None = None, nadpisz: bool = False) -> dict:
        """Atomowo zapisuje jedną notatkę .md (nagłówek H1 + data UTC).

        Zwraca {'ok': True, 'nazwa': ...} albo {'ok': False, 'blad': ...}.
        Domyślnie NIE nadpisuje istniejącej notatki (nadpisz=True wymusza)."""
        bezpieczna = self._znormalizuj_nazwe(nazwa)
        if bezpieczna is None:
            return {'ok': False, 'blad': 'Niepoprawna nazwa notatki '
                    '(dozwolone: litery, cyfry, . _ -; rozszerzenie .md).'}
        if not self.katalog.is_dir():
            try:
                self.katalog.mkdir(parents=True, exist_ok=True)
            except OSError as blad:
                return {'ok': False, 'blad': f'Brak katalogu pamięci: {blad}'}
        # Ponowna kontrola przez kanonizację (obrona w głąb: gdyby katalog
        # pamięci sam był dowiązaniem albo zawierał dowiązanie o tej nazwie).
        cel = Path(os.path.join(self._korzen, bezpieczna))
        rzeczywisty = os.path.realpath(str(cel))
        if rzeczywisty != os.path.join(self._korzen, bezpieczna) and \
                not rzeczywisty.startswith(self._korzen + os.sep):
            return {'ok': False, 'blad': 'Nazwa poza katalogiem pamięci.'}
        tresc = str(tresc or '')
        if len(tresc.encode('utf-8')) > MAKS_ZAPIS_B:
            return {'ok': False, 'blad': f'Treść przekracza limit '
                    f'{MAKS_ZAPIS_B} B.'}
        if cel.exists() and not nadpisz:
            return {'ok': False, 'blad': f'Notatka już istnieje: {bezpieczna} '
                    f'(użyj nadpisz=true, aby zastąpić).'}
        dokument = self._zloz_dokument(bezpieczna, tresc, tytul, autor)
        try:
            self._zapisz_atomowo(cel, dokument)
        except OSError as blad:
            return {'ok': False, 'blad': f'Zapis: {blad}'}
        return {'ok': True, 'nazwa': bezpieczna,
                'rozmiar_b': len(dokument.encode('utf-8'))}

    @staticmethod
    def _zloz_dokument(nazwa: str, tresc: str, tytul: str | None,
                       autor: str | None) -> str:
        """Buduje treść notatki: nagłówek H1 + data UTC + (autor) + treść."""
        data = datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
        naglowek = (tytul or '').strip()
        # Jeśli treść już zaczyna się od własnego H1, nie dublujemy nagłówka.
        ma_wlasny_h1 = tresc.lstrip().startswith('# ')
        czesci: list[str] = []
        if not ma_wlasny_h1:
            if not naglowek:
                # Domyślny tytuł z nazwy pliku (bez .md, myślniki → spacje).
                naglowek = os.path.splitext(nazwa)[0].replace('-', ' ').strip()
            czesci.append(f'# {naglowek}')
        czesci.append(f'Data: {data}'
                      + (f' — zapis: {autor}' if autor else ''))
        czesci.append('')
        czesci.append(tresc.rstrip('\n'))
        return '\n'.join(czesci) + '\n'

    def _zapisz_atomowo(self, cel: Path, tresc: str) -> None:
        """Zapis atomowy: plik tymczasowy w tym samym katalogu + os.replace."""
        katalog = cel.parent
        uchwyt, tmp = tempfile.mkstemp(prefix='.tmp-notatka-', dir=str(katalog))
        try:
            with os.fdopen(uchwyt, 'w', encoding='utf-8') as f:
                f.write(tresc)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, str(cel))
            tmp = None
        finally:
            if tmp is not None:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass
