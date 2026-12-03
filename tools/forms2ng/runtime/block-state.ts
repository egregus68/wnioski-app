// forms2ng runtime: stan bloku danych Oracle Forms (rekordy, bieżący rekord, tryb Enter Query, statusy).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { computed, signal } from '@angular/core';
import { FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { BlockChanges, Row } from './forms-api';

export type FieldKind =
  'text' | 'display' | 'checkbox' | 'list' | 'radio' | 'button' | 'image' | 'unsupported';
export type FieldType = 'string' | 'number' | 'date' | 'datetime' | 'time';

export interface FieldDef {
  /** nazwa pola w TS (camelCase) */
  name: string;
  /** nazwa elementu w Forms (UPPER) */
  item: string;
  /** kolumna w tabeli bazowej */
  column?: string;
  label: string;
  type: FieldType;
  kind: FieldKind;
  db: boolean;
  pk?: boolean;
  required?: boolean;
  maxLength?: number;
  min?: number | string;
  max?: number | string;
  initial?: string;
  case?: 'upper' | 'lower';
  lov?: string;
  checked?: string;
  unchecked?: string;
  enabled?: boolean;
  visible?: boolean;
  insertAllowed?: boolean;
  updateAllowed?: boolean;
  queryAllowed?: boolean;
}

export interface BlockDef {
  name: string;
  db: boolean;
  recordsDisplayed: number;
  insertAllowed: boolean;
  updateAllowed: boolean;
  deleteAllowed: boolean;
  queryAllowed: boolean;
  fields: FieldDef[];
}

export type RecordStatus = 'NEW' | 'INSERT' | 'QUERY' | 'CHANGED';
export interface BlockRecord {
  data: Row;
  status: RecordStatus;
  /** wartości klucza głównego z chwili odczytu (do UPDATE/DELETE) */
  key?: Row;
}
export interface ItemProps {
  enabled: boolean;
  visible: boolean;
  required: boolean;
  label: string;
}

export function fieldError(f: FieldDef, value: any, required = !!f.required): string | null {
  const empty = value === null || value === undefined || value === '';
  if (empty) return required ? 'Pole musi być wypełnione' : null;
  if (f.maxLength && String(value).length > f.maxLength)
    return `Maksymalna długość: ${f.maxLength}`;
  if (f.type === 'number' && Number.isNaN(Number(value))) return 'Wymagana liczba';
  if (
    f.min !== undefined &&
    f.min !== '' &&
    (f.type === 'number' ? Number(value) < Number(f.min) : String(value) < String(f.min))
  )
    return `Wartość musi być ≥ ${f.min}`;
  if (
    f.max !== undefined &&
    f.max !== '' &&
    (f.type === 'number' ? Number(value) > Number(f.max) : String(value) > String(f.max))
  )
    return `Wartość musi być ≤ ${f.max}`;
  return null;
}

export class BlockState {
  readonly records = signal<BlockRecord[]>([]);
  /** indeks bieżącego rekordu (0-based); :SYSTEM.CURSOR_RECORD = index + 1 */
  readonly index = signal(0);
  readonly mode = signal<'normal' | 'query'>('normal');
  readonly props = signal<Record<string, ItemProps>>({});
  readonly triggerErrors = signal<Record<string, string>>({});
  readonly allow = signal({ insert: true, update: true, delete: true, query: true });
  /** zwiększany przy każdej zmianie wartości - wymusza odświeżenie widoków zależnych od formularza */
  readonly version = signal(0);

  readonly current = computed(() => this.records()[this.index()]);
  readonly count = computed(() => this.records().length);
  readonly dirty = computed(
    () =>
      this.deleted().length > 0 ||
      this.records().some((r) => r.status === 'INSERT' || r.status === 'CHANGED'),
  );
  readonly status = computed(() =>
    this.mode() === 'query' ? 'ENTER-QUERY' : (this.current()?.status ?? 'NEW'),
  );
  readonly deleted = signal<BlockRecord[]>([]);

  readonly form: FormGroup;
  private loading = false;
  /** gdy true, zmiany wartości nie zmieniają statusu rekordu (np. w POST-QUERY dla pól nie-bazowych) */
  silent = false;

  constructor(
    readonly def: BlockDef,
    private readonly resolveInitial: (v: string, f: FieldDef) => any = (v) => v,
  ) {
    const controls: Record<string, FormControl> = {};
    const props: Record<string, ItemProps> = {};
    for (const f of def.fields) {
      props[f.name] = {
        enabled: f.enabled !== false,
        visible: f.visible !== false,
        required: !!f.required,
        label: f.label,
      };
      if (f.kind === 'button') continue;
      const c = new FormControl<any>(null, { validators: this.validatorsFor(f, !!f.required) });
      if (f.case) {
        c.valueChanges.subscribe((v) => {
          if (typeof v !== 'string') return;
          const t = f.case === 'upper' ? v.toUpperCase() : v.toLowerCase();
          if (t !== v) c.setValue(t);
        });
      }
      controls[f.name] = c;
    }
    this.form = new FormGroup(controls);
    this.props.set(props);
    this.allow.set({
      insert: def.insertAllowed,
      update: def.updateAllowed,
      delete: def.deleteAllowed,
      query: def.queryAllowed,
    });
    this.form.valueChanges.subscribe(() => this.syncFromForm());
    this.clear();
  }

  // ---------------------------------------------------------------- wartości
  field(name: string): FieldDef | undefined {
    const n = name.toUpperCase();
    return this.def.fields.find((f) => f.name === name || f.item === n);
  }
  get(name: string): any {
    const f = this.field(name);
    return f ? (this.form.controls[f.name]?.value ?? null) : null;
  }
  set(name: string, value: any): void {
    const f = this.field(name);
    if (!f) throw new Error(`Nieznane pole ${this.def.name}.${name}`);
    const c = this.form.controls[f.name];
    if (c) c.setValue(normalize(value, f));
  }
  /** Wartość pola do użycia w szablonie (reaguje na zmiany - czyta sygnał version). */
  value(name: string): any {
    this.version();
    return this.get(name);
  }
  /** Czy kontrolka jest wyłączona (status rekordu, uprawnienia bloku, SET_ITEM_PROPERTY). */
  disabled(name: string): boolean {
    this.version();
    return this.form.controls[name]?.disabled ?? !this.isEnabled(name);
  }
  isVisible(name: string) {
    return this.props()[name]?.visible !== false;
  }
  isEnabled(name: string) {
    return this.props()[name]?.enabled !== false;
  }
  label(name: string) {
    return this.props()[name]?.label ?? name;
  }
  isRequired(name: string) {
    return !!this.props()[name]?.required;
  }
  errorOf(name: string): string | null {
    this.version();
    const te = this.triggerErrors()[name];
    if (te) return te;
    const c = this.form.controls[name];
    if (!c || this.mode() === 'query' || !(c.touched || c.dirty)) return null;
    const f = this.field(name)!;
    return c.errors ? fieldError(f, c.value, this.isRequired(name)) : null;
  }
  setTriggerError(name: string, msg: string | null) {
    this.triggerErrors.update((m) => {
      const n = { ...m };
      if (msg) n[name] = msg;
      else delete n[name];
      return n;
    });
  }

  setProp(name: string, prop: keyof ItemProps, value: any) {
    this.props.update((p) => ({ ...p, [name]: { ...p[name], [prop]: value } }));
    if (prop === 'required') {
      const f = this.field(name)!;
      this.form.controls[name]?.setValidators(this.validatorsFor(f, !!value));
      this.form.controls[name]?.updateValueAndValidity({ emitEvent: false });
    }
    this.applyEnablement();
    this.version.update((v) => v + 1);
  }

  // ---------------------------------------------------------------- rekordy
  private emptyRecord(): BlockRecord {
    const data: Row = {};
    for (const f of this.def.fields) {
      if (f.kind === 'button') continue;
      data[f.name] =
        f.initial !== undefined
          ? this.resolveInitial(f.initial, f)
          : f.kind === 'checkbox'
            ? (f.unchecked ?? null)
            : null;
    }
    return { data, status: 'NEW' };
  }

  clear() {
    this.mode.set('normal');
    this.records.set([this.emptyRecord()]);
    this.deleted.set([]);
    this.index.set(0);
    this.triggerErrors.set({});
    this.loadCurrent();
  }

  /** Wstawia nowy rekord za bieżącym (CREATE_RECORD). */
  createRecord(defaults: Row = {}): boolean {
    if (!this.allow().insert || this.mode() === 'query') return false;
    const rec = this.emptyRecord();
    Object.assign(rec.data, defaults);
    const cur = this.current();
    if (cur && cur.status === 'NEW' && this.records().length === 1) {
      this.records.set([rec]);
      this.index.set(0);
    } else {
      const i = this.index() + 1;
      this.records.update((r) => [...r.slice(0, i), rec, ...r.slice(i)]);
      this.index.set(i);
    }
    this.loadCurrent();
    return true;
  }

  duplicateRecord() {
    const prev = this.records()[this.index() - 1];
    if (!prev) return;
    for (const f of this.def.fields)
      if (!f.pk && f.kind !== 'button') this.set(f.name, prev.data[f.name]);
  }

  deleteRecord(): boolean {
    const cur = this.current();
    if (!cur || !this.allow().delete) return false;
    if (cur.status === 'QUERY' || cur.status === 'CHANGED') this.deleted.update((d) => [...d, cur]);
    const rest = this.records().filter((r) => r !== cur);
    this.records.set(rest.length ? rest : [this.emptyRecord()]);
    this.index.set(Math.min(this.index(), this.records().length - 1));
    this.loadCurrent();
    return true;
  }

  clearRecord() {
    const cur = this.current();
    if (!cur) return;
    this.records.update((r) => r.map((x) => (x === cur ? this.emptyRecord() : x)));
    this.loadCurrent();
  }

  /** Przejście do rekordu (1-based, jak GO_RECORD). */
  goRecord(n: number): boolean {
    if (n < 1 || n > this.records().length) return false;
    this.index.set(n - 1);
    this.loadCurrent();
    return true;
  }

  enterQuery() {
    this.records.set([
      {
        data: Object.fromEntries(
          this.def.fields.filter((f) => f.kind !== 'button').map((f) => [f.name, null]),
        ),
        status: 'NEW',
      },
    ]);
    this.deleted.set([]);
    this.index.set(0);
    this.mode.set('query');
    this.loadCurrent();
  }

  /** Kryteria QBE z trybu Enter Query: tylko niepuste, odpytywalne pola bazowe. */
  queryCriteria(): Row {
    if (this.mode() !== 'query') return {};
    const v = this.form.getRawValue();
    const c: Row = {};
    for (const f of this.def.fields)
      if (
        f.db &&
        f.queryAllowed !== false &&
        v[f.name] !== null &&
        v[f.name] !== '' &&
        v[f.name] !== undefined
      )
        c[f.column ?? f.item] = v[f.name];
    return c;
  }

  /** Ładuje wynik zapytania (wiersze z kolumnami w UPPER lub nazwami pól). */
  loadRows(rows: Row[]) {
    this.mode.set('normal');
    this.deleted.set([]);
    const recs: BlockRecord[] = rows.map((row) => {
      const data = this.emptyRecord().data;
      for (const f of this.def.fields) {
        if (!f.db) {
          if (f.kind !== 'button') data[f.name] = null;
          continue;
        }
        const v = row[f.column ?? f.item] ?? row[f.item] ?? row[f.name];
        data[f.name] = v === undefined ? null : v;
      }
      return { data, status: 'QUERY', key: this.keyOf(data) };
    });
    this.records.set(recs.length ? recs : [this.emptyRecord()]);
    this.index.set(0);
    this.loadCurrent();
  }

  keyOf(data: Row): Row {
    const pk = this.def.fields.filter((f) => f.pk);
    return Object.fromEntries(pk.map((f) => [f.column ?? f.item, data[f.name]]));
  }

  private dbRow(data: Row): Row {
    return Object.fromEntries(
      this.def.fields.filter((f) => f.db).map((f) => [f.column ?? f.item, data[f.name]]),
    );
  }

  changes(): BlockChanges {
    const recs = this.records();
    return {
      inserts: recs.filter((r) => r.status === 'INSERT').map((r) => this.dbRow(r.data)),
      updates: recs
        .filter((r) => r.status === 'CHANGED')
        .map((r) => ({ key: r.key ?? this.keyOf(r.data), values: this.dbRow(r.data) })),
      deletes: this.deleted().map((r) => ({ key: r.key ?? this.keyOf(r.data) })),
    };
  }

  /** Błędy walidacji wszystkich zmienionych rekordów: [indeks, pole, komunikat]. */
  validateAll(): [number, string, string][] {
    const errs: [number, string, string][] = [];
    this.records().forEach((r, i) => {
      if (r.status !== 'INSERT' && r.status !== 'CHANGED') return;
      for (const f of this.def.fields) {
        if (f.kind === 'button') continue;
        const e = fieldError(f, r.data[f.name], this.isRequired(f.name));
        if (e) errs.push([i, f.name, e]);
      }
    });
    return errs;
  }

  markCommitted(inserted: Row[] = []) {
    let k = 0;
    this.records.update((rs) =>
      rs.map((r) => {
        if (r.status === 'INSERT') {
          const back = inserted[k++];
          const data = { ...r.data };
          if (back)
            for (const f of this.def.fields) {
              const v = back[f.column ?? f.item];
              if (v !== undefined) data[f.name] = v;
            }
          return { data, status: 'QUERY', key: this.keyOf(data) };
        }
        if (r.status === 'CHANGED') return { ...r, status: 'QUERY', key: this.keyOf(r.data) };
        return r;
      }),
    );
    this.deleted.set([]);
    this.loadCurrent();
  }

  // ---------------------------------------------------------------- synchronizacja formularza
  loadCurrent() {
    const cur = this.current();
    this.loading = true;
    this.form.reset(cur ? { ...cur.data } : {}, { emitEvent: false });
    this.loading = false;
    this.triggerErrors.set({});
    this.applyEnablement();
    this.version.update((v) => v + 1);
  }

  private applyEnablement() {
    const st = this.current()?.status ?? 'NEW';
    const q = this.mode() === 'query';
    for (const f of this.def.fields) {
      const c = this.form.controls[f.name];
      if (!c) continue;
      let on = this.isEnabled(f.name) && f.kind !== 'display';
      if (q) on = on && f.db && f.queryAllowed !== false;
      else if (st === 'QUERY' || st === 'CHANGED')
        on = on && this.allow().update && f.updateAllowed !== false;
      else on = on && f.insertAllowed !== false;
      if (on && c.disabled) c.enable({ emitEvent: false });
      if (!on && c.enabled) c.disable({ emitEvent: false });
    }
  }

  private syncFromForm() {
    if (this.loading) return;
    const data = this.form.getRawValue();
    const i = this.index();
    this.records.update((rs) =>
      rs.map((r, j) => {
        if (j !== i) return r;
        let status = r.status;
        if (!this.silent && this.mode() === 'normal') {
          if (status === 'NEW') status = 'INSERT';
          else if (status === 'QUERY') status = 'CHANGED';
        }
        return { ...r, data: { ...r.data, ...data }, status };
      }),
    );
    this.version.update((v) => v + 1);
  }

  private validatorsFor(f: FieldDef, required: boolean): ValidatorFn[] {
    const v: ValidatorFn[] = [];
    if (required) v.push(Validators.required);
    if (f.maxLength) v.push(Validators.maxLength(f.maxLength));
    if (f.type === 'number' && f.min !== undefined && f.min !== '')
      v.push(Validators.min(Number(f.min)));
    if (f.type === 'number' && f.max !== undefined && f.max !== '')
      v.push(Validators.max(Number(f.max)));
    return v;
  }
}

/** Dopasowanie wartości do kontrolki: daty -> format inputu, liczby z tekstu -> number. */
function normalize(value: any, f: FieldDef): any {
  if (value === undefined) return null;
  if (value instanceof Date) return toInputDate(value, f.type);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    if (f.type === 'date') return value.slice(0, 10);
    if (f.type === 'datetime') return value.slice(0, 16);
  }
  if (
    f.type === 'number' &&
    typeof value === 'string' &&
    value.trim() !== '' &&
    !Number.isNaN(Number(value))
  )
    return Number(value);
  return value;
}

export function toInputDate(d: Date, type: FieldType): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  if (type === 'datetime') return `${date}T${p(d.getHours())}:${p(d.getMinutes())}`;
  if (type === 'time') return `${p(d.getHours())}:${p(d.getMinutes())}`;
  return date;
}
