// Parser plików XML Oracle Forms (format generowany przez frmf2xml) -> model pośredni (IR).
import { XMLParser } from 'fast-xml-parser';
import { bool, num, toCamel, toPascal, toKebab } from './util.js';

const ARRAY_TAGS = new Set([
  'FormModule',
  'Block',
  'Item',
  'Trigger',
  'LOV',
  'LOVColumnMapping',
  'RecordGroup',
  'RecordGroupColumn',
  'ListItemElement',
  'RadioButton',
  'Alert',
  'ProgramUnit',
  'Canvas',
  'TabPage',
  'Window',
  'ModuleParameter',
  'Relation',
  'AttachedLibrary',
  'Graphics',
  'ObjectGroup',
  'Menu',
  'MenuItem',
]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  removeNSPrefix: true,
  htmlEntities: true,
  parseAttributeValue: false,
  trimValues: false,
  isArray: (name) => ARRAY_TAGS.has(name),
});

const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const txt = (v) => (v === undefined || v === null ? undefined : String(v).replace(/\r\n/g, '\n'));

function parseTriggers(node, level, owner) {
  return arr(node.Trigger).map((t) => ({
    name: String(t.Name).toUpperCase(),
    level, // 'form' | 'block' | 'item'
    owner, // np. 'EMP' lub 'EMP.SAL'
    code: txt(t.TriggerText) ?? '',
  }));
}

const DATA_TYPES = {
  CHAR: 'string',
  VARCHAR2: 'string',
  ALPHA: 'string',
  LONG: 'string',
  RNUMBER: 'number',
  NUMBER: 'number',
  INTEGER: 'number',
  INT: 'number',
  RINT: 'number',
  MONEY: 'number',
  RMONEY: 'number',
  DATE: 'date',
  DATETIME: 'datetime',
  EDATE: 'date',
  JDATE: 'date',
  TIME: 'time',
};

function parseItem(it, block, warnings) {
  const type = String(it.ItemType ?? 'Text Item');
  const dataTypeRaw = String(it.DataType ?? 'Char').toUpperCase();
  const name = String(it.Name).toUpperCase();
  const item = {
    name,
    field: toCamel(name),
    type,
    dataType: DATA_TYPES[dataTypeRaw] ?? 'string',
    dataTypeRaw,
    column: it.ColumnName ? String(it.ColumnName).toUpperCase() : name,
    isDbItem: block.isDatabase && bool(it.DatabaseItem, true),
    primaryKey: bool(it.PrimaryKey, false),
    required: bool(it.Required, false),
    maxLength: num(it.MaximumLength, undefined),
    prompt: txt(it.Prompt) ?? txt(it.Label),
    label: txt(it.Label),
    hint: txt(it.Hint),
    tooltip: txt(it.Tooltip),
    initialValue: txt(it.InitializeValue),
    formatMask: txt(it.FormatMask),
    lowest: txt(it.LowestAllowedValue),
    highest: txt(it.HighestAllowedValue),
    caseRestriction: (txt(it.CaseRestriction) ?? 'Mixed').toLowerCase(),
    multiLine: bool(it.MultiLine, false),
    visible: bool(it.Visible, true) && !!(it.CanvasName ?? true),
    enabled: bool(it.Enabled, true),
    insertAllowed: bool(it.InsertAllowed, true),
    updateAllowed: bool(it.UpdateAllowed, true),
    queryAllowed: bool(it.QueryAllowed, true),
    canvas: txt(it.CanvasName),
    tabPage: txt(it.TabPageName),
    x: num(it.XPosition, 0),
    y: num(it.YPosition, 0),
    width: num(it.Width, 0),
    height: num(it.Height, 0),
    lov: it.LovName ? String(it.LovName).toUpperCase() : undefined,
    copyValueFrom: txt(it.CopyValueFromItem),
    calculation: txt(it.Formula),
    checkedValue: txt(it.CheckedValue) ?? 'Y',
    uncheckedValue: txt(it.UncheckedValue) ?? 'N',
    listStyle: txt(it.ListStyle),
    listElements: arr(it.ListItemElement).map((e) => ({
      label: txt(e.Name) ?? '',
      value: txt(e.Value) ?? '',
    })),
    radioButtons: arr(it.RadioButton).map((r) => ({
      name: String(r.Name),
      label: txt(r.Label) ?? String(r.Name),
      value: txt(r.RadioButtonValue) ?? String(r.Name),
    })),
    triggers: [],
  };
  item.triggers = parseTriggers(it, 'item', `${block.name}.${name}`);

  const t = type.toLowerCase();
  item.kind =
    t.includes('push button') || t === 'button'
      ? 'button'
      : t.includes('check box') || t.includes('checkbox')
        ? 'checkbox'
        : t.includes('list item') || t === 'list'
          ? 'list'
          : t.includes('radio')
            ? 'radio'
            : t.includes('display')
              ? 'display'
              : t.includes('image')
                ? 'image'
                : t.includes('chart') ||
                    t.includes('ole') ||
                    t.includes('activex') ||
                    t.includes('bean') ||
                    t.includes('vbx') ||
                    t.includes('sound')
                  ? 'unsupported'
                  : 'text';
  if (item.kind === 'unsupported' || item.kind === 'image') {
    warnings.push(
      `Element ${block.name}.${name} typu "${type}" nie ma bezpośredniego odpowiednika - wygenerowano placeholder.`,
    );
  }
  if (item.kind === 'button' || item.kind === 'display')
    item.isDbItem = item.kind === 'display' ? item.isDbItem : false;
  return item;
}

