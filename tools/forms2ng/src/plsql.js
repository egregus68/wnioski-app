// Heurystyczny tłumacz PL/SQL (triggery i program units Oracle Forms) -> TypeScript.
//
// Zasady:
//  * Tłumaczymy to, co da się przetłumaczyć pewnie; resztę zostawiamy jako komentarz `// TODO(forms2ng)`.
//  * Jeśli struktura (bloki/pętle) nie domyka się, cały trigger trafia do komentarza (status 'none').
//  * SQL (SELECT INTO, kursory, DML) NIE jest wykonywany z przeglądarki - zamieniamy go na wywołanie
//    nazwanego zapytania (named query), którego treść trafia do kontraktu backendu.

import { toCamel, tsStr } from './util.js';

class Unsupported extends Error {}

// ---------------------------------------------------------------- lexer
const OPS = [
  ':=',
  '=>',
  '<>',
  '!=',
  '>=',
  '<=',
  '||',
  '..',
  '**',
  '(',
  ')',
  ',',
  ';',
  '+',
  '-',
  '*',
  '/',
  '=',
  '<',
  '>',
  '.',
  '%',
  '@',
];

export function lex(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const s = i;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '-' && src[i + 1] === '-') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      i = e < 0 ? src.length : e + 2;
      continue;
    }
    if (c === "'") {
      i++;
      while (i < src.length) {
        if (src[i] === "'" && src[i + 1] === "'") i += 2;
        else if (src[i] === "'") break;
        else i++;
      }
      i++;
      toks.push({ t: 'str', v: src.slice(s, i), s, e: i });
      continue;
    }
    if (c === '"') {
      const e = src.indexOf('"', i + 1);
      i = e < 0 ? src.length : e + 1;
      toks.push({
        t: 'id',
        v: src.slice(s + 1, i - 1),
        u: src.slice(s + 1, i - 1).toUpperCase(),
        s,
        e: i,
      });
      continue;
    }
    if (c === ':' && /[A-Za-z_]/.test(src[i + 1] ?? '')) {
      i++;
      while (i < src.length && /[A-Za-z0-9_$#.]/.test(src[i])) i++;
      toks.push({ t: 'bind', v: src.slice(s, i), u: src.slice(s + 1, i).toUpperCase(), s, e: i });
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? '') && src[i - 1] !== '.')) {
      while (i < src.length && /[0-9]/.test(src[i])) i++;
      if (src[i] === '.' && src[i + 1] !== '.') {
        i++;
        while (i < src.length && /[0-9]/.test(src[i])) i++;
      }
      if (/[eE]/.test(src[i] ?? '') && /[-+0-9]/.test(src[i + 1] ?? '')) {
        i += 2;
        while (/[0-9]/.test(src[i] ?? '')) i++;
      }
      toks.push({ t: 'num', v: src.slice(s, i), s, e: i });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      while (i < src.length && /[A-Za-z0-9_$#]/.test(src[i])) i++;
      const v = src.slice(s, i);
      toks.push({ t: 'id', v, u: v.toUpperCase(), s, e: i });
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) {
      i += op.length;
      toks.push({ t: 'op', v: op, s, e: i });
      continue;
    }
    i++;
    toks.push({ t: 'op', v: c, s, e: i });
  }
  return toks;
}

const isKw = (t, ...kws) => t && t.t === 'id' && kws.includes(t.u);
const isOp = (t, ...ops) => t && t.t === 'op' && ops.includes(t.v);

/** Dzieli tokeny na jednostki (instrukcje / nagłówki) na poziomie nawiasów 0. */
function splitUnits(toks) {
  const units = [];
  let cur = [];
  let depth = 0;
  const flush = () => {
    if (cur.length) units.push(cur);
    cur = [];
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (isOp(t, '(')) depth++;
    if (isOp(t, ')')) depth--;
    if (depth > 0) {
      cur.push(t);
      continue;
    }
    if (isOp(t, ';')) {
      flush();
      continue;
    }
    const prev = cur[cur.length - 1];
    if (
      isKw(t, 'BEGIN', 'DECLARE', 'EXCEPTION') ||
      (isKw(t, 'ELSE') && !cur.some((x) => isKw(x, 'CASE')))
    ) {
      flush();
      units.push([t]);
      continue;
    }
    if (isKw(t, 'THEN') && !cur.some((x) => isKw(x, 'CASE'))) {
      cur.push(t);
      flush();
      continue;
    }
    if (isKw(t, 'LOOP') && !isKw(prev, 'END')) {
      cur.push(t);
      flush();
      continue;
    }
    cur.push(t);
  }
  flush();
  return units;
}

function splitArgs(toks) {
  const args = [];
  let cur = [];
  let d = 0;
  for (const t of toks) {
    if (isOp(t, '(')) d++;
    if (isOp(t, ')')) d--;
    if (d === 0 && isOp(t, ',')) {
      args.push(cur);
      cur = [];
      continue;
    }
    cur.push(t);
  }
  if (cur.length) args.push(cur);
  return args;
}

/** Jeśli toks to `NAZWA ( ... )` - zwraca argumenty, w przeciwnym razie null. */
function callArgs(toks, start = 1) {
  if (toks.length === start) return [];
  if (!isOp(toks[start], '(') || !isOp(toks[toks.length - 1], ')')) return null;
  let d = 0;
  for (let i = start; i < toks.length; i++) {
    if (isOp(toks[i], '(')) d++;
    if (isOp(toks[i], ')')) d--;
    if (d === 0 && i !== toks.length - 1) return null;
  }
  return splitArgs(toks.slice(start + 1, -1));
}

