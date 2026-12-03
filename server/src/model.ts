import { z } from 'zod';

export const TYPY = ['urlop', 'zwrot-kosztow', 'sprzet', 'szkolenie', 'inny'] as const;
export const STATUSY = ['szkic', 'zlozony', 'w-realizacji', 'zaakceptowany', 'odrzucony'] as const;
export const PRIORYTETY = ['niski', 'normalny', 'wysoki'] as const;
export const DZIALY = ['IT', 'Finanse', 'HR', 'Sprzedaż', 'Marketing', 'Administracja', 'Logistyka'] as const;

export type TypWniosku = (typeof TYPY)[number];
export type StatusWniosku = (typeof STATUSY)[number];

/** Typy wniosków, dla których wymagana jest kwota. */
export const TYPY_Z_KWOTA: readonly TypWniosku[] = ['zwrot-kosztow', 'sprzet', 'szkolenie'];
/** Typy wniosków, dla których wymagany jest okres. */
export const TYPY_Z_OKRESEM: readonly TypWniosku[] = ['urlop', 'szkolenie'];

/** Dozwolone przejścia między statusami. */
export const PRZEJSCIA: Record<StatusWniosku, readonly StatusWniosku[]> = {
  szkic: ['zlozony'],
  zlozony: ['w-realizacji', 'odrzucony'],
  'w-realizacji': ['zaakceptowany', 'odrzucony'],
  zaakceptowany: [],
  odrzucony: [],
};

const tekst = (max: number) => z.string().trim().max(max, `Maksymalnie ${max} znaków.`);

/**
 * Dane wniosku w wersji szkicu: wymagany jest tylko typ i tytuł,
 * pozostałe pola mogą być puste, ale muszą mieć poprawny format.
 */
export const daneSzkicu = z.object({
  typ: z.enum(TYPY, { error: 'Nieznany typ wniosku.' }),
  tytul: tekst(120).min(5, 'Tytuł musi mieć co najmniej 5 znaków.'),
  opis: tekst(2000).default(''),
  priorytet: z.enum(PRIORYTETY, { error: 'Nieznany priorytet.' }).default('normalny'),
  wnioskodawca: z
    .object({
      imie: tekst(100).default(''),
      nazwisko: tekst(100).default(''),
      email: tekst(200).default(''),
      telefon: tekst(30).default(''),
      dzial: z.union([z.literal(''), z.enum(DZIALY)], { error: 'Nieznany dział.' }).default(''),
    })
    .default({ imie: '', nazwisko: '', email: '', telefon: '', dzial: '' }),
  kwota: z.number({ error: 'Kwota musi być liczbą.' }).nonnegative('Kwota nie może być ujemna.').max(1e9).nullable().default(null),
  dataOd: z.iso.date({ error: 'Niepoprawna data (RRRR-MM-DD).' }).nullable().default(null),
  dataDo: z.iso.date({ error: 'Niepoprawna data (RRRR-MM-DD).' }).nullable().default(null),
  zalaczniki: z.array(tekst(255).min(1, 'Nazwa załącznika nie może być pusta.')).max(20, 'Maksymalnie 20 załączników.').default([]),
});

export type DaneWniosku = z.infer<typeof daneSzkicu>;

/** Pełna walidacja wymagana przy złożeniu wniosku. */
export const daneZlozone = daneSzkicu.superRefine((d, ctx) => {
  const blad = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  const w = d.wnioskodawca;

  if (d.opis.length < 20) blad(['opis'], 'Opis musi mieć co najmniej 20 znaków.');
  if (!w.imie) blad(['wnioskodawca', 'imie'], 'Imię jest wymagane.');
  if (!w.nazwisko) blad(['wnioskodawca', 'nazwisko'], 'Nazwisko jest wymagane.');
  if (!z.email().safeParse(w.email).success) blad(['wnioskodawca', 'email'], 'Niepoprawny adres e-mail.');
  if (w.telefon && !/^(\+48)?\d{9}$/.test(w.telefon.replace(/[\s-]/g, '')))
    blad(['wnioskodawca', 'telefon'], 'Podaj 9-cyfrowy numer (opcjonalnie z +48).');
  if (!w.dzial) blad(['wnioskodawca', 'dzial'], 'Wybierz dział.');

  if (TYPY_Z_KWOTA.includes(d.typ) && !(d.kwota && d.kwota > 0)) blad(['kwota'], 'Podaj kwotę większą od zera.');
  if (TYPY_Z_OKRESEM.includes(d.typ)) {
    if (!d.dataOd) blad(['dataOd'], 'Podaj datę początkową.');
    if (!d.dataDo) blad(['dataDo'], 'Podaj datę końcową.');
    if (d.dataOd && d.dataDo && d.dataDo < d.dataOd)
      blad(['dataDo'], 'Data końcowa nie może być wcześniejsza niż początkowa.');
  }
});

/** Usuwa pola, które nie dotyczą danego typu wniosku. */
export function normalizuj(d: DaneWniosku): DaneWniosku {
  return {
    ...d,
    kwota: TYPY_Z_KWOTA.includes(d.typ) ? d.kwota : null,
    dataOd: TYPY_Z_OKRESEM.includes(d.typ) ? d.dataOd : null,
    dataDo: TYPY_Z_OKRESEM.includes(d.typ) ? d.dataDo : null,
  };
}

export const zapisWniosku = z.object({
  dane: z.unknown(),
  zloz: z.boolean().default(false),
});

export const zmianaStatusu = z.object({
  status: z.enum(STATUSY, { error: 'Nieznany status.' }),
  komentarz: tekst(1000).default(''),
});

export const filtry = z.object({
  status: z.enum(STATUSY).optional(),
  typ: z.enum(TYPY).optional(),
  q: z.string().trim().max(200).optional(),
});

export interface WpisHistorii {
  data: string;
  status: StatusWniosku;
  komentarz: string;
}

export interface Wniosek extends DaneWniosku {
  id: string;
  numer: string;
  status: StatusWniosku;
  utworzono: string;
  zaktualizowano: string;
  historia: WpisHistorii[];
}
