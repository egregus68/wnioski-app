import { fileURLToPath } from 'node:url';
import { utworzAplikacje } from './app.ts';
import { Repozytorium } from './repozytorium.ts';

const port = Number(process.env['PORT'] ?? 3000);
const sciezkaBazy = process.env['DB_PATH'] ?? fileURLToPath(new URL('../data/wnioski.db', import.meta.url));
const katalogFrontendu = fileURLToPath(new URL('../../dist/wnioski-app/browser', import.meta.url));

const repo = new Repozytorium(sciezkaBazy);
const serwer = utworzAplikacje(repo, { katalogFrontendu }).listen(port, () => {
  console.log(`API wniosków działa na http://localhost:${port}/api (baza: ${sciezkaBazy})`);
});

for (const sygnal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sygnal, () => {
    serwer.close(() => {
      repo.zamknij();
      process.exit(0);
    });
  });
}
