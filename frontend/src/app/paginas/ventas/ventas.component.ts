import { DineroDirective } from '../../dinero.directive';
import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  QueryList,
  ViewChild,
  ViewChildren,
} from '@angular/core';
import { CommonModule, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ApiService } from '../../api.service';
import { CapturaDraftService } from '../../captura-draft.service';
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
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import { ClearableDirective } from '../../clearable.directive';
import { SoloNumerosDirective } from '../../solo-numeros.directive';
import { InventarioItem, MODOS_VENTA, ModoVenta, TipoVenta, Venta, Promocion } from '../../modelos';
import { ProductoAutocompleteComponent } from '../../producto-autocomplete.component';
import { FechaDmYPipe, formatFechaDmY } from '../../fecha-dmy.pipe';
import { FechaDiaComponent } from '../../fecha-dia.component';
import { PullRefreshService } from '../../pull-refresh.service';
import { alinearLineasCaptura, capturaEsMovil, capturaLineasVacias, capturaBreakpointCambio, capturaTieneFocoEnCampo, PaginacionEstado } from '../../paginacion.util';
import { PaginadorComponent } from '../../paginador.component';
import { coincideBusqueda } from '../../buscar-texto.util';
import { compartirTicketVenta } from '../../ticket-whatsapp.util';
import { RouterLink } from '@angular/router';
import { precioPromo } from '../../promocion.util';

interface LineaVenta {
  key: number;
  /** Captura en UI; Menudeo se resuelve a Litros/Pieza según el producto. */
  modo: ModoVenta;
  productoId: number | null;
  cantidad: number | null;
  precioManual: number | null;
  total: number | null;
  pagoTarjeta: boolean;
  /**
   * Productos con bastón: true = solo cabeza; false = armado (cabeza+bastón).
   * null = no aplica.
   */
  soloCabeza: boolean | null;
}

type FormEditVenta = {
  fecha: string;
  productoId: number | null;
  modo: ModoVenta;
  cantidad: number | null;
  precioManual: number | null;
  total: number | null;
  pagoTarjeta: boolean;
  soloCabeza: boolean | null;
};

type DraftVentas = {
  fecha: string;
  lineas: Omit<LineaVenta, 'key'>[];
  nextKey: number;
};

@Component({
  selector: 'app-ventas',
  standalone: true,
  imports: [
    CommonModule,
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
    ProductoAutocompleteComponent,
    FechaDmYPipe,
    FechaDiaComponent, PageAlertsComponent,
    ClearableDirective,
    SoloNumerosDirective, DineroDirective,
    PaginadorComponent,
  ],
  templateUrl: './ventas.component.html',
  styleUrl: './ventas.component.scss',
})
export class VentasComponent implements OnInit, OnDestroy {
  private static readonly DRAFT = 'ventas';

  ventas: Venta[] = [];
  productos: InventarioItem[] = [];
  modos = MODOS_VENTA;
  error = '';
  ok = '';
  filtro = '';
  /** Texto del buscador; el filtro de lista se aplica con debounce. */
  filtroTexto = '';
  /** Resultados filtrados (cache). */
  filtradas: Venta[] = [];
  /** Ids de la última línea de cada folio/día (único botón ticket + etiqueta folio). */
  private ticketFolioIds = new Set<number>();
  pagHist = new PaginacionEstado<Venta>();
  /** Historial: solo el día de la fecha de captura, o todo. */
  soloHoy = true;
  guardando = false;
  /** Id de venta cuyo ticket se está generando. */
  ticketVentaId: number | null = null;
  fecha = this.hoyLocal();
  fechaMin: string | null = null;
  fechaUltimoCorte: string | null = null;
  private fechasCorte = new Set<string>();
  private idMarcadoresCorte = new Set<number>();
  lineas: LineaVenta[] = [];
  /** Línea cuyo tipo de venta se muestra fijo (móvil, bajo fecha/totales). */
  lineaModoKey: number | null = null;
  /** Compacta sticky (fecha/totales) para dejar ver producto/cantidad. */
  tecladoAbierto = false;
  /** Evita pelear con foco durante Enter/Siguiente entre campos. */
  private avanzandoCaptura = false;
  private nextKey = 1;
  private pullSub?: Subscription;
  private tecladoCleanup?: () => void;
  private tecladoUiTimer: ReturnType<typeof setTimeout> | null = null;
  private filtroTimer: ReturnType<typeof setTimeout> | null = null;
  private draftTimer: ReturnType<typeof setTimeout> | null = null;
  private focusTimer: ReturnType<typeof setTimeout> | null = null;
  private focusTimer2: ReturnType<typeof setTimeout> | null = null;
  private focusTimer3: ReturnType<typeof setTimeout> | null = null;
  /** Timers de scroll al pulsar «+»; hay que cancelarlos al salir de la ruta. */
  private scrollTimers: ReturnType<typeof setTimeout>[] = [];
  private idsPreparables = new Set<number>();
  private capturaMovil = capturaEsMovil();

  @ViewChild('capturaPanel') capturaPanel?: ElementRef<HTMLElement>;
  @ViewChild('listaHistorial') listaHistorial?: ElementRef<HTMLElement>;
  @ViewChildren(ProductoAutocompleteComponent) prodAutos!: QueryList<ProductoAutocompleteComponent>;

