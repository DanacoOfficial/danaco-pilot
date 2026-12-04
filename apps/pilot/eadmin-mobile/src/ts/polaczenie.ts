// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Łącznik WebSocket do rdzenia danaco-eadmin-core.
// Odpowiada za: uzgodnienie + autoryzację tokenem, automatyczny reconnect
// z narastającym opóźnieniem, kolejkę poleceń offline oraz keepalive ping.
//
// Zdarzenia (CustomEvent) emitowane do UI:
//   'stan'       detail: StanPolaczenia
//   'zdarzenie'  detail: ZdarzenieRdzenia (surowa wiadomość z rdzenia)
//   'log'        detail: string (komunikat diagnostyczny/systemowy)
import type {
  Ustawienia, StanPolaczenia, WiadomoscWychodzaca, ZdarzenieRdzenia
} from './typy.js';
import {
  utworzGniazdo, gniazdoNatywneDostepne, STAN_GNIAZDA, type GniazdoLike
} from './gniazdo.js';

const OPOZNIENIA_MS = [1000, 2000, 5000, 10000, 20000, 30000];
const KEEPALIVE_MS = 25000;

export class Rdzen extends EventTarget {
  private ustawienia: Ustawienia;
  private ws: GniazdoLike | null = null;
  private stan: StanPolaczenia = 'rozlaczony';
  private probaReconnect = 0;
  private chcePolaczenie = false;
  private timerReconnect: number | null = null;
  private timerPing: number | null = null;
  private kolejkaOffline: WiadomoscWychodzaca[] = [];

  constructor(ustawienia: Ustawienia) {
    super();
    this.ustawienia = ustawienia;
  }

  get stanPolaczenia(): StanPolaczenia { return this.stan; }
  get liczbaWKolejce(): number { return this.kolejkaOffline.length; }

  aktualizujUstawienia(u: Ustawienia): void {
    this.ustawienia = u;
  }

  /** Nawiąż połączenie (i podtrzymuj je automatycznie). */
  polacz(): void {
    this.chcePolaczenie = true;
    this.probaReconnect = 0;
    this.otworz();
  }

  /** Rozłącz na życzenie (zatrzymuje też reconnect). */
  rozlacz(): void {
    this.chcePolaczenie = false;
    this.wyczyscTimery();
    if (this.ws) {
      try { this.ws.close(1000, 'zamknięcie na życzenie'); } catch { /* ignoruj */ }
    }
    this.ws = null;
    this.ustawStan('rozlaczony');
  }

  /** Ponowne połączenie po zmianie ustawień (adres/token). */
  polaczPonownie(): void {
    this.wyczyscTimery();
    if (this.ws) { try { this.ws.close(); } catch { /* ignoruj */ } this.ws = null; }
    this.probaReconnect = 0;
    this.polacz();
  }

  /* --------------------------- Wysyłanie ---------------------------- */

  /** Zleć polecenie do rdzenia (z kolejkowaniem offline). */
  wyslijPolecenie(tekst: string): void {
    const katalog = this.ustawienia.katalog?.trim();
    const wiad: WiadomoscWychodzaca = katalog
      ? { typ: 'polecenie', tekst, katalog }
      : { typ: 'polecenie', tekst };
    this.wyslij(wiad);
  }

  poprosStop(): void { this.wyslij({ typ: 'stop' }, true); }
  poprosStan(): void { this.wyslij({ typ: 'stan' }, true); }
  poprosHistorie(): void { this.wyslij({ typ: 'historia' }, true); }

  private wyslij(wiad: WiadomoscWychodzaca, tylkoGdyPolaczony = false): void {
    if (this.ws && this.stan === 'polaczony' && this.ws.readyState === STAN_GNIAZDA.OTWARTE) {
      this.ws.send(JSON.stringify(wiad));
      return;
    }
    if (tylkoGdyPolaczony) {
      this.log('Pominięto — brak połączenia.');
      return;
    }
    // Kolejkuj polecenia użytkownika na czas offline.
    this.kolejkaOffline.push(wiad);
    this.log(`Offline — polecenie w kolejce (${this.kolejkaOffline.length}). Wyślę po połączeniu.`);
    if (this.chcePolaczenie && this.stan === 'rozlaczony') this.otworz();
  }

  private oproznijKolejke(): void {
    if (!this.kolejkaOffline.length) return;
    const doWyslania = this.kolejkaOffline.splice(0);
    this.log(`Połączono — wysyłam ${doWyslania.length} zaległych poleceń.`);
    for (const wiad of doWyslania) {
      if (this.ws && this.ws.readyState === STAN_GNIAZDA.OTWARTE) {
        this.ws.send(JSON.stringify(wiad));
      }
    }
  }

  /* --------------------------- Połączenie --------------------------- */

  private otworz(): void {
    if (this.ws && (this.ws.readyState === STAN_GNIAZDA.OTWARTE || this.ws.readyState === STAN_GNIAZDA.LACZENIE)) {
      return;
    }
    const adres = this.ustawienia.adres?.trim();
    if (!adres) { this.ustawStan('blad'); this.log('Brak adresu rdzenia — uzupełnij w Ustawieniach.'); return; }

    // Rdzeń wymaga mTLS: bez natywnego gniazda TLS (wtyczka GniazdoTls) nie
    // przedstawimy certyfikatu klienta — uprzedź użytkownika czytelnie.
    if (adres.startsWith('wss://') && !gniazdoNatywneDostepne()) {
      this.log('Uwaga: brak natywnego gniazda TLS — rdzeń wymaga certyfikatu klienta (mTLS), połączenie może zostać odrzucone.');
    }

    this.ustawStan('laczenie');
    try {
      this.ws = utworzGniazdo(adres);
    } catch (e) {
      this.log('Błędny adres WebSocket: ' + String(e));
      this.ustawStan('blad');
      this.zaplanujReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.ustawStan('autoryzacja');
      this.ws?.send(JSON.stringify({ typ: 'uwierzytelnij', token: this.ustawienia.token }));
    };

    this.ws.onmessage = (ev: { data: unknown }) => this.obsluzWiadomosc(ev);

    this.ws.onerror = () => {
      this.log('Błąd połączenia WebSocket.');
    };

    this.ws.onclose = (ev: { code: number }) => {
      this.zatrzymajPing();
      this.ws = null;
      if (!this.chcePolaczenie) { this.ustawStan('rozlaczony'); return; }
      this.ustawStan(this.stan === 'blad' ? 'blad' : 'rozlaczony');
      this.log(`Rozłączono (kod ${ev.code}). Ponawiam…`);
      this.zaplanujReconnect();
    };
  }

