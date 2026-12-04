// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Reguły stylu Danaco Hub.

   Konfiguracja celowo NIE dziedziczy po stylelint-config-standard: ten zestaw
   pilnuje głównie zapisu (długość szesnastki, puste wiersze przed regułą),
   a paczka FUND-03 pilnuje czegoś innego — żeby barwa, ruch, warstwa
   i wymuszenie ważności szły z systemu, nie z liczby wpisanej w komponencie.
   Zapis porządkuje formatowanie w paczce FUND-02, razem z resztą łańcucha. */

const WLASCIWOSCI_BARWY = [
  'color', 'background-color', 'border-color', 'outline-color',
  'border-top-color', 'border-right-color', 'border-bottom-color',
  'border-left-color', 'fill', 'stroke',
];

/* Barwa surowa jest usterką tylko wtedy, gdy nie stoi za nią token:
   var(--dp-tekst, #0E3A43) to poprawny zapis wartości zapasowej, nie obejście. */
const WARTOSC_SUROWA = [/^(?!.*var\().*(#[0-9a-fA-F]{3,8}|\brgba?\(|\bhsla?\()/];

export default {
  ignoreFiles: [
    'node_modules/**', 'dist/**', 'vendor/**', 'danaco-mail/**',
    '_backups/**', '_zrzuty-kontrolne/**',
    /* Źródła tokenów — wartość surowa jest tu treścią pliku, nie usterką. */
    'assets/tokens.css', 'assets/mostek-tokeny.css',
    'assets/pilot/zetony/zetony.css',
  ],
  overrides: [
    { files: ['*.html', '**/*.html'], customSyntax: 'postcss-html' },
  ],
  rules: {
    'declaration-property-value-disallowed-list': {
      ...Object.fromEntries(WLASCIWOSCI_BARWY.map((w) => [w, WARTOSC_SUROWA])),
      transition: [/\ball\b/],
      'transition-property': [/\ball\b/],
      'z-index': [/^-?[0-9]+$/],
    },
    /* ── FUND-03: bez !important ──
       Waga „ostrzeżenie", nie „błąd": część wymuszeń jest strukturalna
       (display:none na owijce karty sprawy, reguły @media print) i zdjęcie
       ich zmienia zachowanie, nie wygląd. Reguła ma pokazywać skalę zjawiska
       i pilnować, by nie rosła; usuwanie idzie miejscami, nie hurtem. */
    'declaration-no-important': [true, { severity: 'warning' }],
  },
};
