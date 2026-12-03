import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  DZIALY,
  DaneWniosku,
  PRIORYTETY,
  TYPY_WNIOSKOW,
  TYPY_Z_KWOTA,
  TYPY_Z_OKRESEM,
  TypWniosku,
  Priorytet,
  entries,
} from '../../models/wniosek';
import { AuthService } from '../../auth/auth.service';
import { BladApi, WnioskiService } from '../../services/wnioski.service';
import { okresValidator, telefonValidator } from '../../validators/wniosek.validators';

@Component({
  selector: 'app-formularz',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './formularz.html',
})
export class Formularz implements OnInit {
  /** Parametr trasy `:id` (tylko w trybie edycji). */
  readonly id = input<string>();

  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly service = inject(WnioskiService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  protected readonly listaTypow = entries(TYPY_WNIOSKOW);
  protected readonly listaPriorytetow = entries(PRIORYTETY);
  protected readonly dzialy = DZIALY;

  protected readonly form = this.fb.group({
    typ: this.fb.control<TypWniosku>('urlop', Validators.required),
    tytul: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(120)]],
    opis: ['', [Validators.required, Validators.minLength(20), Validators.maxLength(2000)]],
    priorytet: this.fb.control<Priorytet>('normalny'),
    wnioskodawca: this.fb.group({
      imie: ['', Validators.required],
      nazwisko: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      telefon: ['', telefonValidator],
      dzial: ['', Validators.required],
    }),
    kwota: this.fb.control<number | null>(null),
    okres: this.fb.group(
      {
        dataOd: this.fb.control<string | null>(null),
        dataDo: this.fb.control<string | null>(null),
      },
      { validators: okresValidator },
    ),
    zalaczniki: this.fb.array<string>([]),
    zgoda: [false, Validators.requiredTrue],
  });

  private readonly typ = toSignal(this.form.controls.typ.valueChanges, {
    initialValue: this.form.controls.typ.value,
  });
  protected readonly wymagaKwoty = computed(() => TYPY_Z_KWOTA.includes(this.typ()));
  protected readonly wymagaOkresu = computed(() => TYPY_Z_OKRESEM.includes(this.typ()));
  protected readonly edycja = computed(() => !!this.id());
  protected readonly wyslano = signal(false);
  protected readonly zapisywanie = signal(false);
  protected readonly bladSerwera = signal<BladApi | null>(null);
  protected readonly wczytywanie = signal(false);

  constructor() {
    this.form.controls.typ.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((typ) => this.ustawWalidatory(typ));
    this.ustawWalidatory(this.form.controls.typ.value);
  }

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) {
      const u = this.auth.uzytkownik();
      if (u)
        this.form.controls.wnioskodawca.patchValue({
          imie: u.imie,
          nazwisko: u.nazwisko,
          email: u.email,
          dzial: u.dzial ?? '',
        });
      return;
    }
    this.wczytywanie.set(true);
    try {
      const w = await this.service.pobierz(id);
      if (w.status !== 'szkic' || w.autor.login !== this.auth.uzytkownik()?.login) {
        this.router.navigate(['/wnioski', w.id]);
        return;
      }
      this.form.patchValue({
        typ: w.typ,
        tytul: w.tytul,
        opis: w.opis,
        priorytet: w.priorytet,
        wnioskodawca: w.wnioskodawca,
        kwota: w.kwota,
        okres: { dataOd: w.dataOd, dataDo: w.dataDo },
      });
      w.zalaczniki.forEach((z) => this.dodajZalacznik(z));
    } catch (e) {
      this.bladSerwera.set(e as BladApi);
    } finally {
      this.wczytywanie.set(false);
    }
  }

  protected get zalaczniki() {
    return this.form.controls.zalaczniki;
  }

  protected dodajZalacznik(nazwa = ''): void {
    this.zalaczniki.push(this.fb.control(nazwa, Validators.required));
  }

  protected dodajPliki(event: Event): void {
    const input = event.target as HTMLInputElement;
    for (const plik of Array.from(input.files ?? [])) this.dodajZalacznik(plik.name);
    input.value = '';
  }

  protected usunZalacznik(i: number): void {
    this.zalaczniki.removeAt(i);
  }

  /** Czy pokazać błąd dla kontrolki o danej ścieżce. */
  protected blad(sciezka: string, kod?: string): boolean {
    const c = this.form.get(sciezka);
    if (!c || !(c.touched || this.wyslano())) return false;
    return kod ? c.hasError(kod) : c.invalid;
  }

  protected zapiszSzkic(): void {
    // Szkic wymaga tylko tytułu.
    const tytul = this.form.controls.tytul;
    if (tytul.invalid) {
      tytul.markAsTouched();
      return;
    }
    this.zapisz(false);
  }

  protected zloz(): void {
    this.wyslano.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      queueMicrotask(() => document.querySelector<HTMLElement>('.ng-invalid:not(form):not(fieldset)')?.focus());
      return;
    }
    this.zapisz(true);
  }

  private async zapisz(zloz: boolean): Promise<void> {
    if (this.zapisywanie()) return;
    const v = this.form.getRawValue();
    const dane: DaneWniosku = {
      typ: v.typ,
      tytul: v.tytul.trim(),
      opis: v.opis.trim(),
      priorytet: v.priorytet,
      wnioskodawca: v.wnioskodawca,
      kwota: this.wymagaKwoty() ? v.kwota : null,
      dataOd: this.wymagaOkresu() ? v.okres.dataOd : null,
      dataDo: this.wymagaOkresu() ? v.okres.dataDo : null,
      zalaczniki: v.zalaczniki.map((z) => z.trim()).filter(Boolean),
    };
    this.zapisywanie.set(true);
    this.bladSerwera.set(null);
    try {
      const id = this.id();
      const w = id ? await this.service.aktualizuj(id, dane, zloz) : await this.service.utworz(dane, zloz);
      this.router.navigate(['/wnioski', w.id]);
    } catch (e) {
      const blad = e as BladApi;
      this.bladSerwera.set(blad);
      this.oznaczBledySerwera(blad);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      this.zapisywanie.set(false);
    }
  }

  /** Przypina błędy walidacji z serwera do odpowiednich pól formularza. */
  private oznaczBledySerwera(blad: BladApi): void {
    for (const { pole, komunikat } of blad.szczegoly ?? []) {
      const sciezka = pole === 'dataOd' || pole === 'dataDo' ? `okres.${pole}` : pole;
      const c = this.form.get(sciezka);
      if (!c) continue;
      c.setErrors({ ...c.errors, serwer: komunikat });
      c.markAsTouched();
    }
  }

  protected bladSerweraPola(sciezka: string): string | null {
    return (this.form.get(sciezka)?.getError('serwer') as string | undefined) ?? null;
  }

  private ustawWalidatory(typ: TypWniosku): void {
    const { kwota, okres } = this.form.controls;
    kwota.setValidators(TYPY_Z_KWOTA.includes(typ) ? [Validators.required, Validators.min(0.01)] : null);
    const wymagane = TYPY_Z_OKRESEM.includes(typ) ? Validators.required : null;
    okres.controls.dataOd.setValidators(wymagane);
    okres.controls.dataDo.setValidators(wymagane);
    kwota.updateValueAndValidity({ emitEvent: false });
    okres.controls.dataOd.updateValueAndValidity({ emitEvent: false });
    okres.controls.dataDo.updateValueAndValidity({ emitEvent: false });
  }
}