// ---------------------------------------------------------------- mapowania
const SQL_FN = new Set([
  'NVL',
  'NVL2',
  'DECODE',
  'UPPER',
  'LOWER',
  'INITCAP',
  'TRIM',
  'LTRIM',
  'RTRIM',
  'LENGTH',
  'SUBSTR',
  'INSTR',
  'REPLACE',
  'LPAD',
  'RPAD',
  'CONCAT',
  'TO_CHAR',
  'TO_NUMBER',
  'TO_DATE',
  'ROUND',
  'TRUNC',
  'ABS',
  'MOD',
  'FLOOR',
  'CEIL',
  'SIGN',
  'POWER',
  'SQRT',
  'GREATEST',
  'LEAST',
  'ADD_MONTHS',
  'MONTHS_BETWEEN',
  'LAST_DAY',
  'COALESCE',
  'CHR',
  'ASCII',
]);
// Funkcje wbudowane Forms zwracające wartość: nazwa -> metoda kontekstu (this.forms.X)
const FORMS_FN = {
  NAME_IN: 'nameIn',
  GET_ITEM_PROPERTY: 'getItemProperty',
  GET_BLOCK_PROPERTY: 'getBlockProperty',
  GET_APPLICATION_PROPERTY: 'getApplicationProperty',
  FORM_SUCCESS: 'formSuccess',
  FORM_FAILURE: 'formFailure',
  FORM_FATAL: 'formFailure',
  ERROR_CODE: 'errorCode',
  ERROR_TEXT: 'errorText',
  ERROR_TYPE: 'errorType',
  MESSAGE_CODE: 'messageCode',
  MESSAGE_TEXT: 'messageText',
  DBMS_ERROR_CODE: 'errorCode',
  DBMS_ERROR_TEXT: 'errorText',
  FIND_ITEM: 'findItem',
  FIND_BLOCK: 'findBlock',
  FIND_ALERT: 'findAlert',
  FIND_LOV: 'findLov',
  ID_NULL: 'idNull',
  GET_RECORD_PROPERTY: 'getRecordProperty',
  SHOW_ALERT: 'showAlert',
  SHOW_LOV: 'showLov',
  USER: 'user',
};
const ASYNC_FORMS_FN = new Set(['SHOW_ALERT', 'SHOW_LOV']);
const NO_PARENS_FN = new Set([
  'FORM_SUCCESS',
  'FORM_FAILURE',
  'FORM_FATAL',
  'ERROR_CODE',
  'ERROR_TEXT',
  'ERROR_TYPE',
  'MESSAGE_CODE',
  'MESSAGE_TEXT',
  'DBMS_ERROR_CODE',
  'DBMS_ERROR_TEXT',
  'USER',
]);

