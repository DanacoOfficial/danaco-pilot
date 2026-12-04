// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Formatowanie treści odpowiedzi.

   Model odpowiada w Markdownie. Bez tego kroku Operator widzi surowe gwiazdki,
   grzbiety i płotki, a wielokrotne akapity sklejają się w jeden blok — dokładnie
   to pokazał zrzut z rozmowy podczas przebudowy.

   Logika przeniesiona z produkcji (`eadmin.js`, `renderujTresc`) — ten sam
   zakres: bloki kodu z przyciskiem „kopiuj", kod w linii, pogrubienia, trzy
   poziomy nagłówków, listy, akapity. Nic tu nie wymyślono: zmieniły się tylko
   klasy, z własnych `ea-*` na komponenty systemu. */

import { el } from './elementy.js';

/* Treść modelu jest danymi, nie znacznikiem: wszystko, co trafia do `innerHTML`,
   przechodzi najpierw przez to. Kolejność ma znaczenie — `&` musi być pierwszy. */
function eskapuj(t) {
  return String(t == null ? '' : t)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function blokKodu(czesc) {
  const linie = czesc.replace(/^\n/, '').split('\n');
  const jezyk = /^[\w+-]*$/.test(linie[0] || '') ? linie.shift() : '';
  const kod = linie.join('\n').replace(/\n$/, '');

  const blok = el('div', ['dp-wypowiedz__blok-kodu']);
  const pre = el('pre', ['dp-wypowiedz__kod']);
  const code = el('code', [], { textContent: kod });
  if (jezyk) code.dataset.jezyk = jezyk;
  pre.append(code);

  /* Przycisk z systemu, nie własny: ten sam kształt co reszta przycisków
     cichych w module. */
  const kopiuj = el('button', ['dp-przycisk', 'dp-przycisk--cichy', 'dp-przycisk--sm',
                               'dp-wypowiedz__kopiuj'],
                    { type: 'button', textContent: 'kopiuj' });
  kopiuj.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(kod);
      kopiuj.textContent = 'skopiowano';
    } catch {
      /* Schowek bywa niedostępny (brak zgody, strona bez bezpiecznego
         połączenia) — mówimy o tym wprost, zamiast udawać, że się udało. */
      kopiuj.textContent = 'nie udało się';
    }
    setTimeout(() => { kopiuj.textContent = 'kopiuj'; }, 1400);
  });

  blok.append(pre, kopiuj);
  return blok;
}

function akapity(czesc) {
  const html = eskapuj(czesc)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, '<ul>$1</ul>')
    .replace(/\n{2,}/g, '</p><p>')
    .replace(/\n/g, '<br>');
  const d = el('div');
  d.innerHTML = `<p>${html}</p>`;
  return d;
}

/** Wypełnia `cel` sformatowaną treścią, zastępując to, co w nim było. */
export function renderujTresc(cel, tekst) {
  cel.replaceChildren();
  const czesci = String(tekst || '').split(/```/);
  czesci.forEach((czesc, i) => {
    if (i % 2 === 1) cel.append(blokKodu(czesc));
    else if (czesc) cel.append(akapity(czesc));
  });
  return cel;
}
