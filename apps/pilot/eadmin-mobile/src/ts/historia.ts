// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Trwały lokalny cache historii rozmowy (podgląd offline).
// Rdzeń jest źródłem prawdy (trzyma sesję), ale po ponownym otwarciu aplikacji
// — jeszcze przed połączeniem — chcemy widzieć ostatnią rozmowę. Po połączeniu
// zawartość jest synchronizowana z historią rdzenia (patrz zRdzenia + main.ts).
import type { WpisHistorii, WpisHistoriiRdzenia } from './typy.js';
import { odczytaj, zapisz, usun } from './magazyn.js';

const KLUCZ = 'danaco.eadmin.historia';
const MAX_WPISOW = 200;
const OPOZNIENIE_ZAPISU_MS = 400;

export class HistoriaCache {
  private wpisy: WpisHistorii[] = [];
  private timerZapisu: number | null = null;

  /** Wczytaj cache z magazynu (na starcie aplikacji). */
  async wczytaj(): Promise<WpisHistorii[]> {
    const surowe = await odczytaj(KLUCZ);
    if (!surowe) { this.wpisy = []; return []; }
    try {
      const dane = JSON.parse(surowe) as unknown;
      this.wpisy = Array.isArray(dane) ? (dane as WpisHistorii[]).slice(-MAX_WPISOW) : [];
    } catch {
      this.wpisy = [];
    }
    return this.wpisy.slice();
  }

  biezace(): WpisHistorii[] { return this.wpisy.slice(); }

  /** Dopisz wpis (zapis do magazynu z debouncingiem). */
  dodaj(wpis: WpisHistorii): void {
    this.wpisy.push(wpis);
    if (this.wpisy.length > MAX_WPISOW) this.wpisy = this.wpisy.slice(-MAX_WPISOW);
    this.zaplanujZapis();
  }

  /** Zastąp całą historię (np. po synchronizacji z rdzeniem) i zapisz od razu. */
  async zastap(wpisy: WpisHistorii[]): Promise<void> {
    if (this.timerZapisu !== null) { clearTimeout(this.timerZapisu); this.timerZapisu = null; }
    this.wpisy = wpisy.slice(-MAX_WPISOW);
    await this.zapiszTeraz();
  }

  async wyczysc(): Promise<void> {
    if (this.timerZapisu !== null) { clearTimeout(this.timerZapisu); this.timerZapisu = null; }
    this.wpisy = [];
    await usun(KLUCZ);
  }

  private zaplanujZapis(): void {
    if (this.timerZapisu !== null) clearTimeout(this.timerZapisu);
    this.timerZapisu = window.setTimeout(() => {
      this.timerZapisu = null;
      void this.zapiszTeraz();
    }, OPOZNIENIE_ZAPISU_MS);
  }

  private async zapiszTeraz(): Promise<void> {
    try { await zapisz(KLUCZ, JSON.stringify(this.wpisy)); } catch { /* ignoruj */ }
  }

  /** Przekształć historię biegów z rdzenia na lokalne wpisy rozmowy. */
  static zRdzenia(wpisy: WpisHistoriiRdzenia[]): WpisHistorii[] {
    const wynik: WpisHistorii[] = [];
    for (const w of wpisy) {
      const czas = (typeof w.czas === 'number' ? w.czas : 0) * 1000;
      if (w.polecenie) wynik.push({ rola: 'ja', tekst: w.polecenie, czas });
      if (w.ok) {
        if (w.odpowiedz) wynik.push({ rola: 'admin', tekst: w.odpowiedz, czas });
      } else {
        wynik.push({ rola: 'blad', tekst: w.komunikat ?? 'Bieg zakończony z błędem.', czas });
      }
    }
    return wynik;
  }
}
