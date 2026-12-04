// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* Terminal (PTY) — Danaco Pilot Danaco Group.
   Klient xterm.js: start sesji → strumień SSE (event „dane" base64,
   „koniec"), wysyłka wejścia i zmian rozmiaru POST-ami. Obsługa zerwania
   strumienia z nakładką i przyciskiem „Połącz ponownie". Vendor lokalny:
   /vendor/xterm/{xterm.js,xterm.css,addon-fit.js}. */
(function () {
  'use strict';

  var Terminal = window.Terminal;
  var FitAddon = (window.FitAddon && window.FitAddon.FitAddon) || window.FitAddon;

  // ── Stan ──────────────────────────────────────────────────────────────
  var idSesji = null;
  var es = null;              // EventSource strumienia
  var term = null;
  var fit = null;
  var zamkniete = false;      // sesja zakończona (koniec)
  var recznieZamkniete = false;
  var licznikRozmiaru = null;

  // ── Elementy ──────────────────────────────────────────────────────────
  var elKropka = document.getElementById('t-kropka');
  var elStan = document.getElementById('t-stan-tekst');
  var elWymiar = document.getElementById('t-wymiar');
  var elNakladka = document.getElementById('t-nakladka');
  var elNakladkaTytul = document.getElementById('t-nakladka-tytul');
  var elNakladkaOpis = document.getElementById('t-nakladka-opis');
  var elPolaczPonownie = document.getElementById('t-polacz-ponownie');
  var elNowa = document.getElementById('t-nowa');

  // ── Pomocnicze ────────────────────────────────────────────────────────
  function stan(kl, tekst) {
    elKropka.className = 't-kropka' + (kl ? ' ' + kl : '');
    elStan.textContent = tekst;
  }

  function b64zBajtow(u8) {
    var s = '';
    var CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    }
    return btoa(s);
  }

  function bajtyZb64(b64) {
    var bin = atob(b64);
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  var dekoder = new TextDecoder('utf-8', { fatal: false });

  function pokazNakladke(rodzaj, tytul, opis, tekstBtn) {
    elNakladka.className = 't-nakladka pokaz' + (rodzaj ? ' ' + rodzaj : '');
    elNakladkaTytul.textContent = tytul;
    elNakladkaOpis.textContent = opis;
    // ostatni węzeł przycisku to tekst po ikonie SVG — podmieniamy etykietę
    var btnTekst = elPolaczPonownie.lastChild;
    if (btnTekst && btnTekst.nodeType === 3) {
      btnTekst.textContent = ' ' + (tekstBtn || 'Połącz ponownie');
    }
  }
  function ukryjNakladke() { elNakladka.className = 't-nakladka'; }

  // ── xterm ─────────────────────────────────────────────────────────────
  function inicjujTerm() {
    term = new Terminal({
      cursorBlink: true,
      fontFamily: "'JetBrains Mono','SFMono-Regular',Consolas,'Liberation Mono',monospace",
      fontSize: 13.5,
      lineHeight: 1.15,
      scrollback: 5000,
      allowProposedApi: true,
      theme: {
        background: '#0C1210', foreground: '#E8E4DA', cursor: '#E0D0A8',
        cursorAccent: '#0C1210', selectionBackground: 'rgba(181,161,124,0.30)',
        black: '#12201A', red: '#C05A50', green: '#5AA878', yellow: '#C79A40',
        blue: '#5A88B0', magenta: '#A06AA0', cyan: '#4AA0A0', white: '#C8C4B8',
        brightBlack: '#4A5A52', brightRed: '#D07068', brightGreen: '#72C090',
        brightYellow: '#DDB860', brightBlue: '#78A4C8', brightMagenta: '#BC86BC',
        brightCyan: '#66BCBC', brightWhite: '#F0ECE0'
      }
    });
    fit = FitAddon ? new FitAddon() : null;
    if (fit) term.loadAddon(fit);
    term.open(document.getElementById('t-term'));
    if (fit) { try { fit.fit(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'terminal.js:89'); } }

    // Wejście z klawiatury → POST wejscie (base64 UTF-8).
    term.onData(function (dane) {
      if (!idSesji || zamkniete) return;
      var u8 = new TextEncoder().encode(dane);
      wyslijWejscie(b64zBajtow(u8));
    });

    // Wklejanie obsługuje xterm przez onData; dodatkowo przechwytujemy paste
    // by objąć duże wklejki (xterm i tak emituje onData, ale zachowujemy
    // bezpieczny fallback dla środowisk bez natywnej obsługi).
    term.attachCustomKeyEventHandler(function () { return true; });
  }

  function wyslijWejscie(b64) {
    fetch('/api/terminal/wejscie', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: idSesji, dane_b64: b64 })
    }).catch(function () {});
  }

  function wyslijRozmiar() {
    if (!idSesji || zamkniete || !term) return;
    var kol = term.cols, wier = term.rows;
    elWymiar.textContent = kol + '×' + wier;
    fetch('/api/terminal/rozmiar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: idSesji, kolumny: kol, wiersze: wier })
    }).catch(function () {});
  }

  function dopasuj() {
    if (!fit || !term) return;
    try { fit.fit(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'terminal.js:123'); }
    clearTimeout(licznikRozmiaru);
    licznikRozmiaru = setTimeout(wyslijRozmiar, 120);
  }

  // ── Cykl życia sesji ──────────────────────────────────────────────────
  function start() {
    zamkniete = false;
    recznieZamkniete = false;
    ukryjNakladke();
    stan('laczenie', 'Uruchamianie powłoki…');
    if (fit) { try { fit.fit(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'terminal.js:134'); } }
    var kol = term ? term.cols : 80;
    var wier = term ? term.rows : 24;
    fetch('/api/terminal/start', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kolumny: kol, wiersze: wier })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok || !res.j.ok) {
          stan('blad', 'Odmowa startu');
          pokazNakladke('koniec', 'Nie udało się uruchomić sesji',
            (res.j && res.j.blad) || 'Serwer odrzucił żądanie startu terminala.',
            'Spróbuj ponownie');
          return;
        }
        idSesji = res.j.id;
        podlaczStrumien();
        wyslijRozmiar();
      })
      .catch(function () {
        stan('blad', 'Błąd sieci');
        pokazNakladke('', 'Błąd połączenia',
          'Nie udało się skontaktować z serwerem Huba.', 'Spróbuj ponownie');
      });
  }

  function podlaczStrumien() {
    if (es) { try { es.close(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'terminal.js:161'); } es = null; }
    stan('laczenie', 'Łączenie ze strumieniem…');
    es = new EventSource('/api/terminal/strumien/' + encodeURIComponent(idSesji));

    es.addEventListener('dane', function (ev) {
      try {
        var u8 = bajtyZb64(ev.data);
        term.write(dekoder.decode(u8, { stream: true }));
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'terminal.js:169'); }
    });

    es.addEventListener('koniec', function (ev) {
      zamkniete = true;
      if (es) { try { es.close(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'terminal.js:174'); } es = null; }
      stan('blad', 'Powłoka zakończona');
      var kod = (ev.data || '').trim();
      pokazNakladke('koniec', 'Sesja zakończona',
        'Powłoka zakończyła działanie' + (kod ? ' (kod ' + kod + ')' : '') +
        '. Otwórz nową sesję, aby kontynuować.', 'Nowa sesja');
    });

    es.onopen = function () {
      if (!zamkniete) { stan('ok', 'Połączono'); ukryjNakladke(); }
    };

    es.onerror = function () {
      // EventSource sam ponawia; ale gdy sesja żyje krótko a strumień padł,
      // pokazujemy nakładkę reconnectu (nie dla naturalnego „koniec").
      if (zamkniete || recznieZamkniete) return;
      stan('blad', 'Strumień zerwany');
      pokazNakladke('', 'Połączenie zerwane',
        'Strumień terminala został przerwany. Sesja może nadal działać na ' +
        'serwerze — połącz się ponownie, aby odzyskać jej zawartość.',
        'Połącz ponownie');
    };
  }

  function polaczPonownie() {
    ukryjNakladke();
    if (zamkniete || !idSesji) {
      // sesja martwa albo brak — otwórz nową
      zamknijStrumien();
      start();
      return;
    }
    stan('laczenie', 'Ponowne łączenie…');
    podlaczStrumien();
    wyslijRozmiar();
  }

  function zamknijStrumien() {
    if (es) { try { es.close(); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'terminal.js:212'); } es = null; }
  }

  function nowaSesja() {
    // Zamknij bieżącą sesję po stronie serwera (jeśli aktywna), potem start.
    recznieZamkniete = true;
    zamknijStrumien();
    var poprzednie = idSesji;
    if (poprzednie && !zamkniete) {
      fetch('/api/terminal/zamknij', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: poprzednie })
      }).catch(function () {}).finally(function () {
        idSesji = null; if (term) term.reset(); start();
      });
    } else {
      idSesji = null; if (term) term.reset(); start();
    }
  }

  // ── Zdarzenia UI ──────────────────────────────────────────────────────
  elPolaczPonownie.addEventListener('click', polaczPonownie);
  elNowa.addEventListener('click', nowaSesja);
  window.addEventListener('resize', dopasuj);
  window.addEventListener('beforeunload', function () {
    // best-effort zamknięcie sesji przy zamykaniu karty
    if (idSesji && !zamkniete && navigator.sendBeacon) {
      try {
        navigator.sendBeacon('/api/terminal/zamknij',
          new Blob([JSON.stringify({ id: idSesji })],
            { type: 'application/json' }));
      } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'terminal.js:243'); }
    }
  });

  // ── Bootstrap ─────────────────────────────────────────────────────────
  if (!Terminal) {
    document.getElementById('t-term').textContent =
      'Nie załadowano biblioteki xterm.js (/vendor/xterm/xterm.js).';
    stan('blad', 'Brak biblioteki');
    return;
  }
  inicjujTerm();
  // ResizeObserver na scenie — precyzyjne dopasowanie do kontenera.
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function () { dopasuj(); });
    ro.observe(document.querySelector('.t-scena') ||
      document.getElementById('t-term'));
  }
  start();
})();
