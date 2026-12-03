import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { DaneWniosku, Wniosek } from './models/wniosek';
import { BladApi, WnioskiService } from './services/wnioski.service';
import { AuthService } from './auth/auth.service';
import { Uzytkownik } from './auth/uzytkownik';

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
  autor: { login: 'jan', imieNazwisko: 'Jan Kowalski' },
  utworzono: '2026-12-01T10:00:00Z',
  zaktualizowano: '2026-12-01T10:00:00Z',
  historia: [],
  ...nadpisz,
});

const anna: Uzytkownik = {
  login: 'anna',
  imie: 'Anna',
  nazwisko: 'Nowak',
  email: 'anna@example.com',
  dzial: 'HR',
  rola: 'ROZPATRUJACY',
  aktywny: true,
};

describe('App', () => {
  it('renderuje logo, a po zalogowaniu dane użytkownika', async () => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.logo')?.textContent).toContain('e-Wnioski');
    expect(el.querySelector('.konto')).toBeNull();

    const p = TestBed.inject(AuthService).sprawdzSesje();
    TestBed.inject(HttpTestingController).expectOne('/api/auth/me').flush(anna);
    await p;
    await fixture.whenStable();
    expect(el.querySelector('.kto')?.textContent).toContain('Rozpatrujący');
  });
});

describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('loguje formularzem i ustawia role', async () => {
    const p = auth.zaloguj('anna', 'Haslo123!');
    http.expectOne('/api/auth/csrf').flush(null, { status: 204, statusText: 'No Content' });
    await Promise.resolve();
    const req = http.expectOne('/api/auth/login');
    expect(req.request.body.toString()).toBe('login=anna&haslo=Haslo123!');
    req.flush(anna);
    await p;
    expect(auth.rozpatruje()).toBe(true);
    expect(auth.admin()).toBe(false);
  });

  it('zwraca komunikat serwera przy błędnym haśle', async () => {
    const p = auth.zaloguj('anna', 'zle');
    http.expectOne('/api/auth/csrf').flush(null, { status: 204, statusText: 'No Content' });
    await Promise.resolve();
    http
      .expectOne('/api/auth/login')
      .flush({ blad: 'Niepoprawny login lub hasło.' }, { status: 401, statusText: 'Unauthorized' });
    await expect(p).rejects.toThrow('Niepoprawny login lub hasło.');
    expect(auth.zalogowany()).toBe(false);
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
