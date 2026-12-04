// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — parser bloków sterujących Studio (PROD-STUDIO-1)
   ─────────────────────────────────────────────────────────────
   Czysta funkcja bez zależności od DOM — moduł UMD: w przeglądarce
   window.DanacoStudioParser, w node module.exports (test_studio_parser.js).

   Bloki w odpowiedzi MODELU (tylko odpowiedzi modelu są parsowane):
     [STUDIO-WSTAW]…[/STUDIO-WSTAW]          → wstaw w miejscu kursora
     [STUDIO-ZASTAP]…[/STUDIO-ZASTAP]        → zastąp cały dokument
     [STUDIO-FRAGMENT id=…]…[/STUDIO-FRAGMENT] → podmień oznaczony zakres

   Odporność: blok niezamknięty = zwykły tekst (znacznik otwierający
   zostaje w treści, skan biegnie dalej — kolejne KOMPLETNE bloki nadal
   działają); wiele bloków = w kolejności wystąpienia; zagnieżdżeń brak
   (treść do PIERWSZEGO znacznika zamykającego).
   ═════════════════════════════════════════════════════════════ */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DanacoStudioParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // znacznik otwierający: [STUDIO-WSTAW] | [STUDIO-ZASTAP]
  // | [STUDIO-FRAGMENT id=<goły|"w cudzysłowie"|'w apostrofach'>]
  var RE_OTWARCIE = /\[STUDIO-(WSTAW|ZASTAP)\]|\[STUDIO-FRAGMENT[ \t]+id=("[^"\]]*"|'[^'\]]*'|[^\]\s]+)[ \t]*\]/g;

  function _odetnijSkrajneNoweLinie(t) {
    return String(t)
      .replace(/^(?:[ \t]*\r?\n)+/, '')
      .replace(/(?:\r?\n[ \t]*)+$/, '');
  }
  function _odcudzyslow(id) {
    var s = String(id == null ? '' : id);
    if (s.length >= 2 && ((s[0] === '"' && s[s.length - 1] === '"')
      || (s[0] === "'" && s[s.length - 1] === "'"))) return s.slice(1, -1);
    return s;
  }

  /**
   * parsuj(tekst) → {
   *   segmenty: [ {typ:'tekst', tresc} | {typ:'blok', rodzaj:'wstaw'|'zastap'|'fragment', id, tresc} ],
   *   bloki:    [ …tylko segmenty typu 'blok'… ],
   *   tekst:    połączona treść segmentów tekstowych (przycięta),
   * }
   */
  function parsuj(tekst) {
    var zrodlo = String(tekst == null ? '' : tekst).replace(/\r\n?/g, '\n');
    var segmenty = [];
    var bufor = '';           // tekst zwykły gromadzony do najbliższego bloku
    var poz = 0;
    RE_OTWARCIE.lastIndex = 0;
    var m;
    while ((m = RE_OTWARCIE.exec(zrodlo)) !== null) {
      if (m.index < poz) continue;          // znacznik wewnątrz już zjedzonego bloku
      RE_OTWARCIE.lastIndex = Math.max(RE_OTWARCIE.lastIndex, poz);
      if (m.index < poz) continue;
      var rodzaj, id = '';
      if (m[1]) rodzaj = m[1] === 'WSTAW' ? 'wstaw' : 'zastap';
      else { rodzaj = 'fragment'; id = _odcudzyslow(m[2]); }
      var zamkniecie = rodzaj === 'fragment' ? '[/STUDIO-FRAGMENT]'
        : (rodzaj === 'wstaw' ? '[/STUDIO-WSTAW]' : '[/STUDIO-ZASTAP]');
      var koniecOtwarcia = m.index + m[0].length;
      var gdzieZamkniecie = zrodlo.indexOf(zamkniecie, koniecOtwarcia);
      if (gdzieZamkniecie < 0) {
        // NIEZAMKNIĘTY: znacznik otwierający traktuj jako zwykły tekst,
        // skanuj dalej ZA nim (kolejne kompletne bloki wciąż działają)
        bufor += zrodlo.slice(poz, koniecOtwarcia);
        poz = koniecOtwarcia;
        continue;
      }
      bufor += zrodlo.slice(poz, m.index);
      if (bufor) { segmenty.push({ typ: 'tekst', tresc: bufor }); bufor = ''; }
      segmenty.push({
        typ: 'blok', rodzaj: rodzaj, id: id,
        tresc: _odetnijSkrajneNoweLinie(zrodlo.slice(koniecOtwarcia, gdzieZamkniecie)),
      });
      poz = gdzieZamkniecie + zamkniecie.length;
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

  return { parsuj: parsuj };
});
