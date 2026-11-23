import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, TimeoutError, from, of, throwError } from 'rxjs';
import { catchError, switchMap, take, tap, timeout } from 'rxjs/operators';
import { OfflineService, OFFLINE_SYNC_HEADER } from './offline.service';

/** Si la red no responde, no colgar botones: caer a cache/cola. */
const NET_TIMEOUT_MS = 2200;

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

function isNetworkFailure(err: unknown): boolean {
  if (err instanceof TimeoutError) return true;
  if (err && typeof err === 'object' && (err as { name?: string }).name === 'TimeoutError') {
    return true;
  }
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
 * Offline para todos los usuarios:
 * - GET: sirve cache en memoria al instante; con red refresca en fondo
 * - mutaciones offline / red caída: encola y responde OK sintético al instante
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

  // GET con cache en RAM: UI al instante + refresh en fondo.
  if (method === 'GET') {
    const mem = offline.getCachedSync(method, url);
    if (mem !== undefined) {
      next(req)
        .pipe(
          take(1),
          timeout({ first: NET_TIMEOUT_MS }),
          tap((event) => {
            if (event instanceof HttpResponse && event.status >= 200 && event.status < 300) {
              void offline.putCache(method, url, event.status, event.body);
            }
          }),
          catchError((err: unknown) => {
            if (isNetworkFailure(err)) offline.markOffline();
            return throwError(() => err);
          })
        )
        .subscribe({ error: () => undefined });
      return of(new HttpResponse({ status: 200, body: mem }));
    }
  }

  // Primera carga / mutación: timeout corto; si cuelga → modo offline local.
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
      offline.markOffline();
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
