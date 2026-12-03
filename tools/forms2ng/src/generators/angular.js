// Generator kodu Angular 22 (standalone, signals, OnPush/zoneless, nowy control flow) z IR formularza.
import { PlsqlTranslator, parseProgramUnit } from '../plsql.js';
import {
  blockComment,
  htmlAttr,
  htmlText,
  indentLines,
  toCamel,
  toPascal,
  tsStr,
} from '../util.js';

export const RUNTIME_TRIGGERS = new Set([
  'PRE-FORM',
  'WHEN-NEW-FORM-INSTANCE',
  'WHEN-NEW-BLOCK-INSTANCE',
  'WHEN-NEW-RECORD-INSTANCE',
  'WHEN-NEW-ITEM-INSTANCE',
  'WHEN-VALIDATE-ITEM',
  'POST-CHANGE',
  'WHEN-LIST-CHANGED',
  'WHEN-CHECKBOX-CHANGED',
  'WHEN-RADIO-CHANGED',
  'WHEN-BUTTON-PRESSED',
  'WHEN-VALIDATE-RECORD',
  'WHEN-CREATE-RECORD',
  'PRE-QUERY',
  'POST-QUERY',
  'PRE-COMMIT',
  'PRE-INSERT',
  'PRE-UPDATE',
  'PRE-DELETE',
  'POST-FORMS-COMMIT',
  'ON-ERROR',
]);
// Triggery generowane automatycznie przez relacje master-detail - obsługuje je runtime.
const RELATION_TRIGGERS = new Set([
  'ON-POPULATE-DETAILS',
  'ON-CHECK-DELETE-MASTER',
  'ON-CLEAR-DETAILS',
]);
const KEY_TRIGGERS_WITH_UI = new Set([
  'KEY-EXEQRY',
  'KEY-ENTQRY',
  'KEY-COMMIT',
  'KEY-CREREC',
  'KEY-DELREC',
  'KEY-NXTREC',
  'KEY-PRVREC',
  'KEY-DOWN',
  'KEY-UP',
  'KEY-NXTBLK',
  'KEY-PRVBLK',
  'KEY-CLRFRM',
  'KEY-CLRBLK',
  'KEY-CLRREC',
  'KEY-EXIT',
  'KEY-LISTVAL',
  'KEY-DUPREC',
]);

const RUNTIME_IMPORT = '../../forms-runtime';

function fieldDef(it) {
  const o = {
    name: it.field,
    item: it.name,
    label: it.prompt ?? it.label ?? prettify(it.name),
    type: it.dataType,
    kind: it.kind,
    db: it.isDbItem,
  };
  if (it.isDbItem && it.column !== it.name) o.column = it.column;
  if (it.primaryKey) o.pk = true;
  if (it.required) o.required = true;
  if (it.maxLength && it.kind !== 'button' && it.dataType === 'string') o.maxLength = it.maxLength;
  if (it.lowest) o.min = it.dataType === 'number' ? Number(it.lowest) : it.lowest;
  if (it.highest) o.max = it.dataType === 'number' ? Number(it.highest) : it.highest;
  if (it.initialValue !== undefined) o.initial = it.initialValue;
  if (it.caseRestriction === 'upper' || it.caseRestriction === 'lower') o.case = it.caseRestriction;
  if (it.lov) o.lov = it.lov;
  if (it.kind === 'checkbox') {
    o.checked = it.checkedValue;
    o.unchecked = it.uncheckedValue;
  }
  if (!it.enabled) o.enabled = false;
  if (!it.visible) o.visible = false;
  if (!it.insertAllowed) o.insertAllowed = false;
  if (!it.updateAllowed) o.updateAllowed = false;
  if (!it.queryAllowed) o.queryAllowed = false;
  return o;
}

const prettify = (n) =>
  n
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());

function lit(v, indent = '') {
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    if (v.every((x) => typeof x !== 'object')) return `[${v.map((x) => lit(x)).join(', ')}]`;
    return `[\n${v.map((x) => `${indent}  ${lit(x, indent + '  ')},`).join('\n')}\n${indent}]`;
  }
  if (v && typeof v === 'object') {
    const entries = Object.entries(v).filter(([, x]) => x !== undefined);
    const inline = entries.every(([, x]) => typeof x !== 'object' || x === null);
    const key = (k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : tsStr(k));
    if (inline) {
      const s = `{ ${entries.map(([k, x]) => `${key(k)}: ${lit(x)}`).join(', ')} }`;
      if (s.length < 140) return s;
    }
    return `{\n${entries.map(([k, x]) => `${indent}  ${key(k)}: ${lit(x, indent + '  ')},`).join('\n')}\n${indent}}`;
  }
  if (typeof v === 'string') return tsStr(v);
  return String(v);
}

