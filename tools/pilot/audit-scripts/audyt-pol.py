# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Pola zdarzeń strumienia muszą pochodzić z zaplecza.

Wąski, celowo. Szersza wersja tego audytu (każde pole z każdej odpowiedzi)
dała siedem zgłoszeń i siedem fałszywych alarmów: brała stan własny modułu,
`Response.clone()` i interfejs mowy przeglądarki za dane zaplecza. Kontrola
z takim bilansem jest szumem, nie kontrolą.

Tu sprawdzamy jedno miejsce, w którym wady naprawdę wystąpiły — cztery naraz:
pola zdarzeń SSE (`zdarzenie.*`). Ich zbiór jest ZAMKNIĘTY i wypisany
w zapleczu wprost, więc rozstrzygnięcie jest jednoznaczne.
"""
import glob, os, re, sys

KAT = os.path.dirname(os.path.abspath(__file__))
ZAPLECZE = '/danaco-server/danaco-projects/danaco-pilot/environments/production/current/services/pilot/hub/aplikacja'
# Pliki zaplecza, które wystawiają zdarzenia strumienia.
ZRODLA = ('hub_eadmin.py', '_eadmin_strumien.py')

# Nadawane przez moduł albo przez sam protokół SSE, nie przez ładunek zdarzenia.
POZA_LADUNKIEM = {'rodzaj'}

tresc_zaplecza = ''
for nazwa in ZRODLA:
    sciezka = os.path.join(ZAPLECZE, nazwa)
    if os.path.exists(sciezka):
        tresc_zaplecza += open(sciezka, encoding='utf-8', errors='replace').read()

if not tresc_zaplecza:
    print('nie znaleziono kodu zaplecza — audyt pominięty')
    sys.exit(0)

# Klucze ładunków: `_wystaw('narzedzie', {'nazwa': ..., 'wejscie': ...})`
klucze = set(re.findall(r"'([a-z_][a-z0-9_]*)'\s*:", tresc_zaplecza))
klucze |= set(re.findall(r'"([a-z_][a-z0-9_]*)"\s*:', tresc_zaplecza))

# Tylko pliki obsługujące STRUMIEŃ. `mowa.js` nazywa tak samo zdarzenia
# rozpoznawania mowy w przeglądarce (`results`, `resultIndex`) — to inny
# nadawca i szukanie ich w zapleczu dawało trzy fałszywe alarmy.
PLIKI_STRUMIENIA = ('start.js', 'api.js', 'strumien.js')

czytane = {}
for plik in sorted(glob.glob(os.path.join(KAT, 'przebudowa-modulu/js/*.js'))):
    if os.path.basename(plik) not in PLIKI_STRUMIENIA:
        continue
    tekst = open(plik, encoding='utf-8').read()
    for pole in re.findall(r'\bzdarzenie\??\.([a-z_][A-Za-z0-9_]*)', tekst):
        if pole not in POZA_LADUNKIEM:
            czytane.setdefault(pole, set()).add(os.path.basename(plik))

obce = [(p, sorted(f)) for p, f in sorted(czytane.items()) if p not in klucze]

print(f'pól zdarzeń czytanych przez moduł: {len(czytane)}')
if obce:
    print('POLA, KTÓRYCH ZAPLECZE NIE WYSYŁA:')
    for pole, pliki in obce:
        print(f'  {pole}  ← {", ".join(pliki)}')
    sys.exit(1)
print('każde pole zdarzenia pada w zapleczu — AUDYT UDANY')
