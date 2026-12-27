import { CapturaDraftService } from '../../captura-draft.service';
import { DineroDirective } from '../../dinero.directive';
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../../api.service';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import { ClearableDirective } from '../../clearable.directive';
import { SoloNumerosDirective } from '../../solo-numeros.directive';
import { AjusteInventario, etiquetaPrecioUnidad, inferirDepartamento, InventarioItem, MargenConfig } from '../../modelos';
import { PullRefreshService } from '../../pull-refresh.service';
import { PaginacionEstado, pageSizeDefault } from '../../paginacion.util';
import { PaginadorComponent } from '../../paginador.component';
import { FechaDmYPipe } from '../../fecha-dmy.pipe';
import { FechaDiaComponent } from '../../fecha-dia.component';
import { coincideBusqueda } from '../../buscar-texto.util';
import { compararNombreNatural } from '../../nombre-natural.util';
import { OfflineService } from '../../offline.service';
import {
  capturaTecladoAbierto,
  noBajoCompra,
  precioConDescuentoEntero,
  precioConMargenArriba,
} from '../../captura-focus.util';

type FormProducto = {
  nombre: string;
  precioCompra: number | null;
  /** Alta: lo que pagaste por el lote (ej. 3 piezas en $10 → total 10). */
  totalPagado: number | null;
  cantidadInicial: number | null;
  precioVenta: number | null;
  precioMayoreo5: number | null;
  precioMayoreo10: number | null;
  vendePor: 'LITROS' | 'PIEZA';
  departamento: 'LIMPIEZA' | 'JARCERIA';
  esBaston: boolean;
  usaBaston: boolean;
  bastonesPorUnidad: number | null;
  bastonProductoId: number | null;
};

type FormAjuste = {
  fecha: string;
  productoId: number | null;
  /** Cantidad en la que debe quedar el stock; el delta se calcula solo. */
  stockDeseado: number | null;
  motivo: string;
};

type ColKey =
  | 'producto'
  | 'vende'
  | 'depto'
  | 'menudeo'
  | 'm5'
  | 'm10'
  | 'compra'
  | 'minSug'
  | 'maxSug'
  | 'stock'
  | 'ganancia';

type ColDef = { key: ColKey; label: string; fijo?: boolean };

const COLS_STORAGE = 'pl.inventario.columnas.v3';

