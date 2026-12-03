import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/** Po wygaśnięciu sesji (401) czyści stan i przenosi na ekran logowania. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return next(req).pipe(
    catchError((e: unknown) => {
      if (e instanceof HttpErrorResponse && e.status === 401 && !req.url.startsWith('/api/auth/')) {
        auth.wyczysc();
        router.navigate(['/logowanie'], { queryParams: { powrot: router.url, wygasla: 1 } });
      }
      return throwError(() => e);
    }),
  );
};
