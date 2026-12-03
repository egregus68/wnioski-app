import { Injectable, computed, effect, signal } from '@angular/core';
import { DaneWniosku, StatusWniosku, Wniosek } from '../models/wniosek';

const KLUCZ = 'wnioski-app.wnioski';

@Injectable({ providedIn: 'root' })
export class WnioskiService {
  private readonly _wnioski = signal<Wniosek[]>(this.wczytaj());

  readonly wnioski = this._wnioski.asReadonly();
  readonly liczbaWgStatusu = computed(() => {
    const wynik: Partial<Record<StatusWniosku, number>> = {};
    for (const w of this._wnioski()) wynik[w.status] = (wynik[w.status] ?? 0) + 1;
    return wynik;
  });

  constructor() {
    effect(() => localStorage.setItem(KLUCZ, JSON.stringify(this._wnioski())));
  }

  pobierz(id: string): Wniosek | undefined {
    return this._wnioski().find((w) => w.id === id);
  }

  utworz(dane: DaneWniosku, zloz: boolean): Wniosek {
    const teraz = new Date().toISOString();
    const status: StatusWniosku = zloz ? 'zlozony' : 'szkic';
    const wniosek: Wniosek = {
      ...dane,
      id: crypto.randomUUID(),
      numer: this.nastepnyNumer(),
      status,
      utworzono: teraz,
      zaktualizowano: teraz,
      historia: [{ data: teraz, status, komentarz: zloz ? 'Wniosek złożony' : 'Utworzono szkic' }],
    };
    this._wnioski.update((lista) => [wniosek, ...lista]);
    return wniosek;
  }

  aktualizuj(id: string, dane: DaneWniosku, zloz: boolean): void {
    const teraz = new Date().toISOString();
    this.zmien(id, (w) => {
      const status: StatusWniosku = zloz ? 'zlozony' : w.status;
      const historia = zloz && w.status === 'szkic'
        ? [...w.historia, { data: teraz, status, komentarz: 'Wniosek złożony' }]
        : w.historia;
      return { ...w, ...dane, status, historia, zaktualizowano: teraz };
    });
  }

  zmienStatus(id: string, status: StatusWniosku, komentarz: string): void {
    const teraz = new Date().toISOString();
    this.zmien(id, (w) => ({
      ...w,
      status,
      zaktualizowano: teraz,
      historia: [...w.historia, { data: teraz, status, komentarz }],
    }));
  }

  usun(id: string): void {
    this._wnioski.update((lista) => lista.filter((w) => w.id !== id));
  }

  private zmien(id: string, fn: (w: Wniosek) => Wniosek): void {
    this._wnioski.update((lista) => lista.map((w) => (w.id === id ? fn(w) : w)));
  }

  private nastepnyNumer(): string {
    const rok = new Date().getFullYear();
    const max = this._wnioski()
      .map((w) => w.numer.match(/^WN\/(\d+)\/(\d{4})$/))
      .filter((m) => m && Number(m[2]) === rok)
      .reduce((acc, m) => Math.max(acc, Number(m![1])), 0);
    return `WN/${String(max + 1).padStart(4, '0')}/${rok}`;
  }

  private wczytaj(): Wniosek[] {
    try {
      return JSON.parse(localStorage.getItem(KLUCZ) ?? '[]') as Wniosek[];
    } catch {
      return [];
    }
  }
}
