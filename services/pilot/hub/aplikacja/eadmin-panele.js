// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-panele.js — panele nagłówka Danaco Pilota: menu ustawień, dziennik
   czynności i licznik zużycia liczony lokalnie z dziennika. Współpraca
   z eadmin.js przez DANACO_EADMIN_DOMYSLNE i EADMIN_HOOK. Szczegóły: 17-decyzje-moduly-pozostale.md §8 „Panele nagłówka (eadmin-panele.js)”. */
(function () {
  'use strict';

  /* P1-13: wspolna kontrola odpowiedzi HTTP. 401 albo przekierowanie na /login
     daje komunikat o wygaslej sesji zamiast bledu parsera. Rozwiazywane przy
     kazdym wywolaniu, bo modul bywa ladowany przed eadmin.js. Szczegoly: 17-decyzje-moduly-pozostale.md §8 „Panele nagłówka (eadmin-panele.js)”. */
  function odpJSON(r) {
    var f = window.EA && window.EA.odpowiedzJSON;
    return f ? f(r) : r.json();
  }

  var API = {
    ustawienia: '/api/eadmin/ustawienia',
    dziennik: '/api/eadmin/dziennik',
    zuzycie: '/api/eadmin/zuzycie',
    subskrypcje: '/api/eadmin/subskrypcje'
  };
  var el = function (id) { return document.getElementById(id); };
  /* Kanon wstawiania wartości: zrodlo/wartosci-html.js przez wspólny wynik
     budowy. Ta definicja zamieniała tylko `& < >`, więc cudzysłów w danych
     wychodził z atrybutu w cudzysłowie. Zapas na wypadek, gdyby część wspólna
     nie zdążyła się wykonać, zachowuje dawne zachowanie. */
  function esc(t) {
    if (typeof window.__danacoWTekscie === 'function') return window.__danacoWTekscie(t);
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  // E1: most do wspólnego zestawu ikon (window.eaIkona z eadmin.js).
  function ik(nazwa, rozmiar) { return window.eaIkona ? window.eaIkona(nazwa, rozmiar) : ''; }
  function usd(v) { return v == null ? '—' : '$' + Number(v).toFixed(4); }
  function skrotKat(k) {
    k = String(k || '—');
    return k.length > 42 ? '…' + k.slice(-41) : k;
  }

  /* F2: USTAWIENIA */
  var META = null;   // metadane z GET (modele, korzenie, zakresy)

  function zastosujCzcionke(px) {
    px = Number(px) || 13;
    var st = el('ea-font-dyn');
    if (!st) {
      st = document.createElement('style');
      st.id = 'ea-font-dyn';
      document.head.appendChild(st);
    }
    st.textContent = '.ea-tresc,.ea-wpis-operatora{font-size:' + px + 'px}';
  }

  function rozglosDomyslne(u) {
    // udostępnij eadmin.js domyślne nowych rozmów + zastosuj do pustej rozmowy
    window.DANACO_EADMIN_DOMYSLNE = u;
    try {
      if (window.EADMIN_HOOK && window.EADMIN_HOOK.zastosujDomyslne) {
        window.EADMIN_HOOK.zastosujDomyslne(u);
      }
    } catch (e) { /* eadmin.js zadaptuje się przy najbliższej nowej rozmowie */ }
  }

  function wypelnijPopover(u) {
    if (el('ea-ust-model')) el('ea-ust-model').value = u.model_domyslny || '';
    var upr = u.uprawnienia || {};
    if (el('ea-ust-zapis')) el('ea-ust-zapis').checked = !!upr.zapis;
    if (el('ea-ust-powloka')) el('ea-ust-powloka').checked = !!upr.powloka;
    if (el('ea-ust-ssh')) el('ea-ust-ssh').checked = !!upr.serwery_ssh;
    if (el('ea-ust-katalog')) el('ea-ust-katalog').value = u.katalog_startowy || '';
    if (el('ea-ust-czcionka')) {
      el('ea-ust-czcionka').value = u.rozmiar_czcionki || 13;
      if (el('ea-ust-czcionka-val')) el('ea-ust-czcionka-val').textContent = (u.rozmiar_czcionki || 13) + ' px';
    }
    if (el('ea-ust-limit')) el('ea-ust-limit').value = u.limit_czasu_s || 600;
    // model globalny w nagłówku dziedziczy domyślny (jeśli operator nie wybrał)
    var selModel = el('ea-model');
    if (selModel && !selModel.value && u.model_domyslny) selModel.value = u.model_domyslny;
  }

  function wczytajUstawienia() {
    fetch(API.ustawienia, { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        META = d;
        var u = d.ustawienia || {};
        wypelnijPopover(u);
        zastosujCzcionke(u.rozmiar_czcionki);
        rozglosDomyslne(u);
      })
      .catch(function () { /* ustawienia opcjonalne — UI działa bez nich */ });
  }

  function zapiszUstawienia() {
    var st = el('ea-ust-status');
    var cialo = {
      model_domyslny: el('ea-ust-model') ? el('ea-ust-model').value : '',
      uprawnienia: {
        zapis: !!(el('ea-ust-zapis') && el('ea-ust-zapis').checked),
        powloka: !!(el('ea-ust-powloka') && el('ea-ust-powloka').checked),
        serwery_ssh: !!(el('ea-ust-ssh') && el('ea-ust-ssh').checked)
      },
      katalog_startowy: el('ea-ust-katalog') ? (el('ea-ust-katalog').value || '').trim() : '',
      rozmiar_czcionki: el('ea-ust-czcionka') ? Number(el('ea-ust-czcionka').value) : 13,
      limit_czasu_s: el('ea-ust-limit') ? Number(el('ea-ust-limit').value) : 600
    };
    if (st) { st.textContent = 'Zapisywanie…'; st.className = 'ea-ust-status'; }
    fetch(API.ustawienia, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cialo)
    }).then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd zapisu');
        var u = d.ustawienia;
        zastosujCzcionke(u.rozmiar_czcionki);
        rozglosDomyslne(u);
        wypelnijPopover(u);
        if (st) { st.innerHTML = ik('ptaszek', 12) + ' Zapisano — nowe rozmowy dziedziczą te ustawienia'; st.className = 'ea-ust-status ok'; }
      })
      .catch(function (e) {
        if (st) { st.innerHTML = ik('krzyzyk', 12) + ' ' + esc(e.message || e); st.className = 'ea-ust-status blad'; }
      });
  }

  /* SUBSKRYPCJA (per kanał, wybór po e-mailu) */
  var SUB_KANALY = { eadmin: 'ea-sub-eadmin', harvey: 'ea-sub-harvey' };

  function opcjeProfili(profile, aktywnyId) {
    // profile niezalogowane pomijamy — przełącznik i tak je odrzuca,
    // a puste katalogi konfiguracji tylko zaśmiecały listę
    profile = (profile || []).filter(function (p) {
      return p.zalogowany || p.id === aktywnyId;
    });
    return (profile || []).map(function (p) {
      var zal = !!p.zalogowany;
      var etykieta = p.email ? esc(p.email) : '(bez adresu)';
      if (!zal) etykieta += ' (niezalogowana)';
      return '<option value="' + esc(p.id) + '"'
        + (zal ? '' : ' disabled')
        + (String(p.id) === String(aktywnyId) ? ' selected' : '')
        + '>' + etykieta + '</option>';
    }).join('');
  }

  function wypelnijSubskrypcje(d) {
    var profile = d.profile || [];
    var aktywne = d.aktywne || {};
    Object.keys(SUB_KANALY).forEach(function (kanal) {
      var sel = el(SUB_KANALY[kanal]);
      if (sel) { sel.innerHTML = opcjeProfili(profile, aktywne[kanal]); sel.disabled = false; }
    });
  }

  /* `blad` opcjonalny: gdy niesie znacznik `.ea` (wygasła sesja Huba albo
     odpowiedź nie-JSON z odpJSON), pokazujemy JEGO treść zamiast generycznego
     "wymaga restartu" — to dwie różne awarie i dwie różne reakcje Operatora. */
  function subNiedostepne(blad) {
    var st = el('ea-sub-status');
    var kom = (blad && blad.ea && blad.message) || 'subskrypcje niedostępne — wymaga restartu';
    if (st) { st.textContent = kom; st.className = 'ea-ust-status blad'; }
    Object.keys(SUB_KANALY).forEach(function (kanal) {
      var sel = el(SUB_KANALY[kanal]);
      if (sel && !sel.options.length) {
        sel.innerHTML = '<option value="" disabled selected>— niedostępne —</option>';
        sel.disabled = true;
      }
    });
  }

  function wczytajSubskrypcje() {
    fetch(API.subskrypcje, { cache: 'no-store' })
      .then(function (r) {
        // 401 przepuszczamy do odpJSON, żeby dał komunikat o sesji, a nie 'http 401'.
        if (!r.ok && r.status !== 401) throw new Error('http ' + r.status);
        return odpJSON(r);
      })
      .then(function (d) {
        if (!d || !d.ok) throw new Error((d && d.blad) || 'błąd');
        wypelnijSubskrypcje(d);
        var st = el('ea-sub-status');
        if (st) { st.textContent = ''; st.className = 'ea-ust-status'; }
      })
      .catch(function (e) { subNiedostepne(e); });
  }

  function przelaczSubskrypcje(kanal, idProfilu) {
    var st = el('ea-sub-status');
    if (st) { st.textContent = 'Przełączanie…'; st.className = 'ea-ust-status'; }
    fetch(API.subskrypcje, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kanal: kanal, id_profilu: idProfilu })
    }).then(function (r) {
      if (!r.ok && r.status !== 401) throw new Error('http ' + r.status);
      return odpJSON(r);
    }).then(function (d) {
      if (!d || !d.ok) throw new Error((d && d.blad) || 'błąd');
      var aktywne = d.aktywne || {};
      Object.keys(SUB_KANALY).forEach(function (k) {
        var sel = el(SUB_KANALY[k]);
        if (sel && aktywne[k] != null) sel.value = aktywne[k];
      });
      if (st) { st.innerHTML = ik('ptaszek', 12) + ' przełączono'; st.className = 'ea-ust-status ok'; }
    }).catch(function (e) {
      var kom = (e && e.ea && e.message) || 'subskrypcje niedostępne — wymaga restartu';
      if (st) { st.textContent = kom; st.className = 'ea-ust-status blad'; }
      wczytajSubskrypcje();
    });
  }

  function przelaczPopover(id, poza) {
    var p = el(id);
    if (!p) return;
    var otw = p.classList.toggle('otwarty');
    // zamknij drugi popover
    if (otw && poza) { var q = el(poza); if (q) q.classList.remove('otwarty'); }
  }

  /* F3: DZIENNIK */
  function znaczekUpr(wl, txt) {
    return '<span class="ea-dz-upr' + (wl ? ' wl' : '') + '">' + txt + '</span>';
  }

  function renderujDziennik(wpisy) {
    var cel = el('ea-dziennik-tresc');
    if (!cel) return;
    if (!wpisy || !wpisy.length) {
      cel.innerHTML = '<div class="ea-dz-pusto">Dziennik jest pusty — nie zarejestrowano jeszcze żadnego biegu.</div>';
      return;
    }
    var wiersze = wpisy.map(function (w) {
      var u = w.uprawnienia || {};
      var zm = w.zmienione_pliki || [];
      var czas = String(w.czas || '').replace('T', ' ');
      var upr = znaczekUpr(u.zapis, 'RW') + znaczekUpr(u.powloka, 'Bash') + znaczekUpr(u.serwery_ssh, 'SSH');
      var koszt = (w.koszt_usd != null ? w.koszt_usd : w.koszt);
      var zmTxt = zm.length
        ? '<span class="ea-dz-zm" title="' + esc(zm.join('\n')) + '">' + zm.length + ' plik(ów)</span>'
        : '<span class="ea-dz-none">—</span>';
      return '<tr>'
        + '<td class="ea-dz-czas">' + esc(czas) + '</td>'
        + '<td class="ea-dz-kat" title="' + esc(w.katalog || '') + '"><code>' + esc(skrotKat(w.katalog)) + '</code></td>'
        + '<td class="ea-dz-upry">' + upr + '</td>'
        + '<td>' + esc(w.model || '—') + '</td>'
        + '<td class="ea-dz-num">' + (koszt != null ? usd(koszt) : '—') + '</td>'
        + '<td class="ea-dz-num">' + (w.tury != null ? esc(w.tury) : '—') + '</td>'
        + '<td>' + (w.przerwano ? '<span class="ea-dz-przerw" title="przerwano">' + ik('stop', 13) + '</span>' : '<span class="ea-dz-none">—</span>') + '</td>'
        + '<td>' + zmTxt + '</td>'
        + '</tr>';
    }).join('');
    cel.innerHTML = '<table class="ea-dz-tabela"><thead><tr>'
      + '<th>Czas</th><th>Katalog roboczy</th><th>Uprawnienia</th><th>Model</th>'
      + '<th>Koszt</th><th>Tury</th><th>Przerw.</th><th>Zmienione pliki</th>'
      + '</tr></thead><tbody>' + wiersze + '</tbody></table>';
  }

  function wczytajDziennik() {
    var cel = el('ea-dziennik-tresc');
    if (cel) cel.innerHTML = '<div class="ea-dz-pusto">Wczytywanie…</div>';
    fetch(API.dziennik, { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        renderujDziennik(d.wpisy || []);
      })
      .catch(function (e) {
        if (cel) cel.innerHTML = '<div class="ea-dz-pusto blad">Błąd wczytywania dziennika: ' + esc(e.message || e) + '</div>';
      });
  }

  function otworzDziennik() {
    var m = el('ea-dziennik-modal');
    if (m) m.classList.add('otwarty');
    wczytajDziennik();
  }
  function zamknijDziennik() {
    var m = el('ea-dziennik-modal');
    if (m) m.classList.remove('otwarty');
  }

  /* F4: ZUŻYCIE */
  function blokZuzycia(tyt, w) {
    w = w || {};
    return '<div class="ea-zz-blok"><div class="ea-zz-tyt">' + esc(tyt) + '</div>'
      + '<div class="ea-zz-koszt">' + usd(w.koszt_usd) + '</div>'
      + '<div class="ea-zz-meta">' + (w.biegi || 0) + ' bieg(ów) · ' + (w.tury || 0) + ' tur'
      + (w.przerwane ? ' · ' + w.przerwane + ' przerw.' : '') + '</div></div>';
  }

  function renderujZuzycie(d) {
    var badge = el('ea-uzycie');
    if (badge) {
      var dzis = d.dzis || {};
      badge.innerHTML = '<span class="ea-uz-ik">' + ik('licznik', 13) + '</span>' + usd(dzis.koszt_usd)
        + ' <span class="ea-uz-lab">dziś</span>';
      badge.title = 'Zużycie liczone lokalnie z dziennika Danaco Pilota — kliknij po szczegóły';
    }
    var cel = el('ea-zuzycie-tresc');
    if (cel) {
      cel.innerHTML =
        '<div class="ea-zz-siatka">'
        + blokZuzycia('Dziś', d.dzis) + blokZuzycia('Ten tydzień', d.tydzien)
        + blokZuzycia('Ten miesiąc', d.miesiac) + blokZuzycia('Okno 5 h (orient.)', d.okno_5h)
        + '</div>'
        + '<div class="ea-zz-tempo">Średni koszt biegu dziś: <b>' + usd((d.tempo || {}).sredni_koszt_biegu_dzis)
        + '</b> · biegów łącznie w dzienniku: <b>' + (d.lacznie_biegow || 0) + '</b></div>'
        + '<div class="ea-zz-uwaga">' + esc(d.uwaga || '') + '</div>';
    }
  }

  function wczytajZuzycie() {
    fetch(API.zuzycie, { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) { if (d.ok) renderujZuzycie(d); })
      .catch(function () { /* licznik odświeży się później */ });
  }

  /* podpięcia */
  function podepnij() {
    if (el('ea-otworz-ustawienia')) el('ea-otworz-ustawienia').addEventListener('click', function (e) {
      e.stopPropagation(); przelaczPopover('ea-ust-popover', 'ea-zuzycie-popover');
      if (el('ea-ust-popover') && el('ea-ust-popover').classList.contains('otwarty')) wczytajSubskrypcje();
    });
    Object.keys(SUB_KANALY).forEach(function (kanal) {
      var sel = el(SUB_KANALY[kanal]);
      if (sel) sel.addEventListener('change', function () {
        if (this.value) przelaczSubskrypcje(kanal, this.value);
      });
    });
    if (el('ea-ust-zamknij')) el('ea-ust-zamknij').addEventListener('click', function () {
      el('ea-ust-popover').classList.remove('otwarty');
    });
    if (el('ea-ust-zapisz')) el('ea-ust-zapisz').addEventListener('click', zapiszUstawienia);
    if (el('ea-ust-czcionka')) el('ea-ust-czcionka').addEventListener('input', function () {
      if (el('ea-ust-czcionka-val')) el('ea-ust-czcionka-val').textContent = this.value + ' px';
      zastosujCzcionke(this.value);
    });
    if (el('ea-otworz-dziennik')) el('ea-otworz-dziennik').addEventListener('click', otworzDziennik);
    if (el('ea-dziennik-zamknij')) el('ea-dziennik-zamknij').addEventListener('click', zamknijDziennik);
    if (el('ea-dziennik-odswiez')) el('ea-dziennik-odswiez').addEventListener('click', wczytajDziennik);
    if (el('ea-dziennik-modal')) el('ea-dziennik-modal').addEventListener('click', function (e) {
      if (e.target === this) zamknijDziennik();
    });
    if (el('ea-uzycie')) el('ea-uzycie').addEventListener('click', function (e) {
      e.stopPropagation();
      przelaczPopover('ea-zuzycie-popover', 'ea-ust-popover');
      wczytajZuzycie();
    });
    // klik poza popoverami — zamknij
    document.addEventListener('click', function (e) {
      ['ea-ust-popover', 'ea-zuzycie-popover'].forEach(function (id) {
        var p = el(id);
        if (p && p.classList.contains('otwarty') && !p.contains(e.target)) {
          p.classList.remove('otwarty');
        }
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        zamknijDziennik();
        ['ea-ust-popover', 'ea-zuzycie-popover'].forEach(function (id) {
          var p = el(id); if (p) p.classList.remove('otwarty');
        });
      }
    });
  }

  function start() {
    podepnij();
    wczytajUstawienia();
    wczytajSubskrypcje();
    wczytajZuzycie();
    // P2-31: karta w tle nie odpytuje /api/eadmin/zuzycie. Po powrocie licznik
    // nadrabia, ale nie czesciej niz raz na ~minute — inaczej samo przelaczanie
    // sie miedzy kartami generowaloby lawine zadan.
    var ostatnieZuzycie = Date.now();
    function zuzycieJesliTrzeba() {
      if (document.hidden) return;
      if (Date.now() - ostatnieZuzycie < 55000) return;
      ostatnieZuzycie = Date.now();
      wczytajZuzycie();
    }
    setInterval(zuzycieJesliTrzeba, 60000);
    document.addEventListener('visibilitychange', zuzycieJesliTrzeba);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
