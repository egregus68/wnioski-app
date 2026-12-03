# forms2ng – konwerter Oracle Forms → Angular 22

Narzędzie CLI, które zamienia moduły Oracle Forms (`.fmb` → XML z `frmf2xml`) na działające komponenty
**Angular 22** (standalone, signals, OnPush/zoneless, nowy control flow `@if/@for`, Reactive Forms), razem z:

- **runtime `forms-runtime`** – odtwarza semantykę Forms w przeglądarce: bloki i rekordy (statusy NEW/INSERT/QUERY/CHANGED),
  tryb _Enter Query_ (QBE), _Execute Query_, master-detail, _Commit Form_ w jednej transakcji, LOV, alerty,
  `:GLOBAL`/`:PARAMETER`/`:SYSTEM`, hierarchia triggerów (element → blok → formularz), klawisze funkcyjne (F10, F11, Ctrl+F11, F9, F6…);
- **tłumaczem PL/SQL → TypeScript** dla triggerów i program units (IF/ELSIF, pętle, kursory, wyjątki, wbudowane funkcje Forms i SQL);
- **kontraktem backendu** (`BACKEND-CONTRACT.md` + `contracts/*.contract.json`) – SQL z formularza **nie trafia do przeglądarki**,
  tylko do opisu endpointów, które implementuje backend;
- **raportem migracji** (`MIGRATION-REPORT.md`) – co przetłumaczono automatycznie, częściowo i co wymaga pracy ręcznej.

![Wygenerowany formularz](docs/screenshot.png)

## Szybki start (w repozytorium wnioski-app)

Narzędzie leży w `tools/forms2ng`, a jego zależność (`fast-xml-parser`) jest w `devDependencies` aplikacji,
więc wystarczy `npm install` w katalogu głównym repozytorium.

1. Na maszynie z Oracle Forms Builder skonwertuj pliki binarne do XML:

```bash
frmf2xml OVERWRITE=YES *.fmb
```

2. Wygeneruj formularze do tej aplikacji (z katalogu głównego repozytorium):

```bash
npm run forms2ng -- ./sciezka/do/formularzy -p .
```

W trybie `--project` narzędzie: zapisuje formularze do `src/app/forms/<nazwa>/`, kopiuje `src/app/forms-runtime/`,
dodaje trasę `/forms` (istniejąca strona główna aplikacji zostaje bez zmian), `provideHttpClient(withFetch())`,
motyw w `styles.scss` (`@use`) / `styles.css` (`@import`). Raport i kontrakt API trafiają do `forms2ng/`.

3. Zaimplementuj backend wg `forms2ng/BACKEND-CONTRACT.md` i uruchom `npm start`. Formularze są pod `/forms/<nazwa>`.

Podgląd bez zmieniania aplikacji: `npm run forms2ng -- tools/forms2ng/samples -o ./forms2ng-out`.
Testy narzędzia: `npm run test:forms2ng`.

### Opcje

| Opcja                  | Opis                                                                          |
| ---------------------- | ----------------------------------------------------------------------------- |
| `-o, --out <dir>`      | katalog wyjściowy (domyślnie `./forms2ng-out`)                                |
| `-p, --project <dir>`  | zapis bezpośrednio do projektu Angular                                        |
| `--no-runtime`         | nie nadpisuj `forms-runtime` (np. po własnych zmianach)                       |
| `--frmf2xml <ścieżka>` | automatyczna konwersja `.fmb` (wymaga Oracle Forms; także zmienna `FRMF2XML`) |
| `--dump-ir`            | zapisz model pośredni formularza (JSON) – przydatny do własnych generatorów   |

Wejściem może być plik `*_fmb.xml`, plik `.fmb` lub katalog (przetwarzane są wszystkie `.xml`/`.fmb`).
Kolejne uruchomienia dopisują formularze do `forms-manifest.json`, więc trasy i strona startowa obejmują wszystkie formularze.

## Co jest konwertowane

| Oracle Forms                                                                                                       | Angular                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Moduł formularza                                                                                                   | komponent standalone `XxxForm` (`.ts/.html/.css`) + `xxx-form.model.ts`                                                      |
| Blok danych (bazodanowy / kontrolny)                                                                               | `BlockState` (signals + `FormGroup`), sekcja z tabelą rekordów (gdy _Records Displayed_ > 1) i formularzem bieżącego rekordu |
| Text Item / Display Item                                                                                           | `<input>` (text/number/date/datetime-local), `<textarea>` (MultiLine), `<output>`                                            |
| List Item / Radio Group / Check Box                                                                                | `<select>`, grupa `radio`, checkbox z wartościami _Checked/Unchecked Value_                                                  |
| Push Button                                                                                                        | `<button>` → `WHEN-BUTTON-PRESSED`                                                                                           |
| Required, Maximum Length, Lowest/Highest Allowed Value, Case Restriction, Initial Value (`$$DATE$$`, `:GLOBAL.x`…) | walidatory i zachowanie runtime                                                                                              |
| Hint / Tooltip, Format Mask                                                                                        | `title`, `placeholder` (maska nie jest wymuszana – patrz raport)                                                             |
| Tab canvas / tab pages                                                                                             | zakładki                                                                                                                     |
| Relacja (master-detail)                                                                                            | automatyczna koordynacja + klucz obcy w nowych rekordach detalu                                                              |
| LOV + Record Group                                                                                                 | dialog z wyszukiwaniem, mapowanie _Return Item_; SQL → kontrakt backendu                                                     |
| Alert                                                                                                              | dialog z przyciskami, `SHOW_ALERT` zwraca numer przycisku                                                                    |
| Triggery i program units                                                                                           | metody `async` z oryginalnym PL/SQL w komentarzu                                                                             |
| Image, Chart, OLE/ActiveX/Bean, menu, biblioteki `.pll`                                                            | placeholder / ostrzeżenie w raporcie                                                                                         |

