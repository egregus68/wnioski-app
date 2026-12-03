import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-logowanie',
  imports: [ReactiveFormsModule],
  templateUrl: './logowanie.html',
})
export class Logowanie {
  /** Adres, na który wracamy po zalogowaniu (parametr ?powrot=). */
  readonly powrot = input<string>();
  /** Ustawiane, gdy użytkownik został wylogowany przez wygaśnięcie sesji. */
  readonly wygasla = input<string>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    login: ['', Validators.required],
    haslo: ['', Validators.required],
  });
  protected readonly blad = signal<string | null>(null);
  protected readonly trwa = signal(false);

  protected async zaloguj(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.trwa()) return;
    this.trwa.set(true);
    this.blad.set(null);
    try {
      const { login, haslo } = this.form.getRawValue();
      await this.auth.zaloguj(login.trim(), haslo);
      const cel = this.powrot();
      this.router.navigateByUrl(cel?.startsWith('/') && !cel.startsWith('/logowanie') ? cel : '/wnioski');
    } catch (e) {
      this.blad.set((e as Error).message);
      this.form.controls.haslo.reset();
    } finally {
      this.trwa.set(false);
    }
  }
}
