// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* ═════════════════════════════════════════════════════════════
   DANACO HUB — Warstwa dopracowania UX (hub-ux.js)
   ─────────────────────────────────────────────────────────────
   Nieinwazyjny moduł czysto prezentacyjny. Nie zmienia logiki,
   nie podmienia DOM istniejących widoków — wyłącznie:
     1) CSS-polish: płynne przejścia, czytelne stany focus/hover,
        spójne scrollbary, lepsza hierarchia cieni kart.
     2) Wskaźnik LIVE: dyskretna pastylka potwierdzająca synchronizację
        danych (nasłuch zdarzenia `danaco-vault-changed` z hub-autorefresh).
     3) Globalny stan ładowania mutacji: cienka złota linia postępu u góry
        ekranu podczas trwających żądań POST/PUT/DELETE (czysty nasłuch
        fetch — bez ingerencji w odpowiedzi).
   Usunięcie tego pliku (i jego <script> w DanacoHub.html) przywraca
   wygląd sprzed optymalizacji — pełna odwracalność.
   ═════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  // ── 1) CSS-polish ────────────────────────────────────────────
  const css = `
  /* Płynne, krótkie przejścia — bez "pływania" całego layoutu */
  .btn, button, .sb-case-item, .doc-item, .cv-tab, .case-tab, .em-tool, .em-pipe {
    transition: background-color .14s ease, box-shadow .14s ease,
                border-color .14s ease, transform .1s ease;
  }
  .btn:active, button:active { transform: translateY(0.5px); }

  /* Czytelny stan focus dla klawiatury (nie zaburza klikania myszą) */
  .btn:focus-visible, button:focus-visible, input:focus-visible,
  textarea:focus-visible, select:focus-visible, [contenteditable]:focus-visible {
    outline: 2px solid var(--gold, #aa8748);
    outline-offset: 2px;
    border-radius: var(--dn-r-xs);
  }

  /* Karty i listy — subtelna elewacja na hover */
  .sb-case-item:hover, .doc-item:hover {
    box-shadow: 0 3px 14px rgba(40,35,25,.10);
  }

  /* Spójne, smukłe scrollbary w panelach przewijanych */
  ::-webkit-scrollbar { width: 9px; height: 9px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, var(--gold, #aa8748) 38%, transparent);
    border-radius: var(--dn-r-sm); border: 2px solid transparent; background-clip: content-box;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: color-mix(in srgb, var(--gold, #aa8748) 62%, transparent);
    border: 2px solid transparent; background-clip: content-box;
  }

  /* Pastylka LIVE (synchronizacja danych) */
  #danaco-live-pill {
    position: fixed; right: 14px; bottom: 12px; z-index: calc(var(--dn-warstwa-powiadomienie) + 2);
    display: flex; align-items: center; gap: 7px;
    padding: 5px 12px; border-radius: var(--dn-r-pill);
    background: var(--card, #fff); border: 1px solid var(--border, #ddd6c8);
    box-shadow: 0 4px 18px rgba(40,35,25,.12);
    font: 500 var(--dn-fs-xs)/1 system-ui; color: var(--text-3, #6e6e7a);
    opacity: 0; transform: translateY(6px);
    transition: opacity .25s ease, transform .25s ease;
    pointer-events: none;
  }
  #danaco-live-pill.zsync { opacity: 1; transform: translateY(0); }
  #danaco-live-pill .kropka {
    width: 7px; height: 7px; border-radius: 50%;
    background: #1A4D2E; box-shadow: 0 0 0 0 rgba(26,77,46,.45);
    animation: danaco-puls 1.2s ease-out 1;
  }
  @keyframes danaco-puls {
    0% { box-shadow: 0 0 0 0 rgba(26,77,46,.45); }
    100% { box-shadow: 0 0 0 9px rgba(26,77,46,0); }
  }

  /* Cienka linia postępu mutacji u góry ekranu */
  #danaco-mut-bar {
    position: fixed; top: 0; left: 0; right: 0; height: 2px; z-index: calc(var(--dn-warstwa-powiadomienie) + 4);
    background: linear-gradient(90deg, transparent, var(--gold, #aa8748), transparent);
    background-size: 40% 100%; background-repeat: no-repeat;
    animation: danaco-mut-sun 1s linear infinite;
    opacity: 0; transition: opacity .2s ease; pointer-events: none;
  }
  #danaco-mut-bar.aktywny { opacity: 1; }
  @keyframes danaco-mut-sun {
    0% { background-position: -40% 0; } 100% { background-position: 140% 0; }
  }

  /* Szacunek dla ograniczonej animacji w systemie */
  @media (prefers-reduced-motion: reduce) {
    .btn, button, .sb-case-item, .doc-item, .cv-tab, .case-tab { transition: none; }
    #danaco-mut-bar { animation: none; }
    #danaco-live-pill .kropka { animation: none; }
  }`;
  try {
    const st = document.createElement('style');
    st.id = 'danaco-ux-polish';
    st.textContent = css;
    document.head.appendChild(st);
  } catch(e){ console.warn('[hub-ux] styles:', e); }

  // ── 2) Wskaźnik LIVE ─────────────────────────────────────────
  let pill = null, pillTimer = null;
  function pokazPill(){
    try {
      if(!pill){
        pill = document.createElement('div');
        pill.id = 'danaco-live-pill';
        pill.innerHTML = '<span class="kropka"></span><span class="txt"></span>';
        document.body.appendChild(pill);
      }
      const t = new Date();
      const hh = String(t.getHours()).padStart(2,'0');
      const mm = String(t.getMinutes()).padStart(2,'0');
      const ss = String(t.getSeconds()).padStart(2,'0');
      pill.querySelector('.txt').textContent = 'Dane zsynchronizowane · ' + hh + ':' + mm + ':' + ss;
      // restart animacji kropki
      const k = pill.querySelector('.kropka');
      k.style.animation = 'none'; void k.offsetWidth; k.style.animation = '';
      pill.classList.add('zsync');
      clearTimeout(pillTimer);
      pillTimer = setTimeout(() => pill.classList.remove('zsync'), 2600);
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-ux.js:123'); }
  }
  window.addEventListener('danaco-vault-changed', ev => {
    // Nie pokazuj przy pominiętym renderze (edycja w toku) ani cyklicznym backstopie
    const d = (ev && ev.detail) || {};
    if(d.skipped) return;
    if(String(d.reason||'').startsWith('interval')) return;
    pokazPill();
  });

  // ── 3) Linia postępu mutacji ─────────────────────────────────
  let aktywneMutacje = 0, bar = null;
  function barEl(){
    if(!bar){
      bar = document.createElement('div');
      bar.id = 'danaco-mut-bar';
      document.body.appendChild(bar);
    }
    return bar;
  }
  function mutStart(){ aktywneMutacje++; barEl().classList.add('aktywny'); }
  function mutKoniec(){
    aktywneMutacje = Math.max(0, aktywneMutacje - 1);
    if(!aktywneMutacje && bar) bar.classList.remove('aktywny');
  }
  // Owijamy fetch PO hub-autorefresh (ten plik ładuje się później) — łańcuch hooków
  // jest bezpieczny: każdy hook woła poprzedni i nie modyfikuje odpowiedzi.
  const _fetchPoprzedni = window.fetch.bind(window);
  window.fetch = function(input, init){
    let mutacja = false;
    try {
      const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      mutacja = /^(POST|PUT|PATCH|DELETE)$/.test(method) && /\/api\//.test(url);
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-ux.js:157'); }
    if(!mutacja) return _fetchPoprzedni(input, init);
    mutStart();
    const p = _fetchPoprzedni(input, init);
    p.then(mutKoniec, mutKoniec);
    return p;
  };

  console.debug('[DANACO ux] warstwa dopracowania aktywna · polish CSS, pastylka LIVE, pasek mutacji');
})();
