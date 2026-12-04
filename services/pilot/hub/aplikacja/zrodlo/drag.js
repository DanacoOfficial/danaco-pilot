// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   PULPIT SPRAWY — szerokość kolumn i kolejność kart
   ════════════════════════════════════════════════════════════════════
   Dwa gesty na pulpicie sprawy: przeciągnięcie granicy między kolumnami
   zmienia ich szerokość, przeciągnięcie karty za nagłówek zmienia jej
   miejsce. Oba działają na gotowym drzewie i nic nie zapisują — układ
   wraca do domyślnego przy następnym wejściu w widok.

   Arkusz stylów leży obok, w `drag.css`, i wchodzi tu jako łańcuch
   znakowy (`?inline`). To nie jest ozdoba: CSS schowany w łańcuchu
   w skrypcie jest niewidoczny dla stylelinta, a w tej bazie takich
   miejsc jest 175. Wyjęty do pliku — jest sprawdzany jak każdy inny
   arkusz i od razu pokazał barwę wpisaną wprost, bez tokenu.

   Zaczepienie o `goTab` i `renderPulpitSprawy` idzie przez odpytywanie
   w pętli, nie przez kolejność ładowania: moduł czeka, aż funkcje się
   pojawią. Dlatego mógł wejść do podstawy, choć w powłoce stał na końcu.
   ════════════════════════════════════════════════════════════════════ */

import arkusz from './drag.css?inline';

const ODSTEP = 18;          // odstęp siatki między kolumnami, w pikselach
const MIN_SZEROKOSC = 120;  // węższej kolumny nie ma sensu pokazywać

let trwaZmiana = false;
/** @type {HTMLElement|null} */
let przeciagana = null;

function wstawArkusz(){
  if(document.getElementById('danaco-drag-css')) return;
  const s = document.createElement('style');
  s.id = 'danaco-drag-css';
  s.textContent = arkusz;
  document.head.appendChild(s);
}

/* ── Zmiana szerokości kolumn ──────────────────────────────────── */

/** @param {HTMLElement} siatka */
function ustawUchwyty(siatka){
  if(trwaZmiana) return;
  siatka.querySelectorAll('.__rh').forEach(u => u.remove());
  const kolumny = /** @type {HTMLElement[]} */ (
    Array.from(siatka.children).filter(el => el.classList.contains('ps-col')));
  if(kolumny.length < 2) return;
  const ramka = siatka.getBoundingClientRect();
  if(ramka.width < 50) return;

  kolumny.slice(0, -1).forEach((kolumna, i) => {
    const kr = kolumna.getBoundingClientRect();
    if(!kr.width) return;
    const uchwyt = document.createElement('div');
    uchwyt.className = '__rh';
    uchwyt.style.left = ((kr.right - ramka.left) + ODSTEP / 2) + 'px';
    const pasek = document.createElement('div');
    pasek.className = '__rh-bar';
    uchwyt.appendChild(pasek);
    uchwyt.addEventListener('mousedown', (e) => zacznijZmiane(e, siatka, kolumny, i));
    siatka.appendChild(uchwyt);
  });
}

/**
 * @param {MouseEvent} e
 * @param {HTMLElement} siatka
 * @param {HTMLElement[]} kolumny
 * @param {number} idx
 */
function zacznijZmiane(e, siatka, kolumny, idx){
  e.preventDefault();
  trwaZmiana = true;
  const uchwyt = /** @type {HTMLElement} */ (e.currentTarget);
  uchwyt.classList.add('act');

  const szerokosci = kolumny.map(k => k.getBoundingClientRect().width);
  const x0 = e.clientX;
  const lewa0 = szerokosci[idx];
  const prawa0 = szerokosci[idx + 1];
  const razem = lewa0 + prawa0;
  const zaznaczenie = document.body.style.userSelect;
  document.body.style.userSelect = 'none';
  document.body.style.cursor = 'col-resize';

  /** @param {MouseEvent} ev */
  function wRuchu(ev){
    const dx = ev.clientX - x0;
    let lewa = lewa0 + dx;
    let prawa = prawa0 - dx;
    // Suma szerokości zostaje stała: zwężenie jednej kolumny poszerza sąsiednią.
    if(lewa < MIN_SZEROKOSC){ lewa = MIN_SZEROKOSC; prawa = razem - MIN_SZEROKOSC; }
    if(prawa < MIN_SZEROKOSC){ prawa = MIN_SZEROKOSC; lewa = razem - MIN_SZEROKOSC; }
    szerokosci[idx] = lewa;
    szerokosci[idx + 1] = prawa;
    siatka.style.gridTemplateColumns = szerokosci.map(w => w + 'px').join(' ');
  }

  function naKoniec(){
    document.removeEventListener('mousemove', wRuchu);
    document.removeEventListener('mouseup', naKoniec);
    document.body.style.userSelect = zaznaczenie;
    document.body.style.cursor = '';
    uchwyt.classList.remove('act');
    trwaZmiana = false;
    setTimeout(() => ustawUchwyty(siatka), 60);
  }

  document.addEventListener('mousemove', wRuchu);
  document.addEventListener('mouseup', naKoniec);
}

