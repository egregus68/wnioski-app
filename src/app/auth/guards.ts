import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const zalogowanyGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  return auth.zalogowany() || inject(Router).createUrlTree(['/logowanie'], { queryParams: { powrot: state.url } });
};

export const adminGuard: CanActivateFn = () =>
  inject(AuthService).admin() || inject(Router).createUrlTree(['/wnioski']);

export const goscGuard: CanActivateFn = () =>
  !inject(AuthService).zalogowany() || inject(Router).createUrlTree(['/wnioski']);
