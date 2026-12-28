import { CapturaDraftService } from '../../captura-draft.service';
import { DineroDirective } from '../../dinero.directive';
import { ChangeDetectorRef, Component, ElementRef, HostListener, OnInit, QueryList, ViewChildren, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../api.service';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import {
  Apartado,
  ApartadoRubro,
  ApartadosResumen,
  CajaResumen,
  TipoMovimientoApartado,
} from '../../modelos';
import { FechaDmYPipe } from '../../fecha-dmy.pipe';
import { FechaDiaComponent } from '../../fecha-dia.component';
import { PaginacionEstado } from '../../paginacion.util';
import { PaginadorComponent } from '../../paginador.component';
import { ClearableDirective } from '../../clearable.directive';
import { formatDineroModelo, parseDinero } from '../../dinero.util';
import { enfocarInput, inputsVisiblesDe, navegarCampos, programarEnfoque } from '../../captura-focus.util';

/** Línea de gasto: partes sumadas (+) + monto en captura. */
interface GastoForm {
  key: number;
  categoria: string;
  /** Montos ya confirmados con el botón +. */
  partes: number[];
  /** Monto que se está escribiendo (entra al total aunque no pulse +). */
  montoActual: number | null;
  motivo: string;
}

@Component({
  selector: 'app-apartados',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    FechaDmYPipe,
    FechaDiaComponent,
    PaginadorComponent,
    ClearableDirective,
    DineroDirective, PageAlertsComponent,
  ],
  templateUrl: './apartados.component.html',
  styleUrl: './apartados.component.scss',
})
export class ApartadosComponent implements OnInit {
  private readonly drafts = inject(CapturaDraftService);
  @ViewChildren('montoApartar') montoApartarInputs!: QueryList<ElementRef<HTMLInputElement>>;
  @ViewChildren('gastoCampo') gastoCampos!: QueryList<ElementRef<HTMLInputElement>>;

  data: ApartadosResumen | null = null;
  caja: CajaResumen | null = null;
  private pagMovs = new Map<string, PaginacionEstado<Apartado>>();
  error = '';
  ok = '';

  formIngreso = {
    fecha: this.hoyLocal(),
  };

  /** Fecha común para el lote de gastos. */
  fechaGasto = this.hoyLocal();

  private nextGastoKey = 1;
  gastos: GastoForm[] = [];

  /** Montos a repartir por código de rubro (liquida corte). */
  montos: Record<string, number | null> = {};

  nuevoRubroNombre = '';
  /** true = depende de caja; false = independiente (no consume disponible). */
  nuevoRubroLiquidaCaja = true;
  editandoRubroId: number | null = null;
  editandoRubroNombre = '';
  editandoRubroLiquidaCaja = true;
  adminRubrosAbierto = false;
  registrosAbierto = true;
  bloqueRegistrosAbierto: Record<string, boolean> = { INGRESO: false, GASTO: false };
  /** Apartados visibles a la vez en cada bloque: 1 en movil, 3 en pantallas mayores. */
  get colsPorPagina(): number {
    return window.matchMedia('(max-width: 767px)').matches ? 1 : 3;
  }
  /** Pagina de columnas visible por bloque de registros. */
  private paginaCols: Record<string, number> = { INGRESO: 0, GASTO: 0 };
  editandoId: number | null = null;
  errorEdit = '';
  guardandoEdit = false;
  formEdit = {
    fecha: '',
    categoria: '',
    ingreso: null as number | null,
    motivo: '',
    tipo: 'INGRESO' as TipoMovimientoApartado,
  };

