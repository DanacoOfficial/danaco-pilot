# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""RdzenEAdmin — serce usługi: jedna TRWAŁA sesja + kolejka + rozgłaszanie.

Realizuje wizję M1 („jeden e-Admin wszędzie"): utrzymuje JEDNĄ sesję silnika
(Claude Code albo atrapa) współdzieloną przez wszystkich podłączonych klientów
(Lynx, Mail, mobil). Każdy klient jest SUBSKRYBENTEM — zdarzenia biegu
(delta/wynik/błąd) rozgłaszane są do WSZYSTKICH, dzięki czemu strumień jest
wspólny niezależnie od tego, który klient złożył polecenie.

Kolejka: polecenia z dowolnego klienta trafiają do jednej kolejki; wątek
roboczy realizuje je PO KOLEI — jeden bieg naraz na sesję (wymaganie 5).

Trwałość: sesja żyje między połączeniami klientów. Gdy proces `claude` padnie,
następny bieg odtwarza go z `--resume <session_id>` (kontynuacja tej samej
rozmowy i pamięci modelu)."""
from __future__ import annotations

import itertools
import os
import sys
import queue
import threading
import time
from collections import deque
from pathlib import Path

import miejsce_code_cli
import silnik as silnik_mod

MIEJSCE_CODE_CLI = 'pilot/eadmin-core'   # konfiguracja Code CLI sesji w danaco-config

_WZORCE_ODMOWY_KONTA = ('session limit', 'usage limit', 'weekly limit', 'rate limit',
                        'failed to authenticate', 'has been revoked',
                        'disabled claude subscription', 'invalid api key',
                        'not logged in', 'oauth token has expired')


def _odmowa_konta(tekst: str) -> bool:
    t = (tekst or '').lower()
    return any(w in t for w in _WZORCE_ODMOWY_KONTA)

try:
    import harmonogram as harmonogram_mod
except Exception:                                              # noqa: BLE001
    harmonogram_mod = None


class RdzenEAdmin:
    def __init__(self, konfig, dziennik=None):
        self.konfig = konfig
        self.dziennik = dziennik
        self._silnik = None
        self._katalog_biezacy: str | None = None
        self._plik_sesji = getattr(konfig, 'plik_sesji', None)
        self._sesja_id: str | None = self._wczytaj_sesje()
        self._limit_kolejki = getattr(konfig, 'limit_kolejki', 100) or 0
        self._kolejka: 'queue.Queue[dict]' = queue.Queue()
        self._subskrybenci: dict[str, callable] = {}
        self._blok_sub = threading.Lock()
        self._blok_silnik = threading.Lock()
        self._historia: deque = deque(maxlen=200)
        self._licznik = itertools.count(1)
        self._aktywny_bieg: str | None = None
        self._ostatni_bieg_ts: int | None = None
        self._liczba_restartow_silnika = 0
        self._stop = threading.Event()
        self._watek = threading.Thread(target=self._petla_robocza,
                                       name='rdzen-robocza', daemon=True)
        self._watek.start()
        # AUTONOMIA (F6): planista harmonogramu + wyzwalacze plikowe. Awaria
        # modułu autonomii NIE może zatrzymać rdzenia — degradujemy do braku
        # autonomii (harmonogram = None), reszta usługi działa bez zmian.
        self.harmonogram = None
        plik_harm = getattr(konfig, 'plik_harmonogram', None)
        if harmonogram_mod is not None and plik_harm:
            try:
                self.harmonogram = harmonogram_mod.Harmonogram(
                    plik_harm, self.zglos_polecenie, dziennik=self.dziennik,
                    katalog_domyslny=konfig.katalog_domyslny,
                    katalog_bazowy=getattr(konfig, 'katalog_bazowy', None))
            except Exception:                                  # noqa: BLE001
                self.harmonogram = None

    # ── trwałość session_id (odporność: --resume po restarcie usługi) ──────
    def _wczytaj_sesje(self) -> str | None:
        if not self._plik_sesji:
            return None
        try:
            tekst = Path(self._plik_sesji).read_text(encoding='utf-8').strip()
            return tekst or None
        except OSError:
            return None

    def _zapamietaj_sesje(self, sesja: str | None) -> None:
        """Utrwala id sesji na dysku (atomowo), by przetrwał restart usługi."""
        if not sesja or sesja == self._sesja_id:
            if sesja:
                self._sesja_id = sesja
            return
        zmiana = sesja != self._sesja_id
        self._sesja_id = sesja
        if not (zmiana and self._plik_sesji):
            return
        try:
            cel = Path(self._plik_sesji)
            tmp = cel.with_suffix('.tmp')
            tmp.write_text(sesja + '\n', encoding='utf-8')
            os.replace(str(tmp), str(cel))
        except OSError:
            pass

    # ── subskrybenci (klienci WS) ──────────────────────────────────────────
    def dodaj_subskrybenta(self, ident: str, wyslij) -> None:
        with self._blok_sub:
            self._subskrybenci[ident] = wyslij

    def usun_subskrybenta(self, ident: str) -> None:
        with self._blok_sub:
            self._subskrybenci.pop(ident, None)

    def liczba_subskrybentow(self) -> int:
        with self._blok_sub:
            return len(self._subskrybenci)

    def rozglos(self, zdarzenie: dict) -> None:
        """Wysyła zdarzenie do wszystkich klientów; martwych usuwa."""
        with self._blok_sub:
            cele = list(self._subskrybenci.items())
        martwe = []
        for ident, wyslij in cele:
            try:
                wyslij(zdarzenie)
            except Exception:
                martwe.append(ident)
        if martwe:
            with self._blok_sub:
                for ident in martwe:
                    self._subskrybenci.pop(ident, None)

    # ── zgłaszanie poleceń (do kolejki) ────────────────────────────────────
    def zglos_polecenie(self, tekst: str, katalog: str | None,
                        klient: str) -> tuple[str | None, int]:
        """Dokłada polecenie do kolejki. Zwraca (id_biegu, pozycja) albo
        (None, -1), gdy kolejka jest pełna (limit)."""
        if self._limit_kolejki and self._kolejka.qsize() >= self._limit_kolejki:
            return None, -1
        id_biegu = f'b{next(self._licznik):06d}'
        katalog = katalog or self.konfig.katalog_domyslny
        pozycja = self._kolejka.qsize() + (1 if self._aktywny_bieg else 0)
        self._kolejka.put({'id': id_biegu, 'tekst': tekst,
                           'katalog': katalog, 'klient': klient})
        return id_biegu, pozycja

    def przerwij_biezacy(self) -> bool:
        """Sygnalizuje przerwanie trwającego biegu (jeśli jest)."""
        if self._aktywny_bieg:
            self._stop.set()
            return True
        return False

    # ── stan / historia ────────────────────────────────────────────────────
    def sesja_id(self) -> str | None:
        return self._sesja_id

    def stan(self) -> dict:
        return {
            'silnik': self.konfig.silnik,
            'sesja': self._sesja_id,
            'zyje': bool(self._silnik and self._silnik.zyje),
            'aktywny_bieg': self._aktywny_bieg,
            'w_kolejce': self._kolejka.qsize(),
            'katalog': self._katalog_biezacy,
            'subskrybenci': self.liczba_subskrybentow()}

    def zdrowie(self) -> dict:
        """Health-check usługi: żywotność silnika, kolejka, restarty, sesja."""
        zyje = bool(self._silnik and self._silnik.zyje)
        w_kolejce = self._kolejka.qsize()
        return {
            'ok': True,
            'silnik_zyje': zyje,
            'sesja': self._sesja_id,
            'aktywny_bieg': self._aktywny_bieg,
            'w_kolejce': w_kolejce,
            'limit_kolejki': self._limit_kolejki,
            'kolejka_pelna': bool(self._limit_kolejki
                                  and w_kolejce >= self._limit_kolejki),
            'subskrybenci': self.liczba_subskrybentow(),
            'restarty_silnika': self._liczba_restartow_silnika,
            'ostatni_bieg_ts': self._ostatni_bieg_ts,
            'watek_roboczy_zyje': self._watek.is_alive()}

    def historia(self) -> list:
        return list(self._historia)

    # ── autonomia: harmonogram (F6) ────────────────────────────────────────
    def harmonogram_lista(self) -> dict:
        if self.harmonogram is None:
            return {'wlaczony': False, 'zadania': [], 'wyzwalacze': {},
                    'bledy': ['Moduł harmonogramu niedostępny.']}
        return self.harmonogram.lista()

    def harmonogram_ustaw(self, dane: dict) -> dict:
        if self.harmonogram is None:
            return {'ok': False, 'blad': 'Moduł harmonogramu niedostępny.'}
        return self.harmonogram.ustaw(dane)

    # ── zapewnienie żywej sesji (get-or-recreate) ──────────────────────────
    def _zapewnij_silnik(self, katalog: str):
        with self._blok_silnik:
            zgodny = (self._silnik is not None and self._silnik.zyje
                      and self._katalog_biezacy == katalog)
            if zgodny:
                return self._silnik
            if self._silnik is not None:
                try:
                    self._silnik.zamknij(timeout=3)
                except Exception:
                    pass
            # Odtworzenie procesu (po awarii/zmianie katalogu) z zapisanym
            # session_id → kontynuacja tej samej rozmowy i pamięci modelu.
            if self._sesja_id:
                self._liczba_restartow_silnika += 1
            self._silnik = self._utworz_silnik(katalog, resume=self._sesja_id)
            self._silnik.start()
            self._katalog_biezacy = katalog
            return self._silnik

    def _utworz_silnik(self, katalog: str, resume: str | None):
        if self.konfig.silnik == 'claude':
            # Program, model, narzędzia i ustawienia daje miejsce Code CLI pilot/eadmin-core, pobierane przy każdym
            # (od)tworzeniu procesu; niedostępne miejsce kończy bieg błędem widocznym dla klientów.
            miejsce = miejsce_code_cli.wczytaj(MIEJSCE_CODE_CLI)
            return silnik_mod.SilnikClaude(
                katalog,
                miejsce=miejsce,
                system_prompt_file=self.konfig.plik_promptu,
                resume=resume,
                env=silnik_mod.srodowisko_claude(
                    self.konfig.config_dir_claude,
                    self.konfig.plik_tokenu_claude,
                    miejsce.zmienne_biegu()))
        return silnik_mod.SilnikAtrapa(katalog, resume=resume)

    # ── pętla robocza: jeden bieg naraz ────────────────────────────────────
    def _petla_robocza(self) -> None:
        while True:
            zadanie = self._kolejka.get()
            self._aktywny_bieg = zadanie['id']
            self._stop.clear()
            self.rozglos({'typ': 'start', 'id_biegu': zadanie['id'],
                          'katalog': zadanie['katalog'],
                          'klient': zadanie['klient']})
            czas_start = time.monotonic()
            try:
                self._wykonaj(zadanie, czas_start)
            except Exception as blad:
                self.rozglos({'typ': 'blad', 'id_biegu': zadanie['id'],
                              'kod': 'wyjatek', 'komunikat': str(blad)})
                self._historia.append({
                    'id': zadanie['id'], 'polecenie': zadanie['tekst'][:200],
                    'ok': False, 'komunikat': str(blad),
                    'czas': int(time.time())})
            finally:
                self._aktywny_bieg = None

    def _wykonaj(self, zadanie: dict, czas_start: float) -> None:
        id_biegu = zadanie['id']
        try:
            silnik = self._zapewnij_silnik(zadanie['katalog'])
        except Exception as blad:
            self.rozglos({'typ': 'blad', 'id_biegu': id_biegu,
                          'kod': 'silnik_start', 'komunikat': str(blad)})
            self._historia.append({'id': id_biegu,
                                   'polecenie': zadanie['tekst'][:200],
                                   'ok': False, 'komunikat': str(blad),
                                   'czas': int(time.time())})
            return

        silnik.wyslij(zadanie['tekst'])
        fragmenty: list[str] = []
        stderr_ogon: list[str] = []
        limit_s = self.konfig.limit_s
        koniec = time.monotonic() + limit_s

        while True:
            pozostalo = koniec - time.monotonic()
            if pozostalo <= 0:
                self.rozglos({'typ': 'blad', 'id_biegu': id_biegu,
                              'kod': 'limit',
                              'komunikat': f'Przekroczono limit {limit_s} s.'})
                self._ubij_silnik()
                self._zapisz_historie(id_biegu, zadanie, False,
                                      f'limit {limit_s} s')
                return
            if self._stop.is_set():
                self.rozglos({'typ': 'blad', 'id_biegu': id_biegu,
                              'kod': 'przerwano',
                              'komunikat': 'Bieg przerwany przez operatora.'})
                self._ubij_silnik()
                self._zapisz_historie(id_biegu, zadanie, False, 'przerwano')
                return
            try:
                typ, dane = silnik.kolejka.get(timeout=min(pozostalo, 1.0))
            except queue.Empty:
                if not silnik.zyje:
                    # proces padł bez zdarzenia 'martwy' na kolejce — dopchnij
                    continue
                continue

            if typ == 'text':
                fragmenty.append(dane.get('tekst', ''))
                self.rozglos({'typ': 'delta', 'id_biegu': id_biegu,
                              'tekst': dane.get('tekst', '')})
            elif typ == 'myslenie':
                self.rozglos({'typ': 'myslenie', 'id_biegu': id_biegu,
                              'tekst': dane.get('tekst', '')})
            elif typ == 'narzedzie':
                self.rozglos({'typ': 'narzedzie', 'id_biegu': id_biegu,
                              'nazwa': dane.get('nazwa'),
                              'wejscie': dane.get('wejscie')})
            elif typ == 'init':
                self._zapamietaj_sesje(dane.get('sesja'))
            elif typ == 'stderr':
                stderr_ogon.append(str(dane.get('linia', '')))
                del stderr_ogon[:-40]
            elif typ == 'wynik':
                wynik = dane if isinstance(dane, dict) else {}
                if (wynik.get('is_error') and not fragmenty
                        and zadanie.get('_proby_kont', 0) + 1 < len(self.konfig.config_diry_claude)
                        and _odmowa_konta(str(wynik.get('result') or '') + ' '.join(stderr_ogon))):
                    # Limit albo odmowa konta: kolejne konto z rotacji, nowa sesja
                    # (historia rozmowy jest w katalogu poprzedniego profilu).
                    zadanie['_proby_kont'] = zadanie.get('_proby_kont', 0) + 1
                    nowy = self.konfig.nastepne_konto_claude()
                    print(f'[rdzeń] zmiana konta Claude -> {os.path.basename(nowy)}', file=sys.stderr)
                    self._ubij_silnik()
                    self._sesja_id = None
                    return self._wykonaj(zadanie, czas_start)
                self._zapamietaj_sesje(wynik.get('session_id'))
                ok = not wynik.get('is_error')
                tekst = wynik.get('result') or ''.join(fragmenty)
                self.rozglos({
                    'typ': 'wynik', 'id_biegu': id_biegu, 'ok': ok,
                    'tekst': tekst, 'sesja': self._sesja_id,
                    'koszt_usd': wynik.get('total_cost_usd'),
                    'tury': wynik.get('num_turns'),
                    'czas_s': round(time.monotonic() - czas_start, 1)})
                self._zapisz_historie(
                    id_biegu, zadanie, ok, None, tekst,
                    koszt_usd=wynik.get('total_cost_usd'),
                    tury=wynik.get('num_turns'),
                    czas_s=round(time.monotonic() - czas_start, 1))
                return
            elif typ == 'martwy':
                ogon = ' '.join(x for x in stderr_ogon if x).strip()[-400:]
                komunikat = ('Proces silnika zakończył się bez wyniku'
                             + (f': {ogon}' if ogon else '.'))
                self.rozglos({'typ': 'blad', 'id_biegu': id_biegu,
                              'kod': 'silnik_padl', 'komunikat': komunikat})
                with self._blok_silnik:
                    self._silnik = None
                self._zapisz_historie(id_biegu, zadanie, False, komunikat)
                return
            # 'surowe' i inne — ignorujemy (mapowane zdarzenia wystarczą)

    def _ubij_silnik(self) -> None:
        with self._blok_silnik:
            if self._silnik is not None:
                try:
                    self._silnik.zamknij(timeout=3)
                except Exception:
                    pass
                self._silnik = None

    def _zapisz_historie(self, id_biegu, zadanie, ok, komunikat,
                         tekst: str | None = None, *, koszt_usd=None,
                         tury=None, czas_s=None) -> None:
        self._ostatni_bieg_ts = int(time.time())
        self._historia.append({
            'id': id_biegu, 'polecenie': zadanie['tekst'][:200],
            'katalog': zadanie['katalog'], 'klient': zadanie['klient'],
            'ok': ok, 'komunikat': komunikat,
            'odpowiedz': (tekst or '')[:200], 'sesja': self._sesja_id,
            'czas': self._ostatni_bieg_ts})
        # Trwały dziennik biegów (jsonl, bez sekretów).
        if self.dziennik is not None:
            klient = zadanie.get('klient') or ''
            rola = klient.split('/', 1)[1].split('(', 1)[0] if '/' in klient \
                else None
            try:
                self.dziennik.bieg(
                    id_biegu=id_biegu, polecenie=zadanie['tekst'],
                    katalog=zadanie['katalog'], klient=klient, rola=rola,
                    ok=bool(ok), komunikat=komunikat, odpowiedz=tekst,
                    sesja=self._sesja_id, koszt_usd=koszt_usd, tury=tury,
                    czas_s=czas_s)
            except Exception:
                pass
