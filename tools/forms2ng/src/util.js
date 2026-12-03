// Wspólne funkcje pomocnicze: nazewnictwo, escapowanie, flagi.

export const toCamel = (s) => {
  const parts = String(s)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const out = parts.map((p, i) => (i === 0 ? p : p[0].toUpperCase() + p.slice(1))).join('');
  return /^[0-9]/.test(out) ? '_' + out : out || '_';
};
export const toPascal = (s) => {
  const c = toCamel(s).replace(/^_/, '');
  return c[0].toUpperCase() + c.slice(1);
};
export const toKebab = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'x';

export const bool = (v, dflt) => {
  if (v === undefined || v === null || v === '') return dflt;
  return String(v).toLowerCase() === 'true' || String(v).toLowerCase() === 'yes';
};
export const num = (v, dflt) => {
  const n = Number(v);
  return v === undefined || v === '' || Number.isNaN(n) ? dflt : n;
};

/** Literał stringa TS w pojedynczych apostrofach. */
export const tsStr = (s) =>
  "'" +
  String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, '\\n') +
  "'";

/** Escapowanie tekstu do szablonu HTML Angulara (również { } i @, które są specjalne w szablonach). */
export const htmlText = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;')
    .replace(/@/g, '&#64;');
export const htmlAttr = (s) => htmlText(s).replace(/"/g, '&quot;');

/** Zamienia kod na bezpieczny komentarz blokowy. */
export const blockComment = (code, indent = '') =>
  String(code ?? '')
    .replace(/\*\//g, '* /')
    .split('\n')
    .map((l) => `${indent} * ${l}`.trimEnd())
    .join('\n');

export const indentLines = (code, indent) =>
  code
    .split('\n')
    .map((l) => (l.trim() ? indent + l : ''))
    .join('\n');
