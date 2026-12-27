import { CapturaDraftService } from '../../captura-draft.service';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../api.service';
import { coincideBusqueda } from '../../buscar-texto.util';
import { ClearableDirective } from '../../clearable.directive';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { DineroDirective } from '../../dinero.directive';
import { FechaDiaComponent } from '../../fecha-dia.component';
import { FechaDmYPipe } from '../../fecha-dmy.pipe';
import { InventarioItem, Promocion } from '../../modelos';
import { PageAlertsComponent } from '../../page-alerts.component';

interface LineaPromo {
  productoId: number;
  productoNombre: string;
  precio: number | null;
}

type EstadoPromo = 'Programada' | 'Activa' | 'Terminada';

@Component({
  selector: 'app-promociones',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PageAlertsComponent,
    ClearableDirective,
    DineroDirective,
    FechaDiaComponent,
    FechaDmYPipe,
  ],
  templateUrl: './promociones.component.html',
  styleUrl: './promociones.component.scss',
})
export class PromocionesComponent implements OnInit {
  private readonly drafts = inject(CapturaDraftService);
  error = '';
  ok = '';
  cargando = false;
  guardando = false;

  promociones: Promocion[] = [];
  productos: InventarioItem[] = [];
  editandoId: number | null = null;

  nombre = '';
  fechaInicio = this.hoyLocal();
  fechaFin = this.hoyLocal();
  lineas: LineaPromo[] = [];
  /** Texto para filtrar la lista de productos por elegir. */
  busqueda = '';

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService
  ) {}

  /** Conserva lo capturado al cambiar de menú. */
  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'promociones',
      this,
      ['editandoId', 'nombre', 'fechaInicio', 'fechaFin', 'lineas', 'busqueda'],
      this.guardando
    );
  }

  ngOnInit(): void {
    this.drafts.restaurarCampos('promociones', this);
    this.cargar();
    this.api.inventario().subscribe({
      next: (p) => (this.productos = p),
      error: (e) => (this.error = e.error?.error || 'No se pudo cargar inventario'),
    });
  }

  cargar(): void {
    this.cargando = true;
    this.api.promociones().subscribe({
      next: (lista) => {
        this.promociones = lista || [];
        this.cargando = false;
      },
      error: (e) => {
        this.cargando = false;
        this.error = e.error?.error || 'No se pudieron cargar las promociones';
      },
    });
  }

  estado(p: Promocion): EstadoPromo {
    const hoy = this.hoyLocal();
    if (hoy < p.fechaInicio) return 'Programada';
    return hoy > p.fechaFin ? 'Terminada' : 'Activa';
  }

  /** Precio normal de hoy, para comparar al capturar. */
  precioNormal(productoId: number | null): number {
    return Number(this.productos.find((p) => p.id === productoId)?.precioVentaHoy) || 0;
  }

  get productosFiltrados(): InventarioItem[] {
    const q = this.busqueda.trim();
    return q ? this.productos.filter((p) => coincideBusqueda(p.nombre, q)) : this.productos;
  }

  elegido(productoId: number): boolean {
    return this.lineas.some((l) => l.productoId === productoId);
  }

  /** Marca o desmarca un producto; al marcarlo queda pendiente de ponerle precio. */
  alternarProducto(p: InventarioItem): void {
    if (this.elegido(p.id)) {
      this.quitarProducto(p.id);
      return;
    }
    this.lineas = [...this.lineas, { productoId: p.id, productoNombre: p.nombre, precio: null }];
  }

  /** Enter pasa al precio del siguiente producto; en el último, al botón de guardar. */
  siguientePrecio(ev: Event): void {
    ev.preventDefault();
    const actual = ev.target as HTMLInputElement;
    const precios = Array.from(actual.closest('ul')?.querySelectorAll('input') ?? []);
    const siguiente = precios[precios.indexOf(actual) + 1];
    if (siguiente) {
      siguiente.focus();
      siguiente.select();
      return;
    }
    document.getElementById('promo-guardar')?.focus();
  }

  quitarProducto(productoId: number): void {
    this.lineas = this.lineas.filter((l) => l.productoId !== productoId);
  }

  guardar(): void {
    this.error = '';
    this.ok = '';
    if (!this.nombre.trim()) {
      this.error = 'Ponle nombre a la promoción';
      return;
    }
    if (!this.fechaInicio || !this.fechaFin || this.fechaFin < this.fechaInicio) {
      this.error = 'Revisa las fechas: la final no puede ser anterior a la inicial';
      return;
    }
    if (!this.lineas.length) {
      this.error = 'Agrega al menos un producto';
      return;
    }
    if (this.lineas.some((l) => !(Number(l.precio) > 0))) {
      this.error = 'Todos los productos necesitan precio de promoción';
      return;
    }
    const body = {
      nombre: this.nombre.trim(),
      fechaInicio: this.fechaInicio,
      fechaFin: this.fechaFin,
      productos: this.lineas.map((l) => ({ productoId: l.productoId, precio: Number(l.precio) })),
    };
    this.guardando = true;
    const req =
      this.editandoId != null
        ? this.api.actualizarPromocion(this.editandoId, body)
        : this.api.crearPromocion(body);
    req.subscribe({
      next: () => {
        this.guardando = false;
        this.ok = this.editandoId != null ? 'Promoción actualizada' : 'Promoción guardada';
        this.limpiar();
        this.cargar();
      },
      error: (e) => {
        this.guardando = false;
        this.error = e.error?.error || 'No se pudo guardar la promoción';
      },
    });
  }

  editar(p: Promocion): void {
    this.editandoId = p.id;
    this.nombre = p.nombre;
    this.fechaInicio = p.fechaInicio;
    this.fechaFin = p.fechaFin;
    this.lineas = p.productos.map((l) => ({
      productoId: l.productoId,
      productoNombre: l.productoNombre,
      precio: Number(l.precio),
    }));
    this.busqueda = '';
    document.getElementById('promo-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  limpiar(): void {
    this.editandoId = null;
    this.nombre = '';
    this.fechaInicio = this.hoyLocal();
    this.fechaFin = this.hoyLocal();
    this.lineas = [];
    this.busqueda = '';
  }

  async eliminar(p: Promocion): Promise<void> {
    const ok = await this.confirmDlg.ask(
      `¿Eliminar «${p.nombre}»? Las ventas ya guardadas no cambian, pero las que registres ` +
        'después con fechas de esta promoción se cobrarán a precio normal.',
      { confirmarTexto: 'Eliminar' }
    );
    if (!ok) return;
    this.api.eliminarPromocion(p.id).subscribe({
      next: () => {
        this.ok = 'Promoción eliminada';
        if (this.editandoId === p.id) this.limpiar();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo eliminar'),
    });
  }

  private hoyLocal(): string {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }
}
