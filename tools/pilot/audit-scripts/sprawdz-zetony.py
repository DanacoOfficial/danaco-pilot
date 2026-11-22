# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Żetony użyte w module muszą istnieć w systemie.

Żeton-zjawa (`var(--dp-r-mikro)`) nie zgłasza błędu: przeglądarka po cichu
pomija całą właściwość, więc element traci zaokrąglenie, kolor albo odstęp,
a nic tego nie sygnalizuje. Jeden taki siedział w arkuszu niezauważony.
"""
import glob, os, re, sys

KAT = os.path.dirname(os.path.abspath(__file__))
ARKUSZ = os.path.join(KAT, 'przebudowa-modulu/css/modul.css')

system = ''
for f in glob.glob(os.path.join(KAT, 'przebudowa-modulu/assets/pilot/**/*.css'), recursive=True):
    system += open(f, encoding='utf-8').read()

tresc = open(ARKUSZ, encoding='utf-8').read()
# Żetony DEFINIOWANE w samym module (np. `--pilot-fs-rozmowa`) są w porządku.
wlasne = set(re.findall(r'(--[\w-]+)\s*:', tresc))

uzyte = sorted(set(re.findall(r'var\(\s*(--dp-[\w-]+)', tresc)))

zjawy = []
for zeton in uzyte:
    if f'{zeton}:' not in system and zeton not in wlasne:
        # Numer wiersza ułatwia poprawkę.
        wiersz = next((i for i, l in enumerate(tresc.splitlines(), 1) if zeton in l), '?')
        zjawy.append(f'{zeton}  (wiersz {wiersz})')

print(f'żetonów systemu użytych w module: {len(uzyte)}')
if zjawy:
    print('ŻETONY NIEISTNIEJĄCE W SYSTEMIE:')
    for z in zjawy:
        print('  -', z)
    sys.exit(1)
print('każdy żeton istnieje w systemie — KONTROLA UDANA')