@Component({
  selector: 'app-inventario',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ClearableDirective,
    SoloNumerosDirective, DineroDirective,
    PaginadorComponent,
    FechaDmYPipe,
    FechaDiaComponent, PageAlertsComponent,
  ],
  templateUrl: './inventario.component.html',
  styleUrl: './inventario.component.scss',
})
export class InventarioComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly drafts = inject(CapturaDraftService);
  @ViewChild('listaResultados') listaResultados?: ElementRef<HTMLElement>;

  items: InventarioItem[] = [];
  /** Resultados filtrados (cache; no recalcular en cada CD). */
  filtrados: InventarioItem[] = [];
  /** True mientras llega el listado fresco del servidor. */
  cargando = false;
  /** Hubo pintado desde cache local (UI inmediata). */
  desdeCache = false;
  filtro = '';
  /** Texto del buscador; el filtro de lista se aplica con debounce. */
  filtroTexto = '';
  listaAbierta = true;
  /** Historial de ajustes: cerrado hasta que lo abran. */
  ajusteAbierto = false;
  altaAbierta =
    typeof window === 'undefined' || !window.matchMedia('(max-width: 767px)').matches;
  error = '';
  ok = '';
  errorAjuste = '';
  okAjuste = '';
  guardandoMargen = false;
  guardandoAjuste = false;
  editando: InventarioItem | null = null;
  menuColumnas = false;
  menuMargenes = false;
  /** Móvil: siempre 3. Escritorio: según alto de vista. */
  pag = new PaginacionEstado<InventarioItem>(pageSizeDefault(3, 8));
  pagAjustes = new PaginacionEstado<AjusteInventario>(10);
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  /** Móvil: 3 si caben con el paginador a la vista; si no, 2. */
  private readonly pageSizeMovilMax = 3;
  private readonly pageSizeMovilMin = 2;
  ajustes: AjusteInventario[] = [];
  editandoAjuste: AjusteInventario | null = null;
  formAjuste: FormAjuste = this.formAjusteVacio();
  /** Ajuste abierto bajo la fila del producto (sin bajar al panel). */
  ajusteEnFila = false;
  /** Motivos fijos de ajuste de stock. */
  readonly motivosAjuste = ['Conteo físico', 'Derrame', 'Merma'] as const;
  private pullSub?: Subscription;
  private filtroTimer: ReturnType<typeof setTimeout> | null = null;
  readonly columnas: ColDef[] = [
    { key: 'producto', label: 'Producto', fijo: true },
    { key: 'menudeo', label: 'Precio menudeo', fijo: true },
    { key: 'stock', label: 'Stock', fijo: true },
    { key: 'vende', label: 'Se vende por' },
    { key: 'depto', label: 'Departamento' },
    { key: 'm5', label: 'Mayoreo ≥ 5 L' },
    { key: 'm10', label: 'Mayoreo ≥ 10 L' },
    { key: 'compra', label: 'Precio compra' },
    { key: 'minSug', label: 'Mínimo sugerido' },
    { key: 'maxSug', label: 'Máximo sugerido' },
    { key: 'ganancia', label: '% ganancia' },
  ];

  get columnasOpcionales(): ColDef[] {
    return this.columnas.filter((c) => !c.fijo);
  }
  visible: Record<ColKey, boolean> = this.defaultsVisibles();
  margen: MargenConfig = {
    margenMin: 0.465,
    margenMax: 0.63,
    margenMayoreo5: null,
    margenMayoreo10: null,
    porcentajeMin: 46.5,
    porcentajeMax: 63,
    porcentajeMayoreo5: null,
    porcentajeMayoreo10: null,
  };
  pct: {
    min: number;
    max: number;
    mayoreo5: number | null;
    mayoreo10: number | null;
  } = {
    min: 46.5,
    max: 63,
    mayoreo5: null,
    mayoreo10: null,
  };
  /** Formulario de alta (arriba). */
  formAlta: FormProducto = this.formVacio();
  /** NA = no usa bastón; FALTA / TRAE = lista Armar. Default NA. */
  tipoBastonAlta: 'NA' | 'FALTA' | 'TRAE' = 'NA';
  /** Último campo de precio editado: total ↔ unitario se calculan entre sí. */
  private altaPrecioOrigen: 'total' | 'unitario' = 'total';
  /** Formulario de edición en la fila. */
  form: FormProducto = this.formVacio();

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService,
    private pullRefresh: PullRefreshService,
    private route: ActivatedRoute,
    private router: Router,
    private offline: OfflineService
  ) {}

  ngOnInit(): void {
    this.drafts.restaurarCampos('inventario', this);
    this.cargarVisibles();
    this.ajustarPageSizeVista();
    void this.pintarDesdeCache();
    this.cargar();
    this.pullSub = this.pullRefresh.refresh$.subscribe(() => this.cargar());
  }

  ngAfterViewInit(): void {
    // Medir tras pintar toolbar/cards reales (3 o 2 + botón a la vista).
    setTimeout(() => this.ajustarPageSizeVista(), 0);
    setTimeout(() => this.ajustarPageSizeVista(), 120);
  }

  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'inventario',
      this,
      ['formAlta', 'tipoBastonAlta', 'altaAbierta', 'editando', 'form', 'formAjuste', 'editandoAjuste', 'ajusteEnFila', 'ajusteAbierto', 'filtro', 'filtroTexto'],
      this.guardandoAjuste
    );
    this.pullSub?.unsubscribe();
    if (this.filtroTimer != null) clearTimeout(this.filtroTimer);
    if (this.resizeTimer != null) clearTimeout(this.resizeTimer);
  }

  @HostListener('window:resize')
  onResize(): void {
    // Teclado / foco en campos: resize movía «Siguiente».
    if (this.evitarReflowPaginador()) return;
    if (this.resizeTimer != null) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.ajustarPageSizeVista(), 120);
  }

  /** Teclado abierto o escribiendo en inventario → no recalcular page size. */
  private evitarReflowPaginador(): boolean {
    if (capturaTecladoAbierto(100)) return true;
    const ae = typeof document !== 'undefined' ? document.activeElement : null;
    return !!(
      ae instanceof HTMLElement &&
      ae.closest(
        '.inv-lista-shell, .panel-lista, .panel-alta, .form-alta, .form-edicion, .form-ajuste, .margen-panel'
      )
    );
  }

  /**
   * Móvil: 3 si caben con buscador + paginador; si no, 2.
   * Escritorio: filas según alto.
   */
  private ajustarPageSizeVista(): void {
    if (typeof window === 'undefined') return;
    // No recalcular con teclado/foco: encoge la vista y tira el botón Siguiente.
    if (this.evitarReflowPaginador()) return;
    const movil = window.matchMedia('(max-width: 767px)').matches;
    const shell = this.listaResultados?.nativeElement as HTMLElement | undefined;
    if (shell) {
      shell.style.minHeight = '';
      shell.style.height = '';
      shell.style.maxHeight = '';
    }

    if (!movil) {
      const main = document.querySelector('main') as HTMLElement | null;
      const alto = main?.clientHeight || window.innerHeight || 700;
      const usable = Math.max(140, alto - 300);
      const caben = Math.floor(usable / 48);
      this.pag.setPageSize(Math.max(6, Math.min(12, caben || 8)));
      return;
    }

    const main = document.querySelector('main') as HTMLElement | null;
    const mainH = main?.clientHeight || window.innerHeight || 640;
    // Encajar el shell en el main visible (arriba del bottom-nav) para que
    // Siguiente quede fijo al pie del listado, no flotando sobre el menú.
    if (shell && main) {
      const top = shell.getBoundingClientRect().top;
      const mainBottom = main.getBoundingClientRect().bottom;
      const h = Math.max(260, Math.floor(mainBottom - top - 2));
      shell.style.height = `${h}px`;
      shell.style.maxHeight = `${h}px`;
      shell.style.minHeight = '0';
    }
    const toolbar = shell?.querySelector('.toolbar-sticky-shell') as HTMLElement | null;
    const pagEl = shell?.querySelector('.inv-paginador-fijo') as HTMLElement | null;
    const margenPanel = shell?.querySelector('.margen-panel') as HTMLElement | null;

    const toolbarH =
      (toolbar?.offsetHeight || 96) + (margenPanel?.offsetHeight || 0);
    const pagH = Math.max(pagEl?.offsetHeight || 0, 72);
    const shellH = shell?.clientHeight || mainH;
    const usable = Math.max(120, shellH - toolbarH - pagH - 8);

    let cardStep = 108;
    const cards = shell?.querySelectorAll('.hist-cards > li:not(.vacio)');
    if (cards) {
      for (const c of Array.from(cards)) {
        if (!(c instanceof HTMLElement) || c.offsetHeight <= 40) continue;
        // Formulario de edición/ajuste infla la card; no usar esa altura.
        if (c.querySelector('.hist-edicion-movil, .hist-ajuste-movil')) continue;
        cardStep = c.offsetHeight + 8;
        break;
      }
    }

    const caben = Math.floor(usable / cardStep);
    const size =
      caben >= this.pageSizeMovilMax ? this.pageSizeMovilMax : this.pageSizeMovilMin;
    if (this.pag.pageSize !== size) {
      this.pag.setPageSize(size);
    }
  }

  @HostListener('document:click')
  cerrarMenus(): void {
    this.menuColumnas = false;
    this.menuMargenes = false;
  }

  private defaultsVisibles(): Record<ColKey, boolean> {
    return {
      producto: true,
      menudeo: true,
      stock: true,
      vende: true,
      depto: true,
      m5: false,
      m10: false,
      compra: false,
      minSug: false,
      maxSug: false,
      ganancia: false,
    };
  }

  private cargarVisibles(): void {
    try {
      const raw = localStorage.getItem(COLS_STORAGE);
      if (!raw) {
        this.visible = this.defaultsVisibles();
        return;
      }
      const saved = JSON.parse(raw) as Partial<Record<ColKey, boolean>>;
      this.visible = {
        ...this.defaultsVisibles(),
        ...saved,
        producto: true,
        menudeo: true,
        stock: true,
      };
    } catch {
      this.visible = this.defaultsVisibles();
    }
  }

  private guardarVisibles(): void {
    localStorage.setItem(COLS_STORAGE, JSON.stringify(this.visible));
  }

  col(key: ColKey): boolean {
    const def = this.columnas.find((c) => c.key === key);
    if (def?.fijo) return true;
    return this.visible[key] !== false;
  }

  toggleCol(key: ColKey, event?: Event): void {
    event?.stopPropagation();
    const def = this.columnas.find((c) => c.key === key);
    if (def?.fijo) return;
    this.visible[key] = !this.col(key);
    this.guardarVisibles();
    // Precio compra / sugeridos alargan las cards: recalcular para no empujar Siguiente.
    setTimeout(() => this.ajustarPageSizeVista(), 0);
    setTimeout(() => this.ajustarPageSizeVista(), 120);
  }

  toggleMenuColumnas(event: Event): void {
    event.stopPropagation();
    this.menuMargenes = false;
    this.menuColumnas = !this.menuColumnas;
  }

  toggleMenuMargenes(event: Event): void {
    event.stopPropagation();
    this.menuColumnas = false;
    this.menuMargenes = !this.menuMargenes;
    setTimeout(() => this.ajustarPageSizeVista(), 0);
  }

  /** Columnas de datos visibles + acciones al final. */
  get colspanEdicion(): number {
    return this.columnas.filter((c) => this.col(c.key)).length + 1;
  }

  get colsDatosVisibles(): number {
    return this.columnas.filter((c) => this.col(c.key)).length;
  }

  /** Incluye la columna de botones (acciones) en el reparto. */
  get colsTabla(): number {
    return this.colsDatosVisibles + 1;
  }

  private formVacio(): FormProducto {
    return {
      nombre: '',
      precioCompra: null,
      totalPagado: null,
      cantidadInicial: null,
      precioVenta: null,
      precioMayoreo5: null,
      precioMayoreo10: null,
      vendePor: 'LITROS',
      departamento: 'LIMPIEZA',
      esBaston: false,
      usaBaston: false,
      bastonesPorUnidad: 1,
      bastonProductoId: null,
    };
  }

  setTipoBastonAlta(tipo: 'NA' | 'FALTA' | 'TRAE'): void {
    this.tipoBastonAlta = tipo;
    this.formAlta.usaBaston = tipo !== 'NA';
    this.formAlta.esBaston = false;
    if (tipo !== 'NA') {
      this.formAlta.vendePor = 'PIEZA';
      this.formAlta.bastonesPorUnidad = Number(this.formAlta.bastonesPorUnidad) || 1;
      this.formAlta.bastonProductoId = this.productosBaston[0]?.id ?? null;
    } else {
      this.formAlta.bastonProductoId = null;
    }
    // Al cambiar Falta/Trae/NA se recalcula la compra final y el rango mín/máx.
    this.sincronizarUnitarioAlta();
  }

  /** Costo del bastón de madera (para Falta armar). */
  get costoBastonAlta(): number {
    return Number(this.productosBaston[0]?.precioCompra) || 0;
  }

  /**
   * Precio unitario de catálogo al alta.
   * Falta armar = lo pagado por pieza + bastón (base de mín/máx).
   */
  get compraAltaEfectiva(): number | null {
    const u = this.unitarioAltaCabeza;
    if (u == null || u <= 0) return null;
    if (this.tipoBastonAlta !== 'FALTA') return u;
    const baston = this.costoBastonAlta;
    return baston > 0 ? Math.round((u + baston) * 100) / 100 : u;
  }

  /** Cabeza (lo pagado por pieza), sin sumar bastón. */
  get unitarioAltaCabeza(): number | null {
    const u = Number(this.formAlta.precioCompra);
    if (this.formAlta.precioCompra != null && String(this.formAlta.precioCompra).trim() !== '') {
      if (Number.isFinite(u) && u > 0) return Math.round(u * 100) / 100;
    }
    return this.unitarioDesdeTotal();
  }

  /** Alias usado en placeholder / chips de menudeo. */
  get unitarioAltaFinal(): number | null {
    return this.compraAltaEfectiva;
  }

  get productosBaston(): InventarioItem[] {
    return this.items.filter((i) => i.esBaston || /bast[oó]n/i.test(i.nombre || ''));
  }

  /** Solo productos marcados en la lista Armar (no el bastón ni el resto del inventario). */
  enListaArmar(i: InventarioItem): boolean {
    return !!i.usaBaston && !i.esBaston;
  }

  private resolverBastonDe(i: InventarioItem): InventarioItem | undefined {
    if (!this.enListaArmar(i)) return undefined;
    if (i.bastonProductoId != null) {
      return this.items.find((x) => x.id === i.bastonProductoId);
    }
    return this.productosBaston[0];
  }

  /**
   * Desglose cabeza/bastón (lista Armar).
   * La compra puede ser solo cabeza (Falta armar) o ya con bastón (Trae bastón / Armar).
   * No restar el bastón a ciegas: 23 − 14 = 9 es incorrecto si 23 era la cabeza.
   */
  desgloseCompraBaston(i: InventarioItem): {
    cabeza: number;
    baston: number;
    lista: number;
    armado: boolean;
  } | null {
    if (!this.enListaArmar(i)) return null;
    const baston = this.resolverBastonDe(i);
    const costoB =
      Math.round((Number(baston?.precioCompra) || 0) * (Number(i.bastonesPorUnidad) || 1) * 100) / 100;
    if (costoB <= 0) return null;
    const compra = Number(i.precioCompra) || 0;
    const pend = Number(i.pendienteArmar) || 0;
    const restada = Math.round((compra - costoB) * 100) / 100;
    // Compra final = cabeza+bastón. Si al restar queda < bastón, aún era solo cabeza.
    const soloCabeza = restada < costoB;
    const cabeza = soloCabeza ? compra : Math.max(0, restada);
    const lista = soloCabeza
      ? Math.round((compra + costoB) * 100) / 100
      : compra;

    return {
      cabeza,
      baston: costoB,
      lista,
      /** Pendiente físico; el $ de compra ya es el final con bastón. */
      armado: pend <= 0 && !soloCabeza,
    };
  }

  /** Rangos de venta sugeridos: armado (lista) y solo cabeza. */
  rangosPrecioArmar(i: InventarioItem): {
    minArmado: number;
    maxArmado: number;
    minCabeza: number;
    maxCabeza: number;
  } | null {
    if (!this.enListaArmar(i)) return null;
    const minArmado = Number(i.precioMinimoSugerido) || 0;
    const maxArmado = Number(i.precioMaximoSugerido) || 0;
    const minCabeza = Number(i.precioMinimoCabeza) || 0;
    const maxCabeza = Number(i.precioMaximoCabeza) || 0;
    if (minArmado <= 0 && maxArmado <= 0 && minCabeza <= 0 && maxCabeza <= 0) return null;
    return { minArmado, maxArmado, minCabeza, maxCabeza };
  }

  private hoyLocal(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /** Si el motivo guardado no está en la lista (ajustes viejos), mostrarlo al editar. */
  motivoAjusteExtra(): boolean {
    const m = (this.formAjuste.motivo || '').trim();
    return !!m && !(this.motivosAjuste as readonly string[]).includes(m);
  }

  private formAjusteVacio(): FormAjuste {
    return {
      fecha: this.hoyLocal(),
      productoId: null,
      stockDeseado: null,
      motivo: '',
    };
  }

  stockDe(productoId: number | null): number | null {
    if (productoId == null) return null;
    const p = this.items.find((i) => i.id === productoId);
    return p ? Number(p.stockActual) : null;
  }

  /** Stock “antes” de este ajuste (al editar se revierte el delta guardado). */
  stockBaseAjuste(): number | null {
    const actual = this.stockDe(this.formAjuste.productoId);
    if (actual == null) return null;
    if (!this.editandoAjuste) return actual;
    return Math.round((actual - Number(this.editandoAjuste.cantidad)) * 100) / 100;
  }

  unidadAjuste(productoId: number | null): string {
    if (productoId == null) return '';
    const p = this.items.find((i) => i.id === productoId);
    if (!p) return '';
    return this.esPieza(p) ? 'Pieza' : 'Litro';
  }

  /** Delta que se enviará: deseado − stock base (suma o resta sola). */
  cantidadAjusteCalculada(): number | null {
    const deseado = Number(this.formAjuste.stockDeseado);
    const base = this.stockBaseAjuste();
    if (!Number.isFinite(deseado) || base == null) return null;
    const delta = Math.round((deseado - base) * 100) / 100;
    return delta === 0 ? null : delta;
  }

  onProductoAjusteChange(productoId: number | null): void {
    this.formAjuste.productoId = productoId;
    if (!this.editandoAjuste) {
      // Vacío para que el placeholder muestre el stock actual como pista.
      this.formAjuste.stockDeseado = null;
    }
  }

  /** Pista en «Dejar stock en»: stock actual del producto. */
  pistaStockAjuste(): string {
    const s = this.stockBaseAjuste();
    if (s == null) return 'Cantidad final';
    const u = this.unidadAjuste(this.formAjuste.productoId);
    return `Actual: ${s.toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}${u ? ' ' + u : ''}`;
  }

  /** ¿Mostrar el formulario de ajuste bajo esta fila/tarjeta? */
  mostrandoAjusteEn(item: InventarioItem): boolean {
    return this.ajusteEnFila && this.formAjuste.productoId === item.id && !this.editandoAjuste;
  }

  private prepAjusteEnFila(item: InventarioItem): void {
    this.editandoAjuste = null;
    this.formAjuste = {
      fecha: this.hoyLocal(),
      productoId: item.id,
      stockDeseado: null,
      motivo: '',
    };
    this.errorAjuste = '';
    this.okAjuste = '';
    this.ajusteEnFila = true;
  }

  iniciarAjuste(item: InventarioItem): void {
    if (this.editando?.id === item.id) {
      this.editando = null;
      this.form = this.formVacio();
    } else if (this.editando) {
      this.cancelar(false);
    }
    this.prepAjusteEnFila(item);
    this.scrollAProducto(item.id);
  }

  cancelarAjuste(volverAlProducto = true): void {
    const id = this.formAjuste.productoId;
    this.editandoAjuste = null;
    this.formAjuste = this.formAjusteVacio();
    this.errorAjuste = '';
    this.ajusteEnFila = false;
    if (volverAlProducto && id != null) this.scrollAProducto(id);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.editandoAjuste || this.ajusteEnFila) {
      this.cancelarAjuste();
      return;
    }
    if (this.editando) this.cancelar();
  }

  editarAjuste(a: AjusteInventario): void {
    this.editando = null;
    this.form = this.formVacio();
    this.ajusteEnFila = false;
    this.editandoAjuste = a;
    const actual = this.stockDe(a.productoId);
    const stockTrasAjuste =
      actual != null ? actual : Math.round(Number(a.cantidad) * 100) / 100;
    this.formAjuste = {
      fecha: a.fecha,
      productoId: a.productoId,
      // Muestra en cuánto quedó / está el stock tras ese ajuste.
      stockDeseado: stockTrasAjuste,
      motivo: a.motivo,
    };
    this.errorAjuste = '';
    this.okAjuste = '';
    this.ajusteAbierto = true;
    setTimeout(() => {
      document.getElementById('panel-ajuste-stock')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  guardarAjuste(): void {
    this.errorAjuste = '';
    this.okAjuste = '';
    const cantidad = this.cantidadAjusteCalculada();
    if (this.formAjuste.productoId == null) {
      this.errorAjuste = 'Elige un producto';
      return;
    }
    if (this.formAjuste.stockDeseado == null || !Number.isFinite(Number(this.formAjuste.stockDeseado))) {
      this.errorAjuste = 'Indica en cuánto debe quedar el stock';
      return;
    }
    if (cantidad == null) {
      this.errorAjuste = 'El stock deseado es igual al actual (nada que ajustar)';
      return;
    }
    const motivo = (this.formAjuste.motivo || '').trim();
    if (!motivo) {
      this.errorAjuste = 'Elige el motivo';
      return;
    }
    const body = {
      fecha: this.formAjuste.fecha,
      productoId: this.formAjuste.productoId,
      cantidad,
      motivo,
    };
    this.guardandoAjuste = true;
    const req = this.editandoAjuste
      ? this.api.actualizarAjusteInventario(this.editandoAjuste.id, body)
      : this.api.crearAjusteInventario(body);
    req.subscribe({
      next: () => {
        this.guardandoAjuste = false;
        this.okAjuste = this.editandoAjuste ? 'Ajuste actualizado' : 'Ajuste registrado';
        const keepEdit = this.editando;
        this.cancelarAjuste();
        if (keepEdit) this.prepAjusteEnFila(keepEdit);
        this.cargar();
      },
      error: (e) => {
        this.guardandoAjuste = false;
        this.errorAjuste = e.error?.error || 'No se pudo guardar el ajuste';
      },
    });
  }

  async eliminarAjuste(a: AjusteInventario): Promise<void> {
    const ok = await this.confirmDlg.ask(`¿Eliminar ajuste de ${a.productoNombre}?`, {
      confirmarTexto: 'Eliminar',
    });
    if (!ok) return;
    this.api.eliminarAjusteInventario(a.id).subscribe({
      next: () => {
        this.okAjuste = 'Ajuste eliminado';
        if (this.editandoAjuste?.id === a.id) this.cancelarAjuste();
        this.cargar();
      },
      error: (e) => (this.errorAjuste = e.error?.error || 'No se pudo eliminar'),
    });
  }

  private rebuildFiltrados(reset = false): void {
    const q = this.filtro.trim();
    const base = !q
      ? [...this.items]
      : this.items.filter((i) => coincideBusqueda(i.nombre, q));
    base.sort((a, b) => compararNombreNatural(a.nombre, b.nombre));
    this.filtrados = base;
    this.pag.setItems(this.filtrados, reset);
    // Tras pintar cards, medir si caben 3 o solo 2 + botón.
    setTimeout(() => this.ajustarPageSizeVista(), 0);
  }

  onFiltroTexto(value: string): void {
    this.filtroTexto = value;
    if (this.filtroTimer != null) clearTimeout(this.filtroTimer);
    this.filtroTimer = setTimeout(() => {
      this.filtroTimer = null;
      this.filtro = this.filtroTexto;
      this.rebuildFiltrados(true);
      if (this.filtro.trim() && !this.listaAbierta) this.listaAbierta = true;
    }, 200);
  }

  aplicarBusqueda(): void {
    if (this.filtroTimer != null) {
      clearTimeout(this.filtroTimer);
      this.filtroTimer = null;
    }
    this.filtro = this.filtroTexto;
    this.rebuildFiltrados(true);
    if (typeof document !== 'undefined') {
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    if (!this.listaAbierta) this.listaAbierta = true;
    setTimeout(() => {
      this.listaResultados?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  onBuscarEnter(ev: Event): void {
    ev.preventDefault();
    this.aplicarBusqueda();
  }

  paginaAnterior(): void {
    if (!this.pag.anterior()) return;
    this.cancelar();
    this.resetScrollListasInternas();
  }

  paginaSiguiente(): void {
    if (!this.pag.siguiente()) return;
    this.cancelar();
    this.resetScrollListasInternas();
  }

  /** Solo resetea scroll interno de tabla/cards; no mueve main (botones quedan fijos). */
  private resetScrollListasInternas(): void {
    const scope = this.listaResultados?.nativeElement;
    if (!scope) return;
    scope.querySelectorAll?.('.table-wrap, .hist-cards').forEach((el) => {
      if (el instanceof HTMLElement) el.scrollTop = 0;
    });
  }

  toggleLista(): void {
    this.listaAbierta = !this.listaAbierta;
    if (this.listaAbierta) {
      setTimeout(() => this.ajustarPageSizeVista(), 0);
    }
  }

  toggleAjuste(): void {
    this.ajusteAbierto = !this.ajusteAbierto;
  }

  toggleAlta(): void {
    this.altaAbierta = !this.altaAbierta;
  }

  private esMovil(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
  }

  esPieza(i: InventarioItem): boolean {
    return i.vendePor === 'PIEZA' || i.vendePorLabel === 'Pieza';
  }

  /** Menudeo estrictamente menor al mínimo sugerido. */
  esMenudeoBajoMinimo(i: InventarioItem): boolean {
    const v = Number(i.precioVentaHoy);
    const m = Number(i.precioMinimoSugerido);
    if (!(v > 0) || !(m > 0)) return false;
    return v < Math.round(m) - 0.0001;
  }

  /** Menudeo estrictamente mayor al máximo sugerido. */
  esMenudeoSobreMaximo(i: InventarioItem): boolean {
    const v = Number(i.precioVentaHoy);
    const m = Number(i.precioMaximoSugerido);
    if (!(v > 0) || !(m > 0)) return false;
    return v > Math.round(m) + 0.0001;
  }

  etiquetaUnidad(i: InventarioItem): string {
    return this.esPieza(i) ? 'Pieza' : 'Litros';
  }

  etiquetaPrecio(vendePor?: string | null): string {
    return etiquetaPrecioUnidad(vendePor);
  }

  etiquetaDepartamento(i: InventarioItem): string {
    return inferirDepartamento(i.vendePor, i.nombre, i.departamento) === 'JARCERIA'
      ? 'Jarcería'
      : 'Limpieza';
  }

  private sugeridoMin(compra: number | null): number {
    const c = Number(compra) || 0;
    if (c <= 0) return 0;
    return precioConMargenArriba(c, Number(this.pct.min));
  }

  private sugeridoMax(compra: number | null): number {
    const c = Number(compra) || 0;
    if (c <= 0) return 0;
    return precioConMargenArriba(c, Number(this.pct.max));
  }

  get sugeridoPlaceholder(): string {
    const min = this.sugeridoMin(this.form.precioCompra);
    if (min <= 0) return '';
    return `mín $${min} – máx $${this.sugeridoMax(this.form.precioCompra)}`;
  }

  get sugeridoPlaceholderAlta(): string {
    const u = this.unitarioAltaFinal;
    const min = this.sugeridoMin(u);
    if (min <= 0) return 'Según unitario';
    return `mín $${min} – máx $${this.sugeridoMax(u)}`;
  }

  get sugeridoMinAlta(): number {
    return this.sugeridoMin(this.unitarioAltaFinal);
  }

  get sugeridoMaxAlta(): number {
    return this.sugeridoMax(this.unitarioAltaFinal);
  }

  /** Alta: todos los campos visibles con valor válido. */
  get altaCompleta(): boolean {
    const f = this.formAlta;
    if (!f.nombre?.trim()) return false;
    if (!f.vendePor || !f.departamento) return false;
    const cant = this.cantidadAltaEfectiva;
    if (cant == null || cant <= 0) return false;
    const cabeza = this.unitarioAltaCabeza;
    if (cabeza == null || cabeza <= 0) return false;
    if (f.precioVenta == null || String(f.precioVenta).trim() === '') return false;
    if (!Number.isFinite(Number(f.precioVenta)) || Number(f.precioVenta) <= 0) return false;
    return true;
  }

  /** Vacío = 1 (una sola pieza/litro). */
  get cantidadAltaEfectiva(): number | null {
    const raw = this.formAlta.cantidadInicial;
    if (raw == null || String(raw).trim() === '') return 1;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
  }

  /** Precio unitario = total ÷ cantidad (cantidad vacía → 1). */
  get unitarioAlta(): number | null {
    return this.unitarioAltaCabeza;
  }

  private unitarioDesdeTotal(): number | null {
    const cant = this.cantidadAltaEfectiva;
    const total = Number(this.formAlta.totalPagado);
    if (cant == null || cant <= 0) return null;
    if (this.formAlta.totalPagado == null || String(this.formAlta.totalPagado).trim() === '') return null;
    if (!Number.isFinite(total) || total < 0) return null;
    return Math.round((total / cant) * 100) / 100;
  }

  onCompraChange(): void {
    if (this.form.precioVenta != null && Number(this.form.precioVenta) > 0) {
      this.calcularMayoreo(this.form);
    }
  }

  onMenudeoChange(): void {
    if (this.form.precioVenta == null || Number(this.form.precioVenta) <= 0) {
      this.form.precioMayoreo5 = null;
      this.form.precioMayoreo10 = null;
      return;
    }
    this.calcularMayoreo(this.form);
  }

  /** Recalcula total ↔ unitario según el último campo editado. */
  onCantidadAltaChange(valor: string | number | null): void {
    this.formAlta.cantidadInicial =
      valor === '' || valor == null ? null : (valor as number | null);
    this.sincronizarPreciosAlta();
  }

  onTotalPagadoAltaChange(valor: string | number | null): void {
    this.altaPrecioOrigen = 'total';
    this.formAlta.totalPagado =
      valor === '' || valor == null ? null : (valor as number | null);
    this.sincronizarPreciosAlta();
  }

  onUnitarioAltaChange(valor: string | number | null): void {
    this.altaPrecioOrigen = 'unitario';
    this.formAlta.precioCompra =
      valor === '' || valor == null ? null : (valor as number | null);
    this.sincronizarPreciosAlta();
  }

  private sincronizarPreciosAlta(): void {
    const cant = this.cantidadAltaEfectiva;
    if (cant == null || cant <= 0) {
      this.sincronizarUnitarioAlta();
      return;
    }
    if (this.altaPrecioOrigen === 'unitario') {
      const u = Number(this.formAlta.precioCompra);
      if (
        this.formAlta.precioCompra != null &&
        String(this.formAlta.precioCompra).trim() !== '' &&
        Number.isFinite(u) &&
        u >= 0
      ) {
        this.formAlta.totalPagado = Math.round(u * cant * 100) / 100;
      }
    } else {
      const desdeTotal = this.unitarioDesdeTotal();
      this.formAlta.precioCompra = desdeTotal;
    }
    this.sincronizarUnitarioAlta();
  }

  private sincronizarUnitarioAlta(): void {
    const u = this.unitarioAltaCabeza;
    if (u != null && u > 0) {
      this.formAlta.precioCompra = u;
    }
    if (u == null || u <= 0) {
      if (this.formAlta.precioVenta == null || Number(this.formAlta.precioVenta) <= 0) {
        this.formAlta.precioMayoreo5 = null;
        this.formAlta.precioMayoreo10 = null;
      }
      return;
    }
    if (this.formAlta.precioVenta != null && Number(this.formAlta.precioVenta) > 0) {
      this.calcularMayoreoAltaConCompraFinal();
    }
  }

  /** @deprecated usar sincronizarUnitarioAlta */
  onLoteAltaChange(): void {
    this.sincronizarUnitarioAlta();
  }

  onMenudeoAltaChange(): void {
    if (this.formAlta.precioVenta == null || Number(this.formAlta.precioVenta) <= 0) {
      this.formAlta.precioMayoreo5 = null;
      this.formAlta.precioMayoreo10 = null;
      return;
    }
    this.calcularMayoreoAltaConCompraFinal();
  }

  /** Mayoreo con piso = compra final (incluye bastón si Falta armar). */
  private calcularMayoreoAltaConCompraFinal(): void {
    const cabeza = this.formAlta.precioCompra;
    const final = this.compraAltaEfectiva;
    this.formAlta.precioCompra = final;
    this.calcularMayoreo(this.formAlta);
    this.formAlta.precioCompra = cabeza;
  }

  private calcularMayoreo(f: FormProducto): void {
    // Mayoreo = descuento % sobre menudeo; nunca bajo compra.
    // Si no hay % configurado, no toca los precios mayoreo ya guardados.
    const menudeo = Number(f.precioVenta) || 0;
    const compra = Number(f.precioCompra) || 0;
    if (menudeo <= 0) return;
    if (this.pct.mayoreo5 != null && String(this.pct.mayoreo5).trim() !== '') {
      f.precioMayoreo5 = noBajoCompra(
        precioConDescuentoEntero(menudeo, Number(this.pct.mayoreo5)),
        compra
      );
    }
    if (this.pct.mayoreo10 != null && String(this.pct.mayoreo10).trim() !== '') {
      f.precioMayoreo10 = noBajoCompra(
        precioConDescuentoEntero(menudeo, Number(this.pct.mayoreo10)),
        compra
      );
    }
  }

  cargar(): void {
    this.cargando = true;
    this.api.inventario().subscribe({
      next: (i) => {
        this.items = [...i].sort((a, b) => compararNombreNatural(a.nombre, b.nombre));
        this.desdeCache = false;
        this.cargando = false;
        this.rebuildFiltrados();
        this.aplicarQueryEditar();
      },
      error: (e) => {
        this.cargando = false;
        if (this.items.length === 0) {
          this.error = e.error?.error || 'No se pudo cargar inventario';
        }
      },
    });
    this.api.ajustesInventario().subscribe({
      next: (a) => {
        this.ajustes = a;
        this.pagAjustes.setItems(a, false);
      },
    });
    this.api.margenes().subscribe({
      next: (m) => {
        this.margen = m;
        this.pct = {
          min: Number(m.porcentajeMin),
          max: Number(m.porcentajeMax),
          mayoreo5: m.porcentajeMayoreo5 == null ? null : Number(m.porcentajeMayoreo5),
          mayoreo10: m.porcentajeMayoreo10 == null ? null : Number(m.porcentajeMayoreo10),
        };
      },
    });
  }

  /** Pinta al instante lo cacheado (prefetch / visita previa) mientras llega la red. */
  private async pintarDesdeCache(): Promise<void> {
    try {
      const cached = await this.offline.getCached<InventarioItem[]>('GET', '/api/inventario');
      if (!Array.isArray(cached) || cached.length === 0 || this.items.length > 0) return;
      this.items = [...cached].sort((a, b) => compararNombreNatural(a.nombre, b.nombre));
      this.desdeCache = true;
      this.cargando = false;
      this.rebuildFiltrados();
    } catch {
      /* ignore */
    }
  }

  /** Desde Ventas: /inventario?editar=id o ?ajuste=id. */
  private aplicarQueryEditar(): void {
    const rawEdit = this.route.snapshot.queryParamMap.get('editar');
    const rawAjuste = this.route.snapshot.queryParamMap.get('ajuste');
    const raw = rawAjuste || rawEdit;
    if (!raw) return;
    const id = Number(raw);
    if (!Number.isFinite(id) || id <= 0) return;
    const item = this.items.find((x) => x.id === id);
    if (!item) return;
    this.listaAbierta = true;
    this.filtro = item.nombre;
    this.filtroTexto = item.nombre;
    this.rebuildFiltrados(true);
    const idx = this.filtrados.findIndex((x) => x.id === id);
    if (idx >= 0) {
      this.pag.pagina = Math.floor(idx / this.pag.pageSize) + 1;
    }
    if (rawAjuste) this.iniciarAjuste(item);
    else this.editar(item);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true,
    });
  }

  aplicarMargenesManuales(): void {
    this.normalizarPct();
    this.guardarMargenes();
  }

  private normalizarPct(): void {
    this.pct.min = Math.max(0, +Number(this.pct.min).toFixed(1));
    this.pct.max = Math.max(0, +Number(this.pct.max).toFixed(1));
    this.pct.mayoreo5 = this.pctOpcional(this.pct.mayoreo5);
    this.pct.mayoreo10 = this.pctOpcional(this.pct.mayoreo10);
    if (this.pct.min > this.pct.max) this.pct.max = this.pct.min;
    // Descuento: ≥10 L debe ser ≥ ≥5 L
    if (
      this.pct.mayoreo5 != null &&
      this.pct.mayoreo10 != null &&
      this.pct.mayoreo10 < this.pct.mayoreo5
    ) {
      this.pct.mayoreo10 = this.pct.mayoreo5;
    }
  }

  private pctOpcional(raw: number | null | string): number | null {
    if (raw == null || String(raw).trim() === '') return null;
    const n = Math.max(0, Math.min(100, +Number(raw).toFixed(1)));
    return Number.isFinite(n) ? n : null;
  }

  private pctDesdeDto(m: MargenConfig): typeof this.pct {
    return {
      min: Number(m.porcentajeMin),
      max: Number(m.porcentajeMax),
      mayoreo5: m.porcentajeMayoreo5 == null ? null : Number(m.porcentajeMayoreo5),
      mayoreo10: m.porcentajeMayoreo10 == null ? null : Number(m.porcentajeMayoreo10),
    };
  }

  guardarMargenes(): void {
    this.error = '';
    this.ok = '';
    this.guardandoMargen = true;
    this.api
      .actualizarMargenes({
        porcentajeMin: this.pct.min,
        porcentajeMax: this.pct.max,
        porcentajeMayoreo5: this.pct.mayoreo5,
        porcentajeMayoreo10: this.pct.mayoreo10,
      })
      .subscribe({
        next: (m) => {
          this.margen = m;
          this.pct = this.pctDesdeDto(m);
          this.guardandoMargen = false;
          this.ok = 'Márgenes guardados: Mín/Máx solo actualizan columnas sugeridas';
          this.cargar();
        },
        error: (e) => {
          this.guardandoMargen = false;
          this.error = e.error?.error || 'No se pudieron guardar los márgenes';
        },
      });
  }

  async aplicarPreciosDesdeMargenes(): Promise<void> {
    this.normalizarPct();
    const ok = await this.confirmDlg.ask(
      '¿Recalcular mayoreo (≥5 / ≥10) como descuento sobre menudeo con estos %? Los precios no bajarán de la compra.',
      { confirmarTexto: 'Recalcular' }
    );
    if (!ok) return;
    this.error = '';
    this.ok = '';
    this.guardandoMargen = true;
    this.api
      .actualizarMargenes({
        porcentajeMin: this.pct.min,
        porcentajeMax: this.pct.max,
        porcentajeMayoreo5: this.pct.mayoreo5,
        porcentajeMayoreo10: this.pct.mayoreo10,
      })
      .subscribe({
        next: () => {
          this.api.aplicarPreciosDesdeMargenes().subscribe({
            next: (m) => {
              this.margen = m;
              this.pct = this.pctDesdeDto(m);
              this.guardandoMargen = false;
              this.ok = 'Columnas recalculadas';
              this.cargar();
            },
            error: (e) => {
              this.guardandoMargen = false;
              this.error = e.error?.error || 'No se pudieron recalcular las columnas';
            },
          });
        },
        error: (e) => {
          this.guardandoMargen = false;
          this.error = e.error?.error || 'No se pudieron guardar los márgenes';
        },
      });
  }

  private bodyDesde(
    f: FormProducto,
    opts?: { cantidadDefaultUno?: boolean; traeBastonIncluido?: boolean | null }
  ): Record<string, unknown> {
    this.calcularMayoreo(f);
    let cantidad = Number(f.cantidadInicial);
    if (opts?.cantidadDefaultUno && (f.cantidadInicial == null || String(f.cantidadInicial).trim() === '')) {
      cantidad = 1;
    }
    const usaBaston = !!f.usaBaston && !f.esBaston;
    const body: Record<string, unknown> = {
      nombre: f.nombre,
      precioCompra: Number(f.precioCompra) || 0,
      cantidadInicial: Number.isFinite(cantidad) ? cantidad : 0,
      precioMayoreo5: f.precioMayoreo5,
      precioMayoreo10: f.precioMayoreo10,
      precioVenta: f.precioVenta,
      vendePor: f.vendePor || 'LITROS',
      departamento: f.departamento || 'LIMPIEZA',
      esBaston: !!f.esBaston,
      usaBaston,
      bastonesPorUnidad: usaBaston ? Number(f.bastonesPorUnidad) || 1 : 1,
      bastonProductoId: usaBaston ? f.bastonProductoId : null,
    };
    if (opts && 'traeBastonIncluido' in opts) {
      body['traeBastonIncluido'] = usaBaston ? opts.traeBastonIncluido : null;
    }
    return body;
  }

  guardarNuevo(): void {
    this.error = '';
    this.ok = '';
    if (!this.formAlta.nombre?.trim()) {
      this.error = 'Indica el nombre del producto';
      return;
    }
    const cant = this.cantidadAltaEfectiva;
    if (cant == null || cant <= 0) {
      this.error = 'La cantidad comprada no es válida';
      return;
    }
    this.sincronizarPreciosAlta();
    const cabeza = this.unitarioAltaCabeza;
    if (cabeza == null || cabeza <= 0) {
      this.error = 'Indica el total pagado o el precio por pieza';
      return;
    }
    const compraCat = this.compraAltaEfectiva;
    if (compraCat == null || compraCat <= 0) {
      this.error = 'No se pudo calcular el precio unitario';
      return;
    }
    // Al backend va la cabeza (unitario); si Falta armar, el server suma el bastón.
    this.formAlta.precioCompra = cabeza;
    if (
      this.formAlta.precioVenta == null ||
      String(this.formAlta.precioVenta).trim() === '' ||
      !Number.isFinite(Number(this.formAlta.precioVenta)) ||
      Number(this.formAlta.precioVenta) <= 0
    ) {
      this.error = 'Indica el precio de menudeo';
      return;
    }
    if (Number(this.formAlta.precioVenta) < compraCat) {
      this.error =
        this.tipoBastonAlta === 'FALTA'
          ? 'El menudeo no puede ser menor a compra (cabeza + bastón)'
          : 'El menudeo no puede ser menor al precio de compra';
      return;
    }
    // Mayoreo / piso con la compra de catálogo (incluye bastón si Falta armar).
    const compraGuardada = this.formAlta.precioCompra;
    this.formAlta.precioCompra = compraCat;
    this.calcularMayoreo(this.formAlta);
    this.formAlta.precioCompra = compraGuardada;
    if (
      this.formAlta.precioMayoreo5 != null &&
      Number(this.formAlta.precioMayoreo5) < compraCat
    ) {
      this.error = 'El mayoreo ≥5 no puede ser menor al precio de compra';
      return;
    }
    if (
      this.formAlta.precioMayoreo10 != null &&
      Number(this.formAlta.precioMayoreo10) < compraCat
    ) {
      this.error = 'El mayoreo ≥10 no puede ser menor al precio de compra';
      return;
    }
    const trae =
      this.tipoBastonAlta === 'TRAE' ? true : this.tipoBastonAlta === 'FALTA' ? false : null;
    const body = this.bodyDesde(this.formAlta, {
      cantidadDefaultUno: true,
      traeBastonIncluido: trae,
    });
    this.api.crearProducto(body).subscribe({
      next: () => {
        this.formAlta = this.formVacio();
        this.tipoBastonAlta = 'NA';
        this.altaPrecioOrigen = 'total';
        this.ok = 'Producto agregado';
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'Error al guardar producto'),
    });
  }

  async guardarEdicion(): Promise<void> {
    if (!this.editando) return;
    this.error = '';
    if (!this.form.nombre?.trim()) {
      this.error = 'Indica el nombre del producto';
      return;
    }
    const compraEdit = Number(this.form.precioCompra) || 0;
    const menudeoEdit = Number(this.form.precioVenta);
    if (
      compraEdit > 0 &&
      Number.isFinite(menudeoEdit) &&
      menudeoEdit > 0 &&
      menudeoEdit < compraEdit
    ) {
      this.error = 'El menudeo no puede ser menor al precio de compra';
      return;
    }
    this.calcularMayoreo(this.form);
    if (
      compraEdit > 0 &&
      this.form.precioMayoreo5 != null &&
      Number(this.form.precioMayoreo5) < compraEdit
    ) {
      this.error = 'El mayoreo ≥5 no puede ser menor al precio de compra';
      return;
    }
    if (
      compraEdit > 0 &&
      this.form.precioMayoreo10 != null &&
      Number(this.form.precioMayoreo10) < compraEdit
    ) {
      this.error = 'El mayoreo ≥10 no puede ser menor al precio de compra';
      return;
    }
    const body = this.bodyDesde(this.form);
    const anterior = Number(this.editando.precioVentaHoy);
    const nuevo = Number(this.form.precioVenta);
    const cambioMenudeo =
      Number.isFinite(nuevo) &&
      nuevo > 0 &&
      (!Number.isFinite(anterior) || Math.abs(anterior - nuevo) > 0.009);
    if (cambioMenudeo) {
      const ok = await this.confirmDlg.ask(
        `¿Modificar el menudeo de $${anterior.toFixed(2)} a $${nuevo.toFixed(2)}?\nSe registrará en el histórico de precios.`,
        { titulo: 'Cambiar menudeo', confirmarTexto: 'Confirmar' }
      );
      if (!ok) return;
    } else {
      delete body['precioVenta'];
    }

    this.api.actualizarProducto(this.editando.id, body).subscribe({
      next: () => {
        this.cancelar();
        this.ok = 'Producto actualizado';
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'Error al guardar producto'),
    });
  }

  editar(item: InventarioItem): void {
    this.editando = item;
    this.form = {
      nombre: item.nombre,
      precioCompra: item.precioCompra,
      totalPagado: null,
      cantidadInicial: item.cantidadInicial,
      precioVenta: item.precioVentaHoy,
      precioMayoreo5: item.precioMayoreo5,
      precioMayoreo10: item.precioMayoreo10,
      vendePor: item.vendePor === 'PIEZA' ? 'PIEZA' : 'LITROS',
      departamento: inferirDepartamento(item.vendePor, item.nombre, item.departamento),
      esBaston: !!item.esBaston,
      usaBaston: !!item.usaBaston,
      bastonesPorUnidad: Number(item.bastonesPorUnidad) || 1,
      bastonProductoId: item.bastonProductoId ?? null,
    };
    this.error = '';
    this.cancelarAjuste();
    this.scrollAProducto(item.id);
  }

  private scrollAProducto(id: number): void {
    setTimeout(() => {
      const candidatos = [
        document.getElementById('inv-row-' + id),
        document.getElementById('inv-card-' + id),
      ];
      const el = candidatos.find((n) => n != null && this.estaVisible(n));
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
  }

  /** Fila de tabla en PC o tarjeta en móvil (la otra vista está oculta). */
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

  cancelar(volverAlProducto = true): void {
    const id = this.editando?.id ?? this.formAjuste.productoId;
    this.editando = null;
    this.form = this.formVacio();
    this.cancelarAjuste(false);
    if (volverAlProducto && id != null) this.scrollAProducto(id);
  }

  async eliminar(item: InventarioItem): Promise<void> {
    const ok = await this.confirmDlg.ask(
      `¿Quitar «${item.nombre}» del inventario?\n\nSi tiene ventas o compras, se oculta pero el historial se conserva.`,
      {
        titulo: 'Quitar del inventario',
        confirmarTexto: 'Quitar',
      }
    );
    if (!ok) return;
    this.error = '';
    this.api.eliminarProducto(item.id).subscribe({
      next: () => {
        if (this.editando?.id === item.id) this.cancelar();
        else if (this.mostrandoAjusteEn(item)) this.cancelarAjuste();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo quitar el producto'),
    });
  }
}
