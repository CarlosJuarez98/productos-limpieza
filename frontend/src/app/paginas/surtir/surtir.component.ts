import { DineroDirective } from '../../dinero.directive';
import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ApiService } from '../../api.service';
import { CapturaDraftService } from '../../captura-draft.service';
import { ClearableDirective } from '../../clearable.directive';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import {
  inferirDepartamento,
  etiquetaPrecioUnidad,
  Entrada,
  InventarioItem,
  MargenConfig,
  ApartadoRubro,
  AdelantoProveedor,
  AdelantoProveedorResumen,
  PedidoAbono,
  PedidoLinea,
  PedidoRegistrado,
  PedidoSugerido,
  PrestamoAdminResumen,
} from '../../modelos';
import { PaginacionEstado } from '../../paginacion.util';
import { PaginadorComponent } from '../../paginador.component';
import { PullRefreshService } from '../../pull-refresh.service';
import { FechaDmYPipe } from '../../fecha-dmy.pipe';
import { ProductoAutocompleteComponent } from '../../producto-autocomplete.component';
import { FechaDiaComponent } from '../../fecha-dia.component';
import { SoloNumerosDirective } from '../../solo-numeros.directive';
import { enviarTextoWhatsApp } from '../../ticket-whatsapp.util';
import { firstValueFrom } from 'rxjs';
import {
  capturaGuardarScrollMain,
  capturaPaginaVisible,
  capturaRestaurarScrollMain,
  noBajoCompra,
  precioConDescuentoEntero,
  precioConMargenArriba,
} from '../../captura-focus.util';

type LineaEditable = PedidoLinea & {
  pedir: number | null;
  incluido: boolean;
  extra?: boolean;
  /** Solo pedido: aún no existe en inventario; se da de alta al registrar el pedido (stock 0). */
  pendienteCatalogo?: boolean;
};
type ModoPeriodo = '4_semanas' | 'mes_pasado' | 'mes_actual' | 'custom';
type GrupoPedido = 'LIMPIEZA' | 'JARCERIA';
type FiltroDepto = 'todo' | 'limpieza' | 'jarceria';
type CambioPrecio = 'SUBIO' | 'BAJO' | 'IGUAL' | null;
type TipSurtirEstado = 'urgente' | 'pronto' | 'ok' | 'sin_dato';

/** Escoba / jalador / mechudo (y trapeador) → van a lista Armar con bastón. */
function nombreSugiereUsaBaston(nombre: string | null | undefined): boolean {
  return /escoba|jalador|mechudo|trapeador/i.test(nombre || '');
}

type ReciboDraftSnap = {
  itemId: number;
  productoId?: number;
  pedida: number | null;
  recibida: number | null;
  precioUnitario?: number | null;
  totalPagado: number | null;
  precioVenta?: number | null;
  precioMayoreo5?: number | null;
  precioMayoreo10?: number | null;
  usaBaston?: boolean;
  traeBastonIncluido?: boolean;
};
type TipSurtir = {
  depto: GrupoPedido;
  titulo: string;
  ultimoIso: string | null;
  ultimoTexto: string;
  diasDesde: number | null;
  cicloDias: number | null;
  recomendadoIso: string | null;
  recomendadoTexto: string;
  estado: TipSurtirEstado;
  detalle: string;
};
type ReciboEdit = {
  itemId: number;
  productoId: number;
  productoNombre: string;
  pedida: number | null;
  pedidaInicial: number;
  recibidaInicial: number;
  /** Vacío = aún no capturado (no suma). */
  recibida: number | null;
  /** $/pza o $/L del proveedor (editable; recalcula el total). */
  precioUnitario: number | null;
  /** Importe total de la nota por esta línea (editable; recalcula el unitario). */
  totalPagado: number | null;
  /** Precio compra de catálogo (solo referencia). */
  precioCompra: number | null;
  unidad: string;
  departamento: GrupoPedido;
  /**
   * Stub de +Nuevo: aún no tiene menudeo/mayoreo.
   * Al recibir (>0) hay que completar precios → inventario usable.
   */
  completarAlta: boolean;
  precioVenta: number | null;
  precioMayoreo5: number | null;
  precioMayoreo10: number | null;
  /** Producto usa bastón: si false al recibir, suma a pendiente de armar. */
  usaBaston: boolean;
  /** true = llegó con bastón; false = sin bastón (pendiente armar). */
  traeBastonIncluido: boolean;
};
type DraftSurtir = {
  v: 1 | 2;
  porcentajeExtra: number;
  filtroDepto: FiltroDepto;
  desde: string;
  hasta: string;
  diasCobertura: number | null;
  modoPeriodo: ModoPeriodo;
  ultimo: PedidoSugerido | null;
  lineas: LineaEditable[];
  pedidoExpandidoId: number | null;
  /** Captura del pedido expandido (compat). */
  recibos: ReciboDraftSnap[];
  /** Capturas por pedido: no se pierden al colapsar, agregar ítem o cambiar pantalla. */
  recibosPorPedido?: Record<string, ReciboDraftSnap[]>;
  fechaLimitePago: string;
  abonoNuevo: { fecha: string; monto: number | null; nota: string };
};

@Component({
  selector: 'app-surtir',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ClearableDirective,
    SoloNumerosDirective, DineroDirective,
    PaginadorComponent,
    FechaDmYPipe, PageAlertsComponent,
    ProductoAutocompleteComponent,
    FechaDiaComponent,
  ],
  templateUrl: './surtir.component.html',
  styleUrl: './surtir.component.scss',
})
export class SurtirComponent implements OnInit, OnDestroy {
  error = '';
  ok = '';
  cargando = false;
  registrando = false;
  porcentajeExtra = 20;
  readonly colchones = [0, 10, 20, 30, 40, 50] as const;
  modoPeriodo: ModoPeriodo = '4_semanas';
  filtroDepto: FiltroDepto = 'todo';
  desde = '';
  hasta = '';
  diasCobertura: number | null = null;
  lineas: LineaEditable[] = [];
  ultimo: PedidoSugerido | null = null;
  pedidos: PedidoRegistrado[] = [];
  pedidoExpandidoId: number | null = null;
  /** Edición de cantidades recibidas del pedido expandido. */
  recibosEdit: ReciboEdit[] = [];
  guardandoRecepcion = false;
  guardandoPedidaId: number | null = null;
  editandoPedidaId: number | null = null;
  productos: InventarioItem[] = [];
  /** Historial de entradas (fecha desc) para comparar unitario vs última compra. */
  entradas: Entrada[] = [];
  saldoProductos = 0;
  /** Cuánto le debe el negocio al admin (préstamos con dinero propio). */
  saldoMeDebeNegocio = 0;
  prestamosResumen: PrestamoAdminResumen | null = null;
  /** Si falla /api/prestamos-admin (backend viejo o sin reiniciar). */
  errorPrestamosAdmin = '';
  adelantoResumen: AdelantoProveedorResumen | null = null;
  errorAdelanto = '';
  adelantoNuevo = {
    fecha: '',
    monto: null as number | null,
    nota: '',
  };
  adelantoOrigen: 'PRODUCTOS' | 'MI_DINERO' | 'MIXTO' = 'PRODUCTOS';
  /** En MIXTO: líneas de apartados (el faltante del total = mi dinero). */
  adelantoPartes: { categoria: string; monto: number | null }[] = [];
  guardandoAdelanto = false;
  /** Historial de adelantos: oculto hasta que lo abras. */
  adelantoHistorialAbierto = false;
  editandoAdelantoId: number | null = null;
  editAdelanto = {
    fecha: '',
    monto: null as number | null,
    nota: '',
    conDineroPropio: false,
    categoria: 'PRODUCTOS',
  };
  guardandoEditAdelanto = false;
  /** Rubros de apartados para elegir de dónde te pagan. */
  rubrosApartado: ApartadoRubro[] = [];
  saldosApartado: Record<string, number> = {};
  /** PRODUCTOS | MI_DINERO | MIXTO | ADELANTO (saldo a favor con el proveedor). */
  abonoOrigen: 'PRODUCTOS' | 'MI_DINERO' | 'MIXTO' | 'ADELANTO' = 'PRODUCTOS';
  /** En MIXTO: líneas de apartados (el faltante del total = mi dinero). */
  abonoPartes: { categoria: string; monto: number | null }[] = [];
  devolucionAdmin = {
    fecha: '',
    monto: null as number | null,
    nota: '',
    categoria: 'PRODUCTOS',
  };
  guardandoDevolucion = false;
  altaProductoId: number | null = null;
  altaCantidad: number | null = null;
  altaNuevoProducto = false;
  altaNuevoNombre = '';
  altaNuevoVendePor: 'LITROS' | 'PIEZA' = 'LITROS';
  altaNuevoDepto: 'LIMPIEZA' | 'JARCERIA' = 'LIMPIEZA';
  private pendienteSeq = -1;
  altaPedidoProductoId: number | null = null;
  altaPedidoCantidad: number | null = null;
  /** +Nuevo dentro del pedido expandido (extra del proveedor). */
  altaPedidoNuevo = false;
  altaPedidoNuevoNombre = '';
  altaPedidoNuevoVendePor: 'LITROS' | 'PIEZA' = 'PIEZA';
  altaPedidoNuevoDepto: GrupoPedido = 'JARCERIA';
  pagadoAhora: number | null = null;
  fechaLimitePago = '';
  abonoNuevo = { fecha: '', monto: null as number | null, nota: '' };
  editandoAbonoId: number | null = null;
  editAbono = { fecha: '', monto: null as number | null, nota: '' };
  guardandoAbono = false;
  compartiendoWhatsApp = false;
  pagLitros = new PaginacionEstado<LineaEditable>(12);
  pagPiezas = new PaginacionEstado<LineaEditable>(12);
  tipsSurtir: TipSurtir[] = [];
  /** % márgenes para min/máx y mayoreo al completar producto nuevo. */
  private pct: {
    mayoreo5: number | null;
    mayoreo10: number | null;
    min: number;
    max: number;
  } = { mayoreo5: null, mayoreo10: null, min: 46.5, max: 63 };
  /** Listas del punto 2: se pueden contraer. */
  limpiaAbierta = true;
  jarceriaAbierta = true;
  private pullSub?: Subscription;
  private static readonly DRAFT = 'surtir';
  private draftTimer: ReturnType<typeof setTimeout> | null = null;
  private fechaLimiteTimer: ReturnType<typeof setTimeout> | null = null;
  /** Recibos del borrador a aplicar cuando lleguen los pedidos. */
  private draftRecepcionPendiente: DraftSurtir | null = null;

  constructor(
    private api: ApiService,
    private pullRefresh: PullRefreshService,
    private confirmDlg: ConfirmDialogService,
    private drafts: CapturaDraftService
  ) {}

  ngOnInit(): void {
    this.aplicarModoPeriodo();
    this.restaurarBorradorSugerido();
    this.drafts.restaurarCampos('surtir-extra', this);
    this.cargarPedidos();
    this.cargarSaldoProductos();
    this.cargarPrestamosAdmin();
    this.cargarAdelantosProveedor();
    this.cargarEntradas();
    this.cargarMargenes();
    this.api.inventario().subscribe({
      next: (p) => {
        this.productos = p;
        this.recalcularTipsSurtir();
      },
      error: () => (this.productos = []),
    });
    this.pullSub = this.pullRefresh.refresh$.subscribe(() => {
      this.cargarPedidos();
      this.cargarSaldoProductos();
      this.cargarPrestamosAdmin();
      this.cargarAdelantosProveedor();
      this.cargarEntradas();
      this.cargarMargenes();
      this.api.inventario().subscribe({
        next: (p) => {
          this.productos = p;
          this.recalcularTipsSurtir();
        },
      });
    });
  }

