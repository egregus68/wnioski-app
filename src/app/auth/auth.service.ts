import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Uzytkownik } from './uzytkownik';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  private readonly _uzytkownik = signal<Uzytkownik | null>(null);
  readonly uzytkownik = this._uzytkownik.asReadonly();
  readonly zalogowany = computed(() => this._uzytkownik() !== null);
  /** Rozpatrujący i administrator widzą złożone wnioski innych osób i mogą je rozpatrywać. */
  readonly rozpatruje = computed(() => ['ROZPATRUJACY', 'ADMIN'].includes(this._uzytkownik()?.rola ?? ''));
  readonly admin = computed(() => this._uzytkownik()?.rola === 'ADMIN');

  /** Sprawdza, czy istnieje aktywna sesja (wywoływane przy starcie aplikacji). */
  async sprawdzSesje(): Promise<void> {
    try {
      this._uzytkownik.set(await firstValueFrom(this.http.get<Uzytkownik>('/api/auth/me')));
    } catch {
      this._uzytkownik.set(null);
    }
  }

  async zaloguj(login: string, haslo: string): Promise<Uzytkownik> {
    // Gwarantuje świeże ciasteczko XSRF-TOKEN (np. po wcześniejszym wylogowaniu).
    await firstValueFrom(this.http.get('/api/auth/csrf'));
    const body = new HttpParams().set('login', login).set('haslo', haslo);
    try {
      const u = await firstValueFrom(this.http.post<Uzytkownik>('/api/auth/login', body));
      this._uzytkownik.set(u);
      return u;
    } catch (e) {
      const blad = e instanceof HttpErrorResponse ? (e.error as { blad?: string } | null)?.blad : null;
      throw new Error(blad ?? 'Nie udało się zalogować. Spróbuj ponownie.');
    }
  }

  async wyloguj(): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/auth/logout', null));
    } finally {
      this._uzytkownik.set(null);
    }
  }

  /** Wywoływane, gdy serwer odpowie 401 (sesja wygasła). */
  wyczysc(): void {
    this._uzytkownik.set(null);
  }
}
