// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   KLIENT LOKALNEGO MOSTKA SKANERA (eSCL) — moduł
   ════════════════════════════════════════════════════════════════════
   Serwer stoi w chmurze i fizycznie nie ma dostępu do skanera USB
   operatora. Most przez agenta na `http://127.0.0.1:7755`
   (`danaco_skaner_agent.py`) skanuje przez eSCL w sieci lokalnej i oddaje
   PDF-y, a zalogowana przeglądarka wgrywa je do repozytorium przez
   `/api/skaner/upload` — autoryzacją jest sesja przeglądarki, nie klucz
   w agencie.

   Cały ten kod to w gruncie rzeczy obsługa niepowodzeń: agenta nie ma,
   agent jest ale skaner milczy, podajnik pusty, część plików nie weszła.
   Każdy z tych przypadków musi skończyć się zrozumiałym komunikatem,
   bo operator stoi wtedy przy urządzeniu i ma zdecydować, co dalej.

   Nazwy globalne (`window.__skanAgentStatus`, `window.__skanLokalny`)
   nadaje `zgodnosc.js`.
   ════════════════════════════════════════════════════════════════════ */

const AGENT = 'http://127.0.0.1:7755';

/* Domyślne ustawienia skanu: dwustronnie z podajnika, odcienie szarości,
   300 dpi — tak wygląda typowy wpływ korespondencji. */
const DOMYSLNE = { source: 'duplex', color: 'gray', dpi: 300 };

const CZAS_STATUS = 3500;      // agent albo odpowiada od razu, albo go nie ma
const CZAS_SKANU = 240000;     // wielostronicowy podajnik potrafi trwać minuty

function powiadom(tresc, rodzaj){
  try {
    (window.toast || window.__pulToast || function(){})(tresc, rodzaj || 'info');
  } catch(e){
    if(window.__danacoUsterka) window.__danacoUsterka(e, 'skaner-lokalny:powiadom');
  }
}

function bajtyZBase64(b64){
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

async function zLimitem(url, opcje, ms){
  const sterownik = new AbortController();
  const licznik = setTimeout(() => sterownik.abort(), ms || 8000);
  try {
    return await fetch(url, Object.assign({ signal: sterownik.signal }, opcje || {}));
  } finally {
    clearTimeout(licznik);
  }
}

/* Czy agent w ogóle działa. Krótki limit: brak agenta jest stanem
   normalnym (praca na innym komputerze), nie awarią do przeczekania. */
export async function stanAgenta(){
  try {
    const r = await zLimitem(AGENT + '/status', { cache: 'no-store' }, CZAS_STATUS);
    if(!r.ok) return { agent: false };
    return await r.json();
  } catch(e){
    return { agent: false, error: String(e) };
  }
}

/* Skan i wgranie do akt. Zwraca liczby, żeby dało się to sprawdzić
   testem; operator dostaje to samo powiadomieniem. */
export async function skanuj(parametry){
  const st = await stanAgenta();
  if(!st || !st.agent){
    powiadom('Agent skanera nie działa. Uruchom „Uruchom-skaner-Danaco.bat" '
      + 'na tym komputerze.', 'warn');
    return { ok: false, powod: 'brak-agenta' };
  }
  if(st.scanner_ok === false){
    const ip = (st.info && st.info.ip) || '?';
    powiadom('Agent działa, ale skaner nie odpowiada (IP ' + ip + '). '
      + 'Sprawdź zasilanie / sieć skanera.', 'warn');
    return { ok: false, powod: 'skaner-milczy' };
  }

  powiadom('Skanuję (ADF duplex)… nie wyjmuj kartek z podajnika.', 'info');

  let dane;
  try {
    const r = await zLimitem(AGENT + '/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parametry || DOMYSLNE),
    }, CZAS_SKANU);
    dane = await r.json();
  } catch(e){
    powiadom('Błąd skanowania (agent): ' + String((e && e.message) || e), 'warn');
    return { ok: false, powod: 'blad-agenta' };
  }

  if(!dane || !dane.ok || !dane.files || !dane.files.length){
    powiadom('Skan nieudany: '
      + ((dane && dane.error) || 'brak dokumentów (pusty podajnik?)'), 'warn');
    return { ok: false, powod: 'brak-dokumentow' };
  }

  let wgrane = 0;
  let nieudane = 0;
  for(const plik of dane.files){
    try {
      const up = await fetch('/api/skaner/upload', {
        method: 'POST',
        headers: {
          'X-Filename': encodeURIComponent(plik.nazwa),
          'Content-Type': 'application/pdf',
        },
        body: bajtyZBase64(plik.b64),
      });
      if(up.ok) wgrane++; else nieudane++;
    } catch(e){
      nieudane++;
    }
  }

  powiadom('Zeskanowano ' + dane.files.length + ' dok. · wgrano ' + wgrane
    + (nieudane ? (' · ' + nieudane + ' błędów') : '')
    + '. Plik(i) w „Dokumenty" (nieprzypisane).', nieudane ? 'warn' : 'ok');

  // Widok Dokumentów pokazuje nieprzypisane — świeży skan ma się tam pojawić
  // bez ręcznego przełączania zakresu.
  try {
    if(typeof window.docsRepoSetScope === 'function') window.docsRepoSetScope('unassigned');
  } catch(e){
    if(window.__danacoUsterka) window.__danacoUsterka(e, 'skaner-lokalny:odswiez');
  }

  return { ok: nieudane === 0, zeskanowane: dane.files.length, wgrane, nieudane };
}
