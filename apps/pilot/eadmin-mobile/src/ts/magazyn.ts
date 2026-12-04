// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Trwały magazyn klucz→wartość (asynchroniczny).
// Ścieżka natywna: @capacitor/preferences przez most window.Capacitor.Plugins.
// Fallback (przeglądarka DEV / brak wtyczki): localStorage.
//
// Preferences na Androidzie zapisuje do SharedPreferences — trwalej niż
// localStorage w WebView (który system może wyczyścić przy braku miejsca).
import type { WtyczkaPreferences } from './typy.js';

function most(): WtyczkaPreferences | null {
  return window.Capacitor?.Plugins?.Preferences ?? null;
}

export async function odczytaj(klucz: string): Promise<string | null> {
  const p = most();
  if (p) {
    try {
      const wynik = await p.get({ key: klucz });
      return wynik.value;
    } catch { /* spróbuj fallbacku */ }
  }
  try { return localStorage.getItem(klucz); } catch { return null; }
}

export async function zapisz(klucz: string, wartosc: string): Promise<void> {
  const p = most();
  if (p) {
    try { await p.set({ key: klucz, value: wartosc }); return; } catch { /* fallback */ }
  }
  try { localStorage.setItem(klucz, wartosc); } catch { /* ignoruj */ }
}

export async function usun(klucz: string): Promise<void> {
  const p = most();
  if (p) {
    try { await p.remove({ key: klucz }); return; } catch { /* fallback */ }
  }
  try { localStorage.removeItem(klucz); } catch { /* ignoruj */ }
}
