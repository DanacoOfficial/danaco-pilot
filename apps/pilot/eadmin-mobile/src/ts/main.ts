// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Punkt wejścia aplikacji mobilnej e-Administratora.
// Spina: ustawienia · łącznik WS (Rdzen) · głos · powiadomienia · widok ·
// lokalny cache historii · biometria · motyw · splash · obsługa klawiatury.
import { Rdzen } from './polaczenie.js';
import { Glos } from './glos.js';
import { Powiadomienia } from './powiadomienia.js';
import { WidokCzatu } from './ui.js';
import { HistoriaCache } from './historia.js';
import { Biometria } from './biometria.js';
import { wczytajUstawienia, zapiszUstawienia } from './ustawienia.js';
import type { Ustawienia, Motyw, StanPolaczenia, ZdarzenieRdzenia, ZdHistoria } from './typy.js';

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Brak elementu #${id}`);
  return e as T;
}

class Aplikacja {
  private ustawienia: Ustawienia;
  private widok: WidokCzatu;
  private rdzen: Rdzen;
  private glos: Glos;
  private powiadomienia: Powiadomienia;
  private historia = new HistoriaCache();
  private biometria = new Biometria();
  private wTle = false;
  private odblokowano = false;
  private czekamNaHistorie = false;

  constructor() {
    this.ustawienia = wczytajUstawienia();
    this.rdzen = new Rdzen(this.ustawienia);
    this.glos = new Glos(this.ustawienia.jezykGlosu);
    this.powiadomienia = new Powiadomienia(this.ustawienia.powiadomienia);
    this.widok = new WidokCzatu((wpis) => this.historia.dodaj(wpis));

    this.zastosujMotyw(this.ustawienia.motyw);
    this.wpiszUstawieniaDoFormularza();
    this.podepnijRdzen();
    this.podepnijGlos();
    this.podepnijInterfejs();
    this.podepnijCyklZycia();
    this.podepnijKlawiature();
  }

  async start(): Promise<void> {
    // 1) Odtwórz lokalny podgląd ostatniej rozmowy (offline, przed połączeniem).
    const zapisane = await this.historia.wczytaj();
    if (zapisane.length) this.widok.przywrocHistorie(zapisane);

    // 2) Powiadomienia: uprawnienia, kanał, akcja „Otwórz rozmowę".
    this.powiadomienia.przyAkcjiOtworz(() => this.pokazCzat());
    await this.powiadomienia.przygotuj();

    // 3) Biometria (opcjonalna) → splash → połączenie.
    await this.zakonczSplashIStartuj();
  }

  private async zakonczSplashIStartuj(): Promise<void> {
    const wymagaBio = this.ustawienia.biometria && Boolean(this.ustawienia.token) && await this.biometria.dostepna();
    if (wymagaBio) {
      this.pokazBlokade();
      this.ukryjSplash();
      await this.probaOdblokowania();
    } else {
      this.odblokowano = true;
      this.ukryjSplash();
      this.polaczJesliMozna();
    }
  }

  /* ------------------------------- Biometria/blokada ------------------------------- */
  private async probaOdblokowania(): Promise<void> {
    const ok = await this.biometria.uwierzytelnij();
    if (ok) {
      this.odblokowano = true;
      this.ukryjBlokade();
      this.polaczJesliMozna();
    }
    // W razie niepowodzenia ekran blokady pozostaje z przyciskiem „Odblokuj".
  }

  private pokazBlokade(): void { el('ekran-blokada').hidden = false; }
  private ukryjBlokade(): void { el('ekran-blokada').hidden = true; }

  private polaczJesliMozna(): void {
    if (this.ustawienia.token) {
      this.rdzen.polacz();
    } else {
      this.widok.dodajSystemowa('Uzupełnij adres rdzenia i token w Ustawieniach, aby się połączyć.');
      this.otworzUstawienia();
    }
  }

  /* --------------------------------- Splash ---------------------------------- */
  private ukryjSplash(): void {
    const s = document.getElementById('ekran-splash');
    if (!s) return;
    s.classList.add('znika');
    window.setTimeout(() => { s.hidden = true; }, 420);
  }

  /* ------------------------------- Łącznik WS -------------------------------- */
  private podepnijRdzen(): void {
    this.rdzen.addEventListener('stan', (e) => {
      const stan = (e as CustomEvent<StanPolaczenia>).detail;
      this.widok.ustawStan(stan);
      if (stan === 'polaczony') {
        this.czekamNaHistorie = true;
        this.rdzen.poprosHistorie();
      }
    });
    this.rdzen.addEventListener('log', (e) => {
      this.widok.pokazToast((e as CustomEvent<string>).detail);
    });
    this.rdzen.addEventListener('zdarzenie', (e) => {
      const zd = (e as CustomEvent<ZdarzenieRdzenia>).detail;
      if (zd.typ === 'historia') { void this.synchronizujHistorie(zd as ZdHistoria); return; }
      this.widok.obsluzZdarzenie(zd);
      this.moznePowiadomienie(zd);
    });
  }

