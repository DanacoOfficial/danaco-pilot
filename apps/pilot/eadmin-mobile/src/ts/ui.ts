// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Warstwa widoku: renderowanie strumienia rozmowy, wskaźnika połączenia,
// dymków asystenta budowanych przyrostowo z delt, wskaźnika „e-Admin myśli",
// przywracania lokalnej historii oraz toastów.
import type { StanPolaczenia, ZdarzenieRdzenia, WpisHistorii } from './typy.js';

const ETYKIETY_STANU: Record<StanPolaczenia, string> = {
  rozlaczony: 'rozłączony',
  laczenie: 'łączenie…',
  autoryzacja: 'autoryzacja…',
  polaczony: 'połączony',
  blad: 'błąd'
};

/** Wywoływane, gdy wiadomość jest gotowa do zapisania w lokalnym cache'u. */
export type NaWpis = (wpis: WpisHistorii) => void;

export class WidokCzatu {
  private strumien: HTMLElement;
  private wskaznik: HTMLElement;
  private etykieta: HTMLElement;
  private powitanie: HTMLElement | null;
  private podgladMowy: HTMLElement;
  private toast: HTMLElement;
  private toastTimer: number | null = null;
  private naWpis: NaWpis | null;

  // Dymki biegów w toku: id_biegu → element treści.
  private biegi = new Map<string, HTMLElement>();

  constructor(naWpis?: NaWpis) {
    this.strumien = this.wymagany('strumien');
    this.wskaznik = this.wymagany('wskaznik-status');
    this.etykieta = this.wymagany('wskaznik-etykieta');
    this.podgladMowy = this.wymagany('podglad-mowy');
    this.toast = this.wymagany('toast');
    this.powitanie = document.getElementById('powitanie-puste');
    this.naWpis = naWpis ?? null;
  }

  private wymagany(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Brak elementu #${id}`);
    return el;
  }

  /** Czy trwa jakikolwiek bieg (nie nadpisujemy widoku synchronizacją). */
  czyAktywnyBieg(): boolean { return this.biegi.size > 0; }

  /* ------------------------------ Stan połączenia ------------------------------ */
  ustawStan(stan: StanPolaczenia): void {
    this.wskaznik.dataset.stan = stan;
    this.etykieta.textContent = ETYKIETY_STANU[stan];
  }

  /* --------------------------------- Wiadomości -------------------------------- */
  private ukryjPowitanie(): void {
    if (this.powitanie) { this.powitanie.hidden = true; this.powitanie = null; }
  }

  /** Ponownie pokaż pusty stan (np. po wyczyszczeniu historii). */
  pokazPowitanie(): void {
    const p = document.getElementById('powitanie-puste');
    if (p) { p.hidden = false; this.powitanie = p; }
  }

  dodajMoja(tekst: string, zapisz = true): void {
    this.ukryjPowitanie();
    const dymek = document.createElement('div');
    dymek.className = 'dymek ja';
    dymek.textContent = tekst;
    this.strumien.appendChild(dymek);
    this.przewin();
    if (zapisz) this.naWpis?.({ rola: 'ja', tekst, czas: Date.now() });
  }

  dodajSystemowa(tekst: string): void {
    const dymek = document.createElement('div');
    dymek.className = 'dymek systemowy';
    dymek.textContent = tekst;
    this.strumien.appendChild(dymek);
    this.przewin();
  }

  dodajBlad(tekst: string, zapisz = true): void {
    const dymek = document.createElement('div');
    dymek.className = 'dymek blad';
    dymek.textContent = tekst;
    this.strumien.appendChild(dymek);
    this.przewin();
    if (zapisz) this.naWpis?.({ rola: 'blad', tekst, czas: Date.now() });
  }

  /* -------------------------- Przywracanie historii ---------------------------- */
  /** Wyczyść strumień i odtwórz zapisane wpisy (bez ponownego zapisu). */
  przywrocHistorie(wpisy: WpisHistorii[]): void {
    this.biegi.clear();
    // usuń dotychczasowe dymki (zostaw ukryte powitanie w DOM)
    for (const dz of Array.from(this.strumien.querySelectorAll('.dymek, .meta-narzedzie'))) {
      dz.remove();
    }
    if (!wpisy.length) return;
    this.ukryjPowitanie();
    for (const w of wpisy) {
      if (w.rola === 'ja') this.dodajMoja(w.tekst, false);
      else if (w.rola === 'blad') this.dodajBlad(w.tekst, false);
      else this.dodajAdminGotowy(w.tekst, w.stopka);
    }
    this.przewin();
  }

