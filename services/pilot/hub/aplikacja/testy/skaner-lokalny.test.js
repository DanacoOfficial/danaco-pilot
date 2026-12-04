// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy klienta lokalnego mostka skanera.

   Ten moduł to w gruncie rzeczy obsługa niepowodzeń — agenta nie ma,
   agent jest ale skaner milczy, podajnik pusty, część plików nie weszła.
   Operator stoi wtedy przy urządzeniu i z komunikatu ma wiedzieć, co
   zrobić, więc każdy z tych przypadków ma tu swój wiersz.

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';

let licznikImportow = 0;
async function swiezyModul(){
  return import(`../zrodlo/skaner-lokalny.js?t=${++licznikImportow}`);
}

/* Podstawiamy sieć: mapa adres → odpowiedź (albo wyjątek). */
function srodowisko(trasy){
  const powiadomienia = [];
  const wyslane = [];

  globalThis.atob = (b64) => Buffer.from(b64, 'base64').toString('binary');
  // Przerwanie nas tu nie interesuje — moduł tylko zakłada limit czasu.
  globalThis.AbortController = /** @type {any} */ (
    class { constructor(){ this.signal = {}; } abort(){} });
  globalThis.fetch = async (url, opcje) => {
    wyslane.push({ url, opcje });
    for(const [wzor, odpowiedz] of Object.entries(trasy)){
      if(String(url).includes(wzor)){
        if(typeof odpowiedz === 'function') return odpowiedz(opcje);
        return odpowiedz;
      }
    }
    throw new Error('brak trasy: ' + url);
  };
  globalThis.window = /** @type {any} */ ({
    toast: (tresc, rodzaj) => powiadomienia.push({ tresc, rodzaj }),
    docsRepoSetScope: () => { powiadomienia.push({ tresc: '<odswiez>', rodzaj: 'ok' }); },
  });
  return { powiadomienia, wyslane };
}

const odp = (dane, ok = true) => ({ ok, json: async () => dane });

test('brak agenta — komunikat mówi, co uruchomić', async () => {
  const { powiadomienia } = srodowisko({ '/status': () => { throw new Error('ECONNREFUSED'); } });
  const skaner = await swiezyModul();
  const w = await skaner.skanuj();
  assert.equal(w.ok, false);
  assert.equal(w.powod, 'brak-agenta');
  assert.equal(powiadomienia.length, 1);
  assert.equal(powiadomienia[0].rodzaj, 'warn');
  assert.match(powiadomienia[0].tresc, /Uruchom-skaner-Danaco\.bat/);
});

test('agent działa, skaner milczy — komunikat podaje IP', async () => {
  const { powiadomienia } = srodowisko({
    '/status': odp({ agent: true, scanner_ok: false, info: { ip: '192.168.1.44' } }),
  });
  const skaner = await swiezyModul();
  const w = await skaner.skanuj();
  assert.equal(w.powod, 'skaner-milczy');
  assert.match(powiadomienia[0].tresc, /192\.168\.1\.44/);
});

test('pusty podajnik nie udaje sukcesu', async () => {
  const { powiadomienia } = srodowisko({
    '/status': odp({ agent: true, scanner_ok: true }),
    '/scan': odp({ ok: true, files: [] }),
  });
  const skaner = await swiezyModul();
  const w = await skaner.skanuj();
  assert.equal(w.powod, 'brak-dokumentow');
  assert.equal(powiadomienia.at(-1).rodzaj, 'warn');
});

test('błąd agenta w trakcie skanu kończy się komunikatem, nie wyjątkiem', async () => {
  const { powiadomienia } = srodowisko({
    '/status': odp({ agent: true, scanner_ok: true }),
    '/scan': () => { throw new Error('przerwane'); },
  });
  const skaner = await swiezyModul();
  const w = await skaner.skanuj();
  assert.equal(w.powod, 'blad-agenta');
  assert.match(powiadomienia.at(-1).tresc, /przerwane/);
});

test('udany skan wgrywa każdy plik i odświeża widok', async () => {
  const { powiadomienia, wyslane } = srodowisko({
    '/status': odp({ agent: true, scanner_ok: true }),
    '/scan': odp({ ok: true, files: [
      { nazwa: 'skan 1.pdf', b64: 'QQ==' },
      { nazwa: 'skan 2.pdf', b64: 'Qg==' },
    ] }),
    '/api/skaner/upload': odp({}, true),
  });
  const skaner = await swiezyModul();
  const w = await skaner.skanuj();
  assert.deepEqual(w, { ok: true, zeskanowane: 2, wgrane: 2, nieudane: 0 });

  const wgrania = wyslane.filter(z => String(z.url).includes('upload'));
  assert.equal(wgrania.length, 2);
  // Nazwa idzie w nagłówku zakodowana — spacja w nazwie pliku nie ma prawa
  // rozbić nagłówka HTTP.
  assert.equal(wgrania[0].opcje.headers['X-Filename'], 'skan%201.pdf');
  assert.ok(powiadomienia.some(p => p.tresc === '<odswiez>'), 'widok nieodświeżony');
});

test('część plików odrzucona — liczba błędów trafia do komunikatu', async () => {
  let ile = 0;
  const { powiadomienia } = srodowisko({
    '/status': odp({ agent: true, scanner_ok: true }),
    '/scan': odp({ ok: true, files: [
      { nazwa: 'a.pdf', b64: 'QQ==' },
      { nazwa: 'b.pdf', b64: 'Qg==' },
      { nazwa: 'c.pdf', b64: 'Qw==' },
    ] }),
    '/api/skaner/upload': () => odp({}, ++ile === 2 ? false : true),
  });
  const skaner = await swiezyModul();
  const w = await skaner.skanuj();
  assert.equal(w.ok, false);
  assert.equal(w.wgrane, 2);
  assert.equal(w.nieudane, 1);
  const koncowe = powiadomienia.filter(p => p.tresc !== '<odswiez>').at(-1);
  assert.match(koncowe.tresc, /1 błędów/);
  assert.equal(koncowe.rodzaj, 'warn');
});

test('stan agenta oddaje surową odpowiedź agenta', async () => {
  srodowisko({ '/status': odp({ agent: true, scanner_ok: true, info: { ip: '10.0.0.5' } }) });
  const skaner = await swiezyModul();
  assert.deepEqual(await skaner.stanAgenta(),
    { agent: true, scanner_ok: true, info: { ip: '10.0.0.5' } });
});
