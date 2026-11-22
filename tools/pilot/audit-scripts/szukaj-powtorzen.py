# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Szuka powtórzonych fragmentów w module: identycznych bloków kodu
(pomijając komentarze i wcięcia), które warto wydzielić albo usunąć."""
import glob, io, re, hashlib
from collections import defaultdict

bloki = defaultdict(list)
for p in sorted(glob.glob('/danaco-server/danaco-projects/danaco-pilot/skrypty-audytu/przebudowa-modulu/js/*.js')):
    s = io.open(p, encoding='utf-8').read()
    s = re.sub(r'/\*.*?\*/', '', s, flags=re.S)
    s = re.sub(r'//[^\n]*', '', s)
    wiersze = [w.strip() for w in s.split('\n') if w.strip()]
    nazwa = p.split('/')[-1]
    OKNO = 4
    for i in range(len(wiersze) - OKNO + 1):
        frag = '\n'.join(wiersze[i:i + OKNO])
        if len(frag) < 90:
            continue
        bloki[hashlib.md5(frag.encode()).hexdigest()].append((nazwa, i + 1, frag))

powtorzone = {k: v for k, v in bloki.items() if len(v) > 1}
print('powtórzonych bloków po 4 wiersze:', len(powtorzone))
for k, v in list(powtorzone.items())[:6]:
    miejsca = ', '.join(f'{n}:{i}' for n, i, _ in v)
    print(f'\n  {miejsca}')
    print('   ' + v[0][2].replace('\n', '\n   ')[:220])
