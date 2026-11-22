# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Autonomia (filar F6) — harmonogram zadań i wyzwalacze plikowe.

Dwa niezależne, autonomiczne procesy e-Administratora, oba oparte WYŁĄCZNIE na
bibliotece standardowej (konwencja Huba) i oba domyślnie WYŁĄCZONE:

  • PLANISTA (harmonogram): wątek, który wg prostego parsera czasu (interwał /
    godzina / cron-podobnie) zleca zdefiniowane polecenia do JEDNEJ kolejki
    rdzenia — dokładnie tą samą ścieżką, co polecenia klientów WS. Dzięki temu
    biegi autonomiczne przechodzą przez ten sam silnik, limity i dziennik.

  • WYZWALACZE (obserwator inboxu): wątek skanujący katalog „inbox"; gdy pojawi
    się plik, jego treść zostaje potraktowana jako polecenie (wzór mostu Hub),
    a plik przeniesiony do podkatalogu „przetworzone" (idempotencja + audyt).

BRAMKA BEZPIECZEŃSTWA (twarde zasady):
  1. Nic nie rusza, dopóki Operator świadomie nie ustawi `wlaczony: true` na
     szczycie (planista) oraz `wyzwalacze.wlaczone: true` (wyzwalacze).
  2. Każde zadanie ma własny przełącznik `wlaczone` (domyślnie brak = wyłączone).
  3. Każdy autonomiczny bieg niesie rolę `rola_wymagana` (domyślnie `obserwator`
     = profil tylko-do-odczytu). Rola jest logowana i widoczna w dzienniku.
  4. Zadanie oznaczone `nieodwracalne: true` NIE zostanie uruchomione, dopóki
     Operator nie ustawi globalnej flagi `zezwol_nieodwracalne: true`. Każda
     taka odmowa jest zapisywana w dzienniku.
  5. Wszystko (wyzwolenia, odmowy, błędy) trafia do trwałego dziennika.