  private cargarMargenes(): void {
    this.api.margenes().subscribe({
      next: (m: MargenConfig) => {
        this.pct.mayoreo5 = m.porcentajeMayoreo5 == null ? null : Number(m.porcentajeMayoreo5);
        this.pct.mayoreo10 = m.porcentajeMayoreo10 == null ? null : Number(m.porcentajeMayoreo10);
        this.pct.min = Number(m.porcentajeMin) || 46.5;
        this.pct.max = Number(m.porcentajeMax) || 63;
      },
    });
  }

  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'surtir-pedido',
      this,
      ['pedidoExpandidoId', 'pagadoAhora', 'altaPedidoProductoId', 'altaPedidoCantidad', 'altaPedidoNuevo', 'altaPedidoNuevoNombre', 'altaPedidoNuevoVendePor', 'altaPedidoNuevoDepto', 'abonoOrigen', 'abonoPartes', 'editandoAbonoId', 'editAbono'],
      this.registrando || this.guardandoAbono
    );
    this.drafts.guardarCampos(
      'surtir-extra',
      this,
      ['altaProductoId', 'altaCantidad', 'altaNuevoProducto', 'altaNuevoNombre', 'altaNuevoVendePor', 'altaNuevoDepto', 'adelantoNuevo', 'adelantoOrigen', 'adelantoPartes', 'editandoAdelantoId', 'editAdelanto', 'devolucionAdmin'],
      this.guardandoAdelanto || this.guardandoEditAdelanto || this.guardandoDevolucion
    );
    this.persistirBorrador();
    if (this.draftTimer != null) clearTimeout(this.draftTimer);
    if (this.fechaLimiteTimer != null) clearTimeout(this.fechaLimiteTimer);
    this.pullSub?.unsubscribe();
  }

  @HostListener('window:pagehide')
  onPageHide(): void {
    capturaGuardarScrollMain();
    this.persistirBorrador();
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (!capturaPaginaVisible()) {
      capturaGuardarScrollMain();
      this.persistirBorrador();
      return;
    }
    capturaRestaurarScrollMain();
  }

  private cargarEntradas(): void {
    this.api.entradas().subscribe({
      next: (e) => (this.entradas = e || []),
      error: () => (this.entradas = []),
    });
  }

  cargarPedidos(): void {
    this.api.pedidos().subscribe({
      next: (p) => {
        this.pedidos = p;
        this.recalcularTipsSurtir();
        this.aplicarDraftRecepcionPendiente();
      },
      error: () => {
        this.pedidos = [];
        this.recalcularTipsSurtir();
      },
    });
  }

  /** Tips de surtido guiados por stock (no por calendario: hay productos lentos). */
  recalcularTipsSurtir(): void {
    this.tipsSurtir = [
      this.construirTipSurtir('LIMPIEZA', 'Limpieza / productos'),
      this.construirTipSurtir('JARCERIA', 'Jarcería'),
    ];
  }

  private construirTipSurtir(depto: GrupoPedido, titulo: string): TipSurtir {
    const hoy = this.hoyLocal();
    const fechas = this.fechasSurtirDepto(depto);
    const ultimoIso = fechas.length ? fechas[fechas.length - 1] : null;
    const diasDesde = ultimoIso ? this.diasEntre(ultimoIso, hoy) : null;
    const stock = this.resumenStockDepto(depto);
    const criticos = stock.enCero + stock.bajos;

    let estado: TipSurtirEstado;
    if (stock.total === 0) {
      estado = 'sin_dato';
    } else if (stock.enCero >= 3 || criticos >= 8) {
      estado = 'urgente';
    } else if (stock.enCero >= 1 || stock.bajos >= 2) {
      estado = 'pronto';
    } else {
      estado = 'ok';
    }

    const stockTxt =
      stock.total === 0
        ? 'Sin productos en inventario'
        : stock.enCero === 0 && stock.bajos === 0
          ? `Stock bien · ${stock.total} producto(s)`
          : [
              stock.enCero > 0 ? `${stock.enCero} en cero` : null,
              stock.bajos > 0 ? `${stock.bajos} bajos` : null,
            ]
              .filter(Boolean)
              .join(' · ');

    let recomendadoTexto: string;
    let recomendadoIso: string | null = null;
    if (estado === 'urgente') {
      recomendadoIso = hoy;
      recomendadoTexto = 'Surtir ahora · prioriza los que van en cero';
    } else if (estado === 'pronto') {
      recomendadoIso = hoy;
      recomendadoTexto = 'Conviene surtir pronto · reponer bajos y ceros';
    } else if (estado === 'ok') {
      recomendadoTexto = 'No urge · el stock aguanta';
    } else {
      recomendadoTexto = 'Carga inventario para ver la guía';
    }

    return {
      depto,
      titulo,
      ultimoIso,
      ultimoTexto: stockTxt,
      diasDesde,
      cicloDias: null,
      recomendadoIso,
      recomendadoTexto,
      estado,
      detalle: '',
    };
  }

  private resumenStockDepto(depto: GrupoPedido): {
    total: number;
    enCero: number;
    bajos: number;
  } {
    let total = 0;
    let enCero = 0;
    let bajos = 0;
    for (const p of this.productos) {
      if (inferirDepartamento(p.vendePor, p.nombre, p.departamento) !== depto) continue;
      total++;
      const stock = Number(p.stockActual) || 0;
      if (stock <= 0) {
        enCero++;
        continue;
      }
      const umbral = p.vendePor === 'PIEZA' ? 1 : 2;
      if (stock <= umbral) bajos++;
    }
    return { total, enCero, bajos };
  }

  private textoUltimo(iso: string, diasDesde: number): string {
    if (diasDesde === 0) return `Hoy (${this.formatoCorto(iso)})`;
    if (diasDesde === 1) return `Ayer (${this.formatoCorto(iso)})`;
    return `Hace ${diasDesde} días · ${this.formatoCorto(iso)}`;
  }

  private formatoCorto(iso: string): string {
    const [y, m, d] = iso.split('-');
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const mi = Number(m) - 1;
    return `${Number(d)}-${meses[mi] || m}-${y}`;
  }

  private fechasSurtirDepto(depto: GrupoPedido): string[] {
    const set = new Set<string>();
    for (const p of this.pedidos) {
      if (!p.fecha || !this.pedidoTieneDepto(p, depto)) continue;
      set.add(p.fecha);
    }
    return [...set].sort();
  }

  private pedidoTieneDepto(p: PedidoRegistrado, depto: GrupoPedido): boolean {
    const items = p.items || [];
    if (!items.length) return false;
    return items.some((it) => {
      const prod = this.productos.find((x) => x.id === it.productoId);
      return (
        inferirDepartamento(it.vendePor, it.productoNombre, prod?.departamento) === depto
      );
    });
  }

  private diasEntre(desdeIso: string, hastaIso: string): number {
    const [y1, m1, d1] = desdeIso.split('-').map(Number);
    const [y2, m2, d2] = hastaIso.split('-').map(Number);
    const a = Date.UTC(y1, m1 - 1, d1);
    const b = Date.UTC(y2, m2 - 1, d2);
    return Math.round((b - a) / 86400000);
  }

  etiquetaEstadoTip(estado: TipSurtirEstado): string {
    if (estado === 'urgente') return 'Surtir ya';
    if (estado === 'pronto') return 'Pronto';
    if (estado === 'ok') return 'Stock ok';
    return 'Sin datos';
  }

  cargarSaldoProductos(): void {
    this.api.apartados().subscribe({
      next: (r) => {
        const t = r.totales || {};
        this.saldosApartado = t;
        this.rubrosApartado = (r.rubros || []).filter((x) => x.activo !== false);
        this.saldoProductos = Number(t['PRODUCTOS'] ?? t['productos'] ?? 0) || 0;
        if (
          this.devolucionAdmin.categoria &&
          !this.rubrosApartado.some((x) => x.codigo === this.devolucionAdmin.categoria)
        ) {
          this.devolucionAdmin.categoria = this.rubrosApartado[0]?.codigo || 'PRODUCTOS';
        }
      },
      error: () => {
        this.saldoProductos = 0;
        this.saldosApartado = {};
        this.rubrosApartado = [];
      },
    });
  }

  saldoApartadoDe(codigo: string): number {
    if (!codigo) return 0;
    const t = this.saldosApartado;
    return Number(t[codigo] ?? t[codigo.toUpperCase()] ?? t[codigo.toLowerCase()] ?? 0) || 0;
  }

  alcanzaDevolucionAdmin(): boolean {
    const monto = Number(this.devolucionAdmin.monto) || 0;
    if (monto <= 0) return true;
    return monto <= this.saldoApartadoDe(this.devolucionAdmin.categoria) + 0.009;
  }

  cargarPrestamosAdmin(): void {
    this.api.prestamosAdmin().subscribe({
      next: (r) => {
        this.errorPrestamosAdmin = '';
        this.prestamosResumen = r;
        this.saldoMeDebeNegocio = Number(r.saldo) || 0;
        if (!this.devolucionAdmin.fecha) {
          this.devolucionAdmin.fecha = this.hoyLocal();
        }
      },
      error: (e) => {
        this.prestamosResumen = null;
        this.saldoMeDebeNegocio = 0;
        this.errorPrestamosAdmin =
          e?.error?.error ||
          'No se pudo cargar lo que te debe el negocio. Reinicia el backend y recarga.';
      },
    });
  }

  etiquetaOrigenAbono(a: PedidoAbono): string {
    if (a.desdeAdelanto) return 'adelanto';
    if (a.conDineroPropio) return 'mi dinero';
    const cat = a.categoriaApartado;
    if (!cat) return 'apartado';
    return this.nombreRubro(cat);
  }

  get saldoAdelanto(): number {
    return Number(this.adelantoResumen?.saldoDisponible) || 0;
  }

  /** Positivo = le debes; negativo = el proveedor te debe. */
  get netoProveedor(): number {
    return Math.round((this.deudaTotal - this.saldoAdelanto) * 100) / 100;
  }

  get teDebeProveedor(): number {
    return this.netoProveedor < 0 ? Math.round(-this.netoProveedor * 100) / 100 : 0;
  }

  cargarAdelantosProveedor(): void {
    this.api.adelantosProveedor().subscribe({
      next: (r) => {
        this.errorAdelanto = '';
        this.adelantoResumen = r;
        if (!this.adelantoNuevo.fecha) {
          this.adelantoNuevo.fecha = this.hoyLocal();
        }
      },
      error: (e) => {
        this.adelantoResumen = null;
        this.errorAdelanto =
          e?.error?.error ||
          'No se pudo cargar el adelanto al proveedor. Reinicia el backend y recarga.';
      },
    });
  }

  alcanzaAdelantoNuevo(): boolean {
    const monto = Number(this.adelantoNuevo.monto) || 0;
    if (monto <= 0) return true;
    if (this.adelantoOrigen === 'MI_DINERO') return true;
    if (this.adelantoOrigen === 'PRODUCTOS') {
      return monto <= this.saldoProductos + 0.009;
    }
    for (const parte of this.adelantoPartes) {
      const m = Number(parte.monto) || 0;
      if (m <= 0) continue;
      if (m > this.saldoApartadoDe(parte.categoria) + 0.009) return false;
    }
    return true;
  }

  setAdelantoOrigen(origen: 'PRODUCTOS' | 'MI_DINERO' | 'MIXTO'): void {
    this.adelantoOrigen = origen;
    if (origen === 'MIXTO') {
      this.asegurarPartesAdelanto();
      this.repartirAdelantoMixto();
    } else {
      this.adelantoPartes = [];
    }
  }

  onAdelantoMontoChange(): void {
    if (this.adelantoOrigen === 'MIXTO') {
      this.repartirAdelantoMixto();
    }
  }

  private asegurarPartesAdelanto(): void {
    if (this.adelantoPartes.length) return;
    const conSaldo = this.rubrosApartado.filter((r) => this.saldoApartadoDe(r.codigo) > 0.009);
    if (conSaldo.length) {
      this.adelantoPartes = conSaldo.map((r) => ({ categoria: r.codigo, monto: null }));
    } else {
      const def = this.rubrosApartado[0]?.codigo || 'PRODUCTOS';
      this.adelantoPartes = [{ categoria: def, monto: null }];
    }
  }

  private repartirAdelantoMixto(): void {
    this.asegurarPartesAdelanto();
    let resto = Number(this.adelantoNuevo.monto) || 0;
    if (resto <= 0) {
      for (const parte of this.adelantoPartes) parte.monto = null;
      return;
    }
    for (const parte of this.adelantoPartes) {
      if (resto <= 0.009) {
        parte.monto = null;
        continue;
      }
      const disp = this.saldoApartadoDe(parte.categoria);
      const toma = Math.min(resto, disp);
      parte.monto = toma > 0.009 ? Math.round(toma * 100) / 100 : null;
      resto = Math.round((resto - (parte.monto || 0)) * 100) / 100;
    }
  }

  sumaAdelantoApartados(): number {
    let s = 0;
    for (const parte of this.adelantoPartes) {
      const m = Number(parte.monto);
      if (Number.isFinite(m) && m > 0) s += m;
    }
    return Math.round(s * 100) / 100;
  }

  parteAdelantoMiDinero(): number {
    const total = Number(this.adelantoNuevo.monto) || 0;
    if (total <= 0) return 0;
    if (this.adelantoOrigen === 'MI_DINERO') return Math.round(total * 100) / 100;
    if (this.adelantoOrigen === 'PRODUCTOS') return 0;
    return Math.max(0, Math.round((total - this.sumaAdelantoApartados()) * 100) / 100);
  }

  agregarParteAdelanto(): void {
    const usados = new Set(this.adelantoPartes.map((p) => p.categoria));
    const libre = this.rubrosApartado.find((r) => !usados.has(r.codigo));
    if (!libre) {
      this.error = 'Ya agregaste todos los apartados';
      return;
    }
    this.adelantoPartes = [...this.adelantoPartes, { categoria: libre.codigo, monto: null }];
  }

  quitarParteAdelanto(ix: number): void {
    if (this.adelantoPartes.length <= 1) return;
    this.adelantoPartes = this.adelantoPartes.filter((_, i) => i !== ix);
    this.repartirAdelantoMixto();
  }

  onParteAdelantoMontoChange(ix: number): void {
    const parte = this.adelantoPartes[ix];
    if (!parte) return;
    let m = Number(parte.monto);
    if (!Number.isFinite(m) || m < 0) m = 0;
    const maxCat = this.saldoApartadoDe(parte.categoria);
    const total = Number(this.adelantoNuevo.monto) || 0;
    const otros = this.adelantoPartes.reduce((s, p, i) => {
      if (i === ix) return s;
      const v = Number(p.monto);
      return s + (Number.isFinite(v) && v > 0 ? v : 0);
    }, 0);
    const maxTotal = Math.max(0, total - otros);
    m = Math.min(m, maxCat, maxTotal);
    parte.monto = m > 0 ? Math.round(m * 100) / 100 : null;
  }

  private armarPartesAdelanto(monto: number): { categoria: string; monto: number }[] {
    if (this.adelantoOrigen === 'MI_DINERO') {
      return [{ categoria: 'MI_DINERO', monto }];
    }
    if (this.adelantoOrigen === 'PRODUCTOS') {
      return [{ categoria: 'PRODUCTOS', monto }];
    }
    const partes: { categoria: string; monto: number }[] = [];
    for (const p of this.adelantoPartes) {
      const m = Number(p.monto);
      if (Number.isFinite(m) && m > 0.009) {
        partes.push({ categoria: p.categoria, monto: Math.round(m * 100) / 100 });
      }
    }
    const mio = this.parteAdelantoMiDinero();
    if (mio > 0.009) {
      partes.push({ categoria: 'MI_DINERO', monto: mio });
    }
    return partes;
  }

  etiquetaOrigenAdelanto(a: AdelantoProveedor): string {
    if (a.conDineroPropio) return 'mi dinero';
    return this.nombreRubro(a.categoriaApartado || 'PRODUCTOS');
  }

  registrarAdelanto(): void {
    const monto = Number(this.adelantoNuevo.monto);
    if (!this.adelantoNuevo.fecha || !Number.isFinite(monto) || monto <= 0) {
      this.error = 'Indica fecha y cuánto le adelantas al proveedor';
      return;
    }
    if (this.adelantoOrigen === 'PRODUCTOS' && monto > this.saldoProductos + 0.009) {
      this.error = `En Productos solo hay $${this.saldoProductos.toFixed(2)}. Usa «Mixto» o «Con mi dinero».`;
      return;
    }
    if (this.adelantoOrigen === 'MIXTO') {
      this.asegurarPartesAdelanto();
    }
    const partes = this.armarPartesAdelanto(monto);
    const suma = Math.round(partes.reduce((s, x) => s + x.monto, 0) * 100) / 100;
    if (Math.abs(suma - monto) > 0.02) {
      this.error = 'La suma de apartados + tu dinero debe igualar el adelanto';
      return;
    }
    for (const parte of partes) {
      if (parte.categoria === 'MI_DINERO') continue;
      const disp = this.saldoApartadoDe(parte.categoria);
      if (parte.monto > disp + 0.009) {
        this.error = `En ${this.nombreRubro(parte.categoria)} solo hay $${disp.toFixed(2)}`;
        return;
      }
    }
    const deMio = partes.filter((x) => x.categoria === 'MI_DINERO').reduce((s, x) => s + x.monto, 0);
    const deApts = Math.round((monto - deMio) * 100) / 100;
    this.guardandoAdelanto = true;
    this.error = '';
    this.api
      .registrarAdelantoProveedor({
        fecha: this.adelantoNuevo.fecha,
        monto,
        nota: this.adelantoNuevo.nota || null,
        partes,
      })
      .subscribe({
        next: (r) => {
          this.guardandoAdelanto = false;
          this.adelantoResumen = r;
          this.adelantoNuevo = { fecha: this.hoyLocal(), monto: null, nota: '' };
          this.adelantoPartes = [];
          this.adelantoOrigen = 'PRODUCTOS';
          const queda = Number(r.saldoDisponible) || 0;
          if (deMio > 0.009 && deApts > 0.009) {
            this.ok =
              `Adelanto mixto: $${deApts.toFixed(2)} de apartados + $${deMio.toFixed(2)} de tu dinero.` +
              (queda > 0.009 ? ` El proveedor te queda debiendo $${queda.toFixed(2)}.` : '');
          } else if (deMio > 0.009) {
            const debe = Math.round((this.saldoMeDebeNegocio + deMio) * 100) / 100;
            this.ok =
              `Adelanto con tu dinero. El negocio te debe $${debe.toFixed(2)}.` +
              (queda > 0.009 ? ` El proveedor te queda debiendo $${queda.toFixed(2)}.` : '');
          } else {
            this.ok =
              queda > 0.009
                ? `Adelanto registrado. El proveedor te queda debiendo $${queda.toFixed(2)}.`
                : 'Adelanto registrado y aplicado a lo que ya debías.';
          }
          this.cargarPedidos();
          this.cargarSaldoProductos();
          this.cargarPrestamosAdmin();
        },
        error: (e) => {
          this.guardandoAdelanto = false;
          this.error = e.error?.error || 'No se pudo registrar el adelanto';
        },
      });
  }

  editarAdelanto(a: AdelantoProveedor): void {
    this.editandoAdelantoId = a.id;
    this.editAdelanto = {
      fecha: a.fecha,
      monto: Number(a.monto),
      nota: a.nota || '',
      conDineroPropio: !!a.conDineroPropio,
      categoria: a.categoriaApartado || 'PRODUCTOS',
    };
    this.adelantoHistorialAbierto = true;
  }

  cancelarEditarAdelanto(): void {
    this.editandoAdelantoId = null;
    this.guardandoEditAdelanto = false;
  }

  setEditAdelantoOrigen(valor: string): void {
    if (valor === 'MI_DINERO') {
      this.editAdelanto.conDineroPropio = true;
      return;
    }
    this.editAdelanto.conDineroPropio = false;
    this.editAdelanto.categoria = valor || 'PRODUCTOS';
  }

  guardarEdicionAdelanto(): void {
    if (this.editandoAdelantoId == null) return;
    const monto = Number(this.editAdelanto.monto);
    if (!this.editAdelanto.fecha || !Number.isFinite(monto) || monto <= 0) {
      this.error = 'Indica fecha y monto del adelanto';
      return;
    }
    this.guardandoEditAdelanto = true;
    this.error = '';
    this.api
      .actualizarAdelantoProveedor(this.editandoAdelantoId, {
        fecha: this.editAdelanto.fecha,
        monto,
        nota: this.editAdelanto.nota || null,
        conDineroPropio: this.editAdelanto.conDineroPropio,
        categoria: this.editAdelanto.conDineroPropio ? null : this.editAdelanto.categoria,
      })
      .subscribe({
        next: (r) => {
          this.guardandoEditAdelanto = false;
          this.adelantoResumen = r;
          this.cancelarEditarAdelanto();
          this.ok = 'Adelanto actualizado';
          this.cargarSaldoProductos();
          this.cargarPrestamosAdmin();
        },
        error: (e) => {
          this.guardandoEditAdelanto = false;
          this.error = e.error?.error || 'No se pudo actualizar el adelanto';
        },
      });
  }

  async eliminarAdelanto(a: AdelantoProveedor): Promise<void> {
    const ok = await this.confirmDlg.ask(
      `¿Quitar el adelanto de $${Number(a.monto).toFixed(2)}? Se revierte el gasto o el préstamo.`,
      { confirmarTexto: 'Quitar' }
    );
    if (!ok) return;
    if (this.editandoAdelantoId === a.id) this.cancelarEditarAdelanto();
    this.api.eliminarAdelantoProveedor(a.id).subscribe({
      next: (r) => {
        this.adelantoResumen = r;
        this.ok = 'Adelanto eliminado';
        this.cargarSaldoProductos();
        this.cargarPrestamosAdmin();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo quitar el adelanto'),
    });
  }

  tomarTodoDelAdelanto(p: PedidoRegistrado): void {
    this.setAbonoOrigen('ADELANTO');
    this.pagarTodoLoQueFalta(p);
  }

  aplicarAdelantoAlPedido(p: PedidoRegistrado): void {
    if (this.saldoAdelanto <= 0.009) {
      this.error = 'No hay adelanto disponible con el proveedor';
      return;
    }
    if (this.saldoDe(p) <= 0.009) {
      this.error = 'Este pedido ya está saldado';
      return;
    }
    this.guardandoAbono = true;
    this.api.aplicarAdelantoPedido(p.id).subscribe({
      next: (act) => {
        this.guardandoAbono = false;
        this.reemplazarPedido(act, true);
        this.cargarAdelantosProveedor();
        const falta = this.saldoDe(act);
        this.ok =
          falta > 0.009
            ? `Se tomó del adelanto. Todavía le debes $${falta.toFixed(2)}.`
            : 'Pedido cubierto con el adelanto.';
      },
      error: (e) => {
        this.guardandoAbono = false;
        this.error = e.error?.error || 'No se pudo aplicar el adelanto';
      },
    });
  }

  get pedidosAbiertos(): PedidoRegistrado[] {
    return this.pedidos.filter((p) => p.estado !== 'CERRADO' || this.saldoDe(p) > 0.009);
  }

  get pedidosCerrados(): PedidoRegistrado[] {
    return this.pedidos.filter((p) => p.estado === 'CERRADO' && this.saldoDe(p) <= 0.009).slice(0, 5);
  }

  saldoDe(p: PedidoRegistrado): number {
    return Number(p.saldoProveedor) || 0;
  }

  get deudaTotal(): number {
    return this.pedidos.reduce((s, p) => s + this.saldoDe(p), 0);
  }

  get proximoPago(): string | null {
    const fechas = this.pedidos
      .filter((p) => this.saldoDe(p) > 0.009 && p.fechaLimitePago)
      .map((p) => p.fechaLimitePago as string)
      .sort();
    return fechas[0] || null;
  }

  hoyLocal(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private iso(y: number, m0: number, day: number): string {
    const mm = String(m0 + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${y}-${mm}-${dd}`;
  }

  sumarDias(iso: string, dias: number): string {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + dias);
    return this.iso(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }

  diasEnMes(y: number, m0: number): number {
    return new Date(y, m0 + 1, 0).getDate();
  }

  onModoPeriodo(): void {
    this.aplicarModoPeriodo();
  }

  /** Vacía Limpieza / Jarcería hasta el próximo Levantar. */
  private vaciarSugerido(): void {
    this.lineas = [];
    this.ultimo = null;
    this.syncPag(true);
  }

  textoVacioGrupo(grupo: 'limpieza' | 'jarceria'): string {
    if (this.cargando) return 'Calculando…';
    const hayManual = this.lineas.some((l) => l.incluido && Number(l.pedir) > 0);
    if (!this.ultimo && !hayManual) return 'Pulsa «Levantar pedido» o agrega un producto a mano.';
    return grupo === 'limpieza' ? 'Nada que pedir de limpieza.' : 'Nada que pedir de jarcería.';
  }

  private aplicarModoPeriodo(): void {
    const hoy = new Date();
    const y = hoy.getFullYear();
    const m0 = hoy.getMonth();
    const hoyIso = this.hoyLocal();

    if (this.modoPeriodo === '4_semanas') {
      this.hasta = hoyIso;
      this.desde = this.sumarDias(hoyIso, -27);
      this.diasCobertura = 28;
    } else if (this.modoPeriodo === 'mes_pasado') {
      const prev = new Date(y, m0 - 1, 1);
      const py = prev.getFullYear();
      const pm = prev.getMonth();
      const dias = this.diasEnMes(py, pm);
      this.desde = this.iso(py, pm, 1);
      this.hasta = this.iso(py, pm, dias);
      this.diasCobertura = dias;
    } else if (this.modoPeriodo === 'mes_actual') {
      const dias = this.diasEnMes(y, m0);
      this.desde = this.iso(y, m0, 1);
      this.hasta = hoyIso;
      this.diasCobertura = dias;
    } else if (this.modoPeriodo === 'custom') {
      if (!this.desde || !this.hasta) {
        this.hasta = hoyIso;
        this.desde = this.sumarDias(hoyIso, -29);
      }
      this.diasCobertura = null;
    }
  }

  calcular(): void {
    this.error = '';
    this.ok = '';
    this.cargando = true;
    // Ventana larga de ventas (6 meses) para no omitir productos lentos;
    // cobertura ~1 mes de stock. Los ceros sin ventas también salen (mín. 1).
    const hoyIso = this.hoyLocal();
    this.hasta = hoyIso;
    this.desde = this.sumarDias(hoyIso, -179);
    this.diasCobertura = 28;
    this.modoPeriodo = 'custom';
    const pct = this.ajustarColchon(this.porcentajeExtra);
    this.porcentajeExtra = pct;
    this.api
      .pedidoSugerido({
        desde: this.desde || undefined,
        hasta: this.hasta || undefined,
        diasCobertura: this.diasCobertura,
        porcentajeExtra: pct,
      })
      .subscribe({
        next: (res) => {
          this.ultimo = res;
          this.desde = res.desde;
          this.hasta = res.hasta;
          this.diasCobertura = res.diasCobertura;
          this.porcentajeExtra = this.ajustarColchon(Number(res.porcentajeExtra));
          this.lineas = res.lineas.map((l) => {
            const pedir = this.pedirDesdeColchon(l);
            return {
              ...l,
              sugerido: pedir,
              pedir,
              incluido: true,
            };
          });
          this.syncPag(true);
          this.cargando = false;
          this.ok =
            'Pedido listo: incluye productos en cero (quítalos con × si no los quieres) y ventas de ~6 meses.';
          this.programarBorrador();
        },
        error: (e) => {
          this.error = e.error?.error || 'No se pudo calcular el pedido';
          this.cargando = false;
        },
      });
  }

  /**
   * Pedir inicial = Con colchón redondeado a entero cerrado (14.4→14, 4.8→5).
   * Siempre número entero al arrancar.
   */
  /** En cero y sin movimiento en la ventana (~6 meses): sale con mín. 1 para descartar a mano. */
  esCeroSinVentas(
    l: Pick<PedidoLinea, 'stockActual' | 'consumoObservado' | 'productoId'> & { pendienteCatalogo?: boolean },
  ): boolean {
    if (l.pendienteCatalogo || l.productoId < 0) return false;
    return (Number(l.stockActual) || 0) <= 0 && (Number(l.consumoObservado) || 0) <= 0;
  }

  pedirDesdeColchon(l: Pick<PedidoLinea, 'consumoConColchon' | 'vendePor'>): number {
    return this.redondearPedirCerrado(Number(l.consumoConColchon) || 0);
  }

  /** Siempre entero ≥ 1 si hay cantidad (Math.round). */
  private redondearPedirCerrado(necesidad: number): number {
    if (!Number.isFinite(necesidad) || necesidad <= 0) return 0;
    const n = Math.round(necesidad);
    return n > 0 ? n : 1;
  }

  /** Al editar a mano: encaja en enteros (pieza) o múltiplos de 0.25 (litros). */
  private normalizarPedir(n: number, vendePor?: string): number {
    if (!Number.isFinite(n) || n < 0) return 0;
    if (vendePor === 'PIEZA') return Math.max(0, Math.round(n));
    return Math.max(0, Math.round(n * 4) / 4);
  }

  get proyectaMes(): boolean {
    return !!this.ultimo && this.ultimo.diasObservados !== this.ultimo.diasCobertura;
  }

  private deptoDe(l: PedidoLinea): GrupoPedido {
    return inferirDepartamento(l.vendePor, l.productoNombre, l.departamento);
  }

  private activas(grupo?: GrupoPedido): LineaEditable[] {
    return this.lineas
      .filter((l) => {
        if (!l.incluido || !(Number(l.pedir) > 0)) return false;
        if (!grupo) return true;
        return this.deptoDe(l) === grupo;
      })
      .sort((a, b) =>
        (a.productoNombre || '').localeCompare(b.productoNombre || '', 'es', { sensitivity: 'base' })
      );
  }

  private syncPag(reset = false): void {
    this.pagLitros.setItems(this.activas('LIMPIEZA'), reset);
    this.pagPiezas.setItems(this.activas('JARCERIA'), reset);
  }

  onPedirChange(l: LineaEditable): void {
    l.pedir = this.normalizarPedir(Number(l.pedir), l.vendePor);
    this.syncPag();
    this.programarBorrador();
  }

  /** Colchón del pedido: solo Sin / 10 / 20 / 30 / 40 / 50. */
  setColchon(pct: number): void {
    this.porcentajeExtra = this.ajustarColchon(pct);
    this.programarBorrador();
  }

  esColchon(pct: number): boolean {
    return this.porcentajeExtra === pct;
  }

  ajustarPedir(l: LineaEditable, delta: number): void {
    const actual = Number(l.pedir);
    const base = Number.isFinite(actual) ? actual : 0;
    const paso = l.vendePor === 'PIEZA' ? delta : delta * 0.25;
    l.pedir = this.normalizarPedir(base + paso, l.vendePor);
    this.syncPag();
    this.programarBorrador();
  }

  ajustarAltaCantidad(delta: number): void {
    const actual = Number(this.altaCantidad);
    const base = Number.isFinite(actual) ? actual : 0;
    const vendePor = this.altaNuevoProducto
      ? this.altaNuevoVendePor
      : this.productoPorId(this.altaProductoId)?.vendePor;
    const paso = vendePor === 'PIEZA' ? delta : delta * 0.25;
    this.altaCantidad = this.normalizarPedir(base + paso, vendePor);
  }

  onAltaManualToggle(ev: Event): void {
    const el = ev.target as HTMLDetailsElement | null;
    if (!el?.open) {
      this.altaNuevoProducto = false;
      this.altaNuevoNombre = '';
    }
  }

  abrirAltaProductoNuevo(det?: HTMLDetailsElement): void {
    this.altaNuevoProducto = !this.altaNuevoProducto;
    if (this.altaNuevoProducto && det) det.open = true;
    if (!this.altaNuevoProducto) this.altaNuevoNombre = '';
  }

  agregarProductoPendiente(): void {
    this.error = '';
    const nombre = this.altaNuevoNombre.trim();
    const cant = this.normalizarPedir(Number(this.altaCantidad) || 0, this.altaNuevoVendePor);
    if (!nombre) {
      this.error = 'Escribe el nombre del producto nuevo';
      return;
    }
    if (cant <= 0) {
      this.error = 'Indica cuánto pedir';
      return;
    }
    const yaCat = this.productos.find(
      (p) => p.nombre.trim().toLowerCase() === nombre.toLowerCase(),
    );
    if (yaCat) {
      this.error = 'Ese nombre ya está en inventario: búscalo arriba y agrégalo';
      return;
    }
    const yaLinea = this.lineas.find(
      (l) => l.incluido && l.productoNombre.trim().toLowerCase() === nombre.toLowerCase(),
    );
    if (yaLinea) {
      yaLinea.pedir = this.normalizarPedir((Number(yaLinea.pedir) || 0) + cant, this.altaNuevoVendePor);
      yaLinea.extra = true;
      yaLinea.pendienteCatalogo = true;
    } else {
      this.lineas = [
        ...this.lineas,
        {
          productoId: this.pendienteSeq--,
          productoNombre: nombre,
          vendePor: this.altaNuevoVendePor,
          vendePorLabel: this.altaNuevoVendePor === 'PIEZA' ? 'Pieza' : 'Litros',
          stockActual: 0,
          consumoObservado: 0,
          consumoBase: 0,
          consumoConColchon: 0,
          faltanteAnterior: 0,
          sugerido: cant,
          departamento: this.altaNuevoDepto,
          pedir: cant,
          incluido: true,
          extra: true,
          pendienteCatalogo: true,
        },
      ];
    }
    this.altaNuevoNombre = '';
    this.altaCantidad = null;
    this.altaNuevoProducto = false;
    if (this.filtroDepto === 'limpieza' && this.altaNuevoDepto === 'JARCERIA') this.filtroDepto = 'jarceria';
    else if (this.filtroDepto === 'jarceria' && this.altaNuevoDepto === 'LIMPIEZA') this.filtroDepto = 'limpieza';
    this.syncPag(true);
    this.programarBorrador();
    this.ok = `Añadido al pedido (sin inventario aún): ${nombre}`;
  }

  private ajustarColchon(pct: number): number {
    const n = Number(pct);
    if (!Number.isFinite(n) || n <= 0) return 0;
    let mejor: number = this.colchones[0];
    let dist = Math.abs(n - mejor);
    for (const c of this.colchones) {
      const d = Math.abs(n - c);
      if (d < dist) {
        mejor = c;
        dist = d;
      }
    }
    return mejor;
  }

  quitar(l: LineaEditable): void {
    l.incluido = false;
    l.pedir = 0;
    this.syncPag();
  }

  productoPorId(id: number | null | undefined): InventarioItem | undefined {
    if (id == null) return undefined;
    return this.productos.find((x) => x.id === id);
  }

  /** Bastón de madera del inventario (marcado esBaston o por nombre). */
  get bastonInv(): InventarioItem | undefined {
    return (
      this.productos.find((p) => p.esBaston) ||
      this.productos.find((p) => /bast[oó]n/i.test(p.nombre || ''))
    );
  }

  /** Costo de 1 bastón (precio compra del producto bastón). */
  costoBastonPorUnidad(): number {
    const b = this.bastonInv;
    const c = Number(b?.precioCompra) || 0;
    return c > 0 ? Math.round(c * 100) / 100 : 0;
  }

  /**
   * Base para sugerir menudeo (solo hint), lista Armar:
   * - Falta armar → cabeza + costo del bastón.
   * - Trae bastón → solo el precio capturado (ya viene armado; no suma bastón).
   */
  baseCompraMenudeoRecibo(r: ReciboEdit): number | null {
    const u = this.unitarioRecibo(r);
    if (u == null || u <= 0) return null;
    if (!r.usaBaston || r.traeBastonIncluido) return u;
    const baston = this.costoBastonPorUnidad();
    return baston > 0 ? Math.round((u + baston) * 100) / 100 : u;
  }

  /**
   * Bastón solo si ya está en lista Armar, o es producto nuevo (alta) con nombre
   * tipico (escoba/jalador/mechudo) para poder meterlo a Armar.
   */
  muestraOpcionesBaston(r: ReciboEdit): boolean {
    if (r.usaBaston) return true;
    return !!r.completarAlta && nombreSugiereUsaBaston(r.productoNombre);
  }

  /**
   * Si en el pedido hay productos de la lista Armar y no alcanzan los bastones
   * (stock + lo que ya pediste de bastón), sugiere cuántos surtir.
   */
  get avisoBaston(): {
    nombre: string;
    stock: number;
    necesito: number;
    faltan: number;
  } | null {
    const baston = this.bastonInv;
    if (!baston || !this.lineas.some((l) => l.incluido && Number(l.pedir) > 0)) {
      return null;
    }
    let pendientes = 0;
    let paraPedido = 0;
    for (const p of this.productos) {
      if (!p.usaBaston || p.esBaston) continue;
      if (p.bastonProductoId != null && p.bastonProductoId !== baston.id) continue;
      pendientes += Math.max(0, Number(p.pendienteArmar) || 0) * (Number(p.bastonesPorUnidad) || 1);
    }
    for (const l of this.lineas) {
      if (!l.incluido || !(Number(l.pedir) > 0)) continue;
      if (l.productoId === baston.id) continue;
      const p = this.productoPorId(l.productoId);
      if (!p?.usaBaston) continue;
      if (p.bastonProductoId != null && p.bastonProductoId !== baston.id) continue;
      paraPedido += (Number(l.pedir) || 0) * (Number(p.bastonesPorUnidad) || 1);
    }
    const necesito = Math.ceil(pendientes + paraPedido);
    if (necesito <= 0) return null;
    const stock = Math.max(0, Number(baston.stockActual) || 0);
    const lineaB = this.lineas.find((l) => l.incluido && l.productoId === baston.id);
    const yaPedidos = Math.max(0, Number(lineaB?.pedir) || 0);
    const faltan = Math.max(0, necesito - stock - yaPedidos);
    if (faltan <= 0) return null;
    return { nombre: baston.nombre, stock, necesito, faltan };
  }

  /** Agrega al pedido la cantidad sugerida de bastones que faltan. */
  agregarBastonesSugeridos(): void {
    const aviso = this.avisoBaston;
    const baston = this.bastonInv;
    if (!aviso || !baston || aviso.faltan <= 0) return;
    this.altaProductoId = baston.id;
    this.altaCantidad = aviso.faltan;
    this.agregarManual();
    this.ok = `Agregados ${aviso.faltan} «${baston.nombre}» al pedido (para armar)`;
  }

  agregarManual(): void {
    this.error = '';
    const p = this.productoPorId(this.altaProductoId);
    const cant = this.normalizarPedir(Number(this.altaCantidad) || 0, p?.vendePor);
    if (!p) {
      this.error = 'Elige un producto del inventario';
      return;
    }
    if (cant <= 0) {
      this.error = 'Indica cuánto pedir';
      return;
    }
    const depto = inferirDepartamento(p.vendePor, p.nombre, p.departamento);
    const ya = this.lineas.find((l) => l.productoId === p.id);
    if (ya) {
      ya.incluido = true;
      ya.pedir = this.normalizarPedir((Number(ya.pedir) || 0) + cant, p.vendePor);
      ya.extra = true;
      ya.departamento = depto;
      ya.vendePor = p.vendePor;
      ya.vendePorLabel = p.vendePorLabel;
      ya.productoNombre = p.nombre;
    } else {
      this.lineas = [
        ...this.lineas,
        {
          productoId: p.id,
          productoNombre: p.nombre,
          vendePor: p.vendePor,
          vendePorLabel: p.vendePorLabel,
          stockActual: Number(p.stockActual) || 0,
          consumoObservado: 0,
          consumoBase: 0,
          consumoConColchon: 0,
          faltanteAnterior: 0,
          sugerido: cant,
          departamento: depto,
          pedir: cant,
          incluido: true,
          extra: true,
        },
      ];
    }
    this.altaProductoId = null;
    this.altaCantidad = null;
    // Mostrar la lista del departamento del producto agregado.
    if (this.filtroDepto === 'limpieza' && depto === 'JARCERIA') this.filtroDepto = 'jarceria';
    else if (this.filtroDepto === 'jarceria' && depto === 'LIMPIEZA') this.filtroDepto = 'limpieza';
    this.syncPag(true);
    const donde = depto === 'JARCERIA' ? 'Jarcería' : 'Limpieza';
    this.ok = `Agregado en ${donde}: ${p.nombre}`;
  }

  setFiltroDepto(v: FiltroDepto): void {
    this.filtroDepto = v;
    this.programarBorrador();
  }

  get mostrarLimpieza(): boolean {
    return this.filtroDepto !== 'jarceria';
  }

  get mostrarJarceria(): boolean {
    return this.filtroDepto !== 'limpieza';
  }

  toggleGrupoLimpieza(): void {
    this.limpiaAbierta = !this.limpiaAbierta;
  }

  toggleGrupoJarceria(): void {
    this.jarceriaAbierta = !this.jarceriaAbierta;
  }

  private lineasARegistrar(): LineaEditable[] {
    if (this.filtroDepto === 'limpieza') return this.activas('LIMPIEZA');
    if (this.filtroDepto === 'jarceria') return this.activas('JARCERIA');
    return this.activas();
  }

  get totalLineas(): number {
    return this.lineasARegistrar().length;
  }

  /** Precio de compra actual del catálogo para una línea del borrador. */
  precioCompraLinea(l: LineaEditable): number | null {
    if (l.pendienteCatalogo || l.productoId < 0) return null;
    const inv = this.productoPorId(l.productoId);
    const c = Number(inv?.precioCompra);
    if (!Number.isFinite(c) || c <= 0) return null;
    return Math.round(c * 100) / 100;
  }

  /** Cantidad × precio compra; null si no hay precio. */
  costoAproxLinea(l: LineaEditable): number | null {
    const cant = Number(l.pedir);
    if (!Number.isFinite(cant) || cant <= 0) return null;
    const compra = this.precioCompraLinea(l);
    if (compra == null) return null;
    return Math.round(cant * compra * 100) / 100;
  }

  /**
   * Estimado a pagar al proveedor del pedido que se va a registrar
   * (filtro actual), con precios de compra vigentes.
   */
  get aproxPagarProveedor(): number {
    let total = 0;
    for (const l of this.lineasARegistrar()) {
      const c = this.costoAproxLinea(l);
      if (c != null) total += c;
    }
    return Math.round(total * 100) / 100;
  }

  /** Líneas del borrador sin precio de compra (nuevos o catálogo sin compra). */
  get lineasSinPrecioCompra(): number {
    return this.lineasARegistrar().filter((l) => {
      const cant = Number(l.pedir);
      if (!Number.isFinite(cant) || cant <= 0) return false;
      return this.precioCompraLinea(l) == null;
    }).length;
  }

  /**
   * Estimado del pedido ya registrado: cantidad pedida × precio compra
   * (ítem o catálogo).
   */
  aproxPagarPedido(p: PedidoRegistrado): number {
    let total = 0;
    for (const i of p.items || []) {
      const cant = Number(i.cantidadPedida);
      if (!Number.isFinite(cant) || cant <= 0) continue;
      let compra =
        i.precioCompra != null && Number.isFinite(Number(i.precioCompra)) && Number(i.precioCompra) > 0
          ? Number(i.precioCompra)
          : null;
      if (compra == null) {
        const inv = this.productoPorId(i.productoId);
        const c = Number(inv?.precioCompra);
        compra = Number.isFinite(c) && c > 0 ? c : null;
      }
      if (compra == null) continue;
      total += cant * compra;
    }
    return Math.round(total * 100) / 100;
  }

  /** Baja a pedidos registrados y abre el primero pendiente de surtir. */
  irALlegoMercancia(): void {
    const primero = this.pedidosAbiertos[0];
    if (primero) {
      if (this.pedidoExpandidoId !== primero.id) {
        this.togglePedido(primero.id);
      }
    }
    queueMicrotask(() => {
      document
        .getElementById('surtir-pedidos-registrados')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  get etiquetaRegistrar(): string {
    if (this.registrando) return 'Registrando…';
    if (this.filtroDepto === 'limpieza') return 'Registrar pedido de limpieza';
    if (this.filtroDepto === 'jarceria') return 'Registrar pedido de jarcería';
    return 'Registrar pedido';
  }

  /** Texto plano para el proveedor: nombre + cantidad (como lo manejan por WhatsApp). */
  private textoPedidoLineas(
    items: { nombre: string; cantidad: number; unidad: string }[],
    titulo: string
  ): string {
    const lineas = items
      .filter((i) => Number(i.cantidad) > 0)
      .map((i) => {
        const cant = Number(i.cantidad);
        const c =
          i.unidad === 'pza' || Number.isInteger(cant)
            ? String(Math.round(cant))
            : String(Math.round(cant * 100) / 100);
        return `${i.nombre} ${c} ${i.unidad}`.trim();
      });
    if (!lineas.length) return '';
    return `${titulo}\n\n${lineas.join('\n')}`;
  }

  private itemsDesdePedido(p: PedidoRegistrado): { nombre: string; cantidad: number; unidad: string }[] {
    return (p.items || [])
      .filter((i) => Number(i.cantidadPedida) > 0)
      .map((i) => ({
        nombre: i.productoNombre || 'Producto',
        cantidad: Number(i.cantidadPedida) || 0,
        unidad: i.vendePor === 'PIEZA' ? 'pza' : 'L',
      }));
  }

  async enviarPedidoWhatsAppRegistrado(p: PedidoRegistrado, ev?: Event): Promise<void> {
    ev?.stopPropagation();
    if (p.estado === 'CERRADO') {
      this.error = 'Este pedido ya está cerrado; no se envía al proveedor';
      return;
    }
    const items = this.itemsDesdePedido(p);
    if (!items.length) {
      this.error = 'Este pedido no tiene cantidades';
      return;
    }
    const titulo = `Pedido #${this.numPedido(p)} · ${this.fmtFechaDmY(p.fecha)}`;
    await this.enviarPedidoWhatsApp(this.textoPedidoLineas(items, titulo));
  }

  private async enviarPedidoWhatsApp(texto: string): Promise<void> {
    if (!texto.trim()) {
      this.error = 'No hay productos para enviar';
      return;
    }
    this.compartiendoWhatsApp = true;
    this.error = '';
    try {
      const modo = await enviarTextoWhatsApp(texto);
      this.ok =
        modo === 'compartido'
          ? 'Elige el chat del proveedor en WhatsApp'
          : 'Texto listo: se abrió WhatsApp (también quedó copiado)';
    } catch (e: unknown) {
      this.error = e instanceof Error ? e.message : 'No se pudo abrir WhatsApp';
    } finally {
      this.compartiendoWhatsApp = false;
    }
  }

  get totalLitros(): number {
    return this.activas('LIMPIEZA').length;
  }

  get totalPiezas(): number {
    return this.activas('JARCERIA').length;
  }

  async registrarPedido(): Promise<void> {
    const aRegistrar = this.lineasARegistrar();
    if (!aRegistrar.length) {
      this.error = 'No hay productos para registrar';
      return;
    }
    const pendientes = aRegistrar.filter((l) => l.pendienteCatalogo || l.productoId < 0);
    const ok = await this.confirmDlg.ask(
      pendientes.length
        ? `¿Registrar pedido con ${aRegistrar.length} producto(s)?\n` +
          `${pendientes.length} nuevo(s) se guardarán en catálogo con stock 0; el precio lo pones cuando llegue.`
        : `¿Registrar pedido con ${aRegistrar.length} producto(s)? Quedará abierto para registrar lo recibido en Surtir.`,
      { confirmarTexto: 'Registrar' }
    );
    if (!ok) return;
    this.registrando = true;
    this.error = '';
    this.ok = '';
    try {
      for (const l of pendientes) {
        const creado = await firstValueFrom(
          this.api.crearProducto({
            nombre: l.productoNombre.trim(),
            precioCompra: 0,
            cantidadInicial: 0,
            precioVenta: null,
            precioMayoreo5: null,
            precioMayoreo10: null,
            vendePor: l.vendePor,
            departamento: l.departamento || 'LIMPIEZA',
          }),
        );
        l.productoId = creado.id;
        l.pendienteCatalogo = false;
        if (!this.productos.some((p) => p.id === creado.id)) {
          this.productos = [...this.productos, creado];
        }
      }
      const items = aRegistrar.map((l) => ({
        productoId: l.productoId,
        cantidad: Number(l.pedir),
      }));
      await firstValueFrom(
        this.api.crearPedido({
          fecha: this.hoyLocal(),
          periodoDesde: this.desde,
          periodoHasta: this.hasta,
          diasCobertura: this.diasCobertura,
          porcentajeExtra: this.porcentajeExtra,
          items,
        }),
      );
      this.registrando = false;
      this.ok = 'Pedido registrado. Abre el pedido y captura cuánto llegó (ahí el precio real).';
      this.vaciarSugerido();
      this.drafts.clear(SurtirComponent.DRAFT);
      this.cargarPedidos();
    } catch (e: unknown) {
      this.registrando = false;
      const err = e as { error?: { error?: string } };
      this.error = err?.error?.error || 'No se pudo registrar el pedido';
    }
  }

  togglePedido(id: number): void {
    if (this.pedidoExpandidoId === id) {
      // Guardar captura antes de colapsar; no pisar el draft con recibos vacíos.
      this.persistirBorrador();
      this.pedidoExpandidoId = null;
      this.recibosEdit = [];
      this.editandoPedidaId = null;
      return;
    }
    if (this.pedidoExpandidoId != null && this.recibosEdit.length) {
      this.persistirBorrador();
    }
    this.pedidoExpandidoId = id;
    this.armarDetalle(this.pedidos.find((x) => x.id === id));
    this.aplicarRecibosGuardadosDelPedido(id);
    this.programarBorrador();
  }

  private armarDetalle(p: PedidoRegistrado | undefined): void {
    this.fechaLimitePago = p?.fechaLimitePago || '';
    this.pagadoAhora = null;
    this.altaPedidoProductoId = null;
    this.altaPedidoCantidad = null;
    this.altaPedidoNuevo = false;
    this.altaPedidoNuevoNombre = '';
    this.abonoNuevo = { fecha: this.hoyLocal(), monto: null, nota: '' };
    this.editandoAbonoId = null;
    this.editandoPedidaId = null;
    this.recibosEdit = (p?.items || []).map((i) => {
      const recibidaNum = Number(i.cantidadRecibida) || 0;
      const yaCapturado = recibidaNum > 0;
      const pedida = Number(i.cantidadPedida);
      const compraRaw =
        i.precioCompra != null && Number.isFinite(Number(i.precioCompra))
          ? Number(i.precioCompra)
          : null;
      /** 0 = stub de producto nuevo: no sugerir total (el precio real se captura al recibir). */
      const compra = compraRaw != null && compraRaw > 0 ? compraRaw : null;
      const unitRef =
        compra ??
        (() => {
          const u = this.ultimaCompra(i.productoId);
          return u != null && u > 0 ? u : null;
        })();
      const prod = this.productoPorId(i.productoId);
      const sinMenudeo = !prod || !Number.isFinite(Number(prod.precioVentaHoy)) || Number(prod.precioVentaHoy) <= 0;
      const stubCompra = compraRaw == null || compraRaw <= 0;
      const completarAlta = sinMenudeo || (stubCompra && !yaCapturado);
      const porNombre = nombreSugiereUsaBaston(i.productoNombre);
      return {
        itemId: i.id,
        productoId: i.productoId,
        productoNombre: i.productoNombre,
        pedida,
        pedidaInicial: pedida,
        recibidaInicial: recibidaNum,
        /** Vacío al abrir: no asume 0 ni rellena totales hasta que captures. */
        recibida: yaCapturado ? recibidaNum : null,
        precioUnitario: yaCapturado && unitRef != null ? unitRef : null,
        precioCompra: compra,
        totalPagado:
          yaCapturado && unitRef != null
            ? Math.round(unitRef * recibidaNum * 100) / 100
            : null,
        unidad: i.vendePor === 'PIEZA' ? 'pza' : 'L',
        departamento: inferirDepartamento(
          i.vendePor || prod?.vendePor,
          i.productoNombre,
          prod?.departamento
        ),
        completarAlta,
        precioVenta: sinMenudeo ? null : Number(prod!.precioVentaHoy),
        precioMayoreo5: Number(prod?.precioMayoreo5) > 0 ? Number(prod!.precioMayoreo5) : null,
        precioMayoreo10: Number(prod?.precioMayoreo10) > 0 ? Number(prod!.precioMayoreo10) : null,
        // Solo lista Armar; en alta nueva, escoba/jalador/mechudo arranca en lista.
        usaBaston: !!prod?.usaBaston || (completarAlta && porNombre),
        /** Por defecto falta armar; si trae bastón, el usuario lo marca. */
        traeBastonIncluido: false,
      };
    });
  }

  get recibosLimpieza(): ReciboEdit[] {
    return this.recibosEdit.filter((r) => r.departamento === 'LIMPIEZA');
  }

  get recibosJarceria(): ReciboEdit[] {
    return this.recibosEdit.filter((r) => r.departamento === 'JARCERIA');
  }

  setTraeBaston(r: ReciboEdit, trae: boolean): void {
    r.usaBaston = true;
    if (r.traeBastonIncluido === trae) {
      this.programarBorrador();
      return;
    }
    r.traeBastonIncluido = trae;
    if (r.completarAlta) this.sincronizarMayoreoRecibo(r);
    this.programarBorrador();
  }

  get recibosPorDepto(): { titulo: string; items: ReciboEdit[] }[] {
    return [
      { titulo: 'Limpieza', items: this.recibosLimpieza },
      { titulo: 'Jarcería', items: this.recibosJarceria },
    ].filter((g) => g.items.length > 0);
  }

  /**
   * Todo llegó: pedida → recibida y, si hay precio (catálogo o última compra),
   * llena $/pza + total para que sume lo debido al proveedor (jarcería y limpieza).
   */
  marcarTodoRecibido(): void {
    for (const r of this.recibosEdit) {
      const pedida = Number(r.pedida) || 0;
      if (pedida <= 0) continue;
      r.recibida = pedida;
      const unit = this.resolverUnitarioSugerido(r);
      if (unit != null) {
        r.precioUnitario = unit;
        r.totalPagado = Math.round(unit * pedida * 100) / 100;
      }
      if (r.completarAlta) {
        this.sincronizarMayoreoRecibo(r);
      }
    }
    this.programarBorrador();
  }

  /** No llegó: vacío → no suma al total del proveedor. */
  marcarNoLlego(r: ReciboEdit): void {
    r.recibida = null;
    r.totalPagado = null;
    r.precioUnitario = null;
    this.programarBorrador();
  }

  /** Catálogo → unitario ya capturado → última compra en entradas. */
  private resolverUnitarioSugerido(r: ReciboEdit): number | null {
    if (r.precioUnitario != null && Number.isFinite(Number(r.precioUnitario)) && Number(r.precioUnitario) > 0) {
      return Math.round(Number(r.precioUnitario) * 100) / 100;
    }
    if (r.precioCompra != null && Number.isFinite(r.precioCompra) && r.precioCompra > 0) {
      return Math.round(r.precioCompra * 100) / 100;
    }
    const u = this.ultimaCompra(r.productoId);
    return u != null && Number.isFinite(u) && u > 0 ? Math.round(u * 100) / 100 : null;
  }

  placeholderUnitario(r: ReciboEdit): string {
    const u =
      (r.precioCompra != null && r.precioCompra > 0 ? r.precioCompra : null) ??
      this.ultimaCompra(r.productoId);
    return u != null && u > 0 ? String(u) : '';
  }

  /** Unitario: campo $/pza, o total ÷ recibida. */
  etiquetaPrecioRecibo(r: ReciboEdit): string {
    return etiquetaPrecioUnidad(r.unidad);
  }

  /** Texto corto de unidad (Pieza / Litro) sin cambiar el código interno pza|L. */
  etiquetaUnidadRecibo(r: ReciboEdit): string {
    return r.unidad === 'pza' ? 'Pieza' : 'Litro';
  }

  unitarioRecibo(r: ReciboEdit): number | null {
    if (r.precioUnitario != null && String(r.precioUnitario).trim() !== '') {
      const u = Number(r.precioUnitario);
      if (Number.isFinite(u) && u >= 0) return Math.round(u * 100) / 100;
    }
    const rec = Number(r.recibida);
    const total = Number(r.totalPagado);
    if (!Number.isFinite(rec) || rec <= 0) return null;
    if (r.totalPagado == null || String(r.totalPagado).trim() === '') return null;
    if (!Number.isFinite(total) || total < 0) return null;
    return Math.round((total / rec) * 100) / 100;
  }

  get hayCompletarAltaRecibo(): boolean {
    return this.recibosEdit.some((r) => r.completarAlta);
  }

  menudeoPlaceholderRecibo(r: ReciboEdit): string {
    const rango = this.rangoMinMaxRecibo(r);
    if (!rango) return 'menudeo';
    return `${rango.min}–${rango.max}`;
  }

  tituloMenudeoRecibo(r: ReciboEdit): string {
    const rango = this.rangoMinMaxRecibo(r);
    let t = 'Menudeo (tú lo pones; el rango es solo sugerencia)';
    const baston = this.costoBastonPorUnidad();
    if (r.usaBaston && !r.traeBastonIncluido && baston > 0) {
      t += ` · falta armar: compra = cabeza + bastón $${baston}`;
    } else if (r.usaBaston && r.traeBastonIncluido) {
      t += ' · trae bastón: no se suma el bastón de madera';
    }
    if (rango) {
      t += ` · sugerido ${rango.min}–${rango.max}`;
      if (r.precioMayoreo5 != null && r.precioMayoreo10 != null) {
        t += ` · mayoreo ≥5 $${r.precioMayoreo5} / ≥10 $${r.precioMayoreo10}`;
      }
    } else {
      t += ' · pon importe para ver mín–máx';
    }
    return t;
  }

  rangoMinMaxRecibo(r: ReciboEdit): { min: number; max: number } | null {
    const base = this.baseCompraMenudeoRecibo(r);
    if (base == null || base <= 0) return null;
    return {
      min: precioConMargenArriba(base, this.pct.min),
      max: precioConMargenArriba(base, this.pct.max),
    };
  }

  /** Al capturar $/pza → multiplica × recibida = total nota. */
  onPrecioUnitarioChange(r: ReciboEdit): void {
    const unit = Number(r.precioUnitario);
    const rec = Number(r.recibida);
    if (Number.isFinite(unit) && unit >= 0 && Number.isFinite(rec) && rec > 0) {
      r.totalPagado = Math.round(unit * rec * 100) / 100;
    }
    if (r.completarAlta) this.sincronizarMayoreoRecibo(r);
    this.programarBorrador();
  }

  /** Al capturar total de la nota → divide ÷ recibida = $/pza. */
  onTotalReciboChange(r: ReciboEdit): void {
    const tot = Number(r.totalPagado);
    const rec = Number(r.recibida);
    if (Number.isFinite(tot) && tot >= 0 && Number.isFinite(rec) && rec > 0) {
      r.precioUnitario = Math.round((tot / rec) * 100) / 100;
    }
    if (r.completarAlta) this.sincronizarMayoreoRecibo(r);
    this.programarBorrador();
  }

  onRecibidaReciboChange(r: ReciboEdit): void {
    const rec = Number(r.recibida);
    if (!Number.isFinite(rec) || rec <= 0) {
      if (r.recibida === 0 || r.recibida == null) {
        r.totalPagado = null;
      }
      this.programarBorrador();
      return;
    }
    const unit = Number(r.precioUnitario);
    if (Number.isFinite(unit) && unit >= 0 && String(r.precioUnitario ?? '').trim() !== '') {
      r.totalPagado = Math.round(unit * rec * 100) / 100;
    } else {
      const tot = Number(r.totalPagado);
      if (Number.isFinite(tot) && tot >= 0 && r.totalPagado != null && String(r.totalPagado).trim() !== '') {
        r.precioUnitario = Math.round((tot / rec) * 100) / 100;
      } else {
        const sug = this.resolverUnitarioSugerido(r);
        if (sug != null) {
          r.precioUnitario = sug;
          r.totalPagado = Math.round(sug * rec * 100) / 100;
        }
      }
    }
    if (r.completarAlta) this.sincronizarMayoreoRecibo(r);
    this.programarBorrador();
  }

  onMenudeoReciboChange(r: ReciboEdit): void {
    this.sincronizarMayoreoRecibo(r);
    this.programarBorrador();
  }

  private sincronizarMayoreoRecibo(r: ReciboEdit): void {
    const menudeo = Number(r.precioVenta) || 0;
    if (menudeo <= 0) return;
    const compra = this.baseCompraMenudeoRecibo(r) ?? 0;
    if (this.pct.mayoreo5 != null) {
      r.precioMayoreo5 = noBajoCompra(precioConDescuentoEntero(menudeo, this.pct.mayoreo5), compra);
    }
    if (this.pct.mayoreo10 != null) {
      r.precioMayoreo10 = noBajoCompra(precioConDescuentoEntero(menudeo, this.pct.mayoreo10), compra);
    }
  }

  /** Última compra con precio (entradas ya vienen fecha desc). */
  ultimaCompra(productoId: number | null): number | null {
    if (productoId == null) return null;
    const pedidoId = this.pedidoExpandidoId;
    const previa = this.entradas.find(
      (e) =>
        e.productoId === productoId &&
        e.precioProveedor != null &&
        Number(e.precioProveedor) > 0 &&
        (pedidoId == null || e.pedidoId == null || e.pedidoId !== pedidoId)
    );
    if (previa?.precioProveedor != null) return Number(previa.precioProveedor);
    const inv = this.productos.find((p) => p.id === productoId);
    let compra = inv != null ? Number(inv.precioCompra) : 0;
    if (!(compra > 0)) return null;
    // Catálogo = cabeza + bastón; aquí se compara contra el unitario del proveedor (cabeza).
    if (inv?.usaBaston && !inv.esBaston) {
      const baston = this.costoBastonPorUnidad();
      if (baston > 0 && compra > baston) {
        compra = Math.round((compra - baston) * 100) / 100;
      }
    }
    return compra;
  }

  cambioRecibo(r: ReciboEdit): CambioPrecio {
    const actual = this.unitarioRecibo(r);
    const anterior = this.ultimaCompra(r.productoId);
    if (actual == null || anterior == null) return null;
    const diff = Math.round((actual - anterior) * 100) / 100;
    if (Math.abs(diff) < 0.005) return 'IGUAL';
    return diff > 0 ? 'SUBIO' : 'BAJO';
  }

  diffAbsRecibo(r: ReciboEdit): number {
    const actual = this.unitarioRecibo(r);
    const anterior = this.ultimaCompra(r.productoId);
    if (actual == null || anterior == null) return 0;
    return Math.abs(Math.round((actual - anterior) * 100) / 100);
  }

  /** Suma de importes del proveedor en lo que estás capturando (recibido > 0). */
  totalCuentaRecibo(): number {
    let s = 0;
    for (const r of this.recibosEdit) {
      const rec = Number(r.recibida);
      if (!Number.isFinite(rec) || rec <= 0) continue;
      const tot = Number(r.totalPagado);
      if (r.totalPagado == null || String(r.totalPagado).trim() === '') continue;
      if (!Number.isFinite(tot) || tot < 0) continue;
      s += tot;
    }
    return Math.round(s * 100) / 100;
  }

  get resumenCambioPrecios(): { subio: number; bajo: number } {
    let subio = 0;
    let bajo = 0;
    for (const r of this.recibosEdit) {
      const c = this.cambioRecibo(r);
      if (c === 'SUBIO') subio++;
      else if (c === 'BAJO') bajo++;
    }
    return { subio, bajo };
  }

  async guardarRecepcion(): Promise<void> {
    if (this.pedidoExpandidoId == null) return;
    for (const r of this.recibosEdit) {
      const rec = Math.max(0, Number(r.recibida) || 0);
      if (rec <= 0) continue;
      const u = this.unitarioRecibo(r);
      if (u == null || u <= 0) {
        this.error = `Indica el importe del proveedor para «${r.productoNombre}».`;
        return;
      }
      if (r.completarAlta) {
        const venta = Number(r.precioVenta);
        if (r.precioVenta == null || String(r.precioVenta).trim() === '' || !Number.isFinite(venta) || venta <= 0) {
          this.error = `Producto nuevo «${r.productoNombre}»: indica el precio de menudeo (usa el rango mín–máx).`;
          return;
        }
      }
    }
    const aCompletar = this.recibosEdit.filter(
      (r) => r.completarAlta && Math.max(0, Number(r.recibida) || 0) > 0,
    );
    this.guardandoRecepcion = true;
    this.error = '';
    try {
      const bastonId = this.bastonInv?.id ?? null;
      let agregadosArmar = 0;
      for (const r of aCompletar) {
        const u = this.unitarioRecibo(r)!;
        // Alta nueva con nombre tipico / botones bastón → entra a lista Armar.
        if (this.muestraOpcionesBaston(r)) r.usaBaston = true;
        this.sincronizarMayoreoRecibo(r);
        const prod = this.productoPorId(r.productoId);
        // Respeta catálogo: si lo quitaron de Armar, no lo volvemos a meter por el nombre.
        const usaBaston = !!r.usaBaston;
        const actualizado = await firstValueFrom(
          this.api.actualizarProducto(r.productoId, {
            nombre: r.productoNombre.trim(),
            precioCompra: u,
            cantidadInicial: prod?.cantidadInicial ?? 0,
            precioVenta: Number(r.precioVenta),
            precioMayoreo5: r.precioMayoreo5,
            precioMayoreo10: r.precioMayoreo10,
            vendePor: prod?.vendePor || (r.unidad === 'pza' ? 'PIEZA' : 'LITROS'),
            departamento: r.departamento,
            usaBaston,
            esBaston: false,
            bastonesPorUnidad: Number(prod?.bastonesPorUnidad) || 1,
            bastonProductoId: usaBaston ? (prod?.bastonProductoId ?? bastonId) : null,
          }),
        );
        const ix = this.productos.findIndex((p) => p.id === actualizado.id);
        if (ix >= 0) this.productos[ix] = actualizado;
        else this.productos = [...this.productos, actualizado];
        if (usaBaston && !prod?.usaBaston) agregadosArmar++;
        r.completarAlta = false;
        r.precioCompra = u;
        r.usaBaston = !!actualizado.usaBaston;
      }
      const lineas = this.recibosEdit.map((r) => {
        const u = this.unitarioRecibo(r);
        return {
          itemId: r.itemId,
          cantidadRecibida: Math.max(0, Number(r.recibida) || 0),
          precioProveedor: u,
          traeBastonIncluido: r.usaBaston ? !!r.traeBastonIncluido : null,
        };
      });
      const act = await firstValueFrom(
        this.api.registrarRecepcionPedido(this.pedidoExpandidoId, {
          lineas,
          fechaLimitePago: this.fechaLimitePago || null,
        }),
      );
      this.guardandoRecepcion = false;
      this.ok = this.fechaLimitePago
        ? `Mercancía guardada. Puedes pagar hasta el ${this.fmtFechaDmY(this.fechaLimitePago)}.`
        : 'Mercancía guardada. Indica hasta cuándo puedes pagar (crédito) o registra un pago abajo.';
      const tomado = (act.abonos || [])
        .filter((x) => x.desdeAdelanto)
        .reduce((s, x) => s + (Number(x.monto) || 0), 0);
      if (tomado > 0.009) {
        const falta = this.saldoDe(act);
        this.ok =
          falta > 0.009
            ? `Mercancía guardada. Se tomaron $${tomado.toFixed(2)} del adelanto; todavía le debes $${falta.toFixed(2)}.`
            : `Mercancía guardada. Se cubrió con el adelanto ($${tomado.toFixed(2)}).`;
      }
      if (aCompletar.length) {
        this.ok +=
          aCompletar.length === 1
            ? ' Producto nuevo ya en inventario con precios.'
            : ` ${aCompletar.length} productos nuevos ya en inventario con precios.`;
      }
      if (agregadosArmar > 0) {
        this.ok +=
          agregadosArmar === 1
            ? ' Quedó en la lista Armar (Entradas).'
            : ` ${agregadosArmar} quedaron en la lista Armar (Entradas).`;
      }
      this.limpiarDraftRecepcionPedido(this.pedidoExpandidoId);
      this.reemplazarPedido(act, true);
      this.cargarPedidos();
      this.cargarSaldoProductos();
      this.cargarAdelantosProveedor();
      this.cargarEntradas();
      this.api.inventario().subscribe({
        next: (p) => (this.productos = p),
      });
      this.vaciarSugerido();
      this.programarBorrador();
    } catch (e: unknown) {
      this.guardandoRecepcion = false;
      const err = e as { error?: { error?: string } };
      this.error = err?.error?.error || 'No se pudo guardar el surtido';
    }
  }

  faltaDe(r: ReciboEdit): number {
    return Math.max(0, (Number(r.pedida) || 0) - (Number(r.recibida) || 0));
  }

  empezarEditarPedida(r: ReciboEdit): void {
    this.editandoPedidaId = r.itemId;
    r.pedida = r.pedidaInicial;
    this.error = '';
    setTimeout(() => this.focusPedidaInput(r.itemId));
  }

  cancelarEditarPedida(): void {
    if (this.editandoPedidaId == null) return;
    const r = this.recibosEdit.find((x) => x.itemId === this.editandoPedidaId);
    if (r) r.pedida = r.pedidaInicial;
    this.editandoPedidaId = null;
  }

  onPedidaKey(ev: KeyboardEvent, r: ReciboEdit): void {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      this.guardarPedida(r);
      return;
    }
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.cancelarEditarPedida();
    }
  }

  /** Enter en cantidad/importe: pasa al siguiente campo editable visible. */
  focusSiguienteCampo(ev: Event): void {
    const ke = ev as KeyboardEvent;
    ke.preventDefault();
    const actual = ke.target as HTMLElement;
    const root = actual.closest('.pedido-detalle') || document;
    const campos = Array.from(
      root.querySelectorAll<HTMLInputElement>(
        'input:not([disabled]):not([type=hidden]):not([readonly])'
      )
    ).filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
    const i = campos.indexOf(actual as HTMLInputElement);
    if (i >= 0 && i < campos.length - 1) {
      campos[i + 1].focus();
      campos[i + 1].select?.();
    }
  }

  private focusPedidaInput(itemId: number): void {
    const nodes = document.querySelectorAll<HTMLInputElement>(
      `input[name="ped${itemId}"], input[name="pedM${itemId}"]`
    );
    for (const el of Array.from(nodes)) {
      if (el.offsetParent !== null || el.getClientRects().length > 0) {
        el.focus();
        el.select();
        return;
      }
    }
    nodes[0]?.focus();
    nodes[0]?.select();
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscapeGlobal(ev: KeyboardEvent): void {
    if (this.editandoPedidaId != null) {
      ev.preventDefault();
      this.cancelarEditarPedida();
      return;
    }
    if (this.editandoAbonoId != null) {
      ev.preventDefault();
      this.cancelarEditarAbono();
    }
  }

  guardarPedida(r: ReciboEdit): void {
    const p = this.pedidoExpandido();
    if (!p || p.estado === 'CERRADO' || this.guardandoPedidaId != null) return;
    const cant = Math.ceil(Number(r.pedida) || 0);
    if (cant <= 0) {
      this.error = 'Lo pedido debe ser mayor a 0 (o quita el producto con ×)';
      r.pedida = r.pedidaInicial;
      return;
    }
    if (cant === r.pedidaInicial) {
      r.pedida = cant;
      this.editandoPedidaId = null;
      return;
    }
    const minRec = Number(r.recibidaInicial) || 0;
    if (cant < minRec) {
      this.error = `No puedes pedir menos de lo ya recibido (${minRec})`;
      r.pedida = r.pedidaInicial;
      return;
    }
    this.guardandoPedidaId = r.itemId;
    this.error = '';
    this.api.actualizarItemPedido(p.id, r.itemId, r.productoId, cant).subscribe({
      next: (act) => {
        this.guardandoPedidaId = null;
        this.editandoPedidaId = null;
        const item = act.items?.find((i) => i.id === r.itemId);
        const nueva = item ? Number(item.cantidadPedida) : cant;
        r.pedida = nueva;
        r.pedidaInicial = nueva;
        this.ok = `Corregido: ${r.productoNombre} → ${nueva}`;
        this.reemplazarPedido(act, false);
      },
      error: (e) => {
        this.guardandoPedidaId = null;
        r.pedida = r.pedidaInicial;
        this.error = e.error?.error || 'No se pudo corregir lo pedido';
      },
    });
  }

  async cerrarPedido(p: PedidoRegistrado): Promise<void> {
    const ok = await this.confirmDlg.ask(`¿Cerrar pedido #${this.numPedido(p)} del ${p.fecha}?`, {
      confirmarTexto: 'Cerrar',
    });
    if (!ok) return;
    this.api.cerrarPedido(p.id).subscribe({
      next: () => {
        this.ok = 'Pedido cerrado';
        this.cargarPedidos();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo cerrar'),
    });
  }

  async cancelarPedido(p: PedidoRegistrado): Promise<void> {
    const ok = await this.confirmDlg.ask(
      `¿Cancelar pedido #${this.numPedido(p)}?\nNo se registra mercancía ni stock. Se borra el pedido.`,
      { confirmarTexto: 'Cancelar pedido' }
    );
    if (!ok) return;
    this.api.cancelarPedido(p.id).subscribe({
      next: () => {
        this.ok = 'Pedido cancelado';
        this.pedidoExpandidoId = null;
        this.recibosEdit = [];
        this.cargarPedidos();
        this.cargarSaldoProductos();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo cancelar'),
    });
  }

  async eliminarPedido(p: PedidoRegistrado): Promise<void> {
    if (!this.puedeEliminarPedido(p)) {
      this.error =
        'Todavía hay saldo en este pedido. Sáldalo primero; si lo borras pierdes el control de lo que debes.';
      return;
    }
    const ok = await this.confirmDlg.ask(
      `¿Eliminar pedido #${this.numPedido(p)}?\nLas entradas y el stock se quedan; solo se borra el pedido.`,
      { confirmarTexto: 'Eliminar' }
    );
    if (!ok) return;
    this.api.eliminarPedido(p.id).subscribe({
      next: () => {
        this.ok = 'Pedido eliminado (el stock se queda)';
        this.pedidoExpandidoId = null;
        this.recibosEdit = [];
        this.cargarPedidos();
        this.cargarSaldoProductos();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo eliminar'),
    });
  }

  /** Con mercancía: solo si ya no debes nada (el pedido ya no guarda deuda). */
  puedeEliminarPedido(p: PedidoRegistrado): boolean {
    if (!this.tieneEntradas(p)) return false;
    return this.saldoDe(p) <= 0.009;
  }

  tieneEntradas(p: PedidoRegistrado): boolean {
    if (p.tieneEntradas === true) return true;
    if (this.num(p.totalProveedor) > 0.009) return true;
    return (p.items || []).some((i) => this.num(i.cantidadRecibida) > 0);
  }

  /** Para plantillas (Number() no existe en el template de Angular). */
  num(v: unknown): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  mostrarPago(p: PedidoRegistrado): boolean {
    return this.tieneEntradas(p) || this.saldoDe(p) > 0.009 || this.num(p.totalProveedor) > 0.009;
  }

  etiquetaEstado(estado: string): string {
    if (estado === 'PARCIAL') return 'Parcial';
    if (estado === 'CERRADO') return 'Cerrado';
    return 'Abierto';
  }

  /** Contador visible del pedido (secuencia 1, 2, 3…), no el id interno de BD. */
  numPedido(p: PedidoRegistrado | null | undefined): number {
    if (!p) return 0;
    const n = Number(p.numero);
    if (Number.isFinite(n) && n > 0) return n;
    return Number(p.id) || 0;
  }

  pedidoExpandido(): PedidoRegistrado | undefined {
    if (this.pedidoExpandidoId == null) return undefined;
    return this.pedidos.find((x) => x.id === this.pedidoExpandidoId);
  }

  totalNuevoSurtido(): number {
    let s = 0;
    for (const r of this.recibosEdit) {
      const rec = Math.max(0, Number(r.recibida) || 0);
      const delta = rec - (Number(r.recibidaInicial) || 0);
      if (delta <= 0) continue;
      const u = this.unitarioRecibo(r);
      if (u == null) continue;
      s += u * delta;
    }
    return Math.round(s * 100) / 100;
  }

  pagadoAhoraEfectivo(): number {
    if (this.pagadoAhora == null || String(this.pagadoAhora).trim() === '') {
      return this.totalNuevoSurtido();
    }
    return Math.max(0, Number(this.pagadoAhora) || 0);
  }

  quedaDebiendo(): number {
    const p = this.pedidoExpandido();
    const ya = Number(p?.totalProveedor) || 0;
    const pagado = Number(p?.totalPagado) || 0;
    const nuevo = this.totalNuevoSurtido();
    const ahora = this.pagadoAhoraEfectivo();
    return Math.max(0, Math.round((ya + nuevo - pagado - ahora) * 100) / 100);
  }

  usarPagoCompleto(): void {
    this.pagadoAhora = this.totalNuevoSurtido();
  }

  usarFiado(): void {
    this.pagadoAhora = 0;
  }

  /** Atajos: hoy + N días para crédito con el proveedor. */
  ponerFechaLimiteEn(dias: number, p: PedidoRegistrado): void {
    this.fechaLimitePago = this.sumarDias(this.hoyLocal(), dias);
    this.onFechaLimiteChange(p);
  }

  quitarFechaLimite(p: PedidoRegistrado): void {
    this.fechaLimitePago = '';
    this.onFechaLimiteChange(p);
  }

  onFechaLimiteChange(p: PedidoRegistrado): void {
    this.programarBorrador();
    if (this.fechaLimiteTimer != null) clearTimeout(this.fechaLimiteTimer);
    this.fechaLimiteTimer = setTimeout(() => {
      this.fechaLimiteTimer = null;
      this.guardarFechaLimite(p);
    }, 350);
  }

  creditoVencido(p: PedidoRegistrado): boolean {
    const f = p.fechaLimitePago || this.fechaLimitePago;
    if (!f || this.saldoDe(p) <= 0.009) return false;
    return f < this.hoyLocal();
  }

  private fmtFechaDmY(iso: string): string {
    const [y, m, d] = iso.split('-');
    if (!y || !m || !d) return iso;
    return `${d}/${m}/${y}`;
  }

  guardarFechaLimite(p: PedidoRegistrado): void {
    this.api.actualizarCreditoPedido(p.id, this.fechaLimitePago || null).subscribe({
      next: (act) => {
        this.reemplazarPedido(act);
        this.ok = this.fechaLimitePago
          ? `Puedes pagar hasta el ${this.fmtFechaDmY(this.fechaLimitePago)}`
          : 'Sin fecha límite de crédito';
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo guardar la fecha'),
    });
  }

  alcanzaPagoAhora(): boolean {
    const pago = this.pagadoAhoraEfectivo();
    if (pago <= 0.009) return true;
    return pago <= this.saldoProductos + 0.009;
  }

  alcanzaAbonoNuevo(): boolean {
    if (this.abonoOrigen === 'MI_DINERO') return true;
    if (this.abonoOrigen === 'ADELANTO') {
      const monto = Number(this.abonoNuevo.monto) || 0;
      if (monto <= 0) return true;
      return monto <= this.saldoAdelanto + 0.009;
    }
    if (this.abonoOrigen === 'PRODUCTOS') {
      const monto = Number(this.abonoNuevo.monto) || 0;
      if (monto <= 0) return true;
      return monto <= this.saldoProductos + 0.009;
    }
    for (const parte of this.abonoPartes) {
      const m = Number(parte.monto) || 0;
      if (m <= 0) continue;
      if (m > this.saldoApartadoDe(parte.categoria) + 0.009) return false;
    }
    return true;
  }

  /** Cuánto falta del pedido que no cabe solo en Productos (para hint). */
  faltanteSinCobertura(p: PedidoRegistrado): number {
    const falta = this.saldoDe(p);
    if (falta <= 0.009) return 0;
    return Math.max(0, Math.round((falta - this.saldoProductos) * 100) / 100);
  }

  /** Suma de lo tomado de apartados (MIXTO). */
  sumaAbonoApartados(): number {
    let s = 0;
    for (const parte of this.abonoPartes) {
      const m = Number(parte.monto);
      if (Number.isFinite(m) && m > 0) s += m;
    }
    return Math.round(s * 100) / 100;
  }

  /** Parte del pago que presta el admin. */
  parteAbonoMiDinero(): number {
    const total = Number(this.abonoNuevo.monto) || 0;
    if (total <= 0) return 0;
    if (this.abonoOrigen === 'MI_DINERO') return Math.round(total * 100) / 100;
    if (this.abonoOrigen === 'PRODUCTOS' || this.abonoOrigen === 'ADELANTO') return 0;
    return Math.max(0, Math.round((total - this.sumaAbonoApartados()) * 100) / 100);
  }

  setAbonoOrigen(origen: 'PRODUCTOS' | 'MI_DINERO' | 'MIXTO' | 'ADELANTO'): void {
    this.abonoOrigen = origen;
    if (origen === 'MIXTO') {
      this.asegurarPartesMixto();
      this.repartirMixtoAutomatico();
    } else {
      this.abonoPartes = [];
    }
    this.programarBorrador();
  }

  onAbonoMontoChange(): void {
    if (this.abonoOrigen === 'MIXTO') {
      this.repartirMixtoAutomatico();
    }
    this.programarBorrador();
  }

  private asegurarPartesMixto(): void {
    if (this.abonoPartes.length) return;
    const conSaldo = this.rubrosApartado.filter((r) => this.saldoApartadoDe(r.codigo) > 0.009);
    if (conSaldo.length) {
      this.abonoPartes = conSaldo.map((r) => ({ categoria: r.codigo, monto: null }));
    } else {
      const def = this.rubrosApartado[0]?.codigo || 'PRODUCTOS';
      this.abonoPartes = [{ categoria: def, monto: null }];
    }
  }

  /**
   * Reparte el total entre apartados con saldo (en orden) y deja el resto como mi dinero.
   */
  private repartirMixtoAutomatico(): void {
    this.asegurarPartesMixto();
    let resto = Number(this.abonoNuevo.monto) || 0;
    if (resto <= 0) {
      for (const parte of this.abonoPartes) parte.monto = null;
      return;
    }
    for (const parte of this.abonoPartes) {
      if (resto <= 0.009) {
        parte.monto = null;
        continue;
      }
      const disp = this.saldoApartadoDe(parte.categoria);
      const toma = Math.min(resto, disp);
      parte.monto = toma > 0.009 ? Math.round(toma * 100) / 100 : null;
      resto = Math.round((resto - (parte.monto || 0)) * 100) / 100;
    }
  }

  agregarParteAbono(): void {
    const usados = new Set(this.abonoPartes.map((p) => p.categoria));
    const libre = this.rubrosApartado.find((r) => !usados.has(r.codigo));
    if (!libre) {
      this.error = 'Ya agregaste todos los apartados';
      return;
    }
    this.abonoPartes = [...this.abonoPartes, { categoria: libre.codigo, monto: null }];
    this.programarBorrador();
  }

  quitarParteAbono(ix: number): void {
    this.abonoPartes = this.abonoPartes.filter((_, i) => i !== ix);
    if (!this.abonoPartes.length) this.asegurarPartesMixto();
    this.programarBorrador();
  }

  onParteAbonoMontoChange(ix: number): void {
    const parte = this.abonoPartes[ix];
    if (!parte) return;
    let m = Number(parte.monto);
    if (!Number.isFinite(m) || m < 0) m = 0;
    const maxCat = this.saldoApartadoDe(parte.categoria);
    const total = Number(this.abonoNuevo.monto) || 0;
    const otros = this.abonoPartes.reduce((s, p, i) => {
      if (i === ix) return s;
      const v = Number(p.monto);
      return s + (Number.isFinite(v) && v > 0 ? v : 0);
    }, 0);
    const maxTotal = Math.max(0, total - otros);
    m = Math.min(m, maxCat, maxTotal);
    parte.monto = m > 0 ? Math.round(m * 100) / 100 : null;
    this.programarBorrador();
  }

  nombreRubro(codigo: string): string {
    return this.rubrosApartado.find((r) => r.codigo === codigo)?.nombre || codigo;
  }

  /** Armar partes API: apartados + MI_DINERO si aplica. */
  private armarPartesPago(monto: number): { categoria: string; monto: number }[] {
    if (this.abonoOrigen === 'MI_DINERO') {
      return [{ categoria: 'MI_DINERO', monto }];
    }
    if (this.abonoOrigen === 'PRODUCTOS') {
      return [{ categoria: 'PRODUCTOS', monto }];
    }
    const partes: { categoria: string; monto: number }[] = [];
    for (const p of this.abonoPartes) {
      const m = Number(p.monto);
      if (Number.isFinite(m) && m > 0.009) {
        partes.push({ categoria: p.categoria, monto: Math.round(m * 100) / 100 });
      }
    }
    const mio = this.parteAbonoMiDinero();
    if (mio > 0.009) {
      partes.push({ categoria: 'MI_DINERO', monto: mio });
    }
    return partes;
  }

  agregarItemAPedido(): void {
    const p = this.pedidoExpandido();
    if (!p || p.estado === 'CERRADO') return;
    const prod = this.productoPorId(this.altaPedidoProductoId);
    const cant = Math.ceil(Number(this.altaPedidoCantidad) || 0);
    if (!prod) {
      this.error = 'Elige un producto';
      return;
    }
    if (cant <= 0) {
      this.error = 'Indica la cantidad';
      return;
    }
    this.error = '';
    this.persistirBorrador();
    this.api.agregarItemPedido(p.id, prod.id, cant).subscribe({
        next: (act) => {
          this.altaPedidoProductoId = null;
          this.altaPedidoCantidad = null;
          const depto = inferirDepartamento(prod.vendePor, prod.nombre, prod.departamento);
          const donde = depto === 'JARCERIA' ? 'Jarcería' : 'Limpieza';
          this.ok = `Agregado en ${donde}: ${prod.nombre}. Captura lo recibido abajo.`;
          this.reemplazarPedido(act, true);
        },
      error: (e) => (this.error = e.error?.error || 'No se pudo agregar'),
    });
  }

  /** Extra del proveedor: alta rápida en catálogo + línea en el pedido abierto. */
  async agregarProductoNuevoAPedido(): Promise<void> {
    const p = this.pedidoExpandido();
    if (!p || p.estado === 'CERRADO') return;
    const nombre = (this.altaPedidoNuevoNombre || '').trim();
    const cant = Math.ceil(Number(this.altaPedidoCantidad) || 0);
    if (!nombre) {
      this.error = 'Escribe el nombre del producto nuevo';
      return;
    }
    if (cant <= 0) {
      this.error = 'Indica cuánto llegó / pedir';
      return;
    }
    this.error = '';
    this.persistirBorrador();
    const usaBaston = nombreSugiereUsaBaston(nombre);
    const bastonId = this.bastonInv?.id ?? null;
    try {
      const creado = await firstValueFrom(
        this.api.crearProducto({
          nombre,
          precioCompra: 0,
          cantidadInicial: 0,
          precioVenta: null,
          precioMayoreo5: null,
          precioMayoreo10: null,
          vendePor: this.altaPedidoNuevoVendePor,
          departamento: this.altaPedidoNuevoDepto,
          usaBaston,
          esBaston: false,
          bastonesPorUnidad: 1,
          bastonProductoId: usaBaston ? bastonId : null,
        }),
      );
      if (!this.productos.some((x) => x.id === creado.id)) {
        this.productos = [...this.productos, creado];
      }
      const act = await firstValueFrom(this.api.agregarItemPedido(p.id, creado.id, cant));
      this.altaPedidoNuevoNombre = '';
      this.altaPedidoCantidad = null;
      this.altaPedidoNuevo = false;
      const donde = this.altaPedidoNuevoDepto === 'JARCERIA' ? 'Jarcería' : 'Limpieza';
      this.ok = usaBaston
        ? `Nuevo en ${donde}: ${creado.nombre}. Indica si trae bastón o falta armar.`
        : `Nuevo en ${donde}: ${creado.nombre}. Pon importe al recibir.`;
      this.reemplazarPedido(act, true);
    } catch (e: unknown) {
      const err = e as { error?: { error?: string } };
      this.error = err?.error?.error || 'No se pudo agregar el producto nuevo';
    }
  }

  async quitarItemPedido(r: ReciboEdit): Promise<void> {
    const p = this.pedidoExpandido();
    if (!p) return;
    if ((Number(r.recibidaInicial) || 0) > 0) {
      this.error = 'Ya hay mercancía recibida; no se puede quitar.';
      return;
    }
    const ok = await this.confirmDlg.ask(
      r.completarAlta
        ? `¿Quitar «${r.productoNombre}»? No llegó: se borra también del catálogo (aún no tenía stock ni precios).`
        : `¿Quitar «${r.productoNombre}» de este pedido?`,
      { confirmarTexto: 'Quitar' },
    );
    if (!ok) return;
    const eraNuevo = r.completarAlta;
    const productoId = r.productoId;
    this.persistirBorrador();
    this.api.eliminarItemPedido(p.id, r.itemId).subscribe({
      next: async (act) => {
        this.ok = 'Producto quitado del pedido';
        this.reemplazarPedido(act, true);
        if (eraNuevo && productoId > 0) {
          try {
            await firstValueFrom(this.api.eliminarProducto(productoId));
            this.productos = this.productos.filter((x) => x.id !== productoId);
            this.ok = 'Quitado del pedido y del catálogo (no llegó).';
          } catch {
            /* Si ya tiene historial, el backend lo desactiva; no bloquear. */
          }
        }
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo quitar'),
    });
  }

  registrarAbono(): void {
    const p = this.pedidoExpandido();
    if (!p) return;
    const monto = Number(this.abonoNuevo.monto);
    if (!this.abonoNuevo.fecha || !Number.isFinite(monto) || monto <= 0) {
      this.error = 'Indica fecha y cuánto pagas';
      return;
    }
    if (this.abonoOrigen === 'ADELANTO') {
      this.registrarPagoDesdeAdelanto(p, monto);
      return;
    }
    if (this.abonoOrigen === 'PRODUCTOS' && monto > this.saldoProductos + 0.009) {
      this.error =
        `En Productos solo hay $${this.saldoProductos.toFixed(2)}. Usa «Mixto», «Con mi dinero» o deja a crédito.`;
      return;
    }
    if (this.abonoOrigen === 'MIXTO') {
      this.asegurarPartesMixto();
    }
    const partes = this.armarPartesPago(monto);
    const suma = Math.round(partes.reduce((s, x) => s + x.monto, 0) * 100) / 100;
    if (Math.abs(suma - monto) > 0.02) {
      this.error = 'La suma de apartados + tu dinero debe igualar el total a pagar';
      return;
    }
    for (const parte of partes) {
      if (parte.categoria === 'MI_DINERO') continue;
      const disp = this.saldoApartadoDe(parte.categoria);
      if (parte.monto > disp + 0.009) {
        this.error = `En ${this.nombreRubro(parte.categoria)} solo hay $${disp.toFixed(2)}`;
        return;
      }
    }
    const deMio = partes.filter((x) => x.categoria === 'MI_DINERO').reduce((s, x) => s + x.monto, 0);
    const deApts = Math.round((monto - deMio) * 100) / 100;
    this.guardandoAbono = true;
    this.error = '';
    this.api
      .crearAbonoPedido(p.id, {
        fecha: this.abonoNuevo.fecha,
        monto,
        nota: this.abonoNuevo.nota || null,
        fechaLimitePago: this.fechaLimitePago || null,
        partes,
      })
      .subscribe({
        next: (act) => {
          this.guardandoAbono = false;
          this.abonoNuevo = { fecha: this.hoyLocal(), monto: null, nota: '' };
          this.abonoPartes = [];
          if (deMio > 0.009 && deApts > 0.009) {
            this.ok =
              `Pago mixto: $${deApts.toFixed(2)} de apartados + $${deMio.toFixed(2)} de tu dinero. ` +
              `El negocio te debe $${deMio.toFixed(2)} más.`;
          } else if (deMio > 0.009) {
            this.ok = `Pago con tu dinero. El negocio te debe $${deMio.toFixed(2)} más.`;
          } else {
            this.ok = 'Pago al proveedor registrado (gasto en apartados)';
          }
          this.abonoOrigen = 'PRODUCTOS';
          this.reemplazarPedido(act, true);
          this.cargarSaldoProductos();
          this.cargarPrestamosAdmin();
        },
        error: (e) => {
          this.guardandoAbono = false;
          this.error = e.error?.error || 'No se pudo registrar el pago';
        },
      });
  }

  pagarTodoLoQueFalta(p: PedidoRegistrado): void {
    this.abonoNuevo.fecha = this.abonoNuevo.fecha || this.hoyLocal();
    const falta = Math.round(this.saldoDe(p) * 100) / 100;
    if (this.abonoOrigen === 'MI_DINERO') {
      this.abonoNuevo.monto = falta;
      this.programarBorrador();
      return;
    }
    if (this.abonoOrigen === 'ADELANTO') {
      if (this.saldoAdelanto <= 0.009) {
        this.error = 'No hay adelanto disponible con el proveedor';
        return;
      }
      this.abonoNuevo.monto = Math.round(Math.min(falta, this.saldoAdelanto) * 100) / 100;
      this.programarBorrador();
      return;
    }
    if (this.abonoOrigen === 'MIXTO') {
      this.abonoNuevo.monto = falta;
      this.repartirMixtoAutomatico();
      this.programarBorrador();
      return;
    }
    this.abonoNuevo.monto = falta;
    this.programarBorrador();
  }

  private registrarPagoDesdeAdelanto(p: PedidoRegistrado, monto: number): void {
    if (this.saldoAdelanto <= 0.009) {
      this.error = 'No hay adelanto disponible con el proveedor';
      return;
    }
    if (monto > this.saldoAdelanto + 0.009) {
      this.error = `Solo hay $${this.saldoAdelanto.toFixed(2)} de adelanto`;
      return;
    }
    if (monto > this.saldoDe(p) + 0.009) {
      this.error = `Este pedido solo debe $${this.saldoDe(p).toFixed(2)}`;
      return;
    }
    this.guardandoAbono = true;
    this.error = '';
    this.api
      .aplicarAdelantoPedido(p.id, {
        fecha: this.abonoNuevo.fecha || this.hoyLocal(),
        monto,
      })
      .subscribe({
        next: (act) => {
          this.guardandoAbono = false;
          this.abonoNuevo = { fecha: this.hoyLocal(), monto: null, nota: '' };
          this.abonoOrigen = 'PRODUCTOS';
          const falta = this.saldoDe(act);
          this.ok =
            falta > 0.009
              ? `Se tomaron $${monto.toFixed(2)} del adelanto. Todavía le debes $${falta.toFixed(2)}.`
              : `Pedido cubierto con el adelanto ($${monto.toFixed(2)}).`;
          this.reemplazarPedido(act, true);
          this.cargarAdelantosProveedor();
        },
        error: (e) => {
          this.guardandoAbono = false;
          this.error = e.error?.error || 'No se pudo tomar el pago del adelanto';
        },
      });
  }

  /** Pone en el abono solo lo que sí cabe en Productos. */
  pagarLoQueAlcanza(p: PedidoRegistrado): void {
    const falta = this.saldoDe(p);
    const alcanza = Math.min(falta, this.saldoProductos);
    if (alcanza <= 0.009) {
      this.error = 'En Productos no hay saldo. Usa «Mixto», «Con mi dinero» o deja a crédito.';
      return;
    }
    this.setAbonoOrigen('PRODUCTOS');
    this.abonoNuevo.fecha = this.abonoNuevo.fecha || this.hoyLocal();
    this.abonoNuevo.monto = Math.round(alcanza * 100) / 100;
  }

  /** Deuda completa repartida en apartados con saldo; el resto lo prestas tú. */
  pagarMixtoCompleto(p: PedidoRegistrado): void {
    const falta = Math.round(this.saldoDe(p) * 100) / 100;
    if (falta <= 0.009) return;
    this.abonoNuevo.fecha = this.abonoNuevo.fecha || this.hoyLocal();
    this.abonoNuevo.monto = falta;
    const totalApartados = this.rubrosApartado.reduce((s, r) => s + this.saldoApartadoDe(r.codigo), 0);
    if (totalApartados <= 0.009) {
      this.setAbonoOrigen('MI_DINERO');
      return;
    }
    this.setAbonoOrigen('MIXTO');
  }

  /** Marca el faltante del pedido como crédito (sin pago); solo asegura fecha límite. */
  dejarACredito(p: PedidoRegistrado): void {
    const falta = this.saldoDe(p);
    if (falta <= 0.009) {
      this.error = 'Este pedido no tiene saldo pendiente';
      return;
    }
    if (!this.fechaLimitePago) {
      this.ponerFechaLimiteEn(15, p);
    } else {
      this.guardarFechaLimite(p);
    }
    this.ok =
      `Queda a crédito: debes al proveedor $${falta.toFixed(2)}` +
      (this.fechaLimitePago ? ` · pagar hasta ${this.fmtFechaDmY(this.fechaLimitePago)}` : '');
  }

  registrarDevolucionAdmin(): void {
    const monto = Number(this.devolucionAdmin.monto);
    const cat = (this.devolucionAdmin.categoria || '').trim();
    if (!this.devolucionAdmin.fecha || !Number.isFinite(monto) || monto <= 0) {
      this.error = 'Indica fecha y cuánto te regresó el negocio';
      return;
    }
    if (!cat) {
      this.error = 'Elige de qué apartado te paga el negocio';
      return;
    }
    if (monto > this.saldoMeDebeNegocio + 0.009) {
      this.error = `Solo te deben $${this.saldoMeDebeNegocio.toFixed(2)}`;
      return;
    }
    const saldoCat = this.saldoApartadoDe(cat);
    if (monto > saldoCat + 0.009) {
      const nombre = this.rubrosApartado.find((r) => r.codigo === cat)?.nombre || cat;
      this.error = `En ${nombre} solo hay $${saldoCat.toFixed(2)}. Aparta más o baja el monto.`;
      return;
    }
    this.guardandoDevolucion = true;
    this.error = '';
    this.api
      .registrarPrestamoAdmin({
        fecha: this.devolucionAdmin.fecha,
        monto,
        tipo: 'DEVOLUCION',
        nota: this.devolucionAdmin.nota || `Devolución al admin · ${cat}`,
        categoria: cat,
      })
      .subscribe({
        next: (r) => {
          this.guardandoDevolucion = false;
          this.prestamosResumen = r;
          this.saldoMeDebeNegocio = Number(r.saldo) || 0;
          this.devolucionAdmin = {
            fecha: this.hoyLocal(),
            monto: null,
            nota: '',
            categoria: cat,
          };
          this.ok =
            `Registrado: te pagaron $${monto.toFixed(2)} de ${cat}. ` +
            `Te deben $${this.saldoMeDebeNegocio.toFixed(2)}.`;
          this.cargarSaldoProductos();
        },
        error: (e) => {
          this.guardandoDevolucion = false;
          this.error = e.error?.error || 'No se pudo registrar la devolución';
        },
      });
  }

  empezarEditarAbono(a: PedidoAbono): void {
    this.editandoAbonoId = a.id;
    this.editAbono = { fecha: a.fecha, monto: Number(a.monto), nota: a.nota || '' };
  }

  onAbonoEditKey(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.cancelarEditarAbono();
    }
  }

  cancelarEditarAbono(): void {
    this.editandoAbonoId = null;
  }

  guardarAbonoEditado(): void {
    if (this.editandoAbonoId == null) return;
    const monto = Number(this.editAbono.monto);
    if (!this.editAbono.fecha || !Number.isFinite(monto) || monto <= 0) {
      this.error = 'Indica fecha y monto';
      return;
    }
    const actual = this.pedidoExpandido()?.abonos?.find((x) => x.id === this.editandoAbonoId);
    const anterior = Number(actual?.monto) || 0;
    const extra = monto - anterior;
    const conDineroPropio = !!actual?.conDineroPropio;
    const desdeAdelanto = !!actual?.desdeAdelanto;
    if (desdeAdelanto && extra > 0.009 && extra > this.saldoAdelanto + 0.009) {
      this.error = `Solo quedan $${this.saldoAdelanto.toFixed(2)} de adelanto para subir este pago.`;
      return;
    }
    if (!desdeAdelanto && !conDineroPropio && extra > 0.009 && extra > this.saldoProductos + 0.009) {
      this.error = `En Productos solo hay $${this.saldoProductos.toFixed(2)} para subir este pago.`;
      return;
    }
    this.guardandoAbono = true;
    this.api
      .actualizarAbonoPedido(this.editandoAbonoId, {
        fecha: this.editAbono.fecha,
        monto,
        nota: this.editAbono.nota || null,
      })
      .subscribe({
        next: (act) => {
          this.guardandoAbono = false;
          this.editandoAbonoId = null;
          this.ok = desdeAdelanto
            ? 'Pago con adelanto actualizado'
            : conDineroPropio
              ? 'Pago (mi dinero) actualizado'
              : 'Pago actualizado (gasto en Productos)';
          this.cargarAdelantosProveedor();
          this.reemplazarPedido(act);
          this.cargarSaldoProductos();
          this.cargarPrestamosAdmin();
        },
        error: (e) => {
          this.guardandoAbono = false;
          this.error = e.error?.error || 'No se pudo actualizar el pago';
        },
      });
  }

  async eliminarAbono(a: PedidoAbono): Promise<void> {
    const ok = await this.confirmDlg.ask(`¿Eliminar el pago de $${Number(a.monto).toFixed(2)}?`, {
      confirmarTexto: 'Eliminar',
    });
    if (!ok) return;
    this.api.eliminarAbonoPedido(a.id).subscribe({
      next: (act) => {
        this.ok = a.desdeAdelanto
          ? 'Pago con adelanto eliminado (el dinero vuelve a tu saldo con el proveedor)'
          : a.conDineroPropio
            ? 'Pago eliminado (ya no cuenta como préstamo tuyo)'
            : 'Pago eliminado (se revirtió el gasto en Productos)';
        this.reemplazarPedido(act);
        this.cargarSaldoProductos();
        this.cargarPrestamosAdmin();
        this.cargarAdelantosProveedor();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo eliminar el pago'),
    });
  }

  private reemplazarPedido(act: PedidoRegistrado, rearmarDetalle = false): void {
    this.pedidos = this.pedidos.map((x) => (x.id === act.id ? act : x));
    if (!this.pedidos.some((x) => x.id === act.id)) {
      this.pedidos = [act, ...this.pedidos];
    }
    if (this.pedidoExpandidoId !== act.id) return;
    this.fechaLimitePago = act.fechaLimitePago || this.fechaLimitePago;
    if (rearmarDetalle) {
      const keepPago = this.pagadoAhora;
      const snap = this.snapshotRecibosEdit();
      this.armarDetalle(act);
      // Draft guardado primero; la captura en memoria gana (p. ej. tras agregar ítem).
      this.aplicarRecibosGuardadosDelPedido(act.id);
      this.aplicarRecibosSnap(snap);
      this.pagadoAhora = keepPago;
      this.programarBorrador();
    }
  }

  programarBorrador(): void {
    if (this.draftTimer != null) clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.persistirBorrador(), 200);
  }

  private hayCapturaReciboUtil(r: ReciboDraftSnap | ReciboEdit): boolean {
    return (
      (r.recibida != null && Number(r.recibida) > 0) ||
      (r.totalPagado != null && String(r.totalPagado) !== '') ||
      (r.precioUnitario != null && String(r.precioUnitario) !== '') ||
      (r.precioVenta != null && Number(r.precioVenta) > 0) ||
      !!r.usaBaston
    );
  }

  private hayBorradorUtil(): boolean {
    if (this.lineas.some((l) => l.incluido && Number(l.pedir) > 0)) return true;
    if (this.pedidoExpandidoId != null) return true;
    if (this.recibosEdit.some((r) => this.hayCapturaReciboUtil(r))) return true;
    if (this.fechaLimitePago) return true;
    if (this.abonoNuevo.monto != null && Number(this.abonoNuevo.monto) > 0) return true;
    if ((this.abonoNuevo.nota || '').trim()) return true;
    return false;
  }

  private limpiarDraftRecepcionPedido(pedidoId: number | null): void {
    if (pedidoId == null) return;
    const prev = this.drafts.load<DraftSurtir>(SurtirComponent.DRAFT);
    if (!prev) return;
    const recibosPorPedido = { ...(prev.recibosPorPedido || {}) };
    delete recibosPorPedido[String(pedidoId)];
    const draft: DraftSurtir = {
      ...prev,
      v: 2,
      recibosPorPedido,
      recibos: prev.pedidoExpandidoId === pedidoId ? [] : prev.recibos,
      pedidoExpandidoId: prev.pedidoExpandidoId === pedidoId ? null : prev.pedidoExpandidoId,
    };
    this.drafts.save(SurtirComponent.DRAFT, draft);
  }

  private snapshotRecibosEdit(): ReciboDraftSnap[] {
    return this.recibosEdit.map((r) => ({
      itemId: r.itemId,
      productoId: r.productoId,
      pedida: r.pedida,
      recibida: r.recibida,
      precioUnitario: r.precioUnitario,
      totalPagado: r.totalPagado,
      precioVenta: r.precioVenta,
      precioMayoreo5: r.precioMayoreo5,
      precioMayoreo10: r.precioMayoreo10,
      usaBaston: r.usaBaston,
      traeBastonIncluido: r.traeBastonIncluido,
    }));
  }

  private aplicarRecibosSnap(recibos: ReciboDraftSnap[] | undefined | null): void {
    if (!recibos?.length) return;
    const byItem = new Map(recibos.map((r) => [r.itemId, r]));
    const byProd = new Map<number, ReciboDraftSnap>();
    for (const d of recibos) {
      if (d.productoId != null) byProd.set(d.productoId, d);
    }
    for (const r of this.recibosEdit) {
      const d = byItem.get(r.itemId) || byProd.get(r.productoId);
      if (!d) continue;
      if (d.pedida != null) r.pedida = d.pedida;
      if (d.recibida !== undefined) r.recibida = d.recibida;
      if (d.precioUnitario !== undefined) r.precioUnitario = d.precioUnitario;
      if (d.totalPagado !== undefined) r.totalPagado = d.totalPagado;
      if (d.precioVenta !== undefined && r.completarAlta) {
        r.precioVenta = d.precioVenta;
      }
      if (d.precioMayoreo5 !== undefined && r.completarAlta) {
        r.precioMayoreo5 = d.precioMayoreo5 ?? null;
      }
      if (d.precioMayoreo10 !== undefined && r.completarAlta) {
        r.precioMayoreo10 = d.precioMayoreo10 ?? null;
      }
      if (d.usaBaston !== undefined) r.usaBaston = !!d.usaBaston;
      if (d.traeBastonIncluido !== undefined) r.traeBastonIncluido = !!d.traeBastonIncluido;
      if (r.completarAlta && r.precioVenta != null && Number(r.precioVenta) > 0) {
        this.sincronizarMayoreoRecibo(r);
      }
    }
  }

  /** Restaura captura guardada de un pedido (session/draft por id). */
  private aplicarRecibosGuardadosDelPedido(pedidoId: number): void {
    const draft = this.drafts.load<DraftSurtir>(SurtirComponent.DRAFT);
    if (!draft) return;
    const porId = draft.recibosPorPedido?.[String(pedidoId)];
    if (porId?.length) {
      this.aplicarRecibosSnap(porId);
      return;
    }
    if (draft.pedidoExpandidoId === pedidoId && draft.recibos?.length) {
      this.aplicarRecibosSnap(draft.recibos);
    }
  }

  private persistirBorrador(): void {
    const prev = this.drafts.load<DraftSurtir>(SurtirComponent.DRAFT);
    const recibosPorPedido: Record<string, ReciboDraftSnap[]> = {
      ...(prev?.recibosPorPedido || {}),
    };
    if (this.pedidoExpandidoId != null && this.recibosEdit.length) {
      recibosPorPedido[String(this.pedidoExpandidoId)] = this.snapshotRecibosEdit();
    }
    const tieneRecepcion =
      Object.keys(recibosPorPedido).length > 0 ||
      this.pedidoExpandidoId != null ||
      (prev?.pedidoExpandidoId != null && !!prev.recibos?.length);

    if (!this.hayBorradorUtil() && !tieneRecepcion) {
      this.drafts.clear(SurtirComponent.DRAFT);
      return;
    }

    const recibosActuales =
      this.pedidoExpandidoId != null && this.recibosEdit.length
        ? this.snapshotRecibosEdit()
        : prev?.pedidoExpandidoId != null
          ? recibosPorPedido[String(prev.pedidoExpandidoId)] || prev.recibos || []
          : [];

    const draft: DraftSurtir = {
      v: 2,
      porcentajeExtra: this.porcentajeExtra,
      filtroDepto: this.filtroDepto,
      desde: this.desde,
      hasta: this.hasta,
      diasCobertura: this.diasCobertura,
      modoPeriodo: this.modoPeriodo,
      ultimo: this.ultimo,
      lineas: this.lineas,
      pedidoExpandidoId:
        this.pedidoExpandidoId != null
          ? this.pedidoExpandidoId
          : prev?.pedidoExpandidoId ?? null,
      recibos: recibosActuales,
      recibosPorPedido,
      fechaLimitePago: this.fechaLimitePago || prev?.fechaLimitePago || '',
      abonoNuevo: this.recibosEdit.length
        ? { ...this.abonoNuevo }
        : prev?.abonoNuevo
          ? { ...prev.abonoNuevo }
          : { ...this.abonoNuevo },
    };
    this.drafts.save(SurtirComponent.DRAFT, draft);
  }

  private restaurarBorradorSugerido(): void {
    const draft = this.drafts.load<DraftSurtir>(SurtirComponent.DRAFT);
    if (!draft || (draft.v !== 1 && draft.v !== 2)) return;
    if (draft.lineas?.length) {
      this.porcentajeExtra = this.ajustarColchon(Number(draft.porcentajeExtra) || 0);
      this.filtroDepto = draft.filtroDepto || 'todo';
      this.desde = draft.desde || this.desde;
      this.hasta = draft.hasta || this.hasta;
      this.diasCobertura = draft.diasCobertura ?? this.diasCobertura;
      this.modoPeriodo = draft.modoPeriodo || this.modoPeriodo;
      this.ultimo = draft.ultimo || null;
      this.lineas = draft.lineas.map((l) => ({
        ...l,
        pedir: l.pedir ?? null,
        incluido: l.incluido !== false,
        pendienteCatalogo: !!(l.pendienteCatalogo || (l.productoId != null && l.productoId < 0)),
      }));
      const minId = this.lineas.reduce(
        (m, l) => (l.productoId < 0 && l.productoId < m ? l.productoId : m),
        0,
      );
      if (minId < 0) this.pendienteSeq = minId - 1;
      this.syncPag(true);
    }
    const hayRecepcion =
      draft.pedidoExpandidoId != null ||
      !!draft.recibos?.length ||
      !!(draft.recibosPorPedido && Object.keys(draft.recibosPorPedido).length);
    if (hayRecepcion) {
      this.draftRecepcionPendiente = draft;
    }
    if (draft.fechaLimitePago) this.fechaLimitePago = draft.fechaLimitePago;
    if (draft.abonoNuevo) {
      this.abonoNuevo = {
        fecha: draft.abonoNuevo.fecha || this.hoyLocal(),
        monto: draft.abonoNuevo.monto ?? null,
        nota: draft.abonoNuevo.nota || '',
      };
    }
  }

  private aplicarDraftRecepcionPendiente(): void {
    const draft = this.draftRecepcionPendiente;
    if (!draft?.pedidoExpandidoId) return;
    const p = this.pedidos.find((x) => x.id === draft.pedidoExpandidoId);
    if (!p) {
      this.draftRecepcionPendiente = null;
      return;
    }
    this.pedidoExpandidoId = p.id;
    this.armarDetalle(p);
    const snap =
      draft.recibosPorPedido?.[String(p.id)] || draft.recibos || [];
    this.aplicarRecibosSnap(snap);
    const capturado = this.drafts.load<{ pedidoExpandidoId: number }>('surtir-pedido');
    if (capturado?.pedidoExpandidoId === p.id) this.drafts.restaurarCampos('surtir-pedido', this);
    if (draft.fechaLimitePago) this.fechaLimitePago = draft.fechaLimitePago;
    if (draft.abonoNuevo) {
      this.abonoNuevo = {
        fecha: draft.abonoNuevo.fecha || this.hoyLocal(),
        monto: draft.abonoNuevo.monto ?? null,
        nota: draft.abonoNuevo.nota || '',
      };
    }
    this.draftRecepcionPendiente = null;
  }
}
