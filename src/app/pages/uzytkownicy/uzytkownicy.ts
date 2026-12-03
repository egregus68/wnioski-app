import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { ROLE, Rola, Uzytkownik } from '../../auth/uzytkownik';
import { DZIALY, entries } from '../../models/wniosek';

const API = '/api/uzytkownicy';

@Component({
  selector: 'app-uzytkownicy',
  imports: [ReactiveFormsModule],
  templateUrl: './uzytkownicy.html',
})
export class Uzytkownicy {
  private readonly http = inject(HttpClient);
  protected readonly ja = inject(AuthService).uzytkownik;

  protected readonly role = ROLE;
  protected readonly listaRol = entries(ROLE);
  protected readonly dzialy = DZIALY;

  protected readonly uzytkownicy = signal<Uzytkownik[]>([]);
  protected readonly blad = signal<string | null>(null);
  protected readonly bledyPol = signal<Record<string, string>>({});
  protected readonly pokazFormularz = signal(false);
  protected readonly zapisywanie = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    login: ['', [Validators.required, Validators.pattern(/^[a-z0-9._-]{3,50}$/)]],
    haslo: ['', [Validators.required, Validators.minLength(8)]],
    imie: ['', Validators.required],
    nazwisko: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    dzial: [''],
    rola: ['WNIOSKODAWCA' as Rola],
  });

  constructor() {
    this.zaladuj();
  }

  protected async zaladuj(): Promise<void> {
    try {
      this.uzytkownicy.set(await firstValueFrom(this.http.get<Uzytkownik[]>(API)));
    } catch (e) {
      this.blad.set(this.komunikat(e));
    }
  }

  protected async dodaj(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.zapisywanie()) return;
    this.zapisywanie.set(true);
    this.blad.set(null);
    this.bledyPol.set({});
    try {
      await firstValueFrom(this.http.post<Uzytkownik>(API, this.form.getRawValue()));
      this.form.reset();
      this.pokazFormularz.set(false);
      await this.zaladuj();
    } catch (e) {
      this.blad.set(this.komunikat(e));
      const szczegoly = (e as HttpErrorResponse).error?.szczegoly as { pole: string; komunikat: string }[] | undefined;
      this.bledyPol.set(Object.fromEntries((szczegoly ?? []).map((s) => [s.pole, s.komunikat])));
    } finally {
      this.zapisywanie.set(false);
    }
  }

  protected zmienRole(u: Uzytkownik, rola: Rola): Promise<void> {
    return this.zmien(u, { rola });
  }

  protected przelaczAktywnosc(u: Uzytkownik): Promise<void> {
    return this.zmien(u, { aktywny: !u.aktywny });
  }

  protected async resetujHaslo(u: Uzytkownik): Promise<void> {
    const haslo = prompt(`Nowe hasło dla „${u.login}” (min. 8 znaków):`);
    if (haslo) await this.zmien(u, { haslo });
  }

  protected blad_(pole: string): boolean {
    const c = this.form.get(pole);
    return !!c && c.touched && c.invalid;
  }

  private async zmien(u: Uzytkownik, zmiana: Partial<Pick<Uzytkownik, 'rola' | 'aktywny'>> & { haslo?: string }) {
    this.blad.set(null);
    try {
      const nowy = await firstValueFrom(this.http.patch<Uzytkownik>(`${API}/${u.login}`, zmiana));
      this.uzytkownicy.update((lista) => lista.map((x) => (x.login === nowy.login ? nowy : x)));
    } catch (e) {
      this.blad.set(this.komunikat(e));
      await this.zaladuj(); // przywraca stan wyboru roli w tabeli
    }
  }

  private komunikat(e: unknown): string {
    return (e as HttpErrorResponse).error?.blad ?? 'Wystąpił błąd. Spróbuj ponownie.';
  }
}
