/* Test parsera bloku sterującego [URUCHOM-SILNIK] (DanacoMostParser w hub-czat.js)
   — node. Uruchomienie: node test_most_parser.js
   Wzorzec: test_studio_parser.js (ten sam styl przypadków testowych).      */
'use strict';
const { parsuj, LINIE_DOZWOLONE } = require('./hub-czat.js');

let ok = 0, zle = 0;
function przypadek(nazwa, fn) {
  try { fn(); ok++; console.debug('  ✓ ' + nazwa); }
  catch (e) { zle++; console.error('  ✗ ' + nazwa + '\n    ' + e.message); }
}
function rowne(a, b, co) {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja !== jb) throw new Error((co || 'wartość') + ':\n    oczekiwano ' + jb + '\n    otrzymano ' + ja);
}

console.debug('── test_most_parser ──');

przypadek('LINIE_DOZWOLONE eksportowane', () => {
  rowne(LINIE_DOZWOLONE, ['etap-pierwszy', 'I', 'II', 'III', 'IV', 'V', 'auto']);
});

przypadek('bez bloków — całość jako tekst', () => {
  const w = parsuj('Zwykła odpowiedź.\n\nDrugi akapit.');
  rowne(w.bloki.length, 0, 'liczba bloków');
  rowne(w.tekst, 'Zwykła odpowiedź.\n\nDrugi akapit.', 'tekst');
});

przypadek('poprawny blok — atrybuty gołe + zakres w cudzysłowie', () => {
  const w = parsuj('Proszę:\n[URUCHOM-SILNIK linia=etap-pierwszy sprawa=nowa '
    + 'zakres="analiza sprawy od podstaw"]\nSprawa wymaga pełnej procedury.\n'
    + '[/URUCHOM-SILNIK]\nCzekam na decyzję.');
  rowne(w.bloki.length, 1);
  const b = w.bloki[0];
  rowne(b.linia, 'etap-pierwszy', 'linia');
  rowne(b.sprawa, 'nowa', 'sprawa');
  rowne(b.zakres, 'analiza sprawy od podstaw', 'zakres');
  rowne(b.uzasadnienie, 'Sprawa wymaga pełnej procedury.', 'uzasadnienie (przycięte skrajne \\n)');
  rowne(w.tekst, 'Proszę:\n\nCzekam na decyzję.', 'tekst poza blokiem');
});

przypadek('poprawny blok — wszystkie atrybuty w cudzysłowach, inna kolejność', () => {
  const w = parsuj('[URUCHOM-SILNIK zakres="redakcja pisma" sprawa="biezaca" linia="II"]'
    + 'Termin na środek zaskarżenia mija za 3 dni.[/URUCHOM-SILNIK]');
  rowne(w.bloki.length, 1);
  rowne(w.bloki[0].linia, 'II');
  rowne(w.bloki[0].sprawa, 'biezaca');
  rowne(w.bloki[0].zakres, 'redakcja pisma');
});

przypadek('poprawny blok — apostrofy', () => {
  const w = parsuj("[URUCHOM-SILNIK linia='auto' sprawa='biezaca' zakres='wniosek incydentalny']"
    + "X[/URUCHOM-SILNIK]");
  rowne(w.bloki[0].linia, 'auto');
  rowne(w.bloki[0].zakres, 'wniosek incydentalny');
});

przypadek('brak wymaganego atrybutu (zakres) = zwykły tekst', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=auto sprawa=nowa]bez zakresu[/URUCHOM-SILNIK]');
  rowne(w.bloki.length, 0);
  rowne(w.tekst, '[URUCHOM-SILNIK linia=auto sprawa=nowa]bez zakresu[/URUCHOM-SILNIK]');
});

przypadek('brak wszystkich atrybutów = zwykły tekst', () => {
  const w = parsuj('[URUCHOM-SILNIK]coś[/URUCHOM-SILNIK]');
  rowne(w.bloki.length, 0);
  rowne(w.tekst, '[URUCHOM-SILNIK]coś[/URUCHOM-SILNIK]');
});

przypadek('niezamknięty blok = zwykły tekst', () => {
  const w = parsuj('Początek [URUCHOM-SILNIK linia=auto sprawa=nowa zakres="x"]\nurwana treść');
  rowne(w.bloki.length, 0, 'liczba bloków');
  rowne(w.tekst, 'Początek [URUCHOM-SILNIK linia=auto sprawa=nowa zakres="x"]\nurwana treść');
});

przypadek('dwa poprawne bloki pod rząd — parsowane niezależnie (mimo że '
    + 'kontrakt przewiduje pojedynczy blok od Harveya, parser nie ogranicza '
    + 'liczby — patrz uwaga o jednym wspólnym znaczniku zamykającym niżej)', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=auto sprawa=nowa zakres="a"]Pierwszy.[/URUCHOM-SILNIK] '
    + 'środek '
    + '[URUCHOM-SILNIK linia=I sprawa=biezaca zakres="b"]Drugi.[/URUCHOM-SILNIK] koniec');
  rowne(w.bloki.length, 2);
  rowne(w.bloki.map(b => b.linia), ['auto', 'I']);
  rowne(w.bloki.map(b => b.uzasadnienie), ['Pierwszy.', 'Drugi.']);
  rowne(w.tekst, 'środek\n\nkoniec', 'tekst między/po blokach');
});

przypadek('POJEDYNCZY blok — jak w kontrakcie (Harvey emituje jeden)', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=IV sprawa=biezaca zakres="zdarzenie w sprawie w toku"]'
    + 'Wpłynęło pismo przeciwnika wymagające analizy akt.[/URUCHOM-SILNIK]');
  rowne(w.bloki.length, 1);
  rowne(w.bloki[0].linia, 'IV');
});

przypadek('CRLF normalizowane do LF w uzasadnieniu', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=auto sprawa=nowa zakres="x"]\r\nlinia 1\r\nlinia 2\r\n[/URUCHOM-SILNIK]');
  rowne(w.bloki[0].uzasadnienie, 'linia 1\nlinia 2');
});

przypadek('mała litera znacznika NIE działa (ścisłość)', () => {
  const w = parsuj('[uruchom-silnik linia=auto sprawa=nowa zakres="x"]x[/uruchom-silnik]');
  rowne(w.bloki.length, 0);
});

przypadek('pusta treść uzasadnienia dozwolona (0 znaków)', () => {
  const w = parsuj('[URUCHOM-SILNIK linia=auto sprawa=nowa zakres="x"][/URUCHOM-SILNIK]');
  rowne(w.bloki.length, 1);
  rowne(w.bloki[0].uzasadnienie, '');
});

console.debug('──');
console.debug('wynik: ' + ok + ' OK, ' + zle + ' BŁĘDÓW');
process.exit(zle ? 1 : 0);
