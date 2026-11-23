import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, TimeoutError, from, of, throwError } from 'rxjs';
import { catchError, switchMap, tap, timeout } from 'rxjs/operators';
import { OfflineService, OFFLINE_SYNC_HEADER } from './offline.service';

/**
 * Con red: esperar respuesta real (ATP a veces tarda >2s).
 * Si vence, usar cache sin marcar offline (evita valores en 0 por snapshot viejo).
 */
const NET_TIMEOUT_MS = 10000;

function isApi(url: string): boolean {
  return url.includes('/api/');
}

function isAuth(url: string): boolean {
  return url.includes('/api/auth/');
}

/** Mutaciones que necesitan respuesta real del servidor (archivos / IDs). */
function isServerOnlyMutation(url: string): boolean {
  return (
    url.includes('/api/publicidad/categorias') ||
    url.includes('/api/publicidad/galeria')
  );
}

function isMutation(method: string): boolean {
  const m = method.toUpperCase();
  return m === 'POST' || m === 'PUT' || m === 'PATCH' || m === 'DELETE';
}

function isTimeout(err: unknown): boolean {
  if (err instanceof TimeoutError) return true;
  return !!(err && typeof err === 'object' && (err as { name?: string }).name === 'TimeoutError');
}

function isNetworkFailure(err: unknown): boolean {
  if (isTimeout(err)) return true;
  if (!(err instanceof HttpErrorResponse)) return false;
  return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
}

function pathOnly(url: string): string {
  try {
    if (url.startsWith('http')) {
      const u = new URL(url);
      return u.pathname + u.search;
    }
  } catch {
    /* ignore */
  }
  return url;
}

function cachedGet$(
  offline: OfflineService,
  method: string,
  url: string,
  networkErr?: unknown
): Observable<HttpResponse<unknown>> {
  const mem = offline.getCachedSync(method, url);
  if (mem !== undefined) {
    return of(new HttpResponse({ status: 200, body: mem }));
  }
  return from(offline.getCached(method, url)).pipe(
    switchMap((cached) => {
      if (cached !== null && cached !== undefined) {
        return of(new HttpResponse({ status: 200, body: cached }));
      }
      if (networkErr !== undefined) {
        return throwError(() => networkErr);
      }
      return throwError(
        () =>
          new HttpErrorResponse({
            status: 0,
            statusText: 'Offline',
            url,
            error: {
              error:
                'Sin conexión y sin datos guardados para esta pantalla. Entra en línea una vez para cachear.',
            },
          })
      );
    })
  );
}

function offlineMutation$(
  offline: OfflineService,
  method: string,
  url: string,
  body: unknown
): Observable<HttpResponse<unknown>> {
  if (isServerOnlyMutation(url)) {
    return throwError(
      () =>
        new HttpErrorResponse({
          status: 0,
          statusText: 'Offline',
          url,
          error: { error: 'Necesitas conexión para guardar categorías o galería de publicidad.' },
        })
    );
  }
  return from(offline.enqueueQuick(method, url, body));
}

/**
 * Offline:
 * - sin red: cache / cola al instante
 * - con red: siempre red primero (datos frescos); si falla/timeout → cache
 */
export const offlineInterceptor: HttpInterceptorFn = (req, next) => {
  const offline = inject(OfflineService);

  if (req.headers.has(OFFLINE_SYNC_HEADER)) {
    return next(req);
  }
  if (!isApi(req.url) || isAuth(req.url)) {
    return next(req);
  }

  const method = req.method.toUpperCase();
  const url = pathOnly(req.urlWithParams || req.url);
  let body: unknown = null;
  if (req.body != null) {
    body = typeof req.body === 'string' ? tryParse(req.body) : req.body;
  }

  // Sin conexión: cero red.
  if (!offline.online) {
    if (isMutation(method)) {
      return offlineMutation$(offline, method, url, body);
    }
    return cachedGet$(offline, method, url);
  }

  // Con red: datos frescos. No servir cache primero (evita Inversión/traspaso en $0).
  return next(req).pipe(
    timeout({ first: NET_TIMEOUT_MS }),
    tap((event) => {
      if (event instanceof HttpResponse && method === 'GET' && event.status >= 200 && event.status < 300) {
        void offline.putCache(method, url, event.status, event.body);
      }
    }),
    catchError((err: unknown) => {
      if (!isNetworkFailure(err)) {
        return throwError(() => err);
      }
      // Timeout ≠ avión: no marcar offline (ATP lento).
      if (!isTimeout(err)) {
        offline.markOffline();
      }
      if (isMutation(method)) {
        return offlineMutation$(offline, method, url, body);
      }
      return cachedGet$(offline, method, url, err);
    })
  );
};

function tryParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}
