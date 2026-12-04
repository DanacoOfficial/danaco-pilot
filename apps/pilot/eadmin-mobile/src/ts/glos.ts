// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Sterowanie głosem. Dwie ścieżki:
//  1) Natywna wtyczka @capacitor-community/speech-recognition (Android/iOS) —
//     dostępna przez most window.Capacitor.Plugins.SpeechRecognition.
//  2) Web Speech API (webkitSpeechRecognition) — fallback w webview/przeglądarce.
//
// API modułu jest jednolite niezależnie od ścieżki. Zdarzenia (CustomEvent):
//   'czesciowy' detail: string   — bieżąca (nieostateczna) transkrypcja
//   'ostateczny' detail: string  — rozpoznana wypowiedź
//   'stan'       detail: boolean — czy trwa nasłuch
//   'blad'       detail: string
import type { SpeechRecognitionLike, SpeechRecognitionEventLike, WtyczkaMowa } from './typy.js';

export class Glos extends EventTarget {
  private jezyk: string;
  private nasluch = false;
  private web: SpeechRecognitionLike | null = null;
  private natywna: WtyczkaMowa | null = null;
  private natywnyListener: { remove: () => void } | null = null;

  constructor(jezyk: string) {
    super();
    this.jezyk = jezyk;
    this.natywna = window.Capacitor?.Plugins?.SpeechRecognition ?? null;
  }

  ustawJezyk(jezyk: string): void { this.jezyk = jezyk; }
  get aktywny(): boolean { return this.nasluch; }

  /** Czy w tym środowisku dostępne jest jakiekolwiek rozpoznawanie mowy. */
  dostepny(): boolean {
    if (this.natywna) return true;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  async przelacz(): Promise<void> {
    if (this.nasluch) { await this.stop(); } else { await this.start(); }
  }

  async start(): Promise<void> {
    if (this.nasluch) return;
    if (this.natywna) { await this.startNatywny(this.natywna); return; }
    this.startWeb();
  }

  async stop(): Promise<void> {
    if (!this.nasluch) return;
    if (this.natywna) {
      try { await this.natywna.stop(); } catch { /* ignoruj */ }
      this.natywnyListener?.remove();
      this.natywnyListener = null;
    } else if (this.web) {
      try { this.web.stop(); } catch { /* ignoruj */ }
    }
    this.ustawNasluch(false);
  }

  /* --------------------------- Ścieżka natywna --------------------------- */
  private async startNatywny(wtyczka: WtyczkaMowa): Promise<void> {
    try {
      const dost = await wtyczka.available();
      if (!dost.available) { this.emitBlad('Rozpoznawanie mowy niedostępne na urządzeniu.'); return; }
      await wtyczka.requestPermissions();
      const nasłuchZwrot = wtyczka.addListener('partialResults', (dane) => {
        const tekst = dane.matches?.[0];
        if (tekst) this.dispatchEvent(new CustomEvent('czesciowy', { detail: tekst }));
      });
      this.natywnyListener = nasłuchZwrot instanceof Promise ? await nasłuchZwrot : nasłuchZwrot;
      this.ustawNasluch(true);
      const wynik = await wtyczka.start({
        language: this.jezyk,
        maxResults: 1,
        partialResults: true,
        popup: false
      });
      const finalny = wynik.matches?.[0];
      if (finalny) this.dispatchEvent(new CustomEvent('ostateczny', { detail: finalny }));
    } catch (e) {
      this.emitBlad('Błąd rozpoznawania mowy: ' + String(e));
    } finally {
      this.natywnyListener?.remove();
      this.natywnyListener = null;
      this.ustawNasluch(false);
    }
  }

  /* ---------------------------- Ścieżka web ----------------------------- */
  private startWeb(): void {
    const Konstruktor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Konstruktor) { this.emitBlad('Ta platforma nie wspiera rozpoznawania mowy.'); return; }
    const rozp = new Konstruktor();
    this.web = rozp;
    rozp.lang = this.jezyk;
    rozp.continuous = false;
    rozp.interimResults = true;

    rozp.onresult = (ev: SpeechRecognitionEventLike) => {
      let czesciowy = '';
      let ostateczny = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const wynik = ev.results[i];
        if (wynik.isFinal) ostateczny += wynik[0].transcript;
        else czesciowy += wynik[0].transcript;
      }
      if (czesciowy) this.dispatchEvent(new CustomEvent('czesciowy', { detail: czesciowy }));
      if (ostateczny) this.dispatchEvent(new CustomEvent('ostateczny', { detail: ostateczny.trim() }));
    };
    rozp.onerror = (ev) => this.emitBlad('Mikrofon: ' + ev.error);
    rozp.onend = () => { this.web = null; this.ustawNasluch(false); };

    try { rozp.start(); this.ustawNasluch(true); }
    catch (e) { this.emitBlad('Nie udało się uruchomić mikrofonu: ' + String(e)); }
  }

  private ustawNasluch(v: boolean): void {
    if (this.nasluch === v) return;
    this.nasluch = v;
    this.dispatchEvent(new CustomEvent('stan', { detail: v }));
  }

  private emitBlad(tekst: string): void {
    this.dispatchEvent(new CustomEvent('blad', { detail: tekst }));
  }
}