  private async synchronizujHistorie(zd: ZdHistoria): Promise<void> {
    if (!this.czekamNaHistorie) return;
    this.czekamNaHistorie = false;
    // Nie nadpisuj widoku, jeśli akurat trwa bieg (żeby nie uciąć strumienia).
    if (this.widok.czyAktywnyBieg()) return;
    const wpisy = HistoriaCache.zRdzenia(Array.isArray(zd.wpisy) ? zd.wpisy : []);
    if (!wpisy.length) return;
    await this.historia.zastap(wpisy);
    this.widok.przywrocHistorie(wpisy);
  }

  private moznePowiadomienie(zd: ZdarzenieRdzenia): void {
    if (zd.typ !== 'wynik') return;
    if (!this.wTle) return;
    const z = zd as { ok: boolean };
    void this.powiadomienia.pokaz(
      'Danaco e-Administrator',
      z.ok ? 'Bieg zakończony — dotknij, aby zobaczyć odpowiedź.' : 'Bieg zakończony z błędem.'
    );
  }

  /* --------------------------------- Głos ------------------------------------ */
  private podepnijGlos(): void {
    const btn = el<HTMLButtonElement>('btn-mikrofon');
    if (!this.glos.dostepny()) {
      btn.disabled = true;
      btn.title = 'Rozpoznawanie mowy niedostępne na tej platformie';
    }
    this.glos.addEventListener('stan', (e) => {
      const aktywny = (e as CustomEvent<boolean>).detail;
      btn.setAttribute('aria-pressed', String(aktywny));
      if (!aktywny) this.widok.ukryjPodgladMowy();
    });
    this.glos.addEventListener('czesciowy', (e) => {
      this.widok.pokazPodgladMowy((e as CustomEvent<string>).detail);
    });
    this.glos.addEventListener('ostateczny', (e) => {
      const tekst = (e as CustomEvent<string>).detail;
      const pole = el<HTMLTextAreaElement>('pole-tekst');
      pole.value = (pole.value ? pole.value + ' ' : '') + tekst;
      this.dopasujWysokosc(pole);
      this.widok.ukryjPodgladMowy();
      if (this.ustawienia.autoWyslij) this.wyslij();
    });
    this.glos.addEventListener('blad', (e) => {
      this.widok.pokazToast((e as CustomEvent<string>).detail);
    });

    btn.addEventListener('click', () => { void this.glos.przelacz(); });
  }

