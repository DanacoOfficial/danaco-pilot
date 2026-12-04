// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   PRYMITYWY DOSTĘPNOŚCI — moduł
   ════════════════════════════════════════════════════════════════════
   Cztery braki powtarzają się w całym interfejsie i żaden nie jest cechą
   pojedynczego komponentu, więc domyka je jedna warstwa:

   1. Obszar przewijalny bez przystanku Tab i bez nazwy — użytkownik
      klawiatury nie ma jak go przewinąć (axe: scrollable-region-focusable).
   2. Etykieta stojąca obok pola zamiast być z nim związana atrybutem
      `for` — czytnik ekranu odczytuje pole jako nienazwane.
   3. Pole bez nazwy, dla którego jedyną wskazówką jest podpowiedź w polu.
   4. Nawigacja główna, w której każda z 21 pozycji była osobnym
      przystankiem Tab — droga do treści liczyła 26 naciśnięć (I-04).

   Warstwa działa na gotowym drzewie: nie zmienia wyglądu, nie przenosi
   węzłów, dopisuje wyłącznie atrybuty i steruje kolejnością Tab. Sekcje
   budowane skryptami dochodzą przez obserwatora zmian.
   ════════════════════════════════════════════════════════════════════ */

const ZNACZNIK = 'danacoDostepnosc';

function nazwaZOtoczenia(el){
  // Kolejność szukania nazwy: własny nagłówek, tytuł karty nad obszarem,
  // etykieta strefy. Zwraca krótki tekst albo pusty łańcuch.
  const wlasny = el.querySelector('h1, h2, h3, .card-title, .zone-label');
  if(wlasny && wlasny.textContent.trim()) return wlasny.textContent.trim();
  const karta = el.closest('.card, .zone, .sec-box');
  if(karta){
    const tyt = karta.querySelector('.card-title, .zone-label, h1, h2, h3');
    if(tyt && tyt.textContent.trim()) return tyt.textContent.trim();
  }
  const poprzedni = el.previousElementSibling;
  if(poprzedni && poprzedni.textContent.trim()) return poprzedni.textContent.trim();
  return '';
}

function nazwijObszaryPrzewijalne(korzen){
  const kandydaci = /** @type {NodeListOf<HTMLElement>} */ (
    korzen.querySelectorAll('div, section, nav, aside, ul, ol, table'));
  kandydaci.forEach(el => {
    if(el.dataset[ZNACZNIK]) return;
    if(el.offsetParent === null) return;
    const st = getComputedStyle(el);
    const przewija = (st.overflowY === 'auto' || st.overflowY === 'scroll')
      && el.scrollHeight > el.clientHeight + 4;
    if(!przewija) return;
    el.dataset[ZNACZNIK] = 'obszar';
    if(el.tabIndex < 0) el.tabIndex = 0;
    if(!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')){
      const nazwa = nazwaZOtoczenia(el);
      el.setAttribute('aria-label', nazwa ? nazwa.slice(0, 60) : 'Obszar przewijalny');
    }
    // Rola `region` jest dozwolona dla pojemnika ogólnego; nav, aside,
    // section, table i lista mają własną rolę wynikającą ze znacznika
    // i nadanie im innej jest błędem, nie uzupełnieniem.
    if(!el.getAttribute('role') && el.tagName === 'DIV'){
      el.setAttribute('role', 'region');
    }
  });
}

function zwiazEtykiety(korzen){
  // Wzorzec powtarzany w ustawieniach: <label class="fld-label">Imię</label>
  // stoi jako RODZEŃSTWO pola, więc bez atrybutu `for` nic ich nie łączy.
  korzen.querySelectorAll('label:not([for])').forEach(lab => {
    if(lab.dataset[ZNACZNIK]) return;
    if(lab.querySelector('input, select, textarea')) return;
    let pole = lab.nextElementSibling;
    if(!(pole && /^(INPUT|SELECT|TEXTAREA)$/.test(pole.tagName))){
      const rodzic = lab.parentElement;
      pole = rodzic ? rodzic.querySelector('input, select, textarea') : null;
    }
    if(!pole) return;
    if(!pole.id) pole.id = 'pole-' + Math.random().toString(36).slice(2, 9);
    lab.setAttribute('for', pole.id);
    lab.dataset[ZNACZNIK] = 'etykieta';
  });
}

/* Pole bez etykiety, podpowiedzi i tytułu — a jednak podpisane na ekranie:
   tekst stoi obok jako zwykły węzeł, nie jako <label>. Bierzemy go, bo
   jest tym, co użytkownik widzi; lepsze to niż pole odczytywane jako
   bezimienne albo nazwane identyfikatorem z kodu. */
function tekstPrzedPolem(pole){
  const poprzedni = pole.previousElementSibling;
  if(poprzedni && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(poprzedni.tagName)){
    const tekst = (poprzedni.textContent || '').trim();
    if(tekst && tekst.length < 60) return tekst;
  }
  const rodzic = pole.parentElement;
  if(rodzic){
    const wlasny = Array.from(rodzic.childNodes)
      .filter(n => n.nodeType === 3)
      .map(n => n.textContent.trim())
      .join(' ')
      .trim();
    if(wlasny && wlasny.length < 60) return wlasny;
  }
  return '';
}

