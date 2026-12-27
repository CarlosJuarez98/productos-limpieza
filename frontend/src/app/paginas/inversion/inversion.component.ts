import { CapturaDraftService } from '../../captura-draft.service';
import { DineroDirective } from '../../dinero.directive';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../api.service';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import { InversionItem, InversionResumen } from '../../modelos';
import { PaginacionEstado } from '../../paginacion.util';
import { PaginadorComponent } from '../../paginador.component';
import { ClearableDirective } from '../../clearable.directive';

@Component({
  selector: 'app-inversion',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PaginadorComponent,
    ClearableDirective,
    DineroDirective, PageAlertsComponent,
  ],
  templateUrl: './inversion.component.html',
  styleUrl: './inversion.component.scss',
})
export class InversionComponent implements OnInit {
  private readonly drafts = inject(CapturaDraftService);
  data: InversionResumen | null = null;
  productos: InversionItem[] = [];
  infraestructura: InversionItem[] = [];
  pagProductos = new PaginacionEstado<InversionItem>();
  pagInfra = new PaginacionEstado<InversionItem>();
  error = '';
  ok = '';
  productosInicialesAbierto = false;
  infraAbierto = false;
  editando: InversionItem | null = null;
  form = {
    tipo: 'INFRAESTRUCTURA' as 'PRODUCTO' | 'INFRAESTRUCTURA',
    concepto: '',
    cantidad: null as number | null,
    precioUnidad: null as number | null,
    monto: null as number | null,
  };

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService
  ) {}

  /** Conserva lo capturado al cambiar de menú. */
  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'inversion',
      this,
      ['editando', 'form', 'infraAbierto']
    );
  }

  ngOnInit(): void {
    this.drafts.restaurarCampos('inversion', this);
    this.cargar();
  }

  private syncPaginadores(): void {
    this.productos = (this.data?.items ?? []).filter((i) => i.tipo === 'PRODUCTO');
    this.infraestructura = (this.data?.items ?? []).filter((i) => i.tipo === 'INFRAESTRUCTURA');
    this.pagProductos.setItems(this.productos, false);
    this.pagInfra.setItems(this.infraestructura, false);
  }

  get retornoPositivo(): boolean {
    return !!this.data?.inversionInicialRecuperada;
  }

  /** % de la inversión inicial ya cubierto por ventas (máx 100). */
  get pctRecuperado(): number {
    const inv = Number(this.data?.inversionInicial) || 0;
    const ventas = Number(this.data?.totalVentas) || 0;
    if (inv <= 0) return ventas > 0 ? 100 : 0;
    return Math.min(100, Math.round((ventas / inv) * 1000) / 10);
  }

  /** Inventario + dinero + infra − deudas (si el API no trae el total, se arma aquí). */
  get valorTraspaso(): number {
    const d = this.data;
    if (!d) return 0;
    if (d.valorNegocioTraspaso != null && Number.isFinite(Number(d.valorNegocioTraspaso))) {
      return Number(d.valorNegocioTraspaso);
    }
    const inv = Number(d.inventarioActualCosto) || 0;
    const dinero = Number(d.dineroDisponible) || 0;
    const infra = Number(d.totalInfraestructura) || 0;
    const prestamos = Number(d.deudaPrestamosAdmin) || 0;
    const proveedores = Number(d.deudaProveedores) || 0;
    return Math.round((inv + dinero + infra - prestamos - proveedores) * 100) / 100;
  }

  cargar(): void {
    this.api.inversion().subscribe({
      next: (d) => {
        this.data = d;
        this.syncPaginadores();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo cargar inversión'),
    });
  }

  onCantidadPrecioChange(): void {
    const c = Number(this.form.cantidad);
    const p = Number(this.form.precioUnidad);
    if (Number.isFinite(c) && c > 0 && Number.isFinite(p) && p >= 0) {
      this.form.monto = Math.round(c * p * 100) / 100;
    }
  }

  cancelar(): void {
    this.editando = null;
    this.form = {
      tipo: 'INFRAESTRUCTURA',
      concepto: '',
      cantidad: null,
      precioUnidad: null,
      monto: null,
    };
  }

  private numOrNull(v: number | string | null | undefined): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  guardarInfra(): void {
    this.error = '';
    this.ok = '';
    const concepto = (this.form.concepto || '').trim();
    if (!concepto) {
      this.error = 'Indica el concepto';
      return;
    }
    const monto = this.numOrNull(this.form.monto);
    if (monto == null || monto < 0) {
      this.error = 'Indica el monto';
      return;
    }
    this.api
      .crearInversion({
        tipo: 'INFRAESTRUCTURA',
        concepto,
        cantidad: null,
        precioUnidad: null,
        monto,
      })
      .subscribe({
        next: () => {
          this.ok = 'Infraestructura agregada';
          this.cancelar();
          this.cargar();
        },
        error: (e) => (this.error = e.error?.error || 'Error al guardar'),
      });
  }

  async eliminar(item: InversionItem): Promise<void> {
    const ok = await this.confirmDlg.ask(`¿Eliminar «${item.concepto}»?`, {
      titulo: 'Eliminar ítem',
      confirmarTexto: 'Eliminar',
    });
    if (!ok) return;
    this.api.eliminarInversion(item.id).subscribe({
      next: () => {
        if (this.editando?.id === item.id) this.cancelar();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo eliminar'),
    });
  }
}
