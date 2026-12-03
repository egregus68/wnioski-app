import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  PRZEJSCIA,
  daneSzkicu,
  daneZlozone,
  filtry,
  normalizuj,
  zapisWniosku,
  zmianaStatusu,
  type Wniosek,
} from './model.ts';
import type { Repozytorium } from './repozytorium.ts';

/** Błąd zwracany klientowi z określonym kodem HTTP. */
export class BladApi extends Error {
  readonly kod: number;
  readonly szczegoly?: { pole: string; komunikat: string }[];

  constructor(kod: number, message: string, szczegoly?: { pole: string; komunikat: string }[]) {
    super(message);
    this.kod = kod;
    this.szczegoly = szczegoly;
  }
}

function waliduj<T extends z.ZodType>(schemat: T, dane: unknown, komunikat = 'Niepoprawne dane.'): z.output<T> {
  const wynik = schemat.safeParse(dane);
  if (wynik.success) return wynik.data;
  throw new BladApi(
    400,
    komunikat,
    wynik.error.issues.map((i) => ({ pole: i.path.join('.'), komunikat: i.message })),
  );
}

export interface OpcjeAplikacji {
  /** Katalog ze zbudowanym frontendem (serwowany statycznie, jeśli istnieje). */
  katalogFrontendu?: string;
}

export function utworzAplikacje(repo: Repozytorium, opcje: OpcjeAplikacji = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();

  const znajdz = (req: Request<{ id: string }>): Wniosek => {
    const w = repo.pobierz(req.params.id);
    if (!w) throw new BladApi(404, 'Nie znaleziono wniosku.');
    return w;
  };

  api.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  api.get('/wnioski', (req, res) => {
    res.json(repo.lista(waliduj(filtry, req.query, 'Niepoprawne parametry filtrowania.')));
  });

  api.get('/wnioski/:id', (req, res) => {
    res.json(znajdz(req));
  });

  api.post('/wnioski', (req, res) => {
    const { dane, zloz } = waliduj(zapisWniosku, req.body);
    const d = normalizuj(waliduj(zloz ? daneZlozone : daneSzkicu, dane, 'Formularz zawiera błędy.'));
    const w = zloz ? repo.utworz(d, 'zlozony', 'Wniosek złożony') : repo.utworz(d, 'szkic', 'Utworzono szkic');
    res.status(201).location(`/api/wnioski/${w.id}`).json(w);
  });

  api.put('/wnioski/:id', (req, res) => {
    const obecny = znajdz(req);
    if (obecny.status !== 'szkic') throw new BladApi(409, 'Edytować można tylko wnioski w statusie „Szkic”.');
    const { dane, zloz } = waliduj(zapisWniosku, req.body);
    const d = normalizuj(waliduj(zloz ? daneZlozone : daneSzkicu, dane, 'Formularz zawiera błędy.'));
    res.json(zloz ? repo.aktualizuj(obecny.id, d, 'zlozony', 'Wniosek złożony') : repo.aktualizuj(obecny.id, d, 'szkic'));
  });

  api.post('/wnioski/:id/status', (req, res) => {
    const obecny = znajdz(req);
    const { status, komentarz } = waliduj(zmianaStatusu, req.body);
    if (!PRZEJSCIA[obecny.status].includes(status))
      throw new BladApi(409, `Niedozwolona zmiana statusu: ${obecny.status} → ${status}.`);
    if (status === 'zlozony') waliduj(daneZlozone, obecny, 'Wniosek nie jest kompletny i nie może zostać złożony.');
    res.json(repo.zmienStatus(obecny.id, status, komentarz || 'Zmiana statusu'));
  });

  api.delete('/wnioski/:id', (req, res) => {
    const obecny = znajdz(req);
    if (obecny.status !== 'szkic') throw new BladApi(409, 'Usunąć można tylko wnioski w statusie „Szkic”.');
    repo.usun(obecny.id);
    res.status(204).end();
  });

  api.use((_req, _res) => {
    throw new BladApi(404, 'Nie znaleziono zasobu.');
  });

  app.use('/api', api);

  const katalog = opcje.katalogFrontendu;
  if (katalog && existsSync(join(katalog, 'index.html'))) {
    app.use(express.static(katalog));
    app.get('/{*sciezka}', (_req, res) => res.sendFile(join(katalog, 'index.html')));
  }

  const obslugaBledow: ErrorRequestHandler = (err, _req, res: Response, _next) => {
    if (err instanceof BladApi) {
      res.status(err.kod).json({ blad: err.message, szczegoly: err.szczegoly });
    } else if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ blad: 'Niepoprawny JSON w treści żądania.' });
    } else if (err?.type === 'entity.too.large') {
      res.status(413).json({ blad: 'Zbyt duże żądanie.' });
    } else {
      console.error(err);
      res.status(500).json({ blad: 'Wewnętrzny błąd serwera.' });
    }
  };
  app.use(obslugaBledow);

  return app;
}
