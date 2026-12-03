// forms2ng runtime: kontekst formularza - odpowiedniki wbudowanych procedur Oracle Forms,
// hierarchia triggerów (item -> blok -> formularz), Enter/Execute Query, master-detail, commit.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { BlockState, FieldDef, toInputDate } from './block-state';
import { FormsApi, Row, TabularResult } from './forms-api';
import { FormTriggerFailure, PlsqlError } from './plsql';

export interface LovColumnDef {
  name: string;
  title: string;
  width: number;
  returnItem?: string;
}
export interface LovDef {
  name: string;
  title: string;
  columns: LovColumnDef[];
}
export interface AlertDef {
  name: string;
  title: string;
  message: string;
  style: string;
  buttons: string[];
  defaultButton: number;
}
export interface RelationDef {
  name: string;
  master: string;
  detail: string;
  join: [masterField: string, detailField: string][];
}
export type TriggerFn = () => Promise<void> | void;

export interface FormConfig {
  name: string;
  title: string;
  blocks: Record<string, BlockState>;
  lovs?: Record<string, LovDef>;
  alerts?: Record<string, AlertDef>;
  relations?: RelationDef[];
  parameters?: Row;
  /** klucz: 'BLOK.ELEMENT:NAZWA' | 'BLOK:NAZWA' | ':NAZWA' */
  triggers?: Record<string, TriggerFn>;
}

export interface FormsMessage {
  text: string;
  level: 'info' | 'warn' | 'error';
  at: Date;
}
export type DialogState =
  | { kind: 'alert'; def: AlertDef; resolve: (b: number) => void }
  | {
      kind: 'lov';
      def: LovDef;
      filter: string;
      result: TabularResult | null;
      loading: boolean;
      resolve: (ok: boolean) => void;
    };

/** Zmienne :GLOBAL.* współdzielone przez wszystkie formularze aplikacji. */
@Injectable({ providedIn: 'root' })
export class FormsGlobals {
  readonly values = signal<Row>({});
}

const KEY_DEFAULTS: Record<string, (c: FormsContext) => Promise<unknown> | unknown> = {
  'KEY-EXEQRY': (c) => c.executeQuery(),
  'KEY-ENTQRY': (c) => c.enterQuery(),
  'KEY-COMMIT': (c) => c.commitForm(),
  'KEY-CREREC': (c) => c.createRecord(),
  'KEY-DELREC': (c) => c.deleteRecord(),
  'KEY-NXTREC': (c) => c.nextRecord(),
  'KEY-PRVREC': (c) => c.previousRecord(),
  'KEY-DOWN': (c) => c.nextRecord(),
  'KEY-UP': (c) => c.previousRecord(),
  'KEY-NXTBLK': (c) => c.nextBlock(),
  'KEY-PRVBLK': (c) => c.previousBlock(),
  'KEY-CLRFRM': (c) => c.clearForm(),
  'KEY-CLRBLK': (c) => c.clearBlock(),
  'KEY-CLRREC': (c) => c.clearRecord(),
  'KEY-EXIT': (c) => c.exitForm(),
  'KEY-LISTVAL': (c) => c.listValues(),
  'KEY-DUPREC': (c) => c.duplicateRecord(),
};

@Injectable()
export class FormsContext {
  private readonly api = inject(FormsApi);
  private readonly router = inject(Router, { optional: true });
  private readonly globals = inject(FormsGlobals);

  cfg!: FormConfig;
  readonly currentBlock = signal('');
  readonly currentItem = signal('');
  readonly messages = signal<FormsMessage[]>([]);
  readonly lastMessage = computed(() => this.messages()[this.messages().length - 1]);
  readonly busy = signal(false);
  readonly dialog = signal<DialogState | null>(null);
  readonly mode = computed(() => (this.block()?.mode() === 'query' ? 'ENTER-QUERY' : 'NORMAL'));

  private params: Row = {};
  private systemVars: Row = { MESSAGE_LEVEL: '0' };
  private success = true;
  private lastError = { code: 0, text: '', type: '' };
  private triggerScope: { block?: string; item?: string; name?: string } = {};

  init(cfg: FormConfig) {
    this.cfg = cfg;
    this.params = { ...(cfg.parameters ?? {}) };
    this.currentBlock.set(Object.keys(cfg.blocks)[0] ?? '');
  }

  async start() {
    await this.fire('PRE-FORM');
    await this.fire('WHEN-NEW-FORM-INSTANCE');
    const b = this.currentBlock();
    if (b) {
      await this.fire('WHEN-NEW-BLOCK-INSTANCE', b);
      await this.fire('WHEN-NEW-RECORD-INSTANCE', b);
    }
  }