function parseRelation(rel, form) {
  const master = form.blocks.find((b) => b.name === rel.master);
  const detail = form.blocks.find((b) => b.name === rel.detail);
  if (!master || !detail) return null;
  const join = [];
  for (const cond of rel.join.split(/\s+AND\s+/i)) {
    const sides = cond.split('=').map((s) => s.trim().toUpperCase());
    if (sides.length === 1) {
      const m = master.items.find((i) => i.name === sides[0]);
      const d = detail.items.find((i) => i.name === sides[0]);
      if (m && d) join.push([m.field, d.field]);
      continue;
    }
    const ref = (s) => {
      const p = s.split('.');
      return p.length === 2 ? { b: p[0], i: p[1] } : { b: null, i: p[0] };
    };
    let [a, b] = sides.map(ref);
    if (a.b === detail.name || b.b === master.name) [a, b] = [b, a];
    const m = master.items.find((i) => i.name === a.i);
    const d = detail.items.find((i) => i.name === b.i);
    if (m && d) join.push([m.field, d.field]);
  }
  return join.length ? { name: rel.name, master: master.name, detail: detail.name, join } : null;
}

/**
 * Generuje pliki Angulara dla formularza.
 * @returns {{ files: Record<string,string>, stats: object, contract: object }}
 */
