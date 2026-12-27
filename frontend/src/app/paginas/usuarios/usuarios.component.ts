import { CapturaDraftService } from '../../captura-draft.service';
import { Component, OnInit, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { LINKS, MORE_ONLY_LINKS } from '../../menu-links';
import { PageAlertsComponent } from '../../page-alerts.component';
import { Permisos } from '../../permisos.service';

const NOMBRES: Record<string, string> = { mama: 'Mamá', eloisa: 'Eloisa' };

/** Pantalla del administrador: qué menús ve cada usuario. */
@Component({
  selector: 'app-usuarios',
  standalone: true,
  imports: [FormsModule, PageAlertsComponent],
  templateUrl: './usuarios.component.html',
  styleUrl: './usuarios.component.scss',
})
export class UsuariosComponent implements OnInit {
  private readonly drafts = inject(CapturaDraftService);
  private readonly http = inject(HttpClient);
  private readonly base = '/api/permisos/usuarios';

  readonly menus = [...LINKS, ...MORE_ONLY_LINKS].filter((l) => l.path !== '/usuarios');
  usuarios: Permisos[] = [];
  guardando = '';
  /** Casillas cambiadas que aún no se guardan, por usuario. */
  cambios: Record<string, string[]> = {};
  error = '';
  ok = '';

  /** Conserva lo capturado al cambiar de menú. */
  ngOnDestroy(): void {
    this.drafts.guardarCampos('usuarios', this, ['cambios'], !!this.guardando);
  }

  ngOnInit(): void {
    this.drafts.restaurarCampos('usuarios', this);
    this.http.get<Permisos[]>(this.base).subscribe({
      next: (u) =>
        (this.usuarios = (u || []).map((x) => ({ ...x, ocultos: this.cambios[x.username] ?? x.ocultos }))),
      error: (e) => (this.error = e.error?.error || 'No se pudieron cargar los usuarios'),
    });
  }

  nombre(username: string): string {
    return NOMBRES[username] || username;
  }

  ve(u: Permisos, path: string): boolean {
    return !u.ocultos.includes(path);
  }

  cambiar(u: Permisos, path: string, visible: boolean): void {
    u.ocultos = visible ? u.ocultos.filter((p) => p !== path) : [...u.ocultos, path];
    this.cambios[u.username] = u.ocultos;
  }

  guardar(u: Permisos): void {
    this.error = '';
    this.ok = '';
    if (this.menus.every((m) => !this.ve(u, m.path))) {
      this.error = 'Deja al menos un menú visible';
      return;
    }
    this.guardando = u.username;
    this.http.put<Permisos>(`${this.base}/${u.username}`, { ocultos: u.ocultos }).subscribe({
      next: () => {
        this.guardando = '';
        delete this.cambios[u.username];
        this.ok = `Menús de ${this.nombre(u.username)} guardados`;
      },
      error: (e) => {
        this.guardando = '';
        this.error = e.error?.error || 'No se pudo guardar';
      },
    });
  }
}
