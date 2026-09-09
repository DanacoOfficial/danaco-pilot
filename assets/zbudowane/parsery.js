/* ══════════════════════════════════════════════════════════════════
   PLIK WYTWORZONY — nie edytować.
   Źródło: zrodlo/wejscie-parsery.js i parsery obok. Budowa: npm run buduj.
   Poprawka naniesiona tutaj znika przy najbliższej budowie, a bramka
   przed rewizją (narzedzia/kontrola-budowy.py) i tak zgłosi rozjazd.
   ══════════════════════════════════════════════════════════════════ */
(function() {
  "use strict";
  var RE_OTWARCIE$1 = /\[STUDIO-(WSTAW|ZASTAP)\]|\[STUDIO-FRAGMENT[ \t]+id=("[^"\]]*"|'[^'\]]*'|[^\]\s]+)[ \t]*\]/g;
  function _odetnijSkrajneNoweLinie$1(t) {
    return String(t).replace(/^(?:[ \t]*\r?\n)+/, "").replace(/(?:\r?\n[ \t]*)+$/, "");
  }
  function _odcudzyslow$1(id) {
    var s = String(id == null ? "" : id);
    if (s.length >= 2 && (s[0] === '"' && s[s.length - 1] === '"' || s[0] === "'" && s[s.length - 1] === "'")) return s.slice(1, -1);
    return s;
  }
  function parsuj$1(tekst) {
    var zrodlo = String(tekst == null ? "" : tekst).replace(/\r\n?/g, "\n");
    var segmenty = [];
    var bufor = "";
    var poz = 0;
    RE_OTWARCIE$1.lastIndex = 0;
    var m;
    while ((m = RE_OTWARCIE$1.exec(zrodlo)) !== null) {
      if (m.index < poz) continue;
      RE_OTWARCIE$1.lastIndex = Math.max(RE_OTWARCIE$1.lastIndex, poz);
      if (m.index < poz) continue;
      var rodzaj, id = "";
      if (m[1]) rodzaj = m[1] === "WSTAW" ? "wstaw" : "zastap";
      else {
        rodzaj = "fragment";
        id = _odcudzyslow$1(m[2]);
      }
      var zamkniecie = rodzaj === "fragment" ? "[/STUDIO-FRAGMENT]" : rodzaj === "wstaw" ? "[/STUDIO-WSTAW]" : "[/STUDIO-ZASTAP]";
      var koniecOtwarcia = m.index + m[0].length;
      var gdzieZamkniecie = zrodlo.indexOf(zamkniecie, koniecOtwarcia);
      if (gdzieZamkniecie < 0) {
        bufor += zrodlo.slice(poz, koniecOtwarcia);
        poz = koniecOtwarcia;
        continue;
      }
      bufor += zrodlo.slice(poz, m.index);
      if (bufor) {
        segmenty.push({ typ: "tekst", tresc: bufor });
        bufor = "";
      }
      segmenty.push({
        typ: "blok",
        rodzaj,
        id,
        tresc: _odetnijSkrajneNoweLinie$1(zrodlo.slice(koniecOtwarcia, gdzieZamkniecie))
      });
      poz = gdzieZamkniecie + zamkniecie.length;
      RE_OTWARCIE$1.lastIndex = poz;
    }
    bufor += zrodlo.slice(poz);
    if (bufor) segmenty.push({ typ: "tekst", tresc: bufor });
    var bloki = [];
    var teksty = [];
    for (var i = 0; i < segmenty.length; i++) {
      if (segmenty[i].typ === "blok") bloki.push(segmenty[i]);
      else {
        var t = segmenty[i].tresc.trim();
        if (t) teksty.push(t);
      }
    }
    return { segmenty, bloki, tekst: teksty.join("\n\n") };
  }
  const LINIE_DOZWOLONE = ["etap-pierwszy", "I", "II", "III", "IV", "V", "auto"];
  var RE_OTWARCIE = /\[URUCHOM-SILNIK([ \t]+[^\]]*)?\]/g;
  var RE_ATRYBUT = /([A-Za-z_][\w-]*)=("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s\]]+)/g;
  var ZAMKNIECIE = "[/URUCHOM-SILNIK]";
  function _odetnijSkrajneNoweLinie(t) {
    return String(t).replace(/^(?:[ \t]*\r?\n)+/, "").replace(/(?:\r?\n[ \t]*)+$/, "");
  }
  function _odcudzyslow(s) {
    s = String(s == null ? "" : s);
    if (s.length >= 2 && (s[0] === '"' && s[s.length - 1] === '"' || s[0] === "'" && s[s.length - 1] === "'")) return s.slice(1, -1);
    return s;
  }
  function _atrybuty(s) {
    var out = {};
    var re = new RegExp(RE_ATRYBUT.source, "g");
    var m;
    while ((m = re.exec(s || "")) !== null) out[m[1]] = _odcudzyslow(m[2]);
    return out;
  }
  function parsuj(tekst) {
    var zrodlo = String(tekst == null ? "" : tekst).replace(/\r\n?/g, "\n");
    var segmenty = [];
    var bufor = "";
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
        bufor += zrodlo.slice(poz, koniecOtwarcia);
        poz = koniecOtwarcia;
        RE_OTWARCIE.lastIndex = poz;
        continue;
      }
      var gdzieZamkniecie = zrodlo.indexOf(ZAMKNIECIE, koniecOtwarcia);
      if (gdzieZamkniecie < 0) {
        bufor += zrodlo.slice(poz, koniecOtwarcia);
        poz = koniecOtwarcia;
        RE_OTWARCIE.lastIndex = poz;
        continue;
      }
      bufor += zrodlo.slice(poz, m.index);
      if (bufor) {
        segmenty.push({ typ: "tekst", tresc: bufor });
        bufor = "";
      }
      segmenty.push({
        typ: "blok",
        linia: atr.linia,
        sprawa: atr.sprawa,
        zakres: atr.zakres,
        uzasadnienie: _odetnijSkrajneNoweLinie(zrodlo.slice(koniecOtwarcia, gdzieZamkniecie))
      });
      poz = gdzieZamkniecie + ZAMKNIECIE.length;
      RE_OTWARCIE.lastIndex = poz;
    }
    bufor += zrodlo.slice(poz);
    if (bufor) segmenty.push({ typ: "tekst", tresc: bufor });
    var bloki = [];
    var teksty = [];
    for (var i = 0; i < segmenty.length; i++) {
      if (segmenty[i].typ === "blok") bloki.push(segmenty[i]);
      else {
        var t = segmenty[i].tresc.trim();
        if (t) teksty.push(t);
      }
    }
    return { segmenty, bloki, tekst: teksty.join("\n\n") };
  }
  window.DanacoStudioParser = { parsuj: parsuj$1 };
  window.DanacoMostParser = {
    parsuj,
    LINIE_DOZWOLONE: LINIE_DOZWOLONE.slice()
  };
})();