export function generateAngular(form, { generatedAt = new Date().toISOString() } = {}) {
  const registry = { namedQueries: [], programUnits: new Map() };
  const tr = new PlsqlTranslator(form, registry);
  const used = new Set(
    form.blocks
      .map((b) => b.prop)
      .concat(['forms', 'activeTab', 'tab', 'selectTab', 'ngOnInit', 'constructor']),
  );
  const uniq = (base) => {
    let n = base;
    let k = 2;
    while (used.has(n)) n = base + k++;
    used.add(n);
    return n;
  };

  // ---- program units: najpierw rejestr nazw (żeby wywołania w triggerach się rozwiązywały)
  const pus = form.programUnits.map((pu) => {
    const parsed = /package/.test(pu.type) ? null : parseProgramUnit(pu.code);
    const entry = { pu, parsed, method: parsed ? uniq(toCamel(parsed.name)) : null };
    if (parsed)
      registry.programUnits.set(parsed.name, {
        method: entry.method,
        isFunction: parsed.isFunction,
      });
    return entry;
  });

  const methods = [];
  const triggerMap = [];
  const triggerStats = [];

  const addTrigger = (t, currentBlock) => {
    if (RELATION_TRIGGERS.has(t.name)) {
      triggerStats.push({
        ...t,
        status: 'runtime',
        method: null,
        todos: [],
        wired: true,
        note: 'obsługiwane przez runtime (relacja master-detail)',
      });
      return;
    }
    const ownerParts = t.level === 'form' ? ['form'] : t.owner.split('.');
    const method = uniq(toCamel([...ownerParts, t.name].join('_')));
    const id = `${t.level === 'form' ? form.name : t.owner}.${t.name}`.replace(/[.-]/g, '_');
    const res = tr.translate(t.code, { id, currentBlock });
    const key = t.level === 'form' ? `:${t.name}` : `${t.owner}:${t.name}`;
    const wired = RUNTIME_TRIGGERS.has(t.name) || t.name.startsWith('KEY-');
    triggerMap.push([key, method]);
    methods.push(
      `  /**\n   * ${t.name} (${t.level === 'form' ? 'formularz' : t.owner}) - status: ${statusLabel(res.status)}${wired ? '' : '\n   * UWAGA: ten typ triggera nie jest wywoływany automatycznie przez runtime.'}\n   *\n   * Oryginalny PL/SQL:\n${blockComment(t.code.trim(), '  ')}\n   */\n` +
        `  private async ${method}(): Promise<void> {\n${indentLines(res.ts, '    ')}\n  }`,
    );
    triggerStats.push({
      ...t,
      status: res.status,
      method,
      todos: res.todos,
      wired,
      note: !wired
        ? 'trigger nie jest wywoływany przez runtime'
        : t.name.startsWith('KEY-') && !KEY_TRIGGERS_WITH_UI.has(t.name)
          ? 'wywoływany tylko przez DO_KEY'
          : '',
    });
  };

  for (const t of form.triggers) addTrigger(t, undefined);
  for (const b of form.blocks) {
    for (const t of b.triggers) addTrigger(t, b.name);
    for (const it of b.items) for (const t of it.triggers) addTrigger(t, b.name);
  }

  const puStats = [];
  for (const { pu, parsed, method } of pus) {
    if (!parsed) {
      methods.push(
        `  // TODO(forms2ng): ${pu.type.toUpperCase()} ${pu.name} - pakiety PL/SQL przenieś do serwisu/backendu.\n  /*\n${blockComment(pu.code.trim(), '  ')}\n   */`,
      );
      puStats.push({
        name: pu.name,
        type: pu.type,
        status: 'none',
        todos: ['pakiet / nierozpoznany nagłówek'],
      });
      continue;
    }
    const res = tr.translate(parsed.body, {
      id: `${form.name}_${parsed.name}`,
      params: parsed.params,
    });
    const todos = [...res.todos];
    if (parsed.outParams.length)
      todos.push(
        `parametry OUT/IN OUT (${parsed.outParams.join(', ')}) - zwracaj wynik zamiast modyfikować argument`,
      );
    const params = parsed.params.map((p) => `${toCamel(p)}: any = null`).join(', ');
    methods.push(
      `  /**\n   * ${parsed.isFunction ? 'FUNCTION' : 'PROCEDURE'} ${parsed.name} - status: ${statusLabel(res.status)}\n   *\n   * Oryginalny PL/SQL:\n${blockComment(pu.code.trim(), '  ')}\n   */\n` +
        `  async ${method}(${params}): Promise<${parsed.isFunction ? 'any' : 'void'}> {\n${indentLines(res.ts, '    ')}${parsed.isFunction && !/^\s*return\b[^\n]*$/.test(res.ts.split('\n').pop()) ? '\n    return null;' : ''}\n  }`,
    );
    puStats.push({
      name: pu.name,
      type: pu.type,
      method,
      status: todos.length && res.status === 'full' ? 'partial' : res.status,
      todos,
    });
  }

  // ---- model
  const relations = form.relations
    .map((r) => {
      const parsed = parseRelation(r, form);
      if (!parsed)
        form.warnings.push(
          `Relacja ${r.name} (${r.master} → ${r.detail}, "${r.join}") nie została rozwiązana - brak elementów złączenia; koordynacja master-detail nie zadziała.`,
        );
      return parsed;
    })
    .filter(Boolean);
  const blockConst = (b) => `${b.name.replace(/[^A-Z0-9_]/g, '_')}_BLOCK`;
  const model = [];
  model.push(header(form, generatedAt));
  model.push(`import { AlertDef, BlockDef, LovDef, RelationDef } from '${RUNTIME_IMPORT}';\n`);
  for (const b of form.blocks) {
    const fields = b.items.filter((i) => i.kind !== 'button');
    model.push(
      `/** Rekord bloku ${b.name}${b.table ? ` (tabela ${b.table})` : ' (blok nie-bazodanowy)'} */`,
    );
    model.push(
      `export interface ${b.type} {\n${fields.map((i) => `  ${i.field}: ${tsType(i)} | null;`).join('\n')}\n}\n`,
    );
  }
  for (const b of form.blocks) {
    const def = {
      name: b.name,
      db: b.isDatabase,
      recordsDisplayed: b.recordsDisplayed,
      insertAllowed: b.insertAllowed,
      updateAllowed: b.updateAllowed,
      deleteAllowed: b.deleteAllowed,
      queryAllowed: b.queryAllowed,
      fields: b.items.map(fieldDef),
    };
    model.push(`export const ${blockConst(b)}: BlockDef = ${lit(def)};\n`);
  }
  const lovs = Object.fromEntries(
    form.lovs.map((l) => [
      l.name,
      {
        name: l.name,
        title: l.title,
        columns: l.columns.map((c) => ({
          name: c.name,
          title: c.title,
          width: c.width,
          ...(c.returnItem ? { returnItem: c.returnItem } : {}),
        })),
      },
    ]),
  );
  model.push(`export const LOVS: Record<string, LovDef> = ${lit(lovs)};\n`);
  const alerts = Object.fromEntries(
    form.alerts.map((a) => [
      a.name,
      {
        name: a.name,
        title: a.title,
        message: a.message,
        style: a.style,
        buttons: a.buttons,
        defaultButton: a.defaultButton,
      },
    ]),
  );
  model.push(`export const ALERTS: Record<string, AlertDef> = ${lit(alerts)};\n`);
  model.push(`export const RELATIONS: RelationDef[] = ${lit(relations)};\n`);
  model.push(
    `export const PARAMETERS: Record<string, unknown> = ${lit(Object.fromEntries(form.parameters.map((p) => [p.name, p.initialValue ?? null])))};\n`,
  );

  // ---- komponent
  const tabs = {};
  for (const b of form.blocks) {
    const pages = orderedTabPages(b, form);
    if (pages.length) tabs[b.name] = pages[0];
  }
  const body = methods.join('\n\n');
  const runtimeNames = ['BlockState', 'FormsContext', 'FxBlockStatus', 'FxDialogs', 'FxToolbar'];
  for (const n of ['FormTriggerFailure', 'PlsqlError', 'isPlsqlError'])
    if (new RegExp(`\\b${n}\\b`).test(body)) runtimeNames.push(n);
  if (/\bP\./.test(body)) runtimeNames.push('P');
  runtimeNames.sort();
  const hasTabs = Object.keys(tabs).length > 0;

  const comp = [];
  comp.push(header(form, generatedAt));
  comp.push(`/* eslint-disable @typescript-eslint/no-explicit-any */`);
  comp.push(
    `import { ChangeDetectionStrategy, Component, OnInit, inject${hasTabs ? ', signal' : ''} } from '@angular/core';`,
  );
  comp.push(`import { ReactiveFormsModule } from '@angular/forms';`);
  comp.push(`import { ${runtimeNames.join(', ')} } from '${RUNTIME_IMPORT}';`);
  comp.push(
    `import { ALERTS, LOVS, PARAMETERS, RELATIONS, ${form.blocks.map(blockConst).join(', ')} } from './${form.fileBase}.model';\n`,
  );
  comp.push(`@Component({
  selector: 'app-${form.fileBase}',
  imports: [ReactiveFormsModule, FxToolbar, FxDialogs, FxBlockStatus],
  providers: [FormsContext],
  templateUrl: './${form.fileBase}.html',
  styleUrl: './${form.fileBase}.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ${form.className} implements OnInit {
  protected readonly forms = inject(FormsContext);
${form.blocks.map((b) => `  readonly ${b.prop} = new BlockState(${blockConst(b)}, this.forms.initialValue);`).join('\n')}
${hasTabs ? `  protected readonly activeTab = signal<Record<string, string>>(${lit(tabs)});\n` : ''}
  constructor() {
    this.forms.init({
      name: ${tsStr(form.name)},
      title: ${tsStr(form.title)},
      blocks: { ${form.blocks.map((b) => `${b.name}: this.${b.prop}`).join(', ')} },
      lovs: LOVS,
      alerts: structuredClone(ALERTS),
      relations: RELATIONS,
      parameters: PARAMETERS,
      triggers: {
${triggerMap.map(([k, m]) => `        ${tsStr(k)}: () => this.${m}(),`).join('\n')}
      },
    });
  }

  ngOnInit(): void {
    void this.forms.start();
  }
${
  hasTabs
    ? `
  protected tab(block: string): string {
    return this.activeTab()[block] ?? '';
  }

  protected selectTab(block: string, page: string): void {
    this.activeTab.update((t) => ({ ...t, [block]: page }));
  }
`
    : ''
}
  // ============================================================ triggery i program units

${body}
}
`);

  // ---- szablon
  const html = [];
  html.push(`<!-- ${form.name}: wygenerowano przez forms2ng z ${htmlText(form.sourceFile)} -->`);
  html.push(`<div class="fx-form">`);
  html.push(`  <h1>${htmlText(form.title)}</h1>`);
  html.push(`  <fx-toolbar />`);
  for (const b of form.blocks) html.push(blockTemplate(b, form));
  html.push(`  <fx-dialogs />`);
  html.push(`</div>`);

  const css = `/* Style specyficzne dla formularza ${form.name}. Motyw wspólny: forms-runtime/forms-theme.css */\n:host {\n  display: block;\n}\n`;

  const files = {
    [`${form.fileBase}.ts`]: comp.join('\n'),
    [`${form.fileBase}.html`]: html.join('\n') + '\n',
    [`${form.fileBase}.css`]: css,
    [`${form.fileBase}.model.ts`]: model.join('\n'),
  };

  const contract = buildContract(form, registry.namedQueries);
  const stats = {
    triggers: triggerStats,
    programUnits: puStats,
    namedQueries: registry.namedQueries.length,
    relations,
  };
  return { files, stats, contract };
}

