// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/* czat-udostepnienia.js — „Udostępnij katalog": Operator udostępnia modelowi
   katalog ze swojego komputera. Jedna implementacja, dwa punkty podłączenia:
   panel czatu (hub-czat.js) i okno Danaco Pilot (eadmin.js). Chrome/Edge: trwały
   uchwyt katalogu, RO albo RW, synchronizacja dwustronna; Firefox/Safari:
   zrzut jednorazowy, wyłącznie RO. Szczegóły: §3. */
(function () {
  'use strict';

  /* P1-13: wspolna kontrola odpowiedzi HTTP. 401 albo przekierowanie na /login
     daje komunikat o wygaslej sesji zamiast bledu parsera. Rozwiazywane przy
     kazdym wywolaniu, bo modul bywa ladowany przed eadmin.js. Szczegoly: §3. */
  const odpJSON = (r) => {
    const f = window.EA && window.EA.odpowiedzJSON;
    return f ? f(r) : r.json();
  };
  if (window.DanacoUdostepnienia) return;

  const API = {
    zaloz: '/api/udostepnienia/zaloz',
    wgraj: '/api/udostepnienia/wgraj',
    manifest: '/api/udostepnienia/manifest',
    pobierz: '/api/udostepnienia/pobierz',
    tryb: '/api/udostepnienia/tryb',
    odlacz: '/api/udostepnienia/odlacz',
    stan: '/api/udostepnienia/stan',
  };
  const LIMIT_PLIKOW = 2000;
  const LIMIT_LACZNY_B = 200 * 1024 * 1024;
  const KATALOGI_POMIJANE = ['.git', 'node_modules', '__pycache__'];
  const ROZSZERZENIA_ZABRONIONE = ['exe','dll','so','dylib','msi','bat','cmd',
    'com','scr','cpl','jar','apk','deb','rpm','bin','run','appimage','pyc',
    'pyo','class','o','a','lib','node','ocx','sys','drv','efi','vbs','vbe',
    'wsf','wsh','ps1','psm1','reg','lnk','iso','img','vhd','vhdx'];
  const PACZKA_BAJTY = 3 * 1024 * 1024;   // surowe bajty na paczkę uploadu
  const PACZKA_PLIKI = 40;
  const WSPARCIE_PELNE = (typeof window.showDirectoryPicker === 'function');
  const KOMUNIKAT_FALLBACK =
    'Ta przeglądarka nie wspiera pełnego udostępniania katalogu '
    + '(File System Access API — Chrome/Edge). Katalog zostanie wgrany '
    + 'JEDNORAZOWO w trybie tylko do odczytu (RO), bez odświeżania '
    + 'i bez synchronizacji zwrotnej.';

  /* stan */
  const stany = {};     // 'typ:id' → stan udostępnienia
  const punkty = {};    // typ → [punkt montażu]

  function klucz(typ, id) { return typ + ':' + id; }
  function stanU(typ, id) { return stany[klucz(typ, id)] || null; }

  function rozmiarTekst(b) {
    if (!b && b !== 0) return '';
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB';
    return (b / (1024 * 1024)).toFixed(1) + ' MB';
  }
  function komunikat(tekst, rodzaj) {
    if (typeof window.toast === 'function') { window.toast(tekst, rodzaj || 'ok'); return; }
    if (rodzaj === 'warn') console.warn('[udostepnianie]', tekst);
    else console.info('[udostepnianie]', tekst);
  }
  function pytanie(tekst) { return window.confirm(tekst); }

  function fetchJson(url, cialo) {
    const opcje = cialo
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cialo) }
      : { cache: 'no-store' };
    return fetch(url, opcje)
      .then(odpJSON)
      .catch((e) => ({ ok: false, blad: String((e && e.message) || e) }));
  }

  /* IndexedDB: uchwyty katalogów + manifesty (trwałość) */
  let bazaObietnica = null;
  function baza() {
    if (bazaObietnica) return bazaObietnica;
    bazaObietnica = new Promise((res) => {
      let rq;
      try { rq = indexedDB.open('danaco_udostepnienia_v1', 1); }
      catch (e) { res(null); return; }
      rq.onupgradeneeded = () => {
        try { rq.result.createObjectStore('udzialy'); } catch(e){ window.__danacoUsterka && window.__danacoUsterka(e, 'czat-udostepnienia.js:82'); }
      };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(null);
      rq.onblocked = () => res(null);
    });
    return bazaObietnica;
  }
  function bazaZapisz(k, rekord) {
    return baza().then((db) => new Promise((res) => {
      if (!db) { res(false); return; }
      try {
        const tx = db.transaction('udzialy', 'readwrite');
        tx.objectStore('udzialy').put(rekord, k);
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      } catch (e) { res(false); }
    }));
  }
  function bazaOdczyt(k) {
    return baza().then((db) => new Promise((res) => {
      if (!db) { res(null); return; }
      try {
        const rq = db.transaction('udzialy').objectStore('udzialy').get(k);
        rq.onsuccess = () => res(rq.result || null);
        rq.onerror = () => res(null);
      } catch (e) { res(null); }
    }));
  }
  function bazaUsun(k) {
    return baza().then((db) => new Promise((res) => {
      if (!db) { res(false); return; }
      try {
        const tx = db.transaction('udzialy', 'readwrite');
        tx.objectStore('udzialy').delete(k);
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      } catch (e) { res(false); }
    }));
  }
  function utrwal(s) {
    return bazaZapisz(s.klucz, {
      uchwyt: s.uchwyt || null, nazwa: s.nazwa, tryb: s.tryb,
      zrodlo: s.zrodlo, manifestSerwera: s.manifestSerwera || {},
      manifestLokalny: s.manifestLokalny || {},
    });
  }

  /* skan katalogu (File System Access API) */
  function sciezkaZabroniona(sciezka) {
    const segmenty = sciezka.split('/');
    for (const seg of segmenty)
      if (KATALOGI_POMIJANE.indexOf(seg) >= 0) return 'czarna lista';
    const kropka = sciezka.lastIndexOf('.');
    if (kropka > sciezka.lastIndexOf('/')) {
      const roz = sciezka.slice(kropka + 1).toLowerCase();
      if (ROZSZERZENIA_ZABRONIONE.indexOf(roz) >= 0) return 'wykonywalny';
    }
    return '';
  }

  async function skanuj(uchwyt) {
    const wpisy = [];
    let bajty = 0, pominiete = 0;
    async function rekurencja(kat, prefiks, glebokosc) {
      if (glebokosc > 24) return;
      for await (const wpis of kat.values()) {
        if (wpis.kind === 'directory') {
          if (KATALOGI_POMIJANE.indexOf(wpis.name) >= 0) { pominiete++; continue; }
          await rekurencja(wpis, prefiks + wpis.name + '/', glebokosc + 1);
        } else if (wpis.kind === 'file') {
          const sciezka = prefiks + wpis.name;
          if (sciezkaZabroniona(sciezka)) { pominiete++; continue; }
          let plik;
          try { plik = await wpis.getFile(); } catch (e) { pominiete++; continue; }
          wpisy.push({ sciezka, plik, rozmiar: plik.size, mtime_ms: plik.lastModified });
          bajty += plik.size;
          if (wpisy.length > LIMIT_PLIKOW)
            throw new Error('Katalog przekracza limit ' + LIMIT_PLIKOW + ' plików.');
          if (bajty > LIMIT_LACZNY_B)
            throw new Error('Katalog przekracza limit ' + rozmiarTekst(LIMIT_LACZNY_B) + '.');
        }
      }
    }
    await rekurencja(uchwyt, '', 0);
    return { wpisy, bajty, pominiete };
  }

  function plikBase64(plik) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(',')[1] || '');
      fr.onerror = () => rej(fr.error || new Error('odczyt pliku'));
      fr.readAsDataURL(plik);
    });
  }

  /* upload paczkami (Operator → serwer) */
  async function wgrajPaczkami(s, wpisy, usun, postep) {
    let indeks = 0, zapisane = 0, odrzucone = [];
    let pierwsza = true;
    while (indeks < wpisy.length || pierwsza) {
      const paczka = [];
      let bajtyPaczki = 0;
      while (indeks < wpisy.length && paczka.length < PACZKA_PLIKI
             && bajtyPaczki < PACZKA_BAJTY) {
        const w = wpisy[indeks++];
        paczka.push({ sciezka: w.sciezka,
                      content_base64: await plikBase64(w.plik),
                      mtime_ms: w.mtime_ms });
        bajtyPaczki += w.rozmiar;
      }
      const cialo = { typ: s.typ, rozmowa: s.id, pliki: paczka };
      if (pierwsza && usun && usun.length) cialo.usun = usun;
      pierwsza = false;
      const odp = await fetchJson(API.wgraj, cialo);
      if (!odp.ok) throw new Error(odp.blad || 'wgrywanie paczki');
      zapisane += odp.zapisane || 0;
      if (odp.odrzucone && odp.odrzucone.length)
        odrzucone = odrzucone.concat(odp.odrzucone);
      s.pliki = odp.pliki; s.bajty = odp.bajty;
      if (postep) postep(Math.min(indeks, wpisy.length), wpisy.length);
      if (indeks >= wpisy.length) break;
    }
    // manifest lokalny = co wysłaliśmy (rozmiar+mtime do wykrywania zmian)
    wpisy.forEach((w) => {
      s.manifestLokalny[w.sciezka] = { rozmiar: w.rozmiar, mtime_ms: w.mtime_ms };
    });
    return { zapisane, odrzucone };
  }

  /* synchronizacja Operator → serwer (przed wysyłką / Odśwież) */
  async function synchronizujDoSerwera(s, wymus) {
    if (s.zrodlo !== 'fsapi' || !s.uchwyt) return;
    const zgoda = await s.uchwyt.queryPermission({ mode: 'read' });
    if (zgoda !== 'granted') {
      if (!wymus) return;
      const nowa = await s.uchwyt.requestPermission({ mode: 'read' });
      if (nowa !== 'granted') throw new Error('Brak zgody na odczyt katalogu.');
    }
    const skanWynik = await skanuj(s.uchwyt);
    const lokalne = {};
    skanWynik.wpisy.forEach((w) => { lokalne[w.sciezka] = w; });
    const zmienione = skanWynik.wpisy.filter((w) => {
      const stary = s.manifestLokalny[w.sciezka];
      return !stary || stary.rozmiar !== w.rozmiar || stary.mtime_ms !== w.mtime_ms;
    });
    const usun = Object.keys(s.manifestLokalny).filter((p) => !lokalne[p]);
    usun.forEach((p) => { delete s.manifestLokalny[p]; });
    if (zmienione.length || usun.length) {
      ustawZajete(s, true, 'synchronizacja…');
      try {
        await wgrajPaczkami(s, zmienione, usun, (n, m) => {
          ustawZajete(s, true, 'wysyłanie ' + n + '/' + m + '…');
        });
      } finally { ustawZajete(s, false); }
    }
    await utrwal(s);
    renderujTyp(s.typ);
  }

  /* synchronizacja zwrotna serwer → Operator (RW) */
  async function uchwytPodkatalogu(korzen, segmenty, tworz) {
    let kat = korzen;
    for (const seg of segmenty)
      kat = await kat.getDirectoryHandle(seg, { create: !!tworz });
    return kat;
  }

  async function zapiszLokalnie(s, sciezka, blob) {
    const segmenty = sciezka.split('/');
    const nazwa = segmenty.pop();
    const kat = await uchwytPodkatalogu(s.uchwyt, segmenty, true);
    const uchwytPliku = await kat.getFileHandle(nazwa, { create: true });
    const zapis = await uchwytPliku.createWritable();
    await zapis.write(blob);
    await zapis.close();
    const plik = await uchwytPliku.getFile();
    s.manifestLokalny[sciezka] = { rozmiar: plik.size, mtime_ms: plik.lastModified };
  }

  async function usunLokalnie(s, sciezka) {
    const segmenty = sciezka.split('/');
    const nazwa = segmenty.pop();
    try {
      const kat = await uchwytPodkatalogu(s.uchwyt, segmenty, false);
      await kat.removeEntry(nazwa);
      return true;
    } catch (e) { return false; }
  }

  async function synchronizujZSerwera(s) {
    if (s.tryb !== 'rw' || s.zrodlo !== 'fsapi' || !s.uchwyt) return;
    const zgoda = await s.uchwyt.queryPermission({ mode: 'readwrite' });
    if (zgoda !== 'granted') { s.uwaga = 'sync zwrotna: wymaga zgody (menu → Odśwież)'; renderujTyp(s.typ); return; }
    const odp = await fetchJson(API.manifest, { typ: s.typ, rozmowa: s.id });
    if (!odp.ok || !odp.aktywne) return;
    const serwerowy = {};
    (odp.manifest || []).forEach((p) => { serwerowy[p.sciezka] = p; });
    let pobrane = 0;
    for (const sciezka of Object.keys(serwerowy)) {
      const nowy = serwerowy[sciezka];
      const stary = s.manifestSerwera[sciezka];
      if (stary && stary.skrot === nowy.skrot) continue;
      // różnica na serwerze — pobierz i zapisz u Operatora
      const url = API.pobierz + '?typ=' + encodeURIComponent(s.typ)
        + '&rozmowa=' + encodeURIComponent(s.id)
        + '&p=' + encodeURIComponent(sciezka);
      try {
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) continue;
        await zapiszLokalnie(s, sciezka, await r.blob());
        pobrane++;
      } catch (e) { /* pojedynczy plik nie blokuje reszty */ }
    }
    // pliki usunięte przez model — pytanie Operatora przed usunięciem lokalnym
    const usuniete = Object.keys(s.manifestSerwera).filter((p) => !serwerowy[p]);
    if (usuniete.length) {
      const lista = usuniete.slice(0, 10).join('\n');
      const dopisek = usuniete.length > 10 ? '\n… i ' + (usuniete.length - 10) + ' więcej' : '';
      if (pytanie('Model usunął ' + usuniete.length + ' plik(ów) w udostępnionym '
          + 'katalogu:\n\n' + lista + dopisek
          + '\n\nUsunąć je także z Twojego komputera?\n'
          + '(„Anuluj" zachowa pliki lokalnie — wrócą na serwer przy następnej synchronizacji.)')) {
        for (const p of usuniete) {
          if (await usunLokalnie(s, p)) delete s.manifestLokalny[p];
        }
      } else {
        usuniete.forEach((p) => { delete s.manifestLokalny[p]; });
      }
    }
    s.manifestSerwera = serwerowy;
    s.pliki = odp.pliki; s.bajty = odp.bajty;
    if (pobrane) komunikat('Udostępniony katalog: pobrano ' + pobrane + ' zmienionych plików.');
    await utrwal(s);
    renderujTyp(s.typ);
  }

  /* przepływ „Udostępnij katalog" */
  async function udostepnijPelne(typ, id, tryb) {
    const uchwyt = await window.showDirectoryPicker({
      mode: tryb === 'rw' ? 'readwrite' : 'read',
    });
    const s = {
      klucz: klucz(typ, id), typ, id, uchwyt, nazwa: uchwyt.name,
      tryb, zrodlo: 'fsapi', pliki: 0, bajty: 0,
      manifestSerwera: {}, manifestLokalny: {}, zajete: false, uwaga: '',
    };
    ustawStan(s);
    ustawZajete(s, true, 'skanowanie…');
    try {
      const wynik = await skanuj(uchwyt);
      const zal = await fetchJson(API.zaloz,
        { typ, rozmowa: id, nazwa: uchwyt.name, tryb });
      if (!zal.ok) throw new Error(zal.blad || 'założenie udostępnienia');
      s.nazwa = zal.nazwa;
      const rezultat = await wgrajPaczkami(s, wynik.wpisy, [], (n, m) => {
        ustawZajete(s, true, 'wysyłanie ' + n + '/' + m + '…');
      });
      const man = await fetchJson(API.manifest, { typ, rozmowa: id });
      if (man.ok && man.aktywne) {
        s.manifestSerwera = {};
        (man.manifest || []).forEach((p) => { s.manifestSerwera[p.sciezka] = p; });
        s.pliki = man.pliki; s.bajty = man.bajty;
      }
      await utrwal(s);
      let info = 'Udostępniono „' + s.nazwa + '": ' + s.pliki + ' plików ('
        + rozmiarTekst(s.bajty) + '), tryb ' + s.tryb.toUpperCase() + '.';
      if (wynik.pominiete) info += ' Pominięto ' + wynik.pominiete
        + ' pozycji (czarna lista katalogów / pliki wykonywalne).';
      if (rezultat.odrzucone.length) info += ' Serwer odrzucił '
        + rezultat.odrzucone.length + ' plików.';
      komunikat(info);
    } catch (e) {
      usunStan(typ, id);
      await fetchJson(API.odlacz, { typ, rozmowa: id });
      throw e;
    } finally {
      const st = stanU(typ, id);
      if (st) ustawZajete(st, false);
      renderujTyp(typ);
    }
  }

  async function udostepnijZrzut(typ, id, pliki) {
    if (!pliki || !pliki.length) return;
    const pierwsza = String(pliki[0].webkitRelativePath || '').split('/')[0];
    const nazwa = pierwsza || 'katalog';
    const wpisy = [];
    let bajty = 0, pominiete = 0;
    for (const plik of Array.prototype.slice.call(pliki)) {
      const wzgledna = String(plik.webkitRelativePath || plik.name)
        .split('/').slice(1).join('/') || plik.name;
      if (sciezkaZabroniona(wzgledna)) { pominiete++; continue; }
      wpisy.push({ sciezka: wzgledna, plik, rozmiar: plik.size,
                   mtime_ms: plik.lastModified });
      bajty += plik.size;
      if (wpisy.length > LIMIT_PLIKOW)
        throw new Error('Katalog przekracza limit ' + LIMIT_PLIKOW + ' plików.');
      if (bajty > LIMIT_LACZNY_B)
        throw new Error('Katalog przekracza limit ' + rozmiarTekst(LIMIT_LACZNY_B) + '.');
    }
    const s = {
      klucz: klucz(typ, id), typ, id, uchwyt: null, nazwa,
      tryb: 'ro', zrodlo: 'zrzut', pliki: 0, bajty: 0,
      manifestSerwera: {}, manifestLokalny: {}, zajete: false, uwaga: '',
    };
    ustawStan(s);
    ustawZajete(s, true, 'wysyłanie…');
    try {
      const zal = await fetchJson(API.zaloz, { typ, rozmowa: id, nazwa, tryb: 'ro' });
      if (!zal.ok) throw new Error(zal.blad || 'założenie udostępnienia');
      s.nazwa = zal.nazwa;
      await wgrajPaczkami(s, wpisy, [], (n, m) => {
        ustawZajete(s, true, 'wysyłanie ' + n + '/' + m + '…');
      });
      await utrwal(s);
      let info = 'Udostępniono „' + s.nazwa + '" (zrzut RO): ' + s.pliki
        + ' plików (' + rozmiarTekst(s.bajty) + ').';
      if (pominiete) info += ' Pominięto ' + pominiete + ' pozycji.';
      komunikat(info);
    } catch (e) {
      usunStan(typ, id);
      await fetchJson(API.odlacz, { typ, rozmowa: id });
      throw e;
    } finally {
      const st = stanU(typ, id);
      if (st) ustawZajete(st, false);
      renderujTyp(typ);
    }
  }

  function ustawStan(s) { stany[s.klucz] = s; }
  function usunStan(typ, id) { delete stany[klucz(typ, id)]; }
  function ustawZajete(s, zajete, uwaga) {
    s.zajete = !!zajete;
    s.uwaga = uwaga || '';
    renderujTyp(s.typ);
  }

  /* odtwarzanie stanu po odświeżeniu strony */
  const wczytane = {};   // klucz → true (jednokrotne odtworzenie)
  async function odtworz(typ, id) {
    const k = klucz(typ, id);
    if (wczytane[k]) return;
    wczytane[k] = true;
    const [rekord, odp] = await Promise.all([
      bazaOdczyt(k), fetchJson(API.stan, { typ, rozmowa: id }),
    ]);
    if (!odp.ok || !odp.aktywne) {
      if (rekord) bazaUsun(k);
      return;
    }
    const s = {
      klucz: k, typ, id,
      uchwyt: (rekord && rekord.uchwyt) || null,
      nazwa: odp.nazwa, tryb: odp.tryb,
      zrodlo: (rekord && rekord.zrodlo) || (rekord && rekord.uchwyt ? 'fsapi' : 'zrzut'),
      pliki: odp.pliki, bajty: odp.bajty,
      manifestSerwera: (rekord && rekord.manifestSerwera) || {},
      manifestLokalny: (rekord && rekord.manifestLokalny) || {},
      zajete: false, uwaga: '',
    };
    if (s.uchwyt) {
      try {
        const zgoda = await s.uchwyt.queryPermission({
          mode: s.tryb === 'rw' ? 'readwrite' : 'read' });
        if (zgoda !== 'granted') s.uwaga = 'kliknij plakietkę, aby ponowić zgodę na dostęp';
      } catch (e) { s.uchwyt = null; s.zrodlo = 'zrzut'; }
    }
    ustawStan(s);
    renderujTyp(typ);
  }

  /* haki dla gospodarzy */
  function przedWyslaniem(typ, id, cialo) {
    const s = stanU(typ, id);
    if (!s) return Promise.resolve();
    if (cialo && typeof cialo === 'object') cialo.udostepnienie = id;
    if (s.zajete || s.zrodlo !== 'fsapi' || !s.uchwyt) return Promise.resolve();
    return synchronizujDoSerwera(s, false).catch((e) => {
      s.uwaga = 'synchronizacja: ' + String((e && e.message) || e);
      renderujTyp(typ);
    });
  }

  function poOdpowiedzi(typ, id) {
    const s = stanU(typ, id);
    if (!s || s.zajete) return;
    synchronizujZSerwera(s).catch((e) => {
      s.uwaga = 'sync zwrotna: ' + String((e && e.message) || e);
      renderujTyp(typ);
    });
  }

  /* UI: styl, przycisk, plakietka, menu */
  const css = document.createElement('style');
  css.id = 'dcu-css';
  css.textContent = `
  .dcu-pas{display:none;align-items:center;gap:6px;margin:0 0 6px;flex-wrap:wrap}
  .dcu-pas.widoczny{display:flex}
  .dcu-plakietka{display:inline-flex;align-items:center;gap:6px;max-width:100%;
    border:1px solid var(--border,#E8E6E2);background:var(--gold-ghost,#F7F5F0);
    color:var(--text,#1A1A24);border-radius:var(--dp-r-kontrolka);padding:3px 8px;
    font:500 var(--dn-fs-sm)/1.4 var(--ff,'Inter',sans-serif);cursor:pointer;
    transition:border-color .15s,box-shadow .15s}
  .dcu-plakietka:hover{border-color:var(--gold,#B5A17C);
    box-shadow:0 0 0 3px rgba(181,161,124,.12)}
  .dcu-plakietka .dcu-ik{display:inline-flex;width:14px;height:14px;color:var(--gold-dark,#8A7A58)}
  .dcu-plakietka .dcu-ik svg{width:100%;height:100%}
  .dcu-nazwa{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dcu-info{color:var(--text-3,#6E6E7A);font-weight:400}
  .dcu-tryb{border-radius:var(--dp-r-mikro);padding:1px 6px;font:700 var(--dn-fs-xs)/1.5 var(--ff,'Inter',sans-serif);
    letter-spacing:.4px}
  .dcu-tryb.ro{background:var(--card,#fff);color:var(--text-3,#6E6E7A);
    border:1px solid var(--border,#E8E6E2)}
  .dcu-tryb.rw{background:var(--forest,#0C1F14);color:var(--gold-light,#E0D0A8)}
  .dcu-uwaga{color:#A15C2F;font:400 var(--dn-fs-xs)/1.4 var(--ff,'Inter',sans-serif)}
  .dcu-menu{position:fixed;z-index:calc(var(--dn-warstwa-powiadomienie) + 4);min-width:230px;
    background:var(--card,#fff);border:1px solid var(--border,#E8E6E2);
    border-radius:var(--dp-r-karta);box-shadow:0 12px 32px rgba(12,31,20,.18);
    padding:6px;font:400 var(--dn-fs-base)/1.5 var(--ff,'Inter',sans-serif);color:var(--text,#1A1A24)}
  .dcu-menu .dcu-tytul{padding:6px 10px 4px;font-weight:600;font-size:var(--dn-fs-sm);
    color:var(--text-3,#6E6E7A);border-bottom:1px solid var(--border,#E8E6E2);
    margin-bottom:4px;word-break:break-all}
  .dcu-menu button{display:flex;width:100%;text-align:left;gap:8px;align-items:center;
    border:none;background:none;border-radius:var(--dp-r-kontrolka);padding:7px 10px;cursor:pointer;
    color:inherit;font:inherit}
  .dcu-menu button:hover{background:var(--gold-ghost,#F7F5F0);color:var(--gold-dark,#8A7A58)}
  .dcu-menu button:disabled{opacity:.45;cursor:default}
  .dcu-menu .dcu-stopka{padding:5px 10px 3px;font-size:var(--dn-fs-xs);color:var(--text-3,#6E6E7A);
    border-top:1px solid var(--border,#E8E6E2);margin-top:4px}
  `;
  document.head.appendChild(css);

  const IK_FOLDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
  const IK_FOLDER_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><path d="M12 10v6M9 13h6"/></svg>';

  function zamknijMenu() {
    const m = document.querySelector('.dcu-menu');
    if (m) m.remove();
    document.removeEventListener('mousedown', naKlikPozaMenu, true);
    document.removeEventListener('keydown', naEscMenu, true);
  }
  function naKlikPozaMenu(e) {
    const m = document.querySelector('.dcu-menu');
    if (m && !m.contains(e.target)) zamknijMenu();
  }
  function naEscMenu(e) { if (e.key === 'Escape') zamknijMenu(); }

  function pozycjonujMenu(menu, kotwica) {
    document.body.appendChild(menu);
    const r = kotwica.getBoundingClientRect();
    const wys = menu.offsetHeight, szer = menu.offsetWidth;
    let x = Math.min(r.left, window.innerWidth - szer - 8);
    let y = (r.top - wys - 6 > 8) ? r.top - wys - 6 : r.bottom + 6;
    menu.style.left = Math.max(8, x) + 'px';
    menu.style.top = Math.max(8, y) + 'px';
    document.addEventListener('mousedown', naKlikPozaMenu, true);
    document.addEventListener('keydown', naEscMenu, true);
  }

  function pozycjaMenu(etykieta, akcja, wylaczony) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = etykieta;
    if (wylaczony) b.disabled = true;
    else b.addEventListener('click', () => { zamknijMenu(); akcja(); });
    return b;
  }

  /* menu wyboru trybu przy udostępnianiu */
  function menuWyboruTrybu(typ, punkt, kotwica) {
    zamknijMenu();
    const id = punkt.idRozmowy();
    if (!id) { komunikat('Brak aktywnej rozmowy.', 'warn'); return; }
    const menu = document.createElement('div');
    menu.className = 'dcu-menu';
    const t = document.createElement('div');
    t.className = 'dcu-tytul';
    t.textContent = 'Udostępnij katalog z tego komputera';
    menu.appendChild(t);
    if (WSPARCIE_PELNE) {
      menu.appendChild(pozycjaMenu('Tylko odczyt (RO)', () => {
        udostepnijPelne(typ, id, 'ro').catch(bladUdostepniania);
      }));
      menu.appendChild(pozycjaMenu('Odczyt i zapis (RW)', () => {
        udostepnijPelne(typ, id, 'rw').catch(bladUdostepniania);
      }));
    } else {
      menu.appendChild(pozycjaMenu('Wgraj katalog (tylko RO — zrzut)', () => {
        komunikat(KOMUNIKAT_FALLBACK, 'warn');
        punkt.inputZrzutu.click();
      }));
    }
    const st = document.createElement('div');
    st.className = 'dcu-stopka';
    st.textContent = 'Limit ' + rozmiarTekst(LIMIT_LACZNY_B) + ' / '
      + LIMIT_PLIKOW + ' plików · pomijane: ' + KATALOGI_POMIJANE.join(', ')
      + ' · bez plików wykonywalnych';
    menu.appendChild(st);
    pozycjonujMenu(menu, kotwica);
  }
  function bladUdostepniania(e) {
    if (e && (e.name === 'AbortError')) return;   // Operator anulował picker
    komunikat('Udostępnianie: ' + String((e && e.message) || e), 'warn');
  }

  /* menu plakietki aktywnego udostępnienia */
  function menuPlakietki(s, kotwica) {
    zamknijMenu();
    const menu = document.createElement('div');
    menu.className = 'dcu-menu';
    const t = document.createElement('div');
    t.className = 'dcu-tytul';
    t.textContent = s.nazwa + ' · ' + s.pliki + ' plików ('
      + rozmiarTekst(s.bajty) + ') · ' + s.tryb.toUpperCase()
      + (s.zrodlo === 'zrzut' ? ' · zrzut jednorazowy' : '');
    menu.appendChild(t);
    const pelne = (s.zrodlo === 'fsapi' && s.uchwyt);
    menu.appendChild(pozycjaMenu(
      s.tryb === 'ro' ? 'Przełącz na odczyt i zapis (RW)' : 'Przełącz na tylko odczyt (RO)',
      () => { przelaczTryb(s).catch((e) => komunikat('Tryb: ' + e.message, 'warn')); },
      !pelne));
    menu.appendChild(pozycjaMenu('Odśwież (wyślij i pobierz zmiany)', () => {
      odswiez(s).catch((e) => komunikat('Odśwież: ' + e.message, 'warn'));
    }, !pelne || s.zajete));
    menu.appendChild(pozycjaMenu('Odłącz (usuń kopię z serwera)', () => {
      odlacz(s).catch((e) => komunikat('Odłącz: ' + e.message, 'warn'));
    }));
    if (!pelne) {
      const st = document.createElement('div');
      st.className = 'dcu-stopka';
      st.textContent = s.zrodlo === 'zrzut'
        ? 'Zrzut jednorazowy: bez odświeżania i synchronizacji zwrotnej.'
        : 'Brak uchwytu katalogu w tej przeglądarce.';
      menu.appendChild(st);
    }
    pozycjonujMenu(menu, kotwica);
  }

  async function przelaczTryb(s) {
    const nowy = s.tryb === 'ro' ? 'rw' : 'ro';
    if (nowy === 'rw' && s.uchwyt) {
      const zgoda = await s.uchwyt.requestPermission({ mode: 'readwrite' });
      if (zgoda !== 'granted')
        throw new Error('Brak zgody na zapis w katalogu — tryb RW wymaga zgody przeglądarki.');
    }
    const odp = await fetchJson(API.tryb, { typ: s.typ, rozmowa: s.id, tryb: nowy });
    if (!odp.ok) throw new Error(odp.blad || 'przełączenie trybu');
    s.tryb = nowy;
    await utrwal(s);
    renderujTyp(s.typ);
    komunikat('Udostępnienie „' + s.nazwa + '": tryb ' + nowy.toUpperCase() + '.');
  }

  async function odswiez(s) {
    await synchronizujDoSerwera(s, true);
    if (s.tryb === 'rw') await synchronizujZSerwera(s);
    komunikat('Udostępnienie „' + s.nazwa + '" odświeżone: ' + s.pliki
      + ' plików (' + rozmiarTekst(s.bajty) + ').');
  }

  async function odlacz(s) {
    const odp = await fetchJson(API.odlacz, { typ: s.typ, rozmowa: s.id });
    if (!odp.ok) throw new Error(odp.blad || 'odłączenie');
    usunStan(s.typ, s.id);
    await bazaUsun(s.klucz);
    delete wczytane[s.klucz];
    renderujTyp(s.typ);
    komunikat('Udostępnienie „' + s.nazwa + '" odłączone — kopia usunięta z serwera.');
  }

  /* montaż i renderowanie */
  function renderujTyp(typ) {
    (punkty[typ] || []).forEach((punkt) => {
      const id = punkt.idRozmowy();
      const s = id ? stanU(typ, id) : null;
      const pas = punkt.pas;
      pas.textContent = '';
      pas.classList.toggle('widoczny', !!s);
      if (!s) return;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'dcu-plakietka';
      chip.title = 'Katalog udostępniony modelowi — kliknij: przełącz RO/RW, Odśwież, Odłącz';
      const ik = document.createElement('span');
      ik.className = 'dcu-ik';
      ik.innerHTML = IK_FOLDER;
      chip.appendChild(ik);
      const nazwa = document.createElement('span');
      nazwa.className = 'dcu-nazwa';
      nazwa.textContent = s.nazwa;
      chip.appendChild(nazwa);
      const info = document.createElement('span');
      info.className = 'dcu-info';
      info.textContent = s.zajete ? (s.uwaga || 'pracuję…')
        : s.pliki + ' plików · ' + rozmiarTekst(s.bajty);
      chip.appendChild(info);
      const tryb = document.createElement('span');
      tryb.className = 'dcu-tryb ' + s.tryb;
      tryb.textContent = s.tryb.toUpperCase();
      chip.appendChild(tryb);
      chip.addEventListener('click', async () => {
        if (s.zajete) return;
        // wygasła zgoda przeglądarki → najpierw ponowienie (gest Operatora)
        if (s.uchwyt) {
          try {
            const trybZgody = s.tryb === 'rw' ? 'readwrite' : 'read';
            if (await s.uchwyt.queryPermission({ mode: trybZgody }) !== 'granted')
              await s.uchwyt.requestPermission({ mode: trybZgody });
            s.uwaga = '';
          } catch (e) { /* menu i tak się przyda */ }
        }
        menuPlakietki(s, chip);
      });
      pas.appendChild(chip);
      if (s.uwaga && !s.zajete) {
        const u = document.createElement('span');
        u.className = 'dcu-uwaga';
        u.textContent = s.uwaga;
        pas.appendChild(u);
      }
    });
  }

  function zamontuj(opcje) {
    const typ = opcje.typ;
    if (!typ || !opcje.pasek || !opcje.gniazdo
        || typeof opcje.idRozmowy !== 'function') return;
    const punkt = { idRozmowy: opcje.idRozmowy, ostatnieId: '' };

    // przycisk „Udostępnij katalog" obok spinacza (klasa gospodarza)
    const przycisk = document.createElement('button');
    przycisk.type = 'button';
    przycisk.className = opcje.klasaPrzycisku
      || (typ === 'czat' ? 'dcz-nrz' : 'ea-spinacz');
    przycisk.title = 'Udostępnij katalog z tego komputera modelowi (RO/RW)'
      + (WSPARCIE_PELNE ? '' : ' — ta przeglądarka: tylko jednorazowy zrzut RO');
    const ikona = document.createElement('span');
    ikona.className = 'dcu-ik';
    ikona.style.cssText = 'display:inline-flex;width:15px;height:15px';
    ikona.innerHTML = IK_FOLDER_PLUS;
    przycisk.appendChild(ikona);
    przycisk.addEventListener('click', () => {
      const id = punkt.idRozmowy();
      const s = id ? stanU(typ, id) : null;
      if (s) menuPlakietki(s, przycisk);
      else menuWyboruTrybu(typ, punkt, przycisk);
    });
    if (opcje.przed && opcje.pasek.querySelector(opcje.przed))
      opcje.pasek.insertBefore(przycisk, opcje.pasek.querySelector(opcje.przed));
    else opcje.pasek.appendChild(przycisk);

    // fallback: <input webkitdirectory> (Firefox/Safari — zrzut RO)
    const inputZrzutu = document.createElement('input');
    inputZrzutu.type = 'file';
    inputZrzutu.setAttribute('aria-label', 'Zrzut ekranu do dołączenia');
    inputZrzutu.style.display = 'none';
    inputZrzutu.setAttribute('webkitdirectory', '');
    inputZrzutu.addEventListener('change', () => {
      const id = punkt.idRozmowy();
      if (id && inputZrzutu.files && inputZrzutu.files.length)
        udostepnijZrzut(typ, id, inputZrzutu.files).catch(bladUdostepniania);
      inputZrzutu.value = '';
    });
    opcje.gniazdo.appendChild(inputZrzutu);
    punkt.inputZrzutu = inputZrzutu;
    punkt.przycisk = przycisk;

    // plakietka nad polem wiadomości
    const pas = document.createElement('div');
    pas.className = 'dcu-pas';
    const pole = opcje.gniazdo.querySelector('textarea');
    if (pole) opcje.gniazdo.insertBefore(pas, pole);
    else opcje.gniazdo.insertBefore(pas, opcje.gniazdo.firstChild);
    punkt.pas = pas;

    (punkty[typ] = punkty[typ] || []).push(punkt);

    // odtworzenie stanu aktywnej rozmowy + reakcja na przełączenie rozmowy
    // P2-31: karta w tle nie budzi sie co 2 s. Sam doglad jest tani (odczyt
    // lokalnego id), ale po zmianie rozmowy pociaga odtworz() -> zadania HTTP.
    const doglad = () => {
      if (document.hidden) return;
      const id = punkt.idRozmowy();
      if (!id) return;
      if (id !== punkt.ostatnieId) {
        punkt.ostatnieId = id;
        odtworz(typ, id).then(() => renderujTyp(typ));
      }
    };
    doglad();
    setInterval(doglad, 2000);
    document.addEventListener('visibilitychange', doglad);   // P2-31: nadrobienie po powrocie
  }

  window.DanacoUdostepnienia = {
    zamontuj,
    przedWyslaniem,
    poOdpowiedzi,
  };
})();
