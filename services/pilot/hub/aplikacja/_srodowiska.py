# -*- coding: utf-8 -*-
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""
_srodowiska.py — rejestr środowisk pracy Danaco Pilota: 'lokalny',
'ssh' i 'agent'. Lista powstaje z wpisów kanonicznych, rejestru ręcznego
konfiguracja/srodowiska.json i pamięci podręcznej OVH.

BEZPIECZEŃSTWO: klucze OVH nigdy nie są zwracane ani logowane.

Struktura wpisu i źródła listy: §13 17-decyzje-moduly-pozostale.md.
"""

import hashlib
import json
import logging
import os
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

# P2 (milczace bloki): rejestr srodowisk nie mial kanalu diagnostycznego —
# nieudane odpytanie OVH i nieudany zapis pamieci podrecznej konczyly sie
# `pass`, wiec „lista srodowisk jest niepelna" wygladalo dokladnie tak samo
# jak „OVH nie ma wiecej maszyn". BEZPIECZENSTWO: logujemy WYLACZNIE typ
# wyjatku i sciezke zasobu — nigdy tresci kluczy API.
log = logging.getLogger('danaco.pilot.srodowiska')

KATALOG_KONF = '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/konfiguracja'
PLIK_REJESTR = os.path.join(KATALOG_KONF, 'srodowiska.json')
PLIK_OVH_CACHE = os.path.join(KATALOG_KONF, 'srodowiska-ovh.json')
PLIK_OVH_API = os.path.join(KATALOG_KONF, 'ovh-api.json')

# Adres typu 'ssh' to alias z ~/.ssh/config konta usługi (blok zarządzany
# danaco-serwery: konto admin, klucz techniczny).
KANONICZNE = [
    {'id': 'danaco-system', 'nazwa': 'danaco-server (ten serwer)',
     'typ': 'lokalny', 'adres': '',
     'opis': 'Serwer aplikacji — bieg wykonywany lokalnie', 'dostepne': True},
    {'id': 'danaco-nexus', 'nazwa': 'danaco-nexus',
     'typ': 'ssh', 'adres': 'danaco-nexus',
     'opis': 'programy i obliczenia - wszystkie programy Danaco',
     'dostepne': True},
    {'id': 'danaco-server', 'nazwa': 'danaco-server',
     'typ': 'ssh', 'adres': 'danaco-server',
     'opis': 'Ten sam serwer co wpis lokalny, przez SSH (62 GB RAM, bez GPU)',
     'dostepne': True},
    {'id': 'danaco-data', 'nazwa': 'danaco-data',
     'typ': 'ssh', 'adres': 'danaco-data',
     'opis': 'Serwer danych (VPS)', 'dostepne': False,
     'powod': 'SSH nie odpowiada (timeout, audyt 07.10.2026) — usługi przeniesione na danaco-server'},
    {'id': 'danaco-web', 'nazwa': 'danaco-web',
     'typ': 'ssh', 'adres': 'danaco-web',
     'opis': 'Serwer WWW (VPS)', 'dostepne': False,
     'powod': 'SSH nie odpowiada (timeout, audyt 07.10.2026) — usługi przeniesione na danaco-server'},
    # Windows z serwerem OpenSSH za tunelem zwrotnym na danaco-server.
    # Po wgraniu klucza technicznego skryptem właściciela: dostepne=True.
    {'id': 'moj-komputer', 'nazwa': 'Mój komputer',
     'typ': 'ssh', 'adres': 'komputer',
     'opis': 'Komputer Operatora (Windows) — praca na plikach lokalnych',
     # Audyt 07.10.2026: klucz techniczny i tunel działają (status /api/eadmin/status:
     # komputer-operatora = ok, PC-ADMIN) — wpis odblokowany.
     'dostepne': True},
]


def _wczytaj_json(sciezka, domyslne):
    try:
        with open(sciezka, 'r', encoding='utf-8') as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return domyslne


def _zapisz_json_atomowo(sciezka, dane):
    os.makedirs(os.path.dirname(sciezka), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix='.srodowiska.', dir=os.path.dirname(sciezka))
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as fh:
            json.dump(dane, fh, ensure_ascii=False, indent=1)
            fh.write('\n')
        os.chmod(tmp, 0o600)
        os.replace(tmp, sciezka)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


# OVH

def _ovh_get(cfg, sciezka):
    url = cfg['endpoint'] + sciezka
    ts = str(int(time.time()))
    pre = '+'.join([cfg['application_secret'], cfg['consumer_key'],
                    'GET', url, '', ts])
    sig = '$1$' + hashlib.sha1(pre.encode()).hexdigest()
    req = urllib.request.Request(url, headers={
        'X-Ovh-Application': cfg['application_key'],
        'X-Ovh-Consumer': cfg['consumer_key'],
        'X-Ovh-Timestamp': ts, 'X-Ovh-Signature': sig})
    with urllib.request.urlopen(req, timeout=20) as odp:
        return json.load(odp)


def _ssh_osiagalny(adres):
    """Szybka sonda: czy logowanie kluczem na adres działa (BatchMode, 5 s)."""
    try:
        w = subprocess.run(
            ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5',
             '-o', 'StrictHostKeyChecking=accept-new', adres, 'true'],
            capture_output=True, timeout=12)
        return w.returncode == 0
    except Exception:
        return False


def ovh_odswiez():
    """Pobiera listę maszyn z API OVH i zapisuje pamięć podręczną.

    Zwraca (lista_wpisow, blad|None). Klucze API nigdy nie trafiają do wyniku.
    """
    cfg = _wczytaj_json(PLIK_OVH_API, None)
    if not cfg:
        return [], 'Brak konfiguracji API OVH (konfiguracja/ovh-api.json).'
    wpisy = []
    blad = None
    try:
        for nazwa in _ovh_get(cfg, '/vps'):
            wpis = {'id': 'ovh-' + str(nazwa), 'nazwa': str(nazwa),
                    'typ': 'ssh', 'adres': '', 'opis': 'OVH VPS',
                    'dostepne': True, 'wirtualne': False}
            try:
                szcz = _ovh_get(cfg, '/vps/' + str(nazwa))
                disp = (szcz or {}).get('displayName') or str(nazwa)
                wpis['nazwa'] = str(disp)
                if 'r3' in str(disp).lower() or 'r3' in str(nazwa).lower():
                    wpis['wirtualne'] = True
                    wpis['opis'] = 'środowisko wirtualne (r3) · OVH VPS'
            except Exception as e:  # noqa: BLE001 — wpis zostaje z nazwa surowa
                log.warning('OVH /vps/%s: %s — wpis bez nazwy wyswietlanej',
                            nazwa, type(e).__name__)
            try:
                for ip in _ovh_get(cfg, '/vps/' + str(nazwa) + '/ips'):
                    if ':' not in str(ip):          # preferuj IPv4
                        wpis['adres'] = 'admin@' + str(ip)
                        break
            except Exception as e:  # noqa: BLE001 — maszyna bez adresu = niedostepna
                log.warning('OVH /vps/%s/ips: %s — nie ustalono adresu',
                            nazwa, type(e).__name__)
            if not wpis['adres']:
                wpis['dostepne'] = False
                wpis['powod'] = 'nie udało się ustalić adresu IP maszyny'
            wpisy.append(wpis)
        # instancje Public Cloud (tu żyje m.in. środowisko wirtualne r3)
        try:
            for proj in _ovh_get(cfg, '/cloud/project'):
                for inst in _ovh_get(cfg, f'/cloud/project/{proj}/instance'):
                    nazwa = str((inst or {}).get('name') or '')
                    ip = ''
                    for a in (inst or {}).get('ipAddresses') or []:
                        if a.get('version') == 4 and not str(a.get('ip', '')).startswith('10.'):
                            ip = str(a['ip'])
                            break
                    if not nazwa or not ip:
                        continue
                    wpis = {'id': 'ovh-cloud-' + nazwa.split()[0],
                            'nazwa': nazwa.split()[0], 'typ': 'ssh',
                            'adres': 'admin@' + ip,
                            'opis': 'OVH Public Cloud', 'dostepne': True,
                            'wirtualne': nazwa.lower().startswith('r3')}
                    if wpis['wirtualne']:
                        wpis['opis'] = 'środowisko wirtualne (r3) · OVH Public Cloud'
                    if (inst or {}).get('status') != 'ACTIVE':
                        wpis['dostepne'] = False
                        wpis['powod'] = f"instancja w stanie {(inst or {}).get('status')}"
                    elif not _ssh_osiagalny(wpis['adres']):
                        wpis['dostepne'] = False
                        wpis['powod'] = ('klucz SSH danaco-system nie jest '
                                         'autoryzowany na tej maszynie')
                    wpisy.append(wpis)
        except Exception as e:  # noqa: BLE001 — brak Public Cloud nie psuje listy
            log.warning('OVH /cloud/project: %s — pominieto instancje '
                        'Public Cloud', type(e).__name__)
        try:
            for nazwa in _ovh_get(cfg, '/dedicated/server'):
                wpisy.append({'id': 'ovh-dedyk-' + str(nazwa), 'nazwa': str(nazwa),
                              'typ': 'ssh', 'adres': '', 'opis': 'OVH dedykowany',
                              'dostepne': False,
                              'powod': 'adres/konto SSH do uzupełnienia w rejestrze'})
        except Exception as e:  # noqa: BLE001 — brak dedykow nie psuje listy
            log.warning('OVH /dedicated/server: %s — pominieto serwery '
                        'dedykowane', type(e).__name__)
    except urllib.error.HTTPError as e:
        if e.code == 403:
            blad = ('API OVH odmawia (403) — klucz bez uprawnień. Wygeneruj token '
                    'z regułami GET /* na https://eu.api.ovh.com/createToken/.')
        else:
            blad = f'API OVH: HTTP {e.code}.'
    except Exception as e:  # noqa: BLE001
        blad = f'API OVH: {type(e).__name__}.'
    if wpisy:
        try:
            _zapisz_json_atomowo(PLIK_OVH_CACHE, wpisy)
        except Exception as e:  # noqa: BLE001 — lista i tak wraca do UI
            # Nieudany zapis oznacza, ze KAZDE kolejne wejscie w panel bedzie
            # znowu odpytywac API OVH — a to bylo dotad zupelnie niewidoczne.
            log.warning('Nie zapisano pamieci podrecznej OVH %s: %s',
                        PLIK_OVH_CACHE, type(e).__name__)
    return wpisy, blad


# API publiczne

def lista(odswiez=False):
    """Zwraca (srodowiska, blad_ovh|None). Kolejność: kanoniczne, rejestr, OVH."""
    wynik = [dict(w) for w in KANONICZNE]
    widziane = {w['id'] for w in wynik}
    blad_ovh = None

    rejestr = _wczytaj_json(PLIK_REJESTR, [])
    if isinstance(rejestr, list):
        for w in rejestr:
            if isinstance(w, dict) and w.get('id') and w['id'] not in widziane:
                w = dict(w)
                w.setdefault('typ', 'ssh')
                w.setdefault('dostepne', True)
                wynik.append(w)
                widziane.add(w['id'])

    if odswiez:
        ovh, blad_ovh = ovh_odswiez()
    else:
        ovh = _wczytaj_json(PLIK_OVH_CACHE, [])
    nazwy_kanoniczne = {'danaco-system', 'danaco-nexus', 'danaco-server',
                        'danaco-data', 'danaco-web'}
    if isinstance(ovh, list):
        for w in ovh:
            if not (isinstance(w, dict) and w.get('id')) or w['id'] in widziane:
                continue
            # serwery znane z siatki WireGuard mają już wpisy kanoniczne —
            # duplikat z OVH (publiczne IP) tylko zaśmiecałby wybór
            if str(w.get('nazwa')) in nazwy_kanoniczne:
                continue
            wynik.append(dict(w))
            widziane.add(w['id'])
    return wynik, blad_ovh


def wg_id(id_srodowiska):
    """Zwraca wpis środowiska o danym id albo None (bez odświeżania OVH)."""
    srodowiska, _ = lista(odswiez=False)
    for w in srodowiska:
        if w.get('id') == id_srodowiska:
            return w
    return None
