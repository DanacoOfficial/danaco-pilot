# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Odcisk arkusza: zbiór par (selektor, deklaracje). Służy do udowodnienia,
że przeorganizowanie pliku niczego nie zgubiło ani nie zmieniło."""
import io, re, sys, json, hashlib

p = sys.argv[1]
s0 = io.open(p, encoding='utf-8').read()
s = s0
bez = re.sub(r'/\*.*?\*/', '', s, flags=re.S)          # komentarze nie liczą się
bez = re.sub(r'\s+', ' ', bez)

reguly = []
for m in re.finditer(r'([^{}]+)\{([^{}]*)\}', bez):
    sel = m.group(1).strip()
    dekl = ';'.join(sorted(d.strip() for d in m.group(2).split(';') if d.strip()))
    if sel:
        reguly.append(f'{sel}||{dekl}')

# Wzorzec par „selektor { deklaracje }" NIE obejmuje nagłówków reguł `@`
# (mają zagnieżdżone bloki), a to właśnie ich utratę przepuściła pierwsza
# wersja tej kontroli. Zbieramy je osobno i jawnie.
naglowki = sorted(re.findall(r'@[a-z-]+[^{]*(?=\{)', s0))
reguly.sort()
print(json.dumps({
    'regul': len(reguly),
    'regulAt': len(naglowki),
    'nawiasow': s0.count('{'),
    'odcisk': hashlib.md5('\n'.join(reguly).encode()).hexdigest(),
}, ensure_ascii=False))
io.open(sys.argv[2], 'w', encoding='utf-8').write('\n'.join(reguly + naglowki))