Konfiguracja: `konfiguracja/harmonogram.json` (wzór: `harmonogram.przyklad.json`).
Produkcyjny plik domyślny jest PUSTY/wyłączony — autonomia startuje dopiero po
świadomej decyzji Operatora (edycja pliku albo komenda WS `harmonogram_ustaw`).
"""
from __future__ import annotations

import json
import os
import tempfile
import threading
import time
from datetime import datetime
from pathlib import Path

# Role autonomicznych biegów — spójne z klienci.ROLE.
ROLE_ZNANE = ('operator', 'obserwator')
ROLA_DOMYSLNA_ZADANIA = 'obserwator'  # RO domyślnie (najmniejsze uprawnienia)

# Co ile sekund planista/wyzwalacze budzą się i sprawdzają warunki.
# Cron ma rozdzielczość minutową, więc tick ≤ 60 s w zupełności wystarcza.
TICK_DOMYSLNY_S = 5.0

_JEDNOSTKI = {'s': 1, 'm': 60, 'h': 3600, 'd': 86400}


class BladHarmonogramu(ValueError):
    """Niepoprawna definicja zadania/harmonogramu."""


# ── parser „kiedy" (własny, stdlib-only) ─────────────────────────────────────

def _parsuj_czas_trwania(txt: str) -> int:
    """'300' → 300 s; '15m' → 900 s; '2h' → 7200 s; '1d' → 86400 s."""
    txt = str(txt or '').strip().lower()
    if not txt:
        raise BladHarmonogramu('pusty czas trwania')
    if txt[-1] in _JEDNOSTKI:
        liczba, jedn = txt[:-1], txt[-1]
    else:
        liczba, jedn = txt, 's'
    try:
        wartosc = int(liczba)
    except ValueError as exc:
        raise BladHarmonogramu(f'niepoprawny czas trwania: {txt!r}') from exc
    if wartosc <= 0:
        raise BladHarmonogramu(f'czas trwania musi być > 0: {txt!r}')
    return wartosc * _JEDNOSTKI[jedn]


def _pole_cron(pole: str, lo: int, hi: int) -> set[int]:
    """Rozwija pojedyncze pole crona (obsługa *, */n, a, a-b, a-b/n, listy)."""
    wynik: set[int] = set()
    for kawalek in str(pole).split(','):
        kawalek = kawalek.strip()
        if not kawalek:
            continue
        krok = 1
        baza = kawalek
        if '/' in kawalek:
            baza, k = kawalek.split('/', 1)
            try:
                krok = int(k)
            except ValueError as exc:
                raise BladHarmonogramu(f'zły krok w {kawalek!r}') from exc
            if krok <= 0:
                raise BladHarmonogramu(f'krok musi być > 0 w {kawalek!r}')
        baza = baza.strip()
        if baza in ('*', ''):
            start, koniec = lo, hi
        elif '-' in baza:
            a, b = baza.split('-', 1)
            try:
                start, koniec = int(a), int(b)
            except ValueError as exc:
                raise BladHarmonogramu(f'zły zakres w {kawalek!r}') from exc
        else:
            try:
                start = koniec = int(baza)
            except ValueError as exc:
                raise BladHarmonogramu(f'zła wartość w {kawalek!r}') from exc
        for v in range(start, koniec + 1):
            if lo <= v <= hi and (v - start) % krok == 0:
                wynik.add(v)
    if not wynik:
        raise BladHarmonogramu(f'puste pole crona: {pole!r}')
    return wynik


def _kompiluj_cron(pola: list[str]) -> dict:
    """Kompiluje 5 pól crona: minuta godzina dzień-miesiąca miesiąc dzień-tyg."""
    if len(pola) != 5:
        raise BladHarmonogramu('cron wymaga 5 pól: "min godz dom mies dow"')
    minuty = _pole_cron(pola[0], 0, 59)
    godziny = _pole_cron(pola[1], 0, 23)
    dom = _pole_cron(pola[2], 1, 31)
    miesiace = _pole_cron(pola[3], 1, 12)
    dow_surowe = _pole_cron(pola[4], 0, 7)
    # 7 to alias niedzieli (0) — normalizujemy.
    dow = {0 if d == 7 else d for d in dow_surowe}
    return {
        'min': minuty, 'godz': godziny, 'dom': dom, 'mies': miesiace,
        'dow': dow,
        'dom_gw': pola[2].strip() == '*', 'dow_gw': pola[4].strip() == '*'}


def kompiluj_kiedy(kiedy: str):
    """Zwraca ('interwal', sekundy) albo ('cron', spec) z pola „kiedy".

    Obsługiwane formy:
      • 'interwal:300' / 'co:15m' / '30s' / '2h' — powtarzalny interwał,
      • 'godzina:03:30' — codziennie o podanej godzinie,
      • 'cron:*/5 * * * *' — pięciopolowy cron (min godz dom mies dow)."""
    kiedy = str(kiedy or '').strip()
    if not kiedy:
        raise BladHarmonogramu('brak pola „kiedy"')
    niski = kiedy.lower()
    if niski.startswith('interwal:'):
        return 'interwal', _parsuj_czas_trwania(kiedy.split(':', 1)[1])
    if niski.startswith('co:'):
        return 'interwal', _parsuj_czas_trwania(kiedy.split(':', 1)[1])
    if niski.startswith('godzina:'):
        reszta = kiedy.split(':', 1)[1].strip()
        czesci = reszta.split(':')
        if len(czesci) != 2:
            raise BladHarmonogramu('godzina wymaga formatu HH:MM')
        try:
            gg, mm = int(czesci[0]), int(czesci[1])
        except ValueError as exc:
            raise BladHarmonogramu('godzina: HH:MM muszą być liczbami') from exc
        if not (0 <= gg <= 23 and 0 <= mm <= 59):
            raise BladHarmonogramu('godzina poza zakresem (00:00–23:59)')
        return 'cron', _kompiluj_cron([str(mm), str(gg), '*', '*', '*'])
    if niski.startswith('cron:'):
        return 'cron', _kompiluj_cron(kiedy.split(':', 1)[1].split())
    # Skrót: samo '30s' / '5m' / liczba — traktujemy jako interwał.
    return 'interwal', _parsuj_czas_trwania(kiedy)


def _pasuje_cron(spec: dict, dt: datetime) -> bool:
    """Czy chwila `dt` (lokalna) pasuje do skompilowanej specyfikacji crona."""
    if dt.minute not in spec['min']:
        return False
    if dt.hour not in spec['godz']:
        return False
    if dt.month not in spec['mies']:
        return False
    # cron dow: 0=niedziela … 6=sobota. Python weekday(): 0=pon … 6=niedz.
    dow = (dt.weekday() + 1) % 7
    dom_ok = dt.day in spec['dom']
    dow_ok = dow in spec['dow']
    # Semantyka Vixie: gdy oba ograniczone → OR; gdy jedno „*" → drugie decyduje.
    if spec['dom_gw'] and spec['dow_gw']:
        return True
    if spec['dom_gw']:
        return dow_ok
    if spec['dow_gw']:
        return dom_ok
    return dom_ok or dow_ok


# ── pojedyncze zadanie ───────────────────────────────────────────────────────

class Zadanie:
    """Jedno zadanie harmonogramu ze skompilowanym warunkiem czasowym."""

    def __init__(self, dane: dict, teraz_mono: float):
        self.nazwa = str(dane.get('nazwa') or '').strip()
        if not self.nazwa:
            raise BladHarmonogramu('zadanie bez pola „nazwa"')
        self.kiedy = str(dane.get('kiedy') or '').strip()
        self.polecenie = str(dane.get('polecenie') or '')
        self.katalog = (str(dane.get('katalog')).strip()
                        if dane.get('katalog') else None)
        rola = str(dane.get('rola_wymagana') or ROLA_DOMYSLNA_ZADANIA).strip()
        self.rola_wymagana = rola if rola in ROLE_ZNANE else ROLA_DOMYSLNA_ZADANIA
        self.wlaczone = bool(dane.get('wlaczone'))
        self.nieodwracalne = bool(dane.get('nieodwracalne'))
        if not self.polecenie.strip():
            raise BladHarmonogramu(f'zadanie {self.nazwa!r} bez „polecenie"')
        self.rodzaj, self.spec = kompiluj_kiedy(self.kiedy)
        self._interwal_s = self.spec if self.rodzaj == 'interwal' else None
        # Pierwsze uruchomienie interwału PO jednym pełnym okresie (nie od razu
        # na starcie usługi) — unikamy „burzy" biegów po każdym restarcie.
        self._nast_mono = (teraz_mono + self._interwal_s
                           if self.rodzaj == 'interwal' else None)
        self._ostatnia_minuta: str | None = None

    def czy_uruchomic(self, teraz_mono: float, teraz_dt: datetime) -> bool:
        """Zwraca True i przesuwa stan, gdy zadanie ma teraz wystartować."""
        if self.rodzaj == 'interwal':
            if teraz_mono >= self._nast_mono:
                # Kotwiczymy do „teraz", żeby nie kumulować opóźnień.
                self._nast_mono = teraz_mono + self._interwal_s
                return True
            return False
        # cron: odpalamy raz na dopasowaną minutę (deduplikacja po kluczu minuty).
        klucz = teraz_dt.strftime('%Y-%m-%dT%H:%M')
        if klucz == self._ostatnia_minuta:
            return False
        if _pasuje_cron(self.spec, teraz_dt):
            self._ostatnia_minuta = klucz
            return True
        return False

    def jako_dict(self) -> dict:
        return {
            'nazwa': self.nazwa,
            'kiedy': self.kiedy,
            'rodzaj': self.rodzaj,
            'polecenie': self.polecenie,
            'katalog': self.katalog,
            'rola_wymagana': self.rola_wymagana,
            'wlaczone': self.wlaczone,
            'nieodwracalne': self.nieodwracalne}


# ── menedżer harmonogramu (planista + wyzwalacze) ────────────────────────────

class Harmonogram:
    """Ładuje konfigurację, prowadzi wątek planisty i wątek wyzwalaczy.

    Autonomiczne biegi zleca przez callback `zglos(tekst, katalog, klient)`
    (u nas: RdzenEAdmin.zglos_polecenie) — czyli tą samą kolejką co klienci."""

    def __init__(self, plik, zglos, *, dziennik=None,
                 katalog_domyslny: str = '/danaco-server/danaco-projects',
                 katalog_bazowy: str | None = None,
                 tick_s: float | None = None):
        self.plik = Path(plik)
        self._zglos = zglos
        self.dziennik = dziennik
        self.katalog_domyslny = katalog_domyslny
        self.katalog_bazowy = Path(katalog_bazowy) if katalog_bazowy \
            else self.plik.resolve().parent.parent
        if tick_s is None:
            try:
                tick_s = float(os.environ.get(
                    'DANACO_EADMIN_HARMONOGRAM_TICK', TICK_DOMYSLNY_S))
            except ValueError:
                tick_s = TICK_DOMYSLNY_S
        self.tick_s = max(0.2, tick_s)
        self._blok = threading.Lock()
        self._stop = threading.Event()
        # Stan konfiguracji (pod blokadą).
        self.wlaczony = False
        self.zezwol_nieodwracalne = False
        self.zadania: list[Zadanie] = []
        self.wyzw_konf: dict = self._domyslne_wyzwalacze()
        self.bledy: list[str] = []
        self._wczytaj()
        # Dwa wątki-demony; oba sprawdzają swoje flagi w każdym cyklu, więc
        # włączenie/wyłączenie przez `ustaw` działa bez restartu wątków.
        self._watek_planista = threading.Thread(
            target=self._petla_planisty, name='rdzen-planista', daemon=True)
        self._watek_wyzwalacze = threading.Thread(
            target=self._petla_wyzwalaczy, name='rdzen-wyzwalacze', daemon=True)
        self._watek_planista.start()
        self._watek_wyzwalacze.start()

    @staticmethod
    def _domyslne_wyzwalacze() -> dict:
        return {'wlaczone': False, 'inbox': 'konfiguracja/inbox',
                'rola_wymagana': ROLA_DOMYSLNA_ZADANIA, 'interwal_s': 5,
                'nieodwracalne': False}

    # ── wczytanie / zastosowanie konfiguracji ───────────────────────────────
    def _wczytaj(self) -> None:
        dane: dict = {}
        if self.plik.is_file():
            try:
                surowe = json.loads(self.plik.read_text(encoding='utf-8'))
                if isinstance(surowe, dict):
                    dane = surowe
                else:
                    self.bledy.append('harmonogram.json: oczekiwano obiektu.')
            except (OSError, ValueError) as blad:
                self.bledy.append(f'harmonogram.json: {blad}')
        self._zastosuj(dane, zapisz_bledy=True)

    def _zastosuj(self, dane: dict, *, zapisz_bledy: bool) -> list[str]:
        """Buduje zadania z surowego słownika. Zwraca listę błędów (miękkich)."""
        bledy: list[str] = []
        teraz_m = time.monotonic()
        zadania: list[Zadanie] = []
        for poz in (dane.get('zadania') or []):
            if not isinstance(poz, dict):
                bledy.append('pominięto wpis zadania (nie-obiekt).')
                continue
            try:
                zadania.append(Zadanie(poz, teraz_m))
            except BladHarmonogramu as blad:
                bledy.append(f'zadanie {poz.get("nazwa")!r}: {blad}')
        w = dane.get('wyzwalacze') if isinstance(
            dane.get('wyzwalacze'), dict) else {}
        wyzw = self._domyslne_wyzwalacze()
        wyzw.update({
            'wlaczone': bool(w.get('wlaczone')),
            'inbox': str(w.get('inbox') or wyzw['inbox']),
            'rola_wymagana': (str(w.get('rola_wymagana')
                                  or ROLA_DOMYSLNA_ZADANIA).strip()
                              if str(w.get('rola_wymagana')
                                     or '').strip() in ROLE_ZNANE
                              else ROLA_DOMYSLNA_ZADANIA),
            'nieodwracalne': bool(w.get('nieodwracalne'))})
        try:
            wyzw['interwal_s'] = max(1, int(w.get('interwal_s') or 5))
        except (ValueError, TypeError):
            wyzw['interwal_s'] = 5
        with self._blok:
            self.wlaczony = bool(dane.get('wlaczony'))
            self.zezwol_nieodwracalne = bool(dane.get('zezwol_nieodwracalne'))
            self.zadania = zadania
            self.wyzw_konf = wyzw
            if zapisz_bledy:
                self.bledy.extend(bledy)
        return bledy

    # ── planista ─────────────────────────────────────────────────────────────
    def _petla_planisty(self) -> None:
        while not self._stop.wait(self.tick_s):
            try:
                self._tyknij_planiste()
            except Exception:                                  # noqa: BLE001
                pass

    def _tyknij_planiste(self) -> None:
        with self._blok:
            if not self.wlaczony:
                return
            teraz_m = time.monotonic()
            teraz_dt = datetime.now()
            do_uruchomienia = [z for z in self.zadania
                               if z.wlaczone
                               and z.czy_uruchomic(teraz_m, teraz_dt)]
        for zad in do_uruchomienia:
            self._uruchom_zadanie(zad)

    def _uruchom_zadanie(self, zad: Zadanie) -> None:
        # BRAMKA BEZPIECZEŃSTWA: nieodwracalne bez zgody globalnej = odmowa.
        if zad.nieodwracalne and not self.zezwol_nieodwracalne:
            self._loguj('harmonogram_odmowa', zad,
                        powod='operacja nieodwracalna bez zezwol_nieodwracalne')
            return
        klient = f'harmonogram/{zad.rola_wymagana}(zadanie:{zad.nazwa})'
        katalog = zad.katalog or self.katalog_domyslny
        try:
            id_biegu, _pozycja = self._zglos(zad.polecenie, katalog, klient)
        except Exception as blad:                              # noqa: BLE001
            self._loguj('harmonogram_blad', zad, powod=str(blad))
            return
        if id_biegu is None:
            self._loguj('harmonogram_odmowa', zad, powod='kolejka pełna')
            return
        self._loguj('harmonogram_wyzwolenie', zad, id_biegu=id_biegu)

    # ── wyzwalacze (inbox) ───────────────────────────────────────────────────
    def _petla_wyzwalaczy(self) -> None:
        while not self._stop.wait(self.tick_s):
            try:
                self._skanuj_inbox()
            except Exception:                                  # noqa: BLE001
                pass

    def _sciezka_inbox(self, konf: dict) -> Path:
        inbox = Path(konf['inbox'])
        if not inbox.is_absolute():
            inbox = self.katalog_bazowy / inbox
        return inbox

    def _skanuj_inbox(self) -> None:
        with self._blok:
            konf = dict(self.wyzw_konf)
            zezwol = self.zezwol_nieodwracalne
        if not konf['wlaczone']:
            return
        inbox = self._sciezka_inbox(konf)
        if not inbox.is_dir():
            return
        przetworzone = inbox / 'przetworzone'
        try:
            wpisy = sorted(p for p in inbox.iterdir() if p.is_file())
        except OSError:
            return
        for plik in wpisy:
            if plik.name.startswith('.'):
                continue
            try:
                tresc = plik.read_text(encoding='utf-8', errors='replace').strip()
            except OSError:
                continue
            # Najpierw przenosimy plik (idempotencja: bieg nigdy się nie
            # powtórzy nawet po awarii pomiędzy odczytem a zleceniem).
            przeniesiony = self._przenies(plik, przetworzone)
            if not tresc:
                self._loguj_wyzwalacz('wyzwalacz_pominiety', plik.name,
                                      powod='pusty plik')
                continue
            if konf['nieodwracalne'] and not zezwol:
                self._loguj_wyzwalacz('wyzwalacz_odmowa', plik.name,
                                      powod='nieodwracalne bez zezwolenia')
                continue
            rola = konf['rola_wymagana']
            klient = f'wyzwalacz/{rola}(plik:{plik.name})'
            try:
                id_biegu, _poz = self._zglos(
                    tresc, self.katalog_domyslny, klient)
            except Exception as blad:                          # noqa: BLE001
                self._loguj_wyzwalacz('wyzwalacz_blad', plik.name,
                                      powod=str(blad))
                continue
            if id_biegu is None:
                self._loguj_wyzwalacz('wyzwalacz_odmowa', plik.name,
                                      powod='kolejka pełna')
                continue
            self._loguj_wyzwalacz('wyzwalacz_wyzwolenie', plik.name,
                                  id_biegu=id_biegu,
                                  zrodlo=str(przeniesiony or plik))

    @staticmethod
    def _przenies(plik: Path, katalog_docelowy: Path) -> Path | None:
        try:
            katalog_docelowy.mkdir(parents=True, exist_ok=True)
            stempel = datetime.now().strftime('%Y%m%d-%H%M%S')
            cel = katalog_docelowy / f'{stempel}-{plik.name}'
            licznik = 1
            while cel.exists():
                cel = katalog_docelowy / f'{stempel}-{licznik}-{plik.name}'
                licznik += 1
            os.replace(str(plik), str(cel))
            return cel
        except OSError:
            # Gdy nie umiemy przenieść — usuwamy, by uniknąć pętli wyzwoleń.
            try:
                plik.unlink()
            except OSError:
                pass
            return None

    # ── dziennik ─────────────────────────────────────────────────────────────
    def _loguj(self, zdarzenie: str, zad: Zadanie, *, powod=None,
               id_biegu=None) -> None:
        if self.dziennik is None:
            return
        try:
            self.dziennik.zapisz({
                'zdarzenie': zdarzenie, 'zadanie': zad.nazwa,
                'kiedy': zad.kiedy, 'rola_wymagana': zad.rola_wymagana,
                'nieodwracalne': zad.nieodwracalne, 'id_biegu': id_biegu,
                'polecenie': (zad.polecenie or '')[:200], 'powod': powod})
        except Exception:                                      # noqa: BLE001
            pass

    def _loguj_wyzwalacz(self, zdarzenie: str, plik: str, *, powod=None,
                         id_biegu=None, zrodlo=None) -> None:
        if self.dziennik is None:
            return
        try:
            self.dziennik.zapisz({
                'zdarzenie': zdarzenie, 'plik': plik, 'id_biegu': id_biegu,
                'zrodlo': zrodlo, 'powod': powod})
        except Exception:                                      # noqa: BLE001
            pass

    # ── API dla WS ───────────────────────────────────────────────────────────
    def lista(self) -> dict:
        with self._blok:
            return {
                'wlaczony': self.wlaczony,
                'zezwol_nieodwracalne': self.zezwol_nieodwracalne,
                'plik': str(self.plik),
                'tick_s': self.tick_s,
                'zadania': [z.jako_dict() for z in self.zadania],
                'wyzwalacze': dict(self.wyzw_konf),
                'bledy': list(self.bledy)}

    def ustaw(self, dane: dict) -> dict:
        """Zapisuje NOWĄ konfigurację (operator). Waliduje, potem utrwala.

        Przyjmuje pełny obiekt: {wlaczony, zezwol_nieodwracalne, zadania[],
        wyzwalacze{}}. Gdy któreś zadanie ma błędny „kiedy" — NIC nie zapisuje."""
        if not isinstance(dane, dict):
            return {'ok': False, 'blad': 'Oczekiwano obiektu konfiguracji.'}
        # 1) Twarda walidacja wszystkich zadań (bez zapisu przy błędzie).
        teraz_m = time.monotonic()
        czyste_zadania = []
        for poz in (dane.get('zadania') or []):
            if not isinstance(poz, dict):
                return {'ok': False, 'blad': 'Wpis zadania musi być obiektem.'}
            try:
                z = Zadanie(poz, teraz_m)
            except BladHarmonogramu as blad:
                return {'ok': False,
                        'blad': f'Zadanie {poz.get("nazwa")!r}: {blad}'}
            czyste_zadania.append(z.jako_dict())
        # 2) Złóż kanoniczny obiekt do zapisu.
        w = dane.get('wyzwalacze') if isinstance(
            dane.get('wyzwalacze'), dict) else {}
        obiekt = {
            'wlaczony': bool(dane.get('wlaczony')),
            'zezwol_nieodwracalne': bool(dane.get('zezwol_nieodwracalne')),
            'zadania': czyste_zadania,
            'wyzwalacze': {
                'wlaczone': bool(w.get('wlaczone')),
                'inbox': str(w.get('inbox') or 'konfiguracja/inbox'),
                'rola_wymagana': (str(w.get('rola_wymagana') or
                                      ROLA_DOMYSLNA_ZADANIA).strip()
                                  if str(w.get('rola_wymagana') or '').strip()
                                  in ROLE_ZNANE else ROLA_DOMYSLNA_ZADANIA),
                'interwal_s': self._bezp_int(w.get('interwal_s'), 5),
                'nieodwracalne': bool(w.get('nieodwracalne'))}}
        # 3) Zapis atomowy.
        try:
            self._zapisz_atomowo(obiekt)
        except OSError as blad:
            return {'ok': False, 'blad': f'Zapis harmonogramu: {blad}'}
        # 4) Zastosowanie na żywo (bez restartu usługi).
        with self._blok:
            self.bledy = []
        self._zastosuj(obiekt, zapisz_bledy=True)
        return {'ok': True, 'zadan': len(czyste_zadania),
                'wlaczony': obiekt['wlaczony'],
                'wyzwalacze_wlaczone': obiekt['wyzwalacze']['wlaczone']}

    @staticmethod
    def _bezp_int(wartosc, domyslny: int) -> int:
        try:
            return max(1, int(wartosc))
        except (ValueError, TypeError):
            return domyslny

    def _zapisz_atomowo(self, obiekt: dict) -> None:
        self.plik.parent.mkdir(parents=True, exist_ok=True)
        tekst = json.dumps(obiekt, ensure_ascii=False, indent=2) + '\n'
        uchwyt, tmp = tempfile.mkstemp(prefix='.tmp-harmonogram-',
                                       dir=str(self.plik.parent))
        try:
            with os.fdopen(uchwyt, 'w', encoding='utf-8') as f:
                f.write(tekst)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, str(self.plik))
            tmp = None
        finally:
            if tmp is not None:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass

    def zamknij(self) -> None:
        self._stop.set()
