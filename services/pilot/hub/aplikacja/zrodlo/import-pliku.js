// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   IMPORT DO EDYTORA PISM — Markdown, HTML i tekst na HTML edytora
   ════════════════════════════════════════════════════════════════════
   Trzy drogi prowadzą tu treść z zewnątrz, i żadna nie jest zaufana:
   plik z dysku operatora (.md, .html, .txt), treść pisma zapisana w sprawie
   jako Markdown oraz szkic wygenerowany przez model, pobierany jako plik
   Markdown. Wynik trafia do edytora przez `insertHTML`, więc każdy znacznik,
   który tu przejdzie, staje się częścią dokumentu.

   Wyjęte z hub-edytor.js (dawne edytorKonwertujKlient). Zasady, których
   pilnują testy:

   1. HTML idzie przez to samo czyszczenie co wklejka ze schowka
      (zrodlo/wklejony-html.js) — plik .html z dysku to ta sama droga
      wejścia co schowek. Tak jest od pierwszego odcinka (import omijał
      czyszczenie); tu zostaje zapisane testem.
   2. W Markdownie zamiana na encje idzie PRZED nałożeniem pogrubienia,
      podkreślenia i kursywy. Odwrotna kolejność wpuściłaby
      `**<img onerror=…>**` do dokumentu jako znacznik — ta sama zasada co
      w zrodlo/markdown-mini.js (ustalenie D-09).
   3. Zamiana na encje to kanoniczne `wTekscie`. Plik źródłowy używał
      własnej kopii, która nie zamieniała apostrofu; w treści elementu
      `'` i `&#39;` wyświetlają się tak samo, więc to jedyna różnica
      w bajtach — sprawdzona porównaniem z dawną funkcją.

   Czwarta droga to most Studia (`tekstNaHtml`, `tekstNaHtmlWWierszu`,
   dawne _studioTekstNaHtml i _studioTekstNaHtmlInline z hub-edytor.js):
   tekst od modelu, który boczny czat wstawia do edytora albo nim zastępuje
   dokument lub zaznaczony fragment. Tu nie ma formatowania wcale —
   model podaje tekst i tekstem ma zostać, znacznik w odpowiedzi modelu
   ma się wyświetlić, a nie wykonać.

   Nazwę globalną nadaje `zgodnosc.js`; testy: `testy/import-pliku.test.js`.
   ════════════════════════════════════════════════════════════════════ */
import { wTekscie } from './wartosci-html.js';
import { zeStrony } from './wklejony-html.js';

/**
 * Treść pliku albo pisma → HTML dla edytora. Nieznany format — pusty napis
 * (wołający sięga wtedy po konwersję po stronie serwera).
 * @param {string} tresc
 * @param {'md' | 'html' | 'txt' | string} format
 */
export function naHtml(tresc, format){
  const t = String(tresc == null ? '' : tresc);
  if(format === 'html'){
    const m = t.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    return zeStrony(m ? m[1] : t);
  }
  if(format === 'txt'){
    const akapity = t.split(/\r?\n\r?\n/).filter(p => p.trim());
    return akapity.map(p => '<p>' + wTekscie(p).replace(/\r?\n/g, '<br>') + '</p>').join('');
  }
  if(format === 'md'){
    // Nagłówek YAML (front matter) nie jest treścią pisma.
    const md = t.replace(/^---[\s\S]*?---\s*/m, '');
    const bloki = md.split(/\r?\n\s*\r?\n/);
    const out = [];
    for(const blok of bloki){
      const b = blok.trim();
      if(!b) continue;
      if(b.startsWith('#### ')){ out.push('<h4>' + wTekscie(b.slice(5)) + '</h4>'); continue; }
      if(b.startsWith('### ')){ out.push('<h3>' + wTekscie(b.slice(4)) + '</h3>'); continue; }
      if(b.startsWith('## ')){ out.push('<h2>' + wTekscie(b.slice(3)) + '</h2>'); continue; }
      if(b.startsWith('# ')){ out.push('<h1>' + wTekscie(b.slice(2)) + '</h1>'); continue; }
      if(/^[-*]\s+/.test(b)){
        const pozycje = b.split(/\r?\n/).filter(l => /^[-*]\s+/.test(l))
          .map(l => '<li>' + wTekscie(l.replace(/^[-*]\s+/, '')) + '</li>').join('');
        out.push('<ul>' + pozycje + '</ul>'); continue;
      }
      if(/^\d+\.\s+/.test(b)){
        const pozycje = b.split(/\r?\n/).filter(l => /^\d+\.\s+/.test(l))
          .map(l => '<li>' + wTekscie(l.replace(/^\d+\.\s+/, '')) + '</li>').join('');
        out.push('<ol>' + pozycje + '</ol>'); continue;
      }
      if(/^[-=_]{3,}\s*$/.test(b)){ out.push('<hr>'); continue; }
      // Encje najpierw, formatowanie w wierszu potem (zasada 2 w nagłówku).
      let p = wTekscie(b);
      p = p.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      p = p.replace(/__([^_]+)__/g, '<u>$1</u>');
      p = p.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
      p = p.replace(/\r?\n/g, '<br>');
      out.push('<p>' + p + '</p>');
    }
    return out.join('\n');
  }
  return '';
}

/**
 * Tekst od modelu → akapity dokumentu (most Studia: wstaw, zastąp dokument,
 * zastąp fragment blokowy). Pusty wiersz dzieli akapity, pojedynczy łamie
 * wiersz; pusty akapit zostaje pustym akapitem, a nie znika.
 * @param {unknown} tekst
 */
export function tekstNaHtml(tekst){
  const norm = String(tekst == null ? '' : tekst).replace(/\r\n?/g, '\n');
  return norm.split(/\n{2,}/).map(blok => {
    const bezpieczny = wTekscie(blok).replace(/\n/g, '<br>');
    return '<p>' + (bezpieczny || '<br>') + '</p>';
  }).join('');
}

/**
 * Tekst od modelu → treść w wierszu (fragment zaznaczony wewnątrz akapitu).
 * Puste wiersze na brzegach są odcinane, bo w środku akapitu dałyby
 * puste łamania przed i po wstawionym tekście.
 * @param {unknown} tekst
 */
export function tekstNaHtmlWWierszu(tekst){
  const norm = String(tekst == null ? '' : tekst).replace(/\r\n?/g, '\n')
    .replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '');
  return wTekscie(norm).replace(/\n/g, '<br>');
}
