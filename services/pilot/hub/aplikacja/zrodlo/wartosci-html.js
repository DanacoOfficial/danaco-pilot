// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   WARTOŚCI W HTML — dwa różne zadania, dwie różne funkcje
   ════════════════════════════════════════════════════════════════════
   Ta baza ma 28 własnych funkcji `esc`, w ośmiu wariantach, różniących
   się tym, co zamieniają: jedne `& < >`, inne `& < > "`, jeszcze inne
   `& < > " '`. Rozbieżność sama w sobie jest kłopotem, ale nie największym.

   ── Dlaczego to nie jest jedna funkcja ──────────────────────────
   Zamiana na encje HTML zabezpiecza wartość wstawianą JAKO TREŚĆ albo
   jako wartość atrybutu. Nie zabezpiecza wartości wstawianej do ŁAŃCUCHA
   JAVASCRIPT wewnątrz atrybutu zdarzenia, a tak powstają w tej bazie
   trzy przyciski:

     onclick="delZarz('" + esc(id) + "')"

   Przeglądarka najpierw ROZKODOWUJE encje w wartości atrybutu, a dopiero
   potem oddaje wynik parserowi JavaScriptu. `&#39;` wraca więc do postaci
   apostrofu ZANIM JavaScript zobaczy łańcuch — i zamyka go. Escapowanie
   HTML-owe daje tu poczucie bezpieczeństwa, którego nie daje w rzeczywistości:
   wariant zamieniający `'` na `&#39;` jest tak samo dziurawy jak ten, który
   apostrofu nie rusza wcale.

   To jest przy tym nie tylko kwestia bezpieczeństwa. Apostrof w danych jest
   normalny — nazwisko `O'Brien`, nazwa pliku `Pismo z 3'2026.docx` — i dziś
   po prostu psuje przycisk.

   `wLancuchuJs` robi więc dwa kroki w prawidłowej kolejności: najpierw
   ucieczka javascriptowa (odwrotny ukośnik i apostrof), potem zamiana na
   encje. Rozkodowanie encji przez przeglądarkę odtwarza wtedy dokładnie
   ten łańcuch, który parser JavaScriptu przeczyta jako poprawny literał.

   Właściwym docelowym rozwiązaniem jest `data-*` plus nasłuch delegowany,
   bez budowania kodu w atrybucie. To osobna zmiana; ta funkcja domyka
   trzy istniejące miejsca.

   Testy: `testy/wartosci-html.test.js`.
   ════════════════════════════════════════════════════════════════════ */

const ENCJE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Wartość wstawiana jako treść albo jako wartość atrybutu. */
export function wTekscie(wartosc){
  return String(wartosc == null ? '' : wartosc).replace(/[&<>"']/g, (z) => ENCJE[z]);
}

/** Wartość wstawiana do łańcucha JavaScript wewnątrz atrybutu zdarzenia.
    Kolejność kroków jest tu treścią — patrz nagłówek modułu. */
export function wLancuchuJs(wartosc){
  const js = String(wartosc == null ? '' : wartosc)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    // Separatory wierszy Unicode kończą literał w starszych silnikach.
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return wTekscie(js);
}
