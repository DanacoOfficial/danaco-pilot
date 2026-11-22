// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-konfiguracja.js — edytor konfiguracji Danaco Pilota (menu „+" →
 * „Konfiguracja i instrukcje"). Pliki z whitelisty serwera: instrukcja biegu,
 * tożsamość rozmówcy, harness. Zapis atomowy z kopią; zmiany obowiązują od
 * NASTĘPNEJ wiadomości. Szczegóły: 17-decyzje-moduly-pozostale.md §6 „Edytor konfiguracji (eadmin-konfiguracja.js)”.
 */
(function () {
  'use strict';

  /* P1-13: wspolna kontrola odpowiedzi HTTP. 401 albo przekierowanie na /login
     daje komunikat o wygaslej sesji zamiast bledu parsera. Rozwiazywane przy
     kazdym wywolaniu, bo modul bywa ladowany przed eadmin.js. Szczegoly: 17-decyzje-moduly-pozostale.md §6 „Edytor konfiguracji (eadmin-konfiguracja.js)”. */
  function odpJSON(r) {
    var f = window.EA && window.EA.odpowiedzJSON;
    return f ? f(r) : r.json();
  }
  var modal = null;
  var pliki = [];
  var aktywny = 0;
  var brudne = {};      // nazwa → treść edytowana (niezapisana)

  function zamknij() {
    var doPorzucenia = Object.keys(brudne).length;
    if (doPorzucenia && !window.confirm('Masz niezapisane zmiany w '
        + doPorzucenia + ' pliku(-ach). Zamknąć bez zapisu?')) return;
    if (modal) { modal.remove(); modal = null; }
    brudne = {};
  }

  function ludzkiCzas(mtime) {
    if (!mtime) return '—';
    try { return new Date(mtime * 1000).toLocaleString('pl-PL'); }
    catch (e) { return String(mtime); }
  }

  function otworz() {
    if (modal) { modal.remove(); modal = null; }
    fetch('/api/eadmin/konfiguracja', { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        var mapaEtykiet = {
          'instrukcja-eadmin.txt': 'Instrukcja systemowa',
          'instrukcja-kontraktowa-eadmin.txt': 'Instrukcja kontraktowa',
          'tozsamosc-rozmowcy.txt': 'Tożsamość rozmówcy'
        };
        var teksty = [], ekspert = [];
        (d.pliki || []).forEach(function (pl) {
          if (mapaEtykiet[pl.nazwa]) {
            pl.etykieta = mapaEtykiet[pl.nazwa];
            teksty.push(pl);
          } else {
            pl.etykieta = '{ } ' + pl.nazwa + ' (ekspert)';
            ekspert.push(pl);
          }
        });
        var agenci = (d.agenci || []).map(function (a) {
          return { nazwa: 'agenci/' + a.nazwa,
                   etykieta: a.nazwa.replace(/\.md$/, ''),
                   opis: 'Subagent — wypełnij pola; plik definicji składany jest automatycznie.',
                   istnieje: true, rozmiar: a.rozmiar, mtime: a.mtime,
                   tresc: a.tresc, agent: true, agentForm: true };
        });
        pliki = [{ nazwa: 'Panel sterowania', etykieta: 'Panel sterowania', panel: true,
          opis: 'Klikane sterowanie harnessem biegu — przełączniki, sygnatura, '
            + 'reguły narzędzi, budżety, reguły trybu Auto i hooki.' }]
          .concat(teksty)
          .concat([{ nazwa: 'konektory-form', etykieta: 'Konektory', konektoryForm: true,
            opis: 'Serwery MCP Danaco Pilota — dodawaj wiersze; plik mcp-eadmin.json '
              + 'składany jest automatycznie.' }])
          .concat(agenci)
          .concat(ekspert);
        aktywny = 0;
        brudne = {};
        zbuduj(d.katalog);
      })
      .catch(function (e) {
        window.alert('Nie udało się wczytać konfiguracji: ' + String(e.message || e));
      });
  }

  function zbuduj(katalog) {
    modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;z-index:var(--dp-z-scrim,300);background:rgba(20,22,30,.45);'
      + 'display:flex;align-items:center;justify-content:center';
    modal.addEventListener('click', function (e) { if (e.target === modal) zamknij(); });
    var okno = document.createElement('div');
    okno.style.cssText = 'width:min(980px,96vw);height:min(700px,92vh);background:var(--card,#FFFFFF);'
      + 'border-radius:var(--dp-r-karta);box-shadow:0 18px 60px rgba(0,0,0,.35);display:flex;flex-direction:column;'
      + 'overflow:hidden;color:var(--text,#1A1A24)';
    modal.appendChild(okno);

    var naglowek = document.createElement('div');
    naglowek.style.cssText = 'display:flex;align-items:center;gap:10px;padding:12px 16px;'
      + 'border-bottom:1px solid var(--border-subtle,#EDEDEB)';
    naglowek.innerHTML = '<b style="font-size:var(--dp-fs-base)">Konfiguracja Danaco Pilota</b>'
      + '<span style="font-size:var(--dp-fs-2xs);color:var(--text-4,#9A9AA2)">' + katalog + ' · kopia do _backups przy każdym zapisie '
      + '· zmiany obowiązują od następnej wiadomości</span>';
    var x = document.createElement('button');
    x.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5 17.5 17.5"/><path d="M17.5 6.5 6.5 17.5"/></svg>';
    x.style.cssText = 'margin-left:auto;border:none;background:none;cursor:pointer;font-size:var(--dp-fs-md);color:var(--text-3,#6E6E7A)';
    x.addEventListener('click', zamknij);
    naglowek.appendChild(x);
    okno.appendChild(naglowek);

    var karty = document.createElement('div');
    karty.style.cssText = 'display:flex;gap:2px;padding:8px 12px 0;border-bottom:1px solid var(--border-subtle,#EDEDEB)';
    okno.appendChild(karty);

    var opis = document.createElement('div');
    opis.style.cssText = 'padding:8px 16px 4px;font-size:var(--dp-fs-2xs);color:var(--text-4,#9A9AA2)';
    okno.appendChild(opis);

    var edytor = document.createElement('textarea');
    edytor.spellcheck = false;
    edytor.style.cssText = 'flex:1;margin:6px 16px;padding:12px;border:1px solid var(--border,#E8E6E2);'
      + 'border-radius:var(--dp-r-kontrolka);font-family:var(--ff-m);font-size:var(--dp-fs-xs);line-height:var(--dp-lh-bazowa);'
      + 'resize:none;background:var(--surface,#F3F3F1);color:inherit;white-space:pre;overflow:auto';
    okno.appendChild(edytor);
    var formularz = document.createElement('div');
    formularz.style.cssText = 'flex:1;margin:6px 16px;padding:2px 6px;overflow:auto;display:none';
    okno.appendChild(formularz);

    var stopka = document.createElement('div');
    stopka.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 16px;'
      + 'border-top:1px solid var(--border-subtle,#EDEDEB)';
    var stan = document.createElement('span');
    stan.style.cssText = 'flex:1;font-size:var(--dp-fs-2xs);color:var(--text-4,#9A9AA2)';
    var nowyAgentBtn = document.createElement('button');
    nowyAgentBtn.className = 'ea-btn ghost';
    nowyAgentBtn.textContent = '+ Nowy subagent';
    nowyAgentBtn.addEventListener('click', function () {
      var nazwa = window.prompt('Nazwa subagenta ([A-Za-z0-9_-], bez .md):');
      if (!nazwa) return;
      nazwa = nazwa.trim();
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(nazwa)) {
        window.alert('Zła nazwa — dozwolone litery, cyfry, _ i -.');
        return;
      }
      var plik = 'agenci/' + nazwa + '.md';
      if (pliki.some(function (p) { return p.nazwa === plik; })) {
        window.alert('Taki subagent już istnieje.'); return;
      }
      pliki.push({ nazwa: plik, agent: true, agentForm: true, istnieje: false,
        rozmiar: 0, mtime: null,
        etykieta: nazwa,
        opis: 'Subagent — wypełnij pola; plik definicji składany jest automatycznie.',
        tresc: '---\nname: ' + nazwa + '\ndescription: \n---\n\n' });
      aktywny = pliki.length - 1;
      pokaz();
    });
    var usunBtn = document.createElement('button');
    usunBtn.className = 'ea-btn ghost';
    usunBtn.textContent = 'Usuń subagenta';
    usunBtn.style.color = 'var(--dp-blad-fg,#B23A34)';
    usunBtn.addEventListener('click', function () {
      var p2 = biezacy();
      if (!p2 || !p2.agent) return;
      if (!window.confirm('Usunąć subagenta ' + p2.nazwa + '? Plik zostanie skasowany.')) return;
      fetch('/api/eadmin/konfiguracja', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plik: p2.nazwa, usun: true })
      }).then(odpJSON)
        .then(function (d) {
          if (!d.ok) throw new Error(d.blad || 'błąd');
          delete brudne[p2.nazwa];
          pliki = pliki.filter(function (x) { return x.nazwa !== p2.nazwa; });
          aktywny = 0;
          pokaz();
        })
        .catch(function (e) { window.alert('Usunięcie nie powiodło się: ' + String(e.message || e)); });
    });
    var zapiszBtn = document.createElement('button');
    zapiszBtn.className = 'ea-btn';
    zapiszBtn.textContent = 'Zapisz plik';
    stopka.appendChild(stan);
    stopka.appendChild(nowyAgentBtn);
    stopka.appendChild(usunBtn);
    stopka.appendChild(zapiszBtn);
    okno.appendChild(stopka);

    function biezacy() { return pliki[aktywny]; }

    function odswiezKarty() {
      karty.innerHTML = '';
      pliki.forEach(function (p, i) {
        var k = document.createElement('button');
        k.type = 'button';
        var akt = i === aktywny;
        k.style.cssText = 'border:1px solid var(--border,#E8E6E2);border-bottom:none;cursor:pointer;'
          + 'padding:7px 14px;border-radius:var(--dp-r-kontrolka) var(--dp-r-kontrolka) 0 0;font-size:var(--dp-fs-xs);'
          + (akt ? 'background:var(--gold-ghost,#F7F5F0);font-weight:var(--dp-waga-mocna);color:var(--gold-dark,#8A7A58)'
                 : 'background:transparent;color:var(--text-3,#6E6E7A)');
        k.textContent = (p.etykieta || p.nazwa)
          + (brudne[p.nazwa] !== undefined ? ' •' : '');
        k.addEventListener('click', function () {
          zapamietajEdycje();
          aktywny = i;
          pokaz();
        });
        karty.appendChild(k);
      });
    }

    function zapamietajEdycje() {
      var p = biezacy();
      if (!p || p.panel || p.agentForm || p.konektoryForm) return;
      var w = edytor.value;
      var oryginal = p.tresc || '';
      if (w !== oryginal) brudne[p.nazwa] = w;
      else delete brudne[p.nazwa];
    }

    function pokaz() {
      var p = biezacy();
      if (!p) return;
      usunBtn.style.display = p.agent ? '' : 'none';
      opis.textContent = p.opis || '';
      if (p.panel || p.agentForm || p.konektoryForm) {
        edytor.style.display = 'none';
        formularz.style.display = 'block';
        if (p.panel) zbudujPanel();
        else if (p.agentForm) zbudujFormAgenta(p);
        else zbudujFormKonektorow(p);
        stan.textContent = p.istnieje === false
          ? 'nowy — zapis utworzy definicję'
          : 'zmiany obowiązują od następnej wiadomości każdej karty';
      } else {
        formularz.style.display = 'none';
        edytor.style.display = '';
        edytor.value = (brudne[p.nazwa] !== undefined) ? brudne[p.nazwa] : (p.tresc || '');
        stan.textContent = (p.istnieje
          ? 'rozmiar: ' + p.rozmiar + ' B · ostatnia zmiana: ' + ludzkiCzas(p.mtime)
          : 'plik jeszcze nie istnieje — zapis go utworzy');
      }
      odswiezKarty();
    }

    /* FORMULARZ SUBAGENTA: pola zamiast frontmattera .md */
    var fa = null;
    var NARZEDZIA_AGENTA = ['Read', 'Grep', 'Glob', 'Bash', 'Write', 'Edit',
                            'WebSearch', 'WebFetch', 'Agent'];
    function parsujAgenta(tresc) {
      var wynik = { name: '', description: '', tools: '', model: '', prompt: '' };
      var m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(tresc || '');
      if (!m) { wynik.prompt = (tresc || '').trim(); return wynik; }
      m[1].split('\n').forEach(function (l) {
        var mm = /^([A-Za-z_]+)\s*:\s*(.*)$/.exec(l.trim());
        if (mm && wynik.hasOwnProperty(mm[1])) wynik[mm[1]] = mm[2].trim();
      });
      wynik.prompt = m[2].replace(/^\n+/, '');
      return wynik;
    }
    function zbudujFormAgenta(p) {
      formularz.innerHTML = '';
      var a = parsujAgenta((brudne[p.nazwa] !== undefined) ? brudne[p.nazwa] : p.tresc);
      fa = { plik: p };
      sekcja('Subagent: ' + p.nazwa.replace('agenci/', '').replace(/\.md$/, ''));
      fa.opis = wiersz('Kiedy go używać (description)', poleTekst(a.description, '520px'),
        'po tym opisie model główny decyduje, kiedy delegować zadanie temu agentowi');
      var modele = ['', 'fable', 'claude-opus-5', 'opus', 'sonnet', 'haiku'];
      var sel = document.createElement('select');
      sel.style.cssText = 'font-size:var(--dp-fs-xs);padding:4px';
      modele.forEach(function (mo) {
        var o = document.createElement('option');
        o.value = mo; o.textContent = mo || 'dziedziczy po sesji';
        if (mo === a.model) o.selected = true;
        sel.appendChild(o);
      });
      fa.model = wiersz('Model agenta', sel, '');
      sekcja('Narzędzia agenta (nic nie zaznaczone = wszystkie)');
      var wybrane = a.tools ? a.tools.split(',').map(function (x) { return x.trim(); }) : [];
      fa.narzedzia = [];
      var siatka = document.createElement('div');
      siatka.style.cssText = 'display:flex;flex-wrap:wrap;gap:2px 16px';
      NARZEDZIA_AGENTA.forEach(function (n) {
        var w = document.createElement('label');
        w.style.cssText = 'display:flex;align-items:center;gap:6px;font-size:var(--dp-fs-xs);'
          + 'cursor:pointer;width:150px;padding:2px 0';
        var c = chk(wybrane.indexOf(n) >= 0);
        w.appendChild(c);
        w.appendChild(document.createTextNode(n));
        siatka.appendChild(w);
        fa.narzedzia.push([n, c]);
      });
      formularz.appendChild(siatka);
      sekcja('Prompt agenta (zwykły tekst — wklej albo napisz)');
      fa.prompt = poleObszar(a.prompt, '220px');
    }
    function zlozAgenta() {
      var linie = ['---', 'name: ' + fa.plik.nazwa.replace('agenci/', '').replace(/\.md$/, ''),
                   'description: ' + fa.opis.value.trim()];
      var wyb = fa.narzedzia.filter(function (x) { return x[1].checked; })
        .map(function (x) { return x[0]; });
      if (wyb.length) linie.push('tools: ' + wyb.join(', '));
      if (fa.model.value) linie.push('model: ' + fa.model.value);
      linie.push('---', '', fa.prompt.value.trim(), '');
      return linie.join('\n');
    }

    /* FORMULARZ KONEKTORÓW: wiersze zamiast mcp-eadmin.json */
    var fk = null;
    function mcpPlik() {
      for (var i = 0; i < pliki.length; i++)
        if (pliki[i].nazwa === 'mcp-eadmin.json') return pliki[i];
      return null;
    }
    function zbudujFormKonektorow() {
      formularz.innerHTML = '';
      fk = { wiersze: [], zablokowane: [] };
      var mp = mcpPlik();
      var obiekt = {};
      try { obiekt = JSON.parse((mp && mp.tresc) || '{}') || {}; }
      catch (e) {
        var o1 = document.createElement('div');
        o1.style.cssText = 'padding:12px;color:var(--dp-blad-fg,#B23A34);font-size:var(--dp-fs-xs)';
        o1.textContent = 'Plik mcp-eadmin.json jest uszkodzony — napraw go w zakładce eksperckiej.';
        formularz.appendChild(o1);
        fk = null;
        return;
      }
      var serwery = obiekt.mcpServers || {};
      sekcja('Konektory (serwery MCP) — dostępne potem per sesja w chipie Konektory');
      Object.keys(serwery).forEach(function (nazwa) {
        var d2 = serwery[nazwa] || {};
        var typ = d2.type === 'sse' ? 'sse' : (d2.url || d2.type === 'http' ? 'http'
          : (d2.command ? 'stdio' : ''));
        var proste = typ && Object.keys(d2).every(function (k2) {
          return ['type', 'url', 'command', 'args', 'headers'].indexOf(k2) >= 0;
        });
        if (!proste) { fk.zablokowane.push(nazwa); return; }
        fk.wiersze.push({ nazwa: nazwa, typ: typ,
          adres: typ === 'stdio'
            ? (d2.command + (d2.args && d2.args.length ? ' ' + d2.args.join(' ') : ''))
            : (d2.url || ''),
          naglowki: Object.keys(d2.headers || {}).map(function (k3) {
            return k3 + ': ' + d2.headers[k3];
          }).join('\n') });
      });
      var lista = document.createElement('div');
      formularz.appendChild(lista);
      function rysuj() {
        lista.innerHTML = '';
        if (!fk.wiersze.length) {
          var n2 = document.createElement('div');
          n2.style.cssText = 'font-size:var(--dp-fs-2xs);color:var(--dp-tekst-pomoc,#5A667E);padding:4px 2px';
          n2.textContent = 'Brak konektorów — dodaj pierwszy poniżej.';
          lista.appendChild(n2);
        }
        fk.wiersze.forEach(function (w, i5) {
          var box = document.createElement('div');
          box.style.cssText = 'border:1px solid var(--border,#ddd);border-radius:var(--dp-r-kontrolka);'
            + 'padding:8px 10px;margin:6px 0';
          var g = document.createElement('div');
          g.style.cssText = 'display:flex;gap:6px;align-items:center';
          var nz = poleTekst(w.nazwa, '150px'); nz.placeholder = 'nazwa';
          nz.addEventListener('input', function () { w.nazwa = nz.value; });
          var st2 = document.createElement('select');
          st2.style.cssText = 'font-size:var(--dp-fs-xs);padding:4px';
          [['http', 'HTTP'], ['sse', 'SSE'], ['stdio', 'polecenie (stdio)']].forEach(function (tt) {
            var o = document.createElement('option');
            o.value = tt[0]; o.textContent = tt[1];
            if (tt[0] === w.typ) o.selected = true;
            st2.appendChild(o);
          });
          st2.addEventListener('change', function () { w.typ = st2.value; });
          var ad = poleTekst(w.adres, '100%'); ad.style.flex = '1';
          ad.placeholder = 'adres https://… albo polecenie uruchamiające serwer';
          ad.addEventListener('input', function () { w.adres = ad.value; });
          var us = document.createElement('button');
          us.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5 17.5 17.5"/><path d="M17.5 6.5 6.5 17.5"/></svg>'; us.title = 'Usuń konektor';
          us.style.cssText = 'border:none;background:none;cursor:pointer;color:var(--dp-blad-fg,#B23A34)';
          us.addEventListener('click', function () { fk.wiersze.splice(i5, 1); rysuj(); });
          g.appendChild(nz); g.appendChild(st2); g.appendChild(ad); g.appendChild(us);
          box.appendChild(g);
          if (w.typ !== 'stdio') {
            var hl = document.createElement('div');
            hl.style.cssText = 'font-size:var(--dp-fs-2xs);color:var(--dp-tekst-pomoc,#5A667E);margin-top:5px';
            hl.textContent = 'Nagłówki HTTP (opcjonalnie, „Klucz: Wartość", po jednym na linię):';
            box.appendChild(hl);
            var ng = document.createElement('textarea');
            ng.value = w.naglowki || ''; ng.spellcheck = false;
            ng.style.cssText = 'width:100%;height:34px;font-family:var(--ff-m);'
              + 'font-size:var(--dp-fs-2xs);padding:4px 7px;border:1px solid var(--border,#ddd);'
              + 'border-radius:var(--dp-r-mikro);background:transparent;color:inherit;resize:vertical';
            ng.addEventListener('input', function () { w.naglowki = ng.value; });
            box.appendChild(ng);
          }
          lista.appendChild(box);
        });
        var dod = document.createElement('button');
        dod.className = 'ea-btn maly ghost';
        dod.textContent = '+ dodaj konektor';
        dod.addEventListener('click', function () {
          fk.wiersze.push({ nazwa: '', typ: 'http', adres: '', naglowki: '' });
          rysuj();
        });
        lista.appendChild(dod);
        if (fk.zablokowane.length) {
          var n3 = document.createElement('div');
          n3.style.cssText = 'font-size:var(--dp-fs-2xs);color:var(--dp-ostrz-fg,#8A6212);padding:4px 2px';
          n3.textContent = 'Konektory o strukturze zaawansowanej (edycja w zakładce eksperckiej): '
            + fk.zablokowane.join(', ') + ' — zapis formularza ich nie zmienia.';
          lista.appendChild(n3);
        }
      }
      rysuj();
    }
    function zlozKonektory() {
      var mp = mcpPlik();
      var obiekt = {};
      try { obiekt = JSON.parse((mp && mp.tresc) || '{}') || {}; } catch (e) { obiekt = {}; }
      var stare = obiekt.mcpServers || {};
      var nowe = {};
      fk.zablokowane.forEach(function (n5) { if (stare[n5]) nowe[n5] = stare[n5]; });
      fk.wiersze.forEach(function (w) {
        var nazwa = (w.nazwa || '').trim();
        if (!nazwa || !(w.adres || '').trim()) return;
        if (w.typ === 'stdio') {
          var czesci = w.adres.trim().split(/\s+/);
          nowe[nazwa] = { command: czesci[0], args: czesci.slice(1) };
        } else {
          nowe[nazwa] = { type: w.typ, url: w.adres.trim() };
          var naglowki = {};
          (w.naglowki || '').split('\n').forEach(function (l) {
            var mm = /^([^:]+):\s*(.*)$/.exec(l.trim());
            if (mm) naglowki[mm[1].trim()] = mm[2];
          });
          if (Object.keys(naglowki).length) nowe[nazwa].headers = naglowki;
        }
      });
      obiekt.mcpServers = nowe;
      return JSON.stringify(obiekt, null, 2) + '\n';
    }

    /* PANEL STEROWANIA: formularz nad harness-eadmin.json */
    var pf = null;                 // referencje pól formularza
    function harnessPlik() {
      for (var i = 0; i < pliki.length; i++)
        if (pliki[i].nazwa === 'harness-eadmin.json') return pliki[i];
      return null;
    }
    function harnessObiekt() {
      var hp = harnessPlik();
      try { var o = JSON.parse((hp && hp.tresc) || '{}'); return (o && typeof o === 'object') ? o : {}; }
      catch (e) { return null; }   // null = uszkodzony plik
    }
    function sekcja(tytul) {
      var d = document.createElement('div');
      d.style.cssText = 'margin:10px 0 4px;font-size:var(--dp-fs-2xs);font-weight:var(--dp-waga-mocna);'
        + 'text-transform:uppercase;letter-spacing:.06em;color:var(--gold-dark,#8A7A58)';
      d.textContent = tytul;
      formularz.appendChild(d);
      return d;
    }
    function wiersz(etykieta, kontrolka, opisTxt) {
      var w = document.createElement('label');
      w.style.cssText = 'display:flex;align-items:center;gap:9px;padding:4px 2px;font-size:var(--dp-fs-xs);cursor:pointer';
      w.appendChild(kontrolka);
      var t = document.createElement('span');
      t.innerHTML = '<b style="font-weight:var(--dp-waga-srednia)"></b><small style="display:block;color:var(--dp-tekst-pomoc,#5A667E);font-size:var(--dp-fs-2xs)"></small>';
      t.querySelector('b').textContent = etykieta;
      t.querySelector('small').textContent = opisTxt || '';
      w.appendChild(t);
      formularz.appendChild(w);
      return kontrolka;
    }
    function chk(zaznaczone) {
      var c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!zaznaczone; return c;
    }
    function poleTekst(wartosc, szer) {
      var i2 = document.createElement('input');
      i2.type = 'text'; i2.value = wartosc || ''; i2.spellcheck = false;
      i2.style.cssText = 'width:' + (szer || '260px') + ';font-size:var(--dp-fs-xs);padding:4px 8px;'
        + 'border:1px solid var(--border,#ddd);border-radius:var(--dp-r-mikro);background:transparent;color:inherit';
      return i2;
    }
    function poleObszar(wartosc, wys) {
      var t = document.createElement('textarea');
      t.value = wartosc || ''; t.spellcheck = false;
      t.style.cssText = 'width:100%;height:' + (wys || '64px') + ';font-family:var(--ff-m);'
        + 'font-size:var(--dp-fs-2xs);padding:6px 8px;border:1px solid var(--border,#ddd);border-radius:var(--dp-r-mikro);'
        + 'background:transparent;color:inherit;resize:vertical';
      formularz.appendChild(t);
      return t;
    }
    var ZDARZENIA_HOOK = ['PreToolUse', 'PostToolUse', 'UserPromptSubmit', 'Stop', 'SessionStart'];
    function zbudujPanel() {
      formularz.innerHTML = '';
      pf = { envDodatkowe: [], hooki: [] };
      var h = harnessObiekt();
      if (h === null) {
        var ostrz = document.createElement('div');
        ostrz.style.cssText = 'padding:12px;color:var(--dp-blad-fg,#B23A34);font-size:var(--dp-fs-xs)';
        ostrz.textContent = 'Plik harness-eadmin.json jest uszkodzony (niepoprawny JSON) — '
          + 'napraw go w zakładce pliku; do tego czasu biegi działają BEZ harnessu.';
        formularz.appendChild(ostrz);
        return;
      }
      var env = h.env || {};
      var ust = h.settings || {};
      pf._oryginal = h;

      sekcja('Przełączniki harnessu');
      pf.pelneSchematy = wiersz('Wszystkie narzędzia z pełnym schematem od startu',
        chk(String(env.ENABLE_TOOL_SEARCH) === 'false'),
        'wyłącza odraczanie narzędzi (ENABLE_TOOL_SEARCH=false)');
      pf.skilleWbudowane = wiersz('Ładuj skille wbudowane Anthropic',
        chk(String(env.CLAUDE_CODE_DISABLE_BUNDLED_SKILLS) !== '1'),
        'wyłączone = w kontekście są wyłącznie skille Danaco');
      pf.autoPamiec = wiersz('Auto-pamięć harnessu Claude',
        chk(String(env.CLAUDE_CODE_DISABLE_AUTO_MEMORY) !== '1'),
        'wyłączone = jedyną pamięcią jest pamiec-eadmin');
      pf.instrGit = wiersz('Wbudowane instrukcje git i stopka Claude',
        chk(String(env.CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS) !== '1'
          && ust.includeGitInstructions !== false),
        'wyłączone = commity podpisuje wyłącznie sygnatura Danaco');

      sekcja('Sygnatura (attribution)');
      var att = ust.attribution || {};
      pf.podpisCommit = wiersz('Stopka commitów', poleTekst(att.commit || '', '420px'),
        'pusta = bez stopki');
      pf.linkSesji = wiersz('Dołączaj link sesji claude.ai', chk(att.sessionUrl === true), '');

      sekcja('Reguły narzędzi (jedna reguła na linię)');
      var lbl1 = document.createElement('div');
      lbl1.style.cssText = 'font-size:var(--dp-fs-2xs);color:var(--dp-tekst-pomoc,#5A667E);padding:2px 2px';
      lbl1.textContent = 'Zawsze dozwolone (allow):';
      formularz.appendChild(lbl1);
      pf.allow = poleObszar((h.allow || []).join('\n'), '48px');
      var lbl2 = lbl1.cloneNode(); lbl2.textContent = 'Zawsze zakazane (deny):';
      formularz.appendChild(lbl2);
      pf.deny = poleObszar((h.deny || []).join('\n'), '40px');

      sekcja('Budżety i model zapasowy');
      var argi = (h.argumenty_cli || []).slice();
      function wyjmij(flaga) {
        var i3 = argi.indexOf(flaga);
        if (i3 >= 0 && i3 + 1 < argi.length) { var v = argi[i3 + 1]; argi.splice(i3, 2); return v; }
        return '';
      }
      pf.maxTury = wiersz('Limit tur biegu (--max-turns)', poleTekst(wyjmij('--max-turns'), '90px'),
        'puste = bez limitu');
      pf.maxBudzet = wiersz('Budżet USD biegu (--max-budget-usd)', poleTekst(wyjmij('--max-budget-usd'), '90px'),
        'twardy limit kosztu jednego biegu; puste = bez limitu');
      pf.zapasowy = wiersz('Model zapasowy (--fallback-model)', poleTekst(wyjmij('--fallback-model'), '200px'),
        'np. sonnet,haiku — przełączenie przy przeciążeniu modelu');
      var lbl3 = lbl1.cloneNode(); lbl3.textContent = 'Pozostałe flagi CLI (jedna na linię):';
      formularz.appendChild(lbl3);
      pf.flagi = poleObszar(argi.join('\n'), '36px');

      sekcja('Reguły trybu Auto (klasyfikator zgód — proza, jedna reguła na linię)');
      var am = ust.autoMode || {};
      function bezDom(l) { return (l || []).filter(function (x) { return x !== '$defaults'; }).join('\n'); }
      pf.autoDziedzicz = wiersz('Dziedzicz reguły wbudowane ($defaults)',
        chk(!ust.autoMode || (am.allow || ['$defaults']).indexOf('$defaults') >= 0
          || (am.soft_deny || ['$defaults']).indexOf('$defaults') >= 0), '');
      var lblA = lbl1.cloneNode(); lblA.textContent = 'Zawsze pozwalaj (allow):';
      formularz.appendChild(lblA);
      pf.autoAllow = poleObszar(bezDom(am.allow), '36px');
      var lblB = lbl1.cloneNode(); lblB.textContent = 'Odmawiaj miękko (soft_deny — model może doprecyzować):';
      formularz.appendChild(lblB);
      pf.autoSoft = poleObszar(bezDom(am.soft_deny), '36px');
      var lblC = lbl1.cloneNode(); lblC.textContent = 'Odmawiaj twardo (hard_deny):';
      formularz.appendChild(lblC);
      pf.autoHard = poleObszar(bezDom(am.hard_deny), '36px');

      sekcja('Hooki cyklu życia (deterministyczne reakcje harnessu)');
      pf.hookiZablokowane = false;
      var proste = [];
      try {
        Object.keys(ust.hooks || {}).forEach(function (ev) {
          (ust.hooks[ev] || []).forEach(function (g) {
            (g.hooks || []).forEach(function (hk) {
              if ((hk.type === 'command' && typeof hk.command === 'string')
                  || (hk.type === 'prompt' && typeof hk.prompt === 'string')) {
                proste.push({ ev: ev, matcher: g.matcher || '', typ: hk.type,
                              tresc: hk.command || hk.prompt });
              } else { pf.hookiZablokowane = true; }
            });
          });
        });
      } catch (e) { pf.hookiZablokowane = true; }
      var hookiEl = document.createElement('div');
      formularz.appendChild(hookiEl);
      function rysujHooki() {
        hookiEl.innerHTML = '';
        pf.hooki.forEach(function (hk, i4) {
          var w2 = document.createElement('div');
          w2.style.cssText = 'display:flex;gap:5px;align-items:center;padding:3px 0';
          var selEv = document.createElement('select');
          selEv.style.cssText = 'font-size:var(--dp-fs-2xs);padding:3px';
          ZDARZENIA_HOOK.forEach(function (z) {
            var o = document.createElement('option'); o.value = z; o.textContent = z;
            if (z === hk.ev) o.selected = true; selEv.appendChild(o);
          });
          selEv.addEventListener('change', function () { hk.ev = selEv.value; });
          var mat = poleTekst(hk.matcher, '110px'); mat.placeholder = 'matcher (np. Bash)';
          mat.addEventListener('input', function () { hk.matcher = mat.value; });
          var selT = document.createElement('select');
          selT.style.cssText = 'font-size:var(--dp-fs-2xs);padding:3px';
          ['command', 'prompt'].forEach(function (z) {
            var o = document.createElement('option'); o.value = z; o.textContent = z;
            if (z === hk.typ) o.selected = true; selT.appendChild(o);
          });
          selT.addEventListener('change', function () { hk.typ = selT.value; });
          var tr = poleTekst(hk.tresc, '100%'); tr.style.flex = '1';
          tr.placeholder = 'polecenie powłoki albo prompt oceniający';
          tr.addEventListener('input', function () { hk.tresc = tr.value; });
          var us = document.createElement('button');
          us.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5 17.5 17.5"/><path d="M17.5 6.5 6.5 17.5"/></svg>'; us.title = 'Usuń hook';
          us.style.cssText = 'border:none;background:none;cursor:pointer;color:var(--dp-blad-fg,#B23A34)';
          us.addEventListener('click', function () { pf.hooki.splice(i4, 1); rysujHooki(); });
          w2.appendChild(selEv); w2.appendChild(mat); w2.appendChild(selT);
          w2.appendChild(tr); w2.appendChild(us);
          hookiEl.appendChild(w2);
        });
        var dod = document.createElement('button');
        dod.className = 'ea-btn maly ghost';
        dod.textContent = '+ dodaj hook';
        dod.addEventListener('click', function () {
          pf.hooki.push({ ev: 'PreToolUse', matcher: '', typ: 'command', tresc: '' });
          rysujHooki();
        });
        hookiEl.appendChild(dod);
      }
      if (pf.hookiZablokowane) {
        var n4 = document.createElement('div');
        n4.style.cssText = 'font-size:var(--dp-fs-2xs);color:var(--dp-ostrz-fg,#8A6212);padding:2px';
        n4.textContent = 'Hooki mają strukturę zaawansowaną — edytuj je w zakładce harness-eadmin.json.';
        formularz.appendChild(n4);
      } else {
        pf.hooki = proste;
        rysujHooki();
      }
    }
    function zlozHarness() {
      var h = JSON.parse(JSON.stringify(pf._oryginal || {}));
      h.env = h.env || {};
      function ustawEnv(k, wylaczyc) {
        if (wylaczyc) h.env[k] = '1'; else delete h.env[k];
      }
      if (pf.pelneSchematy.checked) h.env.ENABLE_TOOL_SEARCH = 'false';
      else delete h.env.ENABLE_TOOL_SEARCH;
      ustawEnv('CLAUDE_CODE_DISABLE_BUNDLED_SKILLS', !pf.skilleWbudowane.checked);
      ustawEnv('CLAUDE_CODE_DISABLE_AUTO_MEMORY', !pf.autoPamiec.checked);
      ustawEnv('CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS', !pf.instrGit.checked);
      h.settings = h.settings || {};
      h.settings.includeGitInstructions = !!pf.instrGit.checked;
      h.settings.attribution = { commit: pf.podpisCommit.value, pr: '',
                                 sessionUrl: !!pf.linkSesji.checked };
      function linie(t) {
        return t.value.split('\n').map(function (x) { return x.trim(); })
          .filter(function (x) { return !!x; });
      }
      h.allow = linie(pf.allow);
      h.deny = linie(pf.deny);
      var argi = [];
      if (pf.maxTury.value.trim()) argi.push('--max-turns', pf.maxTury.value.trim());
      if (pf.maxBudzet.value.trim()) argi.push('--max-budget-usd', pf.maxBudzet.value.trim());
      if (pf.zapasowy.value.trim()) argi.push('--fallback-model', pf.zapasowy.value.trim());
      h.argumenty_cli = argi.concat(linie(pf.flagi));
      var am = {};
      function zDom(t) {
        var l = linie(t);
        if (pf.autoDziedzicz.checked) l.unshift('$defaults');
        return l;
      }
      if (linie(pf.autoAllow).length || linie(pf.autoSoft).length || linie(pf.autoHard).length) {
        am = { allow: zDom(pf.autoAllow), soft_deny: zDom(pf.autoSoft), hard_deny: zDom(pf.autoHard) };
        h.settings.autoMode = am;
      } else {
        delete h.settings.autoMode;
      }
      if (!pf.hookiZablokowane) {
        var hooks = {};
        pf.hooki.forEach(function (hk) {
          if (!hk.tresc.trim()) return;
          hooks[hk.ev] = hooks[hk.ev] || [];
          var wpisH = { type: hk.typ };
          wpisH[hk.typ === 'command' ? 'command' : 'prompt'] = hk.tresc;
          hooks[hk.ev].push({ matcher: hk.matcher, hooks: [wpisH] });
        });
        if (Object.keys(hooks).length) h.settings.hooks = hooks;
        else delete h.settings.hooks;
      }
      return h;
    }

    edytor.addEventListener('input', function () {
      zapamietajEdycje();
      odswiezKarty();
    });

    zapiszBtn.addEventListener('click', function () {
      var p = biezacy();
      if (!p) return;
      if (p.agentForm) {
        var trescA = zlozAgenta();
        zapiszBtn.disabled = true; zapiszBtn.textContent = 'Zapisywanie…';
        fetch('/api/eadmin/konfiguracja', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plik: p.nazwa, tresc: trescA })
        }).then(odpJSON)
          .then(function (d) {
            if (!d.ok) throw new Error(d.blad || 'błąd zapisu');
            p.tresc = trescA; p.istnieje = true;
            delete brudne[p.nazwa];
            stan.textContent = 'Zapisano subagenta — obowiązuje od następnej wiadomości.';
            odswiezKarty();
          })
          .catch(function (e) { window.alert('Zapis nie powiódł się: ' + String(e.message || e)); })
          .then(function () { zapiszBtn.disabled = false; zapiszBtn.textContent = 'Zapisz plik'; });
        return;
      }
      if (p.konektoryForm) {
        if (!fk) { window.alert('Napraw najpierw plik mcp-eadmin.json w zakładce eksperckiej.'); return; }
        var trescK = zlozKonektory();
        zapiszBtn.disabled = true; zapiszBtn.textContent = 'Zapisywanie…';
        fetch('/api/eadmin/konfiguracja', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plik: 'mcp-eadmin.json', tresc: trescK })
        }).then(odpJSON)
          .then(function (d) {
            if (!d.ok) throw new Error(d.blad || 'błąd zapisu');
            var mp = mcpPlik();
            if (mp) { mp.tresc = trescK; mp.istnieje = true; mp.rozmiar = d.rozmiar; }
            stan.textContent = 'Zapisano konektory (' + d.rozmiar + ' B) — obowiązują od następnej wiadomości.';
          })
          .catch(function (e) { window.alert('Zapis nie powiódł się: ' + String(e.message || e)); })
          .then(function () { zapiszBtn.disabled = false; zapiszBtn.textContent = 'Zapisz plik'; });
        return;
      }
      if (p.panel) {
        var hZ;
        try { hZ = zlozHarness(); }
        catch (e) { window.alert('Nie można złożyć harnessu: ' + String(e.message || e)); return; }
        var trescH = JSON.stringify(hZ, null, 2) + '\n';
        zapiszBtn.disabled = true; zapiszBtn.textContent = 'Zapisywanie…';
        fetch('/api/eadmin/konfiguracja', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plik: 'harness-eadmin.json', tresc: trescH })
        }).then(odpJSON)
          .then(function (d) {
            if (!d.ok) throw new Error(d.blad || 'błąd zapisu');
            var hp = harnessPlik();
            if (hp) { hp.tresc = trescH; hp.istnieje = true; hp.rozmiar = d.rozmiar; }
            stan.textContent = 'Zapisano harness (' + d.rozmiar + ' B'
              + (d.kopia ? ' · kopia: ' + d.kopia : '') + ') — obowiązuje od następnej wiadomości.';
          })
          .catch(function (e) { window.alert('Zapis nie powiódł się: ' + String(e.message || e)); })
          .then(function () { zapiszBtn.disabled = false; zapiszBtn.textContent = 'Zapisz plik'; });
        return;
      }
      zapamietajEdycje();
      var tresc = edytor.value;
      if (p.nazwa.slice(-5) === '.json') {
        try {
          var obj = JSON.parse(tresc || '{}');
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('oczekiwano obiektu JSON');
        } catch (e) {
          window.alert('Niepoprawny JSON — popraw przed zapisem:\n' + String(e.message || e));
          return;
        }
      }
      zapiszBtn.disabled = true;
      zapiszBtn.textContent = 'Zapisywanie…';
      fetch('/api/eadmin/konfiguracja', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plik: p.nazwa, tresc: tresc })
      }).then(odpJSON)
        .then(function (d) {
          if (!d.ok) throw new Error(d.blad || 'błąd zapisu');
          p.tresc = tresc;
          p.istnieje = true;
          p.rozmiar = d.rozmiar;
          p.mtime = Math.floor(Date.now() / 1000);
          delete brudne[p.nazwa];
          stan.textContent = 'Zapisano (' + d.rozmiar + ' B'
            + (d.kopia ? ' · kopia: ' + d.kopia : '') + ') — obowiązuje od następnej wiadomości.';
          odswiezKarty();
        })
        .catch(function (e) {
          window.alert('Zapis nie powiódł się: ' + String(e.message || e));
        })
        .then(function () {
          zapiszBtn.disabled = false;
          zapiszBtn.textContent = 'Zapisz plik';
        });
    });

    document.addEventListener('keydown', function esc(e) {
      if (!modal) { document.removeEventListener('keydown', esc); return; }
      if (e.key === 'Escape') zamknij();
    });

    pokaz();
    document.body.appendChild(modal);
  }

  window.EAKonfiguracja = { otworz: otworz };
})();
