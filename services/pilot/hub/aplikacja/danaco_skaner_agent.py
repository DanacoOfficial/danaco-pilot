#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""DANACO HUB — lokalny mostek skanera (eSCL / AirScan).

PO CO: serwer HUB stoi na VPS i NIE widzi skanera w Twojej sieci LAN
(eSCL działa tylko lokalnie). Ten agent uruchamiasz na PC, który JEST w tej
samej sieci co skaner. Przeglądarka (HUB, https) woła agenta po http://127.0.0.1,
agent skanuje przez eSCL i oddaje PDF, a przeglądarka wgrywa go do akt.

ZALEŻNOŚCI: tylko biblioteka standardowa Pythona (żadnego pip install).
Reużywa skaner_escl.py (musi leżeć w tym samym folderze) dla bezpiecznych
ustawień skanu (wymiary A4 chroniące ADF HP przed zacięciem).

URUCHOMIENIE:
    python danaco_skaner_agent.py
    (albo dwuklik: Uruchom-skaner-Danaco.bat)

KONFIGURACJA (zmienne środowiskowe, opcjonalne):
    DANACO_SCANNER_IP   — IP skanera w LAN (domyślnie 169.254.73.95)
    DANACO_SKANER_PORT  — port agenta (domyślnie 7755)
    DANACO_HUB_ORIGIN   — origin HUB dla CORS (domyślnie https://hub.danaco-core.pl)
"""
import os
import sys
import json
import time
import base64
import urllib.request
import urllib.error
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
try:
    import skaner_escl  # tylko po to, by reużyć _build_scan_settings (bezpieczne wymiary)
except Exception as _e:
    skaner_escl = None
    print('[agent] UWAGA: brak skaner_escl.py obok agenta — użyję ustawień wbudowanych. (%s)' % _e)

SCANNER_IP   = os.environ.get('DANACO_SCANNER_IP', '169.254.73.95')
PORT         = int(os.environ.get('DANACO_SKANER_PORT', '7755'))
ALLOW_ORIGIN = os.environ.get('DANACO_HUB_ORIGIN', 'https://hub.danaco-core.pl')


def _build_settings(params):
    if skaner_escl and hasattr(skaner_escl, '_build_scan_settings'):
        return skaner_escl._build_scan_settings(params)
    # Fallback (A4 portrait, format PDF) — gdyby skaner_escl.py nie było obok.
    dpi = int(params.get('dpi', 300))
    src = (params.get('source') or 'duplex').lower()
    inp, dup = ('Feeder', 'true') if src == 'duplex' else (('Feeder', 'false') if src == 'feeder' else ('Platen', 'false'))
    cm = {'color': 'RGB24', 'gray': 'Grayscale8', 'bw': 'BlackAndWhite1'}.get((params.get('color') or 'gray').lower(), 'Grayscale8')
    w = int(round(dpi * 8.27)); h = int(round(dpi * 11.69))
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            '<scan:ScanSettings xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm" xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03">'
            '<pwg:Version>2.9</pwg:Version><pwg:ScanRegions><pwg:ScanRegion>'
            '<pwg:Height>%d</pwg:Height><pwg:Width>%d</pwg:Width><pwg:XOffset>0</pwg:XOffset><pwg:YOffset>0</pwg:YOffset>'
            '</pwg:ScanRegion></pwg:ScanRegions>'
            '<pwg:InputSource>%s</pwg:InputSource><scan:Duplex>%s</scan:Duplex><scan:ColorMode>%s</scan:ColorMode>'
            '<scan:DocumentFormatExt>application/pdf</scan:DocumentFormatExt>'
            '<scan:XResolution>%d</scan:XResolution><scan:YResolution>%d</scan:YResolution><scan:ContentType>Text</scan:ContentType>'
            '</scan:ScanSettings>' % (h, w, inp, dup, cm, dpi, dpi))


def scanner_status(ip):
    """Zwraca (ok, info) — czy skaner odpowiada po eSCL."""
    try:
        r = urllib.request.urlopen('http://%s/eSCL/ScannerStatus' % ip, timeout=5)
        xml = r.read().decode('utf-8', 'replace')
        state = 'Idle' if 'Idle' in xml else ('Processing' if 'Processing' in xml else '?')
        return True, {'ip': ip, 'state': state}
    except Exception as e:
        return False, {'ip': ip, 'error': str(e)[:160]}


def escl_scan_pdf(ip, params):
    """Skan eSCL → lista bajtów PDF (zwykle jeden wielostronicowy dokument)."""
    base = 'http://%s' % ip
    settings = _build_settings(params)
    req = urllib.request.Request(base + '/eSCL/ScanJobs', data=settings.encode('utf-8'),
                                 headers={'Content-Type': 'text/xml'}, method='POST')
    resp = urllib.request.urlopen(req, timeout=30)
    if resp.status != 201:
        raise RuntimeError('POST ScanJobs status %s (oczekiwano 201)' % resp.status)
    job_url = resp.headers.get('Location', '') or ''
    if job_url and not job_url.startswith('http'):
        job_url = base + job_url
    if not job_url:
        raise RuntimeError('Brak nagłówka Location po ScanJobs')

    pdfs = []
    done = False
    timeout_doc = int(params.get('timeout', 180))
    try:
        for _ in range(60):
            try:
                r = urllib.request.urlopen(job_url + '/NextDocument', timeout=timeout_doc)
                data = r.read()
                if data:
                    pdfs.append(data)
            except urllib.error.HTTPError as e:
                if e.code in (404, 410):
                    done = True
                    break
                if e.code == 503:  # skaner się rozgrzewa
                    time.sleep(3)
                    continue
                raise
    finally:
        if not done:
            try:
                urllib.request.urlopen(urllib.request.Request(job_url, method='DELETE'), timeout=5)
            except Exception:
                pass
    if not pdfs:
        raise RuntimeError('Skaner nie zwrócił żadnego dokumentu (pusty ADF?)')
    return pdfs


class Handler(BaseHTTPRequestHandler):
    server_version = 'DanacoSkanerAgent'

    def log_message(self, fmt, *a):
        sys.stdout.write('[%s] %s\n' % (time.strftime('%H:%M:%S'), fmt % a))

    def _cors(self, extra=None):
        self.send_header('Access-Control-Allow-Origin', ALLOW_ORIGIN)
        self.send_header('Vary', 'Origin')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Allow-Private-Network', 'true')  # Chrome PNA
        if extra:
            for k, v in extra.items():
                self.send_header(k, v)

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self._cors()
        self.end_headers()
        try:
            self.wfile.write(body)
        except Exception:
            pass

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        if self.path.split('?')[0] in ('/status', '/'):
            ok, info = scanner_status(SCANNER_IP)
            self._json({'agent': True, 'scanner_ok': ok, 'info': info, 'port': PORT})
            return
        self._json({'error': 'not found'}, 404)

    def do_POST(self):
        if self.path.split('?')[0] != '/scan':
            self._json({'error': 'not found'}, 404)
            return
        try:
            ln = int(self.headers.get('Content-Length', 0) or 0)
            raw = self.rfile.read(ln) if ln else b''
            params = json.loads(raw or b'{}')
        except Exception:
            params = {}
        params.setdefault('source', 'duplex')
        params.setdefault('color', 'gray')
        params.setdefault('dpi', 300)
        try:
            pdfs = escl_scan_pdf(SCANNER_IP, params)
            stamp = time.strftime('%Y%m%d_%H%M%S')
            files = []
            for i, data in enumerate(pdfs, 1):
                nm = ('skan_%s.pdf' % stamp) if len(pdfs) == 1 else ('skan_%s_%02d.pdf' % (stamp, i))
                files.append({'nazwa': nm, 'b64': base64.b64encode(data).decode('ascii'), 'bytes': len(data)})
            self._json({'ok': True, 'count': len(files), 'files': files})
        except Exception as e:
            self._json({'ok': False, 'error': str(e)[:300]}, 500)


def main():
    print('=' * 60)
    print(' DANACO — lokalny mostek skanera (eSCL)')
    print(' Skaner IP : %s' % SCANNER_IP)
    print(' Agent     : http://127.0.0.1:%d  (/status, /scan)' % PORT)
    print(' HUB origin: %s' % ALLOW_ORIGIN)
    print('=' * 60)
    ok, info = scanner_status(SCANNER_IP)
    print(' Test skanera: %s — %s' % ('OK' if ok else 'NIEDOSTĘPNY', info))
    print(' (Zostaw to okno otwarte. Skanuj z poziomu HUB.)')
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\n[agent] zatrzymany')


if __name__ == '__main__':
    main()
