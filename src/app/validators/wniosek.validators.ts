import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Sprawdza, czy data końcowa nie jest wcześniejsza niż początkowa. */
export const okresValidator: ValidatorFn = (grupa: AbstractControl): ValidationErrors | null => {
  const od = grupa.get('dataOd')?.value as string | null;
  const doo = grupa.get('dataDo')?.value as string | null;
  return od && doo && doo < od ? { okres: true } : null;
};

/** Polski numer telefonu: 9 cyfr, opcjonalnie z +48 i spacjami/myślnikami. */
export const telefonValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = (c.value as string | null)?.replace(/[\s-]/g, '') ?? '';
  if (!v) return null;
  return /^(\+48)?\d{9}$/.test(v) ? null : { telefon: true };
};
