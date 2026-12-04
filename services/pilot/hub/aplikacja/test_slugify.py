#!/usr/bin/env python3
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
"""Test jednostkowy sanitizera artefakty.slugify / canonical_type (B3).

Uruchomienie:  python3 test_slugify.py
Sprawdza TRANSLITERACJĘ diakrytyków (bez wycinania znaków) oraz mapowanie
wariantów katalogów na typy kanoniczne. Zero zależności zewnętrznych.
"""
import artefakty as A


SLUG_CASES = {
    'Ścieżki zaskarżenia':      'sciezki_zaskarzenia',
    'Streszczenia dokumentów':  'streszczenia_dokumentow',
    'Streszczenia_dokumentów':  'streszczenia_dokumentow',
    'Metadane sprawy':          'metadane_sprawy',
    'Stan sprawy':              'stan_sprawy',
    'Analiza prawna – ścieżki': 'analiza_prawna_sciezki',
    'Żółć gęślą jaźń':          'zolc_gesla_jazn',
    'ĄĆĘŁŃÓŚŻŹ':                'acelnoszz',
    'Pozew o ochronę dóbr':     'pozew_o_ochrone_dobr',
}

CANON_CASES = {
    'agent-1-mapa':             'mapa_sprawy',
    'Mapa_sprawy':              'mapa_sprawy',
    'mapa_sprawy_I_C_136_26':   'mapa_sprawy',
    'Streszczenia_dokument_w':  'streszczenia',
    'Streszczenia dokumentów':  'streszczenia',
    'memorandum':               'dossier',
    'agent-0-dossier':          'dossier',
    'Dossier_sprawy':           'dossier',
    'agent-3-lex':              'analiza_prawna',
    'Danaco_Core_Analiza_prawna_cie_ki_zaskar_enia_po_prawomocno_ci': 'analiza_prawna',
    'agent-8-redaktor':         'pismo_procesowe',
    'Metadane_sprawy':          'metadane',
    'karta_kontrolna':          'karta_kontrolna',
    'agent-1-karta':            'karta_kontrolna',
    # typy spoza kanonu — NIE scalamy na siłę:
    'synteza':                  None,
    'agent-0-orchestrator':     None,
    'studio':                   None,
    'etap_DanacoIntake':        None,
}


def test_slugify_transliteracja():
    for inp, exp in SLUG_CASES.items():
        got = A.slugify(inp)
        assert got == exp, f'slugify({inp!r}) = {got!r} != {exp!r}'
        # żaden polski znak nie może przetrwać w slugu
        assert all(ord(c) < 128 for c in got), f'slug {got!r} zawiera nie-ASCII'


def test_slugify_nie_wycina():
    # kluczowy regres: 'ż'/'ś'/'ó' NIE mogą zamieniać się w '_' (wycięcie)
    assert A.slugify('zaskarżenia') == 'zaskarzenia'
    assert A.slugify('dokumentów') == 'dokumentow'
    assert '_w' not in A.slugify('Streszczenia dokumentów')


def test_canonical_type():
    for inp, exp in CANON_CASES.items():
        got = A.canonical_type(inp)
        assert got == exp, f'canonical_type({inp!r}) = {got!r} != {exp!r}'


def test_canonical_types_sa_ascii_snake():
    import re
    for t in A.CANONICAL_TYPES:
        assert re.match(r'^[a-z_]+$', t), f'typ kanoniczny {t!r} nie jest snake_case ASCII'


def _run():
    fns = [v for k, v in sorted(globals().items()) if k.startswith('test_') and callable(v)]
    passed = 0
    for fn in fns:
        fn()
        print(f'[OK] {fn.__name__}')
        passed += 1
    print(f'\n{passed}/{len(fns)} testów przeszło.')


if __name__ == '__main__':
    _run()
