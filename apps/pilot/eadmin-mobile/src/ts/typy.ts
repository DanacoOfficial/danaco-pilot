// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Wspólne typy aplikacji mobilnej e-Administratora.
// Protokół WebSocket zgodny z danaco-eadmin-core (patrz README rdzenia).

/** Motyw wyglądu aplikacji. */
export type Motyw = 'ciemny' | 'jasny' | 'auto';

/** Ustawienia użytkownika (zapisywane lokalnie). */
export interface Ustawienia {
  adres: string;            // wss://10.66.0.1:8790 (rdzeń wymaga mTLS)
  token: string;           // token współdzielony rdzenia
  katalog: string;         // domyślny katalog roboczy poleceń
  jezykGlosu: string;      // BCP-47, np. pl-PL
  autoWyslij: boolean;     // wyślij po zakończeniu dyktowania
  powiadomienia: boolean;  // powiadomienia o zakończeniu biegu
  biometria: boolean;      // odblokowanie aplikacji biometrią przed dostępem do sesji
  motyw: Motyw;            // wygląd: ciemny / jasny / auto (systemowy)
}

/** Rola pojedynczego wpisu w lokalnym cache'u rozmowy. */
export type RolaWpisu = 'ja' | 'admin' | 'blad';

/** Wpis lokalnego cache'u rozmowy (podgląd offline). */
export interface WpisHistorii {
  rola: RolaWpisu;
  tekst: string;
  czas: number;     // znacznik czasu (ms epoch)
  stopka?: string;  // opcjonalna stopka biegu (czas / tury / koszt)
}

/** Stany łącznika WS. */
export type StanPolaczenia =
  | 'rozlaczony'
  | 'laczenie'
  | 'autoryzacja'
  | 'polaczony'
  | 'blad';

/* ----------------------- Wiadomości KLIENT → RDZEŃ ----------------------- */
export type WiadomoscWychodzaca =
  | { typ: 'uwierzytelnij'; token: string }
  | { typ: 'polecenie'; tekst: string; katalog?: string }
  | { typ: 'stan' }
  | { typ: 'historia' }
  | { typ: 'stop' }
  | { typ: 'ping' };

/* ----------------------- Wiadomości RDZEŃ → KLIENT ----------------------- */
export interface ZdarzenieBazowe { typ: string; [k: string]: unknown; }

export interface ZdPowitanie extends ZdarzenieBazowe {
  typ: 'powitanie'; ok: boolean; wersja: string; silnik: string;
  sesja: string | null; klient: string;
}
export interface ZdBlad extends ZdarzenieBazowe {
  typ: 'blad'; kod: string; komunikat: string; id_biegu?: string;
}
export interface ZdPrzyjeto extends ZdarzenieBazowe {
  typ: 'przyjeto'; id_biegu: string; pozycja_w_kolejce: number;
}
export interface ZdStart extends ZdarzenieBazowe {
  typ: 'start'; id_biegu: string; katalog: string; klient: string;
}
export interface ZdDelta extends ZdarzenieBazowe {
  typ: 'delta' | 'myslenie'; id_biegu: string; tekst: string;
}
export interface ZdNarzedzie extends ZdarzenieBazowe {
  typ: 'narzedzie'; id_biegu: string; nazwa: string; wejscie: unknown;
}
export interface ZdWynik extends ZdarzenieBazowe {
  typ: 'wynik'; id_biegu: string; ok: boolean; tekst: string;
  sesja?: string; koszt_usd?: number; tury?: number; czas_s?: number;
}
export interface ZdPong extends ZdarzenieBazowe { typ: 'pong'; }

/** Pojedynczy bieg w historii zwracanej przez rdzeń (typ:'historia'). */
export interface WpisHistoriiRdzenia {
  id: string;
  polecenie: string;
  katalog?: string;
  klient?: string;
  ok: boolean;
  komunikat: string | null;
  odpowiedz: string | null;
  sesja?: string;
  czas: number;              // znacznik czasu w sekundach (epoch)
}
export interface ZdHistoria extends ZdarzenieBazowe {
  typ: 'historia'; wpisy: WpisHistoriiRdzenia[];
}