const statusLabel = (s) =>
  ({
    full: 'przetłumaczony automatycznie',
    partial: 'częściowo (zobacz TODO)',
    none: 'DO RĘCZNEJ MIGRACJI',
  })[s] ?? s;

function tsType(it) {
  if (it.kind === 'checkbox') return 'string';
  return it.dataType === 'number' ? 'number' : 'string';
}

function header(form, at) {
  return `// Wygenerowano przez forms2ng z ${form.sourceFile} (${at}).\n// Formularz Oracle Forms: ${form.name} - "${form.title.replace(/\n/g, ' ')}"\n`;
}

function orderedTabPages(b, form) {
  const pages = [];
  for (const it of sortItems(b.items, form))
    if (it.tabPage && !pages.includes(it.tabPage.toUpperCase()))
      pages.push(it.tabPage.toUpperCase());
  return pages;
}

function sortItems(items, form) {
  const canvasIdx = (it) => {
    const i = form.canvases.findIndex((c) => c.name === it.canvas?.toUpperCase());
    return i < 0 ? 999 : i;
  };
  const pageIdx = (it) => {
    if (!it.tabPage) return -1;
    const c = form.canvases.find((x) => x.name === it.canvas?.toUpperCase());
    const i = c ? c.tabPages.findIndex((t) => t.name === it.tabPage.toUpperCase()) : -1;
    return i < 0 ? 999 : i;
  };
  return [...items].sort(
    (a, b) => canvasIdx(a) - canvasIdx(b) || pageIdx(a) - pageIdx(b) || a.y - b.y || a.x - b.x,
  );
}

