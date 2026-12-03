// forms2ng runtime: komunikacja z backendem wg kontraktu opisanego w BACKEND-CONTRACT.md.
// Przeglądarka nigdy nie wysyła SQL - tylko nazwy bloków/LOV/zapytań i wartości parametrów.
import { HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** Bazowy URL API (domyślnie /api). Nadpisz: { provide: FORMS_API_BASE_URL, useValue: 'https://...' } */
export const FORMS_API_BASE_URL = new InjectionToken<string>('FORMS_API_BASE_URL', {
  factory: () => '/api',
});

export type Row = Record<string, unknown>;
export interface TabularResult {
  columns: string[];
  rows: unknown[][];
}

export interface BlockChanges {
  inserts: Row[];
  updates: { key: Row; values: Row }[];
  deletes: { key: Row }[];
}

@Injectable({ providedIn: 'root' })
export class FormsApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(FORMS_API_BASE_URL);

  private url(form: string, ...parts: string[]) {
    return [this.base, 'forms', form, ...parts]
      .map(encodeURI)
      .join('/')
      .replace(/\/+/g, '/')
      .replace(':/', '://');
  }

  /** Zapytanie bloku (Execute Query). criteria = wartości z trybu Enter Query (QBE). */
  queryBlock(form: string, block: string, criteria: Row, maxRows = 500): Promise<Row[]> {
    return firstValueFrom(
      this.http.post<Row[]>(this.url(form, 'blocks', block, 'query'), { criteria, maxRows }),
    );
  }

  /** Zatwierdzenie wszystkich zmian formularza w JEDNEJ transakcji (Commit Form). */
  commit(
    form: string,
    blocks: Record<string, BlockChanges>,
  ): Promise<{ blocks?: Record<string, { inserted?: Row[] }> }> {
    return firstValueFrom(
      this.http.post<{ blocks?: Record<string, { inserted?: Row[] }> }>(this.url(form, 'commit'), {
        blocks,
      }),
    );
  }

  /** Lista wartości (LOV). */
  lov(form: string, lov: string, filter: string, binds: Row = {}): Promise<TabularResult> {
    return firstValueFrom(
      this.http.post<TabularResult>(this.url(form, 'lovs', lov), { filter, binds }),
    );
  }

  /** Nazwane zapytanie wygenerowane z SQL osadzonego w triggerze. */
  namedQuery(form: string, id: string, binds: Row): Promise<TabularResult> {
    return firstValueFrom(this.http.post<TabularResult>(this.url(form, 'queries', id), { binds }));
  }
}