  // ================================================================ triggery
  private findTrigger(name: string, block?: string, item?: string): TriggerFn | undefined {
    const t = this.cfg.triggers ?? {};
    return (
      (block && item ? t[`${block}.${item}:${name}`] : undefined) ??
      (block ? t[`${block}:${name}`] : undefined) ??
      t[`:${name}`]
    );
  }

  hasTrigger(name: string, block?: string, item?: string) {
    return !!this.findTrigger(name, block, item);
  }

  /** Uruchamia trigger wg hierarchii Forms. Zwraca false, gdy trigger zakończył się porażką. */
  async fire(name: string, block?: string, item?: string): Promise<boolean> {
    const fn = this.findTrigger(name, block, item);
    if (!fn) return true;
    const prev = this.triggerScope;
    this.triggerScope = { block, item, name };
    try {
      await fn();
      this.success = true;
      return true;
    } catch (e) {
      this.success = false;
      if (e instanceof FormTriggerFailure) return false;
      await this.handleError(e);
      return false;
    } finally {
      this.triggerScope = prev;
    }
  }

  private async handleError(e: unknown) {
    const err = e as any;
    this.lastError = {
      code: err?.status ?? (e instanceof PlsqlError ? -1 : 0),
      text: err?.error?.message ?? err?.message ?? String(e),
      type: e instanceof PlsqlError ? e.code : 'FRM',
    };
    if (this.hasTrigger('ON-ERROR', this.currentBlock())) {
      const fn = this.findTrigger('ON-ERROR', this.currentBlock())!;
      try {
        await fn();
      } catch {
        /* ignorujemy */
      }
      return;
    }
    console.error('[forms2ng]', e);
    this.message(this.lastError.text, 'error');
  }

  /** Wywołanie klawisza (DO_KEY / przyciski paska narzędzi): trigger KEY-* lub akcja domyślna. */
  async doKey(key: string) {
    const k = key.toUpperCase();
    const b = this.currentBlock();
    const item = this.currentItem().split('.')[1];
    if (this.hasTrigger(k, b, item)) return this.fire(k, b, item);
    const dflt = KEY_DEFAULTS[k];
    if (dflt) return this.guard(() => dflt(this));
    return undefined;
  }

