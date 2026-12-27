import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { AuthService } from './auth.service';

export interface Permisos {
  username: string;
  admin: boolean;
  ocultos: string[];
}

const CACHE_KEY = 'pl.permisos.';
/** Cada cuánto se vuelve a preguntar al servidor. */
const FRESH_MS = 30_000;

/** Menús que puede ver el usuario en sesión (los define el administrador). */
@Injectable({ providedIn: 'root' })
export class PermisosService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private actual: Permisos | null = null;
  private leidoEn = 0;

  /** Con los permisos aún sin cargar, solo se esconde la administración de usuarios. */
  permitido(path: string): boolean {
    const p = this.delUsuario();
    if (path === '/usuarios') return !!p?.admin;
    return !p || p.admin || !p.ocultos.includes(path);
  }

  obtener(): Observable<Permisos | null> {
    const p = this.delUsuario();
    if (p && Date.now() - this.leidoEn < FRESH_MS) return of(p);
    return this.http.get<Permisos>('/api/permisos/mios').pipe(
      tap((r) => this.guardar(r)),
      map(() => this.delUsuario()),
      catchError(() => of(this.delUsuario()))
    );
  }

  /** Solo sirve lo que sea del usuario en sesión (otra persona pudo entrar en el mismo equipo). */
  private delUsuario(): Permisos | null {
    const usuario = this.auth.username?.toLowerCase();
    if (!usuario) return null;
    if (this.actual?.username === usuario) return this.actual;
    try {
      const raw = localStorage.getItem(CACHE_KEY + usuario);
      this.actual = raw ? (JSON.parse(raw) as Permisos) : null;
      this.leidoEn = 0;
    } catch {
      this.actual = null;
    }
    return this.actual;
  }

  private guardar(p: Permisos): void {
    if (!p?.username || !Array.isArray(p.ocultos)) return;
    this.actual = p;
    this.leidoEn = Date.now();
    try {
      localStorage.setItem(CACHE_KEY + p.username, JSON.stringify(p));
    } catch {
      /* sin almacenamiento local */
    }
  }
}