  readonly bloquesRegistros: { titulo: string; tipo: TipoMovimientoApartado }[] = [
    { titulo: 'Ganancias', tipo: 'INGRESO' },
    { titulo: 'Gastos', tipo: 'GASTO' },
  ];

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService,
    private cdr: ChangeDetectorRef
  ) {}

  /** Conserva lo capturado al cambiar de menú. */
  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'apartados',
      this,
      ['formIngreso', 'fechaGasto', 'gastos', 'montos', 'formInd', 'nuevoRubroNombre', 'nuevoRubroLiquidaCaja', 'editandoRubroId', 'editandoRubroNombre', 'editandoRubroLiquidaCaja', 'adminRubrosAbierto', 'editandoId', 'formEdit'],
      this.guardandoEdit
    );
  }

  ngOnInit(): void {
    this.drafts.restaurarCampos('apartados', this);
    this.nextGastoKey = Math.max(0, ...this.gastos.map((g) => g.key)) + 1;
    this.cargar();
  }

  get rubros(): ApartadoRubro[] {
    return this.data?.rubros ?? [];
  }

  /** Rubros que reciben dinero de caja / liquidan corte. */
  get rubrosApartar(): ApartadoRubro[] {
    return this.rubros.filter((r) => r.liquidaCorte);
  }

  /** Rubros fuera de caja: no consumen disponible ni se restan en Caja. */
  get rubrosIndependientes(): ApartadoRubro[] {
    return this.rubros.filter((r) => !r.liquidaCorte);
  }

  /** Códigos de rubros fuera de caja. */
  private get codigosIndependientes(): Set<string> {
    return new Set(this.rubrosIndependientes.map((r) => r.codigo));
  }

  /** Ingresos registrados en apartados fuera de caja (para corregir). */
  get movimientosIndependientes(): Apartado[] {
    const codigos = this.codigosIndependientes;
    return (this.data?.movimientos ?? [])
      .filter((a) => a.tipo === 'INGRESO' && codigos.has(a.categoria))
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
  }

  get totalIndependientes(): number {
    return (
      Math.round(
        this.movimientosIndependientes.reduce((s, a) => s + (Number(a.ingreso) || 0), 0) * 100
      ) / 100
    );
  }

  /** Ingreso fuera de caja (p. ej. luz compartida: llega cada N días). */
  formInd = {
    fecha: this.hoyLocal(),
    categoria: '',
    monto: null as number | null,
    motivo: '',
  };

  private pagInd = new PaginacionEstado<Apartado>();

  hoyLocal(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  cargar(): void {
    forkJoin({
      apartados: this.api.apartados(),
      caja: this.api.caja(),
    }).subscribe({
      next: ({ apartados, caja }) => {
        this.data = apartados;
        this.caja = caja;
        this.syncMontosKeys();
        if (!this.rubrosIndependientes.some((r) => r.codigo === this.formInd.categoria)) {
          this.formInd.categoria = this.rubrosIndependientes[0]?.codigo ?? '';
        }
        if (!this.gastos.length) {
          this.gastos = [this.nuevaGasto()];
        } else {
          const def = this.rubros[0]?.codigo ?? 'PRODUCTOS';
          for (const g of this.gastos) {
            if (!this.rubros.some((r) => r.codigo === g.categoria)) {
              g.categoria = def;
            }
          }
        }
        this.syncPaginadores(true);
        this.pagInd.setItems(this.movimientosIndependientes, true);
      },
      error: (e) => (this.error = e.error?.error || 'No se pudieron cargar apartados'),
    });
  }

  pagMovInd(): PaginacionEstado<Apartado> {
    return this.pagInd;
  }

  nombreRubro(codigo: string): string {
    return this.rubros.find((r) => r.codigo === codigo)?.nombre ?? codigo;
  }

  esIndependiente(codigo: string): boolean {
    return this.codigosIndependientes.has(codigo);
  }

  /** Al editar un ingreso fuera de caja, solo permite cambiar entre esos rubros. */
  rubrosParaEdicion(): ApartadoRubro[] {
    if (this.formEdit.tipo === 'INGRESO' && this.esIndependiente(this.formEdit.categoria)) {
      return this.rubrosIndependientes;
    }
    return this.rubros;
  }

  private syncMontosKeys(): void {
    const next: Record<string, number | null> = {};
    for (const r of this.rubrosApartar) {
      next[r.codigo] = this.montos[r.codigo] ?? null;
    }
    this.montos = next;
  }

  get delCorteParaApartar(): number {
    const v = Number(this.caja?.paraApartarUltimoCorte);
    if (Number.isFinite(v)) return v;
    return Math.round((this.yaApartadoDelCorte + this.disponibleCaja) * 100) / 100;
  }

  get yaApartadoDelCorte(): number {
    const v = Number(this.caja?.yaApartadoDesdeUltimoCorte);
    if (Number.isFinite(v)) return v;
    return 0;
  }

  get disponibleCaja(): number {
    const v = Number(this.caja?.disponibleParaApartar);
    if (Number.isFinite(v)) return v;
    return 0;
  }

  saldo(cat: string): number {
    return Number(this.data?.totales?.[cat] ?? 0);
  }

  totalColumna(cat: string, tipo: TipoMovimientoApartado): number {
    if (tipo === 'INGRESO') {
      const v = Number(this.data?.ingresos?.[cat]);
      if (Number.isFinite(v)) return v;
    } else {
      const v = Number(this.data?.gastos?.[cat]);
      if (Number.isFinite(v)) return v;
    }
    return this.movimientosDe(cat, tipo).reduce((s, a) => s + (Number(a.ingreso) || 0), 0);
  }

  totalBloque(tipo: TipoMovimientoApartado): number {
    return (
      Math.round(this.rubros.reduce((s, c) => s + this.totalColumna(c.codigo, tipo), 0) * 100) / 100
    );
  }

  alturaBarra(tipo: TipoMovimientoApartado, cat: string): number {
    const v = this.totalColumna(cat, tipo);
    if (v <= 0) return 0;
    const max = Math.max(...this.rubros.map((c) => this.totalColumna(c.codigo, tipo)), 0);
    if (max <= 0) return 0;
    return Math.max(4, Math.round((v / max) * 100));
  }

  get totalSubapartados(): number {
    return Math.round(this.rubrosApartar.reduce((s, r) => s + this.saldo(r.codigo), 0) * 100) / 100;
  }

  movimientosDe(cat: string, tipo: TipoMovimientoApartado): Apartado[] {
    return (this.data?.movimientos ?? [])
      .filter((a) => a.categoria === cat && a.tipo === tipo)
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
  }

  private pagKey(cat: string, tipo: TipoMovimientoApartado): string {
    return `${tipo}-${cat}`;
  }

  private syncPaginadores(reset = false): void {
    for (const bloque of this.bloquesRegistros) {
      for (const cat of this.rubros) {
        const key = this.pagKey(cat.codigo, bloque.tipo);
        if (!this.pagMovs.has(key)) {
          this.pagMovs.set(key, new PaginacionEstado<Apartado>());
        }
        this.pagMovs.get(key)!.setItems(this.movimientosDe(cat.codigo, bloque.tipo), reset);
      }
    }
  }

  pagMov(cat: string, tipo: TipoMovimientoApartado): PaginacionEstado<Apartado> {
    const key = this.pagKey(cat, tipo);
    if (!this.pagMovs.has(key)) {
      const pag = new PaginacionEstado<Apartado>();
      pag.setItems(this.movimientosDe(cat, tipo));
      this.pagMovs.set(key, pag);
    }
    return this.pagMovs.get(key)!;
  }

  montoDe(codigo: string): number {
    return Math.max(0, Number(this.montos[codigo]) || 0);
  }

  get totalApartar(): number {
    return (
      Math.round(this.rubrosApartar.reduce((s, r) => s + this.montoDe(r.codigo), 0) * 100) / 100
    );
  }

  get restanteApartar(): number {
    return Math.round(Math.max(0, this.disponibleCaja - this.totalApartar) * 100) / 100;
  }

  get cabeEnCaja(): boolean {
    return this.totalApartar <= this.disponibleCaja + 0.001;
  }

  get puedeRegistrarReparto(): boolean {
    return this.totalApartar > 0 && this.cabeEnCaja;
  }

  onMontoInput(codigo: string, ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const raw = el.value;
    if (raw === '' || raw == null || raw === '$') {
      this.montos[codigo] = null;
      return;
    }
    const limpio = parseDinero(raw);
    if (limpio == null) {
      return;
    }
    if (limpio < 0) {
      this.montos[codigo] = null;
      el.value = '';
      return;
    }
    const otros = this.rubrosApartar
      .filter((r) => r.codigo !== codigo)
      .reduce((s, r) => s + this.montoDe(r.codigo), 0);
    const maxCampo = Math.round(Math.max(0, this.disponibleCaja - otros) * 100) / 100;
    const valor = Math.round(Math.min(limpio, maxCampo) * 100) / 100;
    this.montos[codigo] = valor;
    // Solo fuerza el valor si se tocó el tope de disponible (no al tipear decimales).
    if (valor < limpio) {
      el.value = formatDineroModelo(valor);
    }
    this.cdr.detectChanges();
  }

  onApartarNav(ev: KeyboardEvent): void {
    navegarCampos(ev, inputsVisiblesDe(this.montoApartarInputs));
  }

  onGastoNav(ev: KeyboardEvent): void {
    navegarCampos(ev, inputsVisiblesDe(this.gastoCampos), {
      alFinalEnter: () => {
        this.agregarGasto();
        programarEnfoque(() => {
          const next = inputsVisiblesDe(this.gastoCampos);
          const montos = next.filter((_, i) => i % 2 === 0);
          enfocarInput(montos[montos.length - 1] ?? null);
        });
      },
    });
  }

  guardarGastos(): void {
    this.error = '';
    this.ok = '';
    const fecha = this.fechaGasto || this.hoyLocal();
    if (fecha > this.hoyLocal()) {
      this.error = 'La fecha del gasto no puede ser posterior a hoy';
      this.fechaGasto = this.hoyLocal();
      return;
    }

    const incompletas = this.gastos.filter((g) => {
      const monto = this.totalMontoGasto(g);
      const tieneMonto = monto > 0;
      const tieneMotivo = !!g.motivo?.trim();
      return (tieneMonto && !tieneMotivo) || (!tieneMonto && tieneMotivo);
    });
    if (incompletas.length) {
      this.error = 'Completa monto y motivo en cada gasto usado (o déjalo vacío)';
      return;
    }

    const lineas = this.gastos.filter((g) => this.totalMontoGasto(g) > 0 && !!g.motivo?.trim());
    if (!lineas.length) {
      this.error = 'Indica al menos un gasto';
      return;
    }

    const uso: Record<string, number> = {};
    for (const g of lineas) {
      uso[g.categoria] = (uso[g.categoria] || 0) + this.totalMontoGasto(g);
    }
    for (const [cat, pedRaw] of Object.entries(uso)) {
      const ped = Math.round(pedRaw * 100) / 100;
      if (ped <= 0) continue;
      const disponible = this.saldo(cat);
      if (ped > disponible + 0.001) {
        const nombre = this.rubros.find((r) => r.codigo === cat)?.nombre ?? cat;
        this.error = `En ${nombre} solo hay $${disponible.toFixed(2)}; intentas gastar $${ped.toFixed(2)}`;
        return;
      }
    }

    this.api
      .crearApartadosLote({
        fecha,
        lineas: lineas.map((g) => ({
          categoria: g.categoria,
          ingreso: this.totalMontoGasto(g),
          tipo: 'GASTO',
          motivo: g.motivo.trim(),
        })),
      })
      .subscribe({
        next: () => {
          const total = Math.round(lineas.reduce((s, g) => s + this.totalMontoGasto(g), 0) * 100) / 100;
          this.ok = `Se registraron ${lineas.length} gasto(s) por $${total.toFixed(2)}`;
          this.gastos = [this.nuevaGasto()];
          this.cargar();
        },
        error: (e) => (this.error = e.error?.error || 'Error al guardar gastos'),
      });
  }

  nuevaGasto(): GastoForm {
    return {
      key: this.nextGastoKey++,
      categoria: this.rubros[0]?.codigo ?? 'PRODUCTOS',
      partes: [],
      montoActual: null,
      motivo: '',
    };
  }

  /** Suma partes confirmadas + lo que hay en el input. */
  totalMontoGasto(g: GastoForm): number {
    const sumPartes = g.partes.reduce((s, p) => s + p, 0);
    const actual = Number(g.montoActual);
    const extra = Number.isFinite(actual) && actual > 0 ? actual : 0;
    return Math.round((sumPartes + extra) * 100) / 100;
  }

  detallePartes(g: GastoForm): string {
    const bits = g.partes.map((p) => p.toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 }));
    const actual = Number(g.montoActual);
    if (Number.isFinite(actual) && actual > 0) {
      bits.push(actual.toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 }));
    }
    return bits.join(' + ');
  }

  /** Confirma el monto del input como parte y deja el campo listo para otro. */
  sumarMontoGasto(g: GastoForm): void {
    const n = Number(g.montoActual);
    if (!Number.isFinite(n) || n <= 0) return;
    g.partes = [...g.partes, Math.round(n * 100) / 100];
    g.montoActual = null;
  }

  quitarUltimaParte(g: GastoForm): void {
    if (!g.partes.length) return;
    g.partes = g.partes.slice(0, -1);
  }

  agregarGasto(): void {
    this.gastos.push(this.nuevaGasto());
  }

  quitarGasto(index: number): void {
    if (this.gastos.length <= 1) {
      this.gastos = [this.nuevaGasto()];
      return;
    }
    this.gastos.splice(index, 1);
  }

  get totalGastosForm(): number {
    return Math.round(this.gastos.reduce((s, g) => s + this.totalMontoGasto(g), 0) * 100) / 100;
  }

  registrarReparto(): void {
    this.error = '';
    this.ok = '';
    const total = this.totalApartar;

    if (total <= 0) {
      this.error = 'Indica al menos un monto a apartar';
      return;
    }
    if (total > this.disponibleCaja + 0.001) {
      this.error = `No puedes apartar $${total.toFixed(2)}: en caja solo hay $${this.disponibleCaja.toFixed(2)}`;
      return;
    }

    const fecha = this.formIngreso.fecha || this.hoyLocal();
    if (fecha > this.hoyLocal()) {
      this.error = 'La fecha de apartar no puede ser posterior a hoy';
      this.formIngreso.fecha = this.hoyLocal();
      return;
    }
    const lineas = this.rubrosApartar
      .filter((r) => this.montoDe(r.codigo) > 0)
      .map((r) => ({
        categoria: r.codigo,
        ingreso: this.montoDe(r.codigo),
        tipo: 'INGRESO' as const,
        motivo: null as string | null,
      }));

    this.api.crearApartadosLote({ fecha, lineas }).subscribe({
      next: () => {
        this.ok = `Se apartaron $${total.toFixed(2)} de la caja`;
        this.montos = {};
        this.syncMontosKeys();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'Error al registrar el reparto'),
    });
  }

  guardarIngresoIndependiente(): void {
    this.error = '';
    this.ok = '';
    if (!this.formInd.categoria) {
      this.error = 'Elige el apartado independiente';
      return;
    }
    const monto = Number(this.formInd.monto);
    if (!Number.isFinite(monto) || monto <= 0) {
      this.error = 'Indica el monto del ingreso';
      return;
    }
    const fecha = this.formInd.fecha || this.hoyLocal();
    if (fecha > this.hoyLocal()) {
      this.error = 'La fecha no puede ser posterior a hoy';
      this.formInd.fecha = this.hoyLocal();
      return;
    }
    const motivo = this.formInd.motivo.trim() || null;
    const nombre = this.rubrosIndependientes.find((r) => r.codigo === this.formInd.categoria)?.nombre;
    this.api
      .crearApartadosLote({
        fecha,
        lineas: [{ categoria: this.formInd.categoria, ingreso: monto, tipo: 'INGRESO', motivo }],
      })
      .subscribe({
        next: () => {
          this.ok = `Se registró $${monto.toFixed(2)} en ${nombre ?? 'el apartado'}`;
          this.formInd.monto = null;
          this.formInd.motivo = '';
          this.cargar();
        },
        error: (e) => (this.error = e.error?.error || 'Error al registrar el ingreso'),
      });
  }

  crearRubro(): void {
    this.error = '';
    this.ok = '';
    const nombre = this.nuevoRubroNombre.trim();
    if (!nombre) {
      this.error = 'Escribe el nombre del nuevo apartado';
      return;
    }
    const liquida = this.nuevoRubroLiquidaCaja;
    this.api.crearApartadoRubro(nombre, liquida).subscribe({
      next: () => {
        this.ok = liquida
          ? `Apartado «${nombre}» creado (de caja)`
          : `Apartado «${nombre}» creado con ingresos fuera de caja`;
        this.nuevoRubroNombre = '';
        this.nuevoRubroLiquidaCaja = true;
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo crear el apartado'),
    });
  }

  toggleAdminRubros(): void {
    this.adminRubrosAbierto = !this.adminRubrosAbierto;
    if (!this.adminRubrosAbierto) {
      this.cancelarEditarRubro();
    }
  }

  /** Total de paginas de columnas segun los apartados existentes. */
  get totalPaginasCols(): number {
    return Math.max(1, Math.ceil(this.rubros.length / this.colsPorPagina));
  }

  /** Pagina de columnas actual del bloque, acotada si se borraron apartados. */
  paginaColsDe(tipo: string): number {
    return Math.min(this.paginaCols[tipo] ?? 0, this.totalPaginasCols - 1);
  }

  /** Apartados que se muestran en el bloque. */
  rubrosVisibles(tipo: string): ApartadoRubro[] {
    const inicio = this.paginaColsDe(tipo) * this.colsPorPagina;
    return this.rubros.slice(inicio, inicio + this.colsPorPagina);
  }

  /** Avanza (1) o retrocede (-1) a los siguientes apartados del bloque. */
  moverCols(tipo: string, paso: number): void {
    const destino = this.paginaColsDe(tipo) + paso;
    this.paginaCols[tipo] = Math.max(0, Math.min(destino, this.totalPaginasCols - 1));
  }

  toggleRegistros(): void {
    this.registrosAbierto = !this.registrosAbierto;
  }

  bloqueAbierto(tipo: string): boolean {
    return this.bloqueRegistrosAbierto[tipo] !== false;
  }

  toggleBloqueRegistros(tipo: string): void {
    this.bloqueRegistrosAbierto[tipo] = !this.bloqueAbierto(tipo);
  }

  empezarEditarRubro(r: ApartadoRubro): void {
    this.editandoRubroId = r.id;
    this.editandoRubroNombre = r.nombre;
    this.editandoRubroLiquidaCaja = !!r.liquidaCorte;
  }

  cancelarEditarRubro(): void {
    this.editandoRubroId = null;
    this.editandoRubroNombre = '';
    this.editandoRubroLiquidaCaja = true;
  }

  guardarNombreRubro(r: ApartadoRubro): void {
    this.error = '';
    this.ok = '';
    const nombre = this.editandoRubroNombre.trim();
    if (!nombre) {
      this.error = 'El nombre no puede quedar vacío';
      return;
    }
    this.api.renombrarApartadoRubro(r.id, nombre, this.editandoRubroLiquidaCaja).subscribe({
      next: () => {
        const modo = this.editandoRubroLiquidaCaja ? 'de caja' : 'fuera de caja';
        this.ok = `Apartado renombrado a «${nombre}» (${modo})`;
        this.cancelarEditarRubro();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo renombrar'),
    });
  }

  async eliminarRubro(r: ApartadoRubro): Promise<void> {
    this.error = '';
    this.ok = '';
    if (this.rubros.length <= 1) {
      this.error = 'Debe quedar al menos un apartado';
      return;
    }
    const ok = await this.confirmDlg.ask(`¿Borrar el apartado «${r.nombre}»?`, {
      confirmarTexto: 'Borrar',
    });
    if (!ok) return;
    this.api.eliminarApartadoRubro(r.id).subscribe({
      next: () => {
        this.ok = `Apartado «${r.nombre}» borrado`;
        if (this.editandoRubroId === r.id) this.cancelarEditarRubro();
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo borrar el apartado'),
    });
  }

  async eliminar(id: number): Promise<void> {
    const ok = await this.confirmDlg.ask('¿Eliminar este registro?', { confirmarTexto: 'Eliminar' });
    if (!ok) return;
    if (this.editandoId === id) this.cancelarEdicion();
    this.api.eliminarApartado(id).subscribe({
      next: () => {
        this.ok = 'Registro eliminado';
        this.cargar();
      },
      error: (e) => (this.error = e.error?.error || 'No se pudo eliminar'),
    });
  }

  editar(a: Apartado): void {
    this.error = '';
    this.errorEdit = '';
    this.editandoId = a.id;
    this.formEdit = {
      fecha: a.fecha,
      categoria: a.categoria,
      ingreso: Number(a.ingreso),
      motivo: a.motivo || '',
      tipo: a.tipo,
    };
  }

  cancelarEdicion(): void {
    this.editandoId = null;
    this.errorEdit = '';
    this.guardandoEdit = false;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.editandoId != null) {
      this.cancelarEdicion();
      return;
    }
    if (this.editandoRubroId != null) {
      this.cancelarEditarRubro();
    }
  }

  guardarEdicion(): void {
    if (this.editandoId == null) return;
    this.errorEdit = '';
    const fecha = this.formEdit.fecha || this.hoyLocal();
    if (fecha > this.hoyLocal()) {
      this.errorEdit = 'La fecha no puede ser posterior a hoy';
      return;
    }
    const monto = Number(this.formEdit.ingreso);
    if (!Number.isFinite(monto) || monto <= 0) {
      this.errorEdit = 'Indica un monto mayor a 0';
      return;
    }
    if (!this.formEdit.categoria) {
      this.errorEdit = 'Elige el apartado';
      return;
    }
    if (this.formEdit.tipo === 'GASTO' && !this.formEdit.motivo.trim()) {
      this.errorEdit = 'Indica el motivo del gasto';
      return;
    }
    this.guardandoEdit = true;
    this.api
      .actualizarApartado(this.editandoId, {
        fecha,
        categoria: this.formEdit.categoria,
        ingreso: monto,
        tipo: this.formEdit.tipo,
        motivo: this.formEdit.motivo.trim() || null,
      })
      .subscribe({
        next: () => {
          this.guardandoEdit = false;
          this.ok = 'Registro actualizado';
          this.cancelarEdicion();
          this.cargar();
        },
        error: (e) => {
          this.guardandoEdit = false;
          this.errorEdit = e.error?.error || 'No se pudo guardar el cambio';
        },
      });
  }
}
