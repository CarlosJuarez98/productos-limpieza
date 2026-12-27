import { CapturaDraftService } from '../../captura-draft.service';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../api.service';
import { ClearableDirective } from '../../clearable.directive';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import { CuentaDeposito } from '../../modelos';
import { copiarTextoWhatsApp, enviarTextoWhatsApp } from '../../ticket-whatsapp.util';

type TipoCuenta = 'TARJETA' | 'CUENTA' | 'CLABE' | 'OTRO';

@Component({
  selector: 'app-cuentas-deposito',
  standalone: true,
  imports: [CommonModule, FormsModule, PageAlertsComponent, ClearableDirective],
  templateUrl: './cuentas-deposito.component.html',
  styleUrl: './cuentas-deposito.component.scss',
})
export class CuentasDepositoComponent implements OnInit {
  private readonly drafts = inject(CapturaDraftService);
  error = '';
  ok = '';
  cargando = false;
  enviando = false;
  guardando = false;

  cuentas: CuentaDeposito[] = [];
  editandoId: number | null = null;
  form = this.formVacio();

  readonly tipos: { value: TipoCuenta; label: string }[] = [
    { value: 'TARJETA', label: 'Tarjeta' },
    { value: 'CUENTA', label: 'Cuenta' },
    { value: 'CLABE', label: 'CLABE' },
    { value: 'OTRO', label: 'Otro' },
  ];

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService
  ) {}

  /** Conserva lo capturado al cambiar de menú. */
  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'cuentas',
      this,
      ['editandoId', 'form'],
      this.guardando
    );
  }

  ngOnInit(): void {
    this.drafts.restaurarCampos('cuentas', this);
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.api.cuentasDeposito().subscribe({
      next: (lista) => {
        this.cuentas = lista || [];
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.error = e.error?.error || 'No se pudieron cargar las cuentas';
      },
    });
  }

  formVacio() {
    return {
      alias: '',
      banco: '',
      tipo: 'TARJETA' as TipoCuenta,
      numero: '',
      titular: '',
      nota: '',
      activo: true,
    };
  }

  nuevo(): void {
    this.editandoId = null;
    this.form = this.formVacio();
    this.ok = '';
    this.error = '';
  }

  editar(c: CuentaDeposito): void {
    this.editandoId = c.id;
    this.form = {
      alias: c.alias || '',
      banco: c.banco || '',
      tipo: (c.tipo as TipoCuenta) || 'TARJETA',
      numero: c.numero || '',
      titular: c.titular || '',
      nota: c.nota || '',
      activo: c.activo !== false,
    };
    this.ok = '';
    this.error = '';
    document.getElementById('cuenta-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  cancelar(): void {
    this.nuevo();
  }

  guardar(): void {
    this.error = '';
    this.ok = '';
    const alias = this.form.alias.trim();
    const numero = this.form.numero.replace(/[^0-9Xx]/g, '').trim();
    if (!alias) {
      this.error = 'Indica un alias (ej. BBVA mamá)';
      return;
    }
    if (!numero) {
      this.error = 'Indica el número de tarjeta o cuenta';
      return;
    }
    const body = {
      alias,
      banco: this.form.banco.trim() || null,
      tipo: this.form.tipo,
      numero,
      titular: this.form.titular.trim() || null,
      nota: this.form.nota.trim() || null,
      activo: this.form.activo,
    };
    this.guardando = true;
    const req =
      this.editandoId != null
        ? this.api.actualizarCuentaDeposito(this.editandoId, body)
        : this.api.crearCuentaDeposito(body);
    req.subscribe({
      next: () => {
        this.guardando = false;
        this.ok = this.editandoId != null ? 'Cuenta actualizada' : 'Cuenta guardada';
        this.nuevo();
        this.cargar();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e.error?.error || 'No se pudo guardar';
      },
    });
  }

  async eliminar(c: CuentaDeposito): Promise<void> {
    const ok = await this.confirmDlg.ask(`¿Eliminar «${c.alias}»?`, {
      confirmarTexto: 'Eliminar',
    });
    if (!ok) return;
    this.api.eliminarCuentaDeposito(c.id).subscribe({
      next: () => {
        this.ok = 'Cuenta eliminada';
        if (this.editandoId === c.id) this.nuevo();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo eliminar'),
    });
  }

  labelTipo(tipo: string): string {
    return this.tipos.find((t) => t.value === tipo)?.label || tipo || '—';
  }

  numeroBonito(n: string): string {
    const d = (n || '').replace(/\D/g, '');
    if (d.length === 16) return d.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
    if (d.length === 18) return d.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
    return n || '';
  }

  textoCuenta(c: CuentaDeposito): string {
    // Alias solo es interno (lista); no va en el mensaje que se copia/envía.
    const lineas = ['💳 Datos para depósito'];
    if (c.banco) lineas.push(`Banco: ${c.banco}`);
    lineas.push(`${this.labelTipo(c.tipo)}: ${this.numeroBonito(c.numero)}`);
    if (c.titular) lineas.push(`Titular: ${c.titular}`);
    if (c.nota) lineas.push(c.nota);
    return lineas.join('\n');
  }

  async copiar(c: CuentaDeposito): Promise<void> {
    this.error = '';
    this.ok = '';
    this.enviando = true;
    try {
      const ok = await copiarTextoWhatsApp(this.textoCuenta(c));
      this.ok = ok ? `Copiado: ${c.alias}` : 'No se pudo copiar';
      if (!ok) this.error = this.ok;
    } finally {
      this.enviando = false;
    }
  }

  async enviarWhatsApp(c: CuentaDeposito): Promise<void> {
    this.error = '';
    this.ok = '';
    this.enviando = true;
    try {
      const modo = await enviarTextoWhatsApp(this.textoCuenta(c));
      this.ok =
        modo === 'compartido'
          ? `Enviado: ${c.alias}`
          : `Copiado · WhatsApp abierto (${c.alias})`;
    } catch {
      this.error = 'No se pudo abrir WhatsApp';
    } finally {
      this.enviando = false;
    }
  }
}
