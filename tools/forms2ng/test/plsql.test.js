import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { parseFormsXml } from '../src/parser.js';
import { PlsqlTranslator, parseProgramUnit } from '../src/plsql.js';

const form = parseFormsXml(
  fs.readFileSync(new URL('../samples/DEPT_EMP_fmb.xml', import.meta.url), 'utf8'),
  'DEPT_EMP_fmb.xml',
);
const tr = () =>
  new PlsqlTranslator(form, {
    namedQueries: [],
    programUnits: new Map([['CALC_BONUS', { method: 'calcBonus', isFunction: true }]]),
  });
const run = (code, opts = { id: 'T', currentBlock: 'EMP' }) => tr().translate(code, opts);

test('parser: bloki, elementy, relacje, LOV, alerty', () => {
  assert.equal(form.name, 'DEPT_EMP');
  assert.deepEqual(
    form.blocks.map((b) => b.name),
    ['CTRL', 'DEPT', 'EMP'],
  );
  const emp = form.blocks.find((b) => b.name === 'EMP');
  assert.equal(emp.table, 'EMP');
  assert.equal(emp.items.find((i) => i.name === 'JOB').kind, 'list');
  assert.equal(emp.items.find((i) => i.name === 'JOB').listElements.length, 5);
  assert.equal(emp.items.find((i) => i.name === 'SEX').radioButtons.length, 2);
  assert.ok(emp.items.find((i) => i.name === 'EMPNO').primaryKey);
  assert.equal(form.relations[0].detail, 'EMP');
  assert.equal(form.lovs[0].columns[0].returnItem, 'EMP.MGR');
  assert.equal(form.alerts[0].defaultButton, 2);
  assert.match(form.triggers[0].code, /\n/, 'znaki nowej linii (&#10;) są dekodowane');
});

test('przypisania, bindy, funkcje SQL, konkatenacja', () => {
  const r = run(":EMP.ENAME := UPPER(:ENAME) || '-' || NVL(:GLOBAL.X, 'it''s');");
  assert.equal(r.status, 'full');
  assert.equal(
    r.ts,
    "this.emp.set('ename', P.upper(this.emp.get('ename')) + '-' + P.nvl(this.forms.global('X'), 'it\\'s'));",
  );
});

test('IF / ELSIF / ELSE, IS NULL, <>, NOT, IN, BETWEEN, LIKE', () => {
  const r = run(`IF :SAL IS NULL OR :JOB <> 'X' THEN NULL;
    ELSIF :JOB NOT IN ('A','B') AND :SAL BETWEEN 1 AND 10 THEN MESSAGE('a');
    ELSIF :ENAME LIKE 'K%' THEN RAISE FORM_TRIGGER_FAILURE;
    ELSIF NOT FORM_SUCCESS THEN GO_ITEM('EMP.SAL');
    ELSE CLEAR_BLOCK(NO_VALIDATE); END IF;`);
  assert.equal(r.status, 'full', r.todos.join());
  assert.match(
    r.ts,
    /if \(this\.emp\.get\('sal'\) == null \|\| this\.emp\.get\('job'\) != 'X'\) \{/,
  );
  assert.match(
    r.ts,
    /\} else if \(!P\.inList\(this\.emp\.get\('job'\), \['A', 'B'\]\) && P\.between\(this\.emp\.get\('sal'\), 1, 10\)\) \{/,
  );
  assert.match(r.ts, /P\.like\(this\.emp\.get\('ename'\), 'K%'\)/);
  assert.match(r.ts, /else if \(!this\.forms\.formSuccess\(\)\)/);
  assert.match(r.ts, /await this\.forms\.goItem\('EMP\.SAL'\);/);
  assert.match(r.ts, /this\.forms\.clearBlock\('NO_VALIDATE'\);/);
});

test('SELECT INTO -> nazwane zapytanie z bindami (bez SQL w przeglądarce)', () => {
  const t = tr();
  const r = t.translate(
    'DECLARE v NUMBER; BEGIN SELECT COUNT(*) INTO v FROM emp WHERE deptno = :DEPT.DEPTNO AND sal > v; :EMP.SAL := v; END;',
    { id: 'X' },
  );
  assert.equal(r.status, 'full');
  assert.match(
    r.ts,
    /const r1 = await this\.forms\.queryOne\('X_Q1', \{ DEPT_DEPTNO: this\.dept\.get\('deptno'\), V: v \}\);/,
  );
  assert.match(r.ts, /v = r1\[0\];/);
  assert.equal(
    r.queries[0].sql,
    'SELECT COUNT(*) FROM emp WHERE deptno = :DEPT_DEPTNO AND sal > :V',
  );
});

test('EXCEPTION -> try/catch, WHEN OTHERS', () => {
  const r = run(
    `BEGIN SELECT 1 INTO :EMP.SAL FROM dual; EXCEPTION WHEN NO_DATA_FOUND THEN NULL; WHEN OTHERS THEN MESSAGE(SQLERRM); END;`,
  );
  assert.match(r.ts, /^try \{/);
  assert.match(r.ts, /\} catch \(e\) \{\n {2}if \(isPlsqlError\(e, 'NO_DATA_FOUND'\)\) \{/);
  assert.equal(r.status, 'partial', 'SQLERRM nieznany -> TODO');
});

test('pętle: FOR zakres, kursor, WHILE, EXIT WHEN', () => {
  const r = run(`DECLARE i NUMBER := 0; CURSOR c IS SELECT ename FROM emp; BEGIN
    FOR k IN 1..3 LOOP i := i + k; END LOOP;
    FOR r IN c LOOP MESSAGE(r.ename); END LOOP;
    WHILE i > 0 LOOP i := i - 1; EXIT WHEN i = 2; END LOOP; END;`);
  assert.equal(r.status, 'full', r.todos.join());
  assert.match(r.ts, /for \(let k = 1; k <= 3; k\+\+\) \{/);
  assert.match(
    r.ts,
    /for \(const r of await this\.forms\.query\('T_Q1', \{\}\)\) \{\n\s+this\.forms\.message\(r\['ENAME'\]\);/,
  );
  assert.match(r.ts, /if \(i == 2\) break;/);
});

test('funkcja program unit w wyrażeniu jest wywoływana z await', () => {
  const r = run(':EMP.BONUS := calc_bonus(:EMP.SAL, :EMP.JOB);');
  assert.equal(
    r.ts,
    "this.emp.set('bonus', (await this.calcBonus(this.emp.get('sal'), this.emp.get('job'))));",
  );
});

test('nieznana instrukcja -> TODO (partial), niezbalansowana struktura -> fallback (none)', () => {
  const p = run("pkg.do_it(1); MESSAGE('ok');");
  assert.equal(p.status, 'partial');
  assert.match(p.ts, /TODO\(forms2ng\) wywołanie pakietu PKG\.DO_IT/);
  assert.match(p.ts, /this\.forms\.message\('ok'\);/);
  const n = run("CASE :JOB WHEN 'A' THEN NULL; END CASE;");
  assert.equal(n.status, 'none');
  assert.match(n.ts, /notImplemented/);
});

test('nagłówek program unitu', () => {
  const pu = parseProgramUnit(
    'FUNCTION f(a IN NUMBER, b OUT VARCHAR2) RETURN NUMBER IS x NUMBER; BEGIN RETURN a; END;',
  );
  assert.equal(pu.name, 'F');
  assert.equal(pu.isFunction, true);
  assert.deepEqual(pu.params, ['a', 'b']);
  assert.deepEqual(pu.outParams, ['b']);
  assert.match(pu.body, /^DECLARE {2}x NUMBER;/);
});