// Procedury wbudowane Forms: nazwa -> [metoda, async]
const FORMS_PROC = {
  MESSAGE: ['message'],
  GO_BLOCK: ['goBlock', true],
  GO_ITEM: ['goItem', true],
  GO_RECORD: ['goRecord', true],
  EXECUTE_QUERY: ['executeQuery', true],
  ENTER_QUERY: ['enterQuery'],
  COUNT_QUERY: ['executeQuery', true],
  COMMIT_FORM: ['commitForm', true],
  COMMIT: ['commitForm', true],
  POST: ['commitForm', true],
  ROLLBACK: ['clearForm'],
  CLEAR_FORM: ['clearForm'],
  CLEAR_BLOCK: ['clearBlock'],
  CLEAR_RECORD: ['clearRecord'],
  CLEAR_ITEM: ['clearItem'],
  CREATE_RECORD: ['createRecord', true],
  INSERT_RECORD: ['createRecord', true],
  DELETE_RECORD: ['deleteRecord', true],
  DUPLICATE_RECORD: ['duplicateRecord'],
  NEXT_RECORD: ['nextRecord', true],
  PREVIOUS_RECORD: ['previousRecord', true],
  FIRST_RECORD: ['firstRecord', true],
  LAST_RECORD: ['lastRecord', true],
  NEXT_BLOCK: ['nextBlock', true],
  PREVIOUS_BLOCK: ['previousBlock', true],
  NEXT_ITEM: ['nextItem'],
  PREVIOUS_ITEM: ['previousItem'],
  SET_ITEM_PROPERTY: ['setItemProperty'],
  SET_BLOCK_PROPERTY: ['setBlockProperty'],
  SET_ALERT_PROPERTY: ['setAlertProperty'],
  SET_RECORD_PROPERTY: ['setRecordProperty'],
  SET_ITEM_INSTANCE_PROPERTY: ['setItemProperty'],
  COPY: ['copy'],
  DEFAULT_VALUE: ['defaultValue'],
  ERASE: ['erase'],
  SHOW_LOV: ['showLov', true],
  LIST_VALUES: ['listValues', true],
  DO_KEY: ['doKey', true],
  CALL_FORM: ['callForm', true],
  OPEN_FORM: ['callForm', true],
  NEW_FORM: ['callForm', true],
  EXIT_FORM: ['exitForm'],
  CLOSE_FORM: ['exitForm'],
  SHOW_ALERT: ['showAlert', true],
  VALIDATE: ['validate', true],
  SET_FORM_PROPERTY: ['setFormProperty'],
};
// Procedury bez znaczenia w przeglądarce - zostają jako komentarz informacyjny (nie obniżają statusu).
const IGNORED_PROC = new Set([
  'SYNCHRONIZE',
  'BELL',
  'SET_APPLICATION_PROPERTY',
  'SET_WINDOW_PROPERTY',
  'SHOW_WINDOW',
  'HIDE_WINDOW',
  'SHOW_VIEW',
  'HIDE_VIEW',
  'SET_VIEW_PROPERTY',
  'SET_CANVAS_PROPERTY',
  'REDISPLAY',
  'SET_LOV_PROPERTY',
  'SET_INPUT_FOCUS',
  'PAUSE',
  'SET_VA_PROPERTY',
  'DISPLAY_ITEM',
  'SET_TAB_PAGE_PROPERTY',
  'GO_FORM',
]);
// Stałe Forms przekazywane jako stringi.
const FORMS_CONST = new Set([
  'ENABLED',
  'VISIBLE',
  'REQUIRED',
  'NAVIGABLE',
  'UPDATE_ALLOWED',
  'INSERT_ALLOWED',
  'QUERYABLE',
  'DISPLAYED',
  'PROMPT_TEXT',
  'LABEL',
  'DEFAULT_WHERE',
  'ORDER_BY',
  'QUERY_ALLOWED',
  'DELETE_ALLOWED',
  'BACKGROUND_COLOR',
  'FOREGROUND_COLOR',
  'VISUAL_ATTRIBUTE',
  'HINT_TEXT',
  'TOOLTIP_TEXT',
  'ITEM_IS_VALID',
  'LOV_NAME',
  'ALERT_MESSAGE_TEXT',
  'TITLE',
  'NO_VALIDATE',
  'DO_VALIDATE',
  'NO_COMMIT',
  'DO_COMMIT',
  'FULL_ROLLBACK',
  'ACKNOWLEDGE',
  'NO_ACKNOWLEDGE',
  'NO_SCREEN',
  'NO_HIDE',
  'HIDE',
  'NO_REPLACE',
  'NO_ACTIVATE',
  'ACTIVATE',
  'CURRENT_RECORD',
  'STATUS',
  'NEW_STATUS',
  'QUERY_STATUS',
  'CHANGED_STATUS',
  'INSERT_STATUS',
  'DATATYPE',
  'ITEM_NAME',
  'CURRENT_VALUE',
  'MAX_LENGTH',
  'CURSOR_STYLE',
  'FIRST_ITEM',
  'LAST_ITEM',
  'QUERY_HITS',
  'RECORDS_DISPLAYED',
  'TOPMOST_RECORD',
  'CURRENT_ROW_BACKGROUND_COLOR',
  'NAVIGATION_STYLE',
]);
const PLSQL_EXC = new Set([
  'NO_DATA_FOUND',
  'TOO_MANY_ROWS',
  'FORM_TRIGGER_FAILURE',
  'VALUE_ERROR',
  'ZERO_DIVIDE',
  'DUP_VAL_ON_INDEX',
  'INVALID_NUMBER',
]);

// ---------------------------------------------------------------- translator
export class PlsqlTranslator {
  /**
   * @param {object} form IR formularza
   * @param {object} registry wspólny rejestr: { namedQueries: [], programUnits: Map<NAME,{method,isFunction}> }
   */
  constructor(form, registry) {
    this.form = form;
    this.registry = registry;
  }

  /** Tłumaczy treść triggera lub ciało program unitu. */
  translate(code, { id, currentBlock, params = [] } = {}) {
    this.id = id;
    this.qn = 0;
    this.currentBlock = currentBlock;
    this.locals = new Map(params.map((p) => [p.toUpperCase(), { name: toCamel(p), kind: 'var' }]));
    this.cursors = new Map();
    this.todos = [];
    this.partial = false;
    this.queries = [];

    const toks = lex(code);
    if (!toks.length) return { ts: '// (pusty trigger)', status: 'full', todos: [], queries: [] };
    this.src = code;
    let lines;
    try {
      lines = this.translateUnits(splitUnits(toks));
    } catch (e) {
      if (!(e instanceof Unsupported)) throw e;
      return this.fallback(code, e.message);
    }
    this.registry.namedQueries.push(...this.queries);
    return {
      ts: lines.join('\n'),
      status: this.partial ? 'partial' : 'full',
      todos: this.todos,
      queries: this.queries,
    };
  }

  fallback(code, reason) {
    const todo = `Nie przetłumaczono automatycznie: ${reason}`;
    return {
      ts: `// TODO(forms2ng): ${todo}\n// Oryginalny kod PL/SQL znajduje się w komentarzu nad metodą.\nthis.forms.notImplemented(${tsStr(this.id)});`,
      status: 'none',
      todos: [todo],
      queries: [],
    };
  }

  todo(unit, why) {
    this.partial = true;
    const original = this.unitText(unit).replace(/\s+/g, ' ').trim();
    this.todos.push(`${why}: ${original}`);
    return `// TODO(forms2ng) ${why}: ${original.replace(/\*\//g, '* /')}`;
  }

