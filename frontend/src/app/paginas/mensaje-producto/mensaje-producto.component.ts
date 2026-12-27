import { CapturaDraftService } from '../../captura-draft.service';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../api.service';
import { ClearableDirective } from '../../clearable.directive';
import { SoloNumerosDirective } from '../../solo-numeros.directive';
import { PageAlertsComponent } from '../../page-alerts.component';
import { InventarioItem } from '../../modelos';
import { coincideBusqueda } from '../../buscar-texto.util';
import { copiarTextoWhatsApp, enviarTextoWhatsApp } from '../../ticket-whatsapp.util';
import {
  agruparProductosMensaje,
  armarTextoMensajeProductos,
  esProductoPieza,
  fmtDineroMensaje,
  GrupoMensajeProducto,
  unidadComun,
} from '../../mensaje-producto.util';

@Component({
  selector: 'app-mensaje-producto',
  standalone: true,
  imports: [CommonModule, FormsModule, PageAlertsComponent, ClearableDirective, SoloNumerosDirective],
  templateUrl: './mensaje-producto.component.html',
  styleUrl: './mensaje-producto.component.scss',
})
export class MensajeProductoComponent implements OnInit {
  private readonly drafts = inject(CapturaDraftService);
  error = '';
  ok = '';
  cargando = false;
  enviando = false;

  productos: InventarioItem[] = [];
  filtro = '';
  seleccion = new Set<number>();
  /** Otra cantidad: litros o piezas, si todos los elegidos se venden igual. */
  cantidadExtra: number | null = null;
  texto = '';
  /** Mensaje que ya estaba (quizá retocado a mano) antes de recargar productos. */
  private textoPrevio = '';

  constructor(private api: ApiService) {}

  /** Conserva lo capturado al cambiar de menú. */
  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'mensaje',
      this,
      ['filtro', 'seleccion', 'cantidadExtra', 'texto']
    );
  }

  ngOnInit(): void {
    this.drafts.restaurarCampos('mensaje', this);
    this.textoPrevio = this.texto;
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.api.inventario().subscribe({
      next: (lista) => {
        this.productos = (lista || [])
          .filter((p) => Number(p.precioVentaHoy) > 0 && (p.nombre || '').trim())
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
        this.cargando = false;
        const vivos = new Set(this.productos.map((p) => p.id));
        this.seleccion = new Set([...this.seleccion].filter((id) => vivos.has(id)));
        if (!this.seleccion.size) this.cantidadExtra = null;
        this.regenerarTexto();
        if (this.textoPrevio) this.texto = this.textoPrevio;
        this.textoPrevio = '';
      },
      error: () => {
        this.cargando = false;
        this.error = 'No se pudo cargar el inventario';
      },
    });
  }

  get filtrados(): InventarioItem[] {
    const q = this.filtro.trim();
    if (!q) return this.productos;
    return this.productos.filter((p) => coincideBusqueda(p.nombre, q));
  }

  get elegidos(): InventarioItem[] {
    return this.productos.filter((p) => this.seleccion.has(p.id));
  }

  get seleccionCount(): number {
    return this.seleccion.size;
  }

  get grupos(): GrupoMensajeProducto[] {
    return agruparProductosMensaje(this.elegidos, this.cantidadExtra);
  }

  get unidadSeleccion(): 'LITROS' | 'PIEZA' | null {
    return unidadComun(this.elegidos);
  }

  get esPieza(): boolean {
    return this.unidadSeleccion === 'PIEZA';
  }

  get puedeCantidadExtra(): boolean {
    return this.unidadSeleccion != null;
  }

  estaElegido(id: number): boolean {
    return this.seleccion.has(id);
  }

  elegir(p: InventarioItem): void {
    if (this.seleccion.has(p.id)) this.seleccion.delete(p.id);
    else this.seleccion.add(p.id);
    this.seleccion = new Set(this.seleccion);
    if (!this.seleccion.size || !this.puedeCantidadExtra) this.cantidadExtra = null;
    this.ok = '';
    this.error = '';
    this.regenerarTexto();
  }

  elegirBusqueda(): void {
    for (const p of this.filtrados) this.seleccion.add(p.id);
    this.seleccion = new Set(this.seleccion);
    if (!this.puedeCantidadExtra) this.cantidadExtra = null;
    this.ok = '';
    this.error = '';
    this.regenerarTexto();
  }

  quitarSeleccion(): void {
    this.seleccion = new Set();
    this.cantidadExtra = null;
    this.ok = '';
    this.error = '';
    this.regenerarTexto();
  }

  onCantidadExtra(value: string | number | null): void {
    if (value == null || value === '') {
      this.cantidadExtra = null;
    } else {
      const n = Number(value);
      this.cantidadExtra = Number.isFinite(n) ? n : null;
    }
    this.regenerarTexto();
  }

  regenerarTexto(): void {
    this.texto = armarTextoMensajeProductos(this.elegidos, this.cantidadExtra);
  }

  precioLabel(p: InventarioItem): string {
    const n = Number(p.precioVentaHoy);
    if (!Number.isFinite(n) || n <= 0) return '—';
    const num = fmtDineroMensaje(n);
    return esProductoPieza(p) ? `${num}/pieza` : `${num}/litro`;
  }

  precioLinea(n: number): string {
    return fmtDineroMensaje(n);
  }

  tituloGrupo(g: GrupoMensajeProducto): string {
    if (g.nombres.length === 1) return g.nombres[0];
    return `${g.nombres.length} productos al mismo precio`;
  }

  async copiar(): Promise<void> {
    this.error = '';
    this.ok = '';
    if (!this.texto.trim()) {
      this.error = 'Elige al menos un producto';
      return;
    }
    this.enviando = true;
    try {
      const ok = await copiarTextoWhatsApp(this.texto);
      this.ok = ok ? 'Texto copiado. Pégalo en WhatsApp.' : 'No se pudo copiar';
      if (!ok) this.error = this.ok;
    } catch {
      this.error = 'No se pudo copiar el texto';
    } finally {
      this.enviando = false;
    }
  }

  async enviarWhatsApp(): Promise<void> {
    this.error = '';
    this.ok = '';
    if (!this.texto.trim()) {
      this.error = 'Elige al menos un producto';
      return;
    }
    this.enviando = true;
    try {
      const modo = await enviarTextoWhatsApp(this.texto);
      this.ok =
        modo === 'compartido'
          ? 'Listo: texto enviado a WhatsApp.'
          : 'Texto copiado · se abrió WhatsApp para pegarlo.';
    } catch {
      this.error = 'No se pudo abrir WhatsApp';
    } finally {
      this.enviando = false;
    }
  }
}
