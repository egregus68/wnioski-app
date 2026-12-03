// Generatory dokumentów: kontrakt backendu (Markdown) i raport migracji.

const STATUS = {
  full: '✅ auto',
  partial: '🟡 częściowo',
  none: '🔴 ręcznie',
  runtime: '⚙️ runtime',
};

export function contractMarkdown(contracts) {
  const out = [];
  out.push('# Kontrakt backendu dla formularzy zmigrowanych przez forms2ng\n');
  out.push(`Frontend nigdy nie wysyła SQL. Backend (np. Spring Boot / .NET / Node) implementuje poniższe endpointy,
korzystając z tabel, zapytań i bindów zebranych z formularzy. Maszynowo czytelna wersja: \`*.contract.json\`.

| Metoda | Ścieżka | Body | Odpowiedź |
|---|---|---|---|
| POST | \`/api/forms/{FORM}/blocks/{BLOCK}/query\` | \`{ criteria: {KOLUMNA: wartość}, maxRows }\` | \`[{KOLUMNA: wartość, ...}]\` |
| POST | \`/api/forms/{FORM}/commit\` | \`{ blocks: { BLOCK: { inserts: [row], updates: [{key, values}], deletes: [{key}] } } }\` | \`{ blocks: { BLOCK: { inserted: [row] } } }\` |
| POST | \`/api/forms/{FORM}/lovs/{LOV}\` | \`{ filter, binds }\` | \`{ columns: [..], rows: [[..]] }\` |
| POST | \`/api/forms/{FORM}/queries/{ID}\` | \`{ binds: {NAZWA: wartość} }\` | \`{ columns: [..], rows: [[..]] }\` |

**Zasady:**
- \`criteria\` to wartości z trybu Enter Query (QBE). Wartość z \`%\` lub \`_\` → \`LIKE\`; prefiks \`>\`, \`<\`, \`>=\`, \`<=\`, \`<>\` → porównanie; inaczej \`=\`.
  Kolumny w \`criteria\` **muszą** być weryfikowane z listą kolumn bloku (whitelist), wartości zawsze jako bind variables.
- \`commit\` wykonuj w jednej transakcji (jak COMMIT_FORM). Kolejność: DELETE (detale → master), INSERT (master → detale), UPDATE.
  W \`inserted\` zwróć wiersze z wartościami nadanymi przez bazę (sekwencje, triggery, DEFAULT).
- Blokowanie optymistyczne: Forms domyślnie robi \`SELECT ... FOR UPDATE NOWAIT\` przy edycji - rozważ kolumnę wersji/ORA_ROWSCN.
- \`queries/{ID}\` – \`kind\`: \`one\` = SELECT INTO (0 wierszy → HTTP 404 z \`{code:"NO_DATA_FOUND"}\`, >1 → 409 \`TOO_MANY_ROWS\`),
  \`rows\` = pętla kursora, \`exec\` = DML. Każde wywołanie to osobna transakcja po stronie serwera – jeśli trigger wykonuje
  kilka DML, które muszą być atomowe (np. pętla UPDATE + COMMIT), zaimplementuj je w backendzie jako jedną operację.
- Błędy: zwróć HTTP 4xx/5xx z \`{ "message": "..." }\` – trafi do paska komunikatów lub triggera ON-ERROR.
`);
  for (const c of contracts) {
    out.push(`\n## Formularz ${c.form} – ${c.title}\n`);
    if (c.blocks.length) {
      out.push('### Bloki bazodanowe\n');
      for (const b of c.blocks) {
        out.push(`#### ${b.name} → \`${b.table}\`\n`);
        out.push(
          `- Klucz główny: ${b.primaryKey.length ? b.primaryKey.map((k) => `\`${k}\``).join(', ') : '**brak – ustal (Forms używa ROWID)**'}`,
        );
        if (b.where) out.push(`- Domyślny WHERE: \`${b.where.replace(/\n/g, ' ')}\``);
        if (b.orderBy) out.push(`- ORDER BY: \`${b.orderBy.replace(/\n/g, ' ')}\``);
        out.push(
          `- Operacje: ${[b.insertAllowed && 'INSERT', b.updateAllowed && 'UPDATE', b.deleteAllowed && 'DELETE'].filter(Boolean).join(', ') || 'tylko odczyt'}\n`,
        );
        out.push('| Kolumna | Element | Typ | Maks. dł. | Wymagane | Query | Insert | Update |');
        out.push('|---|---|---|---|---|---|---|---|');
        for (const col of b.columns)
          out.push(
            `| ${col.column} | ${col.item} | ${col.type} | ${col.maxLength ?? ''} | ${col.required ? 'tak' : ''} | ${col.queryable ? '✓' : ''} | ${col.insertable ? '✓' : ''} | ${col.updatable ? '✓' : ''} |`,
          );
        out.push('');
      }
    }
    if (c.lovs.length) {
      out.push('### Listy wartości (LOV)\n');
      for (const l of c.lovs) {
        out.push(
          `#### ${l.name} (record group ${l.recordGroup ?? '–'})\nKolumny: ${l.columns.join(', ')}\n`,
        );
        if (l.sql) out.push('```sql\n' + l.sql.trim() + '\n```\n');
        else if (l.staticValues)
          out.push('Wartości statyczne: ' + JSON.stringify(l.staticValues) + '\n');
        out.push(
          "Filtr `filter` stosuj jako `UPPER(pierwsza_kolumna_wyświetlana) LIKE UPPER(:filter || '%')`.\n",
        );
      }
    }
    if (c.namedQueries.length) {
      out.push('### Nazwane zapytania (SQL wyjęty z triggerów)\n');
      for (const q of c.namedQueries) {
        out.push(
          `#### \`${q.id}\` – ${q.kind} (z ${q.origin})\nBindy: ${q.binds.length ? q.binds.map((b) => `\`:${b}\``).join(', ') : 'brak'}\n`,
        );
        out.push('```sql\n' + q.sql + '\n```\n');
      }
    }
    if (c.recordGroups.length) {
      out.push('### Pozostałe record groups\n');
      for (const r of c.recordGroups)
        out.push(
          `- **${r.name}**${r.sql ? ':\n```sql\n' + r.sql.trim() + '\n```' : ' (statyczna)'}`,
        );
    }
  }
  return out.join('\n') + '\n';
}

export function reportMarkdown(results, generatedAt) {
  const out = [];
  out.push(
    `# Raport migracji Oracle Forms → Angular 22\n\nWygenerowano: ${generatedAt} przez forms2ng.\n`,
  );
  out.push(
    '| Formularz | Bloki | Elementy | Triggery | ✅ auto | 🟡 częściowo | 🔴 ręcznie | Program units | Zapytania SQL → backend | Ostrzeżenia |',
  );
  out.push('|---|---|---|---|---|---|---|---|---|---|');
  let tot = { full: 0, partial: 0, none: 0, all: 0 };
  for (const r of results) {
    const t = r.stats.triggers.filter((x) => x.status !== 'runtime');
    const c = (s) => t.filter((x) => x.status === s).length;
    tot.full += c('full');
    tot.partial += c('partial');
    tot.none += c('none');
    tot.all += t.length;
    out.push(
      `| ${r.form.name} | ${r.form.blocks.length} | ${r.form.blocks.reduce((a, b) => a + b.items.length, 0)} | ${t.length} | ${c('full')} | ${c('partial')} | ${c('none')} | ${r.stats.programUnits.length} | ${r.stats.namedQueries} | ${r.form.warnings.length} |`,
    );
  }
  const pct = tot.all ? Math.round(((tot.full + tot.partial * 0.5) / tot.all) * 100) : 100;
  out.push(
    `\n**Szacowany stopień automatyzacji logiki triggerów: ~${pct}%** (pełne = 1, częściowe = ½).\n`,
  );
  out.push(
    `> Każdy wygenerowany trigger zawiera oryginalny PL/SQL w komentarzu nad metodą. Wyszukaj \`TODO(forms2ng)\` w kodzie, aby znaleźć miejsca do ręcznej pracy.\n`,
  );

  for (const r of results) {
    out.push(`\n---\n\n## ${r.form.name} – ${r.form.title}\n`);
    out.push(
      `Źródło: \`${r.form.sourceFile}\` → \`${r.outDir}\` (trasa \`/forms/${r.form.route}\`)\n`,
    );
    if (r.form.warnings.length) {
      out.push('### Ostrzeżenia\n');
      for (const w of r.form.warnings) out.push(`- ${w}`);
      out.push('');
    }
    if (r.stats.relations.length) {
      out.push('### Relacje master-detail\n');
      for (const rel of r.stats.relations)
        out.push(
          `- ${rel.master} → ${rel.detail} (${rel.join.map(([a, b]) => `${a} = ${b}`).join(', ')})`,
        );
      out.push('');
    }
    out.push('### Triggery\n');
    out.push('| Poziom | Właściciel | Trigger | Status | Metoda | Uwagi |');
    out.push('|---|---|---|---|---|---|');
    for (const t of r.stats.triggers)
      out.push(
        `| ${t.level} | ${t.owner} | ${t.name} | ${STATUS[t.status]} | ${t.method ? `\`${t.method}()\`` : '–'} | ${[t.note, ...t.todos].filter(Boolean).map(esc).join('<br>')} |`,
      );
    if (r.stats.programUnits.length) {
      out.push('\n### Program units\n');
      out.push('| Nazwa | Typ | Status | Metoda | Uwagi |');
      out.push('|---|---|---|---|---|');
      for (const p of r.stats.programUnits)
        out.push(
          `| ${p.name} | ${p.type} | ${STATUS[p.status]} | ${p.method ? `\`${p.method}()\`` : '–'} | ${p.todos.map(esc).join('<br>')} |`,
        );
    }
  }
  out.push(`\n---\n\n## Lista kontrolna po konwersji\n
- [ ] Zaimplementuj backend wg \`BACKEND-CONTRACT.md\` (lub wygeneruj go z \`*.contract.json\`).
- [ ] Przejrzyj wszystkie \`TODO(forms2ng)\` – zwłaszcza triggery 🔴 i program units z pakietów/bibliotek PL/SQL.
- [ ] Zweryfikuj klucze główne bloków (Forms domyślnie używa ROWID).
- [ ] Sprawdź maski formatu (FormatMask) – są pokazywane jako placeholder, nie są wymuszane.
- [ ] Przenieś logikę zależną od okien/canvasów stacked (SHOW_VIEW/HIDE_VIEW) na komponenty/dialogi Angulara.
- [ ] Uzupełnij uprawnienia (role bazodanowe → guardy tras i autoryzacja w API).
- [ ] Testy E2E (Playwright) dla kluczowych scenariuszy: zapytanie, wstawienie, aktualizacja, usunięcie, LOV, walidacje.
`);
  return out.join('\n') + '\n';
}

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
