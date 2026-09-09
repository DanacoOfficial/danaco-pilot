/* Test parsera bloków sterujących Studio (hub-studio-parser.js) — node.
   Uruchomienie: node test_studio_parser.js                                 */
'use strict';
const { parsuj } = require('./hub-studio-parser.js');

let ok = 0, zle = 0;
function przypadek(nazwa, fn) {
  try { fn(); ok++; console.debug('  ✓ ' + nazwa); }
  catch (e) { zle++; console.error('  ✗ ' + nazwa + '\n    ' + e.message); }
}
function rowne(a, b, co) {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja !== jb) throw new Error((co || 'wartość') + ':\n    oczekiwano ' + jb + '\n    otrzymano ' + ja);
}

console.debug('── test_studio_parser ──');

przypadek('bez bloków — całość jako tekst', () => {
  const w = parsuj('Zwykła odpowiedź.\n\nDrugi akapit.');
  rowne(w.bloki.length, 0, 'liczba bloków');
  rowne(w.tekst, 'Zwykła odpowiedź.\n\nDrugi akapit.', 'tekst');
  rowne(w.segmenty.length, 1, 'segmenty');
});

przypadek('WSTAW z tekstem wokół', () => {
  const w = parsuj('Proszę:\n[STUDIO-WSTAW]\nTreść wezwania.\nAkapit 2.\n[/STUDIO-WSTAW]\nGotowe.');
  rowne(w.bloki.length, 1);
  rowne(w.bloki[0].rodzaj, 'wstaw');
  rowne(w.bloki[0].tresc, 'Treść wezwania.\nAkapit 2.', 'treść bloku (przycięte skrajne \\n)');
  rowne(w.tekst, 'Proszę:\n\nGotowe.', 'tekst poza blokami');
});

przypadek('ZASTAP — cały dokument', () => {
  const w = parsuj('[STUDIO-ZASTAP]Nowa treść pisma.[/STUDIO-ZASTAP]');
  rowne(w.bloki.length, 1);
  rowne(w.bloki[0].rodzaj, 'zastap');
  rowne(w.bloki[0].tresc, 'Nowa treść pisma.');
  rowne(w.tekst, '', 'brak tekstu poza blokiem');
});

przypadek('FRAGMENT — id gołe', () => {
  const w = parsuj('[STUDIO-FRAGMENT id=abc-123]Nowy akapit.[/STUDIO-FRAGMENT]');
  rowne(w.bloki[0].rodzaj, 'fragment');
  rowne(w.bloki[0].id, 'abc-123', 'id');
  rowne(w.bloki[0].tresc, 'Nowy akapit.');
});

przypadek('FRAGMENT — id w cudzysłowie i apostrofach', () => {
  const w = parsuj('[STUDIO-FRAGMENT id="u-1"]A[/STUDIO-FRAGMENT] oraz '
    + "[STUDIO-FRAGMENT id='u-2']B[/STUDIO-FRAGMENT]");
  rowne(w.bloki.map(b => b.id), ['u-1', 'u-2'], 'id z cudzysłowów');
  rowne(w.tekst, 'oraz', 'tekst między blokami');
});

przypadek('niezamknięty blok = zwykły tekst', () => {
  const w = parsuj('Początek [STUDIO-WSTAW]\nurwana treść bez zamknięcia');
  rowne(w.bloki.length, 0, 'liczba bloków');
  rowne(w.tekst, 'Początek [STUDIO-WSTAW]\nurwana treść bez zamknięcia');
});

przypadek('niezamknięty blok nie psuje KOLEJNEGO kompletnego', () => {
  const w = parsuj('[STUDIO-WSTAW] urwany… [STUDIO-ZASTAP]Pełny.[/STUDIO-ZASTAP] koniec');
  rowne(w.bloki.length, 1);
  rowne(w.bloki[0].rodzaj, 'zastap');
  rowne(w.bloki[0].tresc, 'Pełny.');
  rowne(w.tekst, '[STUDIO-WSTAW] urwany…\n\nkoniec');
});

przypadek('wiele bloków — kolejność zachowana', () => {
  const w = parsuj('[STUDIO-WSTAW]1[/STUDIO-WSTAW][STUDIO-FRAGMENT id=x]2[/STUDIO-FRAGMENT][STUDIO-ZASTAP]3[/STUDIO-ZASTAP]');
  rowne(w.bloki.map(b => b.rodzaj), ['wstaw', 'fragment', 'zastap']);
  rowne(w.bloki.map(b => b.tresc), ['1', '2', '3']);
});

przypadek('FRAGMENT bez id = zwykły tekst', () => {
  const w = parsuj('[STUDIO-FRAGMENT]bez id[/STUDIO-FRAGMENT]');
  rowne(w.bloki.length, 0);
  rowne(w.tekst, '[STUDIO-FRAGMENT]bez id[/STUDIO-FRAGMENT]');
});

przypadek('treść bloku z nawiasami kwadratowymi', () => {
  const w = parsuj('[STUDIO-WSTAW]art. 481 [k.c.] oraz [tabela nr 2][/STUDIO-WSTAW]');
  rowne(w.bloki[0].tresc, 'art. 481 [k.c.] oraz [tabela nr 2]');
});

przypadek('CRLF normalizowane do LF', () => {
  const w = parsuj('[STUDIO-WSTAW]\r\nlinia 1\r\nlinia 2\r\n[/STUDIO-WSTAW]');
  rowne(w.bloki[0].tresc, 'linia 1\nlinia 2');
});

przypadek('mała litera znacznika NIE działa (ścisłość)', () => {
  const w = parsuj('[studio-wstaw]x[/studio-wstaw]');
  rowne(w.bloki.length, 0);
});

przypadek('puste bloki dozwolone (0 znaków)', () => {
  const w = parsuj('[STUDIO-WSTAW][/STUDIO-WSTAW]');
  rowne(w.bloki.length, 1);
  rowne(w.bloki[0].tresc, '');
});

console.debug('──');
console.debug('wynik: ' + ok + ' OK, ' + zle + ' BŁĘDÓW');
process.exit(zle ? 1 : 0);
