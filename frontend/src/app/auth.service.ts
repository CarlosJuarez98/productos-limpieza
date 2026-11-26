import { Injectable, Injector, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  BehaviorSubject,
  Observable,
  TimeoutError,
  catchError,
  finalize,
  from,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
  timeout,
} from 'rxjs';
import { OfflineService } from './offline.service';

export interface AuthMe {
  authenticated: boolean;
  username?: string;
  displayName?: string;
  remainingSeconds?: number;
}

type LocalCred = {
  username: string;
  displayName: string;
  salt: string;
  hash: string;
  updatedAt: number;
};

function displayNameOf(username: string | undefined | null): string {
  if (!username) return '';
  const u = normalizeUser(username);
  if (u === 'mama') return 'Mamá';
  if (u === 'admin') return 'Admin';
  if (u === 'eloisa') return 'Eloisa';
  return username;
}

/** Misma normalización que el backend (admin / mama / eloisa). */
function normalizeUser(raw: string | undefined | null): string {
  if (!raw) return '';
  const u = raw
    .trim()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
  return u === 'mama' ? 'mama' : u;
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TimeoutError) return true;
  if (err && typeof err === 'object' && (err as { name?: string }).name === 'TimeoutError') {
    return true;
  }
  if (!(err instanceof HttpErrorResponse)) return false;
  return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
}

const AUTH_CACHE_KEY = 'pl.auth.snapshot';
const LOCAL_CREDS_KEY = 'pl.auth.localCreds.v1';
/** Con red, no confiar en cache de sesión más de esto. */
const FRESH_MS = 30_000;