function blockTemplate(b, form) {
  const p = b.prop;
  const B = b.name;
  const shown = sortItems(b.items, form).filter(
    (i) => i.canvas !== undefined || i.kind === 'button',
  );
  const out = [];
  out.push(`
  <!-- ===== Blok ${B}${b.table ? ` (tabela ${b.table})` : ''} ===== -->
  <section class="fx-block" [class.fx-current]="forms.currentBlock() === '${B}'" [class.fx-query]="${p}.mode() === 'query'" (focusin)="forms.enterBlock('${B}')" aria-labelledby="blk-${p}">
    <header>
      <h2 id="blk-${p}">${htmlText(prettify(B))}</h2>${b.isDatabase ? '\n' : ''}${b.isDatabase ? `      <fx-block-status [index]="${p}.index()" [count]="${p}.records().length" [status]="${p}.status()" />` : ''}
    </header>`);
  if (b.recordsDisplayed > 1) {
    const cols = shown
      .filter((i) => !['button', 'image', 'unsupported'].includes(i.kind))
      .slice(0, 8);
    out.push(`    <div class="fx-records">
      <table>
        <thead>
          <tr>
            <th>#</th>
${cols.map((c) => `            <th>{{ ${p}.label('${c.field}') }}</th>`).join('\n')}
          </tr>
        </thead>
        <tbody>
          @for (rec of ${p}.records(); track $index) {
            <tr [class.fx-selected]="$index === ${p}.index()" (click)="forms.goRecord($index + 1, '${B}')">
              <td class="fx-rs">{{ $index + 1 }}</td>
${cols.map((c) => `              <td>{{ rec.data['${c.field}'] }}</td>`).join('\n')}
            </tr>
          }
        </tbody>
      </table>
    </div>`);
  }
  out.push(`    <form class="fx-grid" [formGroup]="${p}.form" (submit)="$event.preventDefault()">`);
  const pages = orderedTabPages(b, form);
  const noTab = shown.filter((i) => !i.tabPage);
  for (const it of noTab) out.push(fieldTemplate(it, b, '      '));
  out.push(`    </form>`);
  if (pages.length) {
    const label = (pg) =>
      form.canvases.flatMap((c) => c.tabPages).find((t) => t.name === pg)?.label ?? prettify(pg);
    out.push(`    <div class="fx-tabs" role="tablist">`);
    for (const pg of pages)
      out.push(
        `      <button type="button" role="tab" [attr.aria-selected]="tab('${B}') === '${pg}'" (click)="selectTab('${B}', '${pg}')">${htmlText(label(pg))}</button>`,
      );
    out.push(`    </div>`);
    out.push(
      `    <form class="fx-grid" [formGroup]="${p}.form" (submit)="$event.preventDefault()" role="tabpanel">`,
    );
    for (const pg of pages) {
      out.push(`      @if (tab('${B}') === '${pg}') {`);
      for (const it of shown.filter((i) => i.tabPage?.toUpperCase() === pg))
        out.push(fieldTemplate(it, b, '        '));
      out.push(`      }`);
    }
    out.push(`    </form>`);
  }
  out.push(`  </section>`);
  return out.join('\n');
}