/* ── Zmiana kolejności kart ────────────────────────────────────── */

function wyczyscZnak(el){
  const lista = el ? [el] : Array.from(
    document.querySelectorAll('.__drop-above, .__drop-below'));
  lista.forEach(x => x.classList && x.classList.remove('__drop-above', '__drop-below'));
}

/** @param {HTMLElement} karta */
function przygotujKarte(karta){
  if(karta.dataset.danacoDrag) return;
  karta.dataset.danacoDrag = 'gotowa';
  const naglowek = /** @type {HTMLElement} */ (karta.querySelector('.card-head'));
  if(!naglowek) return;

  naglowek.addEventListener('mousedown', (e) => {
    // Chwyt tylko na tle nagłówka — przyciski i łącza mają zostać klikalne.
    const cel = /** @type {HTMLElement} */ (e.target);
    if(cel.closest('button, a, .card-action, [role="button"]')) return;
    karta.draggable = true;
  });
  naglowek.addEventListener('mouseup', () => {
    if(!przeciagana) karta.draggable = false;
  });

  karta.addEventListener('dragstart', (e) => {
    if(!karta.draggable){ e.preventDefault(); return; }
    przeciagana = karta;
    if(e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    // Klasa dopiero w następnej klatce: nadana od razu, zabrałaby
    // przeglądarce obraz przeciąganego elementu.
    requestAnimationFrame(() => karta.classList.add('dragging-card'));
  });
  karta.addEventListener('dragend', () => {
    karta.draggable = false;
    karta.classList.remove('dragging-card');
    przeciagana = null;
    wyczyscZnak();
  });
  karta.addEventListener('dragover', (e) => {
    if(!przeciagana || przeciagana === karta) return;
    e.preventDefault();
    wyczyscZnak();
    const r = karta.getBoundingClientRect();
    karta.classList.add(e.clientY < r.top + r.height / 2 ? '__drop-above' : '__drop-below');
  });
  karta.addEventListener('dragleave', (e) => {
    const skad = /** @type {Node} */ (e.relatedTarget);
    if(!karta.contains(skad)) wyczyscZnak(karta);
  });
  karta.addEventListener('drop', (e) => {
    e.preventDefault();
    const nad = karta.classList.contains('__drop-above');
    wyczyscZnak();
    if(!przeciagana || przeciagana === karta) return;
    karta.parentNode.insertBefore(przeciagana, nad ? karta : karta.nextSibling);
  });
}

/* ── Przegląd drzewa ───────────────────────────────────────────── */

export function przejrzyj(){
  const siatki = /** @type {NodeListOf<HTMLElement>} */ (
    document.querySelectorAll('#pulpit-sprawy .sprawa-grid'));
  siatki.forEach(siatka => {
    ustawUchwyty(siatka);
    if(!siatka.dataset.danacoDragObserwator){
      siatka.dataset.danacoDragObserwator = 'tak';
      new ResizeObserver(() => { if(!trwaZmiana) ustawUchwyty(siatka); }).observe(siatka);
    }
  });
  const karty = /** @type {NodeListOf<HTMLElement>} */ (
    document.querySelectorAll('#pulpit-sprawy .ps-col .card'));
  karty.forEach(przygotujKarte);
}

/* ── Zaczepienie ───────────────────────────────────────────────── */

function zaczep(nazwa, warunek){
  // Klucz wyliczany — sięgamy po `window` bez opisanego kształtu.
  const globalne = /** @type {any} */ (window);
  const fn = globalne[nazwa];
  if(typeof fn !== 'function'){ setTimeout(() => zaczep(nazwa, warunek), 300); return; }
  if(fn.__danacoDrag) return;
  const poprzedni = fn;
  const owinieta = function(...argumenty){
    const wynik = poprzedni.apply(this, argumenty);
    if(warunek(argumenty[0])) setTimeout(przejrzyj, 200);
    return wynik;
  };
  owinieta.__danacoDrag = true;
  globalne[nazwa] = owinieta;
}

/* Wołane raz, z punktu wejścia. */
export function zainstaluj(){
  wstawArkusz();
  // `goTab` przełącza widok — przegląd ma sens tylko przy wejściu na pulpit;
  // `renderPulpitSprawy` przebudowuje karty, więc zawsze.
  zaczep('goTab', (widok) => !!widok && String(widok).indexOf('pulpit') !== -1);
  zaczep('renderPulpitSprawy', () => true);
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', przejrzyj);
  } else {
    przejrzyj();
  }
}
