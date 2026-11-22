// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   DYKTOWANIE — obróbka frazy z rozpoznawania mowy
   ════════════════════════════════════════════════════════════════════
   Rozpoznawanie mowy oddaje surową frazę: bez wielkiej litery, bez kropki,
   z wtrąceniami („yyy", „no", „wiesz"), które mówi się, a których się nie
   pisze. Ten moduł zamienia ją w zdanie nadające się do wstawienia
   w rozmowę.

   Trzy rzeczy są tu polskie i dlatego mają testy:

   1. Wtrącenia usuwane są PO GRANICACH SŁÓW. Bez tego „no" wycięłoby się
      ze środka „nowy" albo „norma", a lista wtrąceń jest ustawieniem
      operatora, więc może zawierać cokolwiek.
   2. Dłuższe wtrącenia idą pierwsze. Przy liście „no, no i" usunięcie
      krótszego najpierw zostawiłoby sierotę „i".
   3. Wtrącenie stojące między przecinkami zostawia po sobie drugi przecinek
      („sąd orzekł, no, że tak"). Ciąg przecinków zbijany jest do jednego,
      a przecinek otwierający zdanie znika.
   4. Znak końca wybiera pierwsze słowo: zdanie zaczynające się od „czy",
      „kiedy", „dlaczego", „jak", „gdzie", „kto", „co", „ile" dostaje pytajnik,
      pozostałe kropkę.

   Ustawienia wchodzą parametrem, nie z przestrzeni globalnej — dzięki temu
   funkcja jest czysta i da się ją sprawdzić bez uruchamiania czatu.

   Nazwy globalne nadaje `zgodnosc.js`; testy: `testy/dyktowanie.test.js`.
   ════════════════════════════════════════════════════════════════════ */

/* Pierwsze słowo zdania rozstrzyga o znaku końca. */
export const SLOWA_PYTAJACE = ['czy', 'kiedy', 'dlaczego', 'jak', 'gdzie', 'kto', 'co', 'ile'];

/**
 * Usunięcie wtrąceń wymienionych w ustawieniach.
 * @param {string} tekst
 * @param {string} lista wtrącenia rozdzielone przecinkami
 */
export function filtrujWtracenia(tekst, lista){
  let t = String(tekst == null ? '' : tekst);
  const slowa = String(lista || '')
    .split(',').map(w => w.trim()).filter(Boolean)
    // Dłuższe najpierw: przy „no, no i" usunięcie krótszego zostawiłoby „i".
    .sort((a, b) => b.length - a.length);
  slowa.forEach(w => {
    const wz = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp('(^|[\\s,;])' + wz + '(?=$|[\\s,;.!?…])', 'gi'), '$1');
  });
  return t
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;!?…])/g, '$1')
    // Wtrącenie stojące MIĘDZY przecinkami zostawia po sobie drugi przecinek
    // („sąd orzekł, no, że tak" → „sąd orzekł,, że tak"). Zbijamy ciąg
    // przecinków i średników do pierwszego z nich.
    .replace(/([,;])(?:\s*[,;])+/g, '$1')
    // Wtrącenie na początku zostawia przecinek otwierający zdanie.
    .replace(/^[\s,;]+/, '')
    .trim();
}

/**
 * Surowa fraza z rozpoznawania mowy → zdanie.
 * @param {string} surowa
 * @param {{dyk_wtracenia?: boolean, dyk_wtracenia_lista?: string,
 *          dyk_zdania?: boolean, dyk_interpunkcja?: boolean}} [ustawienia]
 *        brak ustawień znaczy „nic nie zmieniaj poza przycięciem"
 */
export function przetworzFraze(surowa, ustawienia){
  const u = ustawienia || {};
  let t = String(surowa == null ? '' : surowa).trim();
  if(u.dyk_wtracenia) t = filtrujWtracenia(t, u.dyk_wtracenia_lista);
  if(!t) return '';
  if(u.dyk_zdania || u.dyk_interpunkcja){
    t = t.charAt(0).toUpperCase() + t.slice(1);
  }
  if(u.dyk_interpunkcja && !/[.!?…:;]$/.test(t)){
    const pierwsze = (t.split(/\s+/)[0] || '').toLowerCase()
      .replace(/[^a-ząćęłńóśźż]/g, '');
    t += SLOWA_PYTAJACE.indexOf(pierwsze) >= 0 ? '?' : '.';
  }
  return t;
}