  promociones: Promocion[] = [];
  editandoId: number | null = null;
  formEdit: FormEditVenta = this.formEditVacio();
  guardandoEdit = false;
  errorEdit = '';

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService,
    private cdr: ChangeDetectorRef,
    private pullRefresh: PullRefreshService,
    private drafts: CapturaDraftService
  ) {}

  hoyLocal(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  get fechaMax(): string {
    return this.hoyLocal();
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
    const hoy = this.hoyLocal();
    if (this.fecha > hoy) this.fecha = hoy;
    if (this.fechaMin && this.fecha < this.fechaMin) this.fecha = this.fechaMin;
  }

  ngOnInit(): void {
    this.drafts.restaurarCampos('ventas-edicion', this);
    if (!this.restaurarBorrador()) this.resetLineas(capturaLineasVacias());
    this.alinearLineasViewport();
    this.cargar();
    this.pullSub = this.pullRefresh.refresh$.subscribe(() => this.cargar());
    this.tecladoCleanup = observarTecladoCaptura(() => this.actualizarStickyTeclado(true));
  }

  /** Compacta sticky solo con teclado + foco en línea de captura. */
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
      // Salto producto→cantidad: el foco sigue en captura; no anclar ni bajar scroll.
      if (focoEnCapturaLinea()) {
        this.tecladoAbierto = capturaTecladoAbierto();
        document.body.classList.toggle('captura-teclado', this.tecladoAbierto);
        this.cdr.detectChanges();
        return;
      }
      // Retrasar quitar captura-teclado: si no, el Guardar se mueve y come el 1.er toque.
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
        ae.id.startsWith('cant-') || ae.id.startsWith('precio-') || ae.id.startsWith('total-');
      requestAnimationFrame(() => {
        scrollCampoCaptura(ae, { forceTop });
        setTimeout(() => scrollCampoCaptura(ae, { forceTop }), 120);
        setTimeout(() => scrollCampoCaptura(ae, { forceTop }), 280);
      });
    }
  }

  onGuardarTouchEnd(ev: TouchEvent): void {
    if (this.guardando || this.lineasConDatos === 0 || this.hayExcesoStock) return;
    capturaCtaTouchEnd(ev, () => void this.guardarTodas());
  }

  /** Tras cerrar teclado: scroll cómodo a la línea activa o la última venta. */
  private anclarLineaTrasTeclado(): void {
    if (!capturaPaginaVisible()) return;
    if (capturaTecladoAbierto()) return;
    if (focoEnCapturaLinea()) return;
    const key =
      this.lineaModoKey ??
      this.lineas[this.lineas.length - 1]?.key ??
      null;
    if (key == null) return;
    const linea = document.getElementById('linea-' + key);
    if (!linea) return;
    this.activarLineaModo(key);
    scrollLineaCapturaComfort(linea);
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
    // Esperar al nuevo foco (producto→cantidad) antes de decidir si cerró teclado.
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
      'ventas-edicion',
      this,
      ['editandoId', 'formEdit'],
      this.guardandoEdit
    );
    this.tecladoCleanup?.();
    this.tecladoCleanup = undefined;
    if (this.tecladoUiTimer != null) {
      clearTimeout(this.tecladoUiTimer);
      this.tecladoUiTimer = null;
    }
    document.body.classList.remove('captura-teclado');
    this.persistirBorrador();
    this.pullSub?.unsubscribe();
    if (this.filtroTimer != null) clearTimeout(this.filtroTimer);
    if (this.draftTimer != null) clearTimeout(this.draftTimer);
    this.limpiarTimersCaptura();
  }

  private limpiarTimersCaptura(): void {
    if (this.focusTimer != null) clearTimeout(this.focusTimer);
    if (this.focusTimer2 != null) clearTimeout(this.focusTimer2);
    if (this.focusTimer3 != null) clearTimeout(this.focusTimer3);
    this.focusTimer = null;
    this.focusTimer2 = null;
    this.focusTimer3 = null;
    for (const t of this.scrollTimers) clearTimeout(t);
    this.scrollTimers = [];
  }

  private programarScroll(fn: () => void, ms: number): void {
    const t = setTimeout(() => {
      this.scrollTimers = this.scrollTimers.filter((x) => x !== t);
      fn();
    }, ms);
    this.scrollTimers.push(t);
  }

  @HostListener('window:resize')
  onResizeCaptura(): void {
    if (capturaTieneFocoEnCampo()) return;
    const { cambio, movil } = capturaBreakpointCambio(this.capturaMovil);
    if (!cambio) return;
    this.capturaMovil = movil;
    this.alinearLineasViewport();
  }

  private alinearLineasViewport(): void {
    this.lineas = alinearLineasCaptura(
      this.lineas,
      (l) => !this.tieneDatos(l),
      () => this.nuevaLinea()
    );
  }

  @HostListener('window:pagehide')
  onPageHide(): void {
    capturaGuardarScrollMain();
    this.limpiarTimersCaptura();
    this.persistirBorrador();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (!capturaPaginaVisible()) {
      capturaGuardarScrollMain();
      this.limpiarTimersCaptura();
      this.persistirBorrador();
      return;
    }
    capturaRestaurarScrollMain();
  }

  private rebuildFiltradas(reset = false): void {
    const q = this.filtro.trim();
    const qLower = q.toLowerCase();
    const sinCasa = this.ventas.filter((v) => v.tipoVenta !== 'CASA');
    let base = sinCasa;
    if (this.soloHoy) {
      base = base.filter((v) => v.fecha === this.fecha);
    }
    if (q) {
      const folioQ = Number(q.replace(/^#/, ''));
      const buscaDom =
        'domicilio'.startsWith(qLower) || qLower === 'dom' || qLower === 'domi';
      base = base.filter((v) => {
        const nom = coincideBusqueda(v.productoNombre, q);
        const folioHit =
          Number.isFinite(folioQ) && folioQ > 0 && v.folio != null && Number(v.folio) === folioQ;
        const domHit = buscaDom && this.esVentaDomicilio(v);
        return nom || folioHit || String(v.folio ?? '').includes(qLower) || domHit;
      });
    }
    this.filtradas = [...base].sort((a, b) => {
      const porFecha = b.fecha.localeCompare(a.fecha);
      return porFecha !== 0 ? porFecha : b.id - a.id;
    });
    this.recalcularTicketFolioIds();
    this.pagHist.setItems(this.filtradas, reset);
  }

  /** Una sola fila por folio del día: la última línea del ticket (mayor id = arriba en la lista). */
  private recalcularTicketFolioIds(): void {
    const best = new Map<string, number>();
    // Lista va fecha↓ id↓: la última del ticket queda arriba (Axion, etc.).
    for (const v of this.filtradas) {
      if (v.folio == null) {
        best.set(`id:${v.id}`, v.id);
        continue;
      }
      const key = `${v.fecha}|${Number(v.folio)}`;
      const prev = best.get(key);
      if (prev == null || v.id > prev) best.set(key, v.id);
    }
    this.ticketFolioIds = new Set(best.values());
  }

  onFiltroTexto(value: string): void {
    this.filtroTexto = value;
    if (this.filtroTimer != null) clearTimeout(this.filtroTimer);
    this.filtroTimer = setTimeout(() => {
      this.filtroTimer = null;
      this.filtro = this.filtroTexto;
      this.rebuildFiltradas(true);
    }, 200);
  }

  aplicarBusqueda(): void {
    if (this.filtroTimer != null) {
      clearTimeout(this.filtroTimer);
      this.filtroTimer = null;
    }
    this.filtro = this.filtroTexto;
    this.rebuildFiltradas(true);
    if (typeof document !== 'undefined') {
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    setTimeout(() => this.scrollHistorial(), 50);
  }

  onBuscarEnter(ev: Event): void {
    ev.preventDefault();
    this.aplicarBusqueda();
  }

  setSoloHoy(val: boolean): void {
    this.soloHoy = val;
    this.rebuildFiltradas(true);
  }

  onFechaChange(): void {
    if (this.soloHoy) this.rebuildFiltradas(true);
    this.programarBorrador();
  }

  paginaAnterior(): void {
    if (!this.pagHist.anterior()) return;
    this.scrollHistorial();
  }

  paginaSiguiente(): void {
    if (!this.pagHist.siguiente()) return;
    this.scrollHistorial();
  }

  private scrollHistorial(): void {
    const irArriba = () => {
      const ancla =
        this.listaHistorial?.nativeElement || document.getElementById('ventas-hist-top');
      if (!ancla) return;
      ancla.querySelectorAll('.table-wrap, .hist-cards').forEach((el) => {
        if (el instanceof HTMLElement) el.scrollTop = 0;
      });
      const main = document.querySelector('main') as HTMLElement | null;
      if (main) {
        const y =
          ancla.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 8;
        main.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
      } else {
        ancla.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    };
    setTimeout(irArriba, 0);
    setTimeout(irArriba, 80);
    setTimeout(irArriba, 200);
  }

  /** Hay ventas en el filtro de día/todas (sin buscar). */
  get hayVentasParaBuscar(): boolean {
    const sinCasa = this.ventas.filter((v) => v.tipoVenta !== 'CASA');
    if (this.soloHoy) {
      return sinCasa.some((v) => v.fecha === this.fecha);
    }
    return sinCasa.length > 0;
  }

  /** Suma de ventas del día de captura (ya guardadas). */
  get totalVentasDia(): number {
    return (
      Math.round(
        this.ventas
          .filter((v) => v.tipoVenta !== 'CASA' && v.fecha === this.fecha)
          .reduce((s, v) => s + (Number(v.total) || 0), 0) * 100
      ) / 100
    );
  }

  /** Total del ticket en captura (aún no guardado). */
  get totalTicket(): number {
    return this.lineas.reduce((s, l) => {
      if (!this.tieneDatos(l) || l.productoId == null) return s;
      const t = this.totalEstimado(l);
      return s + (t != null ? t : 0);
    }, 0);
  }

  get lineasConDatos(): number {
    return this.lineas.filter((l) => this.tieneDatos(l) && l.productoId != null).length;
  }

  get etiquetaGuardar(): string {
    if (this.guardando) return 'Guardando…';
    const pendientes = this.lineas.filter((l) => this.tieneDatos(l) && l.productoId != null);
    const soloCasa = pendientes.length > 0 && pendientes.every((l) => l.modo === 'CASA');
    if (soloCasa) {
      return pendientes.length <= 1 ? 'Registrar uso en casa' : 'Registrar usos en casa';
    }
    const soloMuestra = pendientes.length > 0 && pendientes.every((l) => l.modo === 'MUESTRA');
    if (soloMuestra) {
      const costo = this.costoTicketSinCobro;
      const base = pendientes.length <= 1 ? 'Registrar muestra' : 'Registrar muestras';
      return costo > 0 ? `${base} · nos cuesta $${costo.toFixed(2)}` : base;
    }
    const base = pendientes.length <= 1 ? 'Guardar venta' : 'Guardar ventas';
    return `${base} · $${this.fmtCobro(this.totalTicket)}`;
  }

  /** Costo de compra de muestras/casa en el ticket (no se cobra, sí se pierde). */
  get costoTicketSinCobro(): number {
    return (
      Math.round(
        this.lineas.reduce((s, l) => {
          if (!this.tieneDatos(l) || l.productoId == null || !this.esSinCobro(l)) return s;
          const c = this.costoEstimado(l);
          return s + (c != null ? c : 0);
        }, 0) * 100
      ) / 100
    );
  }

  productoDe(l: LineaVenta): InventarioItem | undefined {
    return this.productos.find((x) => x.id === l.productoId);
  }

  productoPorId(id: number | null | undefined): InventarioItem | undefined {
    if (id == null) return undefined;
    return this.productos.find((x) => x.id === id);
  }

  /** Producto de la lista Armar (escoba/jalador). */
  esProductoArmable(l: LineaVenta): boolean {
    const p = this.productoDe(l);
    return !!p?.usaBaston && !p.esBaston;
  }

  esSoloCabeza(l: LineaVenta): boolean {
    return this.esProductoArmable(l) && l.soloCabeza === true;
  }

  stockDisponible(productoId: number | null, soloCabeza?: boolean | null): number | null {
    if (productoId == null) return null;
    const p = this.productoPorId(productoId);
    if (!p) return null;
    if (p.usaBaston && !p.esBaston) {
      const stock = Number(p.stockActual) || 0;
      const pend = Number(p.pendienteArmar) || 0;
      // Solo cabeza: sueltas + armadas (se desarman solas y el bastón vuelve al inventario).
      if (soloCabeza === true) return Math.max(0, stock);
      const armado = p.stockArmado != null ? Number(p.stockArmado) : NaN;
      if (Number.isFinite(armado)) return Math.max(0, armado);
      return Math.max(0, stock - pend);
    }
    return Number(p.stockActual) || 0;
  }

  /** Detalle sueltas / armadas para la pista de stock. */
  detalleStockCabeza(l: LineaVenta): string | null {
    if (!this.esSoloCabeza(l) || l.productoId == null) return null;
    const p = this.productoPorId(l.productoId);
    if (!p) return null;
    const sueltas = Math.max(0, Number(p.pendienteArmar) || 0);
    const armado =
      p.stockArmado != null
        ? Math.max(0, Number(p.stockArmado) || 0)
        : Math.max(0, (Number(p.stockActual) || 0) - sueltas);
    if (sueltas <= 0 && armado <= 0) return null;
    const bits: string[] = [];
    if (sueltas > 0) bits.push(`${sueltas} suelta${sueltas === 1 ? '' : 's'}`);
    if (armado > 0) bits.push(`${armado} armada${armado === 1 ? '' : 's'} → se desarman`);
    return bits.join(' · ');
  }

  tituloStockLinea(l: LineaVenta): string {
    const n = this.stockDisponibleLinea(l);
    if (n == null) return '';
    const uni = l.modo === 'PESOS' ? this.unidadFisicaDe(l) : this.unidadDe(l);
    const modo = this.esSoloCabeza(l) ? 'cabeza' : this.esProductoArmable(l) ? 'armado' : '';
    const base = `Disponible: ${n} ${uni}${modo ? ' (' + modo + ')' : ''}`.trim();
    const det = this.detalleStockCabeza(l);
    return det ? `${base}. ${det}` : base;
  }

  stockDisponibleLinea(l: LineaVenta): number | null {
    return this.stockDisponible(l.productoId, this.esSoloCabeza(l) ? true : false);
  }

  /**
   * Unidades físicas que pide la línea (en Pesos: $ / menudeo).
   */
  unidadesPedidas(l: LineaVenta): number {
    const cant = Number(l.cantidad);
    if (!Number.isFinite(cant) || cant <= 0) return 0;
    if (l.modo === 'PESOS') {
      const precio = this.precioLista(l);
      if (precio <= 0) return 0;
      return cant / precio;
    }
    return cant;
  }

  /** Otras líneas del mismo producto (cualquier modo). */
  unidadesPedidasOtrosMismoProducto(productoId: number, exceptoIndex: number): number {
    return this.lineas.reduce((s, l, i) => {
      if (i === exceptoIndex || l.productoId !== productoId) return s;
      return s + this.unidadesPedidas(l);
    }, 0);
  }

  /** Otras líneas armadas del mismo producto (no solo cabeza). */
  unidadesPedidasOtrosArmado(productoId: number, exceptoIndex: number): number {
    return this.lineas.reduce((s, l, i) => {
      if (i === exceptoIndex || l.productoId !== productoId) return s;
      if (this.esSoloCabeza(l)) return s;
      return s + this.unidadesPedidas(l);
    }, 0);
  }

  /** Otras líneas solo-cabeza; el exceso sobre sueltas consume armados. */
  unidadesDesarmeOtros(productoId: number, exceptoIndex: number): number {
    const p = this.productoPorId(productoId);
    const sueltas = Math.max(0, Number(p?.pendienteArmar) || 0);
    const cabezasOtros = this.lineas.reduce((s, l, i) => {
      if (i === exceptoIndex || l.productoId !== productoId) return s;
      if (!this.esSoloCabeza(l)) return s;
      return s + this.unidadesPedidas(l);
    }, 0);
    return Math.max(0, cabezasOtros - sueltas);
  }

  excedeStock(l: LineaVenta, index: number): boolean {
    if (l.productoId == null) return false;
    const pedidas = this.unidadesPedidas(l);
    if (pedidas <= 0) return false;
    if (this.esSoloCabeza(l)) {
      const stock = this.stockDisponible(l.productoId, true);
      if (stock == null) return false;
      // Cabeza + armado del ticket compiten por el mismo stock físico.
      return pedidas + this.unidadesPedidasOtrosMismoProducto(l.productoId, index) > stock + 1e-9;
    }
    if (this.esProductoArmable(l)) {
      const stock = this.stockDisponible(l.productoId, false);
      if (stock == null) return false;
      const otros =
        this.unidadesPedidasOtrosArmado(l.productoId, index) +
        this.unidadesDesarmeOtros(l.productoId, index);
      return pedidas + otros > stock + 1e-9;
    }
    const stock = this.stockDisponible(l.productoId, false);
    if (stock == null) return false;
    return pedidas + this.unidadesPedidasOtrosMismoProducto(l.productoId, index) > stock + 1e-9;
  }

  get hayExcesoStock(): boolean {
    return this.lineas.some((l, i) => this.excedeStock(l, i) && this.tieneDatos(l));
  }

  avisoStock(l: LineaVenta, _index: number): string | null {
    if (!this.excedeStock(l, _index)) return null;
    const nombre = this.productoDe(l)?.nombre || 'este producto';
    if (this.esSoloCabeza(l)) {
      return `No hay suficientes cabezas de ${nombre} (sueltas ni armadas).`;
    }
    if (this.esProductoArmable(l)) {
      return `No hay suficientes ${nombre} armados. Arma o vende solo la cabeza.`;
    }
    return `No tienes suficiente ${nombre}.`;
  }

  /** Min/máx según armado o solo cabeza. */
  rangoPrecio(l: LineaVenta): { min: number; max: number } | null {
    const p = this.productoDe(l);
    if (!p) return null;
    if (this.esSoloCabeza(l)) {
      const min = Number(p.precioMinimoCabeza) || 0;
      const max = Number(p.precioMaximoCabeza) || 0;
      if (min <= 0 && max <= 0) return null;
      return { min, max };
    }
    const min = Number(p.precioMinimoSugerido) || 0;
    const max = Number(p.precioMaximoSugerido) || 0;
    if (min <= 0 && max <= 0) return null;
    return { min, max };
  }

  pistaRangoPrecio(l: LineaVenta): string | null {
    const r = this.rangoPrecio(l);
    if (!r) return null;
    const etiqueta = this.esSoloCabeza(l) ? 'Cabeza' : this.esProductoArmable(l) ? 'Armado' : 'Sugerido';
    return `${etiqueta} $${this.fmtMoney(r.min)} – $${this.fmtMoney(r.max)}`;
  }

  /** Placeholder corto del input precio (solo cabeza): min–máx del inventario. */
  pistaPrecioCabeza(l: LineaVenta): string {
    const r = this.rangoPrecio(l);
    if (!r || (r.min <= 0 && r.max <= 0)) return '0';
    const min = this.fmtCobro(r.min);
    const max = this.fmtCobro(r.max);
    return min === max ? min : `${min}–${max}`;
  }

  /** Productos con fórmula de preparación. */
  esPreparable(l: LineaVenta): boolean {
    return l.productoId != null && this.idsPreparables.has(l.productoId);
  }

  unidadDe(l: LineaVenta): string {
    if (l.modo === 'PESOS') return '$';
    const p = this.productoDe(l);
    return p?.vendePor === 'PIEZA' ? 'Pieza' : 'Litro';
  }

  /** Litros o piezas (para «cuánto dar» en modo Pesos). */
  unidadFisicaDe(l: LineaVenta): string {
    const p = this.productoDe(l);
    return p?.vendePor === 'PIEZA' ? 'Pieza' : 'Litro';
  }

  /** En Pesos: cuántas unidades físicas corresponde dar por el monto. */
  cantidadADar(l: LineaVenta): number | null {
    if (l.modo !== 'PESOS') return null;
    const u = this.unidadesPedidas(l);
    return u > 0 ? u : null;
  }

  /** Pesos con monto pero sin menudeo para calcular. */
  pesosSinMenudeo(l: LineaVenta): boolean {
    if (l.modo !== 'PESOS' || l.productoId == null) return false;
    const cant = Number(l.cantidad);
    return Number.isFinite(cant) && cant > 0 && this.precioLista(l) <= 0;
  }

  /** Tipo real que se guarda en BD (menudeo → Litros/Pieza del producto). */
  tipoVentaEfectivo(l: LineaVenta): TipoVenta {
    if (l.modo === 'MENUDEO') {
      return this.productoDe(l)?.vendePor === 'PIEZA' ? 'PIEZA' : 'LITROS';
    }
    return l.modo;
  }

  esMayoreo(l: LineaVenta): boolean {
    return l.modo === 'MAYOREO';
  }

  /** Muestra / Casa: no se cobra, pero sí sale del inventario y tiene costo. */
  esSinCobro(l: LineaVenta): boolean {
    return l.modo === 'MUESTRA' || l.modo === 'CASA';
  }

  esVentaSinCobro(v: Venta): boolean {
    return v.tipoVenta === 'MUESTRA' || v.tipoVenta === 'CASA';
  }

  /** Solo ventas nacidas al entregar un pedido a domicilio. */
  esVentaDomicilio(v: Venta): boolean {
    return v.domicilio === true;
  }

  permitePrecioManual(l: LineaVenta): boolean {
    return l.modo === 'MAYOREO' || this.esSoloCabeza(l);
  }

  muestraPrecioLista(l: LineaVenta): boolean {
    return l.modo === 'MENUDEO' && !this.esSoloCabeza(l);
  }

  tienePrecioManual(l: LineaVenta): boolean {
    return l.precioManual != null && String(l.precioManual) !== '' && Number(l.precioManual) > 0;
  }

  precioLista(l: LineaVenta): number {
    if (this.esSoloCabeza(l)) {
      if (this.tienePrecioManual(l)) return Number(l.precioManual);
      const r = this.rangoPrecio(l);
      if (r && r.min > 0) return r.min;
      return 0;
    }
    const p = this.productoDe(l);
    return p ? this.precioPromoDe(l) ?? (Number(p.precioVentaHoy) || 0) : 0;
  }

  /** Precio de promoción según la fecha de la venta (captura o edición). */
  precioPromoDe(l: LineaVenta): number | null {
    const fecha = l.key === 0 ? this.formEdit.fecha : this.fecha;
    return precioPromo(this.promociones, l.productoId, fecha);
  }

  precioCompraDe(l: LineaVenta): number {
    const p = this.productoDe(l);
    if (!p) return 0;
    if (this.esSoloCabeza(l)) {
      const cabeza = Number(p.precioCompraCabeza);
      if (Number.isFinite(cabeza) && cabeza > 0) return cabeza;
    }
    return Number(p.precioCompra) || 0;
  }

  /** Costo de mercancía (cant × compra) para muestra/casa. */
  costoEstimado(l: LineaVenta): number | null {
    const cant = Number(l.cantidad);
    if (!Number.isFinite(cant) || cant <= 0 || l.productoId == null) return null;
    const compra = this.precioCompraDe(l);
    if (compra <= 0) return null;
    return Math.round(cant * compra * 100) / 100;
  }

  /** Costo histórico de una venta muestra/casa (desde inventario actual). */
  costoVenta(v: Venta): number | null {
    if (v.tipoVenta !== 'MUESTRA' && v.tipoVenta !== 'CASA') return null;
    const p = this.productoPorId(v.productoId);
    if (!p) return null;
    const compra =
      v.soloCabeza && Number(p.precioCompraCabeza) > 0
        ? Number(p.precioCompraCabeza)
        : Number(p.precioCompra) || 0;
    const cant = Number(v.cantidad) || 0;
    if (compra <= 0 || cant <= 0) return null;
    return Math.round(cant * compra * 100) / 100;
  }

  esVentaSoloCabeza(v: Venta): boolean {
    return v.soloCabeza === true;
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

  totalEstimado(l: LineaVenta): number | null {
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
      const unitMay = this.precioUnitarioMayoreo(l);
      return unitMay > 0 ? this.pesoCobro(unitMay * cant) : null;
    }

    if (l.productoId == null) return null;
    if (this.esSoloCabeza(l)) {
      if (!this.tienePrecioManual(l)) return null;
      return this.pesoCobro(Number(l.precioManual) * cant);
    }
    const unit = this.precioLista(l);
    return unit > 0 ? this.pesoCobro(unit * cant) : null;
  }

  precioUnitarioMayoreo(l: LineaVenta): number {
    const p = this.productoDe(l);
    if (!p) return 0;
    const cant = Number(l.cantidad) || 0;
    const menudeo = this.precioPromoDe(l) ?? (Number(p.precioVentaHoy) || 0);
    if (cant >= 10) return Number(p.precioMayoreo10) || menudeo;
    if (cant >= 5) return Number(p.precioMayoreo5) || menudeo;
    return menudeo;
  }

  private fmtMoney(n: number): string {
    return n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /** Muestra cobro: entero o .50 (sin otros centavos). */
  private fmtCobro(n: number): string {
    const v = this.pesoCobro(n);
    return Number.isInteger(v) ? String(v) : v.toFixed(2);
  }

  /** Pista del precio unitario mayoreo (≥5 / ≥10). */
  pistaPrecioMayoreo(l: LineaVenta): string {
    const p = this.productoDe(l);
    if (!p) return 'unitario';
    const m5 = Number(p.precioMayoreo5) || 0;
    const m10 = Number(p.precioMayoreo10) || 0;
    const partes: string[] = [];
    if (m5 > 0) partes.push(`≥5 $${this.fmtMoney(m5)}`);
    if (m10 > 0) partes.push(`≥10 $${this.fmtMoney(m10)}`);
    return partes.length ? partes.join(' · ') : 'unitario';
  }

  /** Pista del total: según cantidad, o totales de referencia 5 L / 10 L. */
  pistaTotalMayoreo(l: LineaVenta): string {
    const p = this.productoDe(l);
    if (!p) return '0';
    const cant = Number(l.cantidad) || 0;
    const m5 = Number(p.precioMayoreo5) || 0;
    const m10 = Number(p.precioMayoreo10) || 0;
    if (cant >= 5) {
      const unit = this.precioUnitarioMayoreo(l);
      if (unit > 0) {
        const tramo = cant >= 10 ? '≥10' : '≥5';
        return `${tramo} ≈ $${this.fmtMoney(unit * cant)}`;
      }
    }
    const partes: string[] = [];
    if (m5 > 0) partes.push(`5L $${this.fmtMoney(m5 * 5)}`);
    if (m10 > 0) partes.push(`10L $${this.fmtMoney(m10 * 10)}`);
    return partes.length ? partes.join(' · ') : '0';
  }

  tituloPistaMayoreo(l: LineaVenta): string {
    const p = this.productoDe(l);
    if (!p) return 'Precios de mayoreo del producto';
    const m5 = Number(p.precioMayoreo5) || 0;
    const m10 = Number(p.precioMayoreo10) || 0;
    const u = p.vendePor === 'PIEZA' ? 'Pieza' : 'Litro';
    const lineas: string[] = [];
    if (m5 > 0) {
      lineas.push(`≥5 ${u}: $${this.fmtMoney(m5)} c/u (5 → $${this.fmtMoney(m5 * 5)})`);
    }
    if (m10 > 0) {
      lineas.push(`≥10 ${u}: $${this.fmtMoney(m10)} c/u (10 → $${this.fmtMoney(m10 * 10)})`);
    }
    lineas.push('Si dejas el precio vacío, se usa el tramo según la cantidad.');
    return lineas.join('\n');
  }

  sugerirTotalMayoreo(l: LineaVenta): void {
    if (!this.esMayoreo(l) || this.tienePrecioManual(l)) return;
    if (l.productoId == null || l.cantidad == null) return;
    const unit = this.precioUnitarioMayoreo(l);
    const cant = Number(l.cantidad);
    if (unit > 0 && cant > 0) {
      l.total = this.pesoCobro(unit * cant);
    }
  }

  get lineaModoActiva(): LineaVenta | null {
    if (this.lineaModoKey == null) return null;
    return this.lineas.find((l) => l.key === this.lineaModoKey) ?? null;
  }

  get indiceLineaModo(): number {
    if (this.lineaModoKey == null) return -1;
    return this.lineas.findIndex((l) => l.key === this.lineaModoKey);
  }

  /** Al enfocar producto/cantidad de una línea, fija sus modos arriba (sin scroll). */
  activarLineaModo(key: number): void {
    if (this.lineaModoKey === key) return;
    this.lineaModoKey = key;
  }

  setModo(l: LineaVenta, modo: ModoVenta): void {
    this.activarLineaModo(l.key);
    const activeId = (document.activeElement as HTMLElement | null)?.id || '';
    const enEstaLinea =
      activeId === `cant-${l.key}` ||
      activeId === `precio-${l.key}` ||
      activeId === `total-${l.key}`;
    l.modo = modo;
    if (this.esSinCobro(l)) l.pagoTarjeta = false;
    if (modo !== 'MAYOREO') {
      l.precioManual = null;
      l.total = null;
    } else {
      this.sugerirTotalMayoreo(l);
    }
    this.programarBorrador();
    if (!enEstaLinea) return;
    this.cdr.detectChanges();
    setTimeout(() => {
      if (activeId.startsWith('precio-') && this.focusById(`precio-${l.key}`)) return;
      if (activeId.startsWith('total-') && this.focusById(`total-${l.key}`)) return;
      this.focusById(`cant-${l.key}`);
    }, 0);
  }

  get lineaEdit(): LineaVenta {
    return {
      key: 0,
      modo: this.formEdit.modo,
      productoId: this.formEdit.productoId,
      cantidad: this.formEdit.cantidad,
      precioManual: this.formEdit.precioManual,
      total: this.formEdit.total,
      pagoTarjeta: this.formEdit.pagoTarjeta,
      soloCabeza: this.formEdit.soloCabeza,
    };
  }

  totalParaGuardar(l: LineaVenta): number | null {
    const tipo = this.tipoVentaEfectivo(l);
    if (this.esSoloCabeza(l) && !this.esSinCobro(l)) {
      const t = this.totalEstimado(l);
      return t != null ? t : null;
    }
    if (tipo === 'LITROS' || tipo === 'PIEZA') return null;
    if (this.tienePrecioManual(l)) {
      const t = this.totalEstimado(l);
      return t != null ? t : null;
    }
    if (tipo === 'MAYOREO' && l.total != null && Number(l.total) > 0) {
      return this.pesoCobro(Number(l.total));
    }
    return null;
  }

  /** Alterna Armado / Solo cabeza en productos de la lista Armar. */
  setSoloCabeza(l: LineaVenta, soloCabeza: boolean): void {
    if (!this.esProductoArmable(l)) return;
    l.soloCabeza = soloCabeza;
    if (!soloCabeza) {
      // Menudeo armado usa precio de lista; limpia manual salvo mayoreo.
      if (l.modo !== 'MAYOREO') l.precioManual = null;
    }
    this.programarBorrador();
  }

  setSoloCabezaEdit(soloCabeza: boolean): void {
    if (!this.esProductoArmable(this.lineaEdit)) return;
    this.formEdit.soloCabeza = soloCabeza;
    if (!soloCabeza && this.formEdit.modo !== 'MAYOREO') {
      this.formEdit.precioManual = null;
    }
  }

  /** Al elegir producto: default Armado si hay stock armado; si no, Solo cabeza. */
  private sincronizarModoArmado(l: LineaVenta): void {
    if (!this.esProductoArmable(l)) {
      l.soloCabeza = null;
      return;
    }
    if (l.soloCabeza == null) {
      const armado = this.stockDisponible(l.productoId, false) || 0;
      const cabezas = this.stockDisponible(l.productoId, true) || 0;
      l.soloCabeza = armado <= 0 && cabezas > 0;
    }
  }

  cargar(): void {
    this.api.promociones().subscribe({
      next: (p) => (this.promociones = p || []),
      // Sin promociones se muestra el precio normal; el servidor recalcula al guardar.
      error: () => (this.promociones = []),
    });
    this.api.ventas().subscribe({
      next: (v) => {
        this.ventas = v;
        this.recalcularMarcadoresCorte();
        this.rebuildFiltradas();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudieron cargar ventas'),
    });
    this.api.inventario().subscribe({ next: (p) => (this.productos = p) });
    this.api.recetas().subscribe({
      next: (lista) => {
        this.idsPreparables = new Set((lista || []).map((r) => r.productoResultadoId));
      },
      error: () => {
        this.idsPreparables = new Set();
      },
    });
    this.api.caja().subscribe({
      next: (c) => {
        this.fechaMin = c.fechaInicio || null;
        this.fechaUltimoCorte =
          c.fechaUltimoCorte || (c.fechaInicio ? this.sumarDias(c.fechaInicio, -1) : null);
        this.fechasCorte = new Set(c.fechasCorte || []);
        this.asegurarFechaValida();
        this.recalcularMarcadoresCorte();
      },
    });
  }

  esRegistroCorte(v: Venta): boolean {
    return this.idMarcadoresCorte.has(v.id);
  }

  private recalcularMarcadoresCorte(): void {
    this.idMarcadoresCorte.clear();
    if (this.fechasCorte.size === 0 || this.ventas.length === 0) return;
    for (const fecha of this.fechasCorte) {
      // Día del corte con ventas → última de ese día.
      // Si ese día no hubo ventas (p. ej. corte el 27 sin movimiento) → última del día anterior con ventas.
      let delDia = this.ventas.filter((v) => v.fecha === fecha);
      if (delDia.length === 0) {
        const anteriores = this.ventas.filter((v) => v.fecha < fecha);
        if (anteriores.length === 0) continue;
        const fechaAnt = anteriores.reduce(
          (max, v) => (v.fecha > max ? v.fecha : max),
          anteriores[0].fecha
        );
        delDia = anteriores.filter((v) => v.fecha === fechaAnt);
      }
      const ultimo = delDia.reduce((a, b) => (a.id > b.id ? a : b));
      this.idMarcadoresCorte.add(ultimo.id);
    }
  }

  agregarLinea(): void {
    this.lineas.push(this.nuevaLinea());
    this.programarBorrador();
    this.cdr.detectChanges();
    const idx = this.lineas.length - 1;
    this.activarLineaModo(this.lineas[idx].key);
    // Foco YA (mismo gesto de Siguiente/+): si se aplaza, Android no abre teclado.
    this.enfocarCaptura(idx, 'producto');
    if (esMovilTactil()) {
      this.programarScroll(() => this.scrollLineaVisible(idx), 120);
      this.programarScroll(() => this.scrollLineaVisible(idx), 280);
    }
  }

  onFechaEnter(_ev?: Event): void {
    this.enfocarCaptura(0, 'producto');
  }

  onProductoEnter(index: number): void {
    this.avanzarDesde(index, 'producto');
  }

  onCampoEnter(ev: Event, index: number, campo: 'cantidad' | 'precio' | 'total'): void {
    ev.preventDefault();
    this.programarBorrador();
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
        this.enfocarCampoId('precio-' + l.key);
        return;
      }
      if ((desde === 'cantidad' || desde === 'precio') && this.esMayoreo(l) && !this.tienePrecioManual(l)) {
        this.enfocarCampoId('total-' + l.key);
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
    return (this.prodAutos?.toArray() || []).filter(
      (a) => !!a.inputName?.startsWith('prod') && !a.inputName.startsWith('edit')
    );
  }

  /** Siguiente / foco nativo: scroll mínimo (sin tirar el producto fuera de vista). */
  onCampoFocus(ev: FocusEvent): void {
    const t = ev.target;
    if (!(t instanceof HTMLInputElement)) return;
    const forceTop = t.id.startsWith('cant-') || t.id.startsWith('precio-') || t.id.startsWith('total-');
    scrollCampoCaptura(t, { forceTop });
    if (esMovilTactil()) {
      setTimeout(() => scrollCampoCaptura(t, { forceTop }), 200);
    }
  }

  private enfocarCaptura(index: number, campo: 'producto' | 'cantidad'): void {
    if (campo === 'cantidad') {
      const key = this.lineas[index]?.key;
      if (key != null) {
        this.enfocarCampoId('cant-' + key, () => this.autosCaptura()[index]?.focus(), true);
        return;
      }
    }
    // Producto: foco síncrono (abre teclado); scroll se puede reintentar.
    this.cdr.detectChanges();
    this.autosCaptura()[index]?.focus();
    const scrollProd = () => {
      const key = this.lineas[index]?.key;
      const input =
        (key != null &&
          (document.querySelector(
            `#linea-${key} app-producto-autocomplete input`
          ) as HTMLInputElement | null)) ||
        null;
      if (input) {
        // Reafirmar foco sin salir del input (por si CD re-puso readonly).
        if (document.activeElement !== input) {
          input.readOnly = false;
          input.focus({ preventScroll: true });
        }
        scrollCampoCaptura(input);
      } else {
        this.scrollLineaVisible(index);
      }
    };
    scrollProd();
    this.programarScrollSolo(scrollProd);
  }

  /** Precio / total / cantidad: foco ya; reintentos solo de scroll. */
  private enfocarCampoId(id: string, fallback?: () => void, desdeProducto = false): void {
    this.cdr.detectChanges();
    const applyFocus = (): boolean => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el || !elementoVisible(el)) {
        fallback?.();
        return false;
      }
      el.focus({ preventScroll: true });
      if (!esMovilTactil()) el.select();
      scrollCampoCaptura(el, { forceTop: !desdeProducto });
      return true;
    };
    applyFocus();
    this.programarScrollSolo(() => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (!el) return;
      if (document.activeElement !== el) el.focus({ preventScroll: true });
      scrollCampoCaptura(el, { forceTop: !desdeProducto });
    });
  }

  /** Reintentos de scroll tras teclado; no retrasan el primer focus. */
  private programarScrollSolo(fn: () => void): void {
    if (this.focusTimer != null) clearTimeout(this.focusTimer);
    if (this.focusTimer2 != null) clearTimeout(this.focusTimer2);
    if (this.focusTimer3 != null) clearTimeout(this.focusTimer3);
    this.focusTimer = setTimeout(fn, 50);
    this.focusTimer2 = setTimeout(fn, esMovilTactil() ? 200 : 220);
    this.focusTimer3 = esMovilTactil() ? setTimeout(fn, 420) : null;
  }

  private scrollLineaVisible(index: number): void {
    if (!capturaPaginaVisible()) return;
    const l = this.lineas[index];
    if (!l) return;
    const linea = document.getElementById('linea-' + l.key);
    if (!linea) return;
    // Mínimo al navegar; pinTop solo hacía falta en móvil al agregar línea.
    scrollEnMain(linea, {
      belowSticky: true,
      prefer: esMovilTactil() ? 'upper' : 'min',
    });
  }

  private focusById(id: string): boolean {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (!el || !elementoVisible(el)) return false;
    const forceTop = id.startsWith('cant-') || id.startsWith('precio-') || id.startsWith('total-');
    scrollCampoCaptura(el, { forceTop });
    el.focus({ preventScroll: true });
    // select() en móvil a veces cierra/reabre el teclado
    if (!esMovilTactil()) el.select();
    return true;
  }

  toggleTarjeta(l: LineaVenta): void {
    if (this.esSinCobro(l)) return;
    l.pagoTarjeta = !l.pagoTarjeta;
    this.programarBorrador();
  }

  private formEditVacio(): FormEditVenta {
    return {
      fecha: this.hoyLocal(),
      productoId: null,
      modo: 'MENUDEO',
      cantidad: null,
      precioManual: null,
      total: null,
      pagoTarjeta: false,
      soloCabeza: null,
    };
  }

  modoDeVenta(v: Venta): ModoVenta {
    if (v.tipoVenta === 'LITROS' || v.tipoVenta === 'PIEZA') return 'MENUDEO';
    return v.tipoVenta as ModoVenta;
  }

  editarVenta(v: Venta): void {
    if (this.esRegistroCorte(v)) return;
    this.editandoId = v.id;
    this.errorEdit = '';
    const modo = this.modoDeVenta(v);
    const cant = Number(v.cantidad);
    const total = Number(v.total);
    const precioManual =
      modo === 'MAYOREO' && cant > 0 && total > 0 ? Math.round((total / cant) * 100) / 100 : null;
    const soloCabeza = !!v.soloCabeza;
    const precioCabeza =
      soloCabeza && modo !== 'MAYOREO' && cant > 0 && total > 0
        ? Math.round((total / cant) * 100) / 100
        : null;
    this.formEdit = {
      fecha: v.fecha,
      productoId: v.productoId,
      modo,
      cantidad: cant,
      precioManual: precioManual ?? precioCabeza,
      total: modo === 'MAYOREO' ? total : null,
      pagoTarjeta: !!v.pagoTarjeta,
      soloCabeza,
    };
    this.scrollAEdicion(v.id);
  }

  cancelarEdicion(): void {
    const id = this.editandoId;
    this.editandoId = null;
    this.formEdit = this.formEditVacio();
    this.errorEdit = '';
    this.guardandoEdit = false;
    if (id != null) this.scrollAEdicion(id);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.editandoId != null) this.cancelarEdicion();
  }

  private scrollAEdicion(id: number): void {
    setTimeout(() => {
      const candidatos = [
        document.getElementById('edit-venta-desk-' + id),
        document.getElementById('edit-venta-movil-' + id),
        document.getElementById('venta-row-' + id),
        document.getElementById('venta-card-' + id),
      ];
      const el = candidatos.find((n) => n != null && this.estaVisible(n));
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
  }

  private estaVisible(el: HTMLElement): boolean {
    if (el.getClientRects().length === 0) return false;
    let n: HTMLElement | null = el;
    while (n) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden') return false;
      n = n.parentElement;
    }
    return true;
  }

  setModoEdit(modo: ModoVenta): void {
    this.formEdit.modo = modo;
    if (modo === 'CASA' || modo === 'MUESTRA') this.formEdit.pagoTarjeta = false;
  }

  guardarEdicion(): void {
    if (this.editandoId == null) return;
    this.errorEdit = '';
    if (!this.formEdit.fecha) {
      this.errorEdit = 'Indica la fecha';
      return;
    }
    if (this.formEdit.fecha > this.hoyLocal()) {
      this.errorEdit = 'No se pueden registrar ventas con fecha futura';
      return;
    }
    if (this.fechaMin && this.formEdit.fecha < this.fechaMin) {
      this.errorEdit = `La fecha debe ser desde ${formatFechaDmY(this.fechaMin)}`;
      return;
    }
    if (this.formEdit.productoId == null) {
      this.errorEdit = 'Elige un producto';
      return;
    }
    const cant = Number(this.formEdit.cantidad);
    if (!Number.isFinite(cant) || cant <= 0) {
      this.errorEdit = 'La cantidad debe ser mayor a 0';
      return;
    }
    const linea: LineaVenta = {
      key: 0,
      modo: this.formEdit.modo,
      productoId: this.formEdit.productoId,
      cantidad: cant,
      precioManual: this.formEdit.precioManual,
      total: this.formEdit.total,
      pagoTarjeta: this.formEdit.pagoTarjeta,
      soloCabeza: this.formEdit.soloCabeza,
    };
    if (this.esSoloCabeza(linea) && !this.esSinCobro(linea) && !this.tienePrecioManual(linea)) {
      this.errorEdit = 'Indica el precio de la cabeza';
      return;
    }
    this.guardandoEdit = true;
    this.api
      .actualizarVenta(this.editandoId, {
        fecha: this.formEdit.fecha,
        productoId: this.formEdit.productoId,
        tipoVenta: this.tipoVentaEfectivo(linea),
        cantidad: cant,
        total: this.totalParaGuardar(linea),
        pagoTarjeta: this.formEdit.pagoTarjeta && !this.esSinCobro(linea),
        soloCabeza: this.esSoloCabeza(linea),
      })
      .subscribe({
        next: () => {
          this.guardandoEdit = false;
          this.cancelarEdicion();
          this.cargar();
        },
        error: (e) => {
          this.guardandoEdit = false;
          this.errorEdit = e.error?.error || 'No se pudo guardar la venta';
        },
      });
  }

  get ticketEnCurso(): boolean {
    return this.hayBorradorUtil();
  }

  async cancelarTicket(): Promise<void> {
    if (!this.hayBorradorUtil()) return;
    const ok = await this.confirmDlg.ask(
      'Se borra todo el ticket. Las ventas ya registradas no se tocan.',
      { titulo: '¿Cancelar esta venta?', confirmarTexto: 'Sí, borrar ticket' }
    );
    if (!ok) return;
    this.error = '';
    this.drafts.clear(VentasComponent.DRAFT);
    this.resetLineas(capturaLineasVacias());
    setTimeout(() => {
      this.capturaPanel?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      this.enfocarCaptura(0, 'producto');
    }, 50);
  }

  quitarLinea(index: number): void {
    if (this.lineas.length <= 1) {
      this.lineas[index] = this.nuevaLinea();
      this.lineaModoKey = this.lineas[0].key;
      this.alinearLineasViewport();
      return;
    }
    const quitada = this.lineas[index]?.key;
    this.lineas.splice(index, 1);
    if (quitada != null && this.lineaModoKey === quitada) {
      const idx = Math.min(index, this.lineas.length - 1);
      this.lineaModoKey = this.lineas[idx]?.key ?? null;
    }
    this.alinearLineasViewport();
  }

  async guardarTodas(): Promise<void> {
    this.error = '';
    if (!this.fecha) {
      this.error = 'Indica la fecha';
      return;
    }
    if (this.fecha > this.hoyLocal()) {
      this.error = 'No se pueden registrar ventas con fecha futura';
      return;
    }
    if (this.fechaUltimoCorte && this.fecha <= this.fechaUltimoCorte) {
      this.error = `No se pueden registrar ventas el ${formatFechaDmY(this.fechaUltimoCorte)} ni antes (ya hubo corte). Usa una fecha desde ${formatFechaDmY(this.fechaMin)}.`;
      return;
    }
    if (this.fechaMin && this.fecha < this.fechaMin) {
      this.error = `La fecha debe ser desde ${formatFechaDmY(this.fechaMin)} (día siguiente al último corte)`;
      return;
    }

    const pendientes = this.lineas.filter((l) => this.tieneDatos(l));
    if (pendientes.length === 0) {
      this.error = 'Agrega al menos una venta';
      return;
    }

    for (const l of pendientes) {
      if (l.cantidad == null || Number(l.cantidad) <= 0) {
        this.error = 'Cada venta necesita cantidad mayor a 0';
        return;
      }
      if (l.productoId == null) {
        this.error = 'Elige un producto del inventario en cada fila';
        return;
      }
      if (this.esMayoreo(l) && !this.tienePrecioManual(l)) {
        if (l.total == null || Number(l.total) <= 0) {
          this.sugerirTotalMayoreo(l);
        }
        if (l.total == null || Number(l.total) <= 0) {
          this.error = 'En mayoreo indica precio unitario, cantidad ≥5 o el total cobrado';
          return;
        }
      }
      if (this.esSoloCabeza(l) && !this.esSinCobro(l) && !this.tienePrecioManual(l)) {
        this.error = 'En solo cabeza indica el precio cobrado';
        return;
      }
    }

    const exceso = this.lineas.findIndex((l, i) => this.excedeStock(l, i) && this.tieneDatos(l));
    if (exceso >= 0) {
      this.error =
        this.avisoStock(this.lineas[exceso], exceso) ||
        'Hay cantidades mayores al stock. Revisa Inventario, Surtir, Entradas o Preparar.';
      return;
    }

    const ok = await this.confirmarTicket(pendientes);
    if (!ok) return;

    this.guardando = true;
    this.error = '';
    this.ok = '';

    this.api
      .crearVentasLote({
        fecha: this.fecha,
        lineas: pendientes.map((l) => ({
          productoId: l.productoId,
          productoNombre: this.productoPorId(l.productoId)?.nombre || undefined,
          tipoVenta: this.tipoVentaEfectivo(l),
          cantidad: Number(l.cantidad),
          total: this.totalParaGuardar(l),
          pagoTarjeta: l.pagoTarjeta && !this.esSinCobro(l),
          soloCabeza: this.esSoloCabeza(l),
        })),
      })
      .subscribe({
        next: (creadas) => {
          this.guardando = false;
          this.drafts.clear(VentasComponent.DRAFT);
          this.resetLineas(capturaLineasVacias());
          const folio = creadas?.[0]?.folio;
          this.ok =
            folio != null
              ? `Venta guardada · Folio #${folio}`
              : 'Venta guardada';
          this.cargar();
          setTimeout(() => {
            this.capturaPanel?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            this.enfocarCaptura(0, 'producto');
          }, 50);
        },
        error: (e) => {
          this.guardando = false;
          this.error = e.error?.error || 'Error al guardar. Revisa las filas e intenta de nuevo.';
          this.persistirBorrador();
          this.cargar();
        },
      });
  }

  /** Folio + 🎫 solo en la última línea del ticket (mismo folio y fecha). */
  esTicketFolioVisible(v: Venta): boolean {
    return this.ticketFolioIds.has(v.id);
  }

  async compartirTicketFolio(v: Venta): Promise<void> {
    this.error = '';
    this.ok = '';
    this.ticketVentaId = v.id;
    try {
      let lineasApi: Venta[];
      if (v.folio != null) {
        lineasApi = await new Promise<Venta[]>((resolve, reject) => {
          this.api.ventasPorFolio(v.folio!, v.fecha).subscribe({ next: resolve, error: reject });
        });
      } else {
        lineasApi = [v];
      }
      const lineas = lineasApi.map((x) => ({
        nombre: x.productoNombre || 'Producto',
        cantidad: Number(x.cantidad) || 0,
        unidad: x.tipoVenta === 'PIEZA' ? 'Pieza' : x.tipoVenta === 'PESOS' ? '$' : 'Litro',
        total: Number(x.total) || 0,
        sinCobro: x.tipoVenta === 'MUESTRA' || x.tipoVenta === 'CASA',
      }));
      const total =
        Math.round(lineas.reduce((s, l) => s + (l.sinCobro ? 0 : l.total), 0) * 100) / 100;
      const hayTarjeta = lineasApi.some(
        (x) => !!x.pagoTarjeta && x.tipoVenta !== 'MUESTRA' && x.tipoVenta !== 'CASA'
      );
      const folioTxt = v.folio != null ? String(v.folio) : '';
      const modo = await compartirTicketVenta({
        fecha: formatFechaDmY(lineasApi[0]?.fecha || v.fecha),
        folio: folioTxt,
        lineas,
        total,
        pagoTarjeta: hayTarjeta,
      });
      const etiqueta = folioTxt ? `folio #${folioTxt}` : 'venta';
      this.ok =
        modo === 'compartido'
          ? `Ticket ${etiqueta}: elige el chat`
          : `Ticket ${etiqueta} descargado`;
    } catch (e: unknown) {
      this.error =
        e && typeof e === 'object' && 'error' in e
          ? ((e as { error?: { error?: string } }).error?.error || 'No se pudo generar el ticket')
          : e instanceof Error
            ? e.message
            : 'No se pudo generar el ticket';
    } finally {
      this.ticketVentaId = null;
    }
  }

  async eliminar(id: number): Promise<void> {
    const ok = await this.confirmDlg.ask('¿Eliminar esta venta?', { confirmarTexto: 'Eliminar' });
    if (!ok) return;
    this.api.eliminarVenta(id).subscribe({
      next: () => {
        if (this.editandoId === id) this.cancelarEdicion();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'Error al eliminar'),
    });
  }

  private async confirmarTicket(pendientes: LineaVenta[]): Promise<boolean> {
    const recuento = this.recuentoTicket(pendientes);
    const n = pendientes.filter((l) => l.productoId != null).length;
    return this.confirmDlg.ask(recuento, {
      titulo: n <= 1 ? '¿Guardar esta venta?' : '¿Guardar este ticket?',
      confirmarTexto: 'Guardar',
    });
  }

  private recuentoTicket(pendientes: LineaVenta[]): string {
    const lineas = pendientes.filter((l) => l.productoId != null);
    const max = 8;
    const filas = lineas.slice(0, max).map((l) => this.lineaRecuento(l));
    if (lineas.length > max) filas.push(`… y ${lineas.length - max} más`);
    const n = lineas.length;
    const partes = [`${n} ${n === 1 ? 'producto' : 'productos'}`];
    if (this.totalTicket > 0) partes.push(`$${this.fmtMoney(this.totalTicket)}`);
    const pie = [partes.join(' · ')];
    const costo = this.costoTicketSinCobro;
    if (costo > 0) pie.push(`Muestras / casa nos cuestan $${this.fmtMoney(costo)}`);
    const tarjeta = lineas.filter((l) => l.pagoTarjeta && !this.esSinCobro(l)).length;
    if (tarjeta) pie.push(`${tarjeta} con tarjeta (va al banco)`);
    if (this.fecha) pie.push(`Fecha ${formatFechaDmY(this.fecha)}`);
    return `${filas.join('\n')}\n\n${pie.join('\n')}`;
  }

  private lineaRecuento(l: LineaVenta): string {
    const nombre = this.productoDe(l)?.nombre || 'Producto';
    const cant = Number(l.cantidad) || 0;
    const cantTxt = Number.isInteger(cant) ? String(cant) : String(Math.round(cant * 1000) / 1000);
    const uni = this.unidadDe(l);
    const extras: string[] = [];
    if (l.modo !== 'MENUDEO') {
      extras.push(this.modos.find((m) => m.value === l.modo)?.label || l.modo);
    }
    if (this.esSoloCabeza(l)) extras.push('solo cabeza');
    else if (this.esProductoArmable(l)) extras.push('armado');
    if (l.pagoTarjeta && !this.esSinCobro(l)) extras.push('tarjeta');
    const tot = this.totalEstimado(l);
    const money = this.esSinCobro(l) ? 'sin cobro' : tot != null ? `$${this.fmtMoney(tot)}` : '';
    const extra = extras.length ? ` · ${extras.join(' · ')}` : '';
    return `${nombre}  ·  ${cantTxt} ${uni}  ·  ${money}${extra}`.trim();
  }

  private tieneDatos(l: LineaVenta): boolean {
    return (
      (l.cantidad != null && String(l.cantidad) !== '' && Number(l.cantidad) !== 0) ||
      (l.total != null && String(l.total) !== '' && Number(l.total) !== 0) ||
      this.tienePrecioManual(l) ||
      l.productoId != null
    );
  }

  private resetLineas(n: number): void {
    this.lineas = Array.from({ length: n }, () => this.nuevaLinea());
    this.lineaModoKey = this.lineas[0]?.key ?? null;
  }

  private nuevaLinea(): LineaVenta {
    return {
      key: this.nextKey++,
      modo: 'MENUDEO',
      productoId: null,
      cantidad: null,
      precioManual: null,
      total: null,
      pagoTarjeta: false,
      soloCabeza: null,
    };
  }

  private hayBorradorUtil(): boolean {
    return this.lineas.some((l) => this.tieneDatos(l));
  }

  onLineaCambio(l: LineaVenta): void {
    this.sincronizarModoArmado(l);
    this.sugerirTotalMayoreo(l);
    this.programarBorrador();
  }

  programarBorrador(): void {
    if (this.draftTimer != null) clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.persistirBorrador(), 200);
  }

  private persistirBorrador(): void {
    if (!this.hayBorradorUtil()) {
      this.drafts.clear(VentasComponent.DRAFT);
      return;
    }
    const draft: DraftVentas = {
      fecha: this.fecha,
      nextKey: this.nextKey,
      lineas: this.lineas.map(
        ({ modo, productoId, cantidad, precioManual, total, pagoTarjeta, soloCabeza }) => ({
          modo,
          productoId,
          cantidad,
          precioManual,
          total,
          pagoTarjeta,
          soloCabeza,
        })
      ),
    };
    this.drafts.save(VentasComponent.DRAFT, draft);
  }

  private restaurarBorrador(): boolean {
    const draft = this.drafts.load<DraftVentas>(VentasComponent.DRAFT);
    if (!draft?.lineas?.length) return false;
    this.fecha = draft.fecha || this.hoyLocal();
    this.nextKey = Math.max(1, Number(draft.nextKey) || 1);
    this.lineas = draft.lineas.map((l) => ({
      key: this.nextKey++,
      modo: l.modo || 'MENUDEO',
      productoId: l.productoId ?? null,
      cantidad: l.cantidad ?? null,
      precioManual: l.precioManual ?? null,
      total: l.total ?? null,
      pagoTarjeta: !!l.pagoTarjeta,
      soloCabeza: l.soloCabeza ?? null,
    }));
    for (const l of this.lineas) this.sincronizarModoArmado(l);
    this.lineaModoKey = this.lineas[0]?.key ?? null;
    return this.hayBorradorUtil();
  }
}
