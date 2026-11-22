# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Pośrednik podglądu: serwuje przebudowany moduł i przekazuje wywołania API
do działającego Huba. Pozwala sprawdzić moduł na ŻYWYM zapleczu, nie ruszając
produkcji — Hub nie wie o istnieniu tego katalogu.

Uruchomienie:  python3 posrednik.py [port]
"""
import http.server, os, socketserver, sys, urllib.error, urllib.request

KATALOG = '/danaco-server/danaco-projects/danaco-pilot/skrypty-audytu/przebudowa-modulu'
HUB = 'http://127.0.0.1:18765'
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8612

# Token usługowy pozwala pominąć logowanie — ten sam mechanizm, z którego
# korzystają kontrole modułu produkcyjnego.
def token():
    try:
        with open('/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/.env', encoding='utf-8') as f:
            for w in f:
                if w.startswith('DANACO_SERVICE_TOKEN='):
                    return w.split('=', 1)[1].strip().strip('"')
    except OSError:
        return None
    return None

TOKEN = token()


class Obsluga(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=KATALOG, **k)

    def log_message(self, *a):
        pass

    def _przekaz(self, tresc=None):
        cel = HUB + self.path
        naglowki = {'Content-Type': self.headers.get('Content-Type', 'application/json')}
        if TOKEN:
            naglowki['X-Danaco-Service'] = TOKEN
        zad = urllib.request.Request(cel, data=tresc, headers=naglowki, method=self.command)
        try:
            with urllib.request.urlopen(zad, timeout=30) as odp:
                dane = odp.read()
                self.send_response(odp.status)
                self.send_header('Content-Type', odp.headers.get('Content-Type', 'application/json'))
                self.send_header('Content-Length', str(len(dane)))
                self.end_headers()
                self.wfile.write(dane)
        except urllib.error.HTTPError as e:
            dane = e.read()
            self.send_response(e.code)
            self.send_header('Content-Length', str(len(dane)))
            self.end_headers()
            self.wfile.write(dane)
        except Exception as e:
            komunikat = f'{{"blad": "pośrednik: {e}"}}'.encode()
            self.send_response(502)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(komunikat)))
            self.end_headers()
            self.wfile.write(komunikat)

    # Trasy obsługiwane przez Hub, nie przez katalog z plikami. Bez `/terminal`
    # podgląd pokazywał stronę 404 serwera plików i wyglądało to na wadę modułu.
    # Trasy obsługiwane przez Hub, nie przez katalog z plikami. Bez nich podgląd
    # pokazywał 404 serwera plików i wyglądało to na wadę modułu: najpierw
    # brakowało `/terminal`, potem biblioteki terminala z `/vendor`.
    PRZEKAZYWANE = ('/api/', '/terminal', '/vendor/', '/static/')

    def do_GET(self):
        if self.path.startswith(self.PRZEKAZYWANE):
            return self._przekaz()
        return super().do_GET()

    def do_POST(self):
        dlugosc = int(self.headers.get('Content-Length') or 0)
        return self._przekaz(self.rfile.read(dlugosc) if dlugosc else None)


class Serwer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == '__main__':
    print(f'Podgląd: http://127.0.0.1:{PORT}  (API → {HUB}, token: {"jest" if TOKEN else "BRAK"})')
    Serwer(('127.0.0.1', PORT), Obsluga).serve_forever()
