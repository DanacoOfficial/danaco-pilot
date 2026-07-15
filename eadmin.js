/* ═══════════════════════════════════════════════════════════════════════════
   e-ADMINISTRATOR DANACO GROUP — logika osobnego okna (eadmin.html)
   Wielorozmowy w localStorage (klucz danaco_eadmin_v1, wzór LexExpert),
   bieg = POST /api/eadmin/czat + SSE /api/eadmin/strumien/<id_biegu>.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var KLUCZ_MAGAZYNU = 'danaco_eadmin_v1';
  var API = {
    czat: '/api/eadmin/czat',
    strumien: function (id) { return '/api/eadmin/strumien/' + encodeURIComponent(id); },
    stop: '/api/eadmin/stop',
    drzewo: '/api/eadmin/drzewo',
    status: '/api/eadmin/status'
  };
  var PROFILE = {
    pelny:     { zapis: true,  powloka: true,  serwery_ssh: true,  nazwa: 'Pełny administrator' },
    odczyt:    { zapis: false, powloka: false, serwery_ssh: false, nazwa: 'Tylko odczyt' },
    zamkniety: { zapis: false, powloka: false, serwery_ssh: false, nazwa: 'Zamknięty', czysc_dodatkowe: true }
  };

  var el = function (id) { return document.getElementById(id); };

  /* ── stan ────────────────────────────────────────────────────────────── */
  var magazyn = wczytajMagazyn();
  var rozmowa = null;            // aktywna rozmowa (obiekt z magazynu)
  var biegTrwa = false;
  var biegZrodlo = null;         // EventSource
  var biegId = null;
  var biegStart = 0;
  var zegar = null;
  var biegDom = null;            // {tresc, stopka, dzialania:[]} bieżącej odpowiedzi
  var biegTekst = '';

  function wczytajMagazyn() {
    try {
      var m = JSON.parse(localStorage.getItem(KLUCZ_MAGAZYNU) || 'null');
      if (m && Array.isArray(m.rozmowy) && m.rozmowy.length) return m;
    } catch (e) { /* uszkodzony magazyn — zaczynamy od zera */ }
    return { rozmowy: [], aktywna: null };
  }
  function zapiszMagazyn() {
    try {
      // transkrypt trzymany oszczędnie: ostatnie 400 wpisów na rozmowę
      magazyn.rozmowy.forEach(function (r) {
        if (r.wpisy.length > 400) r.wpisy = r.wpisy.slice(-400);
      });
      localStorage.setItem(KLUCZ_MAGAZYNU, JSON.stringify(magazyn));
    } catch (e) { /* przepełniony localStorage — trudno, UI działa dalej */ }
  }

  function nowaRozmowa() {
    var poprzednia = rozmowa;
    var r = {
      id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      tytul: 'Rozmowa ' + new Date().toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      sesja: null,
      katalog: poprzednia ? poprzednia.katalog : null,
      uprawnienia: poprzednia
        ? JSON.parse(JSON.stringify(poprzednia.uprawnienia))
        : { zapis: false, powloka: false, serwery_ssh: false, dodatkowe_katalogi: [] },
      wpisy: []
    };
    magazyn.rozmowy.push(r);
    magazyn.aktywna = r.id;
    zapiszMagazyn();
    return r;
  }

  function ustawAktywna(id) {
    rozmowa = null;
    magazyn.rozmowy.forEach(function (r) { if (r.id === id) rozmowa = r; });
    if (!rozmowa) rozmowa = magazyn.rozmowy[magazyn.rozmowy.length - 1] || nowaRozmowa();
    magazyn.aktywna = rozmowa.id;
    zapiszMagazyn();
    odswiezListeRozmow();
    odswiezSrodowiskoUI(false);
    przerysujTranskrypt();
  }

  function odswiezListeRozmow() {
    var sel = el('ea-lista-rozmow');
    sel.innerHTML = '';
    magazyn.rozmowy.slice().reverse().forEach(function (r) {
      var o = document.createElement('option');
      o.value = r.id;
      o.textContent = r.tytul;
      if (rozmowa && r.id === rozmowa.id) o.selected = true;
      sel.appendChild(o);
    });
  }

  /* ── środowisko: UI ↔ stan rozmowy ──────────────────────────────────── */
  function odswiezSrodowiskoUI(plakietki) {
    var u = rozmowa.uprawnienia;
    el('suwak-zapis').classList.toggle('wl', !!u.zapis);
    el('suwak-powloka').classList.toggle('wl', !!u.powloka);
    el('suwak-ssh').classList.toggle('wl', !!u.serwery_ssh);
    el('ea-uwaga-bash').classList.toggle('widoczna', !!u.powloka);
    el('ea-uwaga-ssh').classList.toggle('widoczna', !!u.powloka && !u.serwery_ssh);
    el('ea-katalog-aktywny').textContent = rozmowa.katalog || '— nie wybrano —';
    el('ea-pasek-katalog').textContent = rozmowa.katalog || '— nie wybrano —';
    el('znaczek-rw').className = 'ea-znaczek' + (u.zapis ? ' wl' : '');
    el('znaczek-rw').textContent = u.zapis ? 'RW' : 'RO';
    el('znaczek-rw').classList.add('wl');           // RO też jest stanem — zawsze czytelny
    if (!u.zapis) el('znaczek-rw').classList.remove('pelny');
    el('znaczek-bash').className = 'ea-znaczek' + (u.powloka ? ' wl pelny' : '');
    el('znaczek-ssh').className = 'ea-znaczek' + (u.serwery_ssh ? ' wl pelny' : '');
    var lista = el('ea-lista-dodatkowych');
    lista.innerHTML = '';
    (u.dodatkowe_katalogi || []).forEach(function (kat, i) {
      var w = document.createElement('div');
      w.className = 'wiersz';
      var c = document.createElement('code'); c.textContent = kat;
      var b = document.createElement('button'); b.textContent = '×'; b.title = 'Usuń';
      b.addEventListener('click', function () {
        u.dodatkowe_katalogi.splice(i, 1);
        zapiszMagazyn(); odswiezSrodowiskoUI(true);
      });
      w.appendChild(c); w.appendChild(b); lista.appendChild(w);
    });
    if (plakietki) pokazPlakietke('ea-zmiana-uprawnien');
  }

  var zegaryPlakietek = {};
  function pokazPlakietke(id) {
    var p = el(id);
    p.classList.add('widoczna');
    clearTimeout(zegaryPlakietek[id]);
    zegaryPlakietek[id] = setTimeout(function () { p.classList.remove('widoczna'); }, 6000);
  }

  function przelacz(pole) {
    rozmowa.uprawnienia[pole] = !rozmowa.uprawnienia[pole];
    zapiszMagazyn();
    odswiezSrodowiskoUI(true);
  }
  ['zapis', 'powloka', 'serwery_ssh'].forEach(function (pole, i) {
    var suwak = el(['suwak-zapis', 'suwak-powloka', 'suwak-ssh'][i]);
    suwak.addEventListener('click', function () { przelacz(pole); });
    suwak.addEventListener('keydown', function (e) {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); przelacz(pole); }
    });
  });

  document.querySelectorAll('.ea-profil').forEach(function (przycisk) {
    przycisk.addEventListener('click', function () {
      var p = PROFILE[przycisk.getAttribute('data-profil')];
      if (!p) return;
      rozmowa.uprawnienia.zapis = p.zapis;
      rozmowa.uprawnienia.powloka = p.powloka;
      rozmowa.uprawnienia.serwery_ssh = p.serwery_ssh;
      if (p.czysc_dodatkowe) rozmowa.uprawnienia.dodatkowe_katalogi = [];
      zapiszMagazyn();
      odswiezSrodowiskoUI(true);
      dodajWpisInfo('— profil uprawnień: ' + p.nazwa + ' (obowiązuje od następnej wiadomości) —');
    });
  });

  el('ea-dodaj-katalog').addEventListener('click', function () {
    var kat = (el('ea-pole-dodatkowy').value || '').trim();
    if (!kat) return;
    rozmowa.uprawnienia.dodatkowe_katalogi = rozmowa.uprawnienia.dodatkowe_katalogi || [];
    if (rozmowa.uprawnienia.dodatkowe_katalogi.indexOf(kat) === -1) {
      rozmowa.uprawnienia.dodatkowe_katalogi.push(kat);
    }
    el('ea-pole-dodatkowy').value = '';
    zapiszMagazyn(); odswiezSrodowiskoUI(true);
  });

  /* ── katalog roboczy + drzewo ───────────────────────────────────────── */
  function ustawKatalog(sciezka) {
    sciezka = (sciezka || '').trim();
    if (!sciezka) return;
    var zmiana = rozmowa.katalog && rozmowa.katalog !== sciezka;
    rozmowa.katalog = sciezka;
    zapiszMagazyn();
    odswiezSrodowiskoUI(false);
    pokazPlakietke('ea-zmiana-katalogu');
    if (zmiana && rozmowa.wpisy.length) {
      dodajWpisInfo('— zmieniono środowisko na ' + sciezka + ' —');
    }
  }
  el('ea-ustaw-katalog').addEventListener('click', function () {
    ustawKatalog(el('ea-pole-sciezki').value);
  });
  el('ea-pole-sciezki').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') ustawKatalog(el('ea-pole-sciezki').value);
  });

  function wczytajDrzewo(sciezka) {
    var drzewo = el('ea-drzewo');
    drzewo.innerHTML = '<div style="padding:8px;color:var(--text-4)">Wczytywanie…</div>';
    fetch(API.drzewo + '?sciezka=' + encodeURIComponent(sciezka), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.ok) {
          drzewo.innerHTML = '<div style="padding:8px;color:var(--red)">' + eskapuj(d.blad || 'Błąd') + '</div>';
          return;
        }
        drzewo.innerHTML = '';
        var naglowek = document.createElement('div');
        naglowek.className = 'ea-drzewo-naglowek';
        if (d.nadrzedny) {
          var wstecz = document.createElement('button');
          wstecz.textContent = '↑';
          wstecz.title = 'Katalog nadrzędny';
          wstecz.addEventListener('click', function () { wczytajDrzewo(d.nadrzedny); });
          naglowek.appendChild(wstecz);
        }
        var biezacy = document.createElement('code');
        biezacy.textContent = d.sciezka;
        naglowek.appendChild(biezacy);
        var uzyj = document.createElement('button');
        uzyj.textContent = 'Ustaw ✓';
        uzyj.style.marginLeft = 'auto';
        uzyj.title = 'Ustaw ten katalog jako roboczy';
        uzyj.addEventListener('click', function () {
          el('ea-pole-sciezki').value = d.sciezka;
          ustawKatalog(d.sciezka);
        });
        naglowek.appendChild(uzyj);
        drzewo.appendChild(naglowek);
        d.pozycje.forEach(function (p) {
          var w = document.createElement('button');
          w.type = 'button';
          w.className = 'ea-wpis' + (p.typ === 'plik' ? ' plik' : '');
          var ik = document.createElement('span');
          ik.className = 'ik';
          ik.textContent = p.typ === 'katalog' ? '▸' : '·';
          var nazwa = document.createElement('span');
          nazwa.className = 'nazwa';
          nazwa.textContent = p.nazwa;
          w.appendChild(ik); w.appendChild(nazwa);
          if (p.typ === 'plik') {
            var rozm = document.createElement('span');
            rozm.className = 'rozm';
            rozm.textContent = ludzkiRozmiar(p.rozmiar);
            w.appendChild(rozm);
          } else {
            w.addEventListener('click', function () {
              wczytajDrzewo(d.sciezka.replace(/\/+$/, '') + '/' + p.nazwa);
            });
          }
          drzewo.appendChild(w);
        });
        if (d.obciete) {
          var info = document.createElement('div');
          info.style.cssText = 'padding:6px 8px;color:var(--text-4)';
          info.textContent = '… lista obcięta (limit pozycji)';
          drzewo.appendChild(info);
        }
      })
      .catch(function (e) {
        drzewo.innerHTML = '<div style="padding:8px;color:var(--red)">Błąd sieci: ' + eskapuj(String(e)) + '</div>';
      });
  }

  function ludzkiRozmiar(b) {
    if (b == null) return '';
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(0) + ' kB';
    return (b / 1048576).toFixed(1) + ' MB';
  }

  /* ── status hostów ──────────────────────────────────────────────────── */
  function odswiezStatus() {
    fetch(API.status, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var mapa = { 'danaco-system': 'kropka-system', 'danaco-data': 'kropka-data', 'komputer-operatora': 'kropka-pc' };
        (d.hosty || []).forEach(function (h) {
          var kropka = el(mapa[h.id]);
          if (!kropka) return;
          kropka.className = 'ea-kropka ' + (h.stan === 'ok' ? 'ok' : h.stan === 'wymaga-konfiguracji' ? 'konfig' : 'blad');
          kropka.parentElement.title = h.etykieta + ' — '
            + (h.stan === 'ok' ? 'połączenie sprawne (' + (h.szczegoly || '') + ')'
               : h.stan === 'wymaga-konfiguracji' ? 'wymaga konfiguracji: ' + (h.szczegoly || '')
               : 'błąd: ' + (h.szczegoly || ''));
        });
        // korzenie do szybkiego wyboru
        var kosz = el('ea-korzenie');
        if (kosz && !kosz.childElementCount) {
          (d.korzenie || []).forEach(function (k) {
            var chip = document.createElement('button');
            chip.className = 'ea-korzen';
            chip.textContent = k;
            chip.addEventListener('click', function () { wczytajDrzewo(k); });
            kosz.appendChild(chip);
          });
        }
      })
      .catch(function () { /* status wróci przy następnym odświeżeniu */ });
  }

  /* ── transkrypt ─────────────────────────────────────────────────────── */
  function eskapuj(t) {
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Render markdown-lite: bloki kodu (JetBrains Mono na --forest, przycisk
  // „kopiuj"), kod w linii, pogrubienia, nagłówki, listy, akapity.
  function renderujTresc(cel, tekst) {
    cel.innerHTML = '';
    var czesci = String(tekst || '').split(/```/);
    czesci.forEach(function (czesc, i) {
      if (i % 2 === 1) {
        var linie = czesc.replace(/^\n/, '').split('\n');
        var jezyk = /^[\w+-]*$/.test(linie[0] || '') ? linie.shift() : '';
        var kod = linie.join('\n').replace(/\n$/, '');
        var blok = document.createElement('div');
        blok.className = 'ea-blok-kodu';
        var pre = document.createElement('pre');
        var code = document.createElement('code');
        code.textContent = kod;
        if (jezyk) code.setAttribute('data-jezyk', jezyk);
        pre.appendChild(code);
        var kopiuj = document.createElement('button');
        kopiuj.className = 'ea-kopiuj';
        kopiuj.textContent = 'kopiuj';
        kopiuj.addEventListener('click', function () {
          navigator.clipboard.writeText(kod).then(function () {
            kopiuj.textContent = '✓ skopiowano';
            setTimeout(function () { kopiuj.textContent = 'kopiuj'; }, 1400);
          });
        });
        blok.appendChild(pre); blok.appendChild(kopiuj);
        cel.appendChild(blok);
      } else if (czesc) {
        var html = eskapuj(czesc)
          .replace(/`([^`\n]+)`/g, '<code>$1</code>')
          .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
          .replace(/^### (.+)$/gm, '<h3>$1</h3>')
          .replace(/^## (.+)$/gm, '<h2>$1</h2>')
          .replace(/^# (.+)$/gm, '<h1>$1</h1>')
          .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
          .replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, '<ul>$1</ul>')
          .replace(/\n{2,}/g, '</p><p>')
          .replace(/\n/g, '<br>');
        var p = document.createElement('div');
        p.innerHTML = '<p>' + html + '</p>';
        cel.appendChild(p);
      }
    });
  }

  function przewin() {
    var t = el('ea-transkrypt');
    t.scrollTop = t.scrollHeight;
  }
  function ukryjPusty() {
    var p = el('ea-pusty');
    if (p) p.style.display = 'none';
  }

  function domWpisOperatora(tekst) {
    ukryjPusty();
    var d = document.createElement('div');
    d.className = 'ea-wpis-operatora';
    d.textContent = tekst;
    el('ea-transkrypt-wnetrze').appendChild(d);
    przewin();
  }
  function domWpisInfo(tekst) {
    ukryjPusty();
    var d = document.createElement('div');
    d.className = 'ea-wpis-info';
    d.textContent = tekst;
    el('ea-transkrypt-wnetrze').appendChild(d);
    przewin();
  }
  function domWpisModelu(meta) {
    ukryjPusty();
    var otoczka = document.createElement('div');
    otoczka.className = 'ea-wpis-modelu';
    var naglowek = document.createElement('div');
    naglowek.className = 'naglowek-biegu';
    naglowek.innerHTML = '<span class="znak">❦</span> e-Administrator'
      + (meta && meta.model ? ' · <span>' + eskapuj(meta.model) + '</span>' : '');
    var tresc = document.createElement('div');
    tresc.className = 'ea-tresc';
    var stopka = document.createElement('div');
    stopka.className = 'ea-stopka-biegu';
    otoczka.appendChild(naglowek); otoczka.appendChild(tresc); otoczka.appendChild(stopka);
    el('ea-transkrypt-wnetrze').appendChild(otoczka);
    przewin();
    return { otoczka: otoczka, naglowek: naglowek, tresc: tresc, stopka: stopka, dzialania: [] };
  }
  function domDzialanie(rodzic, nazwa, wejscie) {
    var d = document.createElement('details');
    d.className = 'ea-dzialanie';
    var s = document.createElement('summary');
    s.innerHTML = '<span class="strzalka">▸</span><span class="narz">' + eskapuj(nazwa)
      + ':</span><span class="arg">' + eskapuj(wejscie || '') + '</span>';
    var w = document.createElement('div');
    w.className = 'wynik czeka';
    w.textContent = '… w toku';
    d.appendChild(s); d.appendChild(w);
    rodzic.appendChild(d);
    przewin();
    return d;
  }

  function dodajWpisInfo(tekst) {
    rozmowa.wpisy.push({ rola: 'info', tekst: tekst });
    zapiszMagazyn();
    domWpisInfo(tekst);
  }

  function przerysujTranskrypt() {
    var w = el('ea-transkrypt-wnetrze');
    w.innerHTML = '';
    var pusty = document.createElement('div');
    pusty.className = 'ea-pusty'; pusty.id = 'ea-pusty';
    pusty.innerHTML = '<div class="herb">❦</div><h2>e-Administrator Danaco Group</h2>'
      + '<p>Wybierz <b>katalog roboczy</b> w panelu Środowisko, nadaj uprawnienia i wydaj polecenie.</p>';
    w.appendChild(pusty);
    rozmowa.wpisy.forEach(function (wpis) {
      if (wpis.rola === 'operator') domWpisOperatora(wpis.tekst);
      else if (wpis.rola === 'info') domWpisInfo(wpis.tekst);
      else if (wpis.rola === 'model') {
        var dom = domWpisModelu({ model: wpis.model });
        renderujTresc(dom.tresc, wpis.tekst);
        (wpis.dzialania || []).forEach(function (dz) {
          var d = domDzialanie(dom.tresc, dz.nazwa, dz.wejscie);
          var wynik = d.querySelector('.wynik');
          wynik.classList.remove('czeka');
          if (dz.blad) wynik.classList.add('blad');
          wynik.textContent = dz.wynik || '(bez wyniku)';
        });
        if (wpis.stopka) dom.stopka.innerHTML = wpis.stopka;
      }
    });
    if (rozmowa.wpisy.length) ukryjPusty();
    przewin();
  }

  /* ── bieg: wysłanie + SSE ───────────────────────────────────────────── */
  function ustawTrybBiegu(trwa) {
    biegTrwa = trwa;
    el('ea-wyslij').disabled = trwa;
    el('ea-stop').style.display = trwa ? '' : 'none';
    var zegarEl = el('ea-czas-biegu');
    zegarEl.classList.toggle('aktywny', trwa);
    if (trwa) {
      biegStart = Date.now();
      zegar = setInterval(function () {
        var s = Math.floor((Date.now() - biegStart) / 1000);
        el('ea-czas-wartosc').textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
      }, 500);
    } else {
      clearInterval(zegar);
    }
  }

  function wyslij() {
    if (biegTrwa) return;
    var tekst = (el('ea-wiadomosc').value || '').trim();
    if (!tekst) return;
    if (!rozmowa.katalog) {
      dodajWpisInfo('— najpierw wybierz katalog roboczy w panelu Środowisko —');
      return;
    }
    el('ea-wiadomosc').value = '';
    rozmowa.wpisy.push({ rola: 'operator', tekst: tekst });
    if (rozmowa.wpisy.length <= 2) {
      rozmowa.tytul = tekst.slice(0, 42) + (tekst.length > 42 ? '…' : '');
      odswiezListeRozmow();
    }
    zapiszMagazyn();
    domWpisOperatora(tekst);

    biegId = 'eadm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    var cialo = {
      wiadomosc: tekst,
      sesja: rozmowa.sesja || undefined,
      id_biegu: biegId,
      katalog_roboczy: rozmowa.katalog,
      uprawnienia: {
        zapis: !!rozmowa.uprawnienia.zapis,
        powloka: !!rozmowa.uprawnienia.powloka,
        serwery_ssh: !!rozmowa.uprawnienia.serwery_ssh,
        dodatkowe_katalogi: rozmowa.uprawnienia.dodatkowe_katalogi || []
      },
      model: el('ea-model').value || undefined
    };
    ustawTrybBiegu(true);
    biegDom = domWpisModelu({ model: cialo.model });
    biegTekst = '';
    var wpisModelu = { rola: 'model', tekst: '', model: cialo.model, dzialania: [], stopka: '' };
    rozmowa.wpisy.push(wpisModelu);

    fetch(API.czat, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cialo)
    }).then(function (r) { return r.json().then(function (d) { return { status: r.status, dane: d }; }); })
      .then(function (o) {
        if (!o.dane.ok) throw new Error(o.dane.blad || ('HTTP ' + o.status));
        otworzStrumien(wpisModelu);
      })
      .catch(function (e) {
        zakonczBieg(wpisModelu, { ok: false, blad: String(e.message || e) });
      });
  }

  function otworzStrumien(wpisModelu) {
    var migacz = document.createElement('span');
    migacz.className = 'ea-migacz';
    biegDom.tresc.appendChild(migacz);
    var zrodlo = new EventSource(API.strumien(biegId));
    biegZrodlo = zrodlo;
    var ostatnieDzialanie = null;

    zrodlo.addEventListener('init', function (e) {
      var d = JSON.parse(e.data);
      if (d.sesja) { rozmowa.sesja = d.sesja; zapiszMagazyn(); }
      if (d.model) {
        biegDom.naglowek.innerHTML = '<span class="znak">❦</span> e-Administrator · '
          + eskapuj(d.model) + ' · ' + eskapuj(d.katalog || rozmowa.katalog);
        wpisModelu.model = d.model;
      }
    });
    zrodlo.addEventListener('text', function (e) {
      var d = JSON.parse(e.data);
      biegTekst += (biegTekst ? '\n\n' : '') + d.tekst;
      wpisModelu.tekst = biegTekst;
      // segment dopisywany OBOK wcześniejszych dzieci (nie re-render całości
      // — pełny re-render kasowałby wpisy działań narzędzi z transkryptu)
      var segment = document.createElement('div');
      renderujTresc(segment, d.tekst);
      migacz.remove();
      biegDom.tresc.appendChild(segment);
      biegDom.tresc.appendChild(migacz);
      zapiszMagazyn();
      przewin();
    });
    zrodlo.addEventListener('narzedzie', function (e) {
      var d = JSON.parse(e.data);
      migacz.remove();
      ostatnieDzialanie = domDzialanie(biegDom.tresc, d.nazwa, d.wejscie);
      wpisModelu.dzialania.push({ nazwa: d.nazwa, wejscie: d.wejscie, wynik: '', blad: false });
      biegDom.tresc.appendChild(migacz);
    });
    zrodlo.addEventListener('wynik_narzedzia', function (e) {
      var d = JSON.parse(e.data);
      if (ostatnieDzialanie) {
        var w = ostatnieDzialanie.querySelector('.wynik');
        w.classList.remove('czeka');
        if (d.blad) w.classList.add('blad');
        w.textContent = d.skrot || '(bez treści)';
      }
      var dz = wpisModelu.dzialania[wpisModelu.dzialania.length - 1];
      if (dz && !dz.wynik) { dz.wynik = d.skrot; dz.blad = !!d.blad; }
      zapiszMagazyn();
    });
    zrodlo.addEventListener('koniec', function (e) {
      migacz.remove();
      zakonczBieg(wpisModelu, JSON.parse(e.data));
    });
    zrodlo.onerror = function () {
      if (biegTrwa) {
        // EventSource sam wznowi (retry); twardy błąd tylko gdy CLOSED
        if (zrodlo.readyState === 2) {
          zakonczBieg(wpisModelu, { ok: false, blad: 'Strumień zdarzeń przerwany.' });
        }
      }
    };
  }

  function zakonczBieg(wpisModelu, dane) {
    if (biegZrodlo) { biegZrodlo.close(); biegZrodlo = null; }
    ustawTrybBiegu(false);
    if (dane.sesja) rozmowa.sesja = dane.sesja;
    var czesci = [];
    if (dane.czas_s != null) czesci.push('czas: <b>' + dane.czas_s + ' s</b>');
    if (dane.tury != null) czesci.push('tury: <b>' + dane.tury + '</b>');
    if (dane.koszt_usd != null) czesci.push('koszt: <b>' + Number(dane.koszt_usd).toFixed(4) + ' $</b>');
    if (dane.przerwano) czesci.push('<span class="blad">⏹ przerwano</span>');
    else if (dane.blad) czesci.push('<span class="blad">✗ ' + eskapuj(dane.blad) + '</span>');
    if (biegDom) biegDom.stopka.innerHTML = czesci.join(' · ');
    wpisModelu.stopka = czesci.join(' · ');
    if (!wpisModelu.tekst && dane.blad && biegDom) {
      var segment = document.createElement('div');
      renderujTresc(segment, '(bez odpowiedzi — ' + dane.blad + ')');
      biegDom.tresc.appendChild(segment);
    }
    zapiszMagazyn();
    biegDom = null;
    przewin();
  }

  el('ea-wyslij').addEventListener('click', wyslij);
  el('ea-wiadomosc').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); wyslij(); }
  });
  el('ea-stop').addEventListener('click', function () {
    if (!biegId) return;
    fetch(API.stop, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_biegu: biegId })
    }).catch(function () { /* koniec i tak przyjdzie strumieniem */ });
  });

  el('ea-nowa-rozmowa').addEventListener('click', function () {
    rozmowa = nowaRozmowa();
    ustawAktywna(rozmowa.id);
  });
  el('ea-lista-rozmow').addEventListener('change', function () {
    ustawAktywna(this.value);
  });

  /* ── start ──────────────────────────────────────────────────────────── */
  if (!magazyn.rozmowy.length) nowaRozmowa();
  ustawAktywna(magazyn.aktywna || magazyn.rozmowy[magazyn.rozmowy.length - 1].id);
  odswiezStatus();
  setInterval(odswiezStatus, 90000);
  wczytajDrzewo(rozmowa.katalog || '/opt/danaco');
  if (rozmowa.katalog) el('ea-pole-sciezki').value = rozmowa.katalog;
})();
