// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   DATY W JEDNYM MIEJSCU — moduł
   ════════════════════════════════════════════════════════════════════
   `new Date('cokolwiek').toLocaleDateString('pl-PL')` nie rzuca wyjątku —
   zwraca napis „Invalid Date". Blok `catch` przy takim wywołaniu nigdy
   się nie wykonuje, więc napis trafiał wprost na ekran, w kolumnie
   terminów tabeli portfelowej całej kancelarii (ustalenie K-09).

   Moduł rozdziela trzy stany, które do tej pory były jednym:
     · brak daty          → „—"
     · data nieczytelna   → „data nieczytelna"
     · data poprawna      → sformatowana

   Rozpoznaje zapis ISO (2026-09-09, z częścią czasową lub bez) oraz
   polski (09.09.2026). Interpretuje datę bez części czasowej jako
   lokalną północ, nie jako północ UTC — inaczej w strefie CEST doba
   przesuwa się o jeden dzień wstecz.

   Data niemożliwa jest odrzucana, nie przewijana. `new Date(2026, 12, 45)`
   nie rzuca wyjątku ani nie zwraca „Invalid Date" — zwraca 14 lutego 2027,
   bo konstruktor przewija miesiące i dni. W kolumnie terminu wyszłaby
   z tego data wiarygodna i nieprawdziwa, czyli gorzej niż napis o błędzie.
   Dlatego po złożeniu daty ze składników sprawdzamy, czy składniki
   przetrwały złożenie.

   Nazwę globalną (`window.__danacoData`) nadaje `zgodnosc.js`.
   ════════════════════════════════════════════════════════════════════ */

export const BRAK = '—';
export const NIECZYTELNA = 'data nieczytelna';

const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
const POLSKI = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/;

/* Data złożona ze składników — albo null, gdy konstruktor musiał ją
   przewinąć, żeby cokolwiek zwrócić (31 lutego, miesiąc 13, dzień 45). */
function zeSkladnikow(rok, miesiac, dzien){
  const d = new Date(rok, miesiac - 1, dzien);
  if(isNaN(d.getTime())) return null;
  if(d.getFullYear() !== rok || d.getMonth() !== miesiac - 1 || d.getDate() !== dzien){
    return null;
  }
  return d;
}

export function parsuj(wartosc){
  if(wartosc == null || wartosc === '') return null;
  if(wartosc instanceof Date) return isNaN(wartosc.getTime()) ? null : wartosc;
  // Znacznik czasu jako liczba milisekund (Date.now() w wiadomościach czatu).
  // Przez String() szedł do new Date('1789…') i kończył jako „data nieczytelna”.
  if(typeof wartosc === 'number'){
    if(!Number.isFinite(wartosc)) return null;
    const d = new Date(wartosc);
    return isNaN(d.getTime()) ? null : d;
  }
  const tekst = String(wartosc).trim();
  if(!tekst) return null;

  const iso = ISO.exec(tekst);
  if(iso){
    // Część kalendarzowa musi być możliwa niezależnie od części czasowej:
    // „2026-13-45T10:00" przewinęłoby się tak samo jak bez godziny.
    if(!zeSkladnikow(+iso[1], +iso[2], +iso[3])) return null;
    const reszta = tekst.slice(10);
    if(reszta && /[T ]\d/.test(reszta)){
      const d = new Date(tekst.replace(' ', 'T'));
      return isNaN(d.getTime()) ? null : d;
    }
    return zeSkladnikow(+iso[1], +iso[2], +iso[3]);
  }

  const pl = POLSKI.exec(tekst);
  if(pl){
    return zeSkladnikow(+pl[3], +pl[2], +pl[1]);
  }

  const d = new Date(tekst);
  return isNaN(d.getTime()) ? null : d;
}

export function sformatuj(wartosc, opcje){
  if(wartosc == null || wartosc === '') return BRAK;
  const d = parsuj(wartosc);
  if(!d) return NIECZYTELNA;
  try {
    return d.toLocaleDateString('pl-PL', opcje || undefined);
  } catch(e){
    return NIECZYTELNA;
  }
}

export function sformatujZCzasem(wartosc, opcje){
  if(wartosc == null || wartosc === '') return BRAK;
  const d = parsuj(wartosc);
  if(!d) return NIECZYTELNA;
  try {
    return d.toLocaleString('pl-PL', opcje || { dateStyle: 'short', timeStyle: 'short' });
  } catch(e){
    return NIECZYTELNA;
  }
}

export function sformatujGodzine(wartosc, opcje){
  if(wartosc == null || wartosc === '') return BRAK;
  const d = parsuj(wartosc);
  if(!d) return NIECZYTELNA;
  try {
    return d.toLocaleTimeString('pl-PL', opcje || { hour: '2-digit', minute: '2-digit' });
  } catch(e){
    return NIECZYTELNA;
  }
}

/* Zapis do pola formularza: dd.mm.rrrr — format urzędowy, nie mm/dd/rrrr
   z domyślnej lokalizacji przeglądarki (ustalenie I-16). */
export function doPola(wartosc){
  const d = parsuj(wartosc);
  if(!d) return '';
  const dwa = (n) => String(n).padStart(2, '0');
  return dwa(d.getDate()) + '.' + dwa(d.getMonth() + 1) + '.' + d.getFullYear();
}

/* Liczba dni od dzisiejszej północy do wskazanej daty. Ujemna = po terminie. */
export function dniDo(wartosc){
  const d = parsuj(wartosc);
  if(!d) return null;
  const dzis = new Date(); dzis.setHours(0, 0, 0, 0);
  const cel = new Date(d.getTime()); cel.setHours(0, 0, 0, 0);
  // Odejmowanie na milisekundach, nie na obiektach Date: `cel - dzis`
  // działa przez niejawną konwersję i jest jedynym miejscem w module,
  // w którym typ wyniku zależy od tego, jak silnik zinterpretuje operator.
  return Math.round((cel.getTime() - dzis.getTime()) / 86400000);
}

/* Liczba dni ubrana w słowo, żeby „-177" nie stało w kolumnie
   opisanej jako „najbliższy termin" bez wyjaśnienia (K-09, I-15b). */
export function opisDni(dni){
  if(dni == null) return 'termin nieustalony';
  if(dni === 0) return 'dziś';
  if(dni === 1) return 'jutro';
  if(dni === -1) return 'wczoraj — po terminie';
  if(dni < 0) return Math.abs(dni) + ' dni po terminie';
  return 'za ' + dni + ' dni';
}
