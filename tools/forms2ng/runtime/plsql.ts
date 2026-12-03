// forms2ng runtime: odpowiedniki funkcji SQL/PL/SQL oraz wyjątków używane przez przetłumaczony kod.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** Odpowiednik RAISE FORM_TRIGGER_FAILURE. */
export class FormTriggerFailure extends Error {
  constructor(message = 'FORM_TRIGGER_FAILURE') {
    super(message);
    this.name = 'FormTriggerFailure';
  }
}

/** Nazwany wyjątek PL/SQL (NO_DATA_FOUND, TOO_MANY_ROWS, ...). */
export class PlsqlError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'PlsqlError';
  }
}

export function isPlsqlError(e: unknown, code: string): boolean {
  if (code === 'FORM_TRIGGER_FAILURE') return e instanceof FormTriggerFailure;
  return e instanceof PlsqlError && e.code === code;
}

const isNull = (v: any) => v === null || v === undefined || v === '';

/** Daty w runtime są reprezentowane jako lokalne łańcuchy ISO (YYYY-MM-DD lub YYYY-MM-DDTHH:MM:SS),
 *  dzięki czemu porównania <, >, = działają tak jak dla dat w PL/SQL. */
export function isoDate(d: Date, withTime = true): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return withTime ? `${date}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` : date;
}
const toDate = (v: any) => (v instanceof Date ? v : new Date(v));

const PFN = {
  sysdate: () => isoDate(new Date()),
  inList: (v: any, list: any[]) => !isNull(v) && list.some((x) => x == v),
  between: (v: any, a: any, b: any) => !isNull(v) && v >= a && v <= b,
  like: (v: any, pattern: any, escape?: string) => {
    if (isNull(v) || isNull(pattern)) return false;
    let re = '';
    const p = String(pattern);
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (escape && c === escape && i + 1 < p.length) {
        re += escapeRe(p[++i]);
        continue;
      }
      re += c === '%' ? '.*' : c === '_' ? '.' : escapeRe(c);
    }
    return new RegExp(`^${re}$`, 's').test(String(v));
  },
  nvl: (a: any, b: any) => (isNull(a) ? b : a),
  nvl2: (a: any, b: any, c: any) => (isNull(a) ? c : b),
  coalesce: (...a: any[]) => a.find((x) => !isNull(x)) ?? null,
  decode: (v: any, ...pairs: any[]) => {
    for (let i = 0; i + 1 < pairs.length; i += 2)
      if (v == pairs[i] || (isNull(v) && isNull(pairs[i]))) return pairs[i + 1];
    return pairs.length % 2 ? pairs[pairs.length - 1] : null;
  },
  upper: (s: any) => (isNull(s) ? null : String(s).toUpperCase()),
  lower: (s: any) => (isNull(s) ? null : String(s).toLowerCase()),
  initcap: (s: any) =>
    isNull(s)
      ? null
      : String(s)
          .toLowerCase()
          .replace(/(^|[^a-z0-9])([a-z])/g, (_m, p, c) => p + c.toUpperCase()),
  trim: (s: any) => (isNull(s) ? null : String(s).trim()),
  ltrim: (s: any, set = ' ') =>
    isNull(s) ? null : String(s).replace(new RegExp(`^[${escapeRe(set)}]+`), ''),
  rtrim: (s: any, set = ' ') =>
    isNull(s) ? null : String(s).replace(new RegExp(`[${escapeRe(set)}]+$`), ''),
  length: (s: any) => (isNull(s) ? null : String(s).length),
  substr: (s: any, start: number, len?: number) => {
    if (isNull(s)) return null;
    const str = String(s);
    const from = start > 0 ? start - 1 : start < 0 ? str.length + start : 0;
    return len === undefined ? str.substring(from) : str.substring(from, from + len);
  },
  instr: (s: any, sub: any) => (isNull(s) ? null : String(s).indexOf(String(sub)) + 1),
  replace: (s: any, a: any, b: any = '') =>
    isNull(s)
      ? null
      : String(s)
          .split(String(a))
          .join(String(b ?? '')),
  lpad: (s: any, n: number, c = ' ') =>
    isNull(s) ? null : String(s).padStart(n, c).substring(0, n),
  rpad: (s: any, n: number, c = ' ') => (isNull(s) ? null : String(s).padEnd(n, c).substring(0, n)),
  concat: (a: any, b: any) => `${a ?? ''}${b ?? ''}`,
  chr: (n: number) => String.fromCharCode(n),
  ascii: (s: any) => String(s).charCodeAt(0),
  to_number: (s: any) => {
    if (isNull(s)) return null;
    const n = Number(String(s).replace(',', '.'));
    if (Number.isNaN(n)) throw new PlsqlError('INVALID_NUMBER', `ORA-01722: invalid number (${s})`);
    return n;
  },
  to_char: (v: any, fmt?: string) => {
    if (isNull(v)) return null;
    if (
      v instanceof Date ||
      (fmt && /YY|MM|DD|HH|MI|SS/i.test(fmt) && !Number.isNaN(Date.parse(v)))
    )
      return formatDate(toDate(v), fmt ?? 'YYYY-MM-DD');
    if (typeof v === 'number' && fmt) {
      const dec = (fmt.split(/[.D]/)[1] ?? '').length;
      return v.toFixed(dec);
    }
    return String(v);
  },
  to_date: (s: any, fmt?: string) => (isNull(s) ? null : isoDate(parseDate(String(s), fmt))),
  round: (n: any, d = 0) => (isNull(n) ? null : Math.round(Number(n) * 10 ** d) / 10 ** d),
  trunc: (n: any, d: any = 0) => {
    if (isNull(n)) return null;
    if (n instanceof Date || (typeof n === 'string' && /^\d{4}-\d{2}-\d{2}/.test(n)))
      return isoDate(toDate(n), false);
    const f = 10 ** Number(d);
    return Math.trunc(Number(n) * f) / f;
  },
  abs: (n: any) => (isNull(n) ? null : Math.abs(n)),
  mod: (a: any, b: any) => (isNull(a) || isNull(b) ? null : b == 0 ? a : a % b),
  floor: (n: any) => (isNull(n) ? null : Math.floor(n)),
  ceil: (n: any) => (isNull(n) ? null : Math.ceil(n)),
  sign: (n: any) => (isNull(n) ? null : Math.sign(n)),
  power: (a: any, b: any) => Math.pow(a, b),
  sqrt: (a: any) => Math.sqrt(a),
  greatest: (...a: any[]) => (a.some(isNull) ? null : a.reduce((x, y) => (y > x ? y : x))),
  least: (...a: any[]) => (a.some(isNull) ? null : a.reduce((x, y) => (y < x ? y : x))),
  add_months: (d: any, n: number) => {
    if (isNull(d)) return null;
    const x = toDate(d);
    x.setMonth(x.getMonth() + n);
    return isoDate(x, false);
  },
  months_between: (a: any, b: any) => {
    const x = new Date(a);
    const y = new Date(b);
    return (
      (x.getFullYear() - y.getFullYear()) * 12 +
      (x.getMonth() - y.getMonth()) +
      (x.getDate() - y.getDate()) / 31
    );
  },
  last_day: (d: any) => {
    const x = toDate(d);
    return isoDate(new Date(x.getFullYear(), x.getMonth() + 1, 0), false);
  },
};

