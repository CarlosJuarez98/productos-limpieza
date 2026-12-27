import { CapturaDraftService } from '../../captura-draft.service';
import { DineroDirective } from '../../dinero.directive';
import {
  ChangeDetectorRef,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  QueryList,
  ViewChildren, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ApiService } from '../../api.service';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import { ClearableDirective } from '../../clearable.directive';
import { SoloNumerosDirective } from '../../solo-numeros.directive';
import {
  capturaCtaTouchEnd,
  capturaGuardarScrollMain,
  capturaPaginaVisible,
  capturaRestaurarScrollMain,
  capturaTecladoAbierto,
  elementoVisible,
  esMovilTactil,
  focoEnCapturaLinea,
  observarTecladoCaptura,
  programarQuitarCapturaTeclado,
  scrollCampoCaptura,
  scrollEnMain,
  scrollLineaCapturaComfort,
} from '../../captura-focus.util';
import { coincideBusqueda } from '../../buscar-texto.util';
import { FechaDiaComponent } from '../../fecha-dia.component';
import { FechaDmYPipe, formatFechaDmY } from '../../fecha-dmy.pipe';
import {
  CajaResumen,
  InventarioItem,
  ModoVenta,
  MODOS_VENTA,
  PedidoDomicilio,
  Promocion,
  TipoVenta,
} from '../../modelos';

type PeriodoDom = {
  id: string;
  chip: string;
  rango: string;
  desde: string;
  hasta: string;
};

const INICIO_HISTORICO = '2000-01-01';
import { alinearLineasCaptura, capturaEsMovil, capturaLineasVacias, capturaBreakpointCambio, capturaTieneFocoEnCampo } from '../../paginacion.util';
import { ProductoAutocompleteComponent } from '../../producto-autocomplete.component';
import { compartirTicketWhatsApp } from '../../ticket-whatsapp.util';
import { precioPromo } from '../../promocion.util';

interface LineaDom {
  key: number;
  modo: ModoVenta;
  productoId: number | null;
  cantidad: number | null;
  precioManual: number | null;
  total: number | null;
  pagoTarjeta: boolean;
}

@Component({
  selector: 'app-domicilio',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    FechaDiaComponent,
    FechaDmYPipe,
    ClearableDirective,
    SoloNumerosDirective, DineroDirective, PageAlertsComponent,
    ProductoAutocompleteComponent,
  ],
  templateUrl: './domicilio.component.html',
  styleUrl: './domicilio.component.scss',
})
export class DomicilioComponent implements OnInit, OnDestroy {
  private readonly drafts = inject(CapturaDraftService);
  @ViewChildren(ProductoAutocompleteComponent) prodAutos!: QueryList<ProductoAutocompleteComponent>;

  productos: InventarioItem[] = [];
  promociones: Promocion[] = [];
  pendientes: PedidoDomicilio[] = [];
  /** Todos los pedidos (para filtrar por corte). */
  todosPedidos: PedidoDomicilio[] = [];
  caja: CajaResumen | null = null;
  periodoId = 'actual';
  mostrarCortes = false;
  /** Clientes que ya tuvieron al menos un pedido a domicilio. */
  clientesConocidos: string[] = [];
  clienteListaAbierta = false;
  clienteIndice = 0;
  error = '';
  ok = '';
  guardando = false;
  compartiendoId: number | null = null;
  editandoId: number | null = null;

  /** Modal de entrega: total + paga con + cambio. */
  entregaPedido: PedidoDomicilio | null = null;
  entregaPagaCon: number | null = null;
  entregaTarjeta = false;
  entregando = false;

  fecha = this.hoyLocal();
  /** Día siguiente al último corte (no se puede pedir antes). */
  fechaMin: string | null = null;
  fechaUltimoCorte: string | null = null;
  cliente = '';
  lineas: LineaDom[] = [];
  /** Línea cuyo tipo de venta se muestra fijo en móvil. */
  lineaModoKey: number | null = null;
  /** Compacta sticky al abrir teclado para ver producto/cantidad. */
  tecladoAbierto = false;
  /** Evita que onCantidadFocus robe el foco durante Enter/Siguiente. */
  private avanzandoCaptura = false;
  private nextKey = 1;
  private focusTimer: ReturnType<typeof setTimeout> | null = null;
  private focusTimer2: ReturnType<typeof setTimeout> | null = null;
  private focusTimer3: ReturnType<typeof setTimeout> | null = null;
  private idsPreparables = new Set<number>();
  private tecladoCleanup?: () => void;
  private tecladoUiTimer: ReturnType<typeof setTimeout> | null = null;
  /** Evita realinear al abrir teclado (resize por altura). */
  private capturaMovil = capturaEsMovil();