export type ZdarzenieRdzenia =
  | ZdPowitanie | ZdBlad | ZdPrzyjeto | ZdStart
  | ZdDelta | ZdNarzedzie | ZdWynik | ZdPong | ZdHistoria | ZdarzenieBazowe;

/* ----------------- Deklaracje natywnego mostu Capacitor ------------------ */
// Wtyczki są udostępniane przez globalny obiekt window.Capacitor w środowisku
// natywnym (Android/iOS). W przeglądarce DEV obiektu brak → używamy fallbacków.
export interface WtyczkaPowiadomienia {
  requestPermissions(): Promise<{ display: string }>;
  schedule(opcje: { notifications: Array<Record<string, unknown>> }): Promise<unknown>;
  registerActionTypes?(opcje: {
    types: Array<{ id: string; actions: Array<{ id: string; title: string }> }>;
  }): Promise<void>;
  createChannel?(opcje: Record<string, unknown>): Promise<void>;
  addListener?(
    zdarzenie: string,
    cb: (dane: unknown) => void
  ): Promise<{ remove: () => void }> | { remove: () => void };
}
/** Trwały magazyn klucz→wartość (@capacitor/preferences). */
export interface WtyczkaPreferences {
  get(opcje: { key: string }): Promise<{ value: string | null }>;
  set(opcje: { key: string; value: string }): Promise<void>;
  remove(opcje: { key: string }): Promise<void>;
}
/** Surowy natywny most wtyczki biometrii (@aparajita/capacitor-biometric-auth). */
export interface WynikSprawdzeniaBiometrii {
  isAvailable: boolean;
  strongBiometryIsAvailable?: boolean;
  biometryType?: number;
  deviceIsSecure?: boolean;
  reason?: string;
  code?: string;
}
export interface WtyczkaBiometria {
  checkBiometry(): Promise<WynikSprawdzeniaBiometrii>;
  internalAuthenticate(opcje: Record<string, unknown>): Promise<void>;
}
/** Zdarzenie natywnego gniazda TLS (wtyczka GniazdoTls). */
export interface ZdarzenieGniazdaTls {
  id: string;          // identyfikator gniazda nadany przez stronę TS
  dane?: string;       // treść wiadomości (zdarzenie 'wiadomosc')
  kod?: number;        // kod zamknięcia (zdarzenie 'zamkniete')
  powod?: string;      // powód zamknięcia
  komunikat?: string;  // opis błędu (zdarzenie 'blad')
}
/**
 * Natywne gniazdo TLS z mTLS (lokalna wtyczka Capacitor, Android).
 * Przedstawia rdzeniowi certyfikat klienta (PKCS#12) i ufa lokalnemu CA Danaco.
 */
export interface WtyczkaGniazdoTls {
  polacz(opcje: { id: string; adres: string }): Promise<void>;
  wyslij(opcje: { id: string; dane: string }): Promise<void>;
  zamknij(opcje: { id: string; kod?: number; powod?: string }): Promise<void>;
  addListener(
    zdarzenie: 'otwarte' | 'wiadomosc' | 'zamkniete' | 'blad',
    cb: (dane: ZdarzenieGniazdaTls) => void
  ): Promise<{ remove: () => void }>;
}
export interface WtyczkaMowa {
  available(): Promise<{ available: boolean }>;
  requestPermissions(): Promise<{ speechRecognition: string }>;
  start(opcje: Record<string, unknown>): Promise<{ matches?: string[] }>;
  stop(): Promise<void>;
  addListener(zdarzenie: string, cb: (dane: { matches?: string[] }) => void): Promise<{ remove: () => void }> | { remove: () => void };
  removeAllListeners?(): Promise<void>;
}
export interface MostCapacitor {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    LocalNotifications?: WtyczkaPowiadomienia;
    SpeechRecognition?: WtyczkaMowa;
    Preferences?: WtyczkaPreferences;
    BiometricAuthNative?: WtyczkaBiometria;
    GniazdoTls?: WtyczkaGniazdoTls;
  };
}

declare global {
  interface Window {
    Capacitor?: MostCapacitor;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    SpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

/** Minimalny interfejs Web Speech API (nie w standardowych typach DOM). */
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((zdarzenie: SpeechRecognitionEventLike) => void) | null;
  onerror: ((zdarzenie: { error: string }) => void) | null;
  onend: (() => void) | null;
}
export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
}