function fieldTemplate(it, b, ind) {
  const p = b.prop;
  const f = it.field;
  const B = b.name;
  const I = it.name;
  const ref = `${B}.${I}`;
  const title = it.hint || it.tooltip ? ` title="${htmlAttr(it.tooltip ?? it.hint)}"` : '';
  const focus = `(focus)="forms.enterItem('${B}', '${I}')"`;
  const label = `<span class="fx-label">{{ ${p}.label('${f}') }}@if (${p}.isRequired('${f}')) {<b aria-hidden="true">*</b>}</span>`;
  const err = `<small class="fx-error">{{ ${p}.errorOf('${f}') }}</small>`;
  const lines = [];
  const wrap = (inner) => [
    `${ind}@if (${p}.isVisible('${f}')) {`,
    ...inner.map((l) => ind + '  ' + l),
    `${ind}}`,
  ];

  switch (it.kind) {
    case 'button':
      return wrap([
        `<div class="fx-field fx-button-field">`,
        `  <button type="button" data-fx-item="${ref}" [disabled]="!${p}.isEnabled('${f}')" (click)="forms.buttonPressed('${B}', '${I}')"${title}>{{ ${p}.label('${f}') }}</button>`,
        `</div>`,
      ]).join('\n');
    case 'checkbox':
      return wrap([
        `<label class="fx-field fx-check"${title}>`,
        `  <input type="checkbox" data-fx-item="${ref}" [checked]="${p}.value('${f}') === ${htmlAttr(tsStr(it.checkedValue))}" [disabled]="${p}.disabled('${f}')" ${focus}`,
        `    (change)="${p}.set('${f}', $any($event.target).checked ? ${htmlAttr(tsStr(it.checkedValue))} : ${htmlAttr(tsStr(it.uncheckedValue))}); forms.itemChanged('${B}', '${I}', 'WHEN-CHECKBOX-CHANGED')" />`,
        `  ${label}`,
        `</label>`,
      ]).join('\n');
    case 'radio':
      return wrap([
        `<fieldset class="fx-field fx-radios"${title}>`,
        `  <legend>${label}</legend>`,
        ...it.radioButtons.map(
          (r, i) =>
            `  <label><input type="radio" formControlName="${f}" value="${htmlAttr(r.value)}"${i === 0 ? ` data-fx-item="${ref}"` : ''} ${focus} (change)="forms.itemChanged('${B}', '${I}', 'WHEN-RADIO-CHANGED')" /> ${htmlText(r.label)}</label>`,
        ),
        `  ${err}`,
        `</fieldset>`,
      ]).join('\n');
    case 'list':
      return wrap([
        `<label class="fx-field" [class.fx-has-error]="${p}.errorOf('${f}')"${title}>`,
        `  ${label}`,
        `  <select formControlName="${f}" data-fx-item="${ref}" ${focus} (change)="forms.itemChanged('${B}', '${I}', 'WHEN-LIST-CHANGED')">`,
        `    <option [ngValue]="null"></option>`,
        ...it.listElements.map(
          (e) => `    <option value="${htmlAttr(e.value)}">${htmlText(e.label)}</option>`,
        ),
        `  </select>`,
        `  ${err}`,
        `</label>`,
      ]).join('\n');
    case 'display':
      return wrap([
        `<div class="fx-field"${title}>`,
        `  ${label}`,
        `  <output data-fx-item="${ref}">{{ ${p}.value('${f}') }}</output>`,
        `</div>`,
      ]).join('\n');
    case 'image':
    case 'unsupported':
      return wrap([
        `<div class="fx-field"><span class="fx-label">{{ ${p}.label('${f}') }}</span><div class="fx-placeholder">TODO(forms2ng): element „${htmlText(it.type)}” (${ref}) wymaga ręcznej implementacji</div></div>`,
      ]).join('\n');
  }
  // text item
  const type =
    { number: 'number', date: 'date', datetime: 'datetime-local', time: 'time' }[it.dataType] ??
    'text';
  const attrs = [`formControlName="${f}"`, `data-fx-item="${ref}"`];
  const tag = it.multiLine ? 'textarea' : 'input';
  if (!it.multiLine) attrs.push(`type="${type}"`);
  if (it.maxLength && type === 'text') attrs.push(`maxlength="${it.maxLength}"`);
  if (it.formatMask && type !== 'number') attrs.push(`placeholder="${htmlAttr(it.formatMask)}"`);
  if (type === 'number' && it.lowest) attrs.push(`min="${htmlAttr(it.lowest)}"`);
  if (type === 'number' && it.highest) attrs.push(`max="${htmlAttr(it.highest)}"`);
  if (it.lov) attrs.push(`(keydown.f9)="$event.preventDefault(); forms.showLov('${it.lov}')"`);
  attrs.push(focus, `(change)="forms.itemChanged('${B}', '${I}')"`);
  const input =
    tag === 'textarea'
      ? `<textarea ${attrs.join(' ')} rows="3"></textarea>`
      : `<input ${attrs.join(' ')} />`;
  lines.push(
    `<label class="fx-field${it.multiLine || it.width > 300 ? ' fx-wide' : ''}" [class.fx-has-error]="${p}.errorOf('${f}')"${title}>`,
  );
  lines.push(`  ${label}`);
  if (it.lov) {
    lines.push(`  <span class="fx-input-row">`);
    lines.push(`    ${input}`);
    lines.push(
      `    <button type="button" (click)="forms.enterItem('${B}', '${I}'); forms.showLov('${it.lov}')" aria-label="Lista wartości" title="Lista wartości (F9)">…</button>`,
    );
    lines.push(`  </span>`);
  } else lines.push(`  ${input}`);
  lines.push(`  ${err}`);
  lines.push(`</label>`);
  return wrap(lines).join('\n');
}