  unitText(unit) {
    if (!unit.length) return '';
    return this.src.slice(unit[0].s, unit[unit.length - 1].e);
  }

  // ---- struktura
  translateUnits(units) {
    const out = [];
    const stack = []; // {kind:'begin'|'if'|'loop', line, root, exc, whenOpen, others}
    let decl = false;
    let depth = 0;
    let seenRootBegin = false;
    const emit = (s) => out.push('  '.repeat(Math.max(depth, 0)) + s);

    for (let ui = 0; ui < units.length; ui++) {
      const u = units[ui];
      const k = u[0];
      if (isKw(k, 'DECLARE')) {
        decl = true;
        continue;
      }
      if (isKw(k, 'BEGIN')) {
        decl = false;
        const root =
          !seenRootBegin &&
          stack.length === 0 &&
          out.every((l) => !/[^\s]/.test(l) || /^\s*(let|const|\/\/)/.test(l.trim()));
        if (root) seenRootBegin = true;
        stack.push({ kind: 'begin', line: out.length, root });
        emit(root ? '' : '{');
        if (!root) depth++;
        continue;
      }
      if (decl) {
        out.push(...this.declaration(u).map((l) => '  '.repeat(depth) + l));
        continue;
      }

      if (isKw(k, 'EXCEPTION')) {
        const f = stack[stack.length - 1];
        if (!f || f.kind !== 'begin' || f.exc)
          throw new Unsupported('nieoczekiwana sekcja EXCEPTION');
        out[f.line] = '  '.repeat(f.root ? depth : depth - 1) + 'try {';
        if (f.root) depth++;
        // przeindentuj zawartość try
        if (f.root) for (let li = f.line + 1; li < out.length; li++) out[li] = '  ' + out[li];
        depth--;
        emit('} catch (e) {');
        depth++;
        f.exc = true;
        continue;
      }
      if (isKw(k, 'WHEN') && stack[stack.length - 1]?.exc) {
        const f = stack[stack.length - 1];
        const names = u
          .slice(1, -1)
          .filter((t) => t.t === 'id' && t.u !== 'OR')
          .map((t) => t.u);
        let cond;
        if (names.includes('OTHERS')) {
          cond = null;
          f.others = true;
        } else {
          for (const n of names)
            if (!PLSQL_EXC.has(n)) this.todo(u, `nieznany wyjątek ${n} (traktowany jak OTHERS)`);
          cond = names.map((n) => `isPlsqlError(e, ${tsStr(n)})`).join(' || ');
        }
        if (f.whenOpen) {
          depth--;
          emit(cond ? `} else if (${cond}) {` : '} else {');
        } else emit(cond ? `if (${cond}) {` : '{');
        f.whenOpen = true;
        depth++;
        continue;
      }
      if (isKw(k, 'IF')) {
        if (!isKw(u[u.length - 1], 'THEN')) throw new Unsupported('IF bez THEN');
        emit(`if (${this.expr(u.slice(1, -1))}) {`);
        stack.push({ kind: 'if' });
        depth++;
        continue;
      }
      if (isKw(k, 'ELSIF') || isKw(k, 'ELSEIF')) {
        if (stack[stack.length - 1]?.kind !== 'if') throw new Unsupported('ELSIF poza IF');
        depth--;
        emit(`} else if (${this.expr(u.slice(1, -1))}) {`);
        depth++;
        continue;
      }
      if (isKw(k, 'ELSE') && u.length === 1) {
        if (stack[stack.length - 1]?.kind !== 'if') throw new Unsupported('ELSE poza IF');
        depth--;
        emit('} else {');
        depth++;
        continue;
      }
      if (isKw(k, 'END')) {
        const f = stack.pop();
        if (!f) {
          // końcowe END nazwa; w program unicie
          if (ui === units.length - 1) continue;
          throw new Unsupported('niezbalansowane END');
        }
        const what = u[1]?.u;
        if (what === 'IF' && f.kind !== 'if') throw new Unsupported('END IF nie pasuje');
        if (what === 'LOOP' && f.kind !== 'loop') throw new Unsupported('END LOOP nie pasuje');
        if (f.kind === 'begin') {
          if (f.exc) {
            if (f.whenOpen) {
              if (!f.others) {
                depth--;
                emit('} else {');
                depth++;
                emit('throw e;');
              }
              depth--;
              emit('}');
            }
            depth--;
            emit('}');
          } else if (!f.root) {
            depth--;
            emit('}');
          }
        } else {
          depth--;
          emit('}');
        }
        continue;
      }
      if (isKw(k, 'WHILE')) {
        if (!isKw(u[u.length - 1], 'LOOP')) throw new Unsupported('WHILE bez LOOP');
        emit(`while (${this.expr(u.slice(1, -1))}) {`);
        stack.push({ kind: 'loop' });
        depth++;
        continue;
      }
      if (isKw(k, 'LOOP') && u.length === 1) {
        emit('while (true) {');
        stack.push({ kind: 'loop' });
        depth++;
        continue;
      }
      if (isKw(k, 'FOR')) {
        emit(this.forLoop(u));
        stack.push({ kind: 'loop' });
        depth++;
        continue;
      }
      if (isKw(k, 'CASE')) throw new Unsupported('instrukcja CASE');

      for (const line of this.statement(u)) emit(line);
    }
    if (stack.length) throw new Unsupported('niedomknięty blok BEGIN/IF/LOOP');
    return out.filter((l, i) => l.trim() !== '' || i === 0).filter((l) => l.trim() !== '');
  }

