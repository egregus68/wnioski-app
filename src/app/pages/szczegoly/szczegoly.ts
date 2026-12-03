import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  PRIORYTETY,
  PRZEJSCIA,
  STATUSY,
  StatusWniosku,
  TYPY_WNIOSKOW,
} from '../../models/wniosek';
import { WnioskiService } from '../../services/wnioski.service';

@Component({
  selector: 'app-szczegoly',
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './szczegoly.html',
})
export class Szczegoly {
  readonly id = input.required<string>();

  private readonly service = inject(WnioskiService);
  private readonly router = inject(Router);

  protected readonly typy = TYPY_WNIOSKOW;
  protected readonly statusy = STATUSY;
  protected readonly priorytety = PRIORYTETY;

  protected readonly wniosek = computed(() => this.service.wnioski().find((w) => w.id === this.id()));
  protected readonly mozliweStatusy = computed(() => {
    const w = this.wniosek();
    return w ? PRZEJSCIA[w.status].filter((s) => s !== 'zlozony') : [];
  });
  protected readonly komentarz = signal('');

  protected zmienStatus(status: StatusWniosku): void {
    const komentarz = this.komentarz().trim() || `Zmiana statusu na: ${STATUSY[status]}`;
    this.service.zmienStatus(this.id(), status, komentarz);
    this.komentarz.set('');
  }

  protected usun(): void {
    if (confirm('Czy na pewno usunąć ten wniosek?')) {
      this.service.usun(this.id());
      this.router.navigate(['/wnioski']);
    }
  }

  protected drukuj(): void {
    window.print();
  }
}
