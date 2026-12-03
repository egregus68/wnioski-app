import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DaneWniosku, StatusWniosku, Wniosek } from '../models/wniosek';

const API = '/api/wnioski';

export interface BladPola {
  pole: string;
  komunikat: string;
}

/** Błąd zwrócony przez API, z komunikatem gotowym do wyświetlenia. */
export class BladApi extends Error {
  constructor(
    message: string,
    readonly kod: number,
    readonly szczegoly: BladPola[] = [],
  ) {
    super(message);
  }
}

@Injectable({ providedIn: 'root' })
export class WnioskiService {
  private readonly http = inject(HttpClient);
  private readonly _wnioski = signal<Wniosek[]>([]);

  /** Wnioski pobrane z serwera (pamięć podręczna widoków). */
  readonly wnioski = this._wnioski.asReadonly();
  readonly ladowanie = signal(false);
  readonly blad = signal<string | null>(null);

  readonly liczbaWgStatusu = computed(() => {
    const wynik: Partial<Record<StatusWniosku, number>> = {};
    for (const w of this._wnioski()) wynik[w.status] = (wynik[w.status] ?? 0) + 1;
    return wynik;
  });

  async zaladuj(): Promise<void> {
    this.ladowanie.set(true);
    this.blad.set(null);
    try {
      this._wnioski.set(await this.wywolaj(this.http.get<Wniosek[]>(API)));
    } catch (e) {
      this.blad.set((e as Error).message);
    } finally {
      this.ladowanie.set(false);
    }
  }

  /** Zwraca wniosek z pamięci podręcznej, jeśli jest już pobrany. */
  zPamieci(id: string): Wniosek | undefined {
    return this._wnioski().find((w) => w.id === id);
  }

  async pobierz(id: string): Promise<Wniosek> {
    return this.zapamietaj(await this.wywolaj(this.http.get<Wniosek>(`${API}/${id}`)));
  }

  async utworz(dane: DaneWniosku, zloz: boolean): Promise<Wniosek> {
    return this.zapamietaj(await this.wywolaj(this.http.post<Wniosek>(API, { dane, zloz })));
  }

  async aktualizuj(id: string, dane: DaneWniosku, zloz: boolean): Promise<Wniosek> {
    return this.zapamietaj(await this.wywolaj(this.http.put<Wniosek>(`${API}/${id}`, { dane, zloz })));
  }

  async zmienStatus(id: string, status: StatusWniosku, komentarz: string): Promise<Wniosek> {
    return this.zapamietaj(
      await this.wywolaj(this.http.post<Wniosek>(`${API}/${id}/status`, { status, komentarz })),
    );
  }

  async usun(id: string): Promise<void> {
    await this.wywolaj(this.http.delete<void>(`${API}/${id}`));
    this._wnioski.update((lista) => lista.filter((w) => w.id !== id));
  }

  private zapamietaj(w: Wniosek): Wniosek {
    this._wnioski.update((lista) => {
      const bez = lista.filter((x) => x.id !== w.id);
      return [w, ...bez].sort((a, b) => b.zaktualizowano.localeCompare(a.zaktualizowano));
    });
    return w;
  }

  private async wywolaj<T>(zadanie: Parameters<typeof firstValueFrom<T>>[0]): Promise<T> {
    try {
      return await firstValueFrom(zadanie);
    } catch (e) {
      if (e instanceof HttpErrorResponse) {
        const body = e.error as { blad?: string; szczegoly?: BladPola[] } | null;
        if (e.status === 0 || ([502, 503, 504].includes(e.status) && !body?.blad))
          throw new BladApi('Brak połączenia z serwerem. Sprawdź, czy API jest uruchomione.', e.status);
        throw new BladApi(body?.blad ?? `Błąd serwera (${e.status}).`, e.status, body?.szczegoly ?? []);
      }
      throw e;
    }
  }
}
