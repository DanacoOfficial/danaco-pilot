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
  return {
    name: 'danaco-naglowek-wyniku',
    generateBundle(_opcje, pakiet){
      for(const plik of Object.values(pakiet)){
        if(plik.type === 'chunk') plik.code = naglowek(zrodloOpis) + '\n' + plik.code;
      }
    },
  };
}

/* Postać IIFE, nie moduł; bez minifikacji; wspólny katalog wyniku, którego
   ŻADNA z budów nie czyści — inaczej druga kasowałaby plik pierwszej. */
export function budowa({ wejscie, nazwa, plik, opisZrodla }){
  return {
    publicDir: false,
    plugins: [naglowekWyniku(opisZrodla)],
    build: {
      outDir: 'assets/zbudowane',
      emptyOutDir: false,
      copyPublicDir: false,
      target: 'es2022',
      minify: false,
      sourcemap: false,
      lib: {
        entry: wejscie,
        name: nazwa,
        formats: ['iife'],
        fileName: () => plik,
      },
    },
  };
}
