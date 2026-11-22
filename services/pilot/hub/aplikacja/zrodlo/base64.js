// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   BASE64 — bajty ↔ tekst, w zwykłej i adresowej (url) postaci
   ════════════════════════════════════════════════════════════════════
   Jedno miejsce na trzy funkcje, które dotąd miały kopie:

   - `base64urlNaBufor` i `buforNaBase64url` — postać adresowa (`-` i `_`
     zamiast `+` i `/`, bez `=`). Tego wymaga WebAuthn: identyfikatory
     i wyzwania kluczy dostępu (passkey) na ekranie blokady. Dwie kopie,
     w hub-lockscreen.js i hub-pozostale.js, były identyczne co do znaku
     — i dokładnie to jest ryzyko kopii: poprawka w jednej nie dociera do
     drugiej, a obie stoją na drodze logowania.
   - `buforNaBase64` — zwykła postać dla wgrywanego pliku (hub-edytor.js,
     dawne arrayBufferToBase64). Bajty idą do `String.fromCharCode`
     porcjami po 32 KiB: jedno wywołanie na całym pliku przekracza limit
     argumentów funkcji przy plikach rzędu megabajtów.

   Wszystkie trzy są czyste i działają w Node (atob/btoa są globalne),
   więc zgodność z dawnymi kopiami sprawdza porównanie na losowych
   buforach, a poprawność — testy względem Buffer z Node.

   Nazwę globalną nadaje `zgodnosc.js`; testy: `testy/base64.test.js`.
   ════════════════════════════════════════════════════════════════════ */

const PORCJA = 0x8000; // 32 KiB — bezpieczny rozmiar dla fromCharCode.apply

/** @param {Uint8Array} bajty */
function naBinarny(bajty){
  let binarny = '';
  for(let i = 0; i < bajty.length; i += PORCJA){
    binarny += String.fromCharCode.apply(null, bajty.subarray(i, Math.min(i + PORCJA, bajty.length)));
  }
  return binarny;
}

/**
 * Bajty → base64 (zwykła postać, z dopełnieniem `=`).
 * @param {ArrayBuffer | ArrayBufferView} bufor
 */
export function buforNaBase64(bufor){
  const bajty = ArrayBuffer.isView(bufor)
    ? new Uint8Array(bufor.buffer, bufor.byteOffset, bufor.byteLength)
    : new Uint8Array(bufor);
  return btoa(naBinarny(bajty));
}

/**
 * Bajty → base64url (bez dopełnienia) — postać, której wymaga WebAuthn.
 * @param {ArrayBuffer | ArrayBufferView} bufor
 */
export function buforNaBase64url(bufor){
  return buforNaBase64(bufor).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * base64url (z dopełnieniem albo bez) → ArrayBuffer.
 * @param {string} tekst
 * @returns {ArrayBuffer}
 */
export function base64urlNaBufor(tekst){
  let t = String(tekst).replace(/-/g, '+').replace(/_/g, '/');
  while(t.length % 4) t += '=';
  const binarny = atob(t);
  const bajty = new Uint8Array(binarny.length);
  for(let i = 0; i < binarny.length; i++) bajty[i] = binarny.charCodeAt(i);
  return bajty.buffer;
}