  private async guard<T>(fn: () => Promise<T> | T): Promise<T | undefined> {
    this.busy.set(true);
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof FormTriggerFailure)) await this.handleError(e);
      this.success = false;
      return undefined;
    } finally {
      this.busy.set(false);
    }
  }

  notImplemented(id: string) {
    this.message(`Trigger/procedura ${id} wymaga ręcznej migracji (patrz TODO w kodzie).`, 'warn');
  }

  // ================================================================ komunikaty, alerty
  message(text: any, level: FormsMessage['level'] = 'info') {
    this.messages.update((m) => [
      ...m.slice(-49),
      { text: String(text ?? ''), level, at: new Date() },
    ]);
  }

  async showAlert(name: string): Promise<number> {
    const def = this.cfg.alerts?.[String(name).toUpperCase()];
    if (!def) {
      this.message(`Brak alertu ${name}`, 'error');
      return 1;
    }
    return new Promise<number>((resolve) =>
      this.dialog.set({
        kind: 'alert',
        def,
        resolve: (b) => {
          this.dialog.set(null);
          resolve(b);
        },
      }),
    );
  }

  setAlertProperty(name: string, prop: string, value: any) {
    const def = this.cfg.alerts?.[String(name).toUpperCase()];
    if (!def) return;
    if (prop === 'ALERT_MESSAGE_TEXT') def.message = String(value);
    if (prop === 'TITLE') def.title = String(value);
  }

  // ================================================================ LOV
  async showLov(name: string): Promise<boolean> {
    const def = this.cfg.lovs?.[String(name).toUpperCase()];
    if (!def) {
      this.message(`Brak LOV ${name}`, 'error');
      return false;
    }
    return new Promise<boolean>((resolve) => {
      this.dialog.set({
        kind: 'lov',
        def,
        filter: '',
        result: null,
        loading: true,
        resolve: (ok) => {
          this.dialog.set(null);
          resolve(ok);
        },
      });
      void this.lovSearch('');
    });
  }

  async lovSearch(filter: string) {
    const d = this.dialog();
    if (d?.kind !== 'lov') return;
    this.dialog.set({ ...d, filter, loading: true });
    try {
      const result = await this.api.lov(this.cfg.name, d.def.name, filter);
      const cur = this.dialog();
      if (cur?.kind === 'lov') this.dialog.set({ ...cur, result, loading: false });
    } catch (e) {
      const cur = this.dialog();
      if (cur?.kind === 'lov')
        this.dialog.set({ ...cur, result: { columns: [], rows: [] }, loading: false });
      await this.handleError(e);
    }
  }

  lovSelect(row: unknown[]) {
    const d = this.dialog();
    if (d?.kind !== 'lov' || !d.result) return;
    for (const col of d.def.columns) {
      if (!col.returnItem) continue;
      const i = d.result.columns.findIndex((c) => c.toUpperCase() === col.name);
      if (i >= 0) this.copy(row[i], col.returnItem);
    }
    d.resolve(true);
  }

  async listValues() {
    const [b, i] = this.currentItem().split('.');
    const f = this.cfg.blocks[b]?.field(i ?? '');
    if (f?.lov) return this.showLov(f.lov);
    this.message('Brak listy wartości dla bieżącego pola.', 'warn');
    return false;
  }

  // ================================================================ odwołania do elementów
  block(name?: string): BlockState | undefined {
    return this.cfg?.blocks[(name ?? this.currentBlock()).toUpperCase()];
  }

  private resolve(ref: string): { block: BlockState; field: FieldDef } {
    const parts = String(ref).toUpperCase().split('.');
    const b =
      parts.length > 1
        ? this.block(parts[0])
        : this.block(this.triggerScope.block ?? this.currentBlock());
    const f = b?.field(parts[parts.length - 1]);
    if (!b || !f)
      throw new PlsqlError(
        'FRM-40105',
        `FRM-40105: Nie można rozwiązać odwołania do elementu ${ref}`,
      );
    return { block: b, field: f };
  }

  nameIn(ref: string): any {
    const [head, ...rest] = String(ref).toUpperCase().split('.');
    if (head === 'GLOBAL') return this.global(rest.join('.'));
    if (head === 'PARAMETER') return this.param(rest.join('.'));
    if (head === 'SYSTEM') return this.system(rest.join('.'));
    const r = this.resolve(ref);
    return r.block.get(r.field.name);
  }

  copy(value: any, ref: string) {
    const [head, ...rest] = String(ref).toUpperCase().split('.');
    if (head === 'GLOBAL') return this.setGlobal(rest.join('.'), value);
    if (head === 'PARAMETER') return this.setParam(rest.join('.'), value);
    const r = this.resolve(ref);
    r.block.set(r.field.name, value);
  }

  defaultValue(value: any, ref: string) {
    const [head, ...rest] = String(ref).toUpperCase().split('.');
    if (head === 'GLOBAL') {
      if (this.global(rest.join('.')) == null) this.setGlobal(rest.join('.'), value);
      return;
    }
    if (this.nameIn(ref) == null) this.copy(value, ref);
  }

  erase(ref: string) {
    const [, ...rest] = String(ref).toUpperCase().split('.');
    this.globals.values.update((g) => {
      const n = { ...g };
      delete n[rest.join('.')];
      return n;
    });
  }

  global(name: string) {
    return this.globals.values()[name.toUpperCase()] ?? null;
  }
  setGlobal(name: string, v: any) {
    this.globals.values.update((g) => ({
      ...g,
      [name.toUpperCase()]: v == null ? null : String(v),
    }));
  }
  param(name: string) {
    return this.params[name.toUpperCase()] ?? null;
  }
  setParam(name: string, v: any) {
    this.params[name.toUpperCase()] = v;
  }
  setSystem(name: string, v: any) {
    this.systemVars[name.toUpperCase()] = v;
  }

  system(name: string): any {
    const b = this.block();
    const [cb, ci] = this.currentItem().split('.');
    switch (name.toUpperCase()) {
      case 'CURSOR_BLOCK':
        return this.currentBlock();
      case 'CURSOR_ITEM':
        return this.currentItem();
      case 'CURSOR_FIELD':
        return ci ?? null;
      case 'CURSOR_RECORD':
        return String((b?.index() ?? 0) + 1);
      case 'CURSOR_VALUE':
        return cb && ci ? this.nameIn(`${cb}.${ci}`) : null;
      case 'TRIGGER_BLOCK':
        return this.triggerScope.block ?? this.currentBlock();
      case 'TRIGGER_ITEM':
        return this.triggerScope.item
          ? `${this.triggerScope.block}.${this.triggerScope.item}`
          : this.currentItem();
      case 'TRIGGER_RECORD':
        return String((this.block(this.triggerScope.block)?.index() ?? 0) + 1);
      case 'CURRENT_FORM':
      case 'FORM_NAME':
        return this.cfg.name;
      case 'CURRENT_BLOCK':
        return this.currentBlock();
      case 'CURRENT_ITEM':
        return ci ?? null;
      case 'MODE':
        return this.mode();
      case 'RECORD_STATUS':
        return b?.mode() === 'query' ? 'NEW' : (b?.current()?.status ?? 'NEW');
      case 'BLOCK_STATUS':
        return b?.dirty()
          ? 'CHANGED'
          : b?.records().every((r) => r.status === 'NEW')
            ? 'NEW'
            : 'QUERY';
      case 'FORM_STATUS':
        return Object.values(this.cfg.blocks).some((x) => x.dirty()) ? 'CHANGED' : 'QUERY';
      case 'LAST_RECORD':
        return b && b.index() === b.records().length - 1 ? 'TRUE' : 'FALSE';
      case 'DATE_THRESHOLD':
        return '01:00';
      default:
        return this.systemVars[name.toUpperCase()] ?? null;
    }
  }

  user() {
    return this.global('USER') ?? null;
  }
  formSuccess() {
    return this.success;
  }
  formFailure() {
    return !this.success;
  }
  errorCode() {
    return this.lastError.code;
  }
  errorText() {
    return this.lastError.text;
  }
  errorType() {
    return this.lastError.type;
  }
  messageCode() {
    return 0;
  }
  messageText() {
    return this.lastMessage()?.text ?? '';
  }
  findItem(ref: string) {
    try {
      this.resolve(ref);
      return String(ref).toUpperCase();
    } catch {
      return null;
    }
  }
  findBlock(name: string) {
    return this.block(name) ? String(name).toUpperCase() : null;
  }
  findAlert(name: string) {
    return this.cfg.alerts?.[String(name).toUpperCase()] ? String(name).toUpperCase() : null;
  }
  findLov(name: string) {
    return this.cfg.lovs?.[String(name).toUpperCase()] ? String(name).toUpperCase() : null;
  }
  idNull(id: any) {
    return id === null || id === undefined;
  }
  getApplicationProperty(prop: string) {
    if (prop === 'USERNAME') return this.user();
    if (prop === 'CURRENT_FORM_NAME') return this.cfg.name;
    return null;
  }

  // ================================================================ właściwości
  setItemProperty(ref: string, prop: string, value: any) {
    const { block, field } = this.resolve(ref);
    const v = value === true || value === 'PROPERTY_TRUE' || value === 'TRUE';
    switch (String(prop).toUpperCase()) {
      case 'ENABLED':
      case 'NAVIGABLE':
      case 'UPDATE_ALLOWED':
      case 'INSERT_ALLOWED':
      case 'UPDATEABLE':
        return block.setProp(field.name, 'enabled', v);
      case 'VISIBLE':
      case 'DISPLAYED':
        return block.setProp(field.name, 'visible', v);
      case 'REQUIRED':
        return block.setProp(field.name, 'required', v);
      case 'PROMPT_TEXT':
      case 'LABEL':
        return block.setProp(field.name, 'label', String(value));
      default:
        this.message(`SET_ITEM_PROPERTY(${ref}, ${prop}) - właściwość nieobsługiwana`, 'warn');
    }
  }

  getItemProperty(ref: string, prop: string): any {
    const { block, field } = this.resolve(ref);
    const p = block.props()[field.name];
    switch (String(prop).toUpperCase()) {
      case 'ENABLED':
      case 'NAVIGABLE':
      case 'UPDATE_ALLOWED':
      case 'INSERT_ALLOWED':
        return p.enabled ? 'TRUE' : 'FALSE';
      case 'VISIBLE':
      case 'DISPLAYED':
        return p.visible ? 'TRUE' : 'FALSE';
      case 'REQUIRED':
        return p.required ? 'TRUE' : 'FALSE';
      case 'PROMPT_TEXT':
      case 'LABEL':
        return p.label;
      case 'DATATYPE':
        return field.type.toUpperCase();
      case 'MAX_LENGTH':
        return field.maxLength ?? null;
      case 'ITEM_NAME':
        return field.item;
      case 'LOV_NAME':
        return field.lov ?? null;
      default:
        return null;
    }
  }

  setBlockProperty(name: string, prop: string, value: any) {
    const b = this.block(name);
    if (!b) return;
    const v = value === true || value === 'PROPERTY_TRUE' || value === 'TRUE';
    const map: Record<string, 'insert' | 'update' | 'delete' | 'query'> = {
      INSERT_ALLOWED: 'insert',
      UPDATE_ALLOWED: 'update',
      DELETE_ALLOWED: 'delete',
      QUERY_ALLOWED: 'query',
    };
    const key = map[String(prop).toUpperCase()];
    if (key) {
      b.allow.update((a) => ({ ...a, [key]: v }));
      return;
    }
    // DEFAULT_WHERE / ORDER_BY nie są wysyłane z przeglądarki (bezpieczeństwo) - wymagają obsługi w backendzie.
    this.message(`SET_BLOCK_PROPERTY(${name}, ${prop}) - przenieś logikę do backendu`, 'warn');
  }

  getBlockProperty(name: string, prop: string): any {
    const b = this.block(name);
    if (!b) return null;
    switch (String(prop).toUpperCase()) {
      case 'STATUS':
        return b.dirty() ? 'CHANGED' : 'QUERY';
      case 'CURRENT_RECORD':
        return b.index() + 1;
      case 'QUERY_HITS':
        return b.records().length;
      case 'RECORDS_DISPLAYED':
        return b.def.recordsDisplayed;
      default:
        return null;
    }
  }

  getRecordProperty(rec: number, block: string, prop: string): any {
    const r = this.block(block)?.records()[rec - 1];
    return String(prop).toUpperCase() === 'STATUS' ? (r?.status ?? null) : null;
  }
  setRecordProperty(rec: number, block: string, prop: string, value: any) {
    const b = this.block(block);
    if (!b || String(prop).toUpperCase() !== 'STATUS') return;
    const st = String(value).replace('_STATUS', '') as any;
    b.records.update((rs) => rs.map((r, i) => (i === rec - 1 ? { ...r, status: st } : r)));
  }
  setFormProperty(_form: string, prop: string, _value: any) {
    this.message(`SET_FORM_PROPERTY(${prop}) - nieobsługiwane`, 'warn');
  }

  // ================================================================ nawigacja
  async enterBlock(name: string) {
    const n = name.toUpperCase();
    if (this.currentBlock() === n) return;
    if (!(await this.leaveRecord())) return;
    this.currentBlock.set(n);
    await this.fire('WHEN-NEW-BLOCK-INSTANCE', n);
    await this.fire('WHEN-NEW-RECORD-INSTANCE', n);
  }

  async enterItem(block: string, item: string) {
    await this.enterBlock(block);
    const ref = `${block}.${item}`.toUpperCase();
    if (this.currentItem() === ref) return;
    this.currentItem.set(ref);
    await this.fire('WHEN-NEW-ITEM-INSTANCE', block.toUpperCase(), item.toUpperCase());
  }

  async goBlock(name: string) {
    await this.enterBlock(name);
    const b = this.block(name);
    const first = b?.def.fields.find(
      (f) => f.kind !== 'display' && b.isVisible(f.name) && b.isEnabled(f.name),
    );
    if (first) this.focus(`${b!.def.name}.${first.item}`);
  }

  async goItem(ref: string) {
    const parts = String(ref).toUpperCase().split('.');
    const block = parts.length > 1 ? parts[0] : this.currentBlock();
    const item = parts[parts.length - 1];
    await this.enterItem(block, item);
    this.focus(`${block}.${item}`);
  }

  private focus(ref: string) {
    setTimeout(() =>
      (document.querySelector(`[data-fx-item="${ref}"]`) as HTMLElement | null)?.focus(),
    );
  }

  async nextBlock() {
    await this.stepBlock(1);
  }
  async previousBlock() {
    await this.stepBlock(-1);
  }
  private async stepBlock(d: number) {
    const names = Object.keys(this.cfg.blocks);
    const i = names.indexOf(this.currentBlock());
    const n = names[i + d];
    if (n) await this.goBlock(n);
  }
  nextItem() {
    this.moveFocus(1);
  }
  previousItem() {
    this.moveFocus(-1);
  }
  private moveFocus(d: number) {
    const els = Array.from(
      document.querySelectorAll<HTMLElement>('[data-fx-item]:not([disabled])'),
    );
    const i = els.findIndex((e) => e === document.activeElement);
    els[Math.max(0, i + d)]?.focus();
  }

  /** WHEN-VALIDATE-RECORD przy opuszczaniu zmienionego rekordu. */
  private async leaveRecord(): Promise<boolean> {
    const b = this.block();
    const st = b?.current()?.status;
    if (!b || b.mode() === 'query' || (st !== 'INSERT' && st !== 'CHANGED')) return true;
    return this.fire('WHEN-VALIDATE-RECORD', b.def.name);
  }

  async goRecord(n: number, blockName?: string) {
    if (blockName) await this.enterBlock(blockName);
    const b = this.block();
    if (!b || b.index() === n - 1) return;
    if (!(await this.leaveRecord())) return;
    if (!b.goRecord(n)) {
      this.message('FRM-40100: Brak takiego rekordu.', 'warn');
      return;
    }
    await this.afterRecordChange(b);
  }
  async nextRecord() {
    const b = this.block();
    if (!b) return;
    if (b.index() >= b.records().length - 1) {
      // jak w Forms: przejście za ostatni rekord tworzy nowy, jeśli bieżący nie jest pusty
      if (b.current()?.status !== 'NEW') return this.createRecord();
      this.message('FRM-40100: Jesteś na ostatnim rekordzie.', 'warn');
      return;
    }
    await this.goRecord(b.index() + 2);
  }
  async previousRecord() {
    const b = this.block();
    if (!b) return;
    if (b.index() === 0) {
      this.message('FRM-40100: Jesteś na pierwszym rekordzie.', 'warn');
      return;
    }
    await this.goRecord(b.index());
  }
  async firstRecord() {
    await this.goRecord(1);
  }
  async lastRecord() {
    const b = this.block();
    if (b) await this.goRecord(b.records().length);
  }

  private async afterRecordChange(b: BlockState) {
    await this.fire('WHEN-NEW-RECORD-INSTANCE', b.def.name);
    await this.coordinate(b.def.name);
  }

  // ================================================================ rekordy
  async createRecord(blockName?: string) {
    const b = this.block(blockName);
    if (!b) return;
    if (!(await this.leaveRecord())) return;
    const defaults: Row = {};
    for (const r of this.cfg.relations ?? []) {
      if (r.detail !== b.def.name) continue;
      const m = this.block(r.master);
      for (const [mf, df] of r.join) defaults[df] = m?.get(mf) ?? null;
    }
    if (!b.createRecord(defaults)) {
      this.message('FRM-40200: Wstawianie rekordów jest zabronione.', 'warn');
      return;
    }
    await this.fire('WHEN-CREATE-RECORD', b.def.name);
    await this.afterRecordChange(b);
  }
  duplicateRecord() {
    this.block()?.duplicateRecord();
  }
  async deleteRecord(blockName?: string) {
    const b = this.block(blockName);
    if (!b) return;
    if (!b.allow().delete) {
      this.message('FRM-40200: Usuwanie rekordów jest zabronione.', 'warn');
      return;
    }
    if (!b.deleteRecord()) return;
    await this.afterRecordChange(b);
  }
  clearRecord() {
    this.block()?.clearRecord();
  }
  clearItem() {
    const [b, i] = this.currentItem().split('.');
    if (b && i) this.copy(null, `${b}.${i}`);
  }
  clearBlock(name?: string) {
    const b = this.block(typeof name === 'string' && this.block(name) ? name : undefined);
    b?.clear();
    if (b) void this.coordinate(b.def.name);
  }
  clearForm() {
    for (const b of Object.values(this.cfg.blocks)) b.clear();
    this.message('Formularz wyczyszczony.');
  }

  // ================================================================ zapytania
  enterQuery(blockName?: string) {
    const b = this.block(blockName);
    if (!b) return;
    if (!b.def.db) {
      this.message('FRM-40360: Nie można odpytywać bloku nie-bazodanowego.', 'warn');
      return;
    }
    if (b.dirty()) {
      this.message('FRM-40710: Najpierw zapisz lub wycofaj zmiany.', 'warn');
      return;
    }
    b.enterQuery();
    this.message(
      'Wprowadź kryteria zapytania (% = dowolny ciąg, >, <, >=, <=, <>), następnie „Wykonaj zapytanie”.',
    );
  }

  async executeQuery(blockName?: string, fixedCriteria?: Row): Promise<number> {
    const b = this.block(blockName);
    if (!b) return 0;
    if (!b.def.db) {
      this.message('FRM-40360: Nie można odpytywać bloku nie-bazodanowego.', 'warn');
      return 0;
    }
    if (!b.allow().query) {
      this.message('FRM-40360: Zapytania w tym bloku są zabronione.', 'warn');
      return 0;
    }
    if (b.mode() !== 'query') b.enterQuery();
    if (!(await this.fire('PRE-QUERY', b.def.name))) {
      b.clear();
      return 0;
    }
    const criteria = {
      ...b.queryCriteria(),
      ...this.detailCriteria(b.def.name),
      ...(fixedCriteria ?? {}),
    };
    this.busy.set(true);
    try {
      const rows = await this.api.queryBlock(this.cfg.name, b.def.name, criteria);
      b.loadRows(rows);
    } catch (e) {
      b.clear();
      await this.handleError(e);
      return 0;
    } finally {
      this.busy.set(false);
    }
    if (this.hasTrigger('POST-QUERY', b.def.name)) {
      b.silent = true;
      try {
        for (let i = 1; i <= b.records().length; i++) {
          b.goRecord(i);
          await this.fire('POST-QUERY', b.def.name);
        }
      } finally {
        b.silent = false;
      }
      b.goRecord(1);
    }
    const n = b.records()[0]?.status === 'QUERY' ? b.records().length : 0;
    if (!n) this.message('FRM-40301: Zapytanie nie zwróciło żadnych rekordów.', 'warn');
    await this.afterRecordChange(b);
    return n;
  }

  /** Kryteria łączenia bloku szczegółowego z bieżącym rekordem bloku nadrzędnego. */
  private detailCriteria(detail: string): Row {
    const c: Row = {};
    for (const r of this.cfg.relations ?? []) {
      if (r.detail !== detail) continue;
      const m = this.block(r.master);
      const df = this.block(detail);
      for (const [mf, dfield] of r.join) {
        const f = df?.field(dfield);
        if (f) c[f.column ?? f.item] = m?.get(mf) ?? null;
      }
    }
    return c;
  }

  /** Koordynacja master-detail (odpowiednik triggera ON-POPULATE-DETAILS). */
  private async coordinate(master: string) {
    for (const r of (this.cfg.relations ?? []).filter((x) => x.master === master)) {
      const m = this.block(master)!;
      const d = this.block(r.detail);
      if (!d) continue;
      const st = m.current()?.status;
      if (st === 'QUERY' || st === 'CHANGED') await this.executeQuery(r.detail);
      else {
        d.clear();
        await this.coordinate(r.detail);
      }
    }
  }

  // ================================================================ SQL z triggerów (nazwane zapytania)
  /** Odpowiednik SELECT ... INTO: dokładnie jeden wiersz, wartości pozycyjnie. */
  async queryOne(id: string, binds: Row): Promise<any[]> {
    const res = await this.namedQuery(id, binds);
    if (!res.rows.length) throw new PlsqlError('NO_DATA_FOUND', `ORA-01403: no data found (${id})`);
    if (res.rows.length > 1)
      throw new PlsqlError(
        'TOO_MANY_ROWS',
        `ORA-01422: exact fetch returns more than requested number of rows (${id})`,
      );
    return res.rows[0];
  }

  /** Pętla kursora: wiersze jako obiekty z kluczami kolumn w UPPER. */
  async query(id: string, binds: Row): Promise<Record<string, any>[]> {
    const res = await this.namedQuery(id, binds);
    const cols = res.columns.map((c) => c.toUpperCase());
    return res.rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
  }

  /** DML (INSERT/UPDATE/DELETE/MERGE) wykonywany przez backend. */
  async exec(id: string, binds: Row): Promise<void> {
    await this.namedQuery(id, binds);
  }

  private async namedQuery(id: string, binds: Row): Promise<TabularResult> {
    try {
      return await this.api.namedQuery(this.cfg.name, id, binds);
    } catch (e: any) {
      const code = e?.error?.code;
      if (code === 'NO_DATA_FOUND' || code === 'TOO_MANY_ROWS' || code === 'DUP_VAL_ON_INDEX')
        throw new PlsqlError(code, e?.error?.message);
      if (e?.status === 404)
        throw new PlsqlError('NO_DATA_FOUND', e?.error?.message ?? 'ORA-01403: no data found');
      throw e;
    }
  }

  // ================================================================ commit
  async commitForm(): Promise<boolean> {
    const blocks = Object.values(this.cfg.blocks).filter((b) => b.def.db);
    // walidacja deklaratywna
    for (const b of blocks) {
      const errs = b.validateAll();
      if (errs.length) {
        const [i, field, msg] = errs[0];
        await this.goRecord(i + 1, b.def.name);
        b.form.controls[field]?.markAsTouched();
        b.version.update((v) => v + 1);
        this.message(`${b.def.name}.${b.field(field)?.item}: ${msg}`, 'error');
        this.success = false;
        return false;
      }
    }
    if (!(await this.fire('PRE-COMMIT'))) return false;
    // triggery rekordowe
    for (const b of blocks) {
      const idx = b.index();
      for (let i = 0; i < b.records().length; i++) {
        const st = b.records()[i].status;
        if (st !== 'INSERT' && st !== 'CHANGED') continue;
        b.goRecord(i + 1);
        if (!(await this.fire('WHEN-VALIDATE-RECORD', b.def.name))) return false;
        if (!(await this.fire(st === 'INSERT' ? 'PRE-INSERT' : 'PRE-UPDATE', b.def.name)))
          return false;
      }
      if (b.deleted().length && this.hasTrigger('PRE-DELETE', b.def.name)) {
        if (!(await this.fire('PRE-DELETE', b.def.name))) return false;
      }
      b.goRecord(idx + 1);
    }
    const payload: Record<string, ReturnType<BlockState['changes']>> = {};
    let total = 0;
    for (const b of blocks) {
      const c = b.changes();
      const n = c.inserts.length + c.updates.length + c.deletes.length;
      if (n) {
        payload[b.def.name] = c;
        total += n;
      }
    }
    if (!total) {
      this.message('FRM-40401: Brak zmian do zapisania.');
      return true;
    }
    this.busy.set(true);
    try {
      const res = await this.api.commit(this.cfg.name, payload);
      for (const b of blocks)
        if (payload[b.def.name]) b.markCommitted(res?.blocks?.[b.def.name]?.inserted ?? []);
    } catch (e) {
      await this.handleError(e);
      return false;
    } finally {
      this.busy.set(false);
    }
    await this.fire('POST-FORMS-COMMIT');
    this.message(`FRM-40400: Transakcja zakończona: zapisano ${total} rekord(ów).`);
    return true;
  }

  async validate(_scope?: string) {
    const b = this.block();
    return b ? b.validateAll().length === 0 : true;
  }

  // ================================================================ zdarzenia z szablonu
  /** WHEN-VALIDATE-ITEM (+ WHEN-LIST-CHANGED itp.) po zmianie wartości elementu. */
  async itemChanged(block: string, item: string, extra?: string) {
    const b = this.block(block);
    if (!b || b.mode() === 'query') return;
    const f = b.field(item)!;
    b.setTriggerError(f.name, null);
    const before = this.messages().length;
    let ok = true;
    if (extra) ok = await this.fire(extra, block, item);
    if (ok) ok = await this.fire('WHEN-VALIDATE-ITEM', block, item);
    if (ok) ok = await this.fire('POST-CHANGE', block, item);
    if (!ok) {
      const msg =
        this.messages().length > before ? this.lastMessage()!.text : 'Walidacja nie powiodła się';
      b.setTriggerError(f.name, msg);
    }
  }

  async buttonPressed(block: string, item: string) {
    await this.enterItem(block, item);
    this.busy.set(true);
    try {
      await this.fire('WHEN-BUTTON-PRESSED', block.toUpperCase(), item.toUpperCase());
    } finally {
      this.busy.set(false);
    }
  }

  async callForm(name: string) {
    const route = String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    await this.router?.navigate(['/forms', route]);
  }

  async exitForm() {
    if (Object.values(this.cfg.blocks).some((b) => b.dirty())) {
      if (!confirm('Masz niezapisane zmiany. Czy na pewno wyjść?')) return;
    }
    await this.router?.navigateByUrl('/');
  }

  /** Rozwiązuje wartość początkową (Initial Value) z Forms. */
  initialValue = (v: string, f: FieldDef): any => {
    const u = v.toUpperCase();
    if (
      u === '$$DATE$$' ||
      u === '$$DBDATE$$' ||
      u === '$$DATETIME$$' ||
      u === '$$DBDATETIME$$' ||
      u === '$$TIME$$'
    )
      return toInputDate(new Date(), f.type === 'string' ? 'date' : f.type);
    if (u.startsWith(':GLOBAL.')) return this.global(u.slice(8));
    if (u.startsWith(':PARAMETER.')) return this.param(u.slice(11));
    if (u.startsWith(':SEQUENCE.')) return null; // wartość nada backend przy INSERT
    if (f.type === 'number' && v !== '' && !Number.isNaN(Number(v))) return Number(v);
    return v;
  };
}
