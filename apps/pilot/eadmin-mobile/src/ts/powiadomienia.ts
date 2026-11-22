// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Powiadomienia o zakończeniu biegu. Dwie ścieżki:
//  1) Natywne @capacitor/local-notifications (przez window.Capacitor.Plugins) —
//     z grupowaniem, kanałem, akcją „Otwórz rozmowę" i ikoną Danaco.
//  2) Web Notification API — fallback w przeglądarce/webview bez wtyczki.
import type { WtyczkaPowiadomienia } from './typy.js';

const KANAL = 'eadmin-biegi';
const GRUPA = 'pl.danaco.eadmin.biegi';
const TYP_AKCJI = 'eadmin-bieg';
const AKCJA_OTWORZ = 'otworz';

export class Powiadomienia {
  private natywna: WtyczkaPowiadomienia | null;
  private idLicznik = 1;
  private wlaczone = true;
  private przygotowane = false;
  private przyOtworz: (() => void) | null = null;

  constructor(wlaczone: boolean) {
    this.wlaczone = wlaczone;
    this.natywna = window.Capacitor?.Plugins?.LocalNotifications ?? null;
  }

  ustawWlaczone(v: boolean): void { this.wlaczone = v; }

  /** Zarejestruj obsługę akcji „Otwórz rozmowę" (dotknięcie powiadomienia). */
  przyAkcjiOtworz(cb: () => void): void { this.przyOtworz = cb; }

  /** Poproś o uprawnienia i skonfiguruj kanał + akcje (idempotentne). */
  async przygotuj(): Promise<void> {
    try {
      if (this.natywna) {
        await this.natywna.requestPermissions();
        if (!this.przygotowane) {
          await this.natywna.createChannel?.({
            id: KANAL,
            name: 'Biegi e-Administratora',
            description: 'Powiadomienia o zakończeniu zadań',
            importance: 4,
            visibility: 1
          });
          await this.natywna.registerActionTypes?.({
            types: [{ id: TYP_AKCJI, actions: [{ id: AKCJA_OTWORZ, title: 'Otwórz rozmowę' }] }]
          });
          const zwrot = this.natywna.addListener?.('localNotificationActionPerformed', () => {
            this.przyOtworz?.();
          });
          if (zwrot instanceof Promise) { void zwrot; }
          this.przygotowane = true;
        }
      } else if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch (e) {
      console.warn('[powiadomienia] przygotowanie:', e);
    }
  }

  /** Pokaż powiadomienie. Zwykle wywoływane, gdy aplikacja jest w tle. */
  async pokaz(tytul: string, tresc: string, wymuszaj = false): Promise<void> {
    if (!this.wlaczone && !wymuszaj) return;
    try {
      if (this.natywna) {
        await this.natywna.schedule({
          notifications: [{
            id: this.idLicznik++,
            title: tytul,
            body: tresc,
            smallIcon: 'ic_stat_danaco',
            largeIcon: 'ic_stat_danaco',
            channelId: KANAL,
            group: GRUPA,
            groupSummary: false,
            actionTypeId: TYP_AKCJI,
            extra: { ekran: 'czat' }
          }]
        });
        return;
      }
      if ('Notification' in window) {
        if (Notification.permission === 'default') await Notification.requestPermission();
        if (Notification.permission === 'granted') {
          const powiad = new Notification(tytul, { body: tresc, tag: GRUPA });
          powiad.onclick = () => { window.focus(); this.przyOtworz?.(); };
        }
      }
    } catch (e) {
      console.warn('[powiadomienia] nie udało się pokazać:', e);
    }
  }
}
