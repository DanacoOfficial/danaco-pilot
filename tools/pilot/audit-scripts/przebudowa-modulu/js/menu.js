// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Menu rozwijane. Jedna definicja dla wszystkich miejsc, które go potrzebują:
   nawigacja przy wąskim oknie, chipy ustawień.

   UWAGA na dobór komponentów: `dp-dymek` to PODPOWIEDŹ przy kontrolce (bez
   tła, ukryta do najechania), a `dp-lista-opisowa` to dwukolumnowa siatka
   `<dl>`. Pierwsza wersja użyła obu — menu renderowało się jako rozsypane
   pozycje bez ramki w dwóch kolumnach. Powierzchnią jest `dp-karta`,
   układem `dp-stos`; rozmieszczenie należy do arkusza modułu. */

import { el } from './elementy.js';

let otwarte = null;

function zamknijOtwarte() {
  if (!otwarte) return;
  otwarte.dymek.remove();
  otwarte.przycisk.setAttribute('aria-expanded', 'false');
  document.removeEventListener('keydown', otwarte.naEscape);
  document.removeEventListener('pointerdown', otwarte.naKlikPoza);
  otwarte = null;
}

/* Nasłuchy Escape i kliknięcia obok są zdejmowane w KAŻDEJ ścieżce zamknięcia,
   nie tylko po Escape — inaczej po dziesięciu otwarciach zostaje dziesięć
   martwych nasłuchów. */
export function otworzMenu(przycisk, pozycje, gniazdo = przycisk.parentElement) {
  if (otwarte?.przycisk === przycisk) { zamknijOtwarte(); return; }
  zamknijOtwarte();

  const dymek = el('div', ['dp-karta', 'pilot-menu']);
  dymek.setAttribute('role', 'menu');
  const lista = el('div', ['dp-stos', 'dp-stos--1']);

  for (const p of pozycje) {
    const poz = el('button', ['dp-przycisk', 'dp-przycisk--cichy', 'dp-przycisk--pelny'],
                   { type: 'button', textContent: p.etykieta });
    poz.setAttribute('role', 'menuitem');
    poz.addEventListener('click', () => { zamknijOtwarte(); p.dzialanie(); });
    lista.append(poz);
  }
  dymek.append(lista);
  gniazdo.append(dymek);
  przycisk.setAttribute('aria-expanded', 'true');

  /* Rola `menu` niesie kontrakt: czytnik ekranu zapowiada menu, a użytkownik
     spodziewa się strzałek. Bez ich obsługi deklaracja jest bez pokrycia —
     zapowiedź obiecuje sterowanie, którego nie ma. */
  const pozycjeMenu = () => [...lista.querySelectorAll('[role="menuitem"]')];

  const naStrzalki = (e) => {
    const poz = pozycjeMenu();
    if (!poz.length) return;
    const teraz = poz.indexOf(document.activeElement);
    const idz = (i) => { e.preventDefault(); poz[(i + poz.length) % poz.length].focus(); };
    if (e.key === 'ArrowDown') idz(teraz + 1);
    else if (e.key === 'ArrowUp') idz(teraz - 1);
    else if (e.key === 'Home') idz(0);
    else if (e.key === 'End') idz(poz.length - 1);
  };
  dymek.addEventListener('keydown', naStrzalki);

  const naEscape = (e) => { if (e.key === 'Escape') { zamknijOtwarte(); przycisk.focus(); } };
  const naKlikPoza = (e) => { if (!dymek.contains(e.target) && e.target !== przycisk) zamknijOtwarte(); };
  document.addEventListener('keydown', naEscape);
  document.addEventListener('pointerdown', naKlikPoza);

  otwarte = { przycisk, dymek, naEscape, naKlikPoza };
  lista.firstElementChild?.focus();
}

export { zamknijOtwarte };
