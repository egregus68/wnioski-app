import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './auth/auth.service';
import { ROLE } from './auth/uzytkownik';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="topbar no-print">
      <a class="logo" routerLink="/wnioski">📄 e-Wnioski</a>
      @if (auth.uzytkownik(); as u) {
        <nav>
          <a routerLink="/wnioski" routerLinkActive="aktywny" [routerLinkActiveOptions]="{ exact: true }">
            {{ auth.rozpatruje() ? 'Wnioski' : 'Moje wnioski' }}
          </a>
          <a routerLink="/wnioski/nowy" routerLinkActive="aktywny">Nowy wniosek</a>
          @if (auth.admin()) {
            <a routerLink="/uzytkownicy" routerLinkActive="aktywny">Użytkownicy</a>
          }
        </nav>
        <div class="konto">
          <span class="kto">
            {{ u.imie }} {{ u.nazwisko }}
            <small>{{ role[u.rola] }}</small>
          </span>
          <button type="button" class="btn btn-maly btn-jasny" (click)="wyloguj()">Wyloguj</button>
        </div>
      }
    </header>
    <main class="kontener">
      <router-outlet />
    </main>
  `,
})
export class App {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly role = ROLE;

  protected async wyloguj(): Promise<void> {
    await this.auth.wyloguj();
    this.router.navigate(['/logowanie']);
  }
}
