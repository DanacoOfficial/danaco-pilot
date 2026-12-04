// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Warstwa gniazda WebSocket z obsługą mTLS (Fala E/z5).
//
// Rdzeń danaco-eadmin-core wymaga od 2026-07-30 mTLS na 8790 (wss + certyfikat
// klienta podpisany lokalnym CA). Przeglądarkowy WebSocket w WebView NIE potrafi
// przedstawić certyfikatu klienta w sposób gwarantowany, dlatego w środowisku
// natywnym (Android) używamy wtyczki Capacitor „GniazdoTls" — natywnego gniazda
// TLS (OkHttp) z wpiętym certem klienta (PKCS#12) i zaufaniem do lokalnego CA.
//
// Wybór implementacji jest przezroczysty dla reszty aplikacji: `utworzGniazdo`
// zwraca obiekt o minimalnym interfejsie zgodnym z WebSocket (GniazdoLike).
import type { WtyczkaGniazdoTls, ZdarzenieGniazdaTls } from './typy.js';

/** Stany gniazda — wartości zgodne z WebSocket.readyState. */
export const STAN_GNIAZDA = {
  LACZENIE: 0,
  OTWARTE: 1,
  ZAMYKANIE: 2,
  ZAMKNIETE: 3
} as const;

/** Minimalny interfejs gniazda używany przez łącznik rdzenia. */
export interface GniazdoLike {
  readonly readyState: number;
  send(dane: string): void;
  close(kod?: number, powod?: string): void;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: ((ev: { code: number }) => void) | null;
}

/* ------------------- Wariant przeglądarkowy (dev / ws) ------------------- */

/** Cienki adapter na natywny WebSocket przeglądarki/WebView. */
class GniazdoPrzegladarkowe implements GniazdoLike {
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;

  private ws: WebSocket;

  constructor(adres: string) {
    this.ws = new WebSocket(adres);
    this.ws.onopen = () => this.onopen?.();
    this.ws.onmessage = (ev: MessageEvent) => this.onmessage?.({ data: ev.data as unknown });
    this.ws.onerror = () => this.onerror?.();
    this.ws.onclose = (ev: CloseEvent) => this.onclose?.({ code: ev.code });
  }

  get readyState(): number { return this.ws.readyState; }
  send(dane: string): void { this.ws.send(dane); }
  close(kod?: number, powod?: string): void { this.ws.close(kod, powod); }
}

/* ---------------- Wariant natywny (Android, wss + mTLS) ------------------ */

let licznikGniazd = 0;

/**
 * Gniazdo przez wtyczkę Capacitor `GniazdoTls` (OkHttp + cert klienta).
 * Zdarzenia wtyczki są globalne per typ — filtrujemy po `id` gniazda.
 */
class GniazdoNatywne implements GniazdoLike {
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;

  private stan: number = STAN_GNIAZDA.LACZENIE;
  private readonly id: string;
  private uchwyty: Array<{ remove: () => void }> = [];

  constructor(private wtyczka: WtyczkaGniazdoTls, adres: string) {
    this.id = `gniazdo-${Date.now()}-${licznikGniazd++}`;
    void this.uruchom(adres);
  }

  get readyState(): number { return this.stan; }

  send(dane: string): void {
    if (this.stan !== STAN_GNIAZDA.OTWARTE) return;
    this.wtyczka.wyslij({ id: this.id, dane }).catch(() => this.onerror?.());
  }

  close(kod = 1000, powod = ''): void {
    if (this.stan === STAN_GNIAZDA.ZAMKNIETE) return;
    this.stan = STAN_GNIAZDA.ZAMYKANIE;
    this.wtyczka.zamknij({ id: this.id, kod, powod }).catch(() => {
      // Zamknięcie „na siłę" — potraktuj jak zamknięte lokalnie.
      this.zakoncz(1006);
    });
  }

  /** Rejestracja nasłuchów zdarzeń wtyczki, potem nawiązanie połączenia. */
  private async uruchom(adres: string): Promise<void> {
    try {
      const nasluch = async (
        zdarzenie: 'otwarte' | 'wiadomosc' | 'zamkniete' | 'blad',
        cb: (d: ZdarzenieGniazdaTls) => void
      ): Promise<void> => {
        const uchwyt = await this.wtyczka.addListener(zdarzenie, cb);
        this.uchwyty.push(uchwyt);
      };

      await nasluch('otwarte', (d) => {
        if (d.id !== this.id) return;
        this.stan = STAN_GNIAZDA.OTWARTE;
        this.onopen?.();
      });
      await nasluch('wiadomosc', (d) => {
        if (d.id !== this.id) return;
        this.onmessage?.({ data: d.dane ?? '' });
      });
      await nasluch('blad', (d) => {
        if (d.id !== this.id) return;
        this.onerror?.();
      });
      await nasluch('zamkniete', (d) => {
        if (d.id !== this.id) return;
        this.zakoncz(d.kod ?? 1006);
      });

      await this.wtyczka.polacz({ id: this.id, adres });
    } catch {
      // Nieudane nawiązanie (np. TLS odrzucony) — zgłoś błąd i zamknij.
      this.onerror?.();
      this.zakoncz(1006);
    }
  }

  private zakoncz(kod: number): void {
    if (this.stan === STAN_GNIAZDA.ZAMKNIETE) return;
    this.stan = STAN_GNIAZDA.ZAMKNIETE;
    for (const u of this.uchwyty.splice(0)) {
      try { u.remove(); } catch { /* ignoruj */ }
    }
    this.onclose?.({ code: kod });
  }
}

/* ------------------------------ Fabryka ---------------------------------- */

/** Czy dostępne jest natywne gniazdo TLS (wtyczka w środowisku natywnym)? */
export function gniazdoNatywneDostepne(): boolean {
  return Boolean(
    window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.GniazdoTls
  );
}

/**
 * Utwórz gniazdo do rdzenia. Dla `wss://` w środowisku natywnym używa wtyczki
 * GniazdoTls (mTLS: cert klienta + lokalne CA); w pozostałych przypadkach
 * przeglądarkowego WebSocketu (który NIE przedstawi certu klienta).
 */
export function utworzGniazdo(adres: string): GniazdoLike {
  const wtyczka = window.Capacitor?.Plugins?.GniazdoTls;
  if (adres.startsWith('wss://') && window.Capacitor?.isNativePlatform?.() && wtyczka) {
    return new GniazdoNatywne(wtyczka, adres);
  }
  return new GniazdoPrzegladarkowe(adres);
}
