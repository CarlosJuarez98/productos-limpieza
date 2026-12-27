import { DineroDirective } from '../../dinero.directive';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, QueryList, ViewChildren } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ApiService } from '../../api.service';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import { ClearableDirective } from '../../clearable.directive';
import { SoloNumerosDirective } from '../../solo-numeros.directive';
import { CajaResumen, CortePeriodo, MovimientoCaja, TipoMovimientoCaja } from '../../modelos';
import { FechaDmYPipe, formatFechaDmY } from '../../fecha-dmy.pipe';
import { PullRefreshService } from '../../pull-refresh.service';
import { PaginacionEstado } from '../../paginacion.util';
import { PaginadorComponent } from '../../paginador.component';
import { inputsVisiblesDe, navegarCampos } from '../../captura-focus.util';
import { RangoFechasComponent } from '../../rango-fechas.component';
import { FechaDiaComponent } from '../../fecha-dia.component';
import { CapturaDraftService } from '../../captura-draft.service';

interface Denominacion {
  valor: number;
  cantidad: number | null;
}

type DraftCalc = { v: 1; cantidades: (number | null)[] };

@Component({
  selector: 'app-caja',
  standalone: true,
  imports: [CommonModule, FormsModule, FechaDmYPipe, ClearableDirective, SoloNumerosDirective, DineroDirective, PaginadorComponent, PageAlertsComponent, RangoFechasComponent, FechaDiaComponent],
  templateUrl: './caja.component.html',
  styleUrl: './caja.component.scss',
})
export class CajaComponent implements OnInit, OnDestroy {
  @ViewChildren('denInput') denInputs!: QueryList<ElementRef<HTMLInputElement>>;

  caja: CajaResumen | null = null;
  movimientosEfectivo: MovimientoCaja[] = [];
  transferenciasVista: MovimientoCaja[] = [];
  retirosTransferenciaVista: MovimientoCaja[] = [];
  pagEfectivo = new PaginacionEstado<MovimientoCaja>();
  pagTransferencias = new PaginacionEstado<MovimientoCaja>();
  pagRetirosTx = new PaginacionEstado<MovimientoCaja>();
  /** Historial de banco colapsado por defecto; solo se ve el saldo. */
  bancoHistAbierto = false;
  error = '';
  ok = '';
  /** Billetes/monedas contados en caja. */
  denominaciones: Denominacion[] = [
    { valor: 500, cantidad: null },
    { valor: 200, cantidad: null },
    { valor: 100, cantidad: null },
    { valor: 50, cantidad: null },
    { valor: 20, cantidad: null },
    { valor: 10, cantidad: null },
    { valor: 5, cantidad: null },
    { valor: 2, cantidad: null },
    { valor: 1, cantidad: null },
    { valor: 0.5, cantidad: null },
  ];
  /** Fecha del último corte marcado (la que se usa como inicio del periodo actual). */
  ultimoCorte = '';
  mostrarCortes = false;
  corteSeleccionado: string | null = null;
  detalleCorte: CortePeriodo | null = null;
  cargandoCorte = false;