  /** Misma captura que Ventas (menudeo, mayoreo, pesos, etc.). */
  readonly modos = MODOS_VENTA;

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.resetLineas();
    this.drafts.restaurarCampos('domicilio', this);
    this.nextKey = Math.max(0, ...this.lineas.map((l) => l.key)) + 1;
    this.alinearLineasViewport();
    this.cargar();
    this.tecladoCleanup = observarTecladoCaptura(() => this.actualizarStickyTeclado(true));
  }

  private actualizarStickyTeclado(recolocar = false): void {
    if (!capturaPaginaVisible()) return;
    const ae = document.activeElement;
    const enLinea = focoEnCapturaLinea(ae);
    const next = capturaTecladoAbierto() && enLinea;
    const cerro = this.tecladoAbierto && !next;
    if (next) {
      if (this.tecladoUiTimer != null) {
        clearTimeout(this.tecladoUiTimer);
        this.tecladoUiTimer = null;
      }
      if (!this.tecladoAbierto) {
        this.tecladoAbierto = true;
        document.body.classList.add('captura-teclado');
        this.cdr.detectChanges();
      }
    }
    if (cerro) {
      if (focoEnCapturaLinea()) {
        this.tecladoAbierto = capturaTecladoAbierto();
        document.body.classList.toggle('captura-teclado', this.tecladoAbierto);
        this.cdr.detectChanges();
        return;
      }
      if (this.tecladoUiTimer != null) clearTimeout(this.tecladoUiTimer);
      this.tecladoUiTimer = programarQuitarCapturaTeclado(() => {
        this.tecladoUiTimer = null;
        this.tecladoAbierto = false;
        document.body.classList.remove('captura-teclado');
        this.cdr.detectChanges();
        if (capturaPaginaVisible()) this.anclarLineaTrasTeclado();
      });
      return;
    }
    if (recolocar && next && ae instanceof HTMLInputElement) {
      const forceTop =
        ae.id.startsWith('dom-cant-') ||
        ae.id.startsWith('dom-precio-') ||
        ae.id.startsWith('dom-total-');
      requestAnimationFrame(() => {
        scrollCampoCaptura(ae, { forceTop });
        setTimeout(() => scrollCampoCaptura(ae, { forceTop }), 120);
        setTimeout(() => scrollCampoCaptura(ae, { forceTop }), 280);
      });
    }
  }

  onGuardarTouchEnd(ev: TouchEvent): void {
    if (this.guardando || this.totalTicket <= 0 || this.hayExcesoStock) return;
    capturaCtaTouchEnd(ev, () => this.guardar());
  }

  /** Tras cerrar teclado: ancla la línea activa / última en posición cómoda. */
  private anclarLineaTrasTeclado(): void {
    if (!capturaPaginaVisible()) return;
    if (capturaTecladoAbierto()) return;
    if (focoEnCapturaLinea()) return;
    const key =
      this.lineaModoKey ??
      this.lineas[this.lineas.length - 1]?.key ??
      null;
    if (key == null) return;
    const linea = document.getElementById('dom-linea-' + key);
    if (!linea) return;
    this.activarLineaModo(key);
    scrollLineaCapturaComfort(linea);
  }

  @HostListener('window:pagehide')
  onPageHide(): void {
    capturaGuardarScrollMain();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (!capturaPaginaVisible()) {
      capturaGuardarScrollMain();
      return;
    }
    capturaRestaurarScrollMain();
  }

  @HostListener('document:focusin')
  onFocusInTeclado(): void {
    this.actualizarStickyTeclado(true);
    setTimeout(() => this.actualizarStickyTeclado(true), 100);
    setTimeout(() => this.actualizarStickyTeclado(true), 280);
    setTimeout(() => this.actualizarStickyTeclado(true), 480);
  }

  @HostListener('document:focusout')
  onFocusOutTeclado(): void {
    setTimeout(() => {
      if (focoEnCapturaLinea()) {
        this.actualizarStickyTeclado(true);
        return;
      }
      this.actualizarStickyTeclado(false);
    }, 80);
    setTimeout(() => {
      if (focoEnCapturaLinea()) return;
      this.actualizarStickyTeclado(false);
    }, 350);
  }

  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'domicilio',
      this,
      ['fecha', 'cliente', 'lineas', 'lineaModoKey', 'editandoId', 'periodoId'],
      this.guardando
    );
    this.tecladoCleanup?.();
    this.tecladoCleanup = undefined;
    if (this.tecladoUiTimer != null) {
      clearTimeout(this.tecladoUiTimer);
      this.tecladoUiTimer = null;
    }
    document.body.classList.remove('captura-teclado');
    if (this.focusTimer != null) clearTimeout(this.focusTimer);
    if (this.focusTimer2 != null) clearTimeout(this.focusTimer2);
    if (this.focusTimer3 != null) clearTimeout(this.focusTimer3);
  }

  @HostListener('window:resize')
  onResizeCaptura(): void {
    if (capturaTieneFocoEnCampo()) return;
    const { cambio, movil } = capturaBreakpointCambio(this.capturaMovil);
    if (!cambio) return;
    this.capturaMovil = movil;
    this.alinearLineasViewport();
  }

  private lineaDomVacia(l: LineaDom): boolean {
    return (
      l.productoId == null &&
      !(Number(l.cantidad) > 0) &&
      !(Number(l.total) > 0) &&
      !(Number(l.precioManual) > 0)
    );
  }

  private alinearLineasViewport(): void {
    this.lineas = alinearLineasCaptura(
      this.lineas,
      (l) => this.lineaDomVacia(l),
      () => this.nuevaLinea()
    );
  }

  hoyLocal(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private sumarDias(iso: string, dias: number): string {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + dias);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  }

  private asegurarFechaValida(): void {
    // Sí admite futuros (pedidos para otros días); solo bloquea ≤ corte.
    if (this.fechaMin && this.fecha < this.fechaMin) this.fecha = this.fechaMin;
  }

  private validarFechaPedido(): boolean {
    if (!this.fecha) {
      this.error = 'Indica la fecha';
      return false;
    }
    if (this.fechaUltimoCorte && this.fecha <= this.fechaUltimoCorte) {
      this.error = `No se pueden registrar el ${formatFechaDmY(this.fechaUltimoCorte)} ni antes (ya hubo corte). Usa una fecha desde ${formatFechaDmY(this.fechaMin!)}.`;
      return false;
    }
    if (this.fechaMin && this.fecha < this.fechaMin) {
      this.error = `La fecha debe ser desde ${formatFechaDmY(this.fechaMin)} (día siguiente al último corte)`;
      return false;
    }
    return true;
  }

  get clientesFiltrados(): string[] {
    const q = this.cliente.trim();
    if (!q) return this.clientesConocidos.slice(0, 30);
    return this.clientesConocidos.filter((c) => coincideBusqueda(c, q)).slice(0, 30);
  }

  abrirListaClientes(): void {
    this.clienteListaAbierta = this.clientesConocidos.length > 0;
    this.clienteIndice = 0;
  }

  cerrarListaClientes(): void {
    // delay so mousedown on option can run first
    setTimeout(() => {
      this.clienteListaAbierta = false;
    }, 120);
  }

  onClienteCambio(): void {
    this.clienteListaAbierta = this.clientesConocidos.length > 0;
    this.clienteIndice = 0;
  }

  elegirCliente(nombre: string): void {
    this.cliente = nombre;
    this.clienteListaAbierta = false;
  }

  onClienteKeydown(ev: KeyboardEvent): void {
    const list = this.clientesFiltrados;
    if (ev.key === 'ArrowDown' && list.length) {
      ev.preventDefault();
      this.clienteListaAbierta = true;
      this.clienteIndice = Math.min(this.clienteIndice + 1, list.length - 1);
      return;
    }
    if (ev.key === 'ArrowUp' && list.length) {
      ev.preventDefault();
      this.clienteIndice = Math.max(this.clienteIndice - 1, 0);
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (this.clienteListaAbierta && list.length) {
        this.elegirCliente(list[this.clienteIndice] ?? list[0]);
      }
      this.clienteListaAbierta = false;
      this.enfocarCaptura(0, 'producto', { desdeHead: true });
      return;
    }
    if (ev.key === 'Escape') {
      this.clienteListaAbierta = false;
    }
  }

  cargar(): void {
    forkJoin({
      inv: this.api.inventario(),
      todos: this.api.domicilios(),
      caja: this.api.caja(),
      recetas: this.api.recetas().pipe(catchError(() => of([]))),
      promos: this.api.promociones().pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ inv, todos, caja, recetas, promos }) => {
        this.promociones = promos || [];
        this.productos = inv;
        this.idsPreparables = new Set((recetas || []).map((r) => r.productoResultadoId));
        this.todosPedidos = todos || [];
        this.pendientes = this.todosPedidos.filter((p) => p.estado === 'PENDIENTE');
        this.caja = caja;
        const vistos = new Set<string>();
        const nombres: string[] = [];
        for (const p of this.todosPedidos) {
          const n = (p.cliente || '').trim();
          if (!n) continue;
          const key = n.toLocaleLowerCase('es');
          if (vistos.has(key)) continue;
          vistos.add(key);
          nombres.push(n);
        }
        nombres.sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
        this.clientesConocidos = nombres;
        this.fechaMin = caja.fechaInicio || null;
        this.fechaUltimoCorte =
          caja.fechaUltimoCorte ||
          (caja.fechaInicio ? this.sumarDias(caja.fechaInicio, -1) : null);
        if (!this.periodos.some((p) => p.id === this.periodoId)) {
          this.periodoId = 'actual';
        }
        this.asegurarFechaValida();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo cargar'),
    });
  }

  private nuevaLinea(): LineaDom {
    return {
      key: this.nextKey++,
      modo: 'MENUDEO',
      productoId: null,
      cantidad: null,
      precioManual: null,
      total: null,
      pagoTarjeta: false,
    };
  }

  resetLineas(n = capturaLineasVacias()): void {
    this.lineas = Array.from({ length: Math.max(1, n) }, () => this.nuevaLinea());
    this.lineaModoKey = this.lineas[0]?.key ?? null;
  }

  get lineaModoActiva(): LineaDom | null {
    if (this.lineaModoKey == null) return null;
    return this.lineas.find((l) => l.key === this.lineaModoKey) ?? null;
  }

  get indiceLineaModo(): number {
    if (this.lineaModoKey == null) return -1;
    return this.lineas.findIndex((l) => l.key === this.lineaModoKey);
  }

  activarLineaModo(key: number): void {
    if (this.lineaModoKey === key) return;
    this.lineaModoKey = key;
  }

  agregarLinea(): void {
    this.lineas.push(this.nuevaLinea());
    this.cdr.detectChanges();
    const idx = this.lineas.length - 1;
    this.activarLineaModo(this.lineas[idx].key);
    // Foco ya (gesto Siguiente): si se aplaza, Android no abre teclado.
    this.enfocarCaptura(idx, 'producto');
  }

  quitarLinea(i: number): void {
    if (this.lineas.length <= 1) {
      this.lineas[i] = this.nuevaLinea();
      this.lineaModoKey = this.lineas[0].key;
      this.alinearLineasViewport();
      return;
    }
    const quitada = this.lineas[i]?.key;
    this.lineas.splice(i, 1);
    if (quitada != null && this.lineaModoKey === quitada) {
      const idx = Math.min(i, this.lineas.length - 1);
      this.lineaModoKey = this.lineas[idx]?.key ?? null;
    }
    this.alinearLineasViewport();
  }

  productoDe(l: LineaDom): InventarioItem | undefined {
    return this.productos.find((p) => p.id === l.productoId);
  }

  stockDisponible(productoId: number | null): number | null {
    if (productoId == null) return null;
    const p = this.productos.find((x) => x.id === productoId);
    if (!p) return null;
    return Number(p.stockActual) || 0;
  }

  /** Unidades físicas que pide la línea (en Pesos: $ / menudeo). */
  unidadesPedidas(l: LineaDom): number {
    const cant = Number(l.cantidad);
    if (!Number.isFinite(cant) || cant <= 0) return 0;
    if (l.modo === 'PESOS') {
      const precio = this.precioLista(l);
      if (precio <= 0) return 0;
      return cant / precio;
    }
    return cant;
  }

  unidadesPedidasOtros(productoId: number, exceptoIndex: number): number {
    return this.lineas.reduce((s, l, i) => {
      if (i === exceptoIndex || l.productoId !== productoId) return s;
      return s + this.unidadesPedidas(l);
    }, 0);
  }

  excedeStock(l: LineaDom, index: number): boolean {
    if (l.productoId == null) return false;
    const stock = this.stockDisponible(l.productoId);
    if (stock == null) return false;
    const pedidas = this.unidadesPedidas(l);
    if (pedidas <= 0) return false;
    return pedidas + this.unidadesPedidasOtros(l.productoId, index) > stock + 1e-9;
  }

  get hayExcesoStock(): boolean {
    return this.lineas.some((l, i) => this.excedeStock(l, i) && Number(l.cantidad) > 0);
  }

  avisoStock(l: LineaDom, index: number): string | null {
    if (!this.excedeStock(l, index)) return null;
    const nombre = this.productoDe(l)?.nombre || 'este producto';
    return `No tienes suficiente ${nombre}.`;
  }

  esPreparable(l: LineaDom): boolean {
    return l.productoId != null && this.idsPreparables.has(l.productoId);
  }

  unidadDe(l: LineaDom): string {
    if (l.modo === 'PESOS') return '$';
    const p = this.productoDe(l);
    return p?.vendePor === 'PIEZA' ? 'Pieza' : 'Litro';
  }

  tipoVentaEfectivo(l: LineaDom): TipoVenta {
    if (l.modo === 'MENUDEO') {
      return this.productoDe(l)?.vendePor === 'PIEZA' ? 'PIEZA' : 'LITROS';
    }
    return l.modo;
  }

  esMayoreo(l: LineaDom): boolean {
    return l.modo === 'MAYOREO';
  }

  esSinCobro(l: LineaDom): boolean {
    return l.modo === 'MUESTRA' || l.modo === 'CASA';
  }

  permitePrecioManual(l: LineaDom): boolean {
    return l.modo === 'MAYOREO';
  }

  tienePrecioManual(l: LineaDom): boolean {
    return l.precioManual != null && String(l.precioManual) !== '' && Number(l.precioManual) > 0;
  }

  toggleTarjeta(l: LineaDom): void {
    if (this.esSinCobro(l)) {
      l.pagoTarjeta = false;
      return;
    }
    l.pagoTarjeta = !l.pagoTarjeta;
  }

  precioLista(l: LineaDom): number {
    return this.precioPromoDe(l) ?? (Number(this.productoDe(l)?.precioVentaHoy) || 0);
  }

  /** Precio de promoción según la fecha del pedido. */
  precioPromoDe(l: LineaDom): number | null {
    return precioPromo(this.promociones, l.productoId, this.fecha);
  }

  precioUnitarioMayoreo(l: LineaDom): number {
    const p = this.productoDe(l);
    if (!p) return 0;
    const cant = Number(l.cantidad) || 0;
    const menudeo = this.precioLista(l);
    if (cant >= 10) return Number(p.precioMayoreo10) || menudeo;
    if (cant >= 5) return Number(p.precioMayoreo5) || menudeo;
    return menudeo;
  }

  /** Cobro al cliente: solo enteros o .50 (13.10→13.50, 13.80→14). */
  private pesoCobro(n: number): number {
    const v = Math.round(n * 100) / 100;
    const entero = Math.floor(v + 1e-9);
    const frac = Math.round((v - entero) * 100) / 100;
    if (frac === 0) return entero;
    if (frac <= 0.5) return entero + 0.5;
    return entero + 1;
  }

  totalEstimado(l: LineaDom): number | null {
    const cant = Number(l.cantidad);
    if (!Number.isFinite(cant) || cant <= 0) return null;
    const tipo = this.tipoVentaEfectivo(l);
    if (tipo === 'MUESTRA' || tipo === 'CASA') return 0;
    if (tipo === 'PESOS') return this.pesoCobro(cant);
    if (tipo === 'MAYOREO') {
      if (this.tienePrecioManual(l)) {
        return this.pesoCobro(Number(l.precioManual) * cant);
      }
      if (l.total != null && Number(l.total) > 0) {
        return this.pesoCobro(Number(l.total));
      }
      const u = this.precioUnitarioMayoreo(l);
      return u > 0 ? this.pesoCobro(u * cant) : null;
    }
    const u = this.precioLista(l);
    return u > 0 ? this.pesoCobro(u * cant) : null;
  }

  get totalTicket(): number {
    return this.lineas.reduce((s, l) => s + (this.totalEstimado(l) || 0), 0);
  }

  lineasValidas(): LineaDom[] {
    return this.lineas.filter((l) => l.productoId != null && Number(l.cantidad) > 0);
  }

  setModo(l: LineaDom, modo: ModoVenta): void {
    this.activarLineaModo(l.key);
    l.modo = modo;
    if (modo !== 'MAYOREO') {
      l.precioManual = null;
      l.total = null;
    }
    if (this.esSinCobro(l)) {
      l.pagoTarjeta = false;
    }
  }

  onFechaEnter(): void {
    this.enfocarCaptura(0, 'producto', { desdeHead: true });
  }

  onProductoEnter(index: number): void {
    this.avanzarDesde(index, 'producto');
  }

  onCampoEnter(ev: Event, index: number, campo: 'cantidad' | 'precio' | 'total'): void {
    ev.preventDefault();
    this.avanzarDesde(index, campo);
  }

  private avanzarDesde(index: number, desde: 'producto' | 'cantidad' | 'precio' | 'total'): void {
    this.avanzandoCaptura = true;
    try {
      const l = this.lineas[index];
      if (!l) {
        this.agregarLinea();
        return;
      }
      if (desde === 'producto') {
        this.enfocarCaptura(index, 'cantidad');
        return;
      }
      if (desde === 'cantidad' && this.permitePrecioManual(l)) {
        this.enfocarCampoId('dom-precio-' + l.key);
        return;
      }
      if ((desde === 'cantidad' || desde === 'precio') && this.esMayoreo(l) && !this.tienePrecioManual(l)) {
        this.enfocarCampoId('dom-total-' + l.key);
        return;
      }
      const irA = index + 1;
      if (irA >= this.lineas.length) {
        this.agregarLinea();
        return;
      }
      this.enfocarCaptura(irA, 'producto');
    } finally {
      queueMicrotask(() => {
        this.avanzandoCaptura = false;
      });
    }
  }

  private autosCaptura(): ProductoAutocompleteComponent[] {
    return (this.prodAutos?.toArray() || []).filter((a) => !!a.inputName?.startsWith('domProd'));
  }

  /** Siguiente / foco nativo: scroll mínimo (producto no se va arriba). */
  onCampoFocus(ev: FocusEvent): void {
    const t = ev.target;
    if (!(t instanceof HTMLInputElement)) return;
    const forceTop =
      t.id.startsWith('dom-cant-') ||
      t.id.startsWith('dom-precio-') ||
      t.id.startsWith('dom-total-');
    scrollCampoCaptura(t, { forceTop });
    if (esMovilTactil()) {
      setTimeout(() => scrollCampoCaptura(t, { forceTop }), 200);
    }
  }

  /**
   * Tras Nota, el teclado a veces salta el producto (readonly anti-autofill)
   * y cae en cantidad. Si aún no hay producto, devolver el foco ahí.
   * No interferir durante Enter/Siguiente (avanzandoCaptura).
   */
  onCantidadFocus(ev: FocusEvent, index: number): void {
    if (this.avanzandoCaptura) {
      this.onCampoFocus(ev);
      return;
    }
    const l = this.lineas[index];
    if (l && l.productoId == null) {
      ev.preventDefault();
      (ev.target as HTMLInputElement).blur();
      this.enfocarCaptura(index, 'producto');
      return;
    }
    this.onCampoFocus(ev);
  }

  /**
   * @param opts.desdeHead Cliente/Fecha → Producto: compactar sticky antes del scroll
   * (el head no cuenta como línea; si no, el producto queda pegado arriba).
   */
  private enfocarCaptura(
    index: number,
    campo: 'producto' | 'cantidad',
    opts?: { desdeHead?: boolean }
  ): void {
    const lineaKey = this.lineas[index]?.key;
    if (lineaKey != null) this.activarLineaModo(lineaKey);

    if (campo === 'cantidad') {
      if (lineaKey != null) {
        this.enfocarCampoId('dom-cant-' + lineaKey, () => this.autosCaptura()[index]?.focus(), true);
        return;
      }
    }

    const tecladoYa =
      capturaTecladoAbierto(80) || (!!opts?.desdeHead && esMovilTactil());
    if (tecladoYa) {
      this.tecladoAbierto = true;
      document.body.classList.add('captura-teclado');
    }
    this.cdr.detectChanges();
    this.autosCaptura()[index]?.focus();
    const pinBajoDock = tecladoYa;
    const scrollProd = () => {
      const key = this.lineas[index]?.key;
      const input =
        (key != null &&
          (document.querySelector(
            `#dom-linea-${key} app-producto-autocomplete input`
          ) as HTMLInputElement | null)) ||
        null;
      if (input) {
        if (document.activeElement !== input) {
          input.readOnly = false;
          input.focus({ preventScroll: true });
        }
        scrollCampoCaptura(input, { forceTop: pinBajoDock });
      } else {
        const linea = document.getElementById('dom-linea-' + (key ?? ''));
        if (linea) scrollEnMain(linea, { belowSticky: true, prefer: pinBajoDock ? 'upper' : 'min' });
      }
    };
    // Tras compactar head, esperar un frame para medir la franja real (solo modos).
    requestAnimationFrame(() => {
      scrollProd();
      this.programarScrollSolo(scrollProd);
    });
  }

  private enfocarCampoId(id: string, fallback?: () => void, desdeProducto = false): void {
    this.cdr.detectChanges();
    const applyFocus = (): boolean => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el || !elementoVisible(el)) {
        fallback?.();
        return false;
      }
      // Primero foco (mantén teclado); scroll suave si venimos de producto.
      el.focus({ preventScroll: true });
      if (!esMovilTactil()) el.select();
      scrollCampoCaptura(el, { forceTop: !desdeProducto });
      return true;
    };
    applyFocus();
    this.programarScrollSolo(() => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el) return;
      if (document.activeElement !== el) {
        el.focus({ preventScroll: true });
      }
      scrollCampoCaptura(el, { forceTop: !desdeProducto });
    });
  }

  private programarScrollSolo(fn: () => void): void {
    if (this.focusTimer != null) clearTimeout(this.focusTimer);
    if (this.focusTimer2 != null) clearTimeout(this.focusTimer2);
    if (this.focusTimer3 != null) clearTimeout(this.focusTimer3);
    this.focusTimer = setTimeout(fn, 50);
    this.focusTimer2 = setTimeout(fn, esMovilTactil() ? 200 : 220);
    this.focusTimer3 = esMovilTactil() ? setTimeout(fn, 420) : null;
  }

  private focusById(id: string): boolean {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (!el || !elementoVisible(el)) return false;
    const forceTop =
      id.startsWith('dom-cant-') || id.startsWith('dom-precio-') || id.startsWith('dom-total-');
    scrollCampoCaptura(el, { forceTop });
    el.focus({ preventScroll: true });
    if (!esMovilTactil()) el.select();
    return true;
  }

  private bodyDesdeForm() {
    const lineas = this.lineasValidas().map((l) => ({
      productoId: l.productoId,
      tipoVenta: this.tipoVentaEfectivo(l),
      cantidad: Number(l.cantidad),
      total: this.totalEstimado(l),
      pagoTarjeta: !!l.pagoTarjeta && !this.esSinCobro(l),
    }));
    return {
      fecha: this.fecha,
      cliente: this.cliente.trim() || null,
      telefono: null as string | null,
      nota: null as string | null,
      lineas,
    };
  }

  guardar(): void {
    this.error = '';
    this.ok = '';
    const lineas = this.lineasValidas();
    if (!this.validarFechaPedido()) return;
    if (lineas.length === 0) {
      this.error = 'Agrega al menos un producto';
      return;
    }
    if (this.hayExcesoStock) {
      this.error =
        'Hay cantidades mayores al stock. Revisa Inventario, Surtir, Entradas o Preparar.';
      return;
    }
    for (const l of lineas) {
      if (l.modo === 'MAYOREO' && (this.totalEstimado(l) == null || this.totalEstimado(l)! <= 0)) {
        this.error = 'En mayoreo indica precio o total';
        return;
      }
    }
    this.guardando = true;
    const body = this.bodyDesdeForm();
    const req$ =
      this.editandoId != null
        ? this.api.actualizarDomicilio(this.editandoId, body)
        : this.api.crearDomicilio(body);
    req$.subscribe({
      next: (p) => {
        const esNuevo = this.editandoId == null;
        this.guardando = false;
        this.ok = esNuevo
          ? 'Pedido guardado como pendiente'
          : p.estado === 'ENTREGADA'
            ? 'Domicilio entregado actualizado (ventas recalculadas)'
            : 'Pedido actualizado';
        this.editandoId = null;
        this.cliente = '';
        this.fecha = this.hoyLocal();
        this.resetLineas();
        this.cargar();
        this.cdr.detectChanges();
        this.enfocarCaptura(0, 'producto');
        // Solo al crear: una imagen para WhatsApp. En ediciones no vuelve a mandar.
        if (esNuevo) {
          void this.compartirPedido(p);
        }
      },
      error: (e) => {
        this.guardando = false;
        this.error = e.error?.error || 'No se pudo guardar';
      },
    });
  }

  editar(p: PedidoDomicilio): void {
    this.error = '';
    this.ok = '';
    this.editandoId = p.id;
    this.fecha = p.fecha;
    this.cliente = p.cliente || '';
    this.lineas = p.items.map((it) => {
      const modo: ModoVenta =
        it.tipoVenta === 'MAYOREO'
          ? 'MAYOREO'
          : it.tipoVenta === 'PESOS'
            ? 'PESOS'
            : it.tipoVenta === 'MUESTRA'
              ? 'MUESTRA'
              : it.tipoVenta === 'CASA'
                ? 'CASA'
                : 'MENUDEO';
      const cant = Number(it.cantidad);
      const tot = Number(it.total);
      const unit = cant > 0 ? Math.round((tot / cant) * 100) / 100 : null;
      return {
        key: this.nextKey++,
        modo,
        productoId: it.productoId,
        cantidad: cant,
        precioManual: modo === 'MAYOREO' ? unit : null,
        total: modo === 'MAYOREO' ? tot : null,
        pagoTarjeta: !!it.pagoTarjeta,
      };
    });
    if (!this.lineas.length) this.resetLineas();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    this.cdr.detectChanges();
  }

  cancelarEdicion(): void {
    this.editandoId = null;
    this.cliente = '';
    this.fecha = this.hoyLocal();
    this.resetLineas();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.editandoId != null) this.cancelarEdicion();
  }

  async compartirPedido(p: PedidoDomicilio): Promise<void> {
    this.compartiendoId = p.id;
    this.error = '';
    try {
      const modo = await compartirTicketWhatsApp({
        cliente: p.cliente,
        telefonoCliente: p.telefono,
        fechaIso: p.fecha,
        fecha: formatFechaDmY(p.fecha),
        total: Number(p.total) || 0,
        nota: p.nota,
        lineas: (p.items || []).map((it) => ({
          nombre: it.productoNombre || 'Producto',
          detalle: `${Number(it.cantidad)} · ${it.tipoVentaLabel}`,
          total: Number(it.total) || 0,
        })),
      });
      this.ok =
        modo === 'compartido'
          ? 'Elige el chat. Mensaje listo para pegar (¿pago exacto?).'
          : 'Imagen descargada. Mensaje en el portapapeles (¿pago exacto?).';
    } catch (e: unknown) {
      this.error = e instanceof Error ? e.message : 'No se pudo generar la imagen';
    } finally {
      this.compartiendoId = null;
      this.cdr.detectChanges();
    }
  }

  abrirEntrega(p: PedidoDomicilio): void {
    this.error = '';
    this.entregaPedido = p;
    this.entregaPagaCon = null;
    const todoTarjeta =
      (p.items || []).length > 0 && (p.items || []).every((it) => !!it.pagoTarjeta);
    this.entregaTarjeta = todoTarjeta;
    if (todoTarjeta) {
      this.entregaPagaCon = Number(p.total) || 0;
    }
  }

  cerrarEntrega(): void {
    this.entregaPedido = null;
    this.entregaPagaCon = null;
    this.entregaTarjeta = false;
    this.entregando = false;
  }

  get entregaTotal(): number {
    return Number(this.entregaPedido?.total) || 0;
  }

  get entregaCambio(): number | null {
    if (this.entregaTarjeta) return 0;
    const paga = Number(this.entregaPagaCon);
    if (!Number.isFinite(paga) || paga <= 0) return null;
    return Math.round((paga - this.entregaTotal) * 100) / 100;
  }

  get puedeConfirmarEntrega(): boolean {
    if (!this.entregaPedido) return false;
    if (this.entregaTarjeta) return true;
    const paga = Number(this.entregaPagaCon);
    return Number.isFinite(paga) && paga + 0.001 >= this.entregaTotal;
  }

  setEntregaTarjeta(v: boolean): void {
    this.entregaTarjeta = v;
    if (v) {
      this.entregaPagaCon = this.entregaTotal;
    } else {
      this.entregaPagaCon = null;
    }
  }

  confirmarEntrega(): void {
    if (!this.entregaPedido || !this.puedeConfirmarEntrega) return;
    const p = this.entregaPedido;
    this.entregando = true;
    // fecha = día de entrega (auditoría). La venta usa la fecha de levantamiento del pedido.
    this.api
      .entregarDomicilio(p.id, { fecha: this.hoyLocal(), pagoTarjeta: this.entregaTarjeta })
      .subscribe({
      next: () => {
        this.entregando = false;
        this.cerrarEntrega();
        if (this.editandoId === p.id) this.cancelarEdicion();
        this.ok = `Entregado. Venta registrada con fecha del pedido (${formatFechaDmY(p.fecha)}).`;
        this.cargar();
      },
      error: (e) => {
        this.entregando = false;
        this.error = e.error?.error || 'No se pudo entregar';
      },
    });
  }

  /** Periodo abierto + cada corte cerrado (más reciente primero). */
  get periodos(): PeriodoDom[] {
    const opts: PeriodoDom[] = [];
    const hoy = this.hoyLocal();
    const fechaInicio = this.caja?.fechaInicio || null;
    const fechaFin = this.caja?.fechaFin || hoy;

    if (fechaInicio) {
      opts.push({
        id: 'actual',
        chip: 'Actual',
        rango: `${formatFechaDmY(fechaInicio)} → ${formatFechaDmY(fechaFin)}`,
        desde: fechaInicio,
        hasta: fechaFin,
      });
    }

    const cortes = [...(this.caja?.fechasCorte || [])].sort((a, b) => b.localeCompare(a));
    const asc = [...cortes].sort((a, b) => a.localeCompare(b));
    for (const hasta of cortes) {
      const idx = asc.indexOf(hasta);
      const desde = idx > 0 ? this.sumarDias(asc[idx - 1], 1) : INICIO_HISTORICO;
      opts.push({
        id: hasta,
        chip: formatFechaDmY(hasta),
        rango: `${formatFechaDmY(desde)} → ${formatFechaDmY(hasta)}`,
        desde,
        hasta,
      });
    }

    if (!opts.length) {
      opts.push({
        id: 'actual',
        chip: 'Actual',
        rango: `hasta ${formatFechaDmY(hoy)}`,
        desde: INICIO_HISTORICO,
        hasta: hoy,
      });
    }
    return opts;
  }

  get periodoActivo(): PeriodoDom {
    return this.periodos.find((p) => p.id === this.periodoId) || this.periodos[0];
  }

  get cortesDisponibles(): PeriodoDom[] {
    return this.periodos.filter((p) => p.id !== 'actual');
  }

  get labelPeriodo(): string {
    const p = this.periodoActivo;
    if (!p) return '';
    return p.id === 'actual' ? `Periodo actual · ${p.rango}` : `Corte ${p.chip} · ${p.rango}`;
  }

  /** Entregados cuyo pedido se levantó en el periodo/corte seleccionado. */
  get entregadosDelPeriodo(): PedidoDomicilio[] {
    const per = this.periodoActivo;
    if (!per) return [];
    return this.todosPedidos
      .filter(
        (p) =>
          p.estado === 'ENTREGADA' &&
          p.fecha >= per.desde &&
          p.fecha <= per.hasta
      )
      .sort((a, b) => {
        const fe = (b.fechaEntrega || b.fecha).localeCompare(a.fechaEntrega || a.fecha);
        if (fe !== 0) return fe;
        return (b.id || 0) - (a.id || 0);
      });
  }

  get totalEntregadosPeriodo(): number {
    return this.entregadosDelPeriodo.reduce((s, p) => s + (Number(p.total) || 0), 0);
  }

  seleccionarPeriodo(id: string): void {
    this.periodoId = id;
    if (id !== 'actual') this.mostrarCortes = true;
  }

  toggleCortes(): void {
    this.mostrarCortes = !this.mostrarCortes;
  }

  async cancelar(p: PedidoDomicilio): Promise<void> {
    const ok = await this.confirmDlg.ask('¿Cancelar este pedido pendiente?', {
      confirmarTexto: 'Cancelar pedido',
    });
    if (!ok) return;
    this.api.cancelarDomicilio(p.id).subscribe({
      next: () => {
        this.ok = 'Pedido cancelado';
        if (this.editandoId === p.id) this.cancelarEdicion();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo cancelar'),
    });
  }

  async eliminar(p: PedidoDomicilio): Promise<void> {
    const entregado = p.estado === 'ENTREGADA';
    const ok = await this.confirmDlg.ask(
      entregado
        ? `¿Eliminar el domicilio #${p.id} entregado? También se borran las ventas ligadas.`
        : '¿Eliminar este pedido?',
      { confirmarTexto: 'Eliminar' }
    );
    if (!ok) return;
    this.api.eliminarDomicilio(p.id).subscribe({
      next: () => {
        this.ok = entregado ? 'Domicilio y ventas eliminados' : 'Pedido eliminado';
        if (this.editandoId === p.id) this.cancelarEdicion();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo eliminar'),
    });
  }
}
