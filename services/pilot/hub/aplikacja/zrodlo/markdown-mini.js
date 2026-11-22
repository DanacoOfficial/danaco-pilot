// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   MINI-MARKDOWN → HTML — moduł
   ════════════════════════════════════════════════════════════════════
   Renderuje odpowiedzi silnika (markdown) do postaci pokazywanej
   w sekcjach analiz: tabele, listy, nagłówki trzeciego stopnia, akapity,
   pogrubienie i kod w wierszu. Nie jest to pełny markdown i nie ma nim
   być — to zamknięty zbiór tego, co silnik faktycznie generuje.

   ── Dlaczego to jest granica bezpieczeństwa ──────────────────────
   Wejściem jest TEKST OD MODELU. Każdy fragment tekstu przechodzi przez
   `wPolu()`, które NAJPIERW zamienia `& < > "` na encje, a DOPIERO POTEM
   nakłada pogrubienie i kod w wierszu. Kolejność jest tu treścią: gdyby
   było odwrotnie, `**<img onerror=…>**` weszłoby do dokumentu jako
   znacznik. Ustalenie `D-09` audytu potwierdziło, że sanityzacja jest
   poprawna w obu warstwach — zadaniem tego modułu jest ją utrzymać przy
   przenoszeniu, a testy w `testy/markdown-mini.test.js` są po to, żeby
   nikt jej nie zniósł przy najbliższej poprawce.

   Style stoją na razie w atrybutach `style` generowanego HTML-a, tak jak
   stały. Wyjęcie ich do arkusza (wzorem `drag.css`) zmieniłoby wagę reguł:
   atrybut `style` wygrywa z klasą, więc podmiana może odsłonić regułę,
   która dotąd przegrywała. To osobna zmiana, do zmierzenia zrzutami.

   Nazwę globalną (`window.__crsMdMiniHtml`) nadaje `zgodnosc.js`.
   ════════════════════════════════════════════════════════════════════ */

export function naHtml(md){
  if(!md) return '';
  const lines = String(md).split('\n');
  const out = [];
  let i = 0;
  function isTableRow(s){ return /^\s*\|.*\|\s*$/.test(s); }
  function isTableSep(s){ return /^\s*\|[\s\-:\|]+\|\s*$/.test(s); }
  function wPolu(s){
    // Najpierw encje, potem pogrubienie i kod — kolejność jest treścią,
    // patrz nagłówek modułu.
    let t = String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    return t;
  }
  while(i < lines.length){
    const ln = lines[i];
    // Tabela
    if(isTableRow(ln) && i+1 < lines.length && isTableSep(lines[i+1])){
      const header = ln.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim());
      i += 2;
      const rows = [];
      while(i < lines.length && isTableRow(lines[i])){
        rows.push(lines[i].trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim()));
        i++;
      }
      out.push('<table style="width:100%;border-collapse:collapse;font:400 var(--dn-fs-base)/1.5 system-ui;margin:8px 0">'
        + '<thead><tr>' + header.map(h=>'<th style="text-align:left;padding:6px 8px;background:var(--bg-1,#0e0e0e);color:var(--gold-dark,#8a6820);font-weight:600;border-bottom:1px solid var(--border)">'+wPolu(h)+'</th>').join('') + '</tr></thead>'
        + '<tbody>' + rows.map(r => '<tr>' + r.map(c=>'<td style="padding:6px 8px;border-bottom:1px solid var(--border-subtle);vertical-align:top">'+wPolu(c)+'</td>').join('') + '</tr>').join('') + '</tbody>'
        + '</table>');
      continue;
    }
    // Tabela bez nagłówka (single row, no separator) — Claude często generuje key|value w jednym wierszu
    if(isTableRow(ln)){
      const cells = ln.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim());
      out.push('<table style="width:100%;border-collapse:collapse;font:400 var(--dn-fs-base)/1.5 system-ui;margin:4px 0">'
        + '<tr>' + cells.map((c,idx)=>'<td style="padding:6px 8px;border-bottom:1px solid var(--border-subtle);vertical-align:top'+(idx===0?';color:var(--text-3);width:30%':'')+'">'+wPolu(c)+'</td>').join('') + '</tr>'
        + '</table>');
      i++; continue;
    }
    // Lista bullet
    if(/^\s*[-*]\s+/.test(ln)){
      const items = [];
      while(i < lines.length && /^\s*[-*]\s+/.test(lines[i])){
        items.push(lines[i].replace(/^\s*[-*]\s+/,'').trim());
        i++;
      }
      out.push('<ul style="margin:6px 0;padding-left:22px;font:400 var(--dn-fs-base)/1.6 system-ui">' + items.map(x=>'<li>'+wPolu(x)+'</li>').join('') + '</ul>');
      continue;
    }
    // Lista numerowana
    if(/^\s*\d+\.\s+/.test(ln)){
      const items = [];
      while(i < lines.length && /^\s*\d+\.\s+/.test(lines[i])){
        items.push(lines[i].replace(/^\s*\d+\.\s+/,'').trim());
        i++;
      }
      out.push('<ol style="margin:6px 0;padding-left:22px;font:400 var(--dn-fs-base)/1.6 system-ui">' + items.map(x=>'<li>'+wPolu(x)+'</li>').join('') + '</ol>');
      continue;
    }
    // Nagłówek ### (sekcja Heading2)
    const h3m = /^###\s+(.+)$/.exec(ln);
    if(h3m){
      out.push('<h4 style="font:600 var(--dn-fs-base) system-ui;color:var(--text);margin:12px 0 6px">'+wPolu(h3m[1])+'</h4>');
      i++; continue;
    }
    // Pusta linia
    if(!ln.trim()){ i++; continue; }
    // Akapit (zwykły tekst — sklejaj kolejne nie-puste linie)
    const para = [ln.trim()];
    i++;
    while(i < lines.length && lines[i].trim() && !isTableRow(lines[i]) && !/^\s*[-*]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i]) && !/^###\s+/.test(lines[i])){
      para.push(lines[i].trim()); i++;
    }
    out.push('<p style="font:400 var(--dn-fs-base)/1.6 system-ui;margin:4px 0">'+wPolu(para.join(' '))+'</p>');
  }
  return out.join('');
}