  declaration(u) {
    const name = u[0];
    if (isKw(name, 'CURSOR')) {
      const cname = u[1].u;
      const isIdx = u.findIndex((t) => isKw(t, 'IS'));
      if (isIdx < 0 || u.slice(2, isIdx).length) {
        this.cursors.set(cname, null);
        return [this.todo(u, 'kursor z parametrami')];
      }
      this.cursors.set(cname, u.slice(isIdx + 1));
      return [`// kursor ${cname} -> nazwane zapytanie (patrz pętla FOR)`];
    }
    if (isKw(name, 'PRAGMA', 'TYPE', 'SUBTYPE', 'PROCEDURE', 'FUNCTION'))
      return [this.todo(u, 'nieobsługiwana deklaracja')];
    if (name.t !== 'id') return [this.todo(u, 'nieznana deklaracja')];
    const ts = toCamel(name.v);
    this.locals.set(name.u, { name: ts, kind: 'var' });
    const asg = u.findIndex((t) => isOp(t, ':=') || isKw(t, 'DEFAULT'));
    const typeToks = u.slice(1, asg < 0 ? undefined : asg).filter((t) => !isKw(t, 'CONSTANT'));
    const typeName = typeToks
      .map((t) => t.v)
      .join('')
      .toUpperCase();
    const isBool = typeName.startsWith('BOOLEAN');
    const init = asg >= 0 ? this.expr(u.slice(asg + 1)) : 'null';
    const comment = typeName ? ` // ${typeName}` : '';
    return [`let ${ts}: ${isBool ? 'boolean | null' : 'any'} = ${init};${comment}`];
  }

  forLoop(u) {
    // FOR i IN a..b LOOP | FOR i IN REVERSE a..b LOOP | FOR r IN (SELECT ...) LOOP | FOR r IN cursor LOOP
    const v = u[1];
    if (!isKw(u[2], 'IN') || !isKw(u[u.length - 1], 'LOOP'))
      throw new Unsupported('nietypowa pętla FOR');
    let body = u.slice(3, -1);
    const reverse = isKw(body[0], 'REVERSE');
    if (reverse) body = body.slice(1);
    const range = body.findIndex((t) => isOp(t, '..'));
    const name = toCamel(v.v);
    if (range >= 0) {
      this.locals.set(v.u, { name, kind: 'var' });
      const a = this.expr(body.slice(0, range));
      const b = this.expr(body.slice(range + 1));
      return reverse
        ? `for (let ${name} = ${b}; ${name} >= ${a}; ${name}--) {`
        : `for (let ${name} = ${a}; ${name} <= ${b}; ${name}++) {`;
    }
    let sqlToks;
    if (isOp(body[0], '(') && isKw(body[1], 'SELECT')) sqlToks = body.slice(1, -1);
    else if (body.length === 1 && this.cursors.get(body[0].u))
      sqlToks = this.cursors.get(body[0].u);
    else throw new Unsupported('pętla FOR po nieznanym kursorze');
    const q = this.namedQuery(sqlToks, 'rows');
    this.locals.set(v.u, { name, kind: 'record' });
    return `for (const ${name} of await this.forms.query(${tsStr(q.id)}, ${q.bindsTs})) {`;
  }

  // ---- instrukcje
  statement(u) {
    const k = u[0];
    const asg = u.findIndex((t) => isOp(t, ':='));
    try {
      if (asg > 0) return [this.assignment(u.slice(0, asg), this.expr(u.slice(asg + 1))) + ';'];
      if (k.t !== 'id') return [this.todo(u, 'nierozpoznana instrukcja')];
      switch (k.u) {
        case 'NULL':
          return ['// NULL;'];
        case 'RETURN':
          return [u.length > 1 ? `return ${this.expr(u.slice(1))};` : 'return;'];
        case 'EXIT':
          if (isKw(u[1], 'WHEN')) return [`if (${this.expr(u.slice(2))}) break;`];
          return ['break;'];
        case 'RAISE':
          if (isKw(u[1], 'FORM_TRIGGER_FAILURE')) return ['throw new FormTriggerFailure();'];
          if (u.length === 1) return ['throw e;'];
          if (PLSQL_EXC.has(u[1]?.u)) return [`throw new PlsqlError(${tsStr(u[1].u)});`];
          return [this.todo(u, 'RAISE wyjątku użytkownika')];
        case 'SELECT':
          return this.selectInto(u);
        case 'INSERT':
        case 'UPDATE':
        case 'DELETE':
        case 'MERGE': {
          const q = this.namedQuery(u, 'exec');
          return [`await this.forms.exec(${tsStr(q.id)}, ${q.bindsTs});`];
        }
        case 'OPEN':
        case 'FETCH':
        case 'CLOSE':
        case 'GOTO':
        case 'EXECUTE':
          return [this.todo(u, `instrukcja ${k.u}`)];
      }
      return this.call(u);
    } catch (e) {
      if (e instanceof Unsupported) return [this.todo(u, e.message)];
      throw e;
    }
  }

