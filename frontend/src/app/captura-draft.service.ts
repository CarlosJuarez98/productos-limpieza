import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';

/**
 * Conserva capturas a medias al navegar a otra pantalla (mismo tab).
 * sessionStorage: se limpia al cerrar el navegador.
 */
@Injectable({ providedIn: 'root' })
export class CapturaDraftService {
  private readonly auth = inject(AuthService);
  /** Último usuario visto: al vencer la sesión la pantalla se cierra ya sin usuario. */
  private usuario = '';

  /** Cada usuario tiene su propio borrador aunque usen el mismo equipo. */
  private get prefix(): string {
    this.usuario = this.auth.username?.toLowerCase() || this.usuario;
    return `pl.captura.draft.${this.usuario}.`;
  }

  save(page: string, data: unknown): void {
    try {
      sessionStorage.setItem(
        this.prefix + page,
        JSON.stringify(data, (_k, v) => (v instanceof Set ? { __set: [...v] } : v))
      );
    } catch {
      /* quota / privado */
    }
  }

  load<T>(page: string): T | null {
    try {
      const raw = sessionStorage.getItem(this.prefix + page);
      if (!raw) return null;
      return JSON.parse(raw, (_k, v) => (Array.isArray(v?.__set) ? new Set(v.__set) : v)) as T;
    } catch {
      return null;
    }
  }

  /** Devuelve a la pantalla lo que tenía capturado al salir de ella. */
  restaurarCampos(page: string, pantalla: object): void {
    const d = this.load<{ dia: string; campos: Record<string, unknown> }>(page);
    // De un día anterior no se repone: traería fechas viejas y en ventas la fecha decide el precio.
    if (d?.dia === new Date().toDateString()) Object.assign(pantalla, d.campos);
  }

  /**
   * Guarda los campos capturados de la pantalla. Si hay un guardado en curso se descartan, para
   * que al volver no aparezca algo que ya se registró.
   */
  guardarCampos(page: string, pantalla: object, campos: string[], enviando = false): void {
    if (enviando) {
      this.clear(page);
      return;
    }
    const origen = pantalla as Record<string, unknown>;
    this.save(page, {
      dia: new Date().toDateString(),
      campos: Object.fromEntries(campos.map((c) => [c, origen[c]])),
    });
  }

  clear(page: string): void {
    try {
      sessionStorage.removeItem(this.prefix + page);
    } catch {
      /* ignore */
    }
  }
}
