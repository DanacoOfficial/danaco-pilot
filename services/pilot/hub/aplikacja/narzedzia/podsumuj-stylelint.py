#!/usr/bin/env python3
"""Zwięzłe podsumowanie raportu stylelint (wejście: plik JSON z --formatter json)."""
import collections
import json
import sys
from pathlib import Path

dane = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
regula = collections.Counter()
plik = collections.Counter()
przyklady = {}
for wpis in dane:
    nazwa = wpis['source'].split('/')[-1]
    for w in wpis.get('warnings', []):
        regula[w['rule']] += 1
        plik[nazwa] += 1
        przyklady.setdefault(w['rule'], []).append(f"{nazwa}:{w['line']} {w['text'][:110]}")

print(f'naruszeń razem: {sum(regula.values())}')
for r, n in regula.most_common():
    print(f'  {r:48s} {n}')
    for p in przyklady[r][:3]:
        print(f'      · {p}')
print('wg pliku:')
for p, n in plik.most_common(10):
    print(f'  {p:48s} {n}')
