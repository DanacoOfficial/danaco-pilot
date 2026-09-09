/* ════════════════════════════════════════════════════════════════════
   PUNKT WEJŚCIA PARSERÓW — wspólny dla Huba i E-Admina
   ════════════════════════════════════════════════════════════════════
   Dwa parsery bloków sterujących w odpowiedzi modelu są jedynym kodem,
   którego potrzebują OBIE powłoki: Hub ładuje `hub-czat.js`, E-Admin
   ładuje ten sam plik u siebie, a oba wołają parsery przez `window`.

   Dlatego parsery mają własny, drugi wynik budowy. Podstawa Huba
   (`podstawa.js`) niesie rzeczy Hubowe — dziennik usterek, daty, warstwę
   dostępu do danych owijającą `window.fetch`, prymitywy dostępności,
   pamięć trasy — i nie ma czego szukać w E-Adminie. Owinięcie `fetch`
   w warstwie, której zachowania sieciowego nikt tam nie zmierzył, byłoby
   zmianą wprowadzoną przy okazji, a audyt rozstrzygnął, że E-Admin jest
   wzorcem, nie przedmiotem naprawy (`I-22`).

   Hub ładuje oba pliki, E-Admin tylko ten.
   ════════════════════════════════════════════════════════════════════ */

import { parsuj as parsujStudio } from './studio-parser.js';
import { parsuj as parsujMost, LINIE_DOZWOLONE } from './most-parser.js';

/* Kształt obiektów ten sam co w poprzedniej postaci UMD, żeby miejsca
   wywołania w `hub-czat.js` nie musiały się zmieniać. */
window.DanacoStudioParser = { parsuj: parsujStudio };

/* `LINIE_DOZWOLONE` idzie kopią — wywołujący nie ma zmieniać listy
   w module, tak samo jak w postaci UMD. */
window.DanacoMostParser = {
  parsuj: parsujMost,
  LINIE_DOZWOLONE: LINIE_DOZWOLONE.slice(),
};
