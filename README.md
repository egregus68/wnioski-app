# e-Wnioski (Angular 22)

Aplikacja do wprowadzania i obsługi wniosków.

```bash
npm install
npm start        # http://localhost:4200
npm test
npm run build
```

## Funkcje
- Lista wniosków z licznikami statusów, wyszukiwarką i filtrami (typ, status).
- Formularz (Reactive Forms, typowany): typ, priorytet, tytuł, opis, dane wnioskodawcy,
  kwota (dla zwrotu kosztów / sprzętu / szkolenia), okres (urlop / szkolenie), załączniki, oświadczenie.
  Walidatory zależne od typu wniosku, walidacja telefonu i zakresu dat.
- Szkic (zapis bez pełnej walidacji) lub złożenie wniosku; edycja możliwa tylko dla szkiców.
- Szczegóły z obiegiem statusów: Złożony → W realizacji → Zaakceptowany / Odrzucony, komentarze i historia.
- Automatyczna numeracja `WN/0001/RRRR`, polska lokalizacja dat i kwot, widok do druku.
- Dane w `localStorage` (serwis `WnioskiService` na sygnałach — łatwy do podmiany na HTTP).

## Struktura
```
src/app/
  models/wniosek.ts              typy, słowniki, dozwolone przejścia statusów
  services/wnioski.service.ts    stan (signals) + localStorage
  validators/                    walidatory formularza
  pages/lista|formularz|szczegoly
```

## Migracja z Oracle Forms (forms2ng)

W `tools/forms2ng` znajduje się konwerter formularzy Oracle Forms (XML z `frmf2xml`) do komponentów Angular 22
wraz z runtime odtwarzającym zachowanie Forms, tłumaczeniem PL/SQL → TypeScript, kontraktem backendu i raportem migracji.

```bash
npm run forms2ng -- ./formularze_fmb_xml -p .   # generuje src/app/forms/*, trasa /forms
npm run test:forms2ng
```

Szczegóły: [tools/forms2ng/README.md](tools/forms2ng/README.md).

