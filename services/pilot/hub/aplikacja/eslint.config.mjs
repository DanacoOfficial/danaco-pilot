// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import js from '@eslint/js';
import globals from 'globals';

/* Reguły dla warstwy Hub i E-Admin.

   Kod jest wciąż zbiorem klasycznych skryptów: 36 znaczników <script>
   dzieli jedną przestrzeń globalną, więc `no-undef` zgłaszałby każde
   odwołanie międzyplikowe jako błąd. Reguła wraca razem z modułami ES
   w paczce FUND-02; do tego czasu zestaw pilnuje rzeczy, które są
   usterkami niezależnie od sposobu ładowania. */

export default [
  {
    ignores: [
      'node_modules/**', 'dist/**', 'vendor/**', 'danaco-mail/**',
      '_backups/**', '_zrzuty-kontrolne/**', '_kopie-*/**',
      /* Wynik budowy — sprawdzany jest jego rodowód (kontrola-budowy.py),
         nie treść: poprawianie pliku wytworzonego nie ma sensu. */
      'assets/zbudowane/**',
      'DanacoHub.html.inline.js', 'poczta_client.js',
    ],
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.browser, ...globals.es2021 },
    },
    rules: {
      ...js.configs.recommended.rules,

      /* Przypisanie do nazwy funkcji i powtórna deklaracja to usterki,
         które w tej bazie realnie występują i realnie mylą. */
      'no-func-assign': 'error',
      'no-redeclare': 'error',

      /* Odwołania międzyplikowe — patrz nagłówek. */
      'no-undef': 'off',

      /* Puste bloki catch domknięto osobnym przebiegiem (narzedzia/domknij-catch.py);
         pozostałe puste bloki bywają celowe w kodzie zdarzeniowym. */
      'no-empty': 'off',

      /* Diagnostyka w kodzie produkcyjnym: dziennik owszem, wypisywanie nie. */
      'no-console': ['error', { allow: ['warn', 'error', 'debug', 'info'] }],

      'no-unused-vars': ['warn', {
        args: 'none', caughtErrors: 'none',
        varsIgnorePattern: '^_', ignoreRestSiblings: true,
      }],

      'no-useless-escape': 'warn',
      'no-prototype-builtins': 'off',
      'no-control-regex': 'off',
    },
  },

  /* ── Moduły ES: zrodlo/ ─────────────────────────────────────────────
     Tu `no-undef` ma sens i jest włączona: moduł deklaruje wprost, czego
     używa, więc odwołanie do nieznanej nazwy jest usterką, nie skutkiem
     dzielenia przestrzeni globalnej. To ta różnica, dla której paczka
     FUND-02 w ogóle powstała — im więcej plików tutaj, tym większa część
     bazy jest sprawdzana naprawdę. */
  {
    files: ['zrodlo/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.es2021 },
    },
    rules: {
      'no-undef': 'error',
    },
  },

  /* ── Testy: Node, moduły, wolno im dotykać globali przeglądarki,
     bo właśnie je podstawiają pod testowany moduł. ── */
  {
    files: ['testy/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      'no-undef': 'error',
    },
  },

  /* ── Konfiguracja narzędzi: uruchamiana w Node, nie w przeglądarce ── */
  {
    files: ['vite.*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-undef': 'error',
    },
  },
];
