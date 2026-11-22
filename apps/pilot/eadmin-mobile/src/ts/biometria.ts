// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Opcjonalne odblokowanie aplikacji biometrią (odcisk / twarz) przed dostępem
// do sesji e-Administratora. Ścieżka natywna: @aparajita/capacitor-biometric-auth
// zarejestrowana jako most window.Capacitor.Plugins.BiometricAuthNative.
//
// W przeglądarce DEV (brak wtyczki) biometria jest niedostępna — przełącznik
// w Ustawieniach pozostaje wtedy wyłączony, a aplikacja nie jest blokowana.
import type { WtyczkaBiometria } from './typy.js';

export class Biometria {
  private wtyczka: WtyczkaBiometria | null;

  constructor() {
    this.wtyczka = window.Capacitor?.Plugins?.BiometricAuthNative ?? null;
  }

  /** Czy urządzenie ma skonfigurowane uwierzytelnianie biometryczne. */
  async dostepna(): Promise<boolean> {
    if (!this.wtyczka) return false;
    try {
      const wynik = await this.wtyczka.checkBiometry();
      return Boolean(wynik.isAvailable || wynik.strongBiometryIsAvailable);
    } catch {
      return false;
    }
  }

  /**
   * Poproś o uwierzytelnienie. Zwraca true, gdy potwierdzono tożsamość.
   * Bez wtyczki (DEV) zwraca true — nie ma jak zablokować przeglądarki.
   */
  async uwierzytelnij(powod = 'Odblokuj e-Administratora'): Promise<boolean> {
    if (!this.wtyczka) return true;
    try {
      await this.wtyczka.internalAuthenticate({
        reason: powod,
        cancelTitle: 'Anuluj',
        androidTitle: 'Danaco e-Administrator',
        androidSubtitle: 'Potwierdź tożsamość, aby odblokować',
        androidConfirmationRequired: false,
        allowDeviceCredential: true
      });
      return true;
    } catch {
      return false;
    }
  }
}
