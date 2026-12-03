import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { utworzAplikacje } from '../src/app.ts';
import { Repozytorium } from '../src/repozytorium.ts';

const repo = new Repozytorium(':memory:');
const serwer = utworzAplikacje(repo).listen(0);
let baza = '';

before(() => {
  baza = `http://localhost:${(serwer.address() as AddressInfo).port}/api`;
});
after(() => {
  serwer.close();
  repo.zamknij();
});

async function zadanie(metoda: string, sciezka: string, body?: unknown) {
  const res = await fetch(baza + sciezka, {
    method: metoda,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const tekst = await res.text();
  return { status: res.status, json: tekst ? JSON.parse(tekst) : null };
}

const pelne = {
  typ: 'szkolenie',
  tytul: 'Kurs Angular zaawansowany',
  opis: 'Szkolenie podnoszące kompetencje zespołu frontendowego.',
  priorytet: 'wysoki',
  wnioskodawca: { imie: 'Anna', nazwisko: 'Nowak', email: 'anna@example.com', telefon: '600 100 200', dzial: 'IT' },
  kwota: 2500,
  dataOd: '2027-01-10',
  dataDo: '2027-01-12',
  zalaczniki: ['oferta.pdf'],
};

describe('API wniosków', () => {
  it('health', async () => {
    assert.deepEqual((await zadanie('GET', '/health')).json, { status: 'ok' });
  });

  it('odrzuca niekompletny wniosek przy złożeniu, z listą błędów', async () => {
    const r = await zadanie('POST', '/wnioski', { dane: { typ: 'urlop', tytul: 'Urlop letni' }, zloz: true });
    assert.equal(r.status, 400);
    const pola = r.json.szczegoly.map((s: { pole: string }) => s.pole);
    for (const p of ['opis', 'wnioskodawca.imie', 'wnioskodawca.email', 'dataOd', 'dataDo']) assert.ok(pola.includes(p), p);
  });

  it('sprawdza kolejność dat', async () => {
    const r = await zadanie('POST', '/wnioski', { dane: { ...pelne, dataDo: '2027-01-01' }, zloz: true });
    assert.equal(r.status, 400);
    assert.equal(r.json.szczegoly[0].pole, 'dataDo');
  });

  it('obsługuje niepoprawny JSON', async () => {
    const res = await fetch(baza + '/wnioski', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
    assert.equal(res.status, 400);
  });

  it('pełny obieg: szkic → edycja → złożenie → realizacja → akceptacja', async () => {
    const szkic = await zadanie('POST', '/wnioski', { dane: { typ: 'sprzet', tytul: 'Nowy monitor', dataOd: '2027-01-01' } });
    assert.equal(szkic.status, 201);
    assert.equal(szkic.json.status, 'szkic');
    assert.match(szkic.json.numer, /^WN\/\d{4}\/\d{4}$/);
    assert.equal(szkic.json.dataOd, null, 'okres nie dotyczy zakupu sprzętu');
    const id = szkic.json.id;

    const zlozenieNiekompletnego = await zadanie('POST', `/wnioski/${id}/status`, { status: 'zlozony' });
    assert.equal(zlozenieNiekompletnego.status, 400);

    const zlozony = await zadanie('PUT', `/wnioski/${id}`, { dane: pelne, zloz: true });
    assert.equal(zlozony.status, 200);
    assert.equal(zlozony.json.status, 'zlozony');
    assert.equal(zlozony.json.kwota, 2500);

    assert.equal((await zadanie('PUT', `/wnioski/${id}`, { dane: pelne })).status, 409);
    assert.equal((await zadanie('DELETE', `/wnioski/${id}`)).status, 409);
    assert.equal((await zadanie('POST', `/wnioski/${id}/status`, { status: 'zaakceptowany' })).status, 409);

    await zadanie('POST', `/wnioski/${id}/status`, { status: 'w-realizacji' });
    const ok = await zadanie('POST', `/wnioski/${id}/status`, { status: 'zaakceptowany', komentarz: 'Budżet OK' });
    assert.equal(ok.json.status, 'zaakceptowany');
    assert.deepEqual(
      ok.json.historia.map((h: { status: string }) => h.status),
      ['szkic', 'zlozony', 'w-realizacji', 'zaakceptowany'],
    );
    assert.equal(ok.json.historia.at(-1).komentarz, 'Budżet OK');
  });

  it('nadaje kolejne numery i filtruje listę', async () => {
    const a = await zadanie('POST', '/wnioski', { dane: { typ: 'inny', tytul: 'Karta parkingowa' } });
    const b = await zadanie('POST', '/wnioski', { dane: { typ: 'inny', tytul: 'Klucz do sali' } });
    assert.equal(Number(b.json.numer.split('/')[1]), Number(a.json.numer.split('/')[1]) + 1);

    const q = await zadanie('GET', '/wnioski?q=parking');
    assert.deepEqual(q.json.map((w: { id: string }) => w.id), [a.json.id]);
    const s = await zadanie('GET', '/wnioski?status=zaakceptowany');
    assert.ok(s.json.every((w: { status: string }) => w.status === 'zaakceptowany'));
    assert.equal((await zadanie('GET', '/wnioski?status=bzdura')).status, 400);
  });

  it('usuwa szkic', async () => {
    const w = await zadanie('POST', '/wnioski', { dane: { typ: 'inny', tytul: 'Do usunięcia' } });
    assert.equal((await zadanie('DELETE', `/wnioski/${w.json.id}`)).status, 204);
    assert.equal((await zadanie('GET', `/wnioski/${w.json.id}`)).status, 404);
  });
});
