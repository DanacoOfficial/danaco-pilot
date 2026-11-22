// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-biblioteka.js — biblioteka skryptów (.sh/.py): zapis, lista, kosz,
   uruchomienie na danaco-system. Uruchamiany jest wyłącznie ZAPISANY skrypt
   biblioteki; bramkę „Powłoki (Bash)" egzekwuje także backend (403).
   Endpointy /api/eadmin/biblioteka*. Szczegóły: §4. */
(function () {
  'use strict';

  var API = {
    lista: '/api/eadmin/biblioteka',
    plik: function (n) { return '/api/eadmin/biblioteka?plik=' + encodeURIComponent(n); },
    zapis: '/api/eadmin/biblioteka',
    usun: '/api/eadmin/biblioteka/usun',
    uruchom: '/api/eadmin/biblioteka/uruchom'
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
  function ik(nazwa, rozmiar) { return window.eaIkona ? window.eaIkona(nazwa, rozmiar) : ''; }

  // P1-13: wspólna kontrola odpowiedzi HTTP z eadmin.js — bez niej wygaśnięcie
  // sesji kończyło się surowym błędem parsera. Uwaga: 403 (brak_powloki) NIE
  // przechodzi przez odpowiedzJSON, obsługa niżej w `uruchom`. Szczegóły: §4.
  function odpJSON(r) {
    if (window.EA && typeof window.EA.odpowiedzJSON === 'function') return window.EA.odpowiedzJSON(r);
    return r.json();
  }

  var aktywnaNazwa = null;   // nazwa ZAPISANEGO skryptu w edytorze (null = nowy)

  function otworz() { var m = el('ea-bib-modal'); if (m) m.classList.add('otwarty'); wczytajListe(); }
  function zamknij() { var m = el('ea-bib-modal'); if (m) m.classList.remove('otwarty'); }

  function pokazPusto() {
    aktywnaNazwa = null;
    if (el('ea-bib-panel')) el('ea-bib-panel').style.display = 'none';
    if (el('ea-bib-pusto')) el('ea-bib-pusto').style.display = '';
    zaznaczAktywna();
  }
  function pokazPanel() {
    if (el('ea-bib-pusto')) el('ea-bib-pusto').style.display = 'none';
    if (el('ea-bib-panel')) el('ea-bib-panel').style.display = 'flex';
  }
  function status(txt, klasa) {
    var s = el('ea-bib-status');
    if (!s) return;
    s.className = 'ea-pamiec-status' + (klasa ? ' ' + klasa : '');
    var pre = klasa === 'ok' ? ik('ptaszek', 12) + ' ' : klasa === 'blad' ? ik('krzyzyk', 12) + ' ' : '';
    s.innerHTML = pre + esc(txt || '');
  }
  function ukryjWyjscie() { var w = el('ea-bib-wyjscie'); if (w) { w.style.display = 'none'; w.innerHTML = ''; } }

  function zaznaczAktywna() {
    var lista = el('ea-bib-lista');
    if (!lista) return;
    Array.prototype.forEach.call(lista.querySelectorAll('.ea-pamiec-poz'), function (b) {
      b.classList.toggle('aktywna', b.getAttribute('data-nazwa') === aktywnaNazwa);
    });
  }

  function rozmiar(b) {
    if (b == null) return '';
    if (b < 1024) return b + ' B';
    return (b / 1024).toFixed(1) + ' kB';
  }

  function renderujListe(skrypty) {
    var lista = el('ea-bib-lista');
    if (!lista) return;
    lista.innerHTML = '';
    if (!skrypty || !skrypty.length) {
      lista.innerHTML = '<div class="ea-pamiec-lista-pusto">Brak skryptów. Utwórz pierwszy przyciskiem „Nowy skrypt”.</div>';
      return;
    }
    skrypty.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ea-pamiec-poz ea-bib-poz' + (p.nazwa === aktywnaNazwa ? ' aktywna' : '');
      b.setAttribute('data-nazwa', p.nazwa);
      b.innerHTML = '<div class="nz">' + esc(p.nazwa) + '<span class="typ">' + esc(p.typ || '') + '</span></div>'
        + '<div class="mt">' + esc((p.mtime_iso || '').replace('T', ' ')) + ' · ' + rozmiar(p.bajty) + '</div>'
        + '<div class="zj">' + esc(p.zajawka || '') + '</div>';
      b.addEventListener('click', function () { wczytajPlik(p.nazwa); });
      lista.appendChild(b);
    });
  }

  function wczytajListe() {
    var lista = el('ea-bib-lista');
    if (lista) lista.innerHTML = '<div class="ea-pamiec-lista-pusto">Wczytywanie…</div>';
    fetch(API.lista, { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        renderujListe(d.skrypty || []);
      })
      .catch(function (e) {
        if (lista) lista.innerHTML = '<div class="ea-pamiec-lista-pusto">Błąd: ' + esc(e.message || e) + '</div>';
      });
  }

  function wczytajPlik(nazwa) {
    status('Wczytywanie…'); ukryjWyjscie();
    fetch(API.plik(nazwa), { cache: 'no-store' })
      .then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        aktywnaNazwa = d.nazwa;
        if (el('ea-bib-nazwa')) el('ea-bib-nazwa').value = d.nazwa;
        if (el('ea-bib-tekst')) el('ea-bib-tekst').value = d.tresc || '';
        if (el('ea-bib-meta')) el('ea-bib-meta').textContent =
          (d.mtime_iso || '').replace('T', ' ') + ' · ' + rozmiar(d.bajty);
        if (el('ea-bib-usun')) el('ea-bib-usun').style.display = '';
        pokazPanel(); zaznaczAktywna(); status('');
      })
      .catch(function (e) { status((e.message || e), 'blad'); });
  }

  function nowySkrypt() {
    aktywnaNazwa = null; ukryjWyjscie();
    if (el('ea-bib-nazwa')) el('ea-bib-nazwa').value = '';
    if (el('ea-bib-tekst')) el('ea-bib-tekst').value = '';
    if (el('ea-bib-meta')) el('ea-bib-meta').textContent = 'nowy skrypt';
    if (el('ea-bib-usun')) el('ea-bib-usun').style.display = 'none';
    pokazPanel(); zaznaczAktywna(); status('');
    if (el('ea-bib-nazwa')) el('ea-bib-nazwa').focus();
  }

  function zapisz(cb) {
    var nazwa = (el('ea-bib-nazwa') ? el('ea-bib-nazwa').value : '').trim();
    var tresc = el('ea-bib-tekst') ? el('ea-bib-tekst').value : '';
    if (!nazwa) { status('Podaj nazwę skryptu (np. narzedzie.sh albo narzedzie.py).', 'blad'); return; }
    if (!/^[A-Za-z0-9_-]+\.(sh|py)$/.test(nazwa)) {
      status('Dozwolone: [A-Za-z0-9_-] oraz rozszerzenie .sh lub .py.', 'blad'); return;
    }
    status('Zapisywanie…');
    fetch(API.zapis, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nazwa: nazwa, tresc: tresc })
    }).then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd zapisu');
        aktywnaNazwa = d.nazwa;
        if (el('ea-bib-nazwa')) el('ea-bib-nazwa').value = d.nazwa;
        if (el('ea-bib-meta')) el('ea-bib-meta').textContent =
          (d.mtime_iso || '').replace('T', ' ') + ' · ' + rozmiar(d.bajty);
        if (el('ea-bib-usun')) el('ea-bib-usun').style.display = '';
        status('Zapisano', 'ok'); wczytajListe();
        if (typeof cb === 'function') cb(d.nazwa);
      })
      .catch(function (e) { status((e.message || e), 'blad'); });
  }

  function doKosza() {
    if (!aktywnaNazwa) { status('Najpierw zapisz skrypt.', 'blad'); return; }
    if (!window.confirm('Przenieść skrypt „' + aktywnaNazwa + '” do kosza?\n\n'
      + 'Plik trafi do eadmin-biblioteka/_kosz (odwracalne — nie jest trwale kasowany).')) return;
    status('Przenoszenie do kosza…');
    fetch(API.usun, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nazwa: aktywnaNazwa })
    }).then(odpJSON)
      .then(function (d) {
        if (!d.ok) throw new Error(d.blad || 'błąd');
        pokazPusto(); ukryjWyjscie(); wczytajListe();
      })
      .catch(function (e) { status((e.message || e), 'blad'); });
  }

  function stanOkna() {
    if (window.EADMIN_HOOK && typeof window.EADMIN_HOOK.biezaceOkno === 'function') {
      return window.EADMIN_HOOK.biezaceOkno();
    }
    return { katalog: null, uprawnienia: { powloka: false } };
  }

  function pokazWyjscie(d) {
    var w = el('ea-bib-wyjscie');
    if (!w) return;
    var czesci = [];
    var naglowek = d.przerwano
      ? '<div class="nag kod-zle">przerwano (limit czasu) · ' + esc(d.czas_s) + ' s · ' + esc(d.katalog || '') + '</div>'
      : '<div class="nag ' + (d.kod === 0 ? 'kod-ok' : 'kod-zle') + '">kod wyjścia: ' + esc(String(d.kod)) + ' · ' + esc(d.czas_s) + ' s · ' + esc(d.katalog || '') + '</div>';
    czesci.push(naglowek);
    if (d.stdout) { czesci.push('<div class="nag">stdout</div>' + esc(d.stdout)); }
    if (d.stderr) { czesci.push('<div class="nag err">stderr</div><span class="err">' + esc(d.stderr) + '</span>'); }
    if (!d.stdout && !d.stderr) { czesci.push('<div class="nag">(brak wyjścia)</div>'); }
    if (d.przyciete) { czesci.push('<div class="nag err">— wyjście przycięte do limitu —</div>'); }
    w.innerHTML = czesci.join('\n');
    w.style.display = 'block';
  }

  function uruchom() {
    if (!aktywnaNazwa) { status('Najpierw zapisz skrypt — uruchamiany jest zapisany plik biblioteki.', 'blad'); return; }
    // ostrzeżenie o niezapisanych zmianach (uruchamiamy WERSJĘ ZAPISANĄ)
    var stan = stanOkna();
    var upr = stan.uprawnienia || {};
    if (!upr.powloka) {
      status('Uruchamianie wymaga włączonej „Powłoki (Bash)” — włącz ją w chipie uprawnień nad polem wiadomości. Backend odmówi bez niej.', 'blad');
      return;
    }
    if (!stan.katalog) {
      status('Najpierw wybierz katalog roboczy: chip „Wybierz katalog…” nad polem wiadomości — skrypt uruchamia się w nim.', 'blad');
      return;
    }
    if (!window.confirm('Uruchomić skrypt „' + aktywnaNazwa + '” na danaco-system?\n\n'
      + 'Katalog roboczy: ' + stan.katalog + '\n'
      + 'Uprawnienie „Powłoka (Bash)”: WŁĄCZONE\n\n'
      + 'Uwaga: to realne wykonanie skryptu powłoki/pythona na serwerze.')) return;
    status('Uruchamianie…'); ukryjWyjscie();
    var przy = el('ea-bib-uruchom'); if (przy) przy.disabled = true;
    fetch(API.uruchom, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nazwa: aktywnaNazwa,
        katalog_roboczy: stan.katalog,
        uprawnienia: { powloka: true }
      })
    }).then(function (r) { return odpJSON(r).then(function (d) { return { st: r.status, d: d }; }); })
      .then(function (o) {
        var d = o.d || {};
        if (o.st === 403 || d.kod_odmowy === 'brak_powloki') {
          status(d.blad || 'Odmowa: brak uprawnienia Powłoka (Bash).', 'blad');
          return;
        }
        if (d.blad && d.kod == null && !('stdout' in d)) { status(d.blad, 'blad'); return; }
        status(d.przerwano ? 'Przerwano (limit czasu).' : (d.kod === 0 ? 'Zakończono (kod 0).' : 'Zakończono z kodem ' + d.kod + '.'),
               d.przerwano ? 'blad' : (d.kod === 0 ? 'ok' : 'blad'));
        pokazWyjscie(d);
      })
      .catch(function (e) { status((e.message || e), 'blad'); })
      .then(function () { if (przy) przy.disabled = false; });
  }

  function podepnij() {
    if (el('ea-otworz-biblioteka')) el('ea-otworz-biblioteka').addEventListener('click', otworz);
    if (el('ea-bib-zamknij')) el('ea-bib-zamknij').addEventListener('click', zamknij);
    if (el('ea-bib-odswiez')) el('ea-bib-odswiez').addEventListener('click', wczytajListe);
    if (el('ea-bib-nowy')) el('ea-bib-nowy').addEventListener('click', nowySkrypt);
    if (el('ea-bib-zapisz')) el('ea-bib-zapisz').addEventListener('click', function () { zapisz(); });
    if (el('ea-bib-usun')) el('ea-bib-usun').addEventListener('click', doKosza);
    if (el('ea-bib-uruchom')) el('ea-bib-uruchom').addEventListener('click', uruchom);
    if (el('ea-bib-modal')) el('ea-bib-modal').addEventListener('click', function (e) {
      if (e.target === this) zamknij();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var m = el('ea-bib-modal');
        if (m && m.classList.contains('otwarty')) zamknij();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', podepnij);
  } else {
    podepnij();
  }
})();
