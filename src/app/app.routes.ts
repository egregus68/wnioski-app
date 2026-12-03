import { Routes } from '@angular/router';
import { adminGuard, goscGuard, zalogowanyGuard } from './auth/guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'wnioski' },
  {
    path: 'logowanie',
    title: 'Logowanie',
    canActivate: [goscGuard],
    loadComponent: () => import('./pages/logowanie/logowanie').then((m) => m.Logowanie),
  },
  {
    path: '',
    canActivate: [zalogowanyGuard],
    children: [
      {
        path: 'wnioski',
        title: 'Wnioski',
        loadComponent: () => import('./pages/lista/lista').then((m) => m.Lista),
      },
      {
        path: 'wnioski/nowy',
        title: 'Nowy wniosek',
        loadComponent: () => import('./pages/formularz/formularz').then((m) => m.Formularz),
      },
      {
        path: 'wnioski/:id/edycja',
        title: 'Edycja wniosku',
        loadComponent: () => import('./pages/formularz/formularz').then((m) => m.Formularz),
      },
      {
        path: 'wnioski/:id',
        title: 'Szczegóły wniosku',
        loadComponent: () => import('./pages/szczegoly/szczegoly').then((m) => m.Szczegoly),
      },
      {
        path: 'uzytkownicy',
        title: 'Użytkownicy',
        canActivate: [adminGuard],
        loadComponent: () => import('./pages/uzytkownicy/uzytkownicy').then((m) => m.Uzytkownicy),
      },
    ],
  },
  { path: '**', redirectTo: 'wnioski' },
];