  call(u) {
    const k = u[0];
    // pakiet.procedura(...)
    if (isOp(u[1], '.') && u[2]?.t === 'id') {
      const full = `${k.u}.${u[2].u}`;
      if (full === 'WEB.SHOW_DOCUMENT') {
        const args = callArgs(u, 3) ?? [];
        return [
          `window.open(${this.expr(args[0])}, ${args[1] ? this.expr(args[1]) : "'_blank'"});`,
        ];
      }
      throw new Unsupported(`wywołanie pakietu ${full}`);
    }
    const args = callArgs(u);
    if (args === null) throw new Unsupported('nierozpoznana instrukcja');
    if (IGNORED_PROC.has(k.u))
      return [`// ${this.unitText(u).replace(/\s+/g, ' ')}; - bez odpowiednika w przeglądarce`];
    const pu = this.registry.programUnits.get(k.u);
    if (pu) return [`await this.${pu.method}(${args.map((a) => this.expr(a)).join(', ')});`];
    const fp = FORMS_PROC[k.u];
    if (fp) {
      const [method, isAsync] = fp;
      let a = args.map((x) => this.expr(x));
      if (k.u === 'MESSAGE') a = a.slice(0, 1);
      if (k.u === 'SHOW_ALERT') return [`await this.forms.showAlert(${a.join(', ')});`];
      return [`${isAsync ? 'await ' : ''}this.forms.${method}(${a.join(', ')});`];
    }
    throw new Unsupported(`nieznana procedura ${k.u}`);
  }

  assignment(lhs, rhsTs) {
    if (lhs.length === 1 && lhs[0].t === 'bind') return this.bindWrite(lhs[0].u, rhsTs);
    if (lhs.length === 1 && lhs[0].t === 'id') {
      const l = this.locals.get(lhs[0].u);
      if (l) return `${l.name} = ${rhsTs}`;
      throw new Unsupported(`przypisanie do nieznanej zmiennej ${lhs[0].v}`);
    }
    throw new Unsupported('złożony cel przypisania');
  }

  selectInto(u) {
    const intoIdx = u.findIndex((t) => isKw(t, 'INTO'));
    const fromIdx = u.findIndex((t) => isKw(t, 'FROM'));
    if (intoIdx < 0 || fromIdx < intoIdx) throw new Unsupported('SELECT bez INTO');
    const targets = splitArgs(u.slice(intoIdx + 1, fromIdx));
    const sqlToks = [...u.slice(0, intoIdx), ...u.slice(fromIdx)];
    const q = this.namedQuery(sqlToks, 'one');
    const v = `r${this.qn}`;
    const lines = [`const ${v} = await this.forms.queryOne(${tsStr(q.id)}, ${q.bindsTs});`];
    targets.forEach((t, i) => lines.push(this.assignment(t, `${v}[${i}]`) + ';'));
    return lines;
  }

  /** Rejestruje SQL jako nazwane zapytanie; bindy (:BLOK.POLE, zmienne lokalne) zamienia na parametry. */
  namedQuery(sqlToks, kind) {
    this.qn++;
    const id = `${this.id}_Q${this.qn}`.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const binds = new Map();
    let sql = '';
    for (let i = 0; i < sqlToks.length; i++) {
      const t = sqlToks[i];
      if (i > 0) {
        // tokeny mogą nie sąsiadować (usunięta klauzula INTO) - wtedy wstawiamy pojedynczą spację
        const gap = sqlToks[i - 1].e <= t.s ? this.src.slice(sqlToks[i - 1].e, t.s) : ' ';
        sql += gap.trim() ? ' ' : gap;
      }
      if (t.t === 'bind') {
        const p = t.u.replace(/[^A-Z0-9_]/g, '_');
        binds.set(p, this.bindRead(t.u));
        sql += ':' + p;
      } else if (t.t === 'id' && this.locals.has(t.u) && !isOp(sqlToks[i - 1], '.')) {
        const l = this.locals.get(t.u);
        if (l.kind === 'record' && isOp(sqlToks[i + 1], '.')) {
          const p = `${t.u}_${sqlToks[i + 2].u}`;
          binds.set(p, `${l.name}[${tsStr(sqlToks[i + 2].u)}]`);
          sql += ':' + p;
          i += 2;
          continue;
        }
        binds.set(t.u, l.name);
        sql += ':' + t.u;
      } else sql += this.src.slice(t.s, t.e);
    }
    const bindsTs = binds.size
      ? `{ ${[...binds].map(([k, v]) => `${k}: ${v}`).join(', ')} }`
      : '{}';
    const q = {
      id,
      kind,
      sql: sql.replace(/\s+\n/g, '\n').trim(),
      binds: [...binds.keys()],
      origin: this.id,
      form: this.form.name,
      bindsTs,
    };
    this.queries.push(q);
    return q;
  }

  // ---- bindy
  resolveItem(ref) {
    const parts = ref.split('.');
    if (parts.length === 2) {
      const b = this.form.blocks.find((x) => x.name === parts[0]);
      const it = b?.items.find((x) => x.name === parts[1]);
      if (b && it) return { block: b, item: it };
      if (b) return { block: b, item: { field: toCamel(parts[1]), name: parts[1] } };
      return null;
    }
    const cands = [];
    if (this.currentBlock) {
      const b = this.form.blocks.find((x) => x.name === this.currentBlock);
      const it = b?.items.find((x) => x.name === parts[0]);
      if (it) return { block: b, item: it };
    }
    for (const b of this.form.blocks)
      for (const it of b.items) if (it.name === parts[0]) cands.push({ block: b, item: it });
    return cands.length === 1 ? cands[0] : null;
  }

