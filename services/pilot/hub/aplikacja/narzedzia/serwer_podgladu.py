#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Serwer podglądu dla narzędzi kontroli.

Podaje katalog roboczy (albo wskazany kopią roboczą Gita) pod adresem
lokalnym, żeby narzędzia mogły otworzyć aplikację w przeglądarce bez
dotykania instancji produkcyjnej. Zerwane połączenia — przeglądarka
przerywa pobieranie przy przejściu między widokami — nie są tu usterką
i nie trafiają na wyjście.

Dwie rzeczy naśladują zachowanie serwera produkcyjnego, bo bez nich
pomiar ładunku kłamie o rząd wielkości:
  · /vault.json idzie BEZ pola ocr_text (serwer_hub.py, _serve_vault_slim) —
    plik na dysku waży 10,7 MiB, a przez sieć idzie 1,5 MiB;
  · odpowiedzi tekstowe idą spakowane gzipem, tak jak w produkcji.
"""
import gzip
import time
import http.server
import json
import socketserver
import threading
from pathlib import Path

PAKOWANE = {'.html', '.js', '.css', '.json', '.svg', '.txt', '.md'}

# Wykaz widoków globalnych — ten sam co GLOBAL_TABS w powłoce Huba.
# Narzędzia biorą go stąd, żeby pomiar nie obejmował ośmiu widoków wtedy,
# gdy aplikacja ma ich osiemnaście; audyt z 2026-09-09 mierzył piętnaście.
WIDOKI_GLOBALNE = [
    'pulpit', 'sprawy', 'wokanda', 'zadania', 'terminy', 'akta', 'notatki',
    'zarzadzenia', 'biblioteka', 'materialy-pom', 'wzory-pism',
    'pisma-robocze', 'edytor-pism', 'szablony', 'skaner', 'ustawienia',
    'konfiguracja-prompt', 'pozostale',
]

_vault_slim = {}


def _vault_odchudzony(sciezka: Path) -> bytes:
    """vault.json bez treści rozpoznanej z obrazu — tak jak serwuje produkcja."""
    znacznik = sciezka.stat().st_mtime
    if _vault_slim.get('mtime') != znacznik:
        dane = json.loads(sciezka.read_text(encoding='utf-8'))
        for sprawa in dane.get('cases') or []:
            for dokument in sprawa.get('dokumenty') or []:
                tekst = dokument.get('ocr_text')
                if tekst:
                    dokument['ocr_len'] = len(tekst)
                    dokument['ocr_text'] = ''
        _vault_slim['data'] = json.dumps(dane, ensure_ascii=False).encode('utf-8')
        _vault_slim['mtime'] = znacznik
    return _vault_slim['data']


def uruchom(katalog: Path, port: int, dom: Path | None = None) -> socketserver.TCPServer:
    """Startuje serwer w wątku pobocznym i zwraca jego uchwyt.

    `dom` wskazuje katalog, z którego dociągane są pliki nieobecne
    w `katalog` — dane runtime nie należą do repozytorium, więc kopia
    robocza Gita ich nie ma.
    """
    dom = dom or katalog

    class Obsluga(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(katalog), **kw)

        def translate_path(self, path):
            czysty = path.split('?')[0].split('#')[0]
            if czysty == '/':
                return str(katalog / 'DanacoHub.redesign.html')
            if czysty == '/favicon.ico':
                return str(katalog / 'assets' / 'favicon.ico')
            sciezka = Path(super().translate_path(path))
            if not sciezka.exists() and dom != katalog:
                try:
                    zapas = dom / sciezka.relative_to(katalog.resolve())
                except ValueError:
                    return str(sciezka)
                if zapas.exists():
                    return str(zapas)
            return str(sciezka)

        TYPY = {'.html': 'text/html; charset=utf-8',
                '.js': 'application/javascript; charset=utf-8',
                '.css': 'text/css; charset=utf-8',
                '.json': 'application/json; charset=utf-8',
                '.svg': 'image/svg+xml',
                '.txt': 'text/plain; charset=utf-8',
                '.md': 'text/markdown; charset=utf-8'}

        def do_GET(self):
            czysty = self.path.split('?')[0].split('#')[0]
            if czysty == '/vault.json':
                zrodlo = katalog / 'vault.json'
                if not zrodlo.exists():
                    zrodlo = dom / 'vault.json'
                if zrodlo.exists():
                    self._wyslij(_vault_odchudzony(zrodlo), 'application/json; charset=utf-8')
                    return
            plik = Path(self.translate_path(self.path))
            if plik.is_file() and plik.suffix.lower() in PAKOWANE:
                self._wyslij(plik.read_bytes(),
                             self.TYPY.get(plik.suffix.lower(), 'text/plain; charset=utf-8'),
                             plik.stat().st_mtime)
                return
            super().do_GET()

        def _wyslij(self, dane: bytes, typ: str, mtime: float = 0.0):
            # `Last-Modified` + `304` — tak samo jak serwer_hub.py dla plików
            # statycznych. Bez tego rig mierzy własne zachowanie pamięci
            # podręcznej, nie produkcyjne: kopia przeglądarki nigdy nie jest
            # rewalidowana, więc każdy wniosek o znacznikach `?v=` byłby fałszywy.
            naglowki = {'Content-Type': typ, 'Cache-Control': 'no-cache'}
            if mtime:
                znacznik = time.strftime('%a, %d %b %Y %H:%M:%S GMT',
                                         time.gmtime(mtime))
                if (self.headers.get('If-Modified-Since') or '').strip() == znacznik:
                    self.send_response(304)
                    self.send_header('Last-Modified', znacznik)
                    self.send_header('Cache-Control', 'no-cache')
                    self.end_headers()
                    return
                naglowki['Last-Modified'] = znacznik
            if 'gzip' in (self.headers.get('Accept-Encoding') or ''):
                dane = gzip.compress(dane, 6)
                naglowki['Content-Encoding'] = 'gzip'
            naglowki['Content-Length'] = str(len(dane))
            self.send_response(200)
            for k, v in naglowki.items():
                self.send_header(k, v)
            self.end_headers()
            try:
                self.wfile.write(dane)
            except (ConnectionResetError, BrokenPipeError):
                pass

        def log_message(self, *a):
            pass

        def handle_one_request(self):
            try:
                super().handle_one_request()
            except (ConnectionResetError, BrokenPipeError):
                self.close_connection = True

        def handle_error(self, *a):
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    serwer = socketserver.ThreadingTCPServer(('127.0.0.1', port), Obsluga)
    serwer.handle_error = lambda *a: None
    threading.Thread(target=serwer.serve_forever, daemon=True).start()
    return serwer