  private obsluzWiadomosc(ev: { data: unknown }): void {
    let dane: ZdarzenieRdzenia;
    try {
      dane = JSON.parse(String(ev.data)) as ZdarzenieRdzenia;
    } catch {
      this.log('Otrzymano niepoprawny JSON z rdzenia.');
      return;
    }

    // Zakończenie uzgodnienia autoryzacji.
    if (dane.typ === 'powitanie') {
      const ok = (dane as { ok?: boolean }).ok;
      if (ok) {
        this.probaReconnect = 0;
        this.ustawStan('polaczony');
        this.uruchomPing();
        this.oproznijKolejke();
      } else {
        this.ustawStan('blad');
      }
    } else if (dane.typ === 'blad' && (dane as { kod?: string }).kod === 'autoryzacja') {
      // Zły token — nie ma sensu ponawiać w kółko.
      this.chcePolaczenie = false;
      this.ustawStan('blad');
      this.log('Autoryzacja odrzucona — sprawdź token w Ustawieniach.');
    }

    // Przekaż każde zdarzenie do UI.
    this.dispatchEvent(new CustomEvent('zdarzenie', { detail: dane }));
  }

  private zaplanujReconnect(): void {
    if (!this.chcePolaczenie || this.timerReconnect !== null) return;
    const opoznienie = OPOZNIENIA_MS[Math.min(this.probaReconnect, OPOZNIENIA_MS.length - 1)];
    this.probaReconnect += 1;
    this.timerReconnect = window.setTimeout(() => {
      this.timerReconnect = null;
      if (this.chcePolaczenie) this.otworz();
    }, opoznienie);
  }

  private uruchomPing(): void {
    this.zatrzymajPing();
    this.timerPing = window.setInterval(() => {
      if (this.ws && this.ws.readyState === STAN_GNIAZDA.OTWARTE) {
        this.ws.send(JSON.stringify({ typ: 'ping' }));
      }
    }, KEEPALIVE_MS);
  }

  private zatrzymajPing(): void {
    if (this.timerPing !== null) { clearInterval(this.timerPing); this.timerPing = null; }
  }

  private wyczyscTimery(): void {
    if (this.timerReconnect !== null) { clearTimeout(this.timerReconnect); this.timerReconnect = null; }
    this.zatrzymajPing();
  }

  private ustawStan(nowy: StanPolaczenia): void {
    if (this.stan === nowy) return;
    this.stan = nowy;
    this.dispatchEvent(new CustomEvent('stan', { detail: nowy }));
  }

  private log(tekst: string): void {
    this.dispatchEvent(new CustomEvent('log', { detail: tekst }));
  }

  /**
   * Jednorazowy test połączenia: nawiąż WS, uwierzytelnij, poczekaj na powitanie.
   * Nie dotyka trwałego łącznika — otwiera i zamyka własne gniazdo.
   */
  static test(adres: string, token: string, limitMs = 8000): Promise<{ ok: boolean; komunikat: string }> {
    return new Promise((resolve) => {
      const cel = adres.trim();
      if (!cel) { resolve({ ok: false, komunikat: 'Brak adresu rdzenia.' }); return; }

      let ws: GniazdoLike;
      let zakonczone = false;
      let timer = 0;
      const zakoncz = (ok: boolean, komunikat: string): void => {
        if (zakonczone) return;
        zakonczone = true;
        if (timer) clearTimeout(timer);
        try { ws.close(); } catch { /* ignoruj */ }
        resolve({ ok, komunikat });
      };

      try {
        ws = utworzGniazdo(cel);
      } catch (e) {
        resolve({ ok: false, komunikat: 'Błędny adres WebSocket: ' + String(e) });
        return;
      }

      timer = window.setTimeout(() => zakoncz(false, 'Przekroczono czas oczekiwania na rdzeń.'), limitMs);

      ws.onopen = () => ws.send(JSON.stringify({ typ: 'uwierzytelnij', token }));
      ws.onmessage = (ev: { data: unknown }) => {
        let d: { typ?: string; ok?: boolean; wersja?: string; silnik?: string; kod?: string };
        try { d = JSON.parse(String(ev.data)) as typeof d; } catch { return; }
        if (d.typ === 'powitanie') {
          if (d.ok) zakoncz(true, `Połączono — rdzeń ${d.wersja ?? '?'}, silnik ${d.silnik ?? '?'}.`);
          else zakoncz(false, 'Rdzeń odrzucił połączenie.');
        } else if (d.typ === 'blad' && d.kod === 'autoryzacja') {
          zakoncz(false, 'Autoryzacja odrzucona — sprawdź token.');
        }
      };
      ws.onerror = () => zakoncz(false, 'Nie udało się połączyć z rdzeniem.');
      ws.onclose = () => zakoncz(false, 'Połączenie zamknięte przez rdzeń.');
    });
  }
}
