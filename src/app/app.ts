import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="topbar no-print">
      <a class="logo" routerLink="/wnioski">📄 e-Wnioski</a>
      <nav>
        <a routerLink="/wnioski" routerLinkActive="aktywny" [routerLinkActiveOptions]="{ exact: true }">Lista</a>
        <a routerLink="/wnioski/nowy" routerLinkActive="aktywny">Nowy wniosek</a>
      </nav>
    </header>
    <main class="kontener">
      <router-outlet />
    </main>
  `,
})
export class App {}
