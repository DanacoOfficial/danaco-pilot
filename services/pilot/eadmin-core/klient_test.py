#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Klient testowy CLI do rdzenia danaco-eadmin-core (smoke-test WS).

Łączy się przez WebSocket, uwierzytelnia tokenem, wysyła polecenie i drukuje
strumień zdarzeń (delta/wynik/błąd) aż do zakończenia biegu. Obsługuje też
komendy pomocnicze: --stan, --historia, --pamiec, --pamiec-czytaj NAZWA.

Przykłady:
    python3 klient_test.py --polecenie "napisz PONG"
    python3 klient_test.py --stan
    python3 klient_test.py --pamiec
    python3 klient_test.py --pamiec-czytaj README.md

Kod wyjścia: 0 = bieg zakończony wynikiem OK (albo komenda pomocnicza),
             1 = błąd/przerwanie.
"""
from __future__ import annotations

import argparse
import socket
import sys
import time
from pathlib import Path

import ws_protokol as ws

BAZA = Path(__file__).resolve().parent
PLIK_TOKENU = BAZA / 'konfiguracja' / 'token'


def _wczytaj_token(podany: str | None) -> str:
    if podany:
        return podany
    try:
        return PLIK_TOKENU.read_text(encoding='utf-8').strip()
    except OSError:
        return ''


def _polacz(host: str, port: int, prob: int = 20) -> socket.socket:
    """Łączy się, ponawiając (rdzeń może dopiero startować)."""
    ostatni = None
    for _ in range(prob):
        try:
            return socket.create_connection((host, port), timeout=5)
        except OSError as blad:
            ostatni = blad
            time.sleep(0.25)
    raise SystemExit(f'Nie udało się połączyć z {host}:{port} — {ostatni}')


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description='Klient testowy danaco-eadmin-core')
    p.add_argument('--host', default='127.0.0.1')
    p.add_argument('--port', type=int, default=8790)
    p.add_argument('--token', default=None)
    p.add_argument('--polecenie', default=None)
    p.add_argument('--katalog', default=None)
    p.add_argument('--stan', action='store_true')
    p.add_argument('--zdrowie', action='store_true')
    p.add_argument('--historia', action='store_true')
    p.add_argument('--pamiec', action='store_true')
    p.add_argument('--pamiec-czytaj', default=None)
    p.add_argument('--pamiec-zapisz', default=None,
                   help='Nazwa notatki do zapisu (użyj z --tresc).')
    p.add_argument('--tresc', default=None, help='Treść zapisywanej notatki.')
    p.add_argument('--tytul', default=None, help='Tytuł (H1) notatki.')
    p.add_argument('--nadpisz', action='store_true',
                   help='Pozwól nadpisać istniejącą notatkę.')
    p.add_argument('--harmonogram-lista', action='store_true',
                   help='Podgląd harmonogramu autonomii (F6).')
    p.add_argument('--harmonogram-ustaw', default=None,
                   help='Ścieżka do pliku JSON z konfiguracją harmonogramu '
                        '(wyślij jako harmonogram_ustaw; wymaga roli operator).')
    p.add_argument('--oczekuj', default=None,
                   help='Tekst, który musi wystąpić w wyniku (smoke-test).')
    args = p.parse_args(argv if argv is not None else sys.argv[1:])

    token = _wczytaj_token(args.token)
    if not token:
        print('BŁĄD: brak tokenu (podaj --token albo konfiguracja/token).',
              file=sys.stderr)
        return 1

    sock = _polacz(args.host, args.port)
    strumien = ws.uzgodnij_klient(sock, args.host, sciezka='/')
    pol = ws.PolaczenieWS(sock, strumien, maskuj=True)

    # uwierzytelnienie aplikacyjne
    pol.wyslij_json({'typ': 'uwierzytelnij', 'token': token})
    powitanie = pol.odbierz_json()
    if not powitanie or not powitanie.get('ok'):
        print(f'Autoryzacja nieudana: {powitanie}', file=sys.stderr)
        pol.zamknij()
        return 1
    print(f'[powitanie] {powitanie}')

    # komendy pomocnicze
    if args.stan:
        pol.wyslij_json({'typ': 'stan'})
        print('[stan]', pol.odbierz_json())
        pol.zamknij()
        return 0
    if args.zdrowie:
        pol.wyslij_json({'typ': 'zdrowie'})
        print('[zdrowie]', pol.odbierz_json())
        pol.zamknij()
        return 0
    if args.pamiec_zapisz:
        wiad = {'typ': 'pamiec', 'akcja': 'zapisz',
                'nazwa': args.pamiec_zapisz,
                'tresc': args.tresc if args.tresc is not None
                else 'Notatka testowa rdzenia.',
                'nadpisz': args.nadpisz}
        if args.tytul:
            wiad['tytul'] = args.tytul
        pol.wyslij_json(wiad)
        odp = pol.odbierz_json()
        print('[pamiec/zapisz]', odp)
        pol.zamknij()
        dane = (odp or {}).get('dane') or {}
        return 0 if dane.get('ok') else 1
    if args.harmonogram_lista:
        pol.wyslij_json({'typ': 'harmonogram_lista'})
        print('[harmonogram_lista]', pol.odbierz_json())
        pol.zamknij()
        return 0
    if args.harmonogram_ustaw:
        import json as _json
        try:
            dane = _json.loads(Path(args.harmonogram_ustaw)
                               .read_text(encoding='utf-8'))
        except (OSError, ValueError) as blad:
            print(f'BŁĄD: nie wczytano {args.harmonogram_ustaw}: {blad}',
                  file=sys.stderr)
            pol.zamknij()
            return 1
        pol.wyslij_json({'typ': 'harmonogram_ustaw', 'dane': dane})
        odp = pol.odbierz_json()
        print('[harmonogram_ustaw]', odp)
        pol.zamknij()
        return 0 if ((odp or {}).get('dane') or {}).get('ok') else 1
    if args.historia:
        pol.wyslij_json({'typ': 'historia'})
        print('[historia]', pol.odbierz_json())
        pol.zamknij()
        return 0
    if args.pamiec:
        pol.wyslij_json({'typ': 'pamiec', 'akcja': 'lista'})
        print('[pamiec]', pol.odbierz_json())
        pol.zamknij()
        return 0
    if args.pamiec_czytaj:
        pol.wyslij_json({'typ': 'pamiec', 'akcja': 'czytaj',
                         'nazwa': args.pamiec_czytaj})
        print('[pamiec/czytaj]', pol.odbierz_json())
        pol.zamknij()
        return 0

    # polecenie (bieg)
    tekst = args.polecenie or 'napisz PONG'
    wiad = {'typ': 'polecenie', 'tekst': tekst}
    if args.katalog:
        wiad['katalog'] = args.katalog
    pol.wyslij_json(wiad)
    print(f'[polecenie] wysłano: {tekst!r}')

    kod = 1
    zebrany_tekst = []
    while True:
        zdarzenie = pol.odbierz_json()
        if zdarzenie is None:
            print('[koniec] połączenie zamknięte przed wynikiem.',
                  file=sys.stderr)
            break
        typ = zdarzenie.get('typ')
        if typ == 'przyjeto':
            print(f'[przyjeto] id={zdarzenie.get("id_biegu")} '
                  f'pozycja={zdarzenie.get("pozycja_w_kolejce")}')
        elif typ == 'start':
            print(f'[start] id={zdarzenie.get("id_biegu")}')
        elif typ == 'delta':
            frag = zdarzenie.get('tekst', '')
            zebrany_tekst.append(frag)
            sys.stdout.write(frag)
            sys.stdout.flush()
        elif typ == 'myslenie':
            print(f'\n[myślenie] {zdarzenie.get("tekst", "")[:200]}')
        elif typ == 'narzedzie':
            print(f'\n[narzędzie] {zdarzenie.get("nazwa")} '
                  f'{zdarzenie.get("wejscie")}')
        elif typ == 'wynik':
            ok = zdarzenie.get('ok')
            tekst_w = zdarzenie.get('tekst', '')
            print(f'\n[wynik] ok={ok} sesja={zdarzenie.get("sesja")} '
                  f'tury={zdarzenie.get("tury")} '
                  f'koszt={zdarzenie.get("koszt_usd")} '
                  f'czas_s={zdarzenie.get("czas_s")}')
            print(f'[treść wyniku] {tekst_w!r}')
            calosc = tekst_w or ''.join(zebrany_tekst)
            if args.oczekuj and args.oczekuj not in calosc:
                print(f'[SMOKE] BŁĄD: oczekiwano {args.oczekuj!r} w wyniku.',
                      file=sys.stderr)
                kod = 1
            else:
                kod = 0 if ok else 1
            break
        elif typ == 'blad':
            print(f'\n[BŁĄD] kod={zdarzenie.get("kod")} '
                  f'{zdarzenie.get("komunikat")}', file=sys.stderr)
            kod = 1
            break
        else:
            print(f'[inne] {zdarzenie}')

    pol.zamknij()
    return kod


if __name__ == '__main__':
    sys.exit(main())