function nazwijPolaBezEtykiety(korzen){
  korzen.querySelectorAll('input, select, textarea').forEach(pole => {
    if(pole.type === 'hidden' || pole.dataset[ZNACZNIK]) return;
    const maNazwe = pole.getAttribute('aria-label')
      || pole.getAttribute('aria-labelledby')
      || pole.closest('label')
      || (pole.id && document.querySelector('label[for="' + CSS.escape(pole.id) + '"]'));
    if(maNazwe){ pole.dataset[ZNACZNIK] = 'ma-nazwe'; return; }
    const zastepcza = pole.getAttribute('placeholder')
      || pole.title
      || tekstPrzedPolem(pole);
    if(zastepcza){
      pole.setAttribute('aria-label', zastepcza.slice(0, 80));
      pole.dataset[ZNACZNIK] = 'z-otoczenia';
    }
  });
}

/* ── Nawigacja główna jako jeden przystanek klawisza Tab ──────────
   Pasek boczny ma 21 pozycji i każda była osobnym przystankiem, więc
   droga do treści liczyła 26 naciśnięć (ustalenie I-04). Wzorzec
   złożonej kontrolki: jeden przystanek na całą nawigację, ruch wewnątrz
   strzałkami, Home i End na krańce. Łącze pomijające zostaje dla tych,
   którzy w nawigację nie chcą wchodzić w ogóle.
   Pozycje spoza nawigacji (Pulpit, przełącznik motywu, konto) zostają
   osobnymi przystankami — nie są listą, tylko pojedynczymi działaniami. */
function widocznyElement(el){
  return el.checkVisibility
    ? el.checkVisibility({ checkVisibilityCSS: true })
    : el.offsetParent !== null;
}

let odswiezNawigacje = null;

function nawigacjaJednymPrzystankiem(){
  const nawigacja = /** @type {HTMLElement} */ (document.querySelector('nav.sb-nav'));
  // Własny znacznik, nie wspólny: pasek nawigacji jest też obszarem
  // przewijalnym i dostał już znacznik od tamtego przebiegu, więc
  // sprawdzanie wspólnego zwracało „zrobione" zanim cokolwiek zrobiono.
  if(!nawigacja || nawigacja.dataset.danacoNawigacja) return;
  nawigacja.dataset.danacoNawigacja = 'jeden-przystanek';

  const pozycje = () => Array.from(
    /** @type {NodeListOf<HTMLElement>} */ (nawigacja.querySelectorAll('a[href], button'))
  ).filter(widocznyElement);

  /** @param {HTMLElement} aktywna */
  function ustaw(aktywna){
    pozycje().forEach(el => { el.tabIndex = (el === aktywna) ? 0 : -1; });
  }

  function odswiez(){
    const lista = pozycje();
    if(!lista.length) return;
    const biezaca = lista.find(el => el.tabIndex === 0)
      || /** @type {HTMLElement} */ (nawigacja.querySelector('.sb-link.active'))
      || lista[0];
    ustaw(lista.includes(biezaca) ? biezaca : lista[0]);
  }

  nawigacja.addEventListener('keydown', (zdarzenie) => {
    const e = /** @type {KeyboardEvent} */ (zdarzenie);
    const lista = pozycje();
    const i = lista.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    if(i < 0) return;
    let cel = null;
    if(e.key === 'ArrowDown' || e.key === 'ArrowRight') cel = lista[(i + 1) % lista.length];
    else if(e.key === 'ArrowUp' || e.key === 'ArrowLeft') cel = lista[(i - 1 + lista.length) % lista.length];
    else if(e.key === 'Home') cel = lista[0];
    else if(e.key === 'End') cel = lista[lista.length - 1];
    if(!cel) return;
    e.preventDefault();
    ustaw(cel);
    cel.focus();
  });

  nawigacja.addEventListener('focusin', (zdarzenie) => {
    const cel = /** @type {HTMLElement} */ (zdarzenie.target);
    const el = /** @type {HTMLElement} */ (cel.closest && cel.closest('a[href], button'));
    if(el && nawigacja.contains(el)) ustaw(el);
  });

  odswiez();
  odswiezNawigacje = odswiez;
}

export function przejdz(korzen){
  try {
    zwiazEtykiety(korzen);
    nazwijPolaBezEtykiety(korzen);
    nazwijObszaryPrzewijalne(korzen);
    nawigacjaJednymPrzystankiem();
    // Lista spraw w pasku bocznym przebudowuje się przy każdym odświeżeniu
    // magazynu; bez tego nowe pozycje wracałyby do kolejności Tab.
    if(odswiezNawigacje) odswiezNawigacje();
  } catch(e){
    console.warn('[dostępność] przebieg przerwany:', e);
  }
}

// Uchwyt licznika: w przeglądarce liczba, w Node obiekt. Trzymamy go
// jako „coś albo nic", bo interesuje nas wyłącznie, czy przebieg jest
// już zamówiony.
let zaplanowane = null;
function zaplanuj(){
  if(zaplanowane) return;
  zaplanowane = setTimeout(() => { zaplanowane = null; przejdz(document); }, 400);
}

function start(){
  przejdz(document);
  new MutationObserver(zaplanuj).observe(document.body,
    { childList: true, subtree: true });
  // Przełączenie zakładki odsłania sekcję, która do tej pory miała zerowe
  // wymiary — obszary przewijalne dają się rozpoznać dopiero wtedy.
  if(typeof window.goTab === 'function' && !window.goTab.__dostepnoscHooked){
    const poprzedni = window.goTab;
    window.goTab = function(t){
      const wynik = poprzedni.apply(this, arguments);
      zaplanuj();
      return wynik;
    };
    window.goTab.__dostepnoscHooked = true;
  }
}

/* Wołane raz, z punktu wejścia. Punkt wejścia stoi w <head>, więc
   drzewo dokumentu jeszcze nie istnieje — pierwszy przebieg czeka
   na DOMContentLoaded. */
export function zainstaluj(){
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
}
