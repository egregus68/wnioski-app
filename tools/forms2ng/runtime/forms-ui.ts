// forms2ng runtime: pasek narzędzi (odpowiednik paska Forms / klawiszy funkcyjnych), dialogi alertów i LOV, pasek komunikatów.
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { FormsContext } from './forms-context';

@Component({
  selector: 'fx-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fx-toolbar',
    role: 'toolbar',
    '(window:keydown)': 'onKey($event)',
  },
  template: `
    <button type="button" (click)="key('KEY-ENTQRY')" title="Wprowadź zapytanie (F11)">
      Wprowadź zapytanie
    </button>
    <button type="button" (click)="key('KEY-EXEQRY')" title="Wykonaj zapytanie (Ctrl+F11)">
      Wykonaj zapytanie
    </button>
    <span class="fx-sep"></span>
    <button type="button" (click)="key('KEY-PRVREC')" title="Poprzedni rekord (Shift+↑)">◀</button>
    <button type="button" (click)="key('KEY-NXTREC')" title="Następny rekord (Shift+↓)">▶</button>
    <span class="fx-sep"></span>
    <button type="button" (click)="key('KEY-CREREC')" title="Nowy rekord (F6)">Nowy</button>
    <button type="button" (click)="key('KEY-DELREC')" title="Usuń rekord (Shift+F6)">Usuń</button>
    <button type="button" (click)="key('KEY-LISTVAL')" title="Lista wartości (F9)">LOV</button>
    <span class="fx-sep"></span>
    <button type="button" class="fx-primary" (click)="key('KEY-COMMIT')" title="Zapisz (F10)">
      Zapisz
    </button>
    <button type="button" (click)="key('KEY-CLRFRM')" title="Wyczyść formularz (Shift+F7)">
      Wyczyść
    </button>
    <button type="button" (click)="key('KEY-EXIT')" title="Wyjście (Ctrl+Q)">Zamknij</button>
    <span class="fx-mode"
      >{{ ctx.mode() }}
      @if (ctx.busy()) {
        · ⏳
      }
    </span>
  `,
})
export class FxToolbar {
  protected readonly ctx = inject(FormsContext);

  key(k: string) {
    void this.ctx.doKey(k);
  }

  onKey(e: KeyboardEvent) {
    const map: Record<string, string> = {
      F11: e.ctrlKey ? 'KEY-EXEQRY' : 'KEY-ENTQRY',
      F10: 'KEY-COMMIT',
      F9: 'KEY-LISTVAL',
      F6: e.shiftKey ? 'KEY-DELREC' : 'KEY-CREREC',
      F7: e.shiftKey ? 'KEY-CLRFRM' : '',
      ArrowDown: e.shiftKey ? 'KEY-NXTREC' : '',
      ArrowUp: e.shiftKey ? 'KEY-PRVREC' : '',
      q: e.ctrlKey ? 'KEY-EXIT' : '',
    };
    const k = map[e.key];
    if (k && !this.ctx.dialog()) {
      e.preventDefault();
      this.key(k);
    }
  }
}

@Component({
  selector: 'fx-dialogs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ctx.lastMessage(); as m) {
      <div class="fx-message" [class]="'fx-message fx-' + m.level" role="status" aria-live="polite">
        {{ m.text }}
      </div>
    }
    @let d = ctx.dialog();
    @if (d?.kind === 'alert' && alert(); as a) {
      <div class="fx-backdrop">
        <div class="fx-dialog" role="alertdialog" [attr.aria-label]="a.def.title">
          <h3>{{ a.def.title }}</h3>
          <p [class]="'fx-alert-' + a.def.style">{{ a.def.message }}</p>
          <footer>
            @for (b of a.def.buttons; track $index) {
              <button
                type="button"
                [class.fx-primary]="$index + 1 === a.def.defaultButton"
                (click)="a.resolve($index + 1)"
              >
                {{ b }}
              </button>
            }
          </footer>
        </div>
      </div>
    }
    @if (lov(); as l) {
      <div class="fx-backdrop" (keydown.escape)="l.resolve(false)">
        <div class="fx-dialog fx-lov" role="dialog" [attr.aria-label]="l.def.title">
          <h3>{{ l.def.title }}</h3>
          <input
            #q
            type="search"
            placeholder="Szukaj (%)…"
            [value]="l.filter"
            (keydown.enter)="ctx.lovSearch(q.value)"
            autofocus
          />
          <button type="button" (click)="ctx.lovSearch(q.value)">Szukaj</button>
          <div class="fx-lov-table">
            @if (l.loading) {
              <p>Ładowanie…</p>
            } @else {
              <table>
                <thead>
                  <tr>
                    @for (c of l.def.columns; track c.name) {
                      <th [style.min-width.px]="c.width">{{ c.title }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of l.result?.rows ?? []; track $index) {
                    <tr
                      tabindex="0"
                      (click)="ctx.lovSelect(row)"
                      (keydown.enter)="ctx.lovSelect(row)"
                    >
                      @for (c of l.def.columns; track c.name) {
                        <td>{{ cell(row, c.name) }}</td>
                      }
                    </tr>
                  } @empty {
                    <tr>
                      <td [attr.colspan]="l.def.columns.length">Brak wyników</td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>
          <footer><button type="button" (click)="l.resolve(false)">Anuluj</button></footer>
        </div>
      </div>
    }
  `,
})
export class FxDialogs {
  protected readonly ctx = inject(FormsContext);
  protected readonly alert = computed(() => {
    const d = this.ctx.dialog();
    return d?.kind === 'alert' ? d : null;
  });
  protected readonly lov = computed(() => {
    const d = this.ctx.dialog();
    return d?.kind === 'lov' ? d : null;
  });

  cell(row: unknown[], col: string) {
    const d = this.lov();
    const i = d?.result?.columns.findIndex((c) => c.toUpperCase() === col) ?? -1;
    return i >= 0 ? row[i] : '';
  }
}

/** Nagłówek bloku: nazwa, licznik rekordów, status. */
@Component({
  selector: 'fx-block-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="fx-status"
    >Rekord {{ index() + 1 }}/{{ count() }} · {{ status() }}</span
  >`,
})
export class FxBlockStatus {
  readonly index = input.required<number>();
  readonly count = input.required<number>();
  readonly status = input.required<string>();
}
