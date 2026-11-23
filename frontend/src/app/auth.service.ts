import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  BehaviorSubject,
  Observable,
  catchError,
  finalize,
  map,
  of,
  shareReplay,
  tap,
} from 'rxjs';

export interface AuthMe {
  authenticated: boolean;
  username?: string;
  displayName?: string;
  remainingSeconds?: number;
}

function displayNameOf(username: string | undefined | null): string {
  if (!username) return '';
  const u = username.trim().toLowerCase();
  if (u === 'mama' || u === 'mamá') return 'Mamá';
  if (u === 'admin') return 'Admin';
  if (u === 'eloisa') return 'Eloisa';
  return username;
}

const AUTH_CACHE_KEY = 'pl.auth.snapshot';
/** Con red, no confiar en cache de sesión más de esto. */
const FRESH_MS = 30_000;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/auth';
  private readonly estado$ = new BehaviorSubject<AuthMe | null>(null);
  private meInflight$: Observable<AuthMe> | null = null;
  private lastServerAt = 0;

  readonly authChanges$ = this.estado$.asObservable();

  get listo(): boolean {
    return this.estado$.value !== null;
  }

  get usuario(): string | null {
    const e = this.estado$.value;
    if (!e?.authenticated) return null;
    return e.displayName || displayNameOf(e.username) || e.username || null;
  }

  get autenticado(): boolean {
    return !!this.estado$.value?.authenticated;
  }

  get username(): string | null {
    const e = this.estado$.value;
    return e?.authenticated ? e.username || null : null;
  }

  /**
   * Estado de sesión. Con `force` (o cache viejo) consulta al servidor.
   * Sin sesión o sesión vencida → authenticated: false.
   */
  me(opts?: { force?: boolean }): Observable<AuthMe> {
    const cached = this.estado$.value;
    const online = typeof navigator === 'undefined' || navigator.onLine;
    const fresh = Date.now() - this.lastServerAt < FRESH_MS;
    if (
      !opts?.force &&
      cached !== null &&
      (!online || !cached.authenticated || fresh)
    ) {
      return of(cached);
    }
    if (this.meInflight$) {
      return this.meInflight$;
    }
    this.meInflight$ = this.http.get<AuthMe>(`${this.base}/me`, { withCredentials: true }).pipe(
      map((m) =>
        m.authenticated
          ? { ...m, displayName: m.displayName || displayNameOf(m.username) }
          : { authenticated: false }
      ),
      tap((m) => {
        this.lastServerAt = Date.now();
        this.persistAuth(m);
      }),
      catchError((err: unknown) => {
        const status = (err as { status?: number })?.status;
        const sinRed =
          (typeof navigator !== 'undefined' && !navigator.onLine) || status === 0;
        const snap = this.readAuthSnapshot();
        if (sinRed && snap?.authenticated) {
          this.estado$.next(snap);
          return of(snap);
        }
        const empty: AuthMe = { authenticated: false };
        this.lastServerAt = Date.now();
        this.persistAuth(empty);
        return of(empty);
      }),
      finalize(() => {
        this.meInflight$ = null;
      }),
      shareReplay({ bufferSize: 1, refCount: true })
    );
    return this.meInflight$;
  }

  login(username: string, password: string, recordar = false): Observable<void> {
    return this.http
      .post<{
        ok: boolean;
        username: string;
        displayName?: string;
        remainingSeconds?: number;
      }>(`${this.base}/login`, { username, password, recordar }, { withCredentials: true })
      .pipe(
        tap((r) => {
          this.lastServerAt = Date.now();
          this.persistAuth({
            authenticated: true,
            username: r.username,
            displayName: r.displayName || displayNameOf(r.username),
            remainingSeconds: r.remainingSeconds ?? (recordar ? 7 * 24 * 3600 : 20 * 60),
          });
        }),
        map(() => undefined)
      );
  }

  cambiarPassword(actual: string, nueva: string): Observable<void> {
    return this.http
      .put<{ ok: boolean }>(`${this.base}/password`, { actual, nueva }, { withCredentials: true })
      .pipe(map(() => undefined));
  }

  logout(): Observable<void> {
    return this.http.post<{ ok: boolean }>(`${this.base}/logout`, {}, { withCredentials: true }).pipe(
      tap(() => {
        this.lastServerAt = Date.now();
        this.persistAuth({ authenticated: false });
      }),
      map(() => undefined),
      catchError(() => {
        this.lastServerAt = Date.now();
        this.persistAuth({ authenticated: false });
        return of(undefined);
      })
    );
  }

  marcarNoAutenticado(): void {
    this.lastServerAt = Date.now();
    this.persistAuth({ authenticated: false });
  }

  /** Renueva la sesión en el servidor si hay actividad; si ya caducó, limpia estado. */
  renovarSesion(): void {
    if (!this.autenticado) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    this.me({ force: true }).subscribe();
  }

  private persistAuth(m: AuthMe): void {
    this.estado$.next(m);
    try {
      if (m.authenticated) {
        localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(m));
      } else {
        localStorage.removeItem(AUTH_CACHE_KEY);
      }
    } catch {
      /* ignore quota */
    }
  }

  private readAuthSnapshot(): AuthMe | null {
    try {
      const raw = localStorage.getItem(AUTH_CACHE_KEY);
      if (!raw) return null;
      const m = JSON.parse(raw) as AuthMe;
      return m?.authenticated ? m : null;
    } catch {
      return null;
    }
  }
}
