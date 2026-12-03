export type Rola = 'WNIOSKODAWCA' | 'ROZPATRUJACY' | 'ADMIN';

export interface Uzytkownik {
  login: string;
  imie: string;
  nazwisko: string;
  email: string;
  dzial: string | null;
  rola: Rola;
  aktywny: boolean;
}

export const ROLE: Record<Rola, string> = {
  WNIOSKODAWCA: 'Wnioskodawca',
  ROZPATRUJACY: 'Rozpatrujący',
  ADMIN: 'Administrator',
};
