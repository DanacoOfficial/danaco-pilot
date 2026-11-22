// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Nakładka modalna — jedna definicja dla paneli i terminala. Wcześniej każdy
   z nich miał własną, identyczną kopię: tworzenie tła, nasłuch Escape,
   zamykanie kliknięciem obok i sprzątanie. To właśnie ta logika odpowiada za
   szczelność modułu, więc nie może istnieć w dwóch wersjach — poprawka w jednej
   omijałaby drugą.

   W danej chwili otwarte jest najwyżej jedno okno: otwarcie kolejnego zamyka
   poprzednie, żeby nie powstawał stos nakładek bez wyjścia. */

import { el } from './elementy.js';
import { ikona } from './ikony.js';

let otwarte = null;

/* Kolejność tabulatora wewnątrz okna. Liczona przy każdym naciśnięciu, bo
   zawartość okna się zmienia (wczytanie listy, pojawienie się przycisków). */
function ogniskowalne(okno) {
  return [...okno.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter(e => e.getClientRects().length && !e.disabled);
}

export function zamknijOkno() {
  if (!otwarte) return;
  otwarte.nakladka.remove();
  document.removeEventListener('keydown', otwarte.naEscape);
  document.removeEventListener('keydown', otwarte.naTab, true);
  /* Ognisko wraca tam, skąd okno otwarto — inaczej użytkownik klawiatury
     zostaje na `body` i musi szukać miejsca, w którym był. Element źródłowy
     bywa już usunięty (okno otwarte z menu, które samo się zamknęło), więc
     wtedy ognisko idzie do pola wpisu: to punkt wyjścia całego modułu. */
  const skad = otwarte.skad;
  const zapasowe = document.querySelector('.pilot-kompozytor__wnetrze .dp-pole');
  /* `document.activeElement` bywa `body` — na przykład gdy okno otwarto
     wywołaniem `click()` z kodu, a nie klawiszem czy myszą. `body` ogniska
     nie przyjmuje, więc traktujemy go jak brak miejsca powrotu. */
  const zdatny = skad && skad !== document.body && document.contains(skad)
    && typeof skad.focus === 'function';
  const cel = zdatny ? skad : zapasowe;
  /* Po bieżącym zdarzeniu: ognisko ustawione w trakcie obsługi `keydown`
     bywa zaraz potem gubione, gdy przeglądarka kończy przetwarzać klawisz. */
  if (cel) setTimeout(() => cel.focus(), 0);
  otwarte = null;
}

export function czyOtwarte(znacznik) {
  return Boolean(otwarte) && (znacznik === undefined || otwarte.znacznik === znacznik);
}

/* Zwraca element treści okna; wywołujący go wypełnia. */
export function otworzOkno({ tytul, klasy = [], znacznik, dodatkoweWNaglowku = [] }) {
  zamknijOkno();

  const nakladka = el('div', ['dp-nakladka']);
  const okno = el('div', ['dp-modal', ...klasy]);
  okno.setAttribute('role', 'dialog');
  okno.setAttribute('aria-modal', 'true');
  okno.setAttribute('aria-label', tytul);

  const naglowek = el('header', ['dp-modal__naglowek']);
  naglowek.append(el('h2', ['dp-karta__tytul'], { textContent: tytul }),
                  el('span', ['dp-odpychacz']), ...dodatkoweWNaglowku);

  const zamknij = el('button', ['dp-przycisk', 'dp-przycisk--cichy', 'dp-przycisk--sm'],
                     { type: 'button' });
  /* Zamknięcie ma jedną postać w całym module: ikona ✕. Panel zamykany
     NAPISEM, a drugi czat i tablice ikoną, to dwa różne sposoby na tę samą
     rzecz w jednym oknie. Nazwa zostaje w `aria-label`, więc czytnik ekranu
     nadal mówi „Zamknij". */
  zamknij.setAttribute('aria-label', 'Zamknij');
  zamknij.title = 'Zamknij';
  zamknij.append(ikona('zamknij'));
  zamknij.addEventListener('click', zamknijOkno);
  naglowek.append(zamknij);

  const tresc = el('div', ['dp-stos', 'dp-stos--3']);
  okno.append(naglowek, tresc);
  nakladka.append(okno);
  document.body.append(nakladka);

  /* Nasłuchy zdejmowane w KAŻDEJ ścieżce zamknięcia — inaczej po dziesięciu
     otwarciach zostaje dziesięć martwych nasłuchów. */
  const naEscape = (e) => { if (e.key === 'Escape') zamknijOkno(); };
  document.addEventListener('keydown', naEscape);

  /* Pułapka ogniska: bez niej tabulator schodzi do treści POD oknem —
     użytkownik klawiatury wychodzi z okna, którego wzrokowo nie opuścił.
     Zmierzone przed poprawką: 15 z 25 kroków lądowało poza oknem. */
  const naTab = (e) => {
    if (e.key !== 'Tab' || !otwarte) return;
    const lista = ogniskowalne(okno);
    if (!lista.length) return;
    const pierwszy = lista[0];
    const ostatni = lista[lista.length - 1];
    const aktywny = document.activeElement;
    if (!okno.contains(aktywny)) { e.preventDefault(); pierwszy.focus(); return; }
    if (e.shiftKey && aktywny === pierwszy) { e.preventDefault(); ostatni.focus(); }
    else if (!e.shiftKey && aktywny === ostatni) { e.preventDefault(); pierwszy.focus(); }
  };
  document.addEventListener('keydown', naTab, true);

  nakladka.addEventListener('pointerdown', (e) => { if (e.target === nakladka) zamknijOkno(); });

  otwarte = { nakladka, naEscape, naTab, znacznik, skad: document.activeElement };
  zamknij.focus();
  return tresc;
}

/* Stopka z działaniem, przyklejona do dołu okna — przy dłuższej treści przycisk
   uciekał pod krawędź i trzeba go było szukać przewijaniem. */
export function stopkaOkna(...dzialania) {
  const stopka = el('div', ['dp-modal__stopka', 'pilot-stopka-lepka']);
  stopka.append(...dzialania);
  return stopka;
}
