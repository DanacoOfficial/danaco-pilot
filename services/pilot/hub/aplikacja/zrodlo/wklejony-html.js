// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ════════════════════════════════════════════════════════════════════
   HTML WKLEJONY DO EDYTORA — czyszczenie
   ════════════════════════════════════════════════════════════════════
   Operator wkleja do edytora pism treść z zewnątrz: z Worda, z portalu
   sądowego, ze strony internetowej. Schowek niesie wtedy pełny HTML
   źródła — razem ze skryptami, atrybutami zdarzeń i stylami, które
   rozjeżdżają dokument. Te dwie funkcje zostawiają z tego tylko to, co
   jest treścią pisma.

   ── Co się tu zmieniło wobec postaci sprzed wyjęcia ──────────────
   Atrybuty zdarzeń (`onclick`, `onerror`, …) były usuwane wyłącznie
   w zapisie z cudzysłowem podwójnym: `on\w+="…"`. Zapis z apostrofem
   i zapis bez cudzysłowu przechodziły nietknięte, a HTML ze schowka nie
   musi być ładnie sformatowany — wystarczy, że taki przyjdzie. Teraz
   usuwane są wszystkie trzy postaci, a przy okazji adresy `javascript:`
   w `href` i `src`.

   Ustalenie `D-09` audytu dotyczyło odpowiedzi modelu i pozostaje
   niezmienione — to jest druga, osobna droga wejścia treści z zewnątrz.
   Testy: `testy/wklejony-html.test.js`.
   ════════════════════════════════════════════════════════════════════ */

/* Atrybut zdarzenia w każdej postaci: on…="…", on…='…', on…=goły. */
const ZDARZENIA = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

/* Adres wykonywalny w href/src. Wzorzec łapie zapis wprost, z odstępem
   po cudzysłowie włącznie; ładunku pisanego encjami (`java&#115;cript:`)
   nie łapie i nie udaje, że łapie — filtr na łańcuchu znakowym nigdy nie
   będzie tu kompletny. Właściwym domknięciem jest wstawianie wklejki
   przez parser dokumentu zamiast przez `insertHTML`; to osobna zmiana,
   bo dotyka sposobu wklejania, nie samego czyszczenia. */
const ADRES_WYKONYWALNY = /\s+(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]*)/gi;

/* Właściwości stylu, które wolno zachować: te niosą wygląd pisma,
   reszta niesie układ strony źródłowej i rozjeżdża dokument. */
const STYL_DOZWOLONY = /(text-align|font-size|font-weight|font-style|font-family|color|background-color|text-decoration|line-height|margin-bottom)\s*:\s*[^;]+/gi;

function bezSkryptow(html){
  return String(html == null ? '' : html)
    // Para znaczników razem z treścią.
    .replace(/<(script|style|meta|link|xml)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    // Znacznik niesparowany — `<script src=…>` bez zamknięcia też ma zniknąć.
    .replace(/<\/?(script|style|meta|link|xml)\b[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

function bezWykonywalnych(html){
  return html.replace(ZDARZENIA, '').replace(ADRES_WYKONYWALNY, '');
}

/** Wklejenie ze strony internetowej: zostaw treść i wygląd pisma. */
export function zeStrony(html){
  let t = bezWykonywalnych(bezSkryptow(html));
  t = t.replace(/\s(class|id)="[^"]*"/gi, '');
  t = t.replace(/style="[^"]*"/gi, (s) => {
    const wlasciwosci = (s.match(STYL_DOZWOLONY) || []).join(';');
    return wlasciwosci ? `style="${wlasciwosci}"` : '';
  });
  return t;
}

/** Wklejenie z Worda: dochodzą przestrzenie nazw `o:`, `w:`, `m:`, `v:`
    oraz puste akapity, którymi Word rozdziela wszystko od wszystkiego. */
export function zWorda(html){
  let t = bezSkryptow(html);
  t = t.replace(/<o:p\b[^>]*>[\s\S]*?<\/o:p>/gi, '');
  t = t.replace(/<\/?(o|w|m|v):[^>]+>/gi, '');
  t = t.replace(/<\/?(span|font)\b[^>]*>/gi, '');
  t = bezWykonywalnych(t);
  t = t.replace(/\s(class|id|lang|dir|style)="[^"]*"/gi, '');
  t = t.replace(/<p\b[^>]*>\s*<\/p>/gi, '');
  return t;
}