// ---------------------------------------------------------------- kontrakt backendu
function buildContract(form, namedQueries) {
  const rgByName = new Map(form.recordGroups.map((r) => [r.name, r]));
  return {
    form: form.name,
    title: form.title,
    blocks: form.blocks
      .filter((b) => b.isDatabase)
      .map((b) => ({
        name: b.name,
        table: b.table,
        where: b.whereClause ?? null,
        orderBy: b.orderBy ?? null,
        insertAllowed: b.insertAllowed,
        updateAllowed: b.updateAllowed,
        deleteAllowed: b.deleteAllowed,
        primaryKey: b.items.filter((i) => i.primaryKey).map((i) => i.column),
        columns: b.items
          .filter((i) => i.isDbItem)
          .map((i) => ({
            column: i.column,
            item: i.name,
            type: i.dataTypeRaw,
            maxLength: i.maxLength ?? null,
            required: i.required,
            queryable: i.queryAllowed,
            insertable: i.insertAllowed,
            updatable: i.updateAllowed,
          })),
      })),
    lovs: form.lovs.map((l) => {
      const rg = l.recordGroup ? rgByName.get(l.recordGroup) : undefined;
      return {
        name: l.name,
        recordGroup: l.recordGroup ?? null,
        sql: rg?.query ?? null,
        staticValues:
          rg && !rg.query ? rg.columns.map((c) => ({ column: c.name, values: c.values })) : null,
        columns: l.columns.map((c) => c.name),
      };
    }),
    recordGroups: form.recordGroups
      .filter((r) => !form.lovs.some((l) => l.recordGroup === r.name))
      .map((r) => ({ name: r.name, sql: r.query ?? null })),
    namedQueries: namedQueries.map(({ id, kind, sql, binds, origin }) => ({
      id,
      kind,
      sql,
      binds,
      origin,
    })),
  };
}

export { toPascal };
