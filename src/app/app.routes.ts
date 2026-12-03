import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'wnioski' },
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
  { path: '**', redirectTo: 'wnioski' },
];
