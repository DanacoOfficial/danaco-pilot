// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Wspólne ustawienia obu budów. Wyniki (assets/zbudowane/*.js) wchodzą do
   repozytorium, bo aplikacja nie ma kroku wdrożeniowego — uzasadnienie
   w nagłówku vite.config.js. */

/* Nagłówek wyniku budowy. Esbuild usuwa komentarze przy przepisywaniu
   modułów, więc uwaga „nie edytować" nie przetrwałaby w treści źródła —
   dopisuje ją wtyczka, na gotowym pakiecie. */
function naglowek(zrodloOpis){
  return [
    '/* ══════════════════════════════════════════════════════════════════',
    '   PLIK WYTWORZONY — nie edytować.',
    `   Źródło: ${zrodloOpis}. Budowa: npm run buduj.`,
    '   Poprawka naniesiona tutaj znika przy najbliższej budowie, a bramka',
    '   przed rewizją (narzedzia/kontrola-budowy.py) i tak zgłosi rozjazd.',
    '   ══════════════════════════════════════════════════════════════════ */',
  ].join('\n');
}

export function naglowekWyniku(zrodloOpis){
  const tekst = naglowek(zrodloOpis);
  // Nagłówek dokłada wiersze PRZED kodem, więc mapa źródeł musi przesunąć się
  // o tyle samo — każdy średnik na początku `mappings` to jeden pusty wiersz.
  // Bez tego przeglądarka wskazywałaby w źródle miejsce o kilka wierszy obok.
  const przesuniecie = ';'.repeat(tekst.split('\n').length);
  return {
    name: 'danaco-naglowek-wyniku',
    generateBundle(_opcje, pakiet){
      for(const plik of Object.values(pakiet)){
        if(plik.type !== 'chunk') continue;
        plik.code = tekst + '\n' + plik.code;
        if(plik.map) plik.map.mappings = przesuniecie + plik.map.mappings;
        const mapa = pakiet[plik.fileName + '.map'];
        if(mapa && mapa.type === 'asset'){
          const m = JSON.parse(String(mapa.source));
          m.mappings = przesuniecie + m.mappings;
          mapa.source = JSON.stringify(m);
        }
      }
    },
  };
}

/* Postać IIFE, nie moduł; minifikacja z mapą źródeł; wspólny katalog wyniku,
   którego ŻADNA z budów nie czyści — inaczej druga kasowałaby plik pierwszej. */
export function budowa({ wejscie, nazwa, plik, opisZrodla }){
  return {
    publicDir: false,
    plugins: [naglowekWyniku(opisZrodla)],
    build: {
      outDir: 'assets/zbudowane',
      emptyOutDir: false,
      copyPublicDir: false,
      target: 'es2022',
      minify: 'esbuild',
      // Mapa obok wyniku: narzędzia deweloperskie przeglądarki pokazują wtedy
      // moduły z zrodlo/, a nie jeden wiersz zminifikowanego kodu.
      sourcemap: true,
      lib: {
        entry: wejscie,
        name: nazwa,
        formats: ['iife'],
        fileName: () => plik,
      },
    },
  };
}
