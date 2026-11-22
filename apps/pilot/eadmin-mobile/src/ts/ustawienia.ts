// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Odczyt/zapis ustawień w localStorage (w webview Capacitor to trwały magazyn).
// Docelowo można podmienić na @capacitor/preferences bez zmiany API tego modułu.
import type { Ustawienia } from './typy.js';

const KLUCZ = 'danaco.eadmin.ustawienia';

export const USTAWIENIA_DOMYSLNE: Ustawienia = {
  // Rdzeń od 2026-07-30 wymaga mTLS — nasłuch to wss:// (czysty ws:// odrzucany).
  adres: 'wss://10.66.0.1:8790',
  token: '',
  katalog: '/danaco-server/danaco-projects',
  jezykGlosu: 'pl-PL',
  autoWyslij: true,
  powiadomienia: true,
  biometria: false,
  motyw: 'ciemny'
};

export function wczytajUstawienia(): Ustawienia {
  try {
    const surowe = localStorage.getItem(KLUCZ);
    if (!surowe) return { ...USTAWIENIA_DOMYSLNE };
    const dane = JSON.parse(surowe) as Partial<Ustawienia>;
    return { ...USTAWIENIA_DOMYSLNE, ...dane };
  } catch {
    return { ...USTAWIENIA_DOMYSLNE };
  }
}

export function zapiszUstawienia(u: Ustawienia): void {
  try {
    localStorage.setItem(KLUCZ, JSON.stringify(u));
  } catch (e) {
    console.warn('[ustawienia] nie udało się zapisać:', e);
  }
}
