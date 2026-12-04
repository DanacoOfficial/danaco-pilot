// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Testy czyszczenia HTML wklejanego do edytora pism.

   Wejściem jest schowek operatora, czyli treść z dowolnej strony
   internetowej. Połowa przypadków sprawdza więc nie „czy akapit
   przetrwał", tylko „czy da się tędy wnieść coś wykonywalnego".

   Uruchomienie: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zeStrony, zWorda } from '../zrodlo/wklejony-html.js';

/* ── Co ma zniknąć ────────────────────────────────────────────── */

test('skrypt znika w obu drogach wklejenia', () => {
  const wejscie = '<p>treść</p><script>alert(1)</script>';
  for(const f of [zeStrony, zWorda]){
    const wynik = f(wejscie);
    assert.ok(!wynik.includes('<script'), f.name);
    assert.ok(!wynik.includes('alert(1)'), f.name);
    assert.ok(wynik.includes('<p>treść</p>'), f.name);
  }
});

test('skrypt niesparowany też znika', () => {
  // <script src=…> bez zamknięcia nie pasuje do wzorca na parę znaczników.
  const wynik = zeStrony('<p>a</p><script src="http://obcy.test/x.js">');
  assert.ok(!wynik.includes('<script'), wynik);
});

test('atrybut zdarzenia znika w KAŻDYM zapisie', () => {
  // Ten przypadek jest powodem, dla którego moduł powstał: postać
  // z apostrofem i postać bez cudzysłowu przechodziły wcześniej nietknięte.
  const przypadki = [
    '<img src=x onerror="alert(1)">',
    "<img src=x onerror='alert(1)'>",
    '<img src=x onerror=alert(1)>',
    '<div ONCLICK="alert(1)">a</div>',
    '<div\n  onmouseover = "alert(1)">a</div>',
  ];
  for(const wejscie of przypadki){
    for(const f of [zeStrony, zWorda]){
      const wynik = f(wejscie);
      assert.ok(!/\son[a-z]+\s*=/i.test(wynik), `${f.name}: ${wejscie} → ${wynik}`);
    }
  }
});

test('adres javascript: w href i src znika', () => {
  for(const wejscie of ['<a href="javascript:alert(1)">x</a>',
                        "<a href='javascript:alert(1)'>x</a>",
                        '<a href=javascript:alert(1)>x</a>',
                        '<iframe src="javascript:alert(1)"></iframe>']){
    const wynik = zeStrony(wejscie);
    assert.ok(!/javascript:/i.test(wynik), `${wejscie} → ${wynik}`);
  }
});

test('komentarz HTML znika — Word chowa w nim całe bloki', () => {
  assert.ok(!zeStrony('<!-- <script>alert(1)</script> -->x').includes('script'));
  assert.ok(!zWorda('<!--[if gte mso 9]><xml>…</xml><![endif]-->x').includes('xml'));
});

/* ── Co ma zostać ─────────────────────────────────────────────── */

test('wygląd pisma zostaje, układ strony źródłowej nie', () => {
  const wynik = zeStrony('<p style="text-align:center;position:fixed;font-weight:600">x</p>');
  assert.ok(wynik.includes('text-align:center'), wynik);
  assert.ok(wynik.includes('font-weight:600'), wynik);
  assert.ok(!wynik.includes('position'), wynik);
});

test('styl bez dozwolonej właściwości znika w całości', () => {
  const wynik = zeStrony('<p style="position:absolute;top:0">x</p>');
  assert.ok(!wynik.includes('style='), wynik);
  assert.ok(wynik.includes('<p'), wynik);
});

test('klasy i identyfikatory ze strony źródłowej znikają', () => {
  const wynik = zeStrony('<p class="artykul" id="a1">treść</p>');
  assert.ok(!wynik.includes('class='), wynik);
  assert.ok(!wynik.includes('id='), wynik);
  assert.ok(wynik.includes('treść'), wynik);
});

test('Word: przestrzenie nazw, span i puste akapity znikają', () => {
  const wynik = zWorda('<o:p></o:p><p class="MsoNormal"><span lang="PL">Sąd</span></p><p> </p>');
  assert.ok(!wynik.includes('o:p'), wynik);
  assert.ok(!wynik.includes('<span'), wynik);
  assert.ok(!wynik.includes('lang='), wynik);
  assert.ok(wynik.includes('Sąd'), wynik);
});

test('zwykła treść pisma przechodzi bez zmian', () => {
  const pismo = '<p>W odpowiedzi na wezwanie z dnia 1.09.2026 r.</p>'
    + '<ul><li>punkt pierwszy</li><li>punkt drugi</li></ul>';
  assert.equal(zeStrony(pismo), pismo);
  assert.equal(zWorda(pismo), pismo);
});

test('puste wejście nie wywraca czyszczenia', () => {
  for(const wejscie of ['', null, undefined]){
    assert.equal(zeStrony(wejscie), '');
    assert.equal(zWorda(wejscie), '');
  }
});
