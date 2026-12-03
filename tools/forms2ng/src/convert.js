// Orkiestracja: wejście (XML / katalog / .fmb) -> pliki Angulara, kontrakt backendu, raport.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contractMarkdown, reportMarkdown } from './generators/docs.js';
import { generateAngular } from './generators/angular.js';
import { parseFormsXml } from './parser.js';
import { toPascal } from './util.js';

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../runtime');

export function collectInputs(inputs) {
  const files = [];
  for (const inp of inputs) {
    const st = fs.statSync(inp);
    if (st.isDirectory()) {
      for (const f of fs.readdirSync(inp).sort()) {
        const full = path.join(inp, f);
        if (/\.(xml|fmb)$/i.test(f) && fs.statSync(full).isFile()) files.push(full);
      }
    } else files.push(inp);
  }
  // jeśli jest i .fmb, i jego _fmb.xml - bierzemy XML
  return files.filter(
    (f) =>
      !(
        /\.fmb$/i.test(f) &&
        files.some((x) => x.toLowerCase() === f.toLowerCase().replace(/\.fmb$/, '_fmb.xml'))
      ),
  );
}

/** Konwersja .fmb -> XML narzędziem Oracle frmf2xml (wymaga instalacji Oracle Forms Builder). */
function fmbToXml(fmb, frmf2xml) {
  const tool = frmf2xml || process.env.FRMF2XML || 'frmf2xml';
  try {
    execFileSync(tool, ['OVERWRITE=YES', path.basename(fmb)], {
      cwd: path.dirname(fmb),
      stdio: 'pipe',
    });
  } catch (e) {
    throw new Error(
      `${fmb}: pliki .fmb są binarne - potrzebny XML. Uruchom na maszynie z Oracle Forms:\n` +
        `    frmf2xml OVERWRITE=YES ${path.basename(fmb)}\n` +
        `  i podaj plik *_fmb.xml (albo wskaż narzędzie: --frmf2xml /ścieżka/frmf2xml). Błąd: ${e.message}`,
    );
  }
  const xml = fmb.replace(/\.fmb$/i, '_fmb.xml');
  if (!fs.existsSync(xml)) throw new Error(`frmf2xml nie utworzył ${xml}`);
  return xml;
}

function write(file, content, written) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  written.push(file);
}

function copyRuntime(dest, written) {
  for (const f of fs.readdirSync(RUNTIME_DIR))
    write(path.join(dest, f), fs.readFileSync(path.join(RUNTIME_DIR, f), 'utf8'), written);
}

/**
 * @param {object} opts { inputs: string[], out: string, project?: string, runtime: boolean, frmf2xml?: string, dumpIr: boolean, log }
 */
export function convert(opts) {
  const log = opts.log ?? (() => {});
  const generatedAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const written = [];

  // katalogi wyjściowe
  let appDir;
  let docsDir;
  if (opts.project) {
    const root = path.resolve(opts.project);
    if (!fs.existsSync(path.join(root, 'angular.json')))
      throw new Error(`${root} nie wygląda na projekt Angular (brak angular.json)`);
    appDir = path.join(root, 'src/app');
    docsDir = path.join(root, 'forms2ng');
  } else {
    const out = path.resolve(opts.out ?? 'forms2ng-out');
    appDir = path.join(out, 'src/app');
    docsDir = out;
  }
  const formsDir = path.join(appDir, 'forms');

  const results = [];
  const errors = [];
  for (let file of collectInputs(opts.inputs)) {
    try {
      if (/\.fmb$/i.test(file)) file = fmbToXml(file, opts.frmf2xml);
      const form = parseFormsXml(fs.readFileSync(file, 'utf8'), path.basename(file));
      const gen = generateAngular(form, { generatedAt });
      const dir = path.join(formsDir, form.route);
      for (const [name, content] of Object.entries(gen.files))
        write(path.join(dir, name), content, written);
      write(
        path.join(docsDir, 'contracts', `${form.name}.contract.json`),
        JSON.stringify(gen.contract, null, 2) + '\n',
        written,
      );
      if (opts.dumpIr)
        write(
          path.join(docsDir, 'ir', `${form.name}.ir.json`),
          JSON.stringify(form, null, 2) + '\n',
          written,
        );
      results.push({
        form,
        stats: gen.stats,
        contract: gen.contract,
        outDir: path.relative(process.cwd(), dir) || '.',
      });
      const t = gen.stats.triggers;
      log(
        `✔ ${form.name}: ${form.blocks.length} bloków, ${t.length} triggerów (${t.filter((x) => x.status === 'full').length} auto, ${t.filter((x) => x.status === 'partial').length} częściowo, ${t.filter((x) => x.status === 'none').length} ręcznie)`,
      );
    } catch (e) {
      errors.push({ file, error: e.message });
      log(`✘ ${file}: ${e.message}`);
    }
  }
  if (!results.length) return { results, errors, written };

  // manifest (kumulowany między uruchomieniami) -> trasy i strona startowa
  const manifestFile = path.join(formsDir, 'forms-manifest.json');
  const manifest = fs.existsSync(manifestFile)
    ? JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
    : {};
  for (const r of results)
    manifest[r.form.name] = {
      route: r.form.route,
      title: r.form.title,
      file: `./${r.form.route}/${r.form.fileBase}`,
      className: r.form.className,
    };
  write(manifestFile, JSON.stringify(manifest, null, 2) + '\n', written);
  write(path.join(formsDir, 'forms.routes.ts'), routesTs(manifest, generatedAt), written);
  write(path.join(formsDir, 'forms-home.ts'), homeTs(), written);

  if (opts.runtime !== false) copyRuntime(path.join(appDir, 'forms-runtime'), written);

  // dokumenty (kontrakt dla wszystkich formularzy z manifestu, które mają plik kontraktu)
  const contracts = Object.keys(manifest)
    .map((n) => path.join(docsDir, 'contracts', `${n}.contract.json`))
    .filter((f) => fs.existsSync(f))
    .map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  write(path.join(docsDir, 'BACKEND-CONTRACT.md'), contractMarkdown(contracts), written);
  write(path.join(docsDir, 'MIGRATION-REPORT.md'), reportMarkdown(results, generatedAt), written);

  if (opts.project) patchProject(path.resolve(opts.project), log);
  return { results, errors, written };
}