  bindRead(ref) {
    const [head, ...rest] = ref.split('.');
    const tail = rest.join('.');
    if (head === 'GLOBAL') return `this.forms.global(${tsStr(tail)})`;
    if (head === 'SYSTEM') return `this.forms.system(${tsStr(tail)})`;
    if (head === 'PARAMETER') return `this.forms.param(${tsStr(tail)})`;
    const r = this.resolveItem(ref);
    if (!r) throw new Unsupported(`nieznany element :${ref}`);
    return `this.${r.block.prop}.get(${tsStr(r.item.field)})`;
  }

  bindWrite(ref, val) {
    const [head, ...rest] = ref.split('.');
    const tail = rest.join('.');
    if (head === 'GLOBAL') return `this.forms.setGlobal(${tsStr(tail)}, ${val})`;
    if (head === 'SYSTEM') return `this.forms.setSystem(${tsStr(tail)}, ${val})`;
    if (head === 'PARAMETER') return `this.forms.setParam(${tsStr(tail)}, ${val})`;
    const r = this.resolveItem(ref);
    if (!r) throw new Unsupported(`nieznany element :${ref}`);
    return `this.${r.block.prop}.set(${tsStr(r.item.field)}, ${val})`;
  }

  // ---- wyrażenia
  /** Wyrażenie: podział na najwyższym poziomie po AND/OR (z uwzględnieniem BETWEEN x AND y). */
  expr(toks) {
    if (!toks || !toks.length) throw new Unsupported('puste wyrażenie');
    const parts = [];
    let cur = [];
    let d = 0;
    let between = false;
    for (const t of toks) {
      if (isOp(t, '(')) d++;
      if (isOp(t, ')')) d--;
      if (d === 0 && isKw(t, 'BETWEEN')) between = true;
      if (d === 0 && isKw(t, 'AND', 'OR') && !(between && t.u === 'AND')) {
        parts.push(cur, t.u === 'AND' ? '&&' : '||');
        cur = [];
        continue;
      }
      if (d === 0 && between && isKw(t, 'AND')) between = false;
      cur.push(t);
    }
    parts.push(cur);
    if (parts.length === 1) return this.cond(toks);
    return parts.map((p) => (typeof p === 'string' ? p : this.cond(p))).join(' ');
  }

