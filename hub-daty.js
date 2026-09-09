/* ════════════════════════════════════════════════════════════════════
   DANACO HUB — DATY W JEDNYM MIEJSCU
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
   ════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const BRAK = '—';
  const NIECZYTELNA = 'data nieczytelna';

  const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
  const POLSKI = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/;

  function parsuj(wartosc){
    if(wartosc == null || wartosc === '') return null;
    if(wartosc instanceof Date) return isNaN(wartosc.getTime()) ? null : wartosc;
    const tekst = String(wartosc).trim();
    if(!tekst) return null;

    const iso = ISO.exec(tekst);
    if(iso){
      const reszta = tekst.slice(10);
      const d = reszta && /[T ]\d/.test(reszta)
        ? new Date(tekst.replace(' ', 'T'))
        : new Date(+iso[1], (+iso[2]) - 1, +iso[3]);
      return isNaN(d.getTime()) ? null : d;
    }

    const pl = POLSKI.exec(tekst);
    if(pl){
      const d = new Date(+pl[3], (+pl[2]) - 1, +pl[1]);
      return isNaN(d.getTime()) ? null : d;
    }

    const d = new Date(tekst);
    return isNaN(d.getTime()) ? null : d;
  }

  function sformatuj(wartosc, opcje){
    if(wartosc == null || wartosc === '') return BRAK;
    const d = parsuj(wartosc);
    if(!d) return NIECZYTELNA;
    try {
      return d.toLocaleDateString('pl-PL', opcje || undefined);
    } catch(e){
      return NIECZYTELNA;
    }
  }

  function sformatujZCzasem(wartosc, opcje){
    if(wartosc == null || wartosc === '') return BRAK;
    const d = parsuj(wartosc);
    if(!d) return NIECZYTELNA;
    try {
      return d.toLocaleString('pl-PL', opcje || { dateStyle: 'short', timeStyle: 'short' });
    } catch(e){
      return NIECZYTELNA;
    }
  }

  function sformatujGodzine(wartosc, opcje){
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
  function doPola(wartosc){
    const d = parsuj(wartosc);
    if(!d) return '';
    const dwa = (n) => String(n).padStart(2, '0');
    return dwa(d.getDate()) + '.' + dwa(d.getMonth() + 1) + '.' + d.getFullYear();
  }

  /* Liczba dni od dzisiejszej północy do wskazanej daty. Ujemna = po terminie. */
  function dniDo(wartosc){
    const d = parsuj(wartosc);
    if(!d) return null;
    const dzis = new Date(); dzis.setHours(0, 0, 0, 0);
    const cel = new Date(d.getTime()); cel.setHours(0, 0, 0, 0);
    return Math.round((cel - dzis) / 86400000);
  }

  /* Liczba dni ubrana w słowo, żeby „-177" nie stało w kolumnie
     opisanej jako „najbliższy termin" bez wyjaśnienia (K-09, I-15b). */
  function opisDni(dni){
    if(dni == null) return 'termin nieustalony';
    if(dni === 0) return 'dziś';
    if(dni === 1) return 'jutro';
    if(dni === -1) return 'wczoraj — po terminie';
    if(dni < 0) return Math.abs(dni) + ' dni po terminie';
    return 'za ' + dni + ' dni';
  }

  window.__danacoData = {
    BRAK: BRAK,
    NIECZYTELNA: NIECZYTELNA,
    parsuj: parsuj,
    sformatuj: sformatuj,
    sformatujZCzasem: sformatujZCzasem,
    sformatujGodzine: sformatujGodzine,
    doPola: doPola,
    dniDo: dniDo,
    opisDni: opisDni,
  };
})();
