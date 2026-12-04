// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy regresyjne warstwy dostępu do danych.

   Warstwa siada na `window.fetch`. Do 10 września 2026 nie była tam sama:
   `hub-core.js` zakładał na nią drugą pamięć GET o innych oknach i innej
   umowie świeżości. Dziś pamięć jest jedna — testy pilnują, żeby mutacja
   ją czyściła, żeby dyrektywy pytającego były honorowane i żeby okna
   przejęte z hub-core.js (30 s dla list) trzymały się swoich adresów.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';

let licznikImportow = 0;

/* Świeża instancja modułu na każdy test: `zainstaluj()` ma zapadkę
   przeciw podwójnemu owinięciu, więc jeden moduł da się zainstalować
   tylko raz. Zapytanie w adresie omija pamięć modułów. */
async function swiezyModul(){
  return import(`../zrodlo/dane.js?t=${++licznikImportow}`);
}

function srodowisko({ opoznione = false } = {}){
  const wywolania = [];
  const oczekujace = [];

  // Podstawiamy tyle środowiska, ile moduł naprawdę czyta — stąd rzutowania:
  // pełne `Location` i `Window` miałyby po dwieście pól bez znaczenia dla testu.
  globalThis.location = /** @type {any} */ ({
    href: 'http://localhost/', origin: 'http://localhost' });
  globalThis.window = /** @type {any} */ ({
    addEventListener(){},
    fetch(zasob, init){
      wywolania.push({
        url: typeof zasob === 'string' ? zasob : zasob && zasob.url,
        metoda: ((init && init.method) || 'GET').toUpperCase(),
      });
      const odpowiedz = new Response('{"ok":true}', {
        status: 200, headers: { 'content-type': 'application/json' },
      });
      if(!opoznione) return Promise.resolve(odpowiedz);
      return new Promise(res => oczekujace.push(() => res(odpowiedz)));
    },
  });
  return { wywolania, zwolnij: () => oczekujace.splice(0).forEach(f => f()) };
}

test('dwa równoległe GET-y na ten sam adres to jedno żądanie', async () => {
  const { wywolania, zwolnij } = srodowisko({ opoznione: true });
  const dane = await swiezyModul();
  dane.zainstaluj();

  const a = window.fetch('/api/lex/items');
  const b = window.fetch('/api/lex/items');
  zwolnij();
  await Promise.all([a, b]);

  assert.equal(wywolania.length, 1);
  assert.equal(dane.statystyki().scalone, 1);
});

test('znacznik unieważniający nie tworzy nowego zasobu', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/vault.json');
  await window.fetch('/vault.json?v=1788980415053');
  await window.fetch('/vault.json?_=42');

  // Bez normalizacji klucza byłyby trzy przebiegi po sieci — to była
  // przyczyna dwukrotnego pobrania vault.json przy każdym starcie.
  assert.equal(wywolania.length, 1);
});

test('każdy pytający dostaje własną, nieprzeczytaną odpowiedź', async () => {
  srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  const pierwsza = await window.fetch('/api/lex/items');
  const druga = await window.fetch('/api/lex/items');
  assert.deepEqual(await pierwsza.json(), { ok: true });
  assert.deepEqual(await druga.json(), { ok: true });
});

test('mutacja na /api/ czyści pamięć odczytów', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/vault.json');
  assert.equal(wywolania.length, 1);

  await window.fetch('/vault.json');           // z pamięci
  assert.equal(wywolania.length, 1);

  await window.fetch('/api/vault', { method: 'POST', body: '{}' });
  assert.equal(dane.statystyki().uniewaznienia, 1);

  await window.fetch('/vault.json');           // po zapisie — świeżo z serwera
  assert.equal(wywolania.filter(w => w.url.startsWith('/vault.json')).length, 2,
    'odczyt po zapisie wrócił ze starej kopii');
});

