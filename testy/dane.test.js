/* Testy regresyjne warstwy dostępu do danych.

   Warstwa siada na `window.fetch` i nie jest tam sama: `hub-core.js`
   zakłada na nią własną pamięć GET. Dwie pamięci o różnych oknach to
   dokładnie ta sytuacja, w której zapis idzie do serwera, a odczyt
   wraca ze starej kopii — testy pilnują, żeby mutacja czyściła pamięć
   tej warstwy i żeby dyrektywy pytającego były honorowane.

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

test('powtórne zainstalowanie nie owija fetch drugi raz', async () => {
  srodowisko();
  const dane = await swiezyModul();
  assert.equal(dane.zainstaluj(), true);
  const poPierwszej = window.fetch;
  assert.equal(dane.zainstaluj(), false);
  assert.equal(window.fetch, poPierwszej);
});
