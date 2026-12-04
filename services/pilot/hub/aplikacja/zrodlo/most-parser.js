// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   PARSER BLOKU STERUJĄCEGO MOSTU — moduł
   ════════════════════════════════════════════════════════════════════
   Czysta funkcja, bez DOM i bez stanu — bliźniak `studio-parser.js`.
   Rozpoznaje w odpowiedzi MODELU (i tylko tam) wywołanie silnika:

     [URUCHOM-SILNIK linia=<etap-pierwszy|I|II|III|IV|V|auto>
                     sprawa=<biezaca|nowa> zakres="<jedno zdanie po co>"]
     <zwięzłe uzasadnienie dla Operatora>
     [/URUCHOM-SILNIK]

   Wszystkie trzy atrybuty są wymagane. Brak któregokolwiek znaczy, że
   znacznik NIE jest rozpoznany i trafia do zwykłego tekstu — tak samo
   jak `[STUDIO-FRAGMENT]` bez `id`. Blok niezamknięty również zostaje
   tekstem, a skan biegnie dalej, więc kolejny KOMPLETNY blok nadal działa.

   Rygor atrybutów nie jest tu ozdobą: rozpoznany blok stawia Operatorowi
   kartę potwierdzenia uruchomienia silnika. Model, który napisze
   „[URUCHOM-SILNIK]" w środku zdania, ma dostać zwykły tekst, nie kartę.

   Nazwę globalną (`window.DanacoMostParser`) nadaje `zgodnosc.js` —
   woła ją `hub-czat.js` przy składaniu odpowiedzi modelu.
   Testy: `testy/most-parser.test.js`.
   ════════════════════════════════════════════════════════════════════ */

export const LINIE_DOZWOLONE = ['etap-pierwszy', 'I', 'II', 'III', 'IV', 'V', 'auto'];
// znacznik otwierający: [URUCHOM-SILNIK <atrybuty dowolnej kolejności>]
var RE_OTWARCIE = /\[URUCHOM-SILNIK([ \t]+[^\]]*)?\]/g;
// pojedynczy atrybut klucz=wartość; wartość goła | "w cudzysłowie" | 'w apostrofach'
var RE_ATRYBUT = /([A-Za-z_][\w-]*)=("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s\]]+)/g;
var ZAMKNIECIE = '[/URUCHOM-SILNIK]';

function _odetnijSkrajneNoweLinie(t) {
  return String(t)
    .replace(/^(?:[ \t]*\r?\n)+/, '')
    .replace(/(?:\r?\n[ \t]*)+$/, '');
}
function _odcudzyslow(s) {
  s = String(s == null ? '' : s);
  if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"')
    || (s[0] === "'" && s[s.length - 1] === "'"))) return s.slice(1, -1);
  return s;
}
function _atrybuty(s) {
  var out = {};
  var re = new RegExp(RE_ATRYBUT.source, 'g');
  var m;
  while ((m = re.exec(s || '')) !== null) out[m[1]] = _odcudzyslow(m[2]);
  return out;
}

/**
 * parsuj(tekst) → {
 *   segmenty: [ {typ:'tekst', tresc} | {typ:'blok', linia, sprawa, zakres, uzasadnienie} ],
 *   bloki:    [ …tylko segmenty typu 'blok'… ],
 *   tekst:    połączona treść segmentów tekstowych (przycięta),
 * }
 */
export function parsuj(tekst) {
  var zrodlo = String(tekst == null ? '' : tekst).replace(/\r\n?/g, '\n');
  var segmenty = [];
  var bufor = '';
  var poz = 0;
  RE_OTWARCIE.lastIndex = 0;
  var m;
  while ((m = RE_OTWARCIE.exec(zrodlo)) !== null) {
    if (m.index < poz) continue;
    RE_OTWARCIE.lastIndex = Math.max(RE_OTWARCIE.lastIndex, poz);
    if (m.index < poz) continue;
    var koniecOtwarcia = m.index + m[0].length;
    var atr = _atrybuty(m[1]);
    if (!atr.linia || !atr.sprawa || !atr.zakres) {
      // atrybuty wymagane brakują ⇒ nie jest to rozpoznany znacznik —
      // zwykły tekst, skanuj dalej ZA nim
      bufor += zrodlo.slice(poz, koniecOtwarcia);
      poz = koniecOtwarcia;
      RE_OTWARCIE.lastIndex = poz;
      continue;
    }
    var gdzieZamkniecie = zrodlo.indexOf(ZAMKNIECIE, koniecOtwarcia);
    if (gdzieZamkniecie < 0) {
      // NIEZAMKNIĘTY: znacznik otwierający jako zwykły tekst, skan dalej
      bufor += zrodlo.slice(poz, koniecOtwarcia);
      poz = koniecOtwarcia;
      RE_OTWARCIE.lastIndex = poz;
      continue;
    }
    bufor += zrodlo.slice(poz, m.index);
    if (bufor) { segmenty.push({ typ: 'tekst', tresc: bufor }); bufor = ''; }
    segmenty.push({
      typ: 'blok', linia: atr.linia, sprawa: atr.sprawa, zakres: atr.zakres,
      uzasadnienie: _odetnijSkrajneNoweLinie(zrodlo.slice(koniecOtwarcia, gdzieZamkniecie)),
    });
    poz = gdzieZamkniecie + ZAMKNIECIE.length;
    RE_OTWARCIE.lastIndex = poz;
  }
  bufor += zrodlo.slice(poz);
  if (bufor) segmenty.push({ typ: 'tekst', tresc: bufor });

  var bloki = [];
  var teksty = [];
  for (var i = 0; i < segmenty.length; i++) {
    if (segmenty[i].typ === 'blok') bloki.push(segmenty[i]);
    else {
      var t = segmenty[i].tresc.trim();
      if (t) teksty.push(t);
    }
  }
  return { segmenty: segmenty, bloki: bloki, tekst: teksty.join('\n\n') };
}