  config = {
    fechaInicio: '',
    fechaFin: '',
    fondoInicial: 200,
  };
  /** Efectivo que queda en el cajón al cerrar; el resto se puede apartar. */
  fondoQueDejas: number | null = 200;
  guardandoPeriodo = false;
  guardandoFechas = false;
  mov = {
    fecha: this.hoyLocal(),
    tipo: 'RETIRO' as TipoMovimientoCaja,
    monto: null as number | null,
    motivo: '',
  };
  /** Movimiento cargado en el formulario para corregirlo (null = alta nueva). */
  editandoMovId: number | null = null;
  private pullSub?: Subscription;
  private static readonly DRAFT_CALC = 'caja-calc';
  private calcDraftTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService,
    private pullRefresh: PullRefreshService,
    private drafts: CapturaDraftService
  ) {}

  ngOnInit(): void {
    this.drafts.restaurarCampos('caja-mov', this);
    this.restaurarCalculadora();
    this.cargar();
    this.pullSub = this.pullRefresh.refresh$.subscribe(() => this.cargar());
  }

  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'caja-mov',
      this,
      ['mov', 'editandoMovId', 'fondoQueDejas']
    );
    this.pullSub?.unsubscribe();
    if (this.calcDraftTimer != null) clearTimeout(this.calcDraftTimer);
    this.guardarDraftCalculadora();
  }

  hoyLocal(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /** Suma (o resta) días a una fecha yyyy-MM-dd en calendario local. */
  sumarDias(iso: string, dias: number): string {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + dias);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  }

  /** Día del último corte; ese día ya no cuenta en el periodo. */
  get fechaUltimoCorte(): string {
    if (this.caja?.fechaUltimoCorte) return this.caja.fechaUltimoCorte;
    if (this.ultimoCorte) return this.ultimoCorte;
    const inicio = this.caja?.fechaInicio || this.config.fechaInicio;
    return inicio ? this.sumarDias(inicio, -1) : '';
  }

  /**
   * Desde el día del último corte: permite corregir un ingreso/retiro olvidado
   * del periodo recién cerrado (p. ej. pago de traspaso). El periodo nuevo sigue
   * siendo desde fechaInicio; fechas del corte van al snapshot cerrado.
   */
  get fechaMinMov(): string | null {
    const ultimo = this.fechaUltimoCorte;
    if (ultimo) return ultimo;
    return this.caja?.fechaInicio || this.config.fechaInicio || null;
  }

  /** Movimientos: no permitir fechas futuras. */
  get fechaMax(): string {
    return this.hoyLocal();
  }

  /** Caja: ninguna fecha puede ser posterior a hoy (periodo y movimientos). */
  get fechaMaxPlan(): string {
    return this.hoyLocal();
  }

  /** Cuántos días cubre el rango inicio→fin (inclusive). */
  textoDiasPeriodo(desde: string, hasta: string): string {
    if (!desde || !hasta || hasta < desde) return '';
    const [y1, m1, d1] = desde.split('-').map(Number);
    const [y2, m2, d2] = hasta.split('-').map(Number);
    const a = new Date(y1, m1 - 1, d1);
    const b = new Date(y2, m2 - 1, d2);
    const dias = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
    if (dias <= 1) return '1 día';
    return `${dias} días`;
  }

  private asegurarFechaMovValida(): void {
    const hoy = this.hoyLocal();
    if (!this.mov.fecha || this.mov.fecha > hoy) this.mov.fecha = hoy;
    const min = this.fechaMinMov;
    if (min && this.mov.fecha < min) this.mov.fecha = min;
  }

  /** Cortes de más reciente a más antiguo (BD). */
  get cortesAnteriores(): string[] {
    const list = [...(this.caja?.fechasCorte || [])];
    return list.sort((a, b) => b.localeCompare(a));
  }

  toggleCortesAnteriores(): void {
    this.mostrarCortes = !this.mostrarCortes;
    if (!this.mostrarCortes) return;
    // Esperar a que pinte la lista y bajar para verla (el botón suele quedar al borde).
    setTimeout(() => this.scrollACortesHist(), 0);
    setTimeout(() => this.scrollACortesHist(), 80);
    setTimeout(() => this.scrollACortesHist(), 200);
  }

  consultarCorte(fecha: string): void {
    // Segundo clic al mismo corte: oculta el detalle.
    if (this.corteSeleccionado === fecha && this.detalleCorte) {
      this.corteSeleccionado = null;
      this.detalleCorte = null;
      this.cargandoCorte = false;
      return;
    }
    this.corteSeleccionado = fecha;
    this.mostrarCortes = true;
    this.cargandoCorte = true;
    this.detalleCorte = null;
    this.api.detalleCorte(fecha).subscribe({
      next: (d) => {
        this.detalleCorte = d;
        this.cargandoCorte = false;
        this.syncPaginadores(false);
        setTimeout(() => {
          this.asegurarChipVisible(fecha);
          this.scrollSiQuedaFuera('caja-corte-detalle');
        }, 40);
        setTimeout(() => this.scrollSiQuedaFuera('caja-corte-detalle'), 160);
      },
      error: (e) => {
        this.cargandoCorte = false;
        this.error = e.error?.error || 'No se pudo cargar el corte';
      },
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.editandoMovId != null) {
      this.cancelarEditarMov();
      return;
    }
    if (this.detalleCorte || this.corteSeleccionado) {
      this.corteSeleccionado = null;
      this.detalleCorte = null;
      this.cargandoCorte = false;
      return;
    }
    if (this.bancoHistAbierto) {
      this.bancoHistAbierto = false;
    }
  }

  private scrollACortesHist(): void {
    // Cabecera arriba del viewport → se ve el botón + «Elige un corte» + lista.
    this.scrollMainA(document.getElementById('caja-cortes-hist'), 12);
  }

  /** Solo desplaza si el elemento queda fuera de la vista (no salta de más). */
  private scrollSiQuedaFuera(id: string): void {
    const el = document.getElementById(id);
    if (!el) return;
    const main = document.querySelector('main') as HTMLElement | null;
    const vistaTop = main?.getBoundingClientRect().top ?? 0;
    const vistaBottom = main?.getBoundingClientRect().bottom ?? window.innerHeight;
    const r = el.getBoundingClientRect();
    if (r.top >= vistaTop + 8 && r.bottom <= vistaBottom - 8) return;
    this.scrollMainA(el, 12);
  }

  private scrollMainA(el: HTMLElement | null, margen = 8): void {
    if (!el) return;
    const main = document.querySelector('main') as HTMLElement | null;
    if (!main) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
      return;
    }
    const y =
      el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - margen;
    main.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }

  private asegurarChipVisible(fecha: string): void {
    const lista = document.getElementById('caja-cortes-lista');
    const chip = lista?.querySelector(`[data-corte="${fecha}"]`) as HTMLElement | null;
    if (!lista || !chip) return;
    const lr = lista.getBoundingClientRect();
    const cr = chip.getBoundingClientRect();
    if (cr.top < lr.top || cr.bottom > lr.bottom) {
      chip.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }

  get mensajeDetalleCorte(): string {
    const d = this.detalleCorte;
    if (!d || d.diferencia == null) return '';
    const x = Number(d.diferencia);
    if (Math.abs(x) < 0.005) return '';
    if (x < 0) return `Faltaron $${Math.abs(x).toFixed(2)}.`;
    return `Sobraron $${x.toFixed(2)}.`;
  }

  private buildMovimientosEfectivo(): MovimientoCaja[] {
    const src = this.detalleCorte || this.caja;
    if (!src) return [];
    const lista = [...(src.retiros || []), ...(src.ingresos || [])];
    return lista.sort((a, b) => {
      const f = String(b.fecha).localeCompare(String(a.fecha));
      if (f !== 0) return f;
      return (b.id || 0) - (a.id || 0);
    });
  }

  private syncPaginadores(resetEfectivo = false): void {
    this.movimientosEfectivo = this.buildMovimientosEfectivo();
    this.transferenciasVista = this.caja?.transferencias || [];
    this.retirosTransferenciaVista = this.caja?.retirosTransferencia || [];
    this.pagEfectivo.setItems(this.movimientosEfectivo, resetEfectivo);
    this.pagTransferencias.setItems(this.transferenciasVista, false);
    this.pagRetirosTx.setItems(this.retirosTransferenciaVista, false);
  }

  etiquetaTipoMov(tipo: TipoMovimientoCaja | string): string {
    if (tipo === 'INGRESO') return 'Ingreso';
    if (tipo === 'RETIRO') return 'Retiro';
    return String(tipo || '—');
  }

  get saldoBanco(): number {
    return Number(this.caja?.totalTransferenciasNetas) || 0;
  }

  toggleBancoHist(): void {
    this.bancoHistAbierto = !this.bancoHistAbierto;
  }

  get totalTransferenciasVista(): number {
    return Number(this.caja?.totalTransferencias) || 0;
  }

  get totalRetirosTxVista(): number {
    return Number(this.caja?.totalRetirosTransferencia) || 0;
  }

  get ventasTarjeta(): number {
    return Number(this.caja?.totalVendidoTarjeta) || 0;
  }

  limpiarCorteSeleccionado(): void {
    this.corteSeleccionado = null;
    this.detalleCorte = null;
    this.syncPaginadores(true);
  }

  totalLinea(d: Denominacion): number {
    const c = Number(d.cantidad);
    if (!Number.isFinite(c) || c <= 0) return 0;
    return Math.round(d.valor * c * 100) / 100;
  }

  /** Enter y flechas entre denominaciones (grilla de la calculadora). */
  onDenNav(ev: KeyboardEvent): void {
    navegarCampos(ev, inputsVisiblesDe(this.denInputs), { grilla: true });
  }

  onDenominacionChange(): void {
    this.programarDraftCalculadora();
  }

  vaciarCalculadora(): void {
    this.denominaciones.forEach((d) => (d.cantidad = null));
    this.drafts.clear(CajaComponent.DRAFT_CALC);
  }

  private restaurarCalculadora(): void {
    const d = this.drafts.load<DraftCalc>(CajaComponent.DRAFT_CALC);
    if (!d || d.v !== 1 || !Array.isArray(d.cantidades)) return;
    this.denominaciones.forEach((den, i) => {
      const n = d.cantidades[i];
      den.cantidad = n != null && Number.isFinite(Number(n)) ? Number(n) : null;
    });
  }

  private programarDraftCalculadora(): void {
    if (this.calcDraftTimer != null) clearTimeout(this.calcDraftTimer);
    this.calcDraftTimer = setTimeout(() => this.guardarDraftCalculadora(), 200);
  }

  private guardarDraftCalculadora(): void {
    const cantidades = this.denominaciones.map((d) => d.cantidad);
    const hay = cantidades.some((c) => c != null && Number(c) > 0);
    if (!hay) {
      this.drafts.clear(CajaComponent.DRAFT_CALC);
      return;
    }
    this.drafts.save(CajaComponent.DRAFT_CALC, { v: 1, cantidades } satisfies DraftCalc);
  }

  /** Total de la calculadora de efectivo. */
  get totalCalculadora(): number {
    return Math.round(this.denominaciones.reduce((s, d) => s + this.totalLinea(d), 0) * 100) / 100;
  }

  /** Diferencia de caja = calculadora − total caja. */
  get diferenciaCaja(): number {
    if (!this.caja) return 0;
    return Math.round((this.totalCalculadora - Number(this.caja.totalCaja)) * 100) / 100;
  }

  get estadoDiferencia(): 'ok' | 'faltante' | 'sobrante' | null {
    if (!this.caja) return null;
    const d = this.diferenciaCaja;
    if (Math.abs(d) < 0.005) return 'ok';
    return d < 0 ? 'faltante' : 'sobrante';
  }

  get fondoSiguiente(): number {
    const n = Number(this.fondoQueDejas);
    if (Number.isFinite(n) && n >= 0) return Math.round(n * 100) / 100;
    return 200;
  }

  /** Efectivo real a considerar: si hay contado, ese; si no, el total de caja. */
  get paraApartarEstimado(): number {
    const cajaTot = Number(this.caja?.totalCaja) || 0;
    const calc = this.totalCalculadora;
    // Con faltante/sobrante manda lo contado; sin calculadora, el teórico.
    const contado = calc > 0 ? calc : cajaTot;
    return Math.max(0, Math.round((contado - this.fondoSiguiente) * 100) / 100);
  }

  get puedeGuardarFechas(): boolean {
    if (this.guardandoFechas || this.guardandoPeriodo) return false;
    if (!this.config.fechaInicio || !this.config.fechaFin) return false;
    if (this.config.fechaFin < this.config.fechaInicio) return false;
    if (this.config.fechaFin > this.fechaMaxPlan) return false;
    return true;
  }

  get puedeGuardarPeriodo(): boolean {
    if (this.guardandoPeriodo || !this.config.fechaFin || !this.config.fechaInicio) return false;
    if (this.config.fechaFin > this.hoyLocal()) return false;
    if (this.config.fechaFin < this.config.fechaInicio) return false;
    const cortes = this.caja?.fechasCorte || [];
    return !cortes.includes(this.config.fechaFin);
  }

  get etiquetaBotonPeriodo(): string {
    if (this.guardandoPeriodo) return 'Guardando…';
    if (!this.config.fechaFin) return 'Guardar corte de caja';
    const cortes = this.caja?.fechasCorte || [];
    if (cortes.includes(this.config.fechaFin)) return 'Corte cerrado';
    if (this.config.fechaFin > this.hoyLocal()) return 'Aplica el fin o espera esa fecha';
    return 'Guardar corte de caja';
  }

  cargar(): void {
    this.api.caja().subscribe({
      next: (c) => {
        this.caja = c;
        this.ultimoCorte = c.fechaUltimoCorte || (c.fechaInicio ? this.sumarDias(c.fechaInicio, -1) : '');
        const hoy = this.hoyLocal();
        // Ninguna fecha en caja puede ser futura: si el fin quedó planeado
        // por encima de hoy, se muestra en hoy. Si el periodo aún no arranca
        // (inicio mañana, recién cortado), se conserva su fin.
        const inicioFuturo = !!c.fechaInicio && c.fechaInicio > hoy;
        const fechaFin = c.fechaFin && c.fechaFin > hoy && !inicioFuturo ? hoy : c.fechaFin || hoy;
        this.config = {
          fechaInicio: c.fechaInicio ?? '',
          fechaFin,
          fondoInicial: c.fondoInicial,
        };
        this.asegurarFechaMovValida();
        this.syncPaginadores(!this.detalleCorte);
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo cargar caja'),
    });
  }

  /** Solo fija el tope del periodo (sin cerrar corte). */
  guardarFechasPeriodo(): void {
    if (!this.puedeGuardarFechas) return;
    this.error = '';
    this.ok = '';
    this.guardandoFechas = true;
    this.api
      .actualizarCajaConfig({
        fechaInicio: this.config.fechaInicio || undefined,
        fechaFin: this.config.fechaFin || undefined,
        fondoInicial: this.config.fondoInicial,
      })
      .subscribe({
        next: () => {
          this.guardandoFechas = false;
          const dias = this.textoDiasPeriodo(this.config.fechaInicio, this.config.fechaFin);
          this.ok = `Periodo de ${dias} (${this.config.fechaInicio} → ${this.config.fechaFin}).`;
          this.cargar();
        },
        error: (e) => {
          this.guardandoFechas = false;
          this.error = e.error?.error || 'No se pudieron guardar las fechas';
        },
      });
  }

  async guardarConfig(): Promise<void> {
    if (!this.puedeGuardarPeriodo || !this.caja) return;
    this.error = '';
    this.ok = '';
    const hoy = this.hoyLocal();
    if (this.config.fechaFin && this.config.fechaFin > hoy) {
      this.error = 'Para cortar, la fecha fin debe ser hoy o anterior. Usa «Aplicar fechas» si solo quieres planearla.';
      return;
    }

    const corte = this.config.fechaFin;
    const inicioNuevo = this.sumarDias(corte, 1);
    const contado = this.totalCalculadora;
    const esperado = Number(this.caja.totalCaja) || 0;
    const dif = Math.round((contado - esperado) * 100) / 100;
    let difTxt = 'sin contado en calculadora';
    if (contado > 0) {
      if (Math.abs(dif) < 0.005) difTxt = 'cuadró';
      else if (dif < 0) difTxt = `faltaron $${Math.abs(dif).toFixed(2)}`;
      else difTxt = `sobraron $${dif.toFixed(2)}`;
    }

    const fondoNuevo = this.fondoSiguiente;
    const aApartar = this.paraApartarEstimado;
    const resumen =
      `¿Guardar y cerrar el periodo hasta ${formatFechaDmY(corte)}?\n\n` +
      `Vendido: $${Number(this.caja.totalVendidoProductos).toFixed(2)}\n` +
      `Ingresos: $${Number(this.caja.totalIngresos).toFixed(2)}\n` +
      `Retiros: $${Number(this.caja.totalRetiros).toFixed(2)}\n` +
      `Total caja: $${esperado.toFixed(2)}\n` +
      `Contado: $${contado.toFixed(2)} (${difTxt})\n` +
      `Dejas en caja: $${fondoNuevo.toFixed(2)}\n` +
      `A apartar: $${aApartar.toFixed(2)}\n\n` +
      `El periodo nuevo empieza el ${formatFechaDmY(inicioNuevo)} con fondo $${fondoNuevo.toFixed(2)}.`;

    const ok = await this.confirmDlg.ask(resumen, {
      titulo: 'Guardar corte de caja',
      confirmarTexto: 'Guardar',
    });
    if (!ok) return;

    if (contado <= 0) {
      const seguir = await this.confirmDlg.ask(
        'La calculadora está en $0. ¿Guardar el periodo sin contado? (no se sabrá si faltó o sobró)',
        { titulo: 'Sin contado', confirmarTexto: 'Guardar igual' }
      );
      if (!seguir) return;
    }

    this.guardandoPeriodo = true;
    this.api
      .marcarCorte({
        fechaCorte: corte,
        fondoInicial: fondoNuevo,
        fondoPeriodo: Number(this.caja.fondoInicial),
        totalCalculadora: contado > 0 ? contado : undefined,
      })
      .subscribe({
        next: () => {
          this.ok =
            `Periodo cerrado el ${formatFechaDmY(corte)}: retiros, ingresos, total caja y ${difTxt} quedaron guardados. ` +
            `Dejas $${fondoNuevo.toFixed(2)} en caja; a apartar $${aApartar.toFixed(2)}. ` +
            `Nuevo periodo desde ${formatFechaDmY(inicioNuevo)}.`;
          this.denominaciones.forEach((x) => (x.cantidad = null));
          this.drafts.clear(CajaComponent.DRAFT_CALC);
          this.fondoQueDejas = 200;
          this.guardandoPeriodo = false;
          this.limpiarCorteSeleccionado();
          this.cargar();
        },
        error: (e) => {
          this.guardandoPeriodo = false;
          this.error = e.error?.error || 'Error al guardar el periodo';
        },
      });
  }

  editar(m: MovimientoCaja): void {
    this.error = '';
    this.ok = '';
    this.editandoMovId = m.id;
    this.mov = {
      fecha: m.fecha,
      tipo: m.tipo,
      monto: Number(m.monto),
      motivo: m.motivo || '',
    };
    document.getElementById('nuevo-mov')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  cancelarEditarMov(): void {
    this.editandoMovId = null;
    this.mov = {
      fecha: this.hoyLocal(),
      tipo: 'RETIRO',
      monto: null,
      motivo: '',
    };
    this.error = '';
  }

  guardarMovimiento(): void {
    this.error = '';
    this.ok = '';
    const monto = Number(this.mov.monto);
    if (!Number.isFinite(monto) || monto <= 0) {
      this.error = 'Indica el monto del movimiento';
      return;
    }
    const hoy = this.hoyLocal();
    if (!this.mov.fecha || this.mov.fecha > hoy) {
      this.error = 'La fecha no puede ser posterior a hoy';
      this.mov.fecha = hoy;
      return;
    }
    const min = this.fechaMinMov;
    if (min && this.mov.fecha < min) {
      this.error = `La fecha debe ser desde ${formatFechaDmY(min)} (día siguiente al último corte)`;
      this.mov.fecha = min;
      return;
    }
    const body = {
      fecha: this.mov.fecha,
      tipo: this.mov.tipo,
      monto,
      motivo: this.mov.motivo || null,
    };
    const editando = this.editandoMovId != null;
    const req = editando
      ? this.api.actualizarMovimientoCaja(this.editandoMovId!, body)
      : this.api.crearMovimientoCaja(body);
    req.subscribe({
      next: () => {
        const tipo = this.mov.tipo;
        this.ok = editando
          ? 'Movimiento actualizado.'
          : tipo === 'RETIRO_TRANSFERENCIA'
            ? 'Retiro del banco guardado e ingresado en caja.'
            : tipo === 'TRANSFERENCIA'
              ? 'Movimiento guardado. Revisa la sección de banco / transferencias.'
              : 'Movimiento guardado.';
        this.editandoMovId = null;
        this.mov.monto = null;
        this.mov.motivo = '';
        this.asegurarFechaMovValida();
        this.limpiarCorteSeleccionado();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'Error al guardar movimiento'),
    });
  }

  async eliminar(id: number): Promise<void> {
    const ok = await this.confirmDlg.ask('¿Eliminar movimiento?', { confirmarTexto: 'Eliminar' });
    if (!ok) return;
    this.api.eliminarMovimientoCaja(id).subscribe({ next: () => this.cargar() });
  }
}
