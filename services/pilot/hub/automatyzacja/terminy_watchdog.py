#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Danaco Hub — watchdog terminowy (automatyzacja, DO WPIĘCIA).

Codziennie liczy terminy z Kart Spraw (vault.cases[].terminy[]) i przy progach
T-7 / T-3 / T-1 (oraz T-0) wrzuca do skrzynki zleceń jedno zlecenie preset
`terminy` na sprawę+termin+próg. Idempotentny (stan w pliku markerów — jeden
alert na (sprawa, termin, data_uplywu, próg)).

Konfiguracja ze zmiennych środowiskowych (/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/.env):
  DANACO_VAULT           (domyślnie /danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/app/vault.json)
  DANACO_HUB_ZLECENIA    (skrzynka zleceń; = DANACO_MCP_INBOX — jeden kanał)

Tryb domyślny: DRY-RUN (pokazuje, co by wrzucił). Realne: --apply.

── WPIĘTE (audyt 07.10.2026): timer systemd danaco-pilot-terminy.timer (06:30 UTC),
   dziennik /danaco-server/danaco-services/logs/danaco-pilot/production/hub/terminy_watchdog.log.
   Dawna propozycja crona (VPS danaco-system, nieaktualna): ─────────
# /etc/cron.d/danaco-terminy  (albo `crontab -e` użytkownika ubuntu)
# codziennie 06:30 UTC, po nocnej kopii:
30 6 * * *  ubuntu  /usr/bin/python3 /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/automatyzacja/terminy_watchdog.py --apply >> /danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/_terminy_watchdog.log 2>&1
─────────────────────────────────────────────────────────────────────
"""
import os, re, sys, json, hashlib
from pathlib import Path
from datetime import datetime, date, timezone

HUB = Path('/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub')
ENV = HUB / '.env'
PROGI = (7, 3, 1, 0)
STAN_DIR = HUB / '_terminy_stan'


def wczytaj_env():
    cfg = {}
    if ENV.exists():
        for ln in ENV.read_text(encoding='utf-8').splitlines():
            ln = ln.strip()
            if ln and not ln.startswith('#') and '=' in ln:
                k, _, v = ln.partition('=')
                cfg[k.strip()] = v.strip().strip('"').strip("'")
    return cfg


def parse_data(s):
    for fmt in ('%Y-%m-%d', '%d.%m.%Y', '%Y-%m-%dT%H:%M:%S'):
        try:
            return datetime.strptime(str(s)[:19], fmt).date()
        except (ValueError, TypeError):
            continue
    return None


def job_id(sygnatura):
    rdzen = re.sub(r'[^\w\-.]', '', re.sub(r'\s+', '_', (sygnatura or '').strip().replace('/', '-'))) or 'sprawa'
    stamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H-%M-%SZ')
    return f'job_{stamp}_{rdzen}_terminy_{os.urandom(2).hex()}'


def marker(case_folder, termin, prog):
    h = hashlib.sha1(f'{case_folder}|{termin.get("nazwa","")}|{termin.get("data_uplywu","")}|{prog}'.encode()).hexdigest()[:16]
    return STAN_DIR / f'{h}.done'


def main():
    apply = '--apply' in sys.argv
    cfg = wczytaj_env()
    vault = Path(cfg.get('DANACO_VAULT', '/danaco-server/danaco-projects/danaco-pilot/environments/production/data/hub/app/vault.json'))
    skrzynka = Path(cfg.get('DANACO_HUB_ZLECENIA') or cfg.get('DANACO_MCP_INBOX')
                    or (HUB / 'zlecenia'))
    if not vault.exists():
        print(f'[terminy] BRAK vault: {vault}'); return
    v = json.loads(vault.read_text(encoding='utf-8'))
    dzis = date.today()
    planowane = []
    for c in v.get('cases', []):
        if c.get('_deleted'):
            continue
        folder = c.get('folder', '')
        sygn = c.get('sygnatura', '')
        for t in c.get('terminy', []) or []:
            d = parse_data(t.get('data_uplywu'))
            if not d:
                continue
            delta = (d - dzis).days
            if delta in PROGI:
                planowane.append((folder, sygn, t, delta))
    print(f'[terminy {"APPLY" if apply else "DRYRUN"}] progi {PROGI} | dzis {dzis} '
          f'| trafień: {len(planowane)} | skrzynka: {skrzynka}')
    wrzucone = 0
    for folder, sygn, t, delta in planowane:
        mk = marker(folder, t, delta)
        if mk.exists():
            print(f'   [pominięto — już zgłoszono] {sygn} T-{delta} {t.get("nazwa","")[:50]}')
            continue
        job = {
            'id': job_id(sygn), 'case_folder': folder, 'sygnatura': sygn,
            'preset': 'terminy',
            'parametry': {'termin': t, 'prog_dni': delta, 'data_uplywu': t.get('data_uplywu')},
            'punkt_kontrolny': False,
            'utworzono': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H-%M-%SZ'),
            'status': 'NOWE',
        }
        print(f'   [T-{delta}] {sygn} | {t.get("nazwa","")[:60]} (upływ {t.get("data_uplywu")})')
        if apply:
            skrzynka.mkdir(parents=True, exist_ok=True)
            STAN_DIR.mkdir(parents=True, exist_ok=True)
            tmp = skrzynka / (job['id'] + '.tmp')
            tmp.write_text(json.dumps(job, ensure_ascii=False, indent=2), encoding='utf-8')
            os.replace(tmp, skrzynka / (job['id'] + '.json'))
            mk.write_text(job['id'], encoding='utf-8')
            wrzucone += 1
    if apply:
        print(f'[terminy APPLY] wrzucono zleceń: {wrzucone}')


if __name__ == '__main__':
    main()