  private dodajAdminGotowy(tekst: string, stopka?: string): void {
    const dymek = document.createElement('div');
    dymek.className = 'dymek admin';
    const autor = document.createElement('span');
    autor.className = 'autor';
    autor.textContent = 'e-Administrator';
    const tresc = document.createElement('span');
    tresc.className = 'tresc';
    tresc.textContent = tekst;
    dymek.appendChild(autor);
    dymek.appendChild(tresc);
    if (stopka) {
      const st = document.createElement('span');
      st.className = 'stopka-biegu';
      st.textContent = stopka;
      dymek.appendChild(st);
    }
    this.strumien.appendChild(dymek);
  }

  /* ------------------- Strumień biegu asystenta (delta → wynik) ---------------- */
  private dajDymekBiegu(idBiegu: string): HTMLElement {
    const istniejacy = this.biegi.get(idBiegu);
    if (istniejacy) return istniejacy;
    this.ukryjPowitanie();
    const dymek = document.createElement('div');
    dymek.className = 'dymek admin pisze mysli';
    const autor = document.createElement('span');
    autor.className = 'autor';
    autor.textContent = 'e-Administrator';
    const tresc = document.createElement('span');
    tresc.className = 'tresc';
    const mysli = document.createElement('span');
    mysli.className = 'mysli-ind';
    mysli.innerHTML = 'myśli<span class="kropki"><i></i><i></i><i></i></span>';
    dymek.appendChild(autor);
    dymek.appendChild(tresc);
    dymek.appendChild(mysli);
    this.strumien.appendChild(dymek);
    this.biegi.set(idBiegu, tresc);
    this.przewin();
    return tresc;
  }

  obsluzZdarzenie(zd: ZdarzenieRdzenia): void {
    switch (zd.typ) {
      case 'start':
        this.dajDymekBiegu(String((zd as { id_biegu: string }).id_biegu));
        break;
      case 'delta': {
        const z = zd as { id_biegu: string; tekst: string };
        const tresc = this.dajDymekBiegu(z.id_biegu);
        tresc.textContent += z.tekst;
        if (tresc.textContent) tresc.parentElement?.classList.remove('mysli');
        this.przewin();
        break;
      }
      case 'myslenie':
        // Blok „thinking" pomijamy w treści (szum), ale utrzymujemy wskaźnik myślenia.
        break;
      case 'narzedzie': {
        const z = zd as { nazwa: string };
        const meta = document.createElement('div');
        meta.className = 'meta-narzedzie';
        meta.textContent = '⚙ ' + z.nazwa;
        this.strumien.appendChild(meta);
        this.przewin();
        break;
      }
      case 'wynik': {
        const z = zd as { id_biegu: string; ok: boolean; tekst: string; koszt_usd?: number; tury?: number; czas_s?: number };
        const tresc = this.dajDymekBiegu(z.id_biegu);
        if (z.tekst && !tresc.textContent) tresc.textContent = z.tekst;
        const dymek = tresc.parentElement;
        let tekstStopki = '';
        if (dymek) {
          dymek.classList.remove('pisze', 'mysli');
          const stopka = document.createElement('span');
          stopka.className = 'stopka-biegu';
          const czesci: string[] = [];
          if (typeof z.czas_s === 'number') czesci.push(`${z.czas_s.toFixed(1)} s`);
          if (typeof z.tury === 'number') czesci.push(`${z.tury} tur`);
          if (typeof z.koszt_usd === 'number') czesci.push(`$${z.koszt_usd.toFixed(4)}`);
          tekstStopki = (z.ok ? '✓ zakończono' : '✕ zakończono z błędem') +
            (czesci.length ? ' · ' + czesci.join(' · ') : '');
          stopka.textContent = tekstStopki;
          dymek.appendChild(stopka);
        }
        this.biegi.delete(z.id_biegu);
        this.naWpis?.({ rola: 'admin', tekst: tresc.textContent ?? '', czas: Date.now(), stopka: tekstStopki });
        this.przewin();
        break;
      }
      case 'blad': {
        const z = zd as { id_biegu?: string; kod?: string; komunikat?: string };
        if (z.id_biegu) {
          const tresc = this.biegi.get(z.id_biegu);
          tresc?.parentElement?.classList.remove('pisze', 'mysli');
          this.biegi.delete(z.id_biegu);
        }
        this.dodajBlad(`Błąd (${z.kod ?? 'nieznany'}): ${z.komunikat ?? ''}`);
        break;
      }
      default:
        break;
    }
  }

  /* --------------------------------- Podgląd mowy ------------------------------ */
  pokazPodgladMowy(tekst: string): void {
    this.podgladMowy.hidden = false;
    this.podgladMowy.textContent = '🎙 ' + tekst;
  }
  ukryjPodgladMowy(): void {
    this.podgladMowy.hidden = true;
    this.podgladMowy.textContent = '';
  }

  /* ----------------------------------- Toast ----------------------------------- */
  pokazToast(tekst: string): void {
    this.toast.textContent = tekst;
    this.toast.hidden = false;
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toast.hidden = true; }, 3200);
  }

  private przewin(): void {
    this.strumien.scrollTop = this.strumien.scrollHeight;
  }
}
