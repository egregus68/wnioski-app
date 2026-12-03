import { Component, OnInit, computed, inject, input } from '@angular/core';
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
import { WnioskiService } from '../../services/wnioski.service';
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
  protected wyslano = false;

  constructor() {
    this.form.controls.typ.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((typ) => this.ustawWalidatory(typ));
    this.ustawWalidatory(this.form.controls.typ.value);
  }

  ngOnInit(): void {
    const id = this.id();
    if (!id) return;
    const w = this.service.pobierz(id);
    if (!w || w.status !== 'szkic') {
      this.router.navigate(['/wnioski', ...(w ? [w.id] : [])]);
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
    if (!c || !(c.touched || this.wyslano)) return false;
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
    this.wyslano = true;
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      queueMicrotask(() => document.querySelector<HTMLElement>('.ng-invalid:not(form):not(fieldset)')?.focus());
      return;
    }
    this.zapisz(true);
  }

  private zapisz(zloz: boolean): void {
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
      zalaczniki: v.zalaczniki.filter((z) => z.trim()),
    };
    const id = this.id();
    if (id) {
      this.service.aktualizuj(id, dane, zloz);
      this.router.navigate(['/wnioski', id]);
    } else {
      const w = this.service.utworz(dane, zloz);
      this.router.navigate(['/wnioski', w.id]);
    }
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