/** Funkcje SQL/PL/SQL - celowo luźno typowane (semantyka NULL jak w Oracle). */
export const P = PFN as { [K in keyof typeof PFN]: (...args: any[]) => any };

function parseDate(s: string, fmt?: string): Date {
  if (!fmt || /^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(s);
  const parts = s
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number);
  const order = fmt
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
  const v: Record<string, number> = {};
  order.forEach((k, i) => (v[k] = parts[i]));
  const y = v['YYYY'] ?? v['RRRR'] ?? (v['YY'] ?? v['RR'] ?? 0) + 2000;
  return new Date(
    y,
    (v['MM'] ?? 1) - 1,
    v['DD'] ?? 1,
    v['HH24'] ?? v['HH'] ?? 0,
    v['MI'] ?? 0,
    v['SS'] ?? 0,
  );
}

function escapeRe(s: string) {
  return s.replace(/[\\^$.*+?()[\]{}|-]/g, '\\$&');
}

export function formatDate(d: Date, fmt: string): string {
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return fmt
    .replace(/YYYY|RRRR/gi, String(d.getFullYear()))
    .replace(/YY|RR/gi, p(d.getFullYear() % 100))
    .replace(/HH24/gi, p(d.getHours()))
    .replace(/MI/gi, p(d.getMinutes()))
    .replace(/SS/gi, p(d.getSeconds()))
    .replace(/MM/gi, p(d.getMonth() + 1))
    .replace(/DD/gi, p(d.getDate()));
}
