import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { STATUSY, StatusWniosku, TYPY_WNIOSKOW, TypWniosku, entries } from '../../models/wniosek';
import { AuthService } from '../../auth/auth.service';
import { WnioskiService } from '../../services/wnioski.service';

@Component({
  selector: 'app-lista',
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './lista.html',
})
export class Lista {
  private readonly service = inject(WnioskiService);
  protected readonly auth = inject(AuthService);

  protected readonly typy = TYPY_WNIOSKOW;
  protected readonly statusy = STATUSY;
  protected readonly listaTypow = entries(TYPY_WNIOSKOW);
  protected readonly listaStatusow = entries(STATUSY);

  protected readonly szukaj = signal('');
  protected readonly filtrStatus = signal<StatusWniosku | ''>('');
  protected readonly filtrTyp = signal<TypWniosku | ''>('');

  protected readonly liczniki = this.service.liczbaWgStatusu;
  protected readonly ladowanie = this.service.ladowanie;
  protected readonly blad = this.service.blad;
  protected readonly wszystkich = computed(() => this.service.wnioski().length);

  protected readonly wnioski = computed(() => {
    const fraza = this.szukaj().trim().toLowerCase();
    const status = this.filtrStatus();
    const typ = this.filtrTyp();
    return this.service.wnioski().filter(
      (w) =>
        (!status || w.status === status) &&
        (!typ || w.typ === typ) &&
        (!fraza ||
          [w.numer, w.tytul, w.wnioskodawca.imie, w.wnioskodawca.nazwisko]
            .join(' ')
            .toLowerCase()
            .includes(fraza)),
    );
  });

  constructor() {
    this.odswiez();
  }

  protected odswiez(): void {
    this.service.zaladuj();
  }

  protected wyczysc(): void {
    this.szukaj.set('');
    this.filtrStatus.set('');
    this.filtrTyp.set('');
  }
}
