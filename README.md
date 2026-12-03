# e-Wnioski (Angular 22 + Spring Boot 4)

Aplikacja do wprowadzania i obsługi wniosków z logowaniem i rolami.
Frontend: Angular 22. Backend: Java 21, Spring Boot 4.2 (Web MVC, Security, Data JPA), baza H2.

## Wymagania

- Node.js 22+ (frontend)
- Java 21+ (backend; Maven nie jest potrzebny — repozytorium zawiera Maven Wrapper `backend/mvnw`)

## Uruchomienie (tryb deweloperski)

```bash
npm install
```

W dwóch terminalach:

```bash
npm run backend   # Spring Boot na http://localhost:8080
```

```bash
npm start         # Angular na http://localhost:4200, /api przekierowane do :8080
```

## Uruchomienie produkcyjne (jeden proces)

Spring Boot serwuje zbudowany frontend z `dist/wnioski-app/browser`:

```bash
npm run build
cd backend && ./mvnw package && java -jar target/wnioski-backend-1.0.0.jar
```

Aplikacja: http://localhost:8080

## Konta demonstracyjne

Przy pierwszym starcie (pusta baza) zakładane są konta z hasłem **`Haslo123!`**:

| Login | Rola | Co może |
|---|---|---|
| `jan`, `ewa` | Wnioskodawca | składa własne wnioski, widzi tylko swoje |
| `anna` | Rozpatrujący | jak wyżej + widzi złożone wnioski wszystkich i je rozpatruje |
| `admin` | Administrator | jak rozpatrujący + zarządza użytkownikami, konsola H2 |

**Przed wdrożeniem** wyłącz konta demo (`DANE_DEMO=false`) albo zmień ich hasła w panelu „Użytkownicy”.

## Role i zasady

- Cudze szkice nie są widoczne dla nikogo. Edytować, składać i usuwać szkic może tylko jego autor.
- Rozpatrujący i administrator zmieniają statusy: Złożony → W realizacji → Zaakceptowany / Odrzucony
  (Złożony może też przejść od razu w Odrzucony). Nie mogą rozpatrywać własnych wniosków.
- Administrator dodaje użytkowników, zmienia role, resetuje hasła i dezaktywuje konta.
  Zmiana roli lub dezaktywacja działa od razu (bez ponownego logowania).
  W systemie zawsze zostaje co najmniej jeden aktywny administrator.
- Walidacja wniosku jest wykonywana na serwerze (te same reguły co w formularzu).

## Bezpieczeństwo

- Logowanie sesyjne (ciasteczko `JSESSIONID`, HttpOnly, SameSite=Lax, wygasa po 30 min bezczynności).
- Hasła przechowywane jako skróty bcrypt.
- Ochrona CSRF: Spring ustawia ciasteczko `XSRF-TOKEN`, Angular odsyła je w nagłówku `X-XSRF-TOKEN`.
- Uprawnienia sprawdzane na serwerze; frontend jedynie ukrywa niedostępne akcje.

## Konfiguracja (zmienne środowiskowe)

| Zmienna | Domyślnie | Opis |
|---|---|---|
| `PORT` | `8080` | port serwera |
| `DB_URL` | `jdbc:h2:file:./data/wnioski` | adres bazy (plik w `backend/data/`) |
| `DB_USER` / `DB_PASSWORD` | `sa` / pusty | dane dostępowe do bazy |
| `DANE_DEMO` | `true` | zakładanie kont demonstracyjnych |
| `H2_CONSOLE` | `true` | konsola H2 pod `/h2-console` (tylko dla administratora) |
| `FRONTEND_DIR` | `../dist/wnioski-app/browser` | katalog zbudowanego frontendu |

Schemat bazy tworzy i aktualizuje Hibernate (`ddl-auto: update`).

## API

| Metoda | Ścieżka | Kto | Opis |
|---|---|---|---|
| POST | `/api/auth/login` | wszyscy | logowanie (formularz: `login`, `haslo`) |
| POST | `/api/auth/logout` | zalogowani | wylogowanie |
| GET | `/api/auth/me` | zalogowani | dane zalogowanego użytkownika |
| GET | `/api/wnioski?status=&typ=&q=` | zalogowani | widoczne wnioski z filtrami |
| GET | `/api/wnioski/{id}` | zalogowani | szczegóły z historią |
| POST | `/api/wnioski` | zalogowani | nowy wniosek: `{ "dane": {...}, "zloz": true/false }` |
| PUT | `/api/wnioski/{id}` | autor | edycja szkicu (z `zloz: true` — złożenie) |
| POST | `/api/wnioski/{id}/status` | rozpatrujący / autor* | `{ "status": "w-realizacji", "komentarz": "..." }` |
| DELETE | `/api/wnioski/{id}` | autor | usunięcie szkicu |
| GET/POST | `/api/uzytkownicy` | admin | lista / nowy użytkownik |
| PATCH | `/api/uzytkownicy/{login}` | admin | `{ "rola"?, "aktywny"?, "haslo"? }` |

\* autor może tylko złożyć własny szkic (`zlozony`).

Błędy: `{ "blad": "...", "szczegoly": [{ "pole": "opis", "komunikat": "..." }] }` z kodami 400 / 401 / 403 / 404 / 409.

## Testy

```bash
npm test               # frontend (Vitest)
npm run test:backend   # backend (JUnit + MockMvc + Spring Security Test)
```

## Struktura

```
src/app/                        frontend Angular
  auth/                         logowanie: serwis, guardy, interceptor 401
  pages/lista|formularz|szczegoly|logowanie|uzytkownicy
  services/wnioski.service.ts   komunikacja z API
backend/src/main/java/pl/wnioski/
  config/                       Spring Security, serwowanie frontendu, dane demo
  uzytkownik/                   encja, role, logowanie, zarządzanie użytkownikami
  wniosek/                      encje, walidacja, reguły obiegu, REST API
  blad/                         jednolity format błędów
```
