#!/usr/bin/env python3
"""Serwer podglądu dla narzędzi kontroli.

Podaje katalog roboczy (albo wskazany kopią roboczą Gita) pod adresem
lokalnym, żeby narzędzia mogły otworzyć aplikację w przeglądarce bez
dotykania instancji produkcyjnej. Zerwane połączenia — przeglądarka
przerywa pobieranie przy przejściu między widokami — nie są tu usterką
i nie trafiają na wyjście.
"""
import http.server
import socketserver
import threading
from pathlib import Path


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
