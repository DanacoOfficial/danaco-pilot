/* ════════════════════════════════════════════════════════════════════
   ŁAŃCUCH BUDOWY — Danaco Hub (paczka FUND-02)
   ════════════════════════════════════════════════════════════════════
   Jeden punkt wejścia (`zrodlo/wejscie.js`), jeden wynik
   (`assets/zbudowane/podstawa.js`), postać IIFE — czyli zwykły skrypt,
   ładowany dokładnie tam, gdzie dotąd stały cztery znaczniki.

   Trzy decyzje wymagają uzasadnienia, bo nie są domyślne:

   1. POSTAĆ IIFE, NIE MODUŁ. `<script type="module">` jest odroczony:
      wykonałby się po wszystkich skryptach powłoki, a te wołają nazwy
      z podstawy w trakcie własnego wykonania. Postać modułowa wejdzie
      dopiero wtedy, gdy powłoka też będzie modułem.

   2. BEZ MINIFIKACJI. Wynik budowy wchodzi do repozytorium (punkt 3),
      a zminifikowany plik daje różnicę nie do przeczytania przy każdej
      rewizji. Podstawa waży 14 KiB przed kompresją i po gzipie schodzi
      do 4,5 KiB — minifikacja oszczędziłaby ułamek procenta ładunku
      strony kosztem możliwości sprawdzenia, co właściwie wchodzi.
      Wraca, gdy paczka obejmie sześć dużych plików.

   3. WYNIK BUDOWY W REPOZYTORIUM. Zwyczajowo `dist/` zostaje poza VCS,
      ale ta aplikacja nie ma kroku wdrożeniowego: `serwer_hub.py` oddaje
      pliki wprost z katalogu roboczego. Gdyby wyniku budowy nie było
      w repozytorium, świeży klon nie wystartowałby bez `npm install`
      i `npm run buduj` — a właśnie tego wymaga ustalenie K-01. Cenę
      (możliwość rozjechania się wyniku ze źródłem) spłaca kontrola
      świeżości w `narzedzia/kontrola-budowy.py`, wpięta w bramkę
      przed rewizją.
   ════════════════════════════════════════════════════════════════════ */
import { defineConfig } from 'vite';

/* Nagłówek wyniku budowy. Esbuild usuwa komentarze przy przepisywaniu
   modułów, więc uwaga „nie edytować" nie przetrwałaby w treści źródła —
   dopisuje ją wtyczka, na gotowym pakiecie. */
const NAGLOWEK = [
  '/* ══════════════════════════════════════════════════════════════════',
  '   PLIK WYTWORZONY — nie edytować.',
  '   Źródło: zrodlo/wejscie.js i moduły obok. Budowa: npm run buduj.',
  '   Poprawka naniesiona tutaj znika przy najbliższej budowie, a bramka',
  '   przed rewizją (narzedzia/kontrola-budowy.py) i tak zgłosi rozjazd.',
  '   ══════════════════════════════════════════════════════════════════ */',
].join('\n');

function naglowekWyniku(){
  return {
    name: 'danaco-naglowek-wyniku',
    generateBundle(_opcje, pakiet){
      for(const plik of Object.values(pakiet)){
        if(plik.type === 'chunk') plik.code = NAGLOWEK + '\n' + plik.code;
      }
    },
  };
}

export default defineConfig({
  publicDir: false,
  plugins: [naglowekWyniku()],
  build: {
    outDir: 'assets/zbudowane',
    emptyOutDir: true,
    copyPublicDir: false,
    target: 'es2022',
    minify: false,
    sourcemap: false,
    lib: {
      entry: 'zrodlo/wejscie.js',
      name: 'DanacoPodstawa',
      formats: ['iife'],
      fileName: () => 'podstawa.js',
    },
  },
});