  /** Warunek: NOT, IN, NOT IN, BETWEEN, LIKE na najwyższym poziomie. */
  cond(toks) {
    if (!toks.length) throw new Unsupported('puste wyrażenie');
    if (isKw(toks[0], 'NOT') && !isKw(toks[1], 'NULL')) {
      const inner = this.expr(toks.slice(1));
      return /^[\w.$]+(\(.*\))?$/.test(inner) && !/\s/.test(inner) ? `!${inner}` : `!(${inner})`;
    }
    let d = 0;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (isOp(t, '(')) d++;
      if (isOp(t, ')')) d--;
      if (d !== 0 || !isKw(t, 'IN', 'BETWEEN', 'LIKE')) continue;
      const neg = isKw(toks[i - 1], 'NOT');
      const left = toks.slice(0, neg ? i - 1 : i);
      if (!left.length) break;
      const l = this.atoms(left);
      const rest = toks.slice(i + 1);
      let r;
      if (t.u === 'IN') {
        if (!isOp(rest[0], '(') || !isOp(rest[rest.length - 1], ')') || isKw(rest[1], 'SELECT'))
          throw new Unsupported('IN z podzapytaniem');
        r = `P.inList(${l}, [${splitArgs(rest.slice(1, -1))
          .map((a) => this.expr(a))
          .join(', ')}])`;
      } else if (t.u === 'BETWEEN') {
        const and = rest.findIndex((x) => isKw(x, 'AND'));
        if (and < 0) throw new Unsupported('BETWEEN bez AND');
        r = `P.between(${l}, ${this.atoms(rest.slice(0, and))}, ${this.atoms(rest.slice(and + 1))})`;
      } else {
        const esc = rest.findIndex((x) => isKw(x, 'ESCAPE'));
        r = `P.like(${l}, ${this.atoms(esc < 0 ? rest : rest.slice(0, esc))}${esc < 0 ? '' : ', ' + this.atoms(rest.slice(esc + 1))})`;
      }
      return neg ? `!${r}` : r;
    }
    return this.atoms(toks);
  }

  atoms(toks) {
    if (!toks || !toks.length) throw new Unsupported('puste wyrażenie');
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const nx = toks[i + 1];
      if (t.t === 'str') {
        out.push(tsStr(t.v.slice(1, -1).replace(/''/g, "'")));
        continue;
      }
      if (t.t === 'num') {
        out.push(t.v);
        continue;
      }
      if (t.t === 'bind') {
        out.push(this.bindRead(t.u));
        continue;
      }
      if (isOp(t, '(')) {
        let d = 0;
        let j = i;
        for (; j < toks.length; j++) {
          if (isOp(toks[j], '(')) d++;
          if (isOp(toks[j], ')')) {
            d--;
            if (d === 0) break;
          }
        }
        out.push(`(${this.expr(toks.slice(i + 1, j))})`);
        i = j;
        continue;
      }
      if (t.t === 'op') {
        const map = { '=': '==', '<>': '!=', '!=': '!=', '||': '+', '**': '**' };
        if (['%', '@', '..', '=>', ':=', ';'].includes(t.v))
          throw new Unsupported(`operator ${t.v}`);
        if (t.v === '.') throw new Unsupported('odwołanie z kropką');
        out.push(map[t.v] ?? t.v);
        continue;
      }
      // identyfikatory
      const u = t.u;
      if (u === 'AND') {
        out.push('&&');
        continue;
      }
      if (u === 'OR') {
        out.push('||');
        continue;
      }
      if (u === 'NOT') {
        out.push('!');
        continue;
      }
      if (u === 'NULL') {
        out.push('null');
        continue;
      }
      if (u === 'TRUE' || u === 'FALSE') {
        out.push(u.toLowerCase());
        continue;
      }
      if (u === 'IS') {
        if (isKw(nx, 'NOT') && isKw(toks[i + 2], 'NULL')) {
          out.push('!= null');
          i += 2;
          continue;
        }
        if (isKw(nx, 'NULL')) {
          out.push('== null');
          i += 1;
          continue;
        }
        throw new Unsupported('IS ...');
      }
      if (['BETWEEN', 'LIKE', 'IN', 'CASE', 'EXISTS', 'SELECT', 'PRIOR'].includes(u))
        throw new Unsupported(`operator ${u}`);
      if (u === 'SYSDATE' || u === 'SYSTIMESTAMP' || u === 'CURRENT_DATE') {
        out.push('P.sysdate()');
        continue;
      }
      if (u === 'PROPERTY_TRUE' || u === 'PROPERTY_ON') {
        out.push('true');
        continue;
      }
      if (u === 'PROPERTY_FALSE' || u === 'PROPERTY_OFF') {
        out.push('false');
        continue;
      }
      const ab = /^ALERT_BUTTON([123])$/.exec(u);
      if (ab) {
        out.push(ab[1]);
        continue;
      }
      const local = this.locals.get(u);
      if (local) {
        if (local.kind === 'record' && isOp(nx, '.') && toks[i + 2]?.t === 'id') {
          out.push(`${local.name}[${tsStr(toks[i + 2].u)}]`);
          i += 2;
          continue;
        }
        out.push(local.name);
        continue;
      }
      if (isOp(nx, '(')) {
        // znajdź koniec wywołania
        let d = 0;
        let j = i + 1;
        for (; j < toks.length; j++) {
          if (isOp(toks[j], '(')) d++;
          if (isOp(toks[j], ')')) {
            d--;
            if (d === 0) break;
          }
        }
        const args = splitArgs(toks.slice(i + 2, j)).map((a) => this.expr(a));
        i = j;
        const pu = this.registry.programUnits.get(u);
        if (pu) {
          out.push(`(await this.${pu.method}(${args.join(', ')}))`);
          continue;
        }
        if (SQL_FN.has(u)) {
          out.push(`P.${u.toLowerCase()}(${args.join(', ')})`);
          continue;
        }
        if (FORMS_FN[u]) {
          out.push(
            `${ASYNC_FORMS_FN.has(u) ? '(await ' : ''}this.forms.${FORMS_FN[u]}(${args.join(', ')})${ASYNC_FORMS_FN.has(u) ? ')' : ''}`,
          );
          continue;
        }
        throw new Unsupported(`nieznana funkcja ${t.v}`);
      }
      if (NO_PARENS_FN.has(u)) {
        out.push(`this.forms.${FORMS_FN[u]}()`);
        continue;
      }
      const pu = this.registry.programUnits.get(u);
      if (pu && pu.isFunction) {
        out.push(`(await this.${pu.method}())`);
        continue;
      }
      if (FORMS_CONST.has(u)) {
        out.push(tsStr(u));
        continue;
      }
      throw new Unsupported(`nieznany identyfikator ${t.v}`);
    }
    return out
      .join(' ')
      .replace(/\( /g, '(')
      .replace(/ \)/g, ')')
      .replace(/ ,/g, ',')
      .replace(/! /g, '!');
  }
}

/** Parsuje nagłówek program unitu: PROCEDURE x(a IN NUMBER) IS ... / FUNCTION f RETURN T IS ... */
export function parseProgramUnit(code) {
  const toks = lex(code);
  const k = toks[0];
  if (!isKw(k, 'PROCEDURE', 'FUNCTION')) return null;
  const name = toks[1]?.u;
  let i = 2;
  const params = [];
  const outParams = [];
  if (isOp(toks[i], '(')) {
    let d = 0;
    let j = i;
    for (; j < toks.length; j++) {
      if (isOp(toks[j], '(')) d++;
      if (isOp(toks[j], ')')) {
        d--;
        if (d === 0) break;
      }
    }
    for (const a of splitArgs(toks.slice(i + 1, j))) {
      params.push(a[0].v);
      if (a.some((t) => isKw(t, 'OUT'))) outParams.push(a[0].v);
    }
    i = j + 1;
  }
  const isIdx = toks.findIndex((t, idx) => idx >= i && isKw(t, 'IS', 'AS'));
  if (isIdx < 0) return null;
  const body = 'DECLARE ' + code.slice(toks[isIdx].e);
  return { name, isFunction: k.u === 'FUNCTION', params, outParams, body };
}
