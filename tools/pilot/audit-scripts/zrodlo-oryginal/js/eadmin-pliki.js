// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* eadmin-pliki.js — E-4: panel "Pliki" (#ea-rail-tresc-pliki). Agregowana
   lista plikow zmienionych w biezacej sesji, z podgladem tresci przed/po
   (modal) i pobraniem aktualnej wersji (reuzycie istniejacego
   /api/eadmin/pobierz). Wymaga eadmin-most.js. */
(function () {
  'use strict';
  if (window.EAPLIKI) return;

  function el(id) { return document.getElementById(id); }

  var ETYKIETY_STANU = {
    przywracalny: 'Zmieniony', nowy: 'Nowy', nieobjety: 'Nieobjęty snapshotem', 'poza-katalogiem': 'Poza katalogiem',
  };

  function wzglednyCzas(iso) {
    if (!iso) return '';
    var t = new Date(iso).getTime();
    if (isNaN(t)) return '';
    var min = Math.floor((Date.now() - t) / 60000);
    if (min < 1) return 'teraz';
    if (min < 60) return min + ' min temu';
    var godz = Math.floor(min / 60);
    if (godz < 24) return godz + ' godz. temu';
    return Math.floor(godz / 24) + ' dni temu';
  }

  function pusty(tekst) {
    var d = document.createElement('div');
    d.className = 'ea-rail-pusty';
    d.textContent = tekst;
    return d;
  }

 // modal podgladu przed/po
  var modal = null;
  function upewnijModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'ea-modal';
    modal.id = 'ea-pliki-modal';
    modal.innerHTML =
      '<div class="ea-modal-okno">' +
        '<div class="ea-modal-naglowek">' +
          '<code id="ea-pliki-modal-rel" style="font-size:var(--dp-fs-xs);color:var(--gold-dark)"></code>' +
          '<span style="flex:1"></span>' +
          '<a id="ea-pliki-modal-pobierz" class="ea-btn ghost" target="_blank" rel="noopener">Pobierz</a>' +
          '<button class="ea-btn ghost" id="ea-pliki-modal-zamknij">Zamknij</button>' +
        '</div>' +
        '<div class="ea-modal-tresc">' +
          '<div class="ea-pliki-diff">' +
            '<div class="ea-pliki-kol"><h5>Przed</h5><pre id="ea-pliki-modal-przed"></pre></div>' +
            '<div class="ea-pliki-kol"><h5>Obecnie</h5><pre id="ea-pliki-modal-obecnie"></pre></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', function (e) { if (e.target === modal) zamknijModal(); });
    el('ea-pliki-modal-zamknij').addEventListener('click', zamknijModal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('otwarty')) zamknijModal();
    });
    return modal;
  }
  function zamknijModal() { if (modal) modal.classList.remove('otwarty'); }

  function otworzPodglad(plik) {
    upewnijModal();
    el('ea-pliki-modal-rel').textContent = plik.rel;
    el('ea-pliki-modal-pobierz').href = '/api/eadmin/pobierz?p=' + encodeURIComponent(plik.sciezka_abs || '');
    el('ea-pliki-modal-przed').textContent = 'Wczytywanie…';
    el('ea-pliki-modal-obecnie').textContent = 'Wczytywanie…';
    modal.classList.add('otwarty');
    if (!plik.id_biegu_ostatni) {
      el('ea-pliki-modal-przed').textContent = '(brak danych biegu)';
      el('ea-pliki-modal-obecnie').textContent = '(brak danych biegu)';
      return;
    }
    window.EAMOST.podgladPliku(plik.id_biegu_ostatni, plik.rel).then(function (d) {
      if (!d || !d.ok) {
        var powod = (d && d.snapshot_wygasl) ? 'Snapshot wygasł (retencja 14 dni).' : 'Błąd wczytywania.';
        el('ea-pliki-modal-przed').textContent = powod;
        el('ea-pliki-modal-obecnie').textContent = powod;
        return;
      }
      el('ea-pliki-modal-przed').textContent = d.przed.binarny ? '(plik binarny)'
        : (d.przed.tresc == null ? '(brak — plik nowy w tym biegu)' : d.przed.tresc);
      el('ea-pliki-modal-obecnie').textContent = d.obecnie.binarny ? '(plik binarny)'
        : (d.obecnie.tresc == null ? '(usunięty)' : d.obecnie.tresc);
    }).catch(function () {
      el('ea-pliki-modal-przed').textContent = 'Błąd sieci.';
      el('ea-pliki-modal-obecnie').textContent = 'Błąd sieci.';
    });
  }

 // lista plikow
  function wierszPliku(p) {
    var karta = document.createElement('button');
    karta.type = 'button';
    karta.className = 'ea-plik-wiersz';
    karta.title = 'Zobacz podgląd przed/po';

    var gora = document.createElement('div');
    gora.className = 'ea-plik-gora';
    var rel = document.createElement('code');
    rel.className = 'ea-plik-rel';
    rel.textContent = p.rel;
    var stan = document.createElement('span');
    stan.className = 'ea-plik-stan ' + (p.stan === 'nowy' ? 'nowy' : '');
    stan.textContent = ETYKIETY_STANU[p.stan] || p.stan || '';
    gora.appendChild(rel);
    gora.appendChild(stan);

    var dol = document.createElement('div');
    dol.className = 'ea-plik-dol';
    dol.textContent = wzglednyCzas(p.ostatnia_zmiana) + (p.wersje > 1 ? ' · ' + p.wersje + ' wersje' : '')
      + (p.snapshot_dostepny ? '' : ' · snapshot wygasł');

    karta.appendChild(gora);
    karta.appendChild(dol);
    karta.addEventListener('click', function () { otworzPodglad(p); });
    return karta;
  }

  function renderuj(dane) {
    var host = el('ea-rail-tresc-pliki');
    if (!host) return;
    host.innerHTML = '';
    if (!dane || !dane.ok) { host.appendChild(pusty('Błąd wczytywania listy plików.')); return; }
    var pliki = dane.pliki || [];
    if (!pliki.length) { host.appendChild(pusty('W tej sesji nie zmieniono jeszcze żadnych plików.')); return; }
    pliki.forEach(function (p) { host.appendChild(wierszPliku(p)); });
  }

  function wczytaj() {
    var okno = (window.EADMIN_HOOK && window.EADMIN_HOOK.biezaceOkno) ? window.EADMIN_HOOK.biezaceOkno() : null;
    var sesja = okno && okno.sesja;
    if (!sesja) {
      var host = el('ea-rail-tresc-pliki');
      if (host) { host.innerHTML = ''; host.appendChild(pusty('Ta karta nie ma jeszcze żadnej sesji — wyślij pierwszą wiadomość.')); }
      return;
    }
    window.EAMOST.listujPliki(sesja).then(renderuj).catch(function () { renderuj({ ok: false }); });
  }

  function inicjalizuj() {
    wczytaj();
    if (window.EAMOST && window.EAMOST.panele) {
      window.EAMOST.panele.naZmianeRail(function (zakladka) {
        if (zakladka === 'pliki') wczytaj();
      });
    }
    if (window.EAMOST && window.EAMOST.nasluchuj) {
      window.EAMOST.nasluchuj(function (d) {
        if (d && d.typ === 'bieg-koniec') wczytaj();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicjalizuj);
  } else {
    inicjalizuj();
  }

  window.EAPLIKI = { wczytaj: wczytaj };
})();
