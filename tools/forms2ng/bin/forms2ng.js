#!/usr/bin/env node
// forms2ng - konwerter Oracle Forms -> Angular 22
import { parseArgs } from 'node:util';
import { convert } from '../src/convert.js';

const HELP = `forms2ng - konwersja formularzy Oracle Forms do Angular 22

Użycie:
  forms2ng <plik_fmb.xml | plik.fmb | katalog>... [opcje]

Opcje:
  -o, --out <katalog>      katalog wyjściowy (domyślnie ./forms2ng-out)
  -p, --project <katalog>  zapisz bezpośrednio do istniejącego projektu Angular
                           (src/app/forms, src/app/forms-runtime, trasy, motyw, HttpClient)
      --no-runtime         nie kopiuj biblioteki forms-runtime (gdy już jest w projekcie)
      --frmf2xml <ścieżka> narzędzie Oracle do konwersji .fmb -> XML (lub zmienna FRMF2XML)
      --dump-ir            zapisz model pośredni (JSON) każdego formularza
  -h, --help               pomoc

Pliki .fmb są binarne - najpierw skonwertuj je do XML narzędziem Oracle:
  frmf2xml OVERWRITE=YES *.fmb
`;

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      project: { type: 'string', short: 'p' },
      'no-runtime': { type: 'boolean' },
      frmf2xml: { type: 'string' },
      'dump-ir': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  console.error(e.message + '\n\n' + HELP);
  process.exit(2);
}

if (args.values.help || !args.positionals.length) {
  console.log(HELP);
  process.exit(args.values.help ? 0 : 2);
}

const res = convert({
  inputs: args.positionals,
  out: args.values.out,
  project: args.values.project,
  runtime: !args.values['no-runtime'],
  frmf2xml: args.values.frmf2xml,
  dumpIr: !!args.values['dump-ir'],
  log: (m) => console.log(m),
});

if (res.results.length) {
  console.log(
    `\nZapisano ${res.written.length} plików. Raport: MIGRATION-REPORT.md, kontrakt API: BACKEND-CONTRACT.md`,
  );
}
if (res.errors.length) process.exit(1);
