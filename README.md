# e-Wnioski (Angular 22 + Node.js API)

Aplikacja do wprowadzania i obsługi wniosków: frontend w Angularze 22, backend w Node.js (Express 5, SQLite).

## Uruchomienie (tryb deweloperski)

Wymagany Node.js ≥ 22.18. `npm install` instaluje też zależności serwera (`server/`).

```bash
npm install
```

W dwóch terminalach:

```bash
npm run api:dev   # API na http://localhost:3000/api (przeładowuje się po zmianach)
```

```bash
npm start         # frontend na http://localhost:4200, /api przekierowane do :3000
```

## Uruchomienie produkcyjne

Serwer API serwuje też zbudowany frontend, więc wystarczy jeden proces:

```bash
npm run build && npm run api   # http://localhost:3000
```

Zmienne środowiskowe: `PORT` (domyślnie 3000), `DB_PATH` (domyślnie `server/data/wnioski.db`).

## Testy

```bash
npm test          # frontend (Vitest)
npm run test:api  # API (node:test)
```

## API

| Metoda | Ścieżka | Opis |
|---|---|---|
| GET | `/api/wnioski?status=&typ=&q=` | Lista wniosków z opcjonalnymi filtrami |
| GET | `/api/wnioski/:id` | Szczegóły wniosku z historią |
| POST | `/api/wnioski` | Nowy wniosek. Treść: `{ "dane": {...}, "zloz": true/false }` |
| PUT | `/api/wnioski/:id` | Edycja szkicu (i opcjonalne złożenie przez `zloz: true`) |
| POST | `/api/wnioski/:id/status` | Zmiana statusu: `{ "status": "w-realizacji", "komentarz": "..." }` |
| DELETE | `/api/wnioski/:id` | Usunięcie szkicu |
| GET | `/api/health` | Stan serwera |

Zasady wymuszane przez serwer:
- Szkic wymaga tylko typu i tytułu. Złożenie wymaga pełnej walidacji (te same reguły co w formularzu: opis ≥ 20 znaków, dane wnioskodawcy, e-mail, telefon, kwota dla zwrotu kosztów / sprzętu / szkolenia, okres dla urlopu / szkolenia, kolejność dat).
- Numer `WN/0001/RRRR` nadaje serwer.
- Dozwolone przejścia statusów: Szkic → Złożony → W realizacji → Zaakceptowany / Odrzucony (Złożony może też przejść od razu w Odrzucony).
- Edytować i usuwać można tylko szkice (inaczej `409`).
- Błędy walidacji: `400 { "blad": "...", "szczegoly": [{ "pole": "opis", "komunikat": "..." }] }`.

## Struktura

```
src/app/
  models/wniosek.ts              typy, słowniki, dozwolone przejścia statusów
  services/wnioski.service.ts    komunikacja z API (HttpClient) + stan na sygnałach
  validators/                    walidatory formularza
  pages/lista|formularz|szczegoly
server/
  src/model.ts                   schematy Zod i reguły biznesowe
  src/repozytorium.ts            dostęp do bazy SQLite (node:sqlite)
  src/app.ts                     trasy Express i obsługa błędów
  src/index.ts                   start serwera
  test/api.test.ts               testy API
```
