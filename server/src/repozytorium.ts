import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DaneWniosku, StatusWniosku, Wniosek, WpisHistorii } from './model.ts';

interface WierszWniosku {
  id: string;
  numer: string;
  status: StatusWniosku;
  dane: string;
  utworzono: string;
  zaktualizowano: string;
}

export interface Filtry {
  status?: StatusWniosku;
  typ?: string;
  q?: string;
}

/** Dostęp do danych wniosków w bazie SQLite. */
export class Repozytorium {
  private readonly db: DatabaseSync;

  constructor(sciezka: string) {
    if (sciezka !== ':memory:') mkdirSync(dirname(sciezka), { recursive: true });
    this.db = new DatabaseSync(sciezka);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS wnioski (
        id             TEXT PRIMARY KEY,
        numer          TEXT NOT NULL UNIQUE,
        rok            INTEGER NOT NULL,
        nr             INTEGER NOT NULL,
        status         TEXT NOT NULL,
        dane           TEXT NOT NULL CHECK (json_valid(dane)),
        utworzono      TEXT NOT NULL,
        zaktualizowano TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS historia (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        wniosek_id TEXT NOT NULL REFERENCES wnioski(id) ON DELETE CASCADE,
        data       TEXT NOT NULL,
        status     TEXT NOT NULL,
        komentarz  TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS historia_wniosek ON historia(wniosek_id);
    `);
  }

  lista(f: Filtry = {}): Wniosek[] {
    const warunki: string[] = [];
    const param: Record<string, string> = {};
    if (f.status) {
      warunki.push('status = :status');
      param['status'] = f.status;
    }
    if (f.typ) {
      warunki.push("json_extract(dane, '$.typ') = :typ");
      param['typ'] = f.typ;
    }
    if (f.q) {
      warunki.push(`lower(numer || ' ' || json_extract(dane, '$.tytul') || ' ' ||
        json_extract(dane, '$.wnioskodawca.imie') || ' ' || json_extract(dane, '$.wnioskodawca.nazwisko'))
        LIKE '%' || lower(:q) || '%'`);
      param['q'] = f.q;
    }
    const sql = `SELECT * FROM wnioski ${warunki.length ? 'WHERE ' + warunki.join(' AND ') : ''}
                 ORDER BY zaktualizowano DESC`;
    const wiersze = this.db.prepare(sql).all(param) as unknown as WierszWniosku[];
    const historia = this.historiaDla(wiersze.map((w) => w.id));
    return wiersze.map((w) => this.mapuj(w, historia.get(w.id) ?? []));
  }

  pobierz(id: string): Wniosek | undefined {
    const w = this.db.prepare('SELECT * FROM wnioski WHERE id = ?').get(id) as unknown as WierszWniosku | undefined;
    return w && this.mapuj(w, this.historiaDla([id]).get(id) ?? []);
  }

  utworz(dane: DaneWniosku, status: StatusWniosku, komentarz: string): Wniosek {
    const id = randomUUID();
    const teraz = new Date().toISOString();
    const rok = new Date().getFullYear();
    this.transakcja(() => {
      const { nr } = this.db
        .prepare('SELECT coalesce(max(nr), 0) + 1 AS nr FROM wnioski WHERE rok = ?')
        .get(rok) as { nr: number };
      const numer = `WN/${String(nr).padStart(4, '0')}/${rok}`;
      this.db
        .prepare('INSERT INTO wnioski (id, numer, rok, nr, status, dane, utworzono, zaktualizowano) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, numer, rok, nr, status, JSON.stringify(dane), teraz, teraz);
      this.dodajHistorie(id, teraz, status, komentarz);
    });
    return this.pobierz(id)!;
  }

  aktualizuj(id: string, dane: DaneWniosku, status: StatusWniosku, komentarz?: string): Wniosek {
    const teraz = new Date().toISOString();
    this.transakcja(() => {
      this.db
        .prepare('UPDATE wnioski SET dane = ?, status = ?, zaktualizowano = ? WHERE id = ?')
        .run(JSON.stringify(dane), status, teraz, id);
      if (komentarz) this.dodajHistorie(id, teraz, status, komentarz);
    });
    return this.pobierz(id)!;
  }

  zmienStatus(id: string, status: StatusWniosku, komentarz: string): Wniosek {
    const teraz = new Date().toISOString();
    this.transakcja(() => {
      this.db.prepare('UPDATE wnioski SET status = ?, zaktualizowano = ? WHERE id = ?').run(status, teraz, id);
      this.dodajHistorie(id, teraz, status, komentarz);
    });
    return this.pobierz(id)!;
  }

  usun(id: string): void {
    this.db.prepare('DELETE FROM wnioski WHERE id = ?').run(id);
  }

  zamknij(): void {
    this.db.close();
  }

  private dodajHistorie(id: string, data: string, status: StatusWniosku, komentarz: string): void {
    this.db
      .prepare('INSERT INTO historia (wniosek_id, data, status, komentarz) VALUES (?, ?, ?, ?)')
      .run(id, data, status, komentarz);
  }

  private historiaDla(ids: string[]): Map<string, WpisHistorii[]> {
    const wynik = new Map<string, WpisHistorii[]>();
    if (!ids.length) return wynik;
    const wiersze = this.db
      .prepare(`SELECT wniosek_id, data, status, komentarz FROM historia
                WHERE wniosek_id IN (SELECT value FROM json_each(?)) ORDER BY id`)
      .all(JSON.stringify(ids)) as unknown as (WpisHistorii & { wniosek_id: string })[];
    for (const { wniosek_id, ...wpis } of wiersze) {
      if (!wynik.has(wniosek_id)) wynik.set(wniosek_id, []);
      wynik.get(wniosek_id)!.push(wpis);
    }
    return wynik;
  }

  private mapuj(w: WierszWniosku, historia: WpisHistorii[]): Wniosek {
    return {
      ...(JSON.parse(w.dane) as DaneWniosku),
      id: w.id,
      numer: w.numer,
      status: w.status,
      utworzono: w.utworzono,
      zaktualizowano: w.zaktualizowano,
      historia,
    };
  }

  private transakcja(fn: () => void): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      fn();
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
}
