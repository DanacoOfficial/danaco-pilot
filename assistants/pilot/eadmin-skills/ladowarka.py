# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Ładowarka biblioteki kompetencji e-Administratora Danaco.

Wykrywa moduły kompetencji („skille") w katalogu biblioteki i udostępnia je
rdzeniowi `danaco-eadmin-core` na trzy sposoby:

  1. jako KONTEKST do promptu systemowego (skrót katalogu kompetencji, aby
     model WIEDZIAŁ, jakie ma zdolności i po jakich wyzwalaczach je wywołać),
  2. jako listę pełnych INSTRUKCJI, które można doładować do kontekstu, gdy
     polecenie użytkownika pasuje do wyzwalaczy danej kompetencji (lazy-load),
  3. jako opisy NARZĘDZI (schemat wejścia), gdyby rdzeń chciał wystawić
     kompetencje modelowi w formie osobnych „tools".

Zasady Danaco realizowane przez samą ładowarkę:
  • DIAGNOZA PRZED ZMIANĄ — nic nie zapisuje ani nie wykonuje; to warstwa
    wyłącznie odczytu. Skrypty kompetencji NIE są uruchamiane przez ładowarkę.
  • WALIDACJA — każdy manifest.json musi się parsować i wskazywać istniejący
    plik instrukcji; błędne moduły są pomijane (z komunikatem), nie wywracają
    całej biblioteki.
  • STDLIB ONLY — zero zależności zewnętrznych (spójnie z rdzeniem i Hubem).
  • BEZPIECZEŃSTWO ŚCIEŻEK — ścieżki instrukcji/skryptów są kanonizowane i
    pilnowane, by nie wyszły poza katalog danej kompetencji.

Uruchomienie samodzielne (diagnostyka):
    python3 ladowarka.py --waliduj      # raport walidacji (kod wyjścia 0/1)
    python3 ladowarka.py --lista        # lista kompetencji z opisem
    python3 ladowarka.py --kontekst     # blok kontekstu do promptu systemowego
    python3 ladowarka.py --dopasuj "napisz wezwanie do zapłaty"
    python3 ladowarka.py --indeks       # zapisz/odśwież katalog-kompetencji.json
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

# Katalog biblioteki: domyślnie ten, w którym leży ładowarka; nadpisywalny
# zmienną środowiskową DANACO_EADMIN_SKILLE (analogicznie do DANACO_EADMIN_MEMORY
# w rdzeniu).
KATALOG_DOMYSLNY = os.environ.get(
    'DANACO_EADMIN_SKILLE', str(Path(__file__).resolve().parent))

MAKS_INSTRUKCJA_B = 256 * 1024  # pojedyncza instrukcja doładowywana ≤ 256 KB
NAZWA_MANIFESTU = 'manifest.json'
# Uprawnienia z manifestu mapowane na znane narzędzia rdzenia/Claude Code.
ZNANE_NARZEDZIA = {
    'Read', 'Write', 'Edit', 'Grep', 'Glob', 'Bash', 'WebFetch', 'WebSearch',
    'Task', 'TodoWrite',
}


class BladManifestu(Exception):
    """Manifest nie przeszedł walidacji (parsowanie/struktura/instrukcja)."""


class Kompetencja:
    """Pojedynczy moduł kompetencji wczytany z katalogu z manifestem."""

    def __init__(self, katalog: Path, manifest: dict):
        self.katalog = katalog
        self.manifest = manifest
        self.nazwa = manifest['nazwa']
        self.tytul = manifest.get('tytul', self.nazwa)
        self.wersja = str(manifest.get('wersja', '0'))
        self.opis = manifest.get('opis', '')
        wyzw = manifest.get('wyzwalacze', {}) or {}
        self.slowa_kluczowe = [str(s).lower() for s in wyzw.get('slowa_kluczowe', [])]
        self.wzorce = [str(w) for w in wyzw.get('wzorce', [])]
        self.uprawnienia = manifest.get('uprawnienia', {}) or {}
        self.plik_instrukcji = manifest.get('instrukcja', 'instrukcja.md')
        self.skrypty = manifest.get('skrypty', []) or []

    # ── bezpieczne ścieżki wewnątrz katalogu kompetencji ───────────────────
    def _bezpieczna(self, nazwa: str) -> Path | None:
        korzen = os.path.realpath(str(self.katalog))
        kandydat = os.path.realpath(os.path.join(korzen, str(nazwa)))
        if kandydat != korzen and not kandydat.startswith(korzen + os.sep):
            return None
        return Path(kandydat)

    def sciezka_instrukcji(self) -> Path | None:
        return self._bezpieczna(self.plik_instrukcji)

    def wczytaj_instrukcje(self) -> str:
        """Zwraca treść instrukcji (obcinaną do MAKS_INSTRUKCJA_B)."""
        sciezka = self.sciezka_instrukcji()
        if sciezka is None or not sciezka.is_file():
            return ''
        dane = sciezka.read_bytes()[:MAKS_INSTRUKCJA_B]
        return dane.decode('utf-8', errors='replace')

    # ── dopasowanie do polecenia użytkownika ───────────────────────────────
    def dopasuj(self, tekst: str) -> float:
        """Wynik dopasowania [0..1] wg liczby trafionych wyzwalaczy.

        Funkcja SATURUJĄCA (1 - 0.6^trafienia): każde trafienie realnie podnosi
        wynik, a moduł z bogatą listą słów kluczowych nie jest za to karany
        (inaczej niż przy dzieleniu przez liczbę wszystkich wyzwalaczy).
        Orientacyjnie: 1 trafienie ≈ 0.40, 2 ≈ 0.64, 3 ≈ 0.78.
        """
        if not tekst:
            return 0.0
        t = tekst.lower()
        trafienia = 0
        if not self.slowa_kluczowe and not self.wzorce:
            return 0.0
        for slowo in self.slowa_kluczowe:
            if slowo and slowo in t:
                trafienia += 1
        for wzor in self.wzorce:
            try:
                if re.search(wzor, tekst, re.IGNORECASE):
                    trafienia += 1
            except re.error:
                continue
        if trafienia == 0:
            return 0.0
        return round(1.0 - 0.6 ** trafienia, 3)

    # ── reprezentacje dla rdzenia ──────────────────────────────────────────
    def narzedzia_dozwolone(self) -> list:
        surowe = self.uprawnienia.get('narzedzia', []) or []
        return [n for n in surowe if n in ZNANE_NARZEDZIA]

    def jako_wpis_katalogu(self) -> dict:
        return {
            'nazwa': self.nazwa,
            'tytul': self.tytul,
            'wersja': self.wersja,
            'opis': self.opis,
            'katalog': self.katalog.name,
            'instrukcja': self.plik_instrukcji,
            'wyzwalacze': {
                'slowa_kluczowe': self.slowa_kluczowe,
                'wzorce': self.wzorce,
            },
            'uprawnienia': self.uprawnienia,
            'skrypty': self.skrypty,
        }

    def jako_narzedzie(self) -> dict:
        """Opis w stylu definicji narzędzia (name/description/input_schema)."""
        return {
            'name': f'kompetencja_{self.nazwa.replace("-", "_")}',
            'description': (f'{self.tytul}. {self.opis} '
                            f'Wywołaj, aby doładować pełną instrukcję tej '
                            f'kompetencji do kontekstu.'),
            'input_schema': {
                'type': 'object',
                'properties': {
                    'zadanie': {
                        'type': 'string',
                        'description': 'Konkretne zadanie do wykonania w ramach '
                                       'tej kompetencji.',
                    },
                },
                'required': ['zadanie'],
            },
            'uprawnienia': self.uprawnienia,
        }


class BibliotekaKompetencji:
    """Wykrywanie i udostępnianie kompetencji z katalogu biblioteki."""

    # Pola wymagane w manifeście.
    POLA_WYMAGANE = ('nazwa', 'opis')

    def __init__(self, katalog: str | None = None):
        self.katalog = Path(katalog or KATALOG_DOMYSLNY)
        self.kompetencje: list[Kompetencja] = []
        self.bledy: list[dict] = []

    # ── wykrywanie ─────────────────────────────────────────────────────────
    def wykryj(self) -> list:
        """Skanuje podkatalogi z manifestem; zwraca listę poprawnych modułów.

        Podkatalogi bez manifest.json są pomijane w ciszy (to np. README,
        sama ładowarka, katalog-kompetencji.json). Podkatalog z manifestem,
        który nie przechodzi walidacji, trafia do self.bledy i jest pomijany.
        """
        self.kompetencje = []
        self.bledy = []
        if not self.katalog.is_dir():
            self.bledy.append({'katalog': str(self.katalog),
                               'blad': 'Katalog biblioteki nie istnieje.'})
            return self.kompetencje
        for wpis in sorted(self.katalog.iterdir()):
            if not wpis.is_dir():
                continue
            manifest = wpis / NAZWA_MANIFESTU
            if not manifest.is_file():
                continue
            try:
                komp = self._wczytaj_modul(wpis, manifest)
            except BladManifestu as blad:
                self.bledy.append({'katalog': wpis.name, 'blad': str(blad)})
                continue
            self.kompetencje.append(komp)
        return self.kompetencje

    def _wczytaj_modul(self, katalog: Path, manifest_plik: Path) -> Kompetencja:
        try:
            surowy = manifest_plik.read_text(encoding='utf-8')
        except OSError as blad:
            raise BladManifestu(f'Nie można odczytać manifestu: {blad}')
        try:
            dane = json.loads(surowy)
        except json.JSONDecodeError as blad:
            raise BladManifestu(f'Manifest nie jest poprawnym JSON: {blad}')
        if not isinstance(dane, dict):
            raise BladManifestu('Manifest musi być obiektem JSON.')
        for pole in self.POLA_WYMAGANE:
            if not dane.get(pole):
                raise BladManifestu(f'Brak wymaganego pola „{pole}".')
        # Nazwa spójna z nazwą katalogu (przewidywalne wyzwalanie).
        if dane['nazwa'] != katalog.name:
            raise BladManifestu(
                f'Nazwa w manifeście „{dane["nazwa"]}" różni się od nazwy '
                f'katalogu „{katalog.name}".')
        komp = Kompetencja(katalog, dane)
        sciezka = komp.sciezka_instrukcji()
        if sciezka is None:
            raise BladManifestu('Ścieżka instrukcji wychodzi poza katalog '
                                'kompetencji.')
        if not sciezka.is_file():
            raise BladManifestu(
                f'Instrukcja „{komp.plik_instrukcji}" nie istnieje.')
        return komp

    # ── walidacja (raport) ─────────────────────────────────────────────────
    def waliduj(self) -> dict:
        self.wykryj()
        return {
            'katalog': str(self.katalog),
            'ok': not self.bledy,
            'liczba_poprawnych': len(self.kompetencje),
            'liczba_bledow': len(self.bledy),
            'kompetencje': [k.nazwa for k in self.kompetencje],
            'bledy': self.bledy,
        }

    # ── reprezentacje dla rdzenia ──────────────────────────────────────────
    def katalog_maszynowy(self) -> dict:
        if not self.kompetencje and not self.bledy:
            self.wykryj()
        return {
            'wersja_schematu': '1.0',
            'katalog': str(self.katalog),
            'liczba': len(self.kompetencje),
            'kompetencje': [k.jako_wpis_katalogu() for k in self.kompetencje],
        }

    def kontekst_systemowy(self) -> str:
        """Zwięzły blok do WSTRZYKNIĘCIA w prompt systemowy rdzenia.

        Daje modelowi świadomość własnych zdolności i wyzwalaczy, bez
        doładowywania pełnych instrukcji (te dociąga się dopiero na żądanie).
        """
        if not self.kompetencje and not self.bledy:
            self.wykryj()
        if not self.kompetencje:
            return ('BIBLIOTEKA KOMPETENCJI: brak dostępnych modułów '
                    f'(katalog: {self.katalog}).')
        linie = [
            'BIBLIOTEKA KOMPETENCJI e-Administratora Danaco',
            ('Masz dostęp do poniższych kompetencji (modułów). Gdy polecenie '
             'użytkownika pasuje do wyzwalaczy, POPROŚ o doładowanie pełnej '
             'instrukcji danej kompetencji i pracuj według niej. Zawsze '
             'stosuj zasady Danaco: diagnoza przed zmianą, kopie zapasowe, '
             'zapis atomowy, uprzedzanie o skutkach.'),
            '',
        ]
        for k in self.kompetencje:
            slowa = ', '.join(k.slowa_kluczowe[:8]) or '(brak)'
            linie.append(f'• {k.nazwa} — {k.opis}')
            linie.append(f'    wyzwalacze: {slowa}')
        return '\n'.join(linie)

    def jako_narzedzia(self) -> list:
        if not self.kompetencje and not self.bledy:
            self.wykryj()
        return [k.jako_narzedzie() for k in self.kompetencje]

    def dopasuj(self, tekst: str, prog: float = 0.15) -> list:
        """Zwraca kompetencje pasujące do polecenia, malejąco wg wyniku."""
        if not self.kompetencje and not self.bledy:
            self.wykryj()
        wyniki = []
        for k in self.kompetencje:
            w = k.dopasuj(tekst)
            if w >= prog:
                wyniki.append((w, k))
        wyniki.sort(key=lambda x: x[0], reverse=True)
        return [{'nazwa': k.nazwa, 'wynik': round(w, 3), 'opis': k.opis}
                for w, k in wyniki]

    def znajdz(self, nazwa: str) -> Kompetencja | None:
        if not self.kompetencje and not self.bledy:
            self.wykryj()
        for k in self.kompetencje:
            if k.nazwa == nazwa:
                return k
        return None

    def zapisz_indeks(self, sciezka: str | None = None) -> str:
        """Zapisuje katalog-kompetencji.json (zapis atomowy: tmp + replace)."""
        cel = Path(sciezka or (self.katalog / 'katalog-kompetencji.json'))
        dane = self.katalog_maszynowy()
        tekst = json.dumps(dane, ensure_ascii=False, indent=2) + '\n'
        tmp = cel.with_suffix(cel.suffix + '.tmp')
        tmp.write_text(tekst, encoding='utf-8')
        os.replace(str(tmp), str(cel))
        return str(cel)


# ── CLI diagnostyczne ──────────────────────────────────────────────────────
def _main(argv=None) -> int:
    p = argparse.ArgumentParser(
        description='Ładowarka biblioteki kompetencji e-Administratora Danaco.')
    p.add_argument('--katalog', default=None,
                   help='Katalog biblioteki (domyślnie obok ładowarki albo '
                        'DANACO_EADMIN_SKILLE).')
    p.add_argument('--waliduj', action='store_true', help='Raport walidacji.')
    p.add_argument('--lista', action='store_true',
                   help='Lista kompetencji z opisem.')
    p.add_argument('--kontekst', action='store_true',
                   help='Blok kontekstu do promptu systemowego.')
    p.add_argument('--narzedzia', action='store_true',
                   help='Definicje narzędzi (JSON).')
    p.add_argument('--dopasuj', metavar='TEKST', default=None,
                   help='Pokaż kompetencje pasujące do polecenia.')
    p.add_argument('--indeks', action='store_true',
                   help='Zapisz/odśwież katalog-kompetencji.json.')
    args = p.parse_args(argv)

    biblio = BibliotekaKompetencji(args.katalog)

    if args.waliduj or not any([args.lista, args.kontekst, args.narzedzia,
                                args.dopasuj, args.indeks]):
        raport = biblio.waliduj()
        print(json.dumps(raport, ensure_ascii=False, indent=2))
        return 0 if raport['ok'] else 1

    biblio.wykryj()
    if args.lista:
        for k in biblio.kompetencje:
            print(f'{k.nazwa} (v{k.wersja}) — {k.opis}')
    if args.kontekst:
        print(biblio.kontekst_systemowy())
    if args.narzedzia:
        print(json.dumps(biblio.jako_narzedzia(), ensure_ascii=False, indent=2))
    if args.dopasuj is not None:
        print(json.dumps(biblio.dopasuj(args.dopasuj), ensure_ascii=False,
                         indent=2))
    if args.indeks:
        cel = biblio.zapisz_indeks()
        print(f'Zapisano indeks: {cel}')
    return 0


if __name__ == '__main__':
    sys.exit(_main())
