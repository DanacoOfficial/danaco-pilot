// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* DANACO Hub — hub-czat-ustawienia.js
   Pełny panel konfiguracji czatu „Danaco Harvey" (pełnoekranowy overlay
   wewnątrz Huba). Moduł ADDYTYWNY: hub-czat.js ma wyłącznie minimalny hak
   otwarcia (pozycja „Pełna konfiguracja…" w menu zębatki) oraz doklejkę
   [AKTYWNE SKILLE: …] przy wysyłce.

   Sekcje (nawigacja boczna):
     • Okno i forma      — wspólne ustawienia okna czatu (TEN SAM klucz
                           localStorage danaco_czat_ustawienia_v1 co stare
                           menu zębatki) + szerokość panelu (klucz konsoli
                           danaco_konsola_szer_v1);
     • Model             — model domyślny, limit czasu, domyślny tryb
                           pamięci (GET/POST /api/czat-konfig/agenty);
     • Instrukcje        — edycja pakietu instrukcji (kopie zapasowe,
                           ostrzeżenie > 120 KB);
     • Uprawnienia i tryby — allow/deny per tryb pamięci (+ surowy JSON);
     • Skille i pluginy  — lista/filtr/wgraj/usuń + aktywacja per rozmowa;
     • Zapisy modelu     — dziennik wymian + drzewo pamięci + kosz;
     • Historia rozmów   — natywne sesje CLI: podgląd/eksport/kosz;
     • Logi              — ogon audytu + dziennik obserwatora.

   Publiczne API: window.__DANACO_CZAT_USTAWIENIA__ =
     { otworz(sekcja?), zamknij(), aktywneSkille(idRozmowy) }.
   Styl: Platinum Premium (zmienne --gold/--card, ikony SVG stroke). */
(function(){
  'use strict';
  if(window.__DANACO_CZAT_USTAWIENIA__) return;

  const KEY_UST = 'danaco_czat_ustawienia_v1';     // wspólny z hub-czat.js
  const KEY_SZER = 'danaco_konsola_szer_v1';       // wspólny z hub-konsola.js
  const KEY_SKILLE = 'danaco_czat_skille_aktywne_v1'; // {idRozmowy:[nazwy]}

  const MODELE = [
    ['', 'Domyślny'], ['haiku', 'Haiku 4.5'], ['sonnet', 'Sonnet 5'],
    ['opus', 'Opus 5'], ['fable', 'Fable 5'],
  ];
  // Tryby dopuszczalne jako DOMYŚLNY tryb pamięci — 'serwisowy' celowo
  // nieobecny (tryb napraw aplikacji nie może być domyślny; backend też
  // odrzuca go w hub_czat_konfig.TRYBY_DOMYSLNE).
  const TRYBY = ['incognito', 'sesja', 'sprawa', 'system', 'rozszerzony'];

  // ── ikony SVG (stroke, spójne z rejestrem hub-czat.js) ──────────────────
  const IKONY = {
    okno: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="9" x2="9" y2="20"/>',
    suwaki: '<line x1="4" y1="8" x2="20" y2="8"/><circle cx="9" cy="8" r="2.2"/><line x1="4" y1="16" x2="20" y2="16"/><circle cx="15" cy="16" r="2.2"/>',
    dokument: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="15" y2="16"/>',
    tarcza: '<path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9.5 12l2 2 3.5-4"/>',
    blyskawica: '<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>',
    baza: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-6"/><path d="M4.5 11.5v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-6"/>',
    rozmowy: '<path d="M4 5h16v11H9l-5 4z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="12" x2="13" y2="12"/>',
    lista: '<line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/>',
    krzyzyk: '<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
    kosz: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><line x1="10" y1="11" x2="10" y2="16"/><line x1="14" y1="11" x2="14" y2="16"/>',
    pobierz: '<path d="M12 4v10"/><path d="M7 10l5 5 5-5"/><path d="M5 19h14"/>',
    odswiez: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 3v5h-5"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    lupa: '<circle cx="10.5" cy="10.5" r="6.5"/><line x1="15.5" y1="15.5" x2="21" y2="21"/>',
    ostrzezenie: '<path d="M12 3L2 20h20z"/><line x1="12" y1="9" x2="12" y2="14"/><circle cx="12" cy="17" r=".8"/>',
    oko: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.6"/>',
    wroc: '<path d="M10 5l-7 7 7 7"/><path d="M3 12h18"/>',
    zebatka: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2l-2.1 2.1M7.3 16.7l-2.1 2.1"/>',
    dyskietka: '<path d="M5 3h12l4 4v14H5z"/><path d="M8 3v5h7V3"/><rect x="8" y="13" width="8" height="7"/>',
  };
  function ik(nazwa, kl){
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.7');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.classList.add('dczu-ik');
    if(kl) s.classList.add(kl);
    s.innerHTML = IKONY[nazwa] || IKONY.lista;
    return s;
  }

  // ── styl ─────────────────────────────────────────────────────────────────
  const css = document.createElement('style');
  css.textContent = `
  #dczu-overlay{position:fixed;inset:0;z-index:calc(var(--dn-warstwa-okno) + 6);display:none;
    align-items:center;justify-content:center;
    background:rgba(12,31,20,.34);backdrop-filter:blur(2px)}
  #dczu-overlay.open{display:flex}
  .dczu-okno{width:min(1180px,95vw);height:min(780px,93vh);display:flex;
    background:var(--card,#FFF);border:1px solid var(--border,#E8E6E2);
    border-radius:var(--dp-r-karta);box-shadow:0 24px 64px rgba(12,31,20,.28);
    overflow:hidden;font-family:var(--ff,'Inter',sans-serif)}
  .dczu-nav{width:224px;flex-shrink:0;display:flex;flex-direction:column;
    border-right:1px solid var(--border-subtle,#EDEDEB);
    background:linear-gradient(180deg,var(--gold-ghost,#F7F5F0) 0%,var(--card,#FFF) 42%)}
  .dczu-nav-glowa{padding:18px 16px 12px;border-bottom:1px solid var(--border-subtle,#EDEDEB)}
  .dczu-nav-tytul{font-family:var(--ff-s,'Cormorant Garamond',serif);
    font-size:var(--dn-fs-xl);font-weight:600;color:var(--text,#1A1A24)}
  .dczu-nav-pod{font:500 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);
    color:var(--gold-dark,#8A7A58);margin-top:2px}
  .dczu-nav-lista{flex:1;overflow-y:auto;padding:10px 8px}
  .dczu-nav-poz{display:flex;align-items:center;gap:10px;width:100%;
    border:1px solid transparent;background:none;cursor:pointer;
    padding:9px 11px;border-radius:var(--dp-r-kontrolka);margin-bottom:2px;text-align:left;
    font:500 var(--dn-fs-base) var(--ff,'Inter',sans-serif);color:var(--text-2,#4A4A56);
    transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dczu-nav-poz:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dczu-nav-poz.aktywna{background:var(--gold,#B5A17C);
    border-color:var(--gold-dark,#8A7A58);color:var(--forest,#0C1F14);
    box-shadow:0 1px 3px rgba(138,122,88,.28);font-weight:600}
  .dczu-nav-poz .dczu-ik{width:16px;height:16px;flex-shrink:0}
  .dczu-tresc{flex:1;display:flex;flex-direction:column;min-width:0}
  .dczu-glowa{display:flex;align-items:center;gap:10px;padding:15px 20px;
    border-bottom:1px solid var(--border-subtle,#EDEDEB)}
  .dczu-glowa-tytul{font-family:var(--ff-s,'Cormorant Garamond',serif);
    font-size:var(--dn-fs-xl);font-weight:600;color:var(--text,#1A1A24);flex:1}
  .dczu-x{border:none;background:none;cursor:pointer;color:var(--text-3,#6E6E7A);
    padding:6px 8px;border-radius:var(--dp-r-kontrolka);transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dczu-x:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dczu-x .dczu-ik{width:16px;height:16px}
  .dczu-cialo{flex:1;overflow-y:auto;padding:18px 20px}
  .dczu-cialo::-webkit-scrollbar{width:6px}
  .dczu-cialo::-webkit-scrollbar-thumb{background:rgba(150,118,42,.22);border-radius:var(--dp-r-mikro)}

  .dczu-sekcja{font:700 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);letter-spacing:1.1px;
    text-transform:uppercase;color:var(--gold-dark,#8A7A58);margin:16px 0 8px}
  .dczu-sekcja:first-child{margin-top:0}
  .dczu-rzad{display:flex;align-items:center;justify-content:space-between;
    gap:14px;padding:8px 0;border-bottom:1px dashed var(--border-subtle,#EDEDEB)}
  .dczu-rzad .op{font:500 var(--dn-fs-base) var(--ff,'Inter',sans-serif);color:var(--text-2,#4A4A56)}
  .dczu-nota{font:400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);
    color:var(--text-4,#9A9AA2);margin:8px 0;max-width:640px}
  .dczu-ostrz{display:flex;gap:8px;align-items:flex-start;margin:10px 0;
    font:500 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);color:#8A6A2A;
    background:#FBF6E9;border:1px solid #EADFC2;border-radius:var(--dp-r-kontrolka);padding:9px 12px}
  .dczu-ostrz .dczu-ik{width:15px;height:15px;flex-shrink:0;margin-top:1px}
  .dczu-blad{color:var(--red,#A04040);background:#FBF1F1;border-color:#EFD9D9}
  .dczu-okej{color:var(--green,#4A7A60);background:#F0F6F2;border-color:#D9EADF}

  .dczu-pigulki{display:flex;gap:4px;flex-wrap:wrap}
  .dczu-pigulka{border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
    color:var(--text-3,#6E6E7A);font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    border-radius:var(--dp-r-karta);padding:4px 11px;cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dczu-pigulka:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}
  .dczu-pigulka.aktywna{background:var(--gold,#B5A17C);
    border-color:var(--gold-dark,#8A7A58);color:var(--forest,#0C1F14)}
  .dczu-prz{width:34px;height:19px;border-radius:var(--dp-r-kontrolka);border:1px solid var(--border,#E8E6E2);
    background:var(--surface,#F3F3F1);cursor:pointer;position:relative;
    transition: background-color .18s, border-color .18s, color .18s, box-shadow .18s, opacity .18s, transform .18s, filter .18s;flex-shrink:0}
  .dczu-prz::after{content:'';position:absolute;top:2px;left:2px;width:13px;
    height:13px;border-radius:var(--dp-r-kolo);background:#FFF;
    box-shadow:0 1px 2px rgba(0,0,0,.18);transition: background-color .18s, border-color .18s, color .18s, box-shadow .18s, opacity .18s, transform .18s, filter .18s}
  .dczu-prz.wl{background:var(--gold,#B5A17C);border-color:var(--gold-dark,#8A7A58)}
  .dczu-prz.wl::after{left:17px}

  .dczu-btn{display:inline-flex;align-items:center;gap:7px;
    border:1px solid var(--border,#E8E6E2);background:var(--card,#FFF);
    color:var(--text-2,#4A4A56);font:600 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);
    border-radius:var(--dp-r-kontrolka);padding:7px 13px;cursor:pointer;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dczu-btn:hover{border-color:var(--gold,#B5A17C);color:var(--gold-dark,#8A7A58)}
  .dczu-btn.glowny{background:var(--forest,#0C1F14);color:#FFF;border-color:var(--forest,#0C1F14)}
  .dczu-btn.glowny:hover{background:#12301F;color:#FFF}
  .dczu-btn.usun:hover{border-color:var(--red,#A04040);color:var(--red,#A04040)}
  .dczu-btn .dczu-ik{width:14px;height:14px}
  .dczu-btn:disabled{opacity:.45;cursor:default}
  .dczu-mini{border:none;background:none;cursor:pointer;padding:4px 6px;
    border-radius:var(--dp-r-mikro);color:var(--text-3,#6E6E7A);transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dczu-mini:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dczu-mini.usun:hover{color:var(--red,#A04040);background:#FBF1F1}
  .dczu-mini .dczu-ik{width:14px;height:14px}

  .dczu-input,.dczu-select{border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-kontrolka);
    background:var(--card,#FFF);color:var(--text,#1A1A24);
    font:500 var(--dn-fs-sm) var(--ff,'Inter',sans-serif);padding:6px 10px;outline:none}
  .dczu-input:focus,.dczu-select:focus{border-color:var(--gold,#B5A17C)}
  .dczu-ta{width:100%;min-height:320px;resize:vertical;border:1px solid var(--border,#E8E6E2);
    border-radius:var(--dp-r-kontrolka);background:var(--surface,#F9F9F7);color:var(--text,#1A1A24);
    font:400 var(--dn-fs-sm)/1.6 var(--ff-m,'JetBrains Mono',monospace);padding:12px;
    outline:none;white-space:pre;overflow-wrap:normal;overflow-x:auto}
  .dczu-ta:focus{border-color:var(--gold,#B5A17C)}
  .dczu-licznik{font:500 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);
    color:var(--text-4,#9A9AA2)}

  .dczu-tabela{width:100%;border-collapse:collapse;font:400 var(--dn-fs-sm) var(--ff,'Inter',sans-serif)}
  .dczu-tabela th{font:700 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);letter-spacing:.7px;
    text-transform:uppercase;color:var(--gold-dark,#8A7A58);text-align:left;
    padding:7px 9px;border-bottom:1px solid var(--border,#E8E6E2);white-space:nowrap}
  .dczu-tabela td{padding:7px 9px;border-bottom:1px solid var(--border-subtle,#EDEDEB);
    color:var(--text-2,#4A4A56);vertical-align:top}
  .dczu-tabela tr:hover td{background:var(--gold-ghost,#F7F5F0)}
  .dczu-mono{font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:var(--dn-fs-xs)}
  .dczu-chip{display:inline-flex;align-items:center;gap:5px;
    font:500 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);
    color:var(--gold-dark,#8A7A58);background:var(--gold-ghost,#F7F5F0);
    border:1px solid var(--border,#E8E6E2);border-radius:var(--dp-r-kontrolka);padding:2px 8px;
    max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
    text-decoration:none;cursor:pointer}
  .dczu-chip:hover{border-color:var(--gold,#B5A17C)}
  .dczu-badge{display:inline-block;font:600 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    letter-spacing:.4px;border-radius:var(--dp-r-kontrolka);padding:2px 8px;
    background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58);
    border:1px solid var(--border,#E8E6E2);white-space:nowrap}
  .dczu-badge.ro{background:#FBF1F1;color:var(--red,#A04040);border-color:#EFD9D9}

  .dczu-karta{border:1px solid var(--border-subtle,#EDEDEB);border-radius:var(--dp-r-karta);
    padding:12px 14px;margin-bottom:10px;transition: background-color .15s, border-color .15s, color .15s, box-shadow .15s, opacity .15s, transform .15s, filter .15s}
  .dczu-karta:hover{border-color:var(--gold,#B5A17C);box-shadow:0 1px 6px rgba(138,122,88,.10)}
  .dczu-karta-glowa{display:flex;align-items:center;gap:10px}
  .dczu-karta-tytul{font:600 var(--dn-fs-base) var(--ff,'Inter',sans-serif);color:var(--text,#1A1A24)}
  .dczu-karta-opis{font:400 var(--dn-fs-sm)/1.5 var(--ff,'Inter',sans-serif);
    color:var(--text-4,#9A9AA2);margin-top:4px}

  .dczu-wiersz-listy{display:flex;align-items:center;gap:6px;margin-bottom:5px}
  .dczu-wiersz-listy .dczu-input{flex:1;font-family:var(--ff-m,'JetBrains Mono',monospace);font-size:var(--dn-fs-xs)}

  /* dymki podglądu transkryptu */
  .dczu-dymki{display:flex;flex-direction:column;gap:9px;max-width:820px}
  .dczu-dymek{max-width:86%;padding:9px 13px;border-radius:var(--dp-r-karta);
    font:400 var(--dn-fs-sm)/1.55 var(--ff,'Inter',sans-serif);white-space:pre-wrap;
    word-wrap:break-word;overflow-wrap:anywhere}
  .dczu-dymek.op{align-self:flex-end;background:var(--forest,#0C1F14);color:#FFF;
    border-bottom-right-radius:var(--dn-r-xs)}
  .dczu-dymek.ai{align-self:flex-start;background:var(--surface,#F3F3F1);
    color:var(--text,#1A1A24);border:1px solid var(--border-subtle,#EDEDEB);
    border-bottom-left-radius:var(--dn-r-xs)}
  .dczu-dymek-meta{font:400 var(--dn-fs-xs) var(--ff,'Inter',sans-serif);
    color:var(--text-4,#9A9AA2);padding:0 4px;margin-top:-4px}
  .dczu-dymek-meta.op{align-self:flex-end}
  .dczu-dymek-meta.ai{align-self:flex-start}
  .dczu-przebieg{align-self:flex-start;font:400 var(--dn-fs-xs) var(--ff-m,'JetBrains Mono',monospace);
    color:var(--text-4,#9A9AA2);background:var(--gold-ghost,#F7F5F0);
    border:1px dashed var(--border,#E8E6E2);border-radius:var(--dp-r-kontrolka);padding:3px 9px;
    max-width:86%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dczu-pasek-akcji{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 12px}
  .dczu-pasek-akcji .rozpych{flex:1}
  @media (max-width:860px){
    .dczu-okno{width:100vw;height:100vh;border-radius:0}
    .dczu-nav{width:170px}
  }`;
  document.head.appendChild(css);

  // ── narzędzia DOM / HTTP ─────────────────────────────────────────────────
  function el(tag, kl, tekst){
    const e = document.createElement(tag);
    if(kl) e.className = kl;
    if(tekst != null) e.textContent = tekst;
    return e;
  }
  async function GET(url){
    const r = await fetch(url, { headers: { 'Accept': 'application/json' } });
    return r.json();
  }
  async function POST(url, dane){
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dane || {}),
    });
    return r.json();
  }
  function bajty(n){
    n = Number(n) || 0;
    if(n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    if(n >= 1024) return (n / 1024).toFixed(1) + ' KB';
    return n + ' B';
  }
  function czasHr(iso){
    if(!iso) return '—';
    return String(iso).replace('T', ' ').slice(0, 19);
  }
  function pigulki(opcje, aktualna, ustaw){
    const g = el('div', 'dczu-pigulki');
    opcje.forEach(([v, t]) => {
      const b = el('button', 'dczu-pigulka' + (v === aktualna ? ' aktywna' : ''), t);
      b.type = 'button';
      b.addEventListener('click', () => {
        ustaw(v);
        Array.prototype.forEach.call(g.children, x => x.classList.remove('aktywna'));
        b.classList.add('aktywna');
      });
      g.appendChild(b);
    });
    return g;
  }
  function przelacznik(wartosc, ustaw){
    const b = el('button', 'dczu-prz' + (wartosc ? ' wl' : ''));
    b.type = 'button';
    b.addEventListener('click', () => {
      const nowa = !b.classList.contains('wl');
      b.classList.toggle('wl', nowa);
      ustaw(nowa);
    });
    return b;
  }
  function rzad(etykieta, kontrolka){
    const r = el('div', 'dczu-rzad');
    r.appendChild(el('span', 'op', etykieta));
    r.appendChild(kontrolka);
    return r;
  }
  function komunikat(host, typ, tekst){
    const k = el('div', 'dczu-ostrz' + (typ === 'blad' ? ' dczu-blad'
      : typ === 'ok' ? ' dczu-okej' : ''));
    k.appendChild(ik(typ === 'ok' ? 'dyskietka' : 'ostrzezenie'));
    k.appendChild(el('span', '', tekst));
    host.appendChild(k);
    return k;
  }
  function przycisk(etykieta, ikona, fn, kl){
    const b = el('button', 'dczu-btn' + (kl ? ' ' + kl : ''));
    b.type = 'button';
    if(ikona) b.appendChild(ik(ikona));
    b.appendChild(el('span', '', etykieta));
    b.addEventListener('click', fn);
    return b;
  }

  // ── wspólne ustawienia okna czatu (klucz hub-czat.js) ────────────────────
  function ustWczytaj(){
    try { return JSON.parse(localStorage.getItem(KEY_UST) || '{}') || {}; }
    catch(_){ return {}; }
  }
  function ustZapisz(zmiany){
    const u = ustWczytaj();
    Object.keys(zmiany).forEach(k => { u[k] = zmiany[k]; });
    try { localStorage.setItem(KEY_UST, JSON.stringify(u)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat-ustawienia.js:321'); }
  }

  // ── aktywne skille per rozmowa ───────────────────────────────────────────
  function skilleMapa(){
    try {
      const m = JSON.parse(localStorage.getItem(KEY_SKILLE) || '{}');
      return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
    } catch(_){ return {}; }
  }
  function aktywneSkille(idRozmowy){
    if(!idRozmowy) return [];
    const l = skilleMapa()[idRozmowy];
    return Array.isArray(l) ? l.filter(x => typeof x === 'string') : [];
  }
  function ustawSkill(idRozmowy, nazwa, wlacz){
    if(!idRozmowy || !nazwa) return;
    const m = skilleMapa();
    const l = new Set(Array.isArray(m[idRozmowy]) ? m[idRozmowy] : []);
    if(wlacz) l.add(nazwa); else l.delete(nazwa);
    if(l.size) m[idRozmowy] = Array.from(l); else delete m[idRozmowy];
    try { localStorage.setItem(KEY_SKILLE, JSON.stringify(m)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat-ustawienia.js:342'); }
  }
  function aktywnaRozmowa(){
    try {
      if(window.__DANACO_HARVEY__) return window.__DANACO_HARVEY__.aktywnaId();
    } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat-ustawienia.js:347'); }
    return null;
  }

  // ── szkielet overlay ─────────────────────────────────────────────────────
  const SEKCJE = [
    ['okno', 'okno', 'Okno i forma'],
    ['model', 'suwaki', 'Model'],
    ['instrukcje', 'dokument', 'Instrukcje'],
    ['tryby', 'tarcza', 'Uprawnienia i tryby'],
    ['skille', 'blyskawica', 'Skille i pluginy'],
    ['zapisy', 'baza', 'Zapisy modelu'],
    ['historia', 'rozmowy', 'Historia rozmów'],
    ['logi', 'lista', 'Logi'],
  ];
  let overlay = null, cialo = null, tytulGlowy = null, navBtns = {};
  let aktywnaSekcja = 'okno';

  function zbudujOverlay(){
    overlay = el('div');
    overlay.id = 'dczu-overlay';
    const okno = el('div', 'dczu-okno');

    const nav = el('div', 'dczu-nav');
    const glowa = el('div', 'dczu-nav-glowa');
    glowa.appendChild(el('div', 'dczu-nav-tytul', 'Konfiguracja czatu'));
    glowa.appendChild(el('div', 'dczu-nav-pod', 'Danaco Harvey'));
    nav.appendChild(glowa);
    const lista = el('div', 'dczu-nav-lista');
    SEKCJE.forEach(([id, ikona, etykieta]) => {
      const b = el('button', 'dczu-nav-poz');
      b.type = 'button';
      b.appendChild(ik(ikona));
      b.appendChild(el('span', '', etykieta));
      b.addEventListener('click', () => pokazSekcje(id));
      navBtns[id] = b;
      lista.appendChild(b);
    });
    nav.appendChild(lista);
    okno.appendChild(nav);

    const tresc = el('div', 'dczu-tresc');
    const gt = el('div', 'dczu-glowa');
    tytulGlowy = el('div', 'dczu-glowa-tytul', '');
    gt.appendChild(tytulGlowy);
    const x = el('button', 'dczu-x');
    x.type = 'button';
    x.title = 'Zamknij (Esc)';
    x.appendChild(ik('krzyzyk'));
    x.addEventListener('click', zamknij);
    gt.appendChild(x);
    tresc.appendChild(gt);
    cialo = el('div', 'dczu-cialo');
    tresc.appendChild(cialo);
    okno.appendChild(tresc);
    overlay.appendChild(okno);
    overlay.addEventListener('click', (e) => { if(e.target === overlay) zamknij(); });
    document.body.appendChild(overlay);
  }

  function onEsc(e){
    if(e.key === 'Escape' && overlay && overlay.classList.contains('open')){
      e.stopPropagation();
      zamknij();
    }
  }
  function otworz(sekcja){
    if(!overlay) zbudujOverlay();
    overlay.classList.add('open');
    document.addEventListener('keydown', onEsc, true);
    pokazSekcje(sekcja && SEKCJE.some(s => s[0] === sekcja) ? sekcja : aktywnaSekcja);
  }
  function zamknij(){
    if(overlay) overlay.classList.remove('open');
    document.removeEventListener('keydown', onEsc, true);
  }
  function pokazSekcje(id){
    aktywnaSekcja = id;
    Object.keys(navBtns).forEach(k =>
      navBtns[k].classList.toggle('aktywna', k === id));
    const sek = SEKCJE.filter(s => s[0] === id)[0];
    tytulGlowy.textContent = sek ? sek[2] : '';
    cialo.textContent = '';
    ({ okno: sekcjaOkno, model: sekcjaModel, instrukcje: sekcjaInstrukcje,
       tryby: sekcjaTryby, skille: sekcjaSkille, zapisy: sekcjaZapisy,
       historia: sekcjaHistoria, logi: sekcjaLogi }[id] || sekcjaOkno)(cialo);
  }

  // ═══ SEKCJA: Okno i forma ═════════════════════════════════════════════════
  function sekcjaOkno(host){
    const u = ustWczytaj();
    host.appendChild(el('div', 'dczu-sekcja', 'Wygląd'));
    host.appendChild(rzad('Rozmiar czcionki wątku',
      pigulki([['S', 'S'], ['M', 'M'], ['L', 'L']],
        ['S', 'M', 'L'].indexOf(u.czcionka) >= 0 ? u.czcionka : 'M',
        v => ustZapisz({ czcionka: v }))));

    // szerokość panelu — klucz konsoli (danaco_konsola_szer_v1)
    let szer = 460;
    try { szer = parseInt(localStorage.getItem(KEY_SZER) || '460', 10) || 460; }
    catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat-ustawienia.js:447'); }
    const szerBox = el('div');
    szerBox.style.display = 'flex';
    szerBox.style.gap = '8px';
    szerBox.style.alignItems = 'center';
    const szerIn = el('input', 'dczu-input');
    szerIn.type = 'number'; szerIn.min = '390'; szerIn.max = '900';
    szerIn.step = '10'; szerIn.value = String(szer);
    szerIn.style.width = '90px';
    szerBox.appendChild(szerIn);
    szerBox.appendChild(el('span', 'dczu-licznik', 'px (390–900)'));
    szerBox.appendChild(przycisk('Zastosuj', null, () => {
      let w = parseInt(szerIn.value, 10) || 460;
      w = Math.min(Math.max(w, 390), 900);
      szerIn.value = String(w);
      try { localStorage.setItem(KEY_SZER, String(w)); } catch(_){ window.__danacoUsterka && window.__danacoUsterka(_, 'hub-czat-ustawienia.js:462'); }
      const panel = document.getElementById('dcz-panel');
      if(panel && panel.classList.contains('open')) panel.style.width = w + 'px';
    }));
    host.appendChild(rzad('Szerokość panelu czatu', szerBox));

    host.appendChild(el('div', 'dczu-sekcja', 'Zachowanie'));
    host.appendChild(rzad('Kontekst sprawy i widoku w wysyłce',
      przelacznik(u.kontekst !== false, v => ustZapisz({ kontekst: v }))));
    host.appendChild(rzad('Pokazuj koszt wymiany',
      przelacznik(u.pokaz_koszt === true, v => ustZapisz({ pokaz_koszt: v }))));

    host.appendChild(el('div', 'dczu-sekcja', 'Dyktowanie'));
    [
      ['Auto-interpunkcja (kropki, „?", wielka litera)', 'dyk_interpunkcja', true],
      ['Podział na zdania (fraza = osobne zdanie)', 'dyk_zdania', true],
      ['Pomijanie wtrąceń (lista poniżej)', 'dyk_wtracenia', true],
      ['Tryb ciągły (do ręcznego zatrzymania)', 'dyk_ciagly', true],
      ['Podgląd na żywo (tekst już w trakcie mówienia)', 'dyk_podglad', true],
      ['Auto-wysyłka po zakończeniu dyktowania', 'dyk_autowyslij', false],
    ].forEach(([et, klucz, dom]) => {
      const w = dom ? (u[klucz] !== false) : (u[klucz] === true);
      host.appendChild(rzad(et, przelacznik(w, v => {
        const zm = {}; zm[klucz] = v; ustZapisz(zm);
      })));
    });
    const ta = el('textarea', 'dczu-ta');
    ta.style.minHeight = '54px';
    ta.placeholder = 'wtrącenia rozdzielane przecinkami';
    ta.value = typeof u.dyk_wtracenia_lista === 'string' ? u.dyk_wtracenia_lista
      : 'yyy, eee, hmm, mmm, aaa, no więc, znaczy się, że tak powiem';
    ta.addEventListener('input', () => ustZapisz({ dyk_wtracenia_lista: ta.value }));
    host.appendChild(ta);

    host.appendChild(el('div', 'dczu-nota',
      'Ustawienia zapisywane są we wspólnym magazynie ze starym menu zębatki '
      + '(danaco_czat_ustawienia_v1) — oba miejsca pozostają spójne. Otwarte '
      + 'okno czatu trzyma kopię ustawień w pamięci: część zmian (czcionka, '
      + 'koszt, kontekst, dyktowanie) zobaczysz w nim po odświeżeniu strony (F5).'));
  }

  // ═══ SEKCJA: Model ════════════════════════════════════════════════════════
  async function sekcjaModel(host){
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie…'));
    let odp;
    try { odp = await GET('/api/czat-konfig/agenty'); }
    catch(_){ odp = { ok: false, blad: 'Błąd połączenia.' }; }
    host.textContent = '';
    if(!odp || !odp.ok){
      komunikat(host, 'blad', 'Nie udało się wczytać konfiguracji: '
        + ((odp && odp.blad) || 'nieznany błąd'));
      return;
    }
    const stan = {
      model_domyslny: odp.czat.model_domyslny || '',
      limit_czasu_s: Number(odp.czat.limit_czasu_s) || 3600,
      domyslny_tryb_pamieci: odp.czat.domyslny_tryb_pamieci || 'sesja',
    };
    host.appendChild(el('div', 'dczu-sekcja', 'Model Harveya (kanał czatu)'));
    host.appendChild(rzad('Model domyślny',
      pigulki(MODELE, stan.model_domyslny, v => { stan.model_domyslny = v; })));

    const limBox = el('div');
    limBox.style.display = 'flex'; limBox.style.gap = '8px';
    limBox.style.alignItems = 'center';
    const limIn = el('input', 'dczu-input');
    limIn.type = 'number';
    limIn.min = String(odp.limit_min_s || 30);
    limIn.max = String(odp.limit_max_s || 7200);
    limIn.value = String(stan.limit_czasu_s);
    limIn.style.width = '100px';
    limIn.addEventListener('input', () => {
      stan.limit_czasu_s = parseInt(limIn.value, 10) || 0;
    });
    limBox.appendChild(limIn);
    limBox.appendChild(el('span', 'dczu-licznik',
      's (' + (odp.limit_min_s || 30) + '–' + (odp.limit_max_s || 7200) + ')'));
    host.appendChild(rzad('Limit czasu wymiany', limBox));

    host.appendChild(rzad('Domyślny tryb pamięci',
      pigulki(TRYBY.map(t => [t, t]), stan.domyslny_tryb_pamieci,
        v => { stan.domyslny_tryb_pamieci = v; })));

    const wynik = el('div');
    const pasek = el('div', 'dczu-pasek-akcji');
    pasek.style.marginTop = '16px';
    pasek.appendChild(przycisk('Zapisz konfigurację modelu', 'dyskietka',
      async () => {
        wynik.textContent = '';
        let z;
        try { z = await POST('/api/czat-konfig/agenty', stan); }
        catch(_){ z = { ok: false, blad: 'Błąd połączenia.' }; }
        if(z && z.ok){
          komunikat(wynik, 'ok', 'Zapisano do agenty.json'
            + (z.kopia ? ' (kopia zapasowa: ' + z.kopia + ')' : '')
            + '. Zmiany działają od następnej wymiany — bez restartu.');
          if(z.ostrzezenie) komunikat(wynik, '', z.ostrzezenie);
        } else {
          komunikat(wynik, 'blad', (z && z.blad) || 'Zapis nieudany.');
        }
      }, 'glowny'));
    host.appendChild(pasek);
    host.appendChild(wynik);
    host.appendChild(el('div', 'dczu-nota',
      'Wartości obowiązują, gdy rozmowa nie wskazuje własnego modelu/trybu '
      + '(pill w oknie czatu ma pierwszeństwo). Plik: ' + (odp.plik || 'agenty.json')
      + ' — czytany przy każdej wymianie.'));
  }

  // ═══ SEKCJA: Instrukcje ═══════════════════════════════════════════════════
  async function sekcjaInstrukcje(host){
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie…'));
    let odp;
    try { odp = await GET('/api/czat-konfig/instrukcje'); }
    catch(_){ odp = { ok: false }; }
    host.textContent = '';
    if(!odp || !odp.ok){
      komunikat(host, 'blad', 'Nie udało się wczytać listy instrukcji.');
      return;
    }
    if(odp.ostrzezenie_pakietu){
      komunikat(host, '', 'Łączny pakiet instrukcji: ' + bajty(odp.pakiet_b)
        + ' — przekracza zdrowy próg ' + bajty(odp.prog_b)
        + '. Rozważ odchudzenie (koszt i latencja każdej wymiany).');
    } else {
      host.appendChild(el('div', 'dczu-nota', 'Łączny pakiet instrukcji '
        + 'składanych do promptu: ' + bajty(odp.pakiet_b)
        + ' (próg ostrzeżenia: ' + bajty(odp.prog_b) + ').'));
    }
    odp.instrukcje.forEach(i => {
      const k = el('div', 'dczu-karta');
      const g = el('div', 'dczu-karta-glowa');
      g.appendChild(el('div', 'dczu-karta-tytul', i.plik));
      if(i.w_pakiecie) g.appendChild(el('span', 'dczu-badge', 'w pakiecie'));
      else g.appendChild(el('span', 'dczu-badge', 'fallback — nieaktywna'));
      if(!i.istnieje) g.appendChild(el('span', 'dczu-badge', 'brak pliku'));
      const rozp = el('span', 'rozpych'); rozp.style.flex = '1';
      g.appendChild(rozp);
      g.appendChild(el('span', 'dczu-licznik',
        bajty(i.rozmiar_b) + (i.mtime_iso ? ' · ' + czasHr(i.mtime_iso) : '')));
      g.appendChild(przycisk('Edytuj', 'dokument',
        () => edytorInstrukcji(host, i.nazwa)));
      k.appendChild(g);
      host.appendChild(k);
    });
  }
  async function edytorInstrukcji(host, nazwa){
    host.textContent = '';
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie ' + nazwa + '…'));
    let odp;
    try { odp = await GET('/api/czat-konfig/instrukcje/' + encodeURIComponent(nazwa)); }
    catch(_){ odp = { ok: false }; }
    host.textContent = '';
    const pasek = el('div', 'dczu-pasek-akcji');
    pasek.appendChild(przycisk('Wróć do listy', 'wroc', () => sekcjaInstrukcje(host)));
    pasek.appendChild(el('div', 'dczu-karta-tytul', nazwa + '.txt'));
    const rozp = el('span', 'rozpych');
    pasek.appendChild(rozp);
    const licznik = el('span', 'dczu-licznik', '');
    pasek.appendChild(licznik);
    host.appendChild(pasek);
    if(!odp || !odp.ok){
      komunikat(host, 'blad', (odp && odp.blad) || 'Błąd odczytu.');
      return;
    }
    const ta = el('textarea', 'dczu-ta');
    ta.value = odp.tresc || '';
    ta.style.minHeight = '420px';
    function odswiezLicznik(){
      const b = new Blob([ta.value]).size;
      licznik.textContent = ta.value.length + ' znaków · ' + bajty(b);
    }
    ta.addEventListener('input', odswiezLicznik);
    odswiezLicznik();
    host.appendChild(ta);
    const wynik = el('div');
    const dolny = el('div', 'dczu-pasek-akcji');
    dolny.style.marginTop = '12px';
    dolny.appendChild(przycisk('Zapisz (z kopią zapasową)', 'dyskietka',
      async () => {
        if(!confirm('Zapisać „' + nazwa + '.txt"? Dotychczasowa wersja trafi '
          + 'do kopii zapasowych (konfiguracja/_kopie), a nowa treść zacznie '
          + 'obowiązywać od następnej wymiany czatu.')) return;
        wynik.textContent = '';
        let z;
        try {
          z = await POST('/api/czat-konfig/instrukcje/'
            + encodeURIComponent(nazwa), { tresc: ta.value });
        } catch(_){ z = { ok: false, blad: 'Błąd połączenia.' }; }
        if(z && z.ok){
          komunikat(wynik, 'ok', 'Zapisano (' + bajty(z.rozmiar_b) + ')'
            + (z.kopia ? '; kopia zapasowa: _kopie/' + z.kopia : '')
            + '. Pakiet instrukcji: ' + bajty(z.pakiet_b) + '.');
          if(z.ostrzezenie) komunikat(wynik, '', z.ostrzezenie);
        } else {
          komunikat(wynik, 'blad', (z && z.blad) || 'Zapis nieudany.');
        }
      }, 'glowny'));
    host.appendChild(dolny);
    host.appendChild(wynik);
  }

  // ═══ SEKCJA: Uprawnienia i tryby ══════════════════════════════════════════
  async function sekcjaTryby(host){
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie…'));
    let odp;
    try { odp = await GET('/api/czat-konfig/tryby'); }
    catch(_){ odp = { ok: false }; }
    host.textContent = '';
    if(!odp || !odp.ok){
      komunikat(host, 'blad', 'Nie udało się wczytać trybów pamięci.');
      return;
    }
    host.appendChild(el('div', 'dczu-nota',
      'Reguły permissions egzekwowane TWARDO przez claude --settings przy '
      + 'każdej wymianie (fail-closed). Edycja wpływa na żywy system po '
      + 'wdrożeniu — osłabienie list deny wymaga świadomej decyzji.'));
    odp.tryby.forEach(t => {
      const k = el('div', 'dczu-karta');
      const g = el('div', 'dczu-karta-glowa');
      g.appendChild(el('div', 'dczu-karta-tytul', t.tryb));
      if(t.tylko_odczyt) g.appendChild(el('span', 'dczu-badge ro',
        'tylko odczyt — chroni most'));
      if(!t.istnieje) g.appendChild(el('span', 'dczu-badge', 'brak pliku'));
      const rozp = el('span'); rozp.style.flex = '1';
      g.appendChild(rozp);
      g.appendChild(el('span', 'dczu-licznik',
        'allow: ' + t.permissions.allow.length
        + ' · deny: ' + t.permissions.deny.length));
      g.appendChild(przycisk(t.tylko_odczyt ? 'Podgląd' : 'Edytuj',
        t.tylko_odczyt ? 'oko' : 'tarcza', () => edytorTrybu(host, t.tryb)));
      k.appendChild(g);
      host.appendChild(k);
    });
  }
  async function edytorTrybu(host, tryb){
    host.textContent = '';
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie trybu ' + tryb + '…'));
    let odp;
    try { odp = await GET('/api/czat-konfig/tryby/' + encodeURIComponent(tryb)); }
    catch(_){ odp = { ok: false }; }
    host.textContent = '';
    const pasek = el('div', 'dczu-pasek-akcji');
    pasek.appendChild(przycisk('Wróć do listy', 'wroc', () => sekcjaTryby(host)));
    pasek.appendChild(el('div', 'dczu-karta-tytul', tryb + '.settings.json'));
    if(odp && odp.tylko_odczyt)
      pasek.appendChild(el('span', 'dczu-badge ro', 'tylko odczyt'));
    host.appendChild(pasek);
    if(!odp || !odp.ok){
      komunikat(host, 'blad', (odp && odp.blad) || 'Błąd odczytu.');
      return;
    }
    let struktura = null;
    try { struktura = JSON.parse(odp.tresc || '{}'); } catch(_){ struktura = null; }
    if(!struktura || typeof struktura !== 'object') struktura = {};
    if(!struktura.permissions || typeof struktura.permissions !== 'object')
      struktura.permissions = {};
    const denyOryginalne = (odp.permissions.deny || []).slice();
    const stanListy = {
      allow: (odp.permissions.allow || []).slice(),
      deny: (odp.permissions.deny || []).slice(),
    };
    const ro = !!odp.tylko_odczyt;
    let zaawansowany = false;

    const cialoTrybu = el('div');
    host.appendChild(cialoTrybu);
    const wynik = el('div');

    function widokProsty(){
      cialoTrybu.textContent = '';
      ['allow', 'deny'].forEach(klucz => {
        cialoTrybu.appendChild(el('div', 'dczu-sekcja',
          klucz === 'allow' ? 'Allow — narzędzia/ścieżki dozwolone'
            : 'Deny — twarde blokady (nadrzędne)'));
        const kontener = el('div');
        function wierszReguly(wartosc){
          const w = el('div', 'dczu-wiersz-listy');
          const inp = el('input', 'dczu-input');
          inp.type = 'text'; inp.value = wartosc;
          inp.readOnly = ro;
          w.appendChild(inp);
          if(!ro){
            const us = el('button', 'dczu-mini usun');
            us.type = 'button'; us.title = 'Usuń regułę';
            us.appendChild(ik('kosz'));
            us.addEventListener('click', () => w.remove());
            w.appendChild(us);
          }
          return w;
        }
        stanListy[klucz].forEach(v => kontener.appendChild(wierszReguly(v)));
        cialoTrybu.appendChild(kontener);
        if(!ro){
          const dodaj = przycisk('Dodaj regułę', 'plus', () => {
            kontener.appendChild(wierszReguly(''));
          });
          dodaj.style.marginTop = '4px';
          cialoTrybu.appendChild(dodaj);
        }
        kontener.dataset.klucz = klucz;
      });
    }
    function zbierzProsty(){
      const wynikL = { allow: [], deny: [] };
      cialoTrybu.querySelectorAll('div[data-klucz]').forEach(kont => {
        const klucz = kont.dataset.klucz;
        kont.querySelectorAll('input').forEach(inp => {
          const v = inp.value.trim();
          if(v) wynikL[klucz].push(v);
        });
      });
      return wynikL;
    }
    let taSurowy = null;
    function widokZaawansowany(){
      cialoTrybu.textContent = '';
      cialoTrybu.appendChild(el('div', 'dczu-sekcja',
        'Surowy JSON pliku ustawień trybu'));
      taSurowy = el('textarea', 'dczu-ta');
      struktura.permissions.allow = stanListy.allow;
      struktura.permissions.deny = stanListy.deny;
      taSurowy.value = JSON.stringify(struktura, null, 2);
      taSurowy.readOnly = ro;
      cialoTrybu.appendChild(taSurowy);
    }
    const przelPasek = el('div', 'dczu-pasek-akcji');
    przelPasek.appendChild(el('span', 'dczu-licznik', 'tryb zaawansowany (surowy JSON)'));
    przelPasek.appendChild(przelacznik(false, v => {
      if(v){
        const p = zbierzProsty();
        stanListy.allow = p.allow; stanListy.deny = p.deny;
        zaawansowany = true; widokZaawansowany();
      } else {
        // powrót: spróbuj przejąć zmiany z JSON
        try {
          const s = JSON.parse(taSurowy.value);
          if(s && typeof s === 'object'){
            struktura = s;
            const perm = s.permissions || {};
            stanListy.allow = Array.isArray(perm.allow) ? perm.allow.map(String) : [];
            stanListy.deny = Array.isArray(perm.deny) ? perm.deny.map(String) : [];
          }
        } catch(_){
          alert('JSON ma błąd składni — wracam do ostatnich poprawnych list.');
        }
        zaawansowany = false; widokProsty();
      }
    }));
    host.insertBefore(przelPasek, cialoTrybu);
    widokProsty();

    if(!ro){
      const dolny = el('div', 'dczu-pasek-akcji');
      dolny.style.marginTop = '14px';
      dolny.appendChild(przycisk('Zapisz tryb (z kopią zapasową)', 'dyskietka',
        async () => {
          let trescDoZapisu;
          if(zaawansowany){
            try {
              const s = JSON.parse(taSurowy.value);
              trescDoZapisu = JSON.stringify(s, null, 2);
              const perm = (s && s.permissions) || {};
              stanListy.deny = Array.isArray(perm.deny) ? perm.deny.map(String) : [];
            } catch(e){
              wynik.textContent = '';
              komunikat(wynik, 'blad', 'JSON ma błąd składni: ' + e.message);
              return;
            }
          } else {
            const p = zbierzProsty();
            stanListy.allow = p.allow; stanListy.deny = p.deny;
            struktura.permissions.allow = p.allow;
            struktura.permissions.deny = p.deny;
            trescDoZapisu = JSON.stringify(struktura, null, 2);
          }
          const usunieteDeny = denyOryginalne.filter(
            d => stanListy.deny.indexOf(d) < 0);
          if(usunieteDeny.length){
            if(!confirm('UWAGA — osłabiasz twarde blokady trybu „' + tryb
              + '". Usunięte reguły deny:\n\n• ' + usunieteDeny.join('\n• ')
              + '\n\nTe blokady chronią sekrety, konfigurację i pamięć. '
              + 'Kontynuować zapis?')) return;
          }
          if(!confirm('Zapisać tryb „' + tryb + '"? Dotychczasowa wersja '
            + 'trafi do kopii zapasowych; nowe reguły obowiązują od '
            + 'następnej wymiany.')) return;
          wynik.textContent = '';
          let z;
          try {
            z = await POST('/api/czat-konfig/tryby/' + encodeURIComponent(tryb),
              { tresc: trescDoZapisu });
          } catch(_){ z = { ok: false, blad: 'Błąd połączenia.' }; }
          if(z && z.ok){
            komunikat(wynik, 'ok', 'Zapisano tryb „' + tryb + '"'
              + (z.kopia ? '; kopia zapasowa: _kopie/' + z.kopia : '') + '.');
          } else {
            komunikat(wynik, 'blad', (z && z.blad) || 'Zapis nieudany.');
          }
        }, 'glowny'));
      host.appendChild(dolny);
    }
    host.appendChild(wynik);
  }

  // ═══ SEKCJA: Skille i pluginy ═════════════════════════════════════════════
  async function sekcjaSkille(host){
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie…'));
    let odp;
    try { odp = await GET('/api/czat-konfig/skille'); }
    catch(_){ odp = { ok: false }; }
    host.textContent = '';
    if(!odp || !odp.ok){
      komunikat(host, 'blad', 'Nie udało się wczytać listy skilli.');
      return;
    }
    const idR = aktywnaRozmowa();
    const aktywne = new Set(aktywneSkille(idR));

    const pasek = el('div', 'dczu-pasek-akcji');
    const filtr = el('input', 'dczu-input');
    filtr.type = 'search';
    filtr.placeholder = 'filtruj po nazwie/opisie…';
    filtr.style.width = '240px';
    pasek.appendChild(ik('lupa'));
    pasek.appendChild(filtr);
    const rozp = el('span'); rozp.style.flex = '1';
    pasek.appendChild(rozp);
    pasek.appendChild(przycisk('Wgraj skill…', 'plus',
      () => formularzWgrania(host)));
    pasek.appendChild(przycisk('Odśwież', 'odswiez', () => {
      host.textContent = ''; sekcjaSkille(host);
    }));
    host.appendChild(pasek);
    host.appendChild(el('div', 'dczu-nota',
      'Przełącznik „aktywny w rozmowie" dokleja do wysyłanych wiadomości '
      + 'bieżącej rozmowy linię [AKTYWNE SKILLE: …] — wskazówkę dla Harveya, '
      + 'których skilli użyć, gdy adekwatne. Lista trzymana per rozmowa.'));

    const listaHost = el('div');
    host.appendChild(listaHost);
    function rysuj(){
      listaHost.textContent = '';
      const fr = filtr.value.trim().toLowerCase();
      odp.skille.forEach(s => {
        if(fr && (s.nazwa + ' ' + (s.opis || '') + ' ' + s.zrodlo)
          .toLowerCase().indexOf(fr) < 0) return;
        const k = el('div', 'dczu-karta');
        const g = el('div', 'dczu-karta-glowa');
        g.appendChild(el('div', 'dczu-karta-tytul', s.nazwa));
        g.appendChild(el('span', 'dczu-badge', s.zrodlo));
        const rp = el('span'); rp.style.flex = '1';
        g.appendChild(rp);
        g.appendChild(el('span', 'dczu-licznik',
          bajty(s.rozmiar_b) + ' · ' + (s.plikow || 0) + ' pl.'));
        const et = el('span', 'dczu-licznik', 'aktywny w rozmowie');
        g.appendChild(et);
        g.appendChild(przelacznik(aktywne.has(s.nazwa), v => {
          const id2 = aktywnaRozmowa();
          if(!id2){ alert('Brak aktywnej rozmowy czatu.'); return; }
          ustawSkill(id2, s.nazwa, v);
        }));
        if(s.wlasny && s.katalog){
          const us = el('button', 'dczu-mini usun');
          us.type = 'button'; us.title = 'Usuń własny skill (do kosza)';
          us.appendChild(ik('kosz'));
          us.addEventListener('click', async () => {
            if(!confirm('Przenieść skill „' + s.katalog
              + '" do kosza (~/.claude/skills/_kosz)?')) return;
            const z = await POST('/api/czat-konfig/skille/usun',
              { nazwa: s.katalog });
            if(z && z.ok){ host.textContent = ''; sekcjaSkille(host); }
            else alert((z && z.blad) || 'Usunięcie nieudane.');
          });
          g.appendChild(us);
        }
        k.appendChild(g);
        if(s.opis) k.appendChild(el('div', 'dczu-karta-opis', s.opis));
        listaHost.appendChild(k);
      });
      if(!listaHost.children.length)
        listaHost.appendChild(el('div', 'dczu-nota', 'Brak skilli do pokazania.'));
    }
    filtr.addEventListener('input', rysuj);
    rysuj();
  }
  function formularzWgrania(host){
    host.textContent = '';
    const pasek = el('div', 'dczu-pasek-akcji');
    pasek.appendChild(przycisk('Wróć do listy', 'wroc', () => {
      host.textContent = ''; sekcjaSkille(host);
    }));
    pasek.appendChild(el('div', 'dczu-karta-tytul', 'Wgraj skill'));
    host.appendChild(pasek);
    host.appendChild(el('div', 'dczu-nota',
      'Pojedynczy plik .md zostanie zapisany jako SKILL.md nowego skilla. '
      + 'Kilka plików = paczka — wymagany SKILL.md w korzeniu; ścieżki '
      + 'względne zachowywane (limit 5 MB łącznie). Cel: ~/.claude/skills/<nazwa>/.'));
    const nazwaIn = el('input', 'dczu-input');
    nazwaIn.type = 'text';
    nazwaIn.placeholder = 'nazwa-skilla (A-Za-z0-9_-)';
    nazwaIn.style.width = '280px';
    host.appendChild(rzad('Nazwa katalogu skilla', nazwaIn));
    const plikIn = el('input', 'dczu-input');
    plikIn.type = 'file';
    plikIn.multiple = true;
    plikIn.accept = '.md,.txt,.json,.yaml,.yml,.py,.js,.sh,.csv';
    host.appendChild(rzad('Pliki', plikIn));
    const wynik = el('div');
    const dolny = el('div', 'dczu-pasek-akcji');
    dolny.style.marginTop = '12px';
    dolny.appendChild(przycisk('Zainstaluj skill', 'plus', async () => {
      wynik.textContent = '';
      const nazwa = nazwaIn.value.trim();
      if(!/^[A-Za-z0-9_-]{1,64}$/.test(nazwa)){
        komunikat(wynik, 'blad', 'Nazwa: 1–64 znaki [A-Za-z0-9_-].');
        return;
      }
      const pliki = Array.from(plikIn.files || []);
      if(!pliki.length){
        komunikat(wynik, 'blad', 'Wybierz przynajmniej jeden plik.');
        return;
      }
      function doB64(plik){
        return new Promise((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result).split(',')[1] || '');
          r.onerror = rej;
          r.readAsDataURL(plik);
        });
      }
      let cialoZadania;
      try {
        if(pliki.length === 1 && /\.md$/i.test(pliki[0].name)){
          cialoZadania = { nazwa: nazwa,
            content_base64: await doB64(pliki[0]) };
        } else {
          const lista = [];
          for(const p of pliki){
            const wzgl = (p.webkitRelativePath || p.name)
              .split('/').slice(-4).join('/');
            lista.push({ sciezka_wzgledna: wzgl,
              content_base64: await doB64(p) });
          }
          if(!lista.some(x => x.sciezka_wzgledna === 'SKILL.md'
            || /(^|\/)SKILL\.md$/.test(x.sciezka_wzgledna))){
            komunikat(wynik, 'blad', 'Paczka musi zawierać SKILL.md.');
            return;
          }
          // SKILL.md ma trafić do korzenia — przytnij wspólny prefiks
          const zeSkill = lista.filter(x => /(^|\/)SKILL\.md$/.test(x.sciezka_wzgledna))[0];
          const prefiks = zeSkill.sciezka_wzgledna.replace(/SKILL\.md$/, '');
          if(prefiks) lista.forEach(x => {
            if(x.sciezka_wzgledna.indexOf(prefiks) === 0)
              x.sciezka_wzgledna = x.sciezka_wzgledna.slice(prefiks.length);
          });
          cialoZadania = { nazwa: nazwa, pliki: lista };
        }
      } catch(_){
        komunikat(wynik, 'blad', 'Nie udało się odczytać plików.');
        return;
      }
      const z = await POST('/api/czat-konfig/skille/wgraj', cialoZadania);
      if(z && z.ok){
        komunikat(wynik, 'ok', 'Zainstalowano skill „' + z.nazwa + '" ('
          + z.plikow + ' pl., ' + bajty(z.bajty) + ') w ' + z.katalog + '.');
      } else {
        komunikat(wynik, 'blad', (z && z.blad) || 'Instalacja nieudana.');
      }
    }, 'glowny'));
    host.appendChild(dolny);
    host.appendChild(wynik);
  }

  // ═══ SEKCJA: Zapisy modelu ════════════════════════════════════════════════
  async function sekcjaZapisy(host){
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie…'));
    let zapisy, drzewo;
    try {
      [zapisy, drzewo] = await Promise.all([
        GET('/api/czat-konfig/zapisy?limit=200'),
        GET('/api/czat-konfig/pamiec-drzewo'),
      ]);
    } catch(_){ zapisy = drzewo = { ok: false }; }
    host.textContent = '';

    const pasek = el('div', 'dczu-pasek-akcji');
    pasek.appendChild(przycisk('Odśwież', 'odswiez', () => {
      host.textContent = ''; sekcjaZapisy(host);
    }));
    host.appendChild(pasek);

    host.appendChild(el('div', 'dczu-sekcja',
      'Dziennik wymian (pamiec/dziennik.jsonl — pisze backend)'));
    if(zapisy && zapisy.ok && zapisy.wpisy.length){
      const t = el('table', 'dczu-tabela');
      const thead = el('thead');
      const trh = el('tr');
      ['Czas', 'Tryb', 'Sprawa', 'Model', 'Koszt', 'Pliki zmienione przez model']
        .forEach(n => trh.appendChild(el('th', '', n)));
      thead.appendChild(trh); t.appendChild(thead);
      const tb = el('tbody');
      zapisy.wpisy.forEach(w => {
        const tr = el('tr');
        tr.appendChild(el('td', 'dczu-mono', czasHr(w.czas)));
        tr.appendChild(el('td', '', (w.tryb || '—')
          + (w.przerwano ? ' · przerwano' : '')));
        tr.appendChild(el('td', 'dczu-mono', w.sprawa || '—'));
        tr.appendChild(el('td', '', w.model || '—'));
        tr.appendChild(el('td', 'dczu-mono',
          (typeof w.koszt_usd === 'number') ? '$' + w.koszt_usd.toFixed(4) : '—'));
        const td = el('td');
        (w.pliki_pamieci_zmienione || []).forEach(p => {
          const a = el('a', 'dczu-chip', p.split('/').pop());
          a.href = '/api/czat-live/pobierz?p=' + encodeURIComponent(p);
          a.title = p; a.setAttribute('download', '');
          a.style.marginRight = '4px';
          td.appendChild(a);
        });
        if(!td.children.length) td.textContent = '—';
        tr.appendChild(td);
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      host.appendChild(t);
    } else {
      host.appendChild(el('div', 'dczu-nota', 'Brak wpisów dziennika.'));
    }

    host.appendChild(el('div', 'dczu-sekcja',
      'Drzewo pamięci (usunięcie = przeniesienie do pamiec/_kosz)'));
    if(drzewo && drzewo.ok){
      drzewo.korzenie.forEach(k => {
        const karta = el('div', 'dczu-karta');
        const g = el('div', 'dczu-karta-glowa');
        g.appendChild(el('div', 'dczu-karta-tytul', k.korzen + '/'));
        g.appendChild(el('span', 'dczu-badge',
          k.istnieje ? k.pliki.length + ' plików' : 'katalog nie istnieje'));
        karta.appendChild(g);
        if(k.pliki.length){
          const t = el('table', 'dczu-tabela');
          const tb = el('tbody');
          k.pliki.forEach(p => {
            const tr = el('tr');
            const td1 = el('td', 'dczu-mono');
            const a = el('a', 'dczu-chip', p.wzgledna);
            a.href = '/api/czat-live/pobierz?p=' + encodeURIComponent(p.sciezka);
            a.title = p.sciezka; a.setAttribute('download', '');
            td1.appendChild(a);
            tr.appendChild(td1);
            tr.appendChild(el('td', 'dczu-mono', bajty(p.rozmiar_b)));
            tr.appendChild(el('td', 'dczu-mono', czasHr(p.mtime_iso)));
            const td4 = el('td');
            if(p.wzgledna !== 'dziennik.jsonl'){
              const us = el('button', 'dczu-mini usun');
              us.type = 'button'; us.title = 'Do kosza';
              us.appendChild(ik('kosz'));
              us.addEventListener('click', async () => {
                if(!confirm('Przenieść „' + p.wzgledna
                  + '" do kosza pamięci (pamiec/_kosz)?')) return;
                const z = await POST('/api/czat-konfig/pamiec-usun',
                  { sciezka: p.sciezka });
                if(z && z.ok){ host.textContent = ''; sekcjaZapisy(host); }
                else alert((z && z.blad) || 'Przeniesienie nieudane.');
              });
              td4.appendChild(us);
            } else {
              td4.appendChild(el('span', 'dczu-badge', 'chroniony'));
            }
            tr.appendChild(td4);
            tb.appendChild(tr);
          });
          t.appendChild(tb);
          karta.appendChild(t);
        }
        host.appendChild(karta);
      });
    } else {
      host.appendChild(el('div', 'dczu-nota', 'Nie udało się wczytać drzewa.'));
    }
  }

  // ═══ SEKCJA: Historia rozmów ══════════════════════════════════════════════
  async function sekcjaHistoria(host, katalog, fraza){
    host.textContent = '';
    const pasek = el('div', 'dczu-pasek-akcji');
    const wybor = el('select', 'dczu-select');
    const szukaj = el('input', 'dczu-input');
    szukaj.type = 'search';
    szukaj.placeholder = 'szukaj po tytule…';
    szukaj.value = fraza || '';
    szukaj.style.width = '220px';
    pasek.appendChild(wybor);
    pasek.appendChild(ik('lupa'));
    pasek.appendChild(szukaj);
    const rozp = el('span'); rozp.style.flex = '1';
    pasek.appendChild(rozp);
    pasek.appendChild(przycisk('Odśwież', 'odswiez',
      () => sekcjaHistoria(host, wybor.value, szukaj.value)));
    host.appendChild(pasek);
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie sesji…'));

    let url = '/api/czat-konfig/sesje?limit=200';
    if(katalog) url += '&katalog=' + encodeURIComponent(katalog);
    if(fraza) url += '&q=' + encodeURIComponent(fraza);
    let odp;
    try { odp = await GET(url); }
    catch(_){ odp = { ok: false }; }
    host.querySelectorAll('.dczu-nota').forEach(n => n.remove());
    if(!odp || !odp.ok){
      komunikat(host, 'blad', (odp && odp.blad) || 'Błąd listy sesji.');
      return;
    }
    (odp.katalogi || []).forEach(s => {
      const o = el('option', '', s);
      o.value = s;
      if(s === odp.katalog) o.selected = true;
      wybor.appendChild(o);
    });
    wybor.addEventListener('change',
      () => sekcjaHistoria(host, wybor.value, szukaj.value));
    let tmr = null;
    szukaj.addEventListener('input', () => {
      clearTimeout(tmr);
      tmr = setTimeout(() => sekcjaHistoria(host, wybor.value, szukaj.value), 350);
    });

    host.appendChild(el('div', 'dczu-nota',
      'Natywne transkrypty CLI Harveya (' + odp.katalog + ') — jedyne pełne '
      + 'źródło treści rozmów. Usunięcie przenosi plik do _kosz w katalogu '
      + 'projektu (bez trwałej kasacji). Wątki w oknie czatu (localStorage) '
      + 'pozostają nietknięte.'));
    if(!odp.sesje.length){
      host.appendChild(el('div', 'dczu-nota', 'Brak sesji.'));
      return;
    }
    odp.sesje.forEach(s => {
      const k = el('div', 'dczu-karta');
      const g = el('div', 'dczu-karta-glowa');
      g.appendChild(el('div', 'dczu-karta-tytul', s.tytul));
      const rp = el('span'); rp.style.flex = '1';
      g.appendChild(rp);
      g.appendChild(el('span', 'dczu-licznik',
        czasHr(s.ostatnia_aktywnosc) + ' · ' + bajty(s.rozmiar_b)
        + ' · ' + s.liczba_wpisow + ' wpisów'));
      const pod = el('button', 'dczu-mini');
      pod.type = 'button'; pod.title = 'Podgląd transkryptu';
      pod.appendChild(ik('oko'));
      pod.addEventListener('click',
        () => widokTranskryptu(host, s.session_id, odp.katalog, s.tytul));
      g.appendChild(pod);
      const eks = el('a', 'dczu-mini');
      eks.title = 'Eksportuj do .md';
      eks.href = '/api/czat-konfig/eksport/' + encodeURIComponent(s.session_id)
        + '?katalog=' + encodeURIComponent(odp.katalog);
      eks.setAttribute('download', '');
      eks.appendChild(ik('pobierz'));
      g.appendChild(eks);
      const us = el('button', 'dczu-mini usun');
      us.type = 'button'; us.title = 'Przenieś transkrypt do kosza';
      us.appendChild(ik('kosz'));
      us.addEventListener('click', async () => {
        if(!confirm('Przenieść transkrypt „' + s.tytul
          + '" do kosza (projects/' + odp.katalog + '/_kosz)?')) return;
        const z = await POST('/api/czat-konfig/sesje-usun',
          { sid: s.session_id, katalog: odp.katalog });
        if(z && z.ok) sekcjaHistoria(host, wybor.value, szukaj.value);
        else alert((z && z.blad) || 'Przeniesienie nieudane.');
      });
      g.appendChild(us);
      k.appendChild(g);
      k.appendChild(el('div', 'dczu-karta-opis', 'sesja: ' + s.session_id
        + (s.rozpoczeto ? ' · rozpoczęto: ' + czasHr(s.rozpoczeto) : '')));
      host.appendChild(k);
    });
  }
  async function widokTranskryptu(host, sid, katalog, tytul){
    host.textContent = '';
    const pasek = el('div', 'dczu-pasek-akcji');
    pasek.appendChild(przycisk('Wróć do listy', 'wroc',
      () => sekcjaHistoria(host, katalog)));
    pasek.appendChild(el('div', 'dczu-karta-tytul', tytul || sid));
    const rozp = el('span'); rozp.style.flex = '1';
    pasek.appendChild(rozp);
    const et = el('span', 'dczu-licznik', 'pokaż przebieg (narzędzia, myślenie)');
    pasek.appendChild(et);
    let pokazPrzebieg = false;
    pasek.appendChild(przelacznik(false, v => { pokazPrzebieg = v; rysuj(); }));
    const eks = el('a', 'dczu-btn');
    eks.href = '/api/czat-konfig/eksport/' + encodeURIComponent(sid)
      + '?katalog=' + encodeURIComponent(katalog);
    eks.setAttribute('download', '');
    eks.appendChild(ik('pobierz'));
    eks.appendChild(el('span', '', 'Eksport .md'));
    pasek.appendChild(eks);
    host.appendChild(pasek);
    const dymkiHost = el('div', 'dczu-dymki');
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie transkryptu…'));
    let odp;
    try {
      odp = await GET('/api/czat-konfig/transkrypt/' + encodeURIComponent(sid)
        + '?katalog=' + encodeURIComponent(katalog) + '&limit=2000');
    } catch(_){ odp = { ok: false }; }
    host.querySelectorAll('.dczu-nota').forEach(n => n.remove());
    if(!odp || !odp.ok){
      komunikat(host, 'blad', (odp && odp.blad) || 'Błąd transkryptu.');
      return;
    }
    host.appendChild(dymkiHost);
    function rysuj(){
      dymkiHost.textContent = '';
      odp.zdarzenia.forEach(z => {
        if(z.typ === 'text'){
          const op = z.rola === 'operator';
          const d = el('div', 'dczu-dymek ' + (op ? 'op' : 'ai'),
            typeof z.tresc === 'string' ? z.tresc : JSON.stringify(z.tresc));
          dymkiHost.appendChild(d);
          dymkiHost.appendChild(el('div', 'dczu-dymek-meta ' + (op ? 'op' : 'ai'),
            (op ? 'właściciel' : 'Harvey')
            + (z.czas ? ' · ' + czasHr(z.czas) : '')
            + (z.obciete ? ' · (przycięto do podglądu)' : '')));
        } else if(pokazPrzebieg){
          let opis;
          if(z.typ === 'thinking') opis = 'myślenie · ' + z.znakow + ' zn.';
          else if(z.typ === 'tool_use')
            opis = 'narzędzie: ' + ((z.tresc && z.tresc.nazwa) || '?');
          else opis = 'wynik narzędzia · ' + z.znakow + ' zn.'
            + ((z.tresc && z.tresc.blad) ? ' · BŁĄD' : '');
          dymkiHost.appendChild(el('div', 'dczu-przebieg', opis));
        }
      });
      if(odp.od_nastepny)
        dymkiHost.appendChild(el('div', 'dczu-nota',
          'Pokazano pierwsze ' + odp.zdarzenia.length + ' z '
          + odp.liczba_zdarzen_total + ' zdarzeń.'));
    }
    rysuj();
  }

  // ═══ SEKCJA: Logi ═════════════════════════════════════════════════════════
  async function sekcjaLogi(host){
    host.appendChild(el('div', 'dczu-nota', 'Wczytywanie…'));
    let audyt, obs;
    try {
      [audyt, obs] = await Promise.all([
        GET('/api/czat-konfig/audyt?limit=500'),
        GET('/api/czat-konfig/dziennik-obserwatora?limit=200'),
      ]);
    } catch(_){ audyt = obs = { ok: false }; }
    host.textContent = '';
    const pasek = el('div', 'dczu-pasek-akcji');
    pasek.appendChild(przycisk('Odśwież', 'odswiez', () => {
      host.textContent = ''; sekcjaLogi(host);
    }));
    host.appendChild(pasek);

    host.appendChild(el('div', 'dczu-sekcja', 'Audyt aplikacji (_audit.log)'));
    if(audyt && audyt.ok && audyt.wpisy.length){
      const t = el('table', 'dczu-tabela');
      const tb = el('tbody');
      audyt.wpisy.forEach(w => {
        const tr = el('tr');
        tr.appendChild(el('td', 'dczu-mono', czasHr(w.czas)));
        tr.appendChild(el('td', '', w.zdarzenie || ''));
        tr.appendChild(el('td', 'dczu-mono', w.szczegoly || ''));
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      host.appendChild(t);
    } else {
      host.appendChild(el('div', 'dczu-nota',
        (audyt && audyt.ok) ? 'Log audytu jest pusty.'
          : 'Nie udało się wczytać audytu.'));
    }

    host.appendChild(el('div', 'dczu-sekcja', 'Dziennik obserwatora zleceń'));
    if(obs && obs.ok && obs.wpisy.length){
      const t = el('table', 'dczu-tabela');
      const tb = el('tbody');
      obs.wpisy.forEach(w => {
        const tr = el('tr');
        tr.appendChild(el('td', 'dczu-mono', czasHr(w.czas)));
        tr.appendChild(el('td', 'dczu-mono', w.tresc || ''));
        tb.appendChild(tr);
      });
      t.appendChild(tb);
      host.appendChild(t);
    } else {
      host.appendChild(el('div', 'dczu-nota',
        (obs && obs.nota) || 'Brak wpisów dziennika obserwatora.'));
    }
  }

  // ── publiczne API ────────────────────────────────────────────────────────
  window.__DANACO_CZAT_USTAWIENIA__ = {
    otworz: otworz,
    zamknij: zamknij,
    aktywneSkille: aktywneSkille,
  };
  console.debug('[DANACO Harvey ustawienia v1] gotowe — pełny panel konfiguracji');
})();
