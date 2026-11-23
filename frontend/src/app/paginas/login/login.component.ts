import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../auth.service';
import { OfflineService } from '../../offline.service';
import { ClearableDirective } from '../../clearable.directive';
import { PageAlertsComponent } from '../../page-alerts.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, ClearableDirective, PageAlertsComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit, OnDestroy {
  username = '';
  password = '';
  recordar = false;
  error = '';
  cargando = false;
  sesionActual: string | null = null;
  enLinea = true;
  private sub?: Subscription;

  constructor(
    private auth: AuthService,
    private offline: OfflineService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.enLinea = this.offline.online;
    this.sub = this.offline.online$.subscribe((v) => (this.enLinea = v));
    this.auth.me().subscribe((m) => {
      this.sesionActual = m.authenticated ? m.username || null : null;
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  enviar(): void {
    this.error = '';
    const u = this.username.trim();
    if (!u || !this.password) {
      this.error = 'Escribe usuario y contraseña';
      return;
    }
    this.cargando = true;
    this.auth.login(u, this.password, this.recordar).subscribe({
      next: () => {
        this.cargando = false;
        void this.router.navigateByUrl('/ventas');
      },
      error: (err) => {
        this.cargando = false;
        this.error = this.mensajeErrorLogin(err);
      },
      complete: () => {
        this.cargando = false;
      },
    });
  }

  private mensajeErrorLogin(err: unknown): string {
    const body = (err as { error?: unknown; message?: string; status?: number })?.error;
    const status = (err as { status?: number })?.status;
    const msg =
      (typeof body === 'string' ? body : null) ||
      (body && typeof body === 'object'
        ? (body as { message?: string; error?: string }).message ||
          (body as { message?: string; error?: string }).error
        : null) ||
      (err as { message?: string })?.message;

    if (typeof msg === 'string' && /aún no se ha guardado|Sin red/i.test(msg)) {
      return msg;
    }
    if (
      !this.enLinea ||
      status === 0 ||
      (typeof msg === 'string' && /Failed to fetch|NetworkError|ERR_INTERNET|status: 0/i.test(msg))
    ) {
      if (this.auth.tieneCredencialLocal(this.username)) {
        return 'Usuario o contraseña incorrectos';
      }
      return 'Sin red. Entra una vez con conexión para poder usar este usuario offline.';
    }
    if (typeof msg === 'string' && /incorrectos|contraseña|Unauthorized|401/i.test(msg)) {
      return 'Usuario o contraseña incorrectos';
    }
    if (typeof msg === 'string' && msg.length < 120 && !msg.startsWith('Http')) {
      return msg;
    }
    return 'Usuario o contraseña incorrectos';
  }
}
