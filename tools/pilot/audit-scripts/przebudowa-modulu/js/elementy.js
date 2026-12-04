// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Wytwórnie części interfejsu. Każda składa gotowe komponenty systemu i nie
   ustawia ani jednej własnej właściwości wyglądu. Jeśli czegoś tu brakuje,
   brakuje tego w systemie — i wtedy dokłada się to do komponenty.css,
   a nie tutaj. Spis pokrycia: dokumentacja/mapowanie-komponentow.md */

import { ikona } from './ikony.js';

export function el(tag, klasy = [], wlasnosci = {}) {
  const e = document.createElement(tag);
  if (klasy.length) e.classList.add(...klasy);
  Object.assign(e, wlasnosci);
  return e;
}

export function przycisk(etykieta, warianty = ['dp-przycisk--cichy']) {
  const b = el('button', ['dp-przycisk', ...warianty], { type: 'button', textContent: etykieta });
  return b;
}

/* Kontrolka bez treści MUSI mieć widoczny znak, inaczej znika z ekranu —
   dlatego brak ikony jest tu błędem, a nie cichym pominięciem. Ikony pochodzą
   wyłącznie z assets/pilot/ikony/*.svg; nie zastępujemy ich znakami Unicode. */
export function przyciskIkona(nazwaIkony, opis, warianty = ['dp-przycisk--cichy']) {
  if (!nazwaIkony) throw new Error('przyciskIkona: brak ikony — kontrolka byłaby niewidoczna');
  const b = el('button', ['dp-przycisk', 'dp-przycisk--ikona', ...warianty],
               { type: 'button', title: opis });
  b.setAttribute('aria-label', opis);
  b.append(ikona(nazwaIkony));
  return b;
}

export function chip(etykieta, opis) {
  const b = el('button', ['dp-znacznik'], { type: 'button', title: opis });
  b.setAttribute('aria-label', opis);
  const t = el('span', ['pilot-chip__tekst'], { textContent: etykieta });
  /* Strzałka jest ikoną z zestawu, nie znakiem „▾" — znak tekstowy ma inny
     krój i grubość niż reszta ikon i odstaje przy każdym rozmiarze. */
  b.append(t, ikona('rozwin'));
  b.ustawEtykiete = (nowa) => { t.textContent = nowa; };
  return b;
}

export function pustyStan(naglowek, tresc) {
  const s = el('div', ['dp-pusty-stan']);
  /* Pusty nagłówek nie jest rysowany — w panelu tytuł stoi już w nagłówku okna
     i powtórzony wyglądał jak usterka. */
  if (naglowek) s.append(el('h2', [], { textContent: naglowek }));
  if (tresc) s.append(el('p', [], { textContent: tresc }));
  return s;
}

export function komunikat(tresc, wariant) {
  const k = el('div', ['dp-komunikat', ...(wariant ? [`dp-komunikat--${wariant}`] : [])]);
  k.textContent = tresc;
  return k;
}

export function zbitka(dzieci, warianty = []) {
  const z = el('div', ['dp-zbitka', ...warianty]);
  z.append(...dzieci);
  return z;
}

export function odpychacz() { return el('span', ['dp-odpychacz']); }