  /* ------------------------------- Interfejs --------------------------------- */
  private podepnijInterfejs(): void {
    const pole = el<HTMLTextAreaElement>('pole-tekst');
    const btnWyslij = el<HTMLButtonElement>('btn-wyslij');
    const btnStop = el<HTMLButtonElement>('btn-stop');

    pole.addEventListener('input', () => this.dopasujWysokosc(pole));
    pole.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); this.wyslij(); }
    });
    btnWyslij.addEventListener('click', () => this.wyslij());
    btnStop.addEventListener('click', () => this.rdzen.poprosStop());

    el('btn-ustawienia').addEventListener('click', () => this.otworzUstawienia());
    el('btn-wroc').addEventListener('click', () => this.zamknijUstawienia());
    el('btn-zapisz').addEventListener('click', () => { void this.zapiszIPolacz(); });
    el('btn-odblokuj').addEventListener('click', () => { void this.probaOdblokowania(); });
    el('btn-test-powiadomienie').addEventListener('click', () => {
      void this.powiadomienia.pokaz('Danaco e-Administrator', 'Testowe powiadomienie działa.', true);
    });
    el('btn-test-polaczenie').addEventListener('click', () => { void this.sprawdzPolaczenie(); });
    el('btn-wyczysc-historie').addEventListener('click', () => { void this.wyczyscHistorie(); });
  }

  private podepnijCyklZycia(): void {
    document.addEventListener('visibilitychange', () => {
      const ukryte = document.visibilityState === 'hidden';
      this.wTle = ukryte;
      // Po powrocie z tła ponownie zablokuj, jeśli włączono biometrię.
      if (!ukryte && this.ustawienia.biometria && this.odblokowano) {
        void this.zablokujPonownie();
      }
    });
    // Po powrocie sieci spróbuj wznowić połączenie.
    window.addEventListener('online', () => {
      if (this.odblokowano && this.ustawienia.token) this.rdzen.polacz();
    });
  }

  private async zablokujPonownie(): Promise<void> {
    if (!(await this.biometria.dostepna())) return;
    this.odblokowano = false;
    this.pokazBlokade();
    await this.probaOdblokowania();
  }

  /* ----------------------- Obsługa klawiatury ekranowej ---------------------- */
  private podepnijKlawiature(): void {
    const vv = window.visualViewport;
    if (!vv) return;
    const aktualizuj = (): void => {
      const przesuniecie = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty('--klawiatura', przesuniecie + 'px');
    };
    vv.addEventListener('resize', aktualizuj);
    vv.addEventListener('scroll', aktualizuj);
    aktualizuj();
  }

  private wyslij(): void {
    const pole = el<HTMLTextAreaElement>('pole-tekst');
    const tekst = pole.value.trim();
    if (!tekst) return;
    this.widok.dodajMoja(tekst);
    this.rdzen.wyslijPolecenie(tekst);
    pole.value = '';
    this.dopasujWysokosc(pole);
  }

  private dopasujWysokosc(pole: HTMLTextAreaElement): void {
    pole.style.height = 'auto';
    pole.style.height = Math.min(pole.scrollHeight, 120) + 'px';
  }

  /* ------------------------------- Ustawienia -------------------------------- */
  private wpiszUstawieniaDoFormularza(): void {
    el<HTMLInputElement>('in-adres').value = this.ustawienia.adres;
    el<HTMLInputElement>('in-token').value = this.ustawienia.token;
    el<HTMLInputElement>('in-katalog').value = this.ustawienia.katalog;
    el<HTMLSelectElement>('in-jezyk').value = this.ustawienia.jezykGlosu;
    el<HTMLInputElement>('in-auto-wyslij').checked = this.ustawienia.autoWyslij;
    el<HTMLInputElement>('in-powiadomienia').checked = this.ustawienia.powiadomienia;
    el<HTMLInputElement>('in-biometria').checked = this.ustawienia.biometria;
    el<HTMLSelectElement>('in-motyw').value = this.ustawienia.motyw;
    void this.odswiezDostepnoscBiometrii();
  }

  private async odswiezDostepnoscBiometrii(): Promise<void> {
    const dostepna = await this.biometria.dostepna();
    const uwaga = document.getElementById('biometria-uwaga');
    const przel = el<HTMLInputElement>('in-biometria');
    przel.disabled = !dostepna;
    if (uwaga) {
      uwaga.textContent = dostepna
        ? 'Odblokowanie odciskiem lub twarzą przed dostępem do sesji.'
        : 'Niedostępna na tym urządzeniu (brak czujnika lub uruchomiono w przeglądarce).';
    }
  }

  private otworzUstawienia(): void { el('ekran-ustawienia').hidden = false; }
  private zamknijUstawienia(): void { el('ekran-ustawienia').hidden = true; }
  private pokazCzat(): void { this.zamknijUstawienia(); }

  private async sprawdzPolaczenie(): Promise<void> {
    const wynik = el('wynik-testu');
    const adres = el<HTMLInputElement>('in-adres').value.trim() || this.ustawienia.adres;
    const token = el<HTMLInputElement>('in-token').value.trim();
    wynik.hidden = false;
    wynik.dataset.stan = 'trwa';
    wynik.textContent = 'Sprawdzam połączenie…';
    const r = await Rdzen.test(adres, token);
    wynik.dataset.stan = r.ok ? 'ok' : 'blad';
    wynik.textContent = (r.ok ? '✓ ' : '✕ ') + r.komunikat;
  }

  private async wyczyscHistorie(): Promise<void> {
    await this.historia.wyczysc();
    this.widok.przywrocHistorie([]);
    this.widok.pokazPowitanie();
    this.widok.pokazToast('Wyczyszczono lokalną historię.');
  }

  private async zapiszIPolacz(): Promise<void> {
    let biometria = el<HTMLInputElement>('in-biometria').checked;
    if (biometria && !(await this.biometria.dostepna())) {
      biometria = false;
      el<HTMLInputElement>('in-biometria').checked = false;
      this.widok.pokazToast('Biometria niedostępna na tym urządzeniu — pominięto.');
    }
    const nowe: Ustawienia = {
      adres: el<HTMLInputElement>('in-adres').value.trim() || this.ustawienia.adres,
      token: el<HTMLInputElement>('in-token').value.trim(),
      katalog: el<HTMLInputElement>('in-katalog').value.trim(),
      jezykGlosu: el<HTMLSelectElement>('in-jezyk').value,
      autoWyslij: el<HTMLInputElement>('in-auto-wyslij').checked,
      powiadomienia: el<HTMLInputElement>('in-powiadomienia').checked,
      biometria,
      motyw: el<HTMLSelectElement>('in-motyw').value as Motyw
    };
    this.ustawienia = nowe;
    zapiszUstawienia(nowe);
    this.rdzen.aktualizujUstawienia(nowe);
    this.glos.ustawJezyk(nowe.jezykGlosu);
    this.powiadomienia.ustawWlaczone(nowe.powiadomienia);
    this.zastosujMotyw(nowe.motyw);
    void this.powiadomienia.przygotuj();
    this.zamknijUstawienia();
    this.odblokowano = true;
    if (nowe.token) {
      this.rdzen.polaczPonownie();
      this.widok.pokazToast('Zapisano — łączę z rdzeniem…');
    } else {
      this.widok.pokazToast('Zapisano. Podaj token, aby się połączyć.');
    }
  }

  /* --------------------------------- Motyw ----------------------------------- */
  private zastosujMotyw(m: Motyw): void {
    const ciemny = m === 'auto'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : m !== 'jasny';
    document.documentElement.dataset.theme = ciemny ? 'dark' : 'light';
    document.documentElement.style.colorScheme = ciemny ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', ciemny ? '#0B1120' : '#F7F8FA');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new Aplikacja();
  void app.start();
});
