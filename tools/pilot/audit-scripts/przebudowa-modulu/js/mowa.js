// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Wprowadzanie głosowe (pl-PL). Rozpoznawanie mowy jest funkcją przeglądarki,
   nie zaplecza — tam, gdzie go nie ma, przycisk się NIE POJAWIA. Kontrolka
   widoczna, ale niedziałająca, jest gorsza niż jej brak. */

const Rozpoznawanie = window.SpeechRecognition || window.webkitSpeechRecognition;

export const dostepna = Boolean(Rozpoznawanie);

export function zbudujMowe({ przyTekscie, przyStanie }) {
  if (!dostepna) return null;

  const silnik = new Rozpoznawanie();
  silnik.lang = 'pl-PL';
  silnik.continuous = true;
  silnik.interimResults = false;

  let nagrywa = false;

  silnik.onresult = (zdarzenie) => {
    /* Bierzemy wyłącznie wyniki od ostatniego zdarzenia — inaczej każdy wynik
       dopisywałby całą dotychczasową wypowiedź od nowa. */
    for (let i = zdarzenie.resultIndex; i < zdarzenie.results.length; i += 1) {
      const wynik = zdarzenie.results[i];
      if (wynik.isFinal) przyTekscie(wynik[0].transcript.trim());
    }
  };

  silnik.onerror = (zdarzenie) => {
    nagrywa = false;
    przyStanie({ nagrywa: false, blad: powod(zdarzenie.error) });
  };

  silnik.onend = () => {
    nagrywa = false;
    przyStanie({ nagrywa: false });
  };

  /* Powody po polsku i konkretne — „not-allowed" nic Operatorowi nie mówi. */
  function powod(kod) {
    if (kod === 'not-allowed' || kod === 'service-not-allowed') {
      return 'przeglądarka nie ma zgody na mikrofon';
    }
    if (kod === 'no-speech') return 'nie usłyszano mowy';
    if (kod === 'audio-capture') return 'nie znaleziono mikrofonu';
    if (kod === 'network') return 'brak połączenia z usługą rozpoznawania';
    return `rozpoznawanie przerwane (${kod})`;
  }

  return {
    czyNagrywa: () => nagrywa,
    przelacz() {
      if (nagrywa) { silnik.stop(); return; }
      try {
        silnik.start();
        nagrywa = true;
        przyStanie({ nagrywa: true });
      } catch (blad) {
        przyStanie({ nagrywa: false, blad: 'nie udało się uruchomić mikrofonu' });
      }
    },
    zatrzymaj() { if (nagrywa) silnik.stop(); },
  };
}
