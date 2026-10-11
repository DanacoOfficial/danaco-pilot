#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""danaco-eadmin-core — CENTRALNY RDZEŃ e-Administratora (model M1, PoC).

Usługa na serwerze danaco-server. Utrzymuje JEDNĄ trwałą sesję Claude Code i
wystawia WebSocket API, do którego łączą się klienci (przeglądarka Danaco Lynx,
poczta Danaco Mail, aplikacja mobilna) na WSPÓLNEJ, otwartej sesji i pamięci.

Bezpieczeństwo nasłuchu: WYŁĄCZNIE 127.0.0.1 (lokalnie).
NIGDY 0.0.0.0. Autoryzacja klientów: współdzielony token z pliku
konfiguracja/token (wymagany w uzgodnieniu aplikacyjnym).

Uruchomienie:
    python3 serwer.py [--port 8790] [--host 127.0.0.1]
                      [--silnik claude|atrapa] [--katalog /danaco-server/danaco-projects]
                      [--limit-s 600]

Zależności: wyłącznie biblioteka standardowa (konwencja Huba).
"""
from __future__ import annotations

import argparse
import os
import secrets
import socket
import ssl
import sys
import threading
import urllib.parse
from pathlib import Path

import ws_protokol as ws
from dziennik import Dziennik
from klienci import Klienci
from pamiec import Pamiec
from rdzen import RdzenEAdmin

WERSJA = '0.2-utw'
BAZA = Path(__file__).resolve().parent
KATALOG_KONFIG = BAZA / 'konfiguracja'
KATALOG_DZIENNIKA = BAZA / 'dziennik'
PLIK_TOKENU = KATALOG_KONFIG / 'token'
PLIK_KLIENTOW = KATALOG_KONFIG / 'klienci.json'
PLIK_SESJI = KATALOG_KONFIG / 'ostatnia-sesja'
PLIK_HARMONOGRAM = KATALOG_KONFIG / 'harmonogram.json'
# mTLS (obrona w głębi) — materiał kryptograficzny.
KATALOG_TLS = KATALOG_KONFIG / 'tls'

# Domyślny nasłuch: wyłącznie pętla lokalna.
HOSTY_DOMYSLNE = ['127.0.0.1']
# Konto e-Administratora (poświadczenia Claude) — jak w hub_eadmin.py.
CONFIG_DIR_CLAUDE_DOMYSLNY = '/danaco-server/danaco-projects/danaco-pilot/environments/production/app/aplikacja/.claude-eadmin'
# Wspólna pamięć — ta sama warstwa co e-Admin (w PoC tylko do odczytu).
PAMIEC_DOMYSLNA = '/danaco-server/danaco-projects/danaco-pilot/environments/production/app/aplikacja/pamiec-eadmin'


# ── prompt systemowy i ustawienia (RO) dla trybu 'claude' ───────────────────
PROMPT_SYSTEMOWY = (
    'Jesteś Danaco Pilotem (dawniej e-Administrator) działającym w centralnym rdzeniu '
    '(danaco-eadmin-core). Pracujesz na wspólnej, trwałej sesji dostępnej z '
    'przeglądarki Danaco Lynx, poczty Danaco Mail i aplikacji mobilnej. '
    'Odpowiadasz zwięźle i po polsku. Gdy poproszą Cię „napisz PONG", '
    'odpowiedz dokładnie: PONG.')
# Profil roboczy silnika (2026-07-31, polecenie Operatora „wszystko powinienes
# miec"): pełne narzędzia — bramką pozostają role klientów WS (obserwator=RO)
# oraz mTLS i tokeny na kanale.
# 2026-09-29 (polecenie Właściciela): narzędzia MCP katalogu programów
# danaco-nexus (wtyczka danaco-plugin w profilu) i Playwright na danaco-nexus.
USTAWIENIA_RO = (
    '{"permissions":{"allow":["Read","Grep","Glob","Write","Edit",'
    '"NotebookEdit","Bash","mcp__plugin_danaco-plugin_danaco-programy",'
    '"mcp__playwright"],"deny":[]}}')


class Konfiguracja:
    """Zebrane parametry usługi (z argumentów, środowiska i plików)."""

    def __init__(self, args):
        self.port = args.port
        self.hosty = args.host or list(HOSTY_DOMYSLNE)
        self.silnik = args.silnik
        self.katalog_domyslny = args.katalog
        self.limit_s = args.limit_s
        self.limit_kolejki = args.limit_kolejki
        self.model = args.model or ''
        # Ścieżki utwardzenia (nadpisywalne przez środowisko/argumenty).
        self.plik_klientow = args.klienci or str(PLIK_KLIENTOW)
        self.katalog_dziennika = args.dziennik or str(KATALOG_DZIENNIKA)
        self.plik_sesji = str(PLIK_SESJI)
        # Autonomia (F6): plik harmonogramu + katalog bazowy (dla inboxu
        # wyzwalaczy podanego ścieżką względną). Nadpisywalne środowiskiem.
        self.plik_harmonogram = (args.harmonogram
                                 or os.environ.get('DANACO_EADMIN_HARMONOGRAM',
                                                   '')
                                 or str(PLIK_HARMONOGRAM))
        self.katalog_bazowy = str(BAZA)
        self.program_claude = (os.environ.get('DANACO_HUB_CLAUDE', '').strip()
                               or 'claude')
        self.config_dir_claude = os.environ.get(
            'DANACO_EADMIN_CONFIG_DIR', CONFIG_DIR_CLAUDE_DOMYSLNY)
        # Osobny plik oauth-token (opcjonalny) — jeśli brak, poświadczenia
        # bierze z config_dir_claude/.credentials.json.
        token_c = Path(self.config_dir_claude) / 'oauth-token'
        self.plik_tokenu_claude = str(token_c) if token_c.is_file() else None
        # Rotacja kont (07.10.2026): DANACO_EADMIN_CONFIG_DIRY = katalogi profili
        # po przecinku; przy limicie albo odmowie konta rdzeń przechodzi na kolejny.
        self.config_diry_claude = [k.strip() for k in os.environ.get(
            'DANACO_EADMIN_CONFIG_DIRY', '').split(',') if k.strip()] \
            or [self.config_dir_claude]
        self.katalog_pamieci = os.environ.get('DANACO_EADMIN_PAMIEC',
                                              PAMIEC_DOMYSLNA)
        # ── mTLS (DOMYŚLNIE WYŁĄCZONE — włącza świadomie Operator) ──────────
        # Po włączeniu (--tls) każdy klient MUSI okazać certyfikat podpisany
        # lokalnym CA (konfiguracja/tls/ca.crt); token pozostaje drugą warstwą.
        self.tls = bool(args.tls)
        self.tls_katalog = args.tls_katalog or str(KATALOG_TLS)
        self.token = self._wczytaj_lub_utworz_token()
        # Pliki pomocnicze silnika Claude (prompt + ustawienia RO) — jednorazowo.
        self.plik_promptu = None
        self.plik_ustawien = None
        if self.silnik == 'claude':
            # Prompt bazowy + KONTEKST KOMPETENCJI z biblioteki /danaco-server/danaco-projects/danaco-pilot/environments/production/app/eadmin-skille
            # (ładowarka jest warstwą wyłącznie odczytu; awaria biblioteki nie może
            # zatrzymać rdzenia — wtedy zostaje sam prompt bazowy).
            prompt = PROMPT_SYSTEMOWY
            try:
                kat_skilli = os.environ.get('DANACO_EADMIN_SKILLE',
                                            '/danaco-server/danaco-projects/danaco-pilot/environments/production/app/eadmin-skille')
                if kat_skilli not in sys.path:
                    sys.path.insert(0, kat_skilli)
                from ladowarka import BibliotekaKompetencji
                biblio = BibliotekaKompetencji()
                biblio.wykryj()
                blok = biblio.kontekst_systemowy()
                if blok:
                    prompt = prompt + '\n\n' + blok
            except Exception as exc:                       # noqa: BLE001
                print(f'[rdzeń] biblioteka kompetencji niedostępna: {exc}',
                      file=sys.stderr)
            self.plik_promptu = str(self._zapisz_pomocniczy(
                'system-prompt.txt', prompt))
            self.plik_ustawien = str(self._zapisz_pomocniczy(
                'ustawienia-ro.settings.json', USTAWIENIA_RO))

    def nastepne_konto_claude(self) -> str:
        """Przełącza config_dir_claude na kolejny profil z listy rotacji."""
        lista = self.config_diry_claude
        i = lista.index(self.config_dir_claude) if self.config_dir_claude in lista else -1
        self.config_dir_claude = lista[(i + 1) % len(lista)]
        token_c = Path(self.config_dir_claude) / 'oauth-token'
        self.plik_tokenu_claude = str(token_c) if token_c.is_file() else None
        return self.config_dir_claude

    def _wczytaj_lub_utworz_token(self) -> str:
        KATALOG_KONFIG.mkdir(parents=True, exist_ok=True)
        if PLIK_TOKENU.is_file():
            tok = PLIK_TOKENU.read_text(encoding='utf-8').strip()
            if tok:
                return tok
        tok = secrets.token_urlsafe(32)
        PLIK_TOKENU.write_text(tok + '\n', encoding='utf-8')
        try:
            os.chmod(PLIK_TOKENU, 0o600)
        except OSError:
            pass
        return tok

    def _zapisz_pomocniczy(self, nazwa: str, tresc: str) -> Path:
        KATALOG_KONFIG.mkdir(parents=True, exist_ok=True)
        sciezka = KATALOG_KONFIG / nazwa
        sciezka.write_text(tresc, encoding='utf-8')
        return sciezka


class Serwer:
    def __init__(self, konfig: Konfiguracja):
        self.konfig = konfig
        self.dziennik = Dziennik(konfig.katalog_dziennika)
        self.rdzen = RdzenEAdmin(konfig, dziennik=self.dziennik)
        self.pamiec = Pamiec(konfig.katalog_pamieci)
        # Rejestr klientów z rolami; domyślny token = operator (wsteczna kompat.).
        self.klienci = Klienci(konfig.plik_klientow,
                               token_domyslny=konfig.token,
                               nazwa_domyslna='domyslny',
                               rola_domyslna='operator')
        for blad in self.klienci.bledy:
            print(f'[rdzeń] klienci.json: {blad}', file=sys.stderr)
        print(f'[rdzeń] uwierzytelnianie: {self.klienci.liczba()} '
              f'wpis(ów) (w tym token domyślny)', file=sys.stderr)
        self._licznik_klientow = 0
        self._blok_licznik = threading.Lock()
        # Kontekst mTLS (None = nasłuch czystym WS, stan dotychczasowy).
        self._ssl_ctx = self._zbuduj_kontekst_tls() if konfig.tls else None

    # ── mTLS ────────────────────────────────────────────────────────────────
    def _zbuduj_kontekst_tls(self) -> 'ssl.SSLContext':
        """Buduje kontekst TLS z WYMAGANYM certyfikatem klienta (mTLS).

        Materiał: konfiguracja/tls/{serwer.crt,serwer.klucz,ca.crt}.
        Brak któregokolwiek pliku = twardy błąd startu (świadome włączenie
        wymaga kompletnego materiału; nigdy nie startujemy „TLS bez weryfikacji").
        """
        kat = Path(self.konfig.tls_katalog)
        cert = kat / 'serwer.crt'
        klucz = kat / 'serwer.klucz'
        ca = kat / 'ca.crt'
        for plik in (cert, klucz, ca):
            if not plik.is_file():
                print(f'[rdzeń] BŁĄD mTLS: brak pliku {plik}', file=sys.stderr)
                sys.exit(1)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(certfile=str(cert), keyfile=str(klucz))
        ctx.load_verify_locations(cafile=str(ca))
        ctx.verify_mode = ssl.CERT_REQUIRED   # klient MUSI okazać certyfikat
        print(f'[rdzeń] mTLS WŁĄCZONE (CA: {ca})', file=sys.stderr)
        return ctx

    # ── nasłuch ─────────────────────────────────────────────────────────────
    def uruchom(self) -> None:
        gniazda = []
        for host in self.konfig.hosty:
            if host in ('0.0.0.0', '::', ''):
                print(f'[rdzeń] ODMOWA nasłuchu na {host!r} — zabronione '
                      f'(dozwolone: adresy interfejsów, domyślnie 127.0.0.1).', file=sys.stderr)
                continue
            try:
                gn = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                gn.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                gn.bind((host, self.konfig.port))
                gn.listen(64)
                gniazda.append((host, gn))
                schemat = 'wss (mTLS)' if self._ssl_ctx else 'ws'
                print(f'[rdzeń] nasłuch {schemat}://{host}:{self.konfig.port}')
            except OSError as blad:
                # np. adres nieprzypisany w środowisku testowym — ostrzeż,
                # kontynuuj (nie wywalaj usługi).
                print(f'[rdzeń] pominięto {host}:{self.konfig.port} — {blad}',
                      file=sys.stderr)
        if not gniazda:
            print('[rdzeń] BŁĄD: brak działającego nasłuchu.', file=sys.stderr)
            sys.exit(1)
        print(f'[rdzeń] silnik={self.konfig.silnik} '
              f'wersja={WERSJA} GOTOWY', flush=True)
        watki = []
        for host, gn in gniazda:
            w = threading.Thread(target=self._petla_akceptacji,
                                 args=(host, gn), daemon=True)
            w.start()
            watki.append(w)
        try:
            for w in watki:
                w.join()
        except KeyboardInterrupt:
            print('[rdzeń] zatrzymanie.', file=sys.stderr)

    def _petla_akceptacji(self, host: str, gn: socket.socket) -> None:
        while True:
            try:
                sock, adres = gn.accept()
            except OSError:
                break
            with self._blok_licznik:
                self._licznik_klientow += 1
                ident = f'k{self._licznik_klientow:06d}@{host}'
            threading.Thread(target=self._obsluz, args=(sock, ident),
                             daemon=True).start()

    # ── obsługa jednego klienta ─────────────────────────────────────────────
    def _obsluz(self, sock: socket.socket, ident: str) -> None:
        pol = None
        zarejestrowany = False
        # mTLS: uzgodnienie TLS per połączenie (w wątku klienta, żeby wolny
        # albo złośliwy handshake nie blokował pętli akceptacji). Klient bez
        # ważnego certyfikatu podpisanego naszym CA jest odrzucany tutaj.
        if self._ssl_ctx is not None:
            try:
                sock.settimeout(10)
                sock = self._ssl_ctx.wrap_socket(sock, server_side=True)
                sock.settimeout(None)
            except (ssl.SSLError, OSError) as blad:
                print(f'[rdzeń] mTLS: odrzucono {ident} — {blad}',
                      file=sys.stderr)
                try:
                    sock.close()
                except OSError:
                    pass
                return
        try:
            strumien, linia_startowa, _naglowki = ws.uzgodnij_serwer(sock)
            pol = ws.PolaczenieWS(sock, strumien, maskuj=False)
            # Token można podać w zapytaniu (?token=...) — wygoda dla klienta.
            token_url = self._token_z_url(linia_startowa)
            tozsamosc = self.klienci.uwierzytelnij(token_url)
            if tozsamosc is not None:
                self._zaloguj(pol, ident, tozsamosc)
                zarejestrowany = True
            while True:
                wiad = pol.odbierz_json()
                if wiad is None:
                    break
                if not isinstance(wiad, dict):
                    continue
                if tozsamosc is None:
                    if wiad.get('typ') == 'uwierzytelnij':
                        tozsamosc = self.klienci.uwierzytelnij(
                            wiad.get('token'))
                    if tozsamosc is not None:
                        self._zaloguj(pol, ident, tozsamosc)
                        zarejestrowany = True
                    else:
                        pol.wyslij_json({'typ': 'blad', 'kod': 'autoryzacja',
                                         'komunikat': 'Wymagany poprawny token '
                                         '(pole uwierzytelnij).'})
                        break
                    continue
                self._obsluz_wiadomosc(wiad, pol, ident, tozsamosc)
        except (ws.BladWS, OSError):
            pass
        finally:
            if zarejestrowany:
                self.rdzen.usun_subskrybenta(ident)
            if pol is not None:
                pol.zamknij()
            else:
                try:
                    sock.close()
                except OSError:
                    pass

    def _token_z_url(self, linia_startowa: str) -> str:
        try:
            sciezka = linia_startowa.split(' ')[1]
        except IndexError:
            return ''
        rozbior = urllib.parse.urlparse(sciezka)
        return urllib.parse.parse_qs(rozbior.query).get('token', [''])[0]

    def _zaloguj(self, pol: 'ws.PolaczenieWS', ident: str, tozsamosc) -> None:
        self.rdzen.dodaj_subskrybenta(ident, pol.wyslij_json)
        pol.wyslij_json({'typ': 'powitanie', 'ok': True, 'wersja': WERSJA,
                         'silnik': self.konfig.silnik,
                         'sesja': self.rdzen.sesja_id(),
                         'klient': ident,
                         'nazwa': tozsamosc.nazwa, 'rola': tozsamosc.rola})

    @staticmethod
    def _zdolnosc(wiad: dict) -> str:
        """Mapuje wiadomość na wymaganą zdolność (do sprawdzenia roli)."""
        typ = wiad.get('typ')
        if typ == 'pamiec':
            akcja = wiad.get('akcja', 'lista')
            if akcja in ('lista', 'czytaj'):
                return 'pamiec_czytaj'
            if akcja in ('zapisz', 'zapis'):
                return 'pamiec_zapis'
            return 'pamiec_czytaj'
        return str(typ or '')

    def _obsluz_wiadomosc(self, wiad: dict, pol: 'ws.PolaczenieWS',
                          ident: str, tozsamosc) -> None:
        typ = wiad.get('typ')
        # Kontrola uprawnień per rola (obserwator = tylko odczyt).
        zdolnosc = self._zdolnosc(wiad)
        if zdolnosc and not tozsamosc.wolno(zdolnosc):
            pol.wyslij_json({'typ': 'blad', 'kod': 'brak_uprawnien',
                             'komunikat': f'Rola {tozsamosc.rola!r} nie ma '
                             f'uprawnienia do „{typ}".'})
            return
        if typ == 'polecenie':
            tekst = str(wiad.get('tekst') or '').strip()
            if not tekst:
                pol.wyslij_json({'typ': 'blad', 'kod': 'puste',
                                 'komunikat': 'Puste polecenie.'})
                return
            katalog = wiad.get('katalog')
            klient_etykieta = f'{tozsamosc.nazwa}/{tozsamosc.rola}({ident})'
            id_biegu, pozycja = self.rdzen.zglos_polecenie(
                tekst, katalog, klient_etykieta)
            if id_biegu is None:
                pol.wyslij_json({'typ': 'blad', 'kod': 'kolejka_pelna',
                                 'komunikat': f'Kolejka pełna (limit '
                                 f'{self.konfig.limit_kolejki}).'})
                return
            pol.wyslij_json({'typ': 'przyjeto', 'id_biegu': id_biegu,
                             'pozycja_w_kolejce': pozycja})
        elif typ == 'stan':
            pol.wyslij_json({'typ': 'stan', 'dane': self.rdzen.stan()})
        elif typ == 'zdrowie':
            pol.wyslij_json({'typ': 'zdrowie', 'dane': self.rdzen.zdrowie()})
        elif typ == 'historia':
            pol.wyslij_json({'typ': 'historia',
                             'wpisy': self.rdzen.historia()})
        elif typ == 'pamiec':
            self._obsluz_pamiec(wiad, pol, tozsamosc)
        elif typ == 'harmonogram_lista':
            pol.wyslij_json({'typ': 'harmonogram_lista',
                             'dane': self.rdzen.harmonogram_lista()})
        elif typ == 'harmonogram_ustaw':
            # Kontrola roli (operator) już przeszła przez _zdolnosc wyżej.
            konfig_h = (wiad.get('dane') if isinstance(wiad.get('dane'), dict)
                        else wiad.get('harmonogram'))
            wynik = self.rdzen.harmonogram_ustaw(konfig_h or {})
            if wynik.get('ok'):
                self.dziennik.zapisz({
                    'zdarzenie': 'harmonogram_ustaw',
                    'klient': tozsamosc.nazwa, 'rola': tozsamosc.rola,
                    'zadan': wynik.get('zadan'),
                    'wlaczony': wynik.get('wlaczony')})
            pol.wyslij_json({'typ': 'harmonogram_ustaw', 'dane': wynik})
        elif typ == 'stop':
            przerwano = self.rdzen.przerwij_biezacy()
            pol.wyslij_json({'typ': 'stop', 'przerwano': przerwano})
        elif typ == 'ping':
            pol.wyslij_json({'typ': 'pong'})
        else:
            pol.wyslij_json({'typ': 'blad', 'kod': 'nieznany_typ',
                             'komunikat': f'Nieznany typ wiadomości: {typ!r}.'})

    def _obsluz_pamiec(self, wiad: dict, pol: 'ws.PolaczenieWS',
                       tozsamosc) -> None:
        akcja = wiad.get('akcja', 'lista')
        if akcja == 'lista':
            pol.wyslij_json({'typ': 'pamiec', 'akcja': 'lista',
                             'dane': self.pamiec.lista()})
        elif akcja == 'czytaj':
            pol.wyslij_json({'typ': 'pamiec', 'akcja': 'czytaj',
                             'dane': self.pamiec.czytaj(wiad.get('nazwa'))})
        elif akcja in ('zapisz', 'zapis'):
            wynik = self.pamiec.zapisz(
                wiad.get('nazwa'), wiad.get('tresc') or '',
                tytul=wiad.get('tytul'), autor=tozsamosc.nazwa,
                nadpisz=bool(wiad.get('nadpisz')))
            if wynik.get('ok'):
                self.dziennik.zapisz({
                    'zdarzenie': 'pamiec_zapis', 'nazwa': wynik.get('nazwa'),
                    'klient': tozsamosc.nazwa, 'rola': tozsamosc.rola,
                    'rozmiar_b': wynik.get('rozmiar_b')})
            pol.wyslij_json({'typ': 'pamiec', 'akcja': 'zapisz', 'dane': wynik})
        else:
            pol.wyslij_json({'typ': 'blad', 'kod': 'pamiec_akcja',
                             'komunikat': f'Nieznana akcja pamięci: {akcja!r}.'})


def _parsuj_argumenty(argv):
    p = argparse.ArgumentParser(description='danaco-eadmin-core (rdzeń M1)')
    p.add_argument('--port', type=int,
                   default=int(os.environ.get('DANACO_EADMIN_PORT', '8790')))
    p.add_argument('--host', action='append',
                   help='Adres nasłuchu (można podać wiele). Domyślnie '
                        '127.0.0.1.')
    p.add_argument('--silnik', choices=('claude', 'atrapa'),
                   default=os.environ.get('DANACO_EADMIN_SILNIK', 'claude'))
    p.add_argument('--katalog',
                   default=os.environ.get('DANACO_EADMIN_KATALOG',
                                          '/danaco-server/danaco-projects'))
    p.add_argument('--limit-s', type=int,
                   default=int(os.environ.get('DANACO_EADMIN_LIMIT_S', '600')))
    p.add_argument('--limit-kolejki', type=int,
                   default=int(os.environ.get('DANACO_EADMIN_LIMIT_KOLEJKI',
                                              '100')),
                   help='Maks. liczba oczekujących poleceń w kolejce.')
    p.add_argument('--klienci',
                   default=os.environ.get('DANACO_EADMIN_KLIENCI', ''),
                   help='Ścieżka do klienci.json (role per token). Domyślnie '
                        'konfiguracja/klienci.json.')
    p.add_argument('--dziennik',
                   default=os.environ.get('DANACO_EADMIN_DZIENNIK', ''),
                   help='Katalog trwałego dziennika biegów (jsonl). Domyślnie '
                        'dziennik/.')
    p.add_argument('--model', default=os.environ.get('DANACO_EADMIN_MODEL', ''))
    # mTLS — DOMYŚLNIE WYŁĄCZONE; włączenie jest świadomą decyzją Operatora
    # (procedura „mTLS — włączenie" w README). Zmienna DANACO_EADMIN_TLS=1
    # pozwala włączyć przez środowisko (jednostka systemd) bez zmiany ExecStart.
    p.add_argument('--tls', action='store_true',
                   default=os.environ.get('DANACO_EADMIN_TLS', '') == '1',
                   help='Włącz mTLS (wss): wymagany certyfikat klienta '
                        'podpisany lokalnym CA. Domyślnie WYŁĄCZONE.')
    p.add_argument('--tls-katalog',
                   default=os.environ.get('DANACO_EADMIN_TLS_KATALOG', ''),
                   help='Katalog materiału TLS (serwer.crt, serwer.klucz, '
                        'ca.crt). Domyślnie konfiguracja/tls.')
    p.add_argument('--harmonogram',
                   default=os.environ.get('DANACO_EADMIN_HARMONOGRAM', ''),
                   help='Ścieżka do harmonogram.json (autonomia F6). Domyślnie '
                        'konfiguracja/harmonogram.json.')
    return p.parse_args(argv)


def main(argv=None) -> None:
    args = _parsuj_argumenty(argv if argv is not None else sys.argv[1:])
    konfig = Konfiguracja(args)
    Serwer(konfig).uruchom()


if __name__ == '__main__':
    main()