/** SHA-256 en JS puro (necesario en http://192.168.x.x donde no hay crypto.subtle). */
function sha256Hex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
    0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
    0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
    0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
    0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
    0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
    0xc67178f2,
  ]);
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLen = bytes.length * 8;
  const withPad = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  withPad.set(bytes);
  withPad[bytes.length] = 0x80;
  const view = new DataView(withPad.buffer);
  view.setUint32(withPad.length - 4, bitLen >>> 0, false);
  // bitLen cabe en 32 bits para passwords; high word = 0

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < withPad.length; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
      const s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let a = h0,
      b = h1,
      c = h2,
      d = h3,
      e = h4,
      f = h5,
      g = h6,
      h = h7;
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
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
   * Offline: nunca llama red (instantáneo).
   */
  me(opts?: { force?: boolean }): Observable<AuthMe> {
    const cached = this.estado$.value;
    const online = this.isAppOnline();
    const fresh = Date.now() - this.lastServerAt < FRESH_MS;
    if (
      !opts?.force &&
      cached !== null &&
      (!online || !cached.authenticated || fresh)
    ) {
      return of(cached);
    }
    // Offline: no llamar al servidor; usar snapshot si hay.
    if (!online) {
      const snap = this.readAuthSnapshot();
      if (snap?.authenticated) {
        this.estado$.next(snap);
        return of(snap);
      }
      if (cached?.authenticated) {
        return of(cached);
      }
      const empty: AuthMe = { authenticated: false };
      this.estado$.next(empty);
      return of(empty);
    }
    if (this.meInflight$) {
      return this.meInflight$;
    }
    this.meInflight$ = this.http.get<AuthMe>(`${this.base}/me`, { withCredentials: true }).pipe(
      timeout({ first: 2200 }),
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
        const sinRed = isNetworkFailure(err);
        const snap = this.readAuthSnapshot();
        if (sinRed && snap?.authenticated) {
          this.markAppOffline();
          this.estado$.next(snap);
          return of(snap);
        }
        if (sinRed && cached?.authenticated) {
          this.markAppOffline();
          return of(cached);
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
    const u = normalizeUser(username);
    // «Recordarme» solo afecta la cookie del servidor; el login offline no depende de esa casilla.
    const offlineFirst = !this.isAppOnline();

    if (offlineFirst) {
      return from(this.loginOffline(u, password));
    }

    return this.http
      .post<{
        ok: boolean;
        username: string;
        displayName?: string;
        remainingSeconds?: number;
      }>(`${this.base}/login`, { username: u, password, recordar }, { withCredentials: true })
      .pipe(
        // Modo avión a veces deja navigator.onLine=true y el POST se cuelga en «Entrando…».
        timeout({ first: 2200 }),
        switchMap((r) => {
          this.lastServerAt = Date.now();
          const displayName = r.displayName || displayNameOf(r.username);
          this.persistAuth({
            authenticated: true,
            username: r.username,
            displayName,
            remainingSeconds: r.remainingSeconds ?? (recordar ? 7 * 24 * 3600 : 20 * 60),
          });
          // Guardar hash local; si falla, el login online igual cuenta.
          return from(
            this.saveLocalCredentials(r.username, password, displayName).catch(() => undefined)
          ).pipe(map(() => undefined));
        }),
        catchError((err: unknown) => {
          if (isNetworkFailure(err)) {
            this.markAppOffline();
            return from(this.loginOffline(u, password));
          }
          return throwError(() => err);
        })
      );
  }

  /** Red real según OfflineService + navigator (lazy para evitar ciclo de DI). */
  private isAppOnline(): boolean {
    try {
      const offline = this.injector.get(OfflineService);
      if (!offline.online) return false;
    } catch {
      /* ignore */
    }
    return typeof navigator === 'undefined' || navigator.onLine;
  }

  private markAppOffline(): void {
    try {
      // Debounce: no banner al cambiar de WiFi.
      this.injector.get(OfflineService).reportPossibleOffline();
    } catch {
      /* ignore */
    }
  }

  cambiarPassword(actual: string, nueva: string): Observable<void> {
    return this.http
      .put<{ ok: boolean }>(`${this.base}/password`, { actual, nueva }, { withCredentials: true })
      .pipe(
        tap(() => {
          const u = this.username;
          if (u) {
            void this.saveLocalCredentials(u, nueva, this.usuario || displayNameOf(u));
          }
        }),
        map(() => undefined)
      );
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
    // Offline: cero red; la sesión local sigue válida.
    if (!this.isAppOnline()) return;
    this.me({ force: true }).subscribe();
  }

  /** Hay credenciales locales guardadas (útil para mensajes en login). */
  tieneCredencialLocal(username?: string): boolean {
    const map = this.readLocalCreds();
    if (!username) return Object.keys(map).length > 0;
    return !!map[normalizeUser(username)];
  }

  private async loginOffline(username: string, password: string): Promise<void> {
    const u = normalizeUser(username);
    const cred = this.readLocalCreds()[u];
    if (!cred) {
      throw this.offlineLoginError(
        'Sin red y este usuario aún no se ha guardado en el teléfono. Entra una vez con conexión.'
      );
    }
    const hash = await this.hashPassword(password, cred.salt);
    if (hash !== cred.hash) {
      throw this.offlineLoginError('Usuario o contraseña incorrectos');
    }
    this.lastServerAt = Date.now();
    this.persistAuth({
      authenticated: true,
      username: cred.username || u,
      displayName: cred.displayName || displayNameOf(u),
      remainingSeconds: 7 * 24 * 3600,
    });
  }

  private offlineLoginError(message: string): HttpErrorResponse {
    return new HttpErrorResponse({
      status: 0,
      statusText: 'Offline',
      url: `${this.base}/login`,
      error: { error: message },
    });
  }

  private async saveLocalCredentials(
    username: string,
    password: string,
    displayName: string
  ): Promise<void> {
    const u = normalizeUser(username);
    if (!u || !password) return;
    const salt = this.randomSalt();
    const hash = await this.hashPassword(password, salt);
    const map = this.readLocalCreds();
    map[u] = {
      username: u,
      displayName: displayName || displayNameOf(u),
      salt,
      hash,
      updatedAt: Date.now(),
    };
    localStorage.setItem(LOCAL_CREDS_KEY, JSON.stringify(map));
  }

  private readLocalCreds(): Record<string, LocalCred> {
    try {
      const raw = localStorage.getItem(LOCAL_CREDS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, LocalCred>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private randomSalt(): string {
    try {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // HTTP en LAN (sin contexto seguro): fallback suficiente para salt local.
      return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`;
    }
  }

  /**
   * SHA-256 del password+salt.
   * En http://IP (celular en Wi‑Fi) no hay crypto.subtle → usamos implementación propia.
   */
  private async hashPassword(password: string, salt: string): Promise<string> {
    const payload = `${salt}\n${password}`;
    if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
      try {
        const data = new TextEncoder().encode(payload);
        const buf = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
      } catch {
        /* caer al hash JS */
      }
    }
    return sha256Hex(payload);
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
