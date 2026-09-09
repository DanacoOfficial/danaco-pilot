/* ════════════════════════════════════════════════════════════════════
   BUDOWA PARSERÓW — wspólna dla Huba i E-Admina
   ════════════════════════════════════════════════════════════════════
   Dwa parsery bloków sterujących w odpowiedzi modelu są jedynym kodem
   potrzebnym OBU powłokom. Mają własny wynik, żeby E-Admin nie musiał
   ładować podstawy Huba — ta owija `window.fetch`, a zachowania
   sieciowego E-Admina nikt nie mierzył.
   ════════════════════════════════════════════════════════════════════ */
import { defineConfig } from 'vite';
import { budowa } from './vite.wspolne.js';

export default defineConfig(budowa({
  wejscie: 'zrodlo/wejscie-parsery.js',
  nazwa: 'DanacoParsery',
  plik: 'parsery.js',
  opisZrodla: 'zrodlo/wejscie-parsery.js i parsery obok',
}));
