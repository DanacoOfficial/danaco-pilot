// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/*
 * Biblioteka kliencka WebSocket do rdzenia danaco-eadmin-core (przeglądarka).
 *
 * Wielokrotnego użytku klient dla Danaco Lynx / Danaco Mail / aplikacji
 * mobilnej (webview). Cechy:
 *   - automatyczne uwierzytelnienie tokenem (pole "uwierzytelnij"),
 *   - callbacki na zdarzenia strumienia (delta/wynik/blad/...),
 *   - REKONNEKT z narastającym opóźnieniem (backoff),
 *   - zero zależności (natywne WebSocket API przeglądarki).
 *
 * Działa jako moduł ES (export) oraz jako klasyczny skrypt (globalny
 * window.KlientRdzenia).
 *
 * Przykład:
 *   const k = new KlientRdzenia({ url: 'ws://127.0.0.1:8790/', token: '...' });
 *   k.na('wynik', z => console.log('WYNIK', z.tekst));
 *   k.na('delta', z => dopiszDoUI(z.tekst));
 *   k.polacz();
 *   k.polecenie('napisz PONG');
 */
(function (globalny) {
  'use strict';

  class KlientRdzenia {
    /**
     * @param {Object} opcje
     * @param {string} [opcje.host='127.0.0.1']
     * @param {number} [opcje.port=8790]
     * @param {string} [opcje.url]   pełny ws://.../  (ma pierwszeństwo)
     * @param {string} opcje.token
     * @param {boolean} [opcje.autoRekonnekt=true]
     * @param {number} [opcje.backoffStart=500]  ms
     * @param {number} [opcje.backoffMax=30000]  ms
     * @param {boolean} [opcje.tokenWUrl=false]  token w ?token= zamiast wiadomości
     */
    constructor(opcje) {
      opcje = opcje || {};
      this.host = opcje.host || '127.0.0.1';
      this.port = opcje.port || 8790;
      this.url = opcje.url || ('ws://' + this.host + ':' + this.port + '/');
      this.token = opcje.token || '';
      this.autoRekonnekt = opcje.autoRekonnekt !== false;
      this.backoffStart = opcje.backoffStart || 500;
      this.backoffMax = opcje.backoffMax || 30000;
      this.tokenWUrl = !!opcje.tokenWUrl;

      this._ws = null;
      this._czynny = false;
      this._backoff = this.backoffStart;
      this._timerRekonnekt = null;
      this._obsluga = {};        // typ -> [fn]
      this._obslugaKazdy = [];   // [fn]
      this._obslugaStan = [];    // [fn(stan)]
      this.powitanie = null;
      this.polaczony = false;
    }

    // ── rejestracja callbacków ──────────────────────────────────────────
    na(typ, fn) {
      (this._obsluga[typ] = this._obsluga[typ] || []).push(fn);
      return this;
    }
    naKazde(fn) { this._obslugaKazdy.push(fn); return this; }
    naStan(fn) { this._obslugaStan.push(fn); return this; }

    _emit(zdarzenie) {
      this._obslugaKazdy.forEach(function (f) {
        try { f(zdarzenie); } catch (e) { /* ignoruj */ }
      });
      const lista = this._obsluga[zdarzenie && zdarzenie.typ] || [];
      lista.forEach(function (f) {
        try { f(zdarzenie); } catch (e) { /* ignoruj */ }
      });
    }
    _stan(s) {
      this._obslugaStan.forEach(function (f) {
        try { f(s); } catch (e) { /* ignoruj */ }
      });
    }

    // ── cykl życia ──────────────────────────────────────────────────────
    polacz() {
      this._czynny = true;
      this._otworz();
      return this;
    }

    _otworz() {
      if (!this._czynny) return;
      let url = this.url;
      if (this.tokenWUrl && this.token) {
        url += (url.indexOf('?') >= 0 ? '&' : '?') +
               'token=' + encodeURIComponent(this.token);
      }
      this._stan('laczenie');
      let ws;
      try {
        ws = new WebSocket(url);
      } catch (e) {
        this._zaplanujRekonnekt();
        return;
      }
      this._ws = ws;
      const self = this;

      ws.onopen = function () {
        if (!self.tokenWUrl) {
          try {
            ws.send(JSON.stringify({ typ: 'uwierzytelnij', token: self.token }));
          } catch (e) { /* ignoruj */ }
        }
      };

      ws.onmessage = function (ev) {
        let zd;
        try { zd = JSON.parse(ev.data); } catch (e) { return; }
        if (zd && zd.typ === 'powitanie' && zd.ok) {
          self.powitanie = zd;
          self.polaczony = true;
          self._backoff = self.backoffStart;   // reset backoff po sukcesie
          self._stan('polaczony');
        }
        if (zd && zd.typ === 'blad' && zd.kod === 'autoryzacja') {
          self._stan('blad-autoryzacji');
        }
        self._emit(zd);
      };

      ws.onclose = function () {
        self.polaczony = false;
        self._ws = null;
        self._stan('rozlaczony');
        self._zaplanujRekonnekt();
      };

      ws.onerror = function () {
        try { ws.close(); } catch (e) { /* ignoruj */ }
      };
    }

    _zaplanujRekonnekt() {
      if (!this._czynny || !this.autoRekonnekt) return;
      if (this._timerRekonnekt) return;
      const self = this;
      const opoznienie = this._backoff;
      this._stan('rekonnekt');
      this._timerRekonnekt = setTimeout(function () {
        self._timerRekonnekt = null;
        self._backoff = Math.min(self._backoff * 2, self.backoffMax);
        self._otworz();
      }, opoznienie);
    }

    zamknij() {
      this._czynny = false;
      if (this._timerRekonnekt) {
        clearTimeout(this._timerRekonnekt);
        this._timerRekonnekt = null;
      }
      if (this._ws) {
        try { this._ws.close(); } catch (e) { /* ignoruj */ }
        this._ws = null;
      }
      this.polaczony = false;
    }

    // ── wysyłka ─────────────────────────────────────────────────────────
    wyslij(obiekt) {
      if (!this._ws || this._ws.readyState !== 1 /* OPEN */) {
        throw new Error('Brak aktywnego połączenia z rdzeniem.');
      }
      this._ws.send(JSON.stringify(obiekt));
    }

    polecenie(tekst, katalog) {
      const w = { typ: 'polecenie', tekst: tekst };
      if (katalog) w.katalog = katalog;
      this.wyslij(w);
    }
    stan() { this.wyslij({ typ: 'stan' }); }
    zdrowie() { this.wyslij({ typ: 'zdrowie' }); }
    historia() { this.wyslij({ typ: 'historia' }); }
    stop() { this.wyslij({ typ: 'stop' }); }
    pamiecLista() { this.wyslij({ typ: 'pamiec', akcja: 'lista' }); }
    pamiecCzytaj(nazwa) {
      this.wyslij({ typ: 'pamiec', akcja: 'czytaj', nazwa: nazwa });
    }
    pamiecZapisz(nazwa, tresc, opcje) {
      opcje = opcje || {};
      const w = { typ: 'pamiec', akcja: 'zapisz', nazwa: nazwa, tresc: tresc,
                  nadpisz: !!opcje.nadpisz };
      if (opcje.tytul) w.tytul = opcje.tytul;
      this.wyslij(w);
    }
  }

  // Eksport: ES module (jeśli dostępny) oraz globalny (klasyczny skrypt).
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { KlientRdzenia: KlientRdzenia };
  }
  globalny.KlientRdzenia = KlientRdzenia;
})(typeof window !== 'undefined' ? window
   : (typeof globalThis !== 'undefined' ? globalThis : this));