export function parseFormsXml(xmlText, sourceFile = '<input>') {
  const doc = parser.parse(xmlText);
  const root = doc.Module ?? doc;
  const fm = arr(root.FormModule)[0];
  if (!fm) throw new Error(`${sourceFile}: brak elementu <FormModule> - czy to XML z frmf2xml?`);

  const warnings = [];
  const name = String(fm.Name).toUpperCase();

  const blocks = arr(fm.Block).map((b) => {
    const bname = String(b.Name).toUpperCase();
    const table = txt(b.QueryDataSourceName) ?? txt(b.DMLDataName);
    const isDatabase = bool(b.DatabaseBlock, !!table);
    const block = {
      name: bname,
      prop: toCamel(bname),
      type: toPascal(bname) + 'Record',
      table: isDatabase ? (table ?? bname).toUpperCase() : undefined,
      isDatabase,
      recordsDisplayed: num(b.RecordsDisplayCount, 1),
      whereClause: txt(b.WhereClause),
      orderBy: txt(b.OrderByClause),
      insertAllowed: bool(b.InsertAllowed, true),
      updateAllowed: bool(b.UpdateAllowed, true),
      deleteAllowed: bool(b.DeleteAllowed, true),
      queryAllowed: bool(b.QueryAllowed, true),
      singleRecord: bool(b.SingleRecord, false),
      items: [],
      triggers: parseTriggers(b, 'block', bname),
    };
    block.items = arr(b.Item).map((it) => parseItem(it, block, warnings));
    if (block.isDatabase && !block.items.some((i) => i.primaryKey)) {
      const guess = block.items.find((i) => i.isDbItem && /(^ID$|_ID$|NO$|_PK$)/.test(i.name));
      if (guess) {
        guess.primaryKey = true;
        warnings.push(
          `Blok ${bname}: brak PrimaryKey - przyjęto ${guess.name} jako klucz (zweryfikuj).`,
        );
      } else {
        warnings.push(
          `Blok ${bname}: brak klucza głównego - UPDATE/DELETE wymagają ustalenia klucza (ROWID w Forms).`,
        );
      }
    }
    return block;
  });

  const relations = arr(fm.Block).flatMap((b) =>
    arr(b.Relation).map((r) => ({
      name: String(r.Name),
      master: String(b.Name).toUpperCase(),
      detail: String(r.DetailBlock ?? '').toUpperCase(),
      join: txt(r.JoinCondition) ?? '',
    })),
  );

  const recordGroups = arr(fm.RecordGroup).map((rg) => ({
    name: String(rg.Name).toUpperCase(),
    type: txt(rg.RecordGroupType) ?? 'Query',
    query: txt(rg.RecordGroupQuery),
    columns: arr(rg.RecordGroupColumn).map((c) => ({
      name: String(c.Name).toUpperCase(),
      dataType: txt(c.ColumnDataType),
      values: arr(c.ColumnValuesList ?? c.ColumnValue).map(String),
    })),
  }));

  const lovs = arr(fm.LOV).map((l) => ({
    name: String(l.Name).toUpperCase(),
    prop: toCamel(l.Name),
    title: txt(l.Title) ?? String(l.Name),
    recordGroup: l.RecordGroupName ? String(l.RecordGroupName).toUpperCase() : undefined,
    autoRefresh: bool(l.AutoRefresh, true),
    columns: arr(l.LOVColumnMapping).map((m) => ({
      name: String(m.Name).toUpperCase(),
      title: txt(m.Title) ?? String(m.Name),
      width: num(m.DisplayWidth, 80),
      returnItem: m.ReturnItem ? String(m.ReturnItem).toUpperCase() : undefined,
    })),
  }));

  const alerts = arr(fm.Alert).map((a) => ({
    name: String(a.Name).toUpperCase(),
    title: txt(a.Title) ?? '',
    message: txt(a.AlertMessage) ?? '',
    style: (txt(a.AlertStyle) ?? 'Note').toLowerCase(),
    buttons: [txt(a.Button1Label) ?? 'OK', txt(a.Button2Label), txt(a.Button3Label)].filter(
      (x) => x,
    ),
    defaultButton: num(String(a.DefaultAlertButton ?? '1').replace(/\D/g, ''), 1),
  }));

  const programUnits = arr(fm.ProgramUnit).map((p) => ({
    name: String(p.Name).toUpperCase(),
    type: (txt(p.ProgramUnitType) ?? 'Procedure').toLowerCase(),
    code: txt(p.ProgramUnitText) ?? '',
  }));

  const canvases = arr(fm.Canvas).map((c) => ({
    name: String(c.Name).toUpperCase(),
    type: (txt(c.CanvasType) ?? 'Content').toLowerCase(),
    window: txt(c.WindowName),
    tabPages: arr(c.TabPage).map((t) => ({
      name: String(t.Name).toUpperCase(),
      label: txt(t.Label) ?? String(t.Name),
    })),
  }));

  const windows = arr(fm.Window).map((w) => ({
    name: String(w.Name).toUpperCase(),
    title: txt(w.Title),
  }));
  const parameters = arr(fm.ModuleParameter).map((p) => ({
    name: String(p.Name).toUpperCase(),
    dataType: txt(p.ParameterDataType) ?? 'Char',
    initialValue: txt(p.ParameterInitializeValue),
  }));
  const libraries = arr(fm.AttachedLibrary).map((l) => String(l.Name ?? l.LibraryLocation));
  if (libraries.length)
    warnings.push(
      `Dołączone biblioteki PL/SQL (${libraries.join(', ')}) nie są konwertowane - wywołania z nich trzeba przenieść ręcznie.`,
    );
  if (arr(fm.Menu).length || fm.MenuModule) warnings.push('Menu formularza nie jest konwertowane.');

  const title =
    txt(fm.Title) ??
    windows.find((w) => w.title && w.name !== 'ROOT_WINDOW')?.title ??
    windows[0]?.title ??
    name;

  return {
    sourceFile,
    name,
    title,
    className: toPascal(name) + 'Form',
    fileBase: toKebab(name) + '-form',
    route: toKebab(name),
    blocks,
    relations,
    recordGroups,
    lovs,
    alerts,
    programUnits,
    canvases,
    windows,
    parameters,
    libraries,
    triggers: parseTriggers(fm, 'form', name),
    warnings,
  };
}
