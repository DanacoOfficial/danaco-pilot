// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Ikony. System stylizuje je regułą `.dp-ikona svg { stroke: currentColor }`,
   więc muszą trafić do strony jako SVG, a nie przez <img> — obrazek nie
   dziedziczy koloru kontrolki i nie reaguje na jej stan.
   Każdy plik pobierany jest raz i zapamiętywany. */

const KATALOG = '/assets/pilot/ikony';
const zapamietane = new Map();

async function pobierz(nazwa) {
  if (!zapamietane.has(nazwa)) {
    zapamietane.set(nazwa, fetch(`${KATALOG}/${nazwa}.svg`)
      .then((o) => {
        if (!o.ok) throw new Error(`Brak ikony „${nazwa}" (${o.status})`);
        return o.text();
      }));
  }
  return zapamietane.get(nazwa);
}

/* Zwraca element od razu; treść dorysowuje się po pobraniu. Rozmiar bierze się
   z klasy systemu, żeby ikona nie rozpychała kontrolki przed wczytaniem. */
export function ikona(nazwa, rozmiar = 'dp-ikona--sm') {
  const gniazdo = document.createElement('span');
  gniazdo.className = `dp-ikona ${rozmiar}`;
  gniazdo.setAttribute('aria-hidden', 'true');

  pobierz(nazwa)
    .then((tresc) => {
      gniazdo.innerHTML = tresc;
      const svg = gniazdo.querySelector('svg');
      if (svg) { svg.removeAttribute('width'); svg.removeAttribute('height'); }
    })
    .catch((blad) => { console.warn(blad.message); });

  return gniazdo;
}