function routesTs(manifest, at) {
  const entries = Object.values(manifest).sort((a, b) => a.route.localeCompare(b.route));
  return `// Wygenerowano przez forms2ng (${at}). Podłącz w app.routes.ts:
//   { path: 'forms', loadChildren: () => import('./forms/forms.routes').then((m) => m.FORMS_ROUTES) }
import { Routes } from '@angular/router';

export const FORMS_ROUTES: Routes = [
  { path: '', title: 'Formularze', loadComponent: () => import('./forms-home').then((m) => m.FormsHome) },
${entries.map((e) => `  { path: ${JSON.stringify(e.route)}, title: ${JSON.stringify(e.title)}, loadComponent: () => import(${JSON.stringify(e.file)}).then((m) => m.${e.className}) },`).join('\n')}
];

export const FORMS_LIST: { route: string; title: string }[] = [
${entries.map((e) => `  { route: ${JSON.stringify(e.route)}, title: ${JSON.stringify(e.title)} },`).join('\n')}
];
`;
}

function homeTs() {
  return `// Wygenerowano przez forms2ng: lista zmigrowanych formularzy.
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FORMS_LIST } from './forms.routes';

@Component({
  selector: 'app-forms-home',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: \`
    <div class="fx-form">
      <h1>Formularze</h1>
      <ul class="fx-home">
        @for (f of forms; track f.route) {
          <li><a [routerLink]="['/forms', f.route]">{{ f.title }}</a></li>
        }
      </ul>
    </div>
  \`,
  styles: \`.fx-home { padding: 1rem 2.5rem; line-height: 2; }\`,
})
export class FormsHome {
  protected readonly forms = FORMS_LIST;
}
`;
}

/** W trybie --project: import motywu do styles.css, trasa /forms i HttpClient w app.config.ts (jeśli to bezpieczne). */
function patchProject(root, log) {
  const styles = ['src/styles.css', 'src/styles.scss']
    .map((f) => path.join(root, f))
    .find((f) => fs.existsSync(f));
  const imp = styles?.endsWith('.scss')
    ? "@use 'app/forms-runtime/forms-theme';"
    : "@import './app/forms-runtime/forms-theme.css';";
  if (styles && !fs.readFileSync(styles, 'utf8').includes('forms-theme.css')) {
    fs.writeFileSync(styles, imp + '\n' + fs.readFileSync(styles, 'utf8'));
    log(`  + import motywu w ${path.relative(root, styles)}`);
  }
  const routes = path.join(root, 'src/app/app.routes.ts');
  if (fs.existsSync(routes)) {
    let s = fs.readFileSync(routes, 'utf8');
    if (!s.includes('forms.routes') && /export const routes: Routes = \[/.test(s)) {
      // przekierowanie strony głównej na /forms tylko wtedy, gdy aplikacja nie ma własnej trasy ''
      const home = /path:\s*''/.test(s)
        ? ''
        : "\n  { path: '', pathMatch: 'full', redirectTo: 'forms' },";
      s = s.replace(
        /export const routes: Routes = \[/,
        `export const routes: Routes = [\n  { path: 'forms', loadChildren: () => import('./forms/forms.routes').then((m) => m.FORMS_ROUTES) },${home}`,
      );
      fs.writeFileSync(routes, s);
      log('  + trasa /forms w app.routes.ts');
    }
  }
  // domyślny ekran powitalny z `ng new` -> sam <router-outlet /> (tylko jeśli szablon jest nietknięty)
  const appHtml = path.join(root, 'src/app/app.html');
  if (fs.existsSync(appHtml)) {
    const s = fs.readFileSync(appHtml, 'utf8');
    if (s.includes('is only a placeholder') && s.includes('<router-outlet')) {
      fs.writeFileSync(appHtml, '<router-outlet />\n');
      log('  + app.html: zastąpiono domyślny ekran powitalny przez <router-outlet />');
    }
  }
  const cfg = path.join(root, 'src/app/app.config.ts');
  if (fs.existsSync(cfg)) {
    let s = fs.readFileSync(cfg, 'utf8');
    if (!s.includes('provideHttpClient') && /providers: \[/.test(s)) {
      s =
        "import { provideHttpClient, withFetch } from '@angular/common/http';\n" +
        s.replace(/providers: \[/, 'providers: [\n    provideHttpClient(withFetch()),');
      fs.writeFileSync(cfg, s);
      log('  + provideHttpClient(withFetch()) w app.config.ts');
    }
  }
}

export { toPascal };
