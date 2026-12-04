// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Udostępnienie katalogu z komputera Operatora — ZRZUT TYLKO DO ODCZYTU.

   Oryginał ma dwie ścieżki: trwały uchwyt katalogu z synchronizacją dwustronną
   (Chrome/Edge) i jednorazowy zrzut RO (pozostałe przeglądarki). Tutaj zrobiona
   jest WYŁĄCZNIE ta druga — i jest to nazwane wprost w interfejsie, zamiast
   udawać synchronizację, której nie ma.

   Limity są po stronie zaplecza; te tutaj tylko oszczędzają Operatorowi
   czekania na odmowę po wysłaniu dwustu megabajtów. */

import { api } from './api.js';

const LIMIT_PLIKOW = 2000;
const LIMIT_LACZNY_B = 200 * 1024 * 1024;
const PACZKA_B = 4 * 1024 * 1024;          // wielkość jednej przesyłki

function base64(bufor) {
  /* Porcjami — `fromCharCode(...tablica)` przepełnia stos przy ~100 kB. */
  const bajty = new Uint8Array(bufor);
  let znaki = '';
  for (let i = 0; i < bajty.length; i += 0x8000) {
    znaki += String.fromCharCode.apply(null, bajty.subarray(i, i + 0x8000));
  }
  return btoa(znaki);
}

export function wybierzKatalog() {
  return new Promise((rozwiaz) => {
    const wejscie = document.createElement('input');
    wejscie.type = 'file';
    wejscie.webkitdirectory = true;
    wejscie.hidden = true;
    wejscie.addEventListener('change', () => {
      rozwiaz([...wejscie.files]);
      wejscie.remove();
    }, { once: true });
    document.body.append(wejscie);
    wejscie.click();
  });
}

export async function wyslijZrzut({ idRozmowy, pliki, przyPostepie }) {
  if (!pliki.length) throw new Error('nie wybrano żadnego pliku');
  if (pliki.length > LIMIT_PLIKOW) {
    throw new Error(`za dużo plików (${pliki.length}, granica ${LIMIT_PLIKOW})`);
  }
  const razem = pliki.reduce((s, p) => s + p.size, 0);
  if (razem > LIMIT_LACZNY_B) {
    throw new Error(`katalog waży ${Math.round(razem / 1048576)} MB, granica to 200 MB`);
  }

  const nazwa = pliki[0].webkitRelativePath.split('/')[0] || 'katalog';
  await api.udostepnijZaloz({ rozmowa: idRozmowy, nazwa, tryb: 'ro' });

  /* Wysyłka paczkami — jedno żądanie z dwustoma megabajtami zerwałoby się
     na pierwszym wolniejszym łączu. */
  let paczka = [];
  let waga = 0;
  let wyslanych = 0;

  const wyslijPaczke = async () => {
    if (!paczka.length) return;
    await api.udostepnijWgraj({ rozmowa: idRozmowy, pliki: paczka });
    wyslanych += paczka.length;
    przyPostepie?.({ wyslanych, wszystkich: pliki.length });
    paczka = [];
    waga = 0;
  };

  for (const plik of pliki) {
    const tresc = base64(await plik.arrayBuffer());
    paczka.push({
      sciezka: plik.webkitRelativePath,
      content_base64: tresc,
      mtime_ms: plik.lastModified,
    });
    waga += plik.size;
    if (waga >= PACZKA_B) await wyslijPaczke();
  }
  await wyslijPaczke();

  return { nazwa, plikow: pliki.length, bajtow: razem };
}
