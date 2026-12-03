export type TypWniosku = 'urlop' | 'zwrot-kosztow' | 'sprzet' | 'szkolenie' | 'inny';
export type StatusWniosku = 'szkic' | 'zlozony' | 'w-realizacji' | 'zaakceptowany' | 'odrzucony';
export type Priorytet = 'niski' | 'normalny' | 'wysoki';

export interface Wnioskodawca {
  imie: string;
  nazwisko: string;
  email: string;
  telefon: string;
  dzial: string;
}

export interface WpisHistorii {
  data: string;
  status: StatusWniosku;
  komentarz: string;
  /** Imię i nazwisko osoby, która dokonała zmiany. */
  autor: string;
}

export interface AutorWniosku {
  login: string;
  imieNazwisko: string;
}

export interface Wniosek {
  id: string;
  numer: string;
  typ: TypWniosku;
  tytul: string;
  opis: string;
  priorytet: Priorytet;
  wnioskodawca: Wnioskodawca;
  kwota: number | null;
  dataOd: string | null;
  dataDo: string | null;
  zalaczniki: string[];
  status: StatusWniosku;
  autor: AutorWniosku;
  utworzono: string;
  zaktualizowano: string;
  historia: WpisHistorii[];
}

export type DaneWniosku = Pick<
  Wniosek,
  'typ' | 'tytul' | 'opis' | 'priorytet' | 'wnioskodawca' | 'kwota' | 'dataOd' | 'dataDo' | 'zalaczniki'
>;

export const TYPY_WNIOSKOW: Record<TypWniosku, string> = {
  urlop: 'Wniosek urlopowy',
  'zwrot-kosztow': 'Zwrot kosztów',
  sprzet: 'Zakup sprzętu',
  szkolenie: 'Szkolenie',
  inny: 'Inny',
};

export const STATUSY: Record<StatusWniosku, string> = {
  szkic: 'Szkic',
  zlozony: 'Złożony',
  'w-realizacji': 'W realizacji',
  zaakceptowany: 'Zaakceptowany',
  odrzucony: 'Odrzucony',
};

export const PRIORYTETY: Record<Priorytet, string> = {
  niski: 'Niski',
  normalny: 'Normalny',
  wysoki: 'Wysoki',
};

export const DZIALY = ['IT', 'Finanse', 'HR', 'Sprzedaż', 'Marketing', 'Administracja', 'Logistyka'];

/** Typy wniosków, dla których wymagana jest kwota. */
export const TYPY_Z_KWOTA: TypWniosku[] = ['zwrot-kosztow', 'sprzet', 'szkolenie'];
/** Typy wniosków, dla których wymagany jest okres. */
export const TYPY_Z_OKRESEM: TypWniosku[] = ['urlop', 'szkolenie'];

/** Dozwolone przejścia między statusami. */
export const PRZEJSCIA: Record<StatusWniosku, StatusWniosku[]> = {
  szkic: ['zlozony'],
  zlozony: ['w-realizacji', 'odrzucony'],
  'w-realizacji': ['zaakceptowany', 'odrzucony'],
  zaakceptowany: [],
  odrzucony: [],
};

export const entries = <K extends string>(r: Record<K, string>) =>
  Object.entries(r) as [K, string][];