test('zapytanie o stan wysłane metodą POST nie czyści pamięci', async () => {
  // Dwa takie zapytania idą przy każdym starcie Huba, tuż po pobraniu
  // vault.json. Traktowane jak zapis kasowały pamięć, a hub-docs pobierał
  // vault.json po sieci drugi raz (269 KiB) — w ośmiu przebiegach
  // diagnostycznych na dziesięć.
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/vault.json?v=1');
  await window.fetch('/api/ocr/bulk-status', { method: 'POST', body: '{}' });
  await window.fetch('http://localhost/api/udostepnienia/stan', { method: 'POST', body: '{}' });
  await window.fetch('http://localhost/vault.json');

  assert.equal(dane.statystyki().uniewaznienia, 0);
  assert.equal(wywolania.filter(w => /\/vault\.json/.test(w.url)).length, 1);
});

test('zapis o podobnym adresie nadal czyści pamięć', async () => {
  // Lista odczytów jest wąska: sąsiednie adresy tych samych modułów zapisują.
  srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/api/ocr/bulk-start', { method: 'POST', body: '{}' });
  await window.fetch('/api/udostepnienia/tryb', { method: 'POST', body: '{}' });
  await window.fetch('/api/ocr/bulk-status/x', { method: 'POST', body: '{}' });
  assert.equal(dane.statystyki().uniewaznienia, 3);
});

test('mutacja poza /api/ i /vault nie czyści pamięci', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/vault.json');
  await window.fetch('/telemetria', { method: 'POST', body: '{}' });
  await window.fetch('/vault.json');

  assert.equal(dane.statystyki().uniewaznienia, 0);
  assert.equal(wywolania.filter(w => w.url === '/vault.json').length, 1);
});

test('umową świeżości jest wyłącznie cache: reload', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/vault.json');
  await window.fetch('/vault.json', { cache: 'reload' });
  assert.equal(wywolania.length, 2, 'reload ma iść po sieci');
});

test('no-store nie omija pamięci — i jest to decyzja z pomiaru', async () => {
  // `no-store` stoi w tej bazie przy wywołaniach startowych jako nawyk,
  // nie jako żądanie świeżości: __loadVaultFromServer woła tak vault.json
  // przy każdym uruchomieniu. Potraktowanie go jako obejścia pamięci
  // kosztowało w pomiarze drugie pobranie vault.json (269 KiB) i pięć
  // powtórzonych wywołań listujących. Ten test pilnuje, żeby ta decyzja
  // nie została cofnięta przez nieuwagę.
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/vault.json?v=1788988387667');
  await window.fetch('/vault.json', { cache: 'no-store' });
  assert.equal(wywolania.length, 1,
    'drugie pobranie vault.json przy starcie — regresja pomiaru ładunku');
});

test('żądanie z własnym przerwaniem idzie obok warstwy', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  const sterownik = new AbortController();
  await window.fetch('/api/lex/items', { signal: sterownik.signal });
  await window.fetch('/api/lex/items', { signal: sterownik.signal });
  assert.equal(wywolania.length, 2);
});

test('adres z innego źródła nie wchodzi do pamięci', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('https://przyklad.test/dane.json');
  await window.fetch('https://przyklad.test/dane.json');
  assert.equal(wywolania.length, 2);
});

/* ── Strażnik sesji (401) ─────────────────────────────────────── */

/* Środowisko z serwerem: protokół http, ścieżka strony i odpowiedź 401
   dla wskazanych adresów. Przypisanie location.href jest zapisywane. */
function srodowiskoZSesja({ sciezka = '/', protokol = 'http:', na401 = [] } = {}){
  const przejscia = [];
  const wywolania = [];
  globalThis.location = /** @type {any} */ ({
    origin: 'http://localhost', protocol: protokol, pathname: sciezka,
    get href(){ return 'http://localhost' + sciezka; },
    set href(v){ przejscia.push(v); },
  });
  globalThis.window = /** @type {any} */ ({
    addEventListener(){},
    fetch(zasob){
      const url = typeof zasob === 'string' ? zasob : zasob && zasob.url;
      wywolania.push(url);
      return Promise.resolve(new Response('{}', { status: na401.includes(url) ? 401 : 200 }));
    },
  });
  return { przejscia, wywolania };
}
const chwila = ms => new Promise(r => setTimeout(r, ms));

test('pierwsze 401 na adresie danych przekierowuje raz do logowania', async () => {
  const { przejscia } = srodowiskoZSesja({ na401: ['/api/sprawy', '/vault.json'] });
  const dane = await swiezyModul();
  dane.zainstaluj();

  const r = await window.fetch('/api/sprawy');
  await window.fetch('/vault.json');
  await chwila(80);
  assert.equal(r.status, 401, 'odpowiedź wraca do wołającego bez zmian');
  assert.deepEqual(przejscia, ['/login'], 'jedno przekierowanie, nie lawina');
});

