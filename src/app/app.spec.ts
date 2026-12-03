import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { WnioskiService } from './services/wnioski.service';
import { DaneWniosku } from './models/wniosek';

const dane: DaneWniosku = {
  typ: 'sprzet',
  tytul: 'Nowy monitor',
  opis: 'Potrzebuję drugiego monitora do pracy.',
  priorytet: 'normalny',
  wnioskodawca: { imie: 'Jan', nazwisko: 'Kowalski', email: 'jan@example.com', telefon: '', dzial: 'IT' },
  kwota: 899,
  dataOd: null,
  dataDo: null,
  zalaczniki: [],
};

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([])] });
  });

  it('renderuje nawigację', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.logo')?.textContent).toContain('e-Wnioski');
  });
});

describe('WnioskiService', () => {
  beforeEach(() => localStorage.clear());

  it('tworzy wniosek z numerem i historią', () => {
    const s = TestBed.inject(WnioskiService);
    const w = s.utworz(dane, true);
    expect(w.numer).toMatch(/^WN\/0001\/\d{4}$/);
    expect(w.status).toBe('zlozony');
    expect(s.utworz(dane, false).numer).toMatch(/^WN\/0002\//);
    expect(s.liczbaWgStatusu()).toEqual({ zlozony: 1, szkic: 1 });
  });

  it('zmienia status i dopisuje historię', () => {
    const s = TestBed.inject(WnioskiService);
    const w = s.utworz(dane, true);
    s.zmienStatus(w.id, 'odrzucony', 'Brak budżetu');
    const po = s.pobierz(w.id)!;
    expect(po.status).toBe('odrzucony');
    expect(po.historia.at(-1)?.komentarz).toBe('Brak budżetu');
  });
});
