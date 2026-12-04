// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   STRESZCZENIA DOKUMENTÓW — markdown do HTML i do czystego tekstu
   ════════════════════════════════════════════════════════════════════
   Streszczenie dokumentu przychodzi z warstwy skanowania jako markdown
   i trafia w dwa miejsca: do wiersza listy dokumentów (jako tekst bez
   znaczników, przycięty) oraz do rozwiniętego podglądu (jako HTML).
   Stąd dwie funkcje zamiast jednej.

   Zakres markdowna jest tu węższy niż w `markdown-mini.js` i inny niż
   w trzech pozostałych renderatorach tej bazy — to nie jest przeoczenie,
   tylko stan zastany: pięć niezależnych funkcji, każda z własnym zbiorem
   obsługiwanych elementów i własnym wyglądem wyjścia. Scalenie ich należy
   do `BUILD-02`, bo różnią się nie tylko zakresem, ale i tym, jak wynik
   ma wyglądać.

   Wspólne mają jedno i to jest tu istotne: **zamiana na encje idzie przed
   nakładaniem znaczników**. Wejściem jest streszczenie wytworzone przez
   model, więc kolejność jest granicą bezpieczeństwa, nie stylem zapisu.

   Nazwy globalne (`window.danacoSumMdToHtml`, `window.danacoSumStripMd`)
   nadaje `zgodnosc.js`; testy: `testy/streszczenia.test.js`.
   ════════════════════════════════════════════════════════════════════ */

import { wTekscie } from './wartosci-html.js';

export function bezZnacznikow(s){
  return String(s||'')
    .replace(/^#{1,4}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
export function naHtml(s){
  let t = wTekscie(String(s || '').trim());
  t = t
    .replace(/^#{1,4}\s*(.+)$/gm,
      '<div style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33);text-transform:uppercase;letter-spacing:.8px;margin:10px 0 4px">$1</div>')
    // "**Etykieta:** wartość" → wyróżniona etykieta
    .replace(/\*\*([^*]+):\*\*/g, '<span style="font:600 var(--dn-fs-sm) system-ui;color:var(--gold-dark,#8a6a33)">$1:</span>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code style="background:var(--gold-ghost,#f6efe0);padding:1px 5px;border-radius:var(--dn-r-xs);font:500 var(--dn-fs-sm) monospace">$1</code>')
    .replace(/^\s*[-•]\s+(.+)$/gm, '<div style="display:flex;gap:8px;margin:2px 0"><span style="color:var(--gold,#aa8748)">▸</span><span>$1</span></div>');
  // akapity
  return t.split(/\n{2,}/).map(b => {
    b = b.trim(); if(!b) return '';
    if(b.startsWith('<div')) return b;
    return '<div style="margin:5px 0">' + b.replace(/\n/g,'<br>') + '</div>';
  }).join('');
}
