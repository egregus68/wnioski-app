import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { DaneWniosku, Wniosek } from './models/wniosek';
import { BladApi, WnioskiService } from './services/wnioski.service';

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

const wniosek = (nadpisz: Partial<Wniosek> = {}): Wniosek => ({
  ...dane,
  id: 'a1',
  numer: 'WN/0001/2026',
  status: 'zlozony',
  utworzono: '2026-12-01T10:00:00Z',
  zaktualizowano: '2026-12-01T10:00:00Z',
  historia: [],
  ...nadpisz,
});

describe('App', () => {
  it('renderuje nawigację', async () => {
    TestBed.configureTestingModule({ imports: [App], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.logo')?.textContent).toContain('e-Wnioski');
  });
});

describe('WnioskiService', () => {
  let service: WnioskiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(WnioskiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('wczytuje listę i liczy statusy', async () => {
    const p = service.zaladuj();
    http.expectOne('/api/wnioski').flush([wniosek(), wniosek({ id: 'a2', status: 'szkic' })]);
    await p;
    expect(service.wnioski().length).toBe(2);
    expect(service.liczbaWgStatusu()).toEqual({ zlozony: 1, szkic: 1 });
  });

  it('wysyła nowy wniosek i dodaje go do pamięci', async () => {
    const p = service.utworz(dane, true);
    const req = http.expectOne('/api/wnioski');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ dane, zloz: true });
    req.flush(wniosek());
    expect((await p).numer).toBe('WN/0001/2026');
    expect(service.zPamieci('a1')).toBeTruthy();
  });

  it('zamienia odpowiedź błędu na BladApi ze szczegółami', async () => {
    const p = service.utworz(dane, true);
    http
      .expectOne('/api/wnioski')
      .flush(
        { blad: 'Formularz zawiera błędy.', szczegoly: [{ pole: 'opis', komunikat: 'Za krótki' }] },
        { status: 400, statusText: 'Bad Request' },
      );
    const e = await p.catch((err: unknown) => err);
    expect(e).toBeInstanceOf(BladApi);
    expect((e as BladApi).kod).toBe(400);
    expect((e as BladApi).szczegoly[0].pole).toBe('opis');
  });
});