### Tłumaczenie PL/SQL

Obsługiwane m.in.: `:=`, `IF/ELSIF/ELSE`, `AND/OR/NOT`, `IS [NOT] NULL`, `[NOT] IN (...)`, `BETWEEN`, `LIKE`, `||`,
`DECLARE` + zmienne lokalne, `BEGIN…EXCEPTION WHEN … END` (→ `try/catch`), `FOR i IN a..b`, `FOR r IN (SELECT…)`/kursor, `WHILE`, `LOOP`/`EXIT WHEN`,
`RETURN`, `RAISE FORM_TRIGGER_FAILURE`, wywołania program units, ~35 funkcji SQL (`NVL`, `DECODE`, `TO_CHAR`, `SUBSTR`, `ADD_MONTHS`…)
oraz ~60 wbudowanych procedur Forms (`MESSAGE`, `GO_BLOCK`, `GO_ITEM`, `EXECUTE_QUERY`, `COMMIT_FORM`, `SET_ITEM_PROPERTY`, `NAME_IN`, `COPY`, `SHOW_LOV`, `SHOW_ALERT`, `CALL_FORM`, `WEB.SHOW_DOCUMENT`…).

**SQL osadzony w triggerach** (`SELECT … INTO`, pętle kursorowe, `INSERT/UPDATE/DELETE`) jest zamieniany na wywołania
_nazwanych zapytań_ (`this.forms.queryOne('EMP_POST_QUERY_Q1', { EMP_MGR: … })`), a sam SQL z bindami trafia do kontraktu backendu.

Strategia jest konserwatywna: instrukcja, której nie da się pewnie przetłumaczyć, zostaje jako `// TODO(forms2ng) …`
(status 🟡), a gdy nie da się zachować struktury (np. `CASE`, pakiety) – cała metoda wywołuje `forms.notImplemented()` (status 🔴).
Oryginalny PL/SQL jest zawsze w komentarzu JSDoc nad metodą.

## Architektura

```
bin/forms2ng.js            CLI
src/parser.js              XML (frmf2xml) -> model pośredni (IR)
src/plsql.js               lexer + tłumacz PL/SQL -> TypeScript
src/generators/angular.js  IR -> komponent, szablon, model, kontrakt
src/generators/docs.js     BACKEND-CONTRACT.md, MIGRATION-REPORT.md
src/convert.js             orkiestracja, tryb --project
runtime/                   biblioteka kopiowana do src/app/forms-runtime (Angular 22)
samples/DEPT_EMP_fmb.xml   przykładowy formularz master-detail
test/                      testy (node --test)
```

## Weryfikacja

- `npm run test:forms2ng` – testy parsera i tłumacza PL/SQL.
- Przykład został wygenerowany do świeżego projektu **Angular 22.3** (`ng new --zoneless`, domyślny `strict`) i zbudowany `ng build` bez błędów,
  a następnie przetestowany w przeglądarce (Playwright, backend zamockowany wg kontraktu): start formularza z `EXECUTE_QUERY`, `POST-QUERY`,
  master-detail, `WHEN-VALIDATE-ITEM` z `RAISE FORM_TRIGGER_FAILURE`, funkcja PL/SQL, `WHEN-LIST-CHANGED` + `SET_ITEM_PROPERTY`, LOV,
  `KEY-COMMIT` (F10), alert + procedura z kursorem i `UPDATE`, _Enter Query_/_Execute Query_ z `%`.

## Ograniczenia (świadome)

- Pliki `.fmb` wymagają `frmf2xml` (część Oracle Forms) – format binarny nie jest publicznie udokumentowany.
- Brak konwersji: menu (`.mmb`), bibliotek `.pll`, `.olb` (dziedziczenie z Object Library musi być rozwinięte w XML – `frmf2xml` robi to domyślnie),
  układu pikselowego canvasów (używany jest responsywny grid w kolejności Y/X), canvasów stacked, okien wielokrotnych, timerów, `HOST`.
- `DEFAULT_WHERE`/`ORDER_BY` ustawiane w runtime nie są wysyłane z przeglądarki (bezpieczeństwo) – przenieś logikę do backendu.
- Backend nie jest generowany – jest precyzyjny kontrakt (JSON), z którego łatwo go wygenerować dla wybranej technologii.
