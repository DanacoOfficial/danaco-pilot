# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Sprawdza, czy dokumentacja nie odsyła do plików, których nie ma —
po sprzątaniu rusztowania to realne ryzyko."""
import glob, io, os, re

KATALOG = '/danaco-server/danaco-projects/danaco-pilot/skrypty-audytu'
wzor = re.compile(r'`([A-Za-z0-9_.\-/]+\.(?:py|sh|css|js|md|svg))`')

# Dokumentacja odsyła też do plików ZAPLECZA (`hub_eadmin.py`,
# `_eadmin_strumien.py`) — one nie leżą w katalogu przebudowy, a odsyłacz
# do nich jest poprawny. Bez tego kontrola zgłaszała istniejący plik jako
# brakujący: fałszywy alarm własnego narzędzia.
ZAPLECZE = '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja'

istnieje = set()
for sciezka in glob.glob(f'{KATALOG}/**/*', recursive=True):
    istnieje.add(os.path.basename(sciezka))
for sciezka in glob.glob(f'{ZAPLECZE}/*'):
    istnieje.add(os.path.basename(sciezka))

brakuje = {}
for dok in sorted(glob.glob(f'{KATALOG}/dokumentacja/*.md')):
    tresc = io.open(dok, encoding='utf-8').read()
    for nazwa in sorted(set(wzor.findall(tresc))):
        plik = os.path.basename(nazwa)
        if plik not in istnieje:
            brakuje.setdefault(os.path.basename(dok), []).append(nazwa)

if brakuje:
    print('ODSYŁACZE DO NIEISTNIEJĄCYCH PLIKÓW:')
    for dok, lista in brakuje.items():
        print(f'  {dok}: {", ".join(lista)}')
else:
    print('wszystkie odsyłacze w dokumentacji prowadzą do istniejących plików')
