import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  PRIORYTETY,
  PRZEJSCIA,
  STATUSY,
  StatusWniosku,
  TYPY_WNIOSKOW,
} from '../../models/wniosek';
import { AuthService } from '../../auth/auth.service';
import { BladApi, WnioskiService } from '../../services/wnioski.service';

@Component({
  selector: 'app-szczegoly',
  imports: [RouterLink, DatePipe, DecimalPipe],
  templateUrl: './szczegoly.html',
})
export class Szczegoly implements OnInit {
  readonly id = input.required<string>();

  private readonly service = inject(WnioskiService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  protected readonly typy = TYPY_WNIOSKOW;
  protected readonly statusy = STATUSY;
  protected readonly priorytety = PRIORYTETY;

  protected readonly wniosek = computed(() => this.service.wnioski().find((w) => w.id === this.id()));
  protected readonly ladowanie = signal(true);
  protected readonly zapisywanie = signal(false);
  protected readonly blad = signal<BladApi | null>(null);
  /** Autor może edytować, składać i usuwać swoje szkice. */
  protected readonly mojWniosek = computed(() => this.wniosek()?.autor.login === this.auth.uzytkownik()?.login);
  /** Rozpatrujący/administrator rozpatruje cudze wnioski (nie własne). */
  protected readonly mogeRozpatrywac = computed(() => this.auth.rozpatruje() && !this.mojWniosek());
  protected readonly mozliweStatusy = computed(() => {
    const w = this.wniosek();
    return w && this.mogeRozpatrywac() ? PRZEJSCIA[w.status].filter((s) => s !== 'zlozony') : [];
  });
  protected readonly komentarz = signal('');

  async ngOnInit(): Promise<void> {
    try {
      await this.service.pobierz(this.id());
    } catch (e) {
      this.blad.set(e as BladApi);
    } finally {
      this.ladowanie.set(false);
    }
  }

  protected async zmienStatus(status: StatusWniosku): Promise<void> {
    const komentarz = this.komentarz().trim() || `Zmiana statusu na: ${STATUSY[status]}`;
    await this.wykonaj(async () => {
      await this.service.zmienStatus(this.id(), status, komentarz);
      this.komentarz.set('');
    });
  }

  protected async usun(): Promise<void> {
    if (!confirm('Czy na pewno usunąć ten wniosek?')) return;
    await this.wykonaj(async () => {
      await this.service.usun(this.id());
      this.router.navigate(['/wnioski']);
    });
  }

  private async wykonaj(akcja: () => Promise<void>): Promise<void> {
    this.zapisywanie.set(true);
    this.blad.set(null);
    try {
      await akcja();
    } catch (e) {
      this.blad.set(e as BladApi);
    } finally {
      this.zapisywanie.set(false);
    }
  }

  protected drukuj(): void {
    window.print();
  }
}