test('401 poza adresami danych, na stronie logowania i bez serwera — bez przekierowania', async () => {
  // Obiekty, nie krotki: tablica krotek o różnych kształtach daje dla
  // kontroli typów sumę typów na każdej pozycji.
  const przypadki = [
    { opis: 'adres spoza danych', ustawienia: { na401: ['/favicon.ico'] }, adres: '/favicon.ico' },
    { opis: 'strona logowania', ustawienia: { sciezka: '/login', na401: ['/api/sprawy'] }, adres: '/api/sprawy' },
    { opis: 'aplikacja z dysku', ustawienia: { protokol: 'file:', na401: ['/api/sprawy'] }, adres: '/api/sprawy' },
  ];
  for(const { opis, ustawienia, adres } of przypadki){
    const { przejscia } = srodowiskoZSesja(ustawienia);
    const dane = await swiezyModul();
    dane.zainstaluj();
    await window.fetch(adres);
    await chwila(80);
    assert.deepEqual(przejscia, [], opis);
  }
});

/* Zegar przesuwany ręcznie: okna pamięci liczą się z Date.now(). */
function zegar(){
  const pierwotny = Date.now;
  let przesuniecie = 0;
  Date.now = () => pierwotny() + przesuniecie;
  return {
    przesun(ms){ przesuniecie += ms; },
    przywroc(){ Date.now = pierwotny; },
  };
}

test('listy pamiętane 30 s — okno przejęte z hub-core.js', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();
  const z = zegar();
  try {
    for(const adres of ['/api/szablony', '/api/skaner/uploads',
                        '/api/lex/items', '/api/biblioteka/list?kind=wzory']){
      await window.fetch(adres);
      z.przesun(29000);
      await window.fetch(adres);
      assert.equal(wywolania.filter(w => w.url === adres).length, 1, adres + ' w oknie');
      z.przesun(2000);
      await window.fetch(adres);
      assert.equal(wywolania.filter(w => w.url === adres).length, 2, adres + ' po oknie');
    }
  } finally { z.przywroc(); }
});

test('vault.json i pozostałe wywołania LEX mają krótsze okna', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();
  const z = zegar();
  try {
    await window.fetch('/vault.json');
    z.przesun(9000);
    await window.fetch('/vault.json');
    assert.equal(wywolania.length, 1, 'vault.json w oknie 10 s');
    z.przesun(2000);
    await window.fetch('/vault.json');
    assert.equal(wywolania.length, 2, 'vault.json po 11 s — z sieci');

    await window.fetch('/api/lex/szukaj?q=art');
    z.przesun(4000);
    await window.fetch('/api/lex/szukaj?q=art');
    assert.equal(wywolania.length, 4, 'wyszukiwanie LEX to nie lista — okno 3 s');
  } finally { z.przywroc(); }
});

test('lista po zapisie wraca z serwera mimo 30-sekundowego okna', async () => {
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/api/szablony');
  await window.fetch('/api/szablony', { method: 'POST', body: '{}' });
  await window.fetch('/api/szablony');
  assert.equal(wywolania.filter(w => w.url === '/api/szablony' && w.metoda === 'GET').length, 2);
});

test('cache: reload omija także okno list', async () => {
  // Pamięć, która do 10 września siedziała w hub-core.js, tej dyrektywy
  // nie znała: świadome odświeżenie w jej oknie dostawało kopię.
  const { wywolania } = srodowisko();
  const dane = await swiezyModul();
  dane.zainstaluj();

  await window.fetch('/api/lex/items');
  await window.fetch('/api/lex/items', { cache: 'reload' });
  assert.equal(wywolania.length, 2);
});

test('powtórne zainstalowanie nie owija fetch drugi raz', async () => {
  srodowisko();
  const dane = await swiezyModul();
  assert.equal(dane.zainstaluj(), true);
  const poPierwszej = window.fetch;
  assert.equal(dane.zainstaluj(), false);
  assert.equal(window.fetch, poPierwszej);
});
