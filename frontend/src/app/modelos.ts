export type TipoVenta =
  | 'LITROS'
  | 'PIEZA'
  | 'MUESTRA'
  | 'CASA'
  | 'PESOS'
  | 'MAYOREO'
  | 'RECARGA'
  | 'PAGO_DE_SERVICIOS';

/** Cómo se captura la venta en UI (menudeo usa vendePor del producto). */
export type ModoVenta = 'MENUDEO' | 'MAYOREO' | 'MUESTRA' | 'PESOS' | 'CASA';

export type UnidadVenta = 'LITROS' | 'PIEZA';

/** Etiqueta de precio unitario según vendePor (o 'L' / 'pza' / label). */
export function etiquetaPrecioUnidad(vendePor?: UnidadVenta | string | null): string {
  const u = (vendePor || '').toString().trim().toUpperCase();
  if (
    u === 'PIEZA' ||
    u === 'PZA' ||
    u === 'PZ' ||
    u.startsWith('PIEZ')
  ) {
    return 'Precio / Pieza';
  }
  return 'Precio / Litro';
}

/** Usa vendePor, label o lista Armar (escobas = pieza). */
export function etiquetaPrecioDeProducto(
  p?: { vendePor?: string | null; vendePorLabel?: string | null; usaBaston?: boolean; esBaston?: boolean } | null
): string {
  if (!p) return 'Precio / Litro';
  if (p.usaBaston && !p.esBaston) return 'Precio / Pieza';
  if (p.vendePorLabel && /piez/i.test(p.vendePorLabel)) return 'Precio / Pieza';
  return etiquetaPrecioUnidad(p.vendePor);
}

/** Proveedor / área de surtido. Independiente de litros vs pieza. */
export type DepartamentoProducto = 'LIMPIEZA' | 'JARCERIA';

export function inferirDepartamento(
  vendePor?: UnidadVenta,
  nombre?: string,
  depto?: DepartamentoProducto | string | null
): DepartamentoProducto {
  if (depto === 'JARCERIA' || depto === 'LIMPIEZA') return depto;
  const n = (nombre || '').toLowerCase();
  if (n.includes('cloro') || n.includes('pastilla') || n.includes('tableta')) return 'LIMPIEZA';
  return vendePor === 'PIEZA' ? 'JARCERIA' : 'LIMPIEZA';
}

export type TipoMovimientoCaja =
  | 'RETIRO'
  | 'INGRESO'
  | 'RETIRO_TRANSFERENCIA'
  | 'TRANSFERENCIA';

export type CategoriaApartado = string;

export interface ApartadoRubro {
  id: number;
  codigo: string;
  nombre: string;
  activo: boolean;
  orden: number;
  liquidaCorte: boolean;
}

export type TipoMovimientoApartado = 'INGRESO' | 'GASTO';

export interface Venta {
  id: number;
  fecha: string;
  productoId: number | null;
  productoNombre: string | null;
  tipoVenta: TipoVenta;
  tipoVentaLabel: string;
  cantidad: number;
  total: number;
  pagoTarjeta?: boolean;
  /** Folio de ticket del día; null en ventas antiguas sin folio. */
  folio?: number | null;
  /** True si la venta vino de entregar un pedido a domicilio. */
  domicilio?: boolean;
  /** Producto con bastón vendido solo como cabeza (sin bastón). */
  soloCabeza?: boolean;
}

export interface Entrada {
  id: number;
  fecha: string;
  productoId: number;
  productoNombre: string;
  cantidad: number;
  precioProveedor: number | null;
  total: number | null;
  /** Precio de la última compra previa de ese producto. */
  precioCompraAnterior: number | null;
  precioMayor: boolean;
  precioMenor: boolean;
  pedidoId: number | null;
  aplicadaAPedido: boolean;
}

export interface InventarioItem {
  id: number;
  nombre: string;
  precioVentaHoy: number;
  precioMayoreo5: number;
  precioMayoreo10: number;
  precioCompra: number;
  precioMinimoSugerido: number;
  precioMaximoSugerido: number;
  cantidadInicial: number;
  stockActual: number;
  utilizadoEnCasa: number;
  utilizadoEnCasaMonto: number;
  porcentajeGanancia: number;
  precioVentaBajoMinimo: boolean;
  /** Menudeo exactamente en el mínimo sugerido (advertencia). */
  precioVentaEnMinimo?: boolean;
  vendePor: UnidadVenta;
  vendePorLabel: string;
  departamento?: DepartamentoProducto;
  departamentoLabel?: string;
  esBaston?: boolean;
  usaBaston?: boolean;
  bastonesPorUnidad?: number;
  bastonProductoId?: number | null;
  pendienteArmar?: number;
  stockArmado?: number;
  /** Costo solo de la cabeza (sin bastón). */
  precioCompraCabeza?: number;
  /** Min/máx sugeridos si se vende solo la cabeza. */
  precioMinimoCabeza?: number;
  precioMaximoCabeza?: number;
}

export interface ArmadoResultado {
  productoId: number;
  productoNombre: string;
  cantidadArmada: number;
  bastonesUsados: number;
  bastonProductoId: number;
  bastonNombre: string;
  pendienteArmarRestante: number;
  precioCompraActualizado: number;
}

export interface AjusteInventario {
  id: number;
  fecha: string;
  productoId: number;
  productoNombre: string;
  cantidad: number;
  motivo: string;
}

export interface Promocion {
  id: number;
  nombre: string;
  fechaInicio: string;
  fechaFin: string;
  productos: { productoId: number; productoNombre: string; precio: number }[];
}

export interface PrecioHistorico {
  id: number;
  productoId: number;
  productoNombre: string;
  fechaVigencia: string;
  precio: number;
}

export interface MovimientoCaja {
  id: number;
  fecha: string;
  tipo: TipoMovimientoCaja;
  monto: number;
  motivo: string | null;
}

export interface CajaResumen {
  fechaInicio: string | null;
  fechaFin: string | null;
  fondoInicial: number;
  totalVendidoProductos: number;
  totalRecargas: number;
  totalPagoServicios: number;
  totalRetiros: number;
  totalIngresos: number;
  totalRetirosTransferencia: number;
  totalTransferencias: number;
  totalApartadosProductos: number;
  totalApartadosServicios: number;
  totalCaja: number;
  /** Saldo en banco global. */
  totalTransferenciasNetas: number;
  totalNegocio: number;
  /** Fechas de corte registradas en BD. */
  fechasCorte: string[];
  fechaUltimoCorte: string | null;
  /** Sobrante del último corte a repartir (contado − fondo). */
  paraApartarUltimoCorte: number;
  /** Ya registrado en apartados tras ese corte. */
  yaApartadoDesdeUltimoCorte: number;
  /** Lo que aún falta por apartar del último corte. */
  disponibleParaApartar: number;
  retiros: MovimientoCaja[];
  ingresos: MovimientoCaja[];
  /** Histórico global de retiros del banco. */
  retirosTransferencia: MovimientoCaja[];
  /** Histórico global de transferencias a banco. */
  transferencias: MovimientoCaja[];
  /** Ventas cobradas con tarjeta (suman al banco). */
  totalVendidoTarjeta?: number;
}

/** Tarjeta/cuenta para que clientes depositen. */
export interface CuentaDeposito {
  id: number;
  alias: string;
  banco: string | null;
  tipo: 'TARJETA' | 'CUENTA' | 'CLABE' | 'OTRO' | string;
  numero: string;
  titular: string | null;
  nota: string | null;
  orden: number;
  activo: boolean;
}

export interface CortePeriodo {
  fechaCorte: string;
  periodoDesde: string;
  periodoHasta: string;
  fondoInicial: number;
  totalVendidoProductos: number;
  totalRecargas: number;
  totalPagoServicios: number;
  totalIngresos: number;
  totalRetiros: number;
  totalTransferencias: number;
  totalRetirosTransferencia: number;
  totalApartadosProductos: number;
  totalApartadosServicios: number;
  totalCaja: number;
  totalTransferenciasNetas: number;
  totalNegocio: number;
  totalCalculadora: number | null;
  diferencia: number | null;
  /** Contado − fondo que queda. */
  paraApartar: number | null;
  retiros: MovimientoCaja[];
  ingresos: MovimientoCaja[];
  retirosTransferencia: MovimientoCaja[];
  transferencias: MovimientoCaja[];
}

export interface Apartado {
  id: number;
  fecha: string;
  categoria: CategoriaApartado;
  ingreso: number;
  tipo: TipoMovimientoApartado;
  motivo: string | null;
}

export interface ApartadosResumen {
  rubros: ApartadoRubro[];
  /** Saldos actuales (ingresos − gastos) por código. */
  totales: Record<string, number>;
  ingresos: Record<string, number>;
  gastos: Record<string, number>;
  movimientos: Apartado[];
}

export interface ProduccionInsumo {
  productoInsumoId: number;
  productoInsumoNombre: string;
  cantidad: number;
}

export interface Produccion {
  id: number;
  fecha: string;
  productoResultadoId: number;
  productoResultadoNombre: string;
  cantidadResultado: number;
  productoInsumoId: number;
  productoInsumoNombre: string;
  cantidadInsumo: number;
  insumos?: ProduccionInsumo[];
}

export interface RecetaInsumo {
  productoInsumoId: number;
  productoInsumoNombre: string;
  cantidad: number;
}

export interface RecetaSugerida {
  productoResultadoId: number;
  productoResultadoNombre: string;
  productoInsumoId: number | null;
  productoInsumoNombre: string | null;
  encontrada: boolean;
  cantidadProducto?: number | null;
  cantidadAgua?: number | null;
  cantidadInsumo?: number | null;
  ratioInsumo?: number | null;
  insumos?: RecetaInsumo[];
}

/** Fórmula de preparación asociada a un producto. */
export interface Receta {
  id: number;
  productoResultadoId: number;
  productoResultadoNombre: string;
  productoInsumoId: number;
  productoInsumoNombre: string;
  cantidadProducto: number;
  cantidadAgua: number;
  cantidadInsumo: number;
  insumos?: RecetaInsumo[];
}

export interface MargenConfig {
  margenMin: number;
  margenMax: number;
  margenMayoreo5: number | null;
  margenMayoreo10: number | null;
  porcentajeMin: number;
  porcentajeMax: number;
  porcentajeMayoreo5: number | null;
  porcentajeMayoreo10: number | null;
}

export interface TraspasoLinea {
  id?: number;
  productoId: number;
  productoNombre: string;
  cantidad: number;
  precioCompra: number;
  total: number;
}

export interface Traspaso {
  id: number;
  fecha: string;
  personaId: number | null;
  persona: string | null;
  nota: string | null;
  total: number;
  lineas: TraspasoLinea[];
}

export interface TraspasoAbono {
  id: number;
  fecha: string;
  monto: number;
  personaId: number | null;
  persona: string | null;
  nota: string | null;
  pagoTarjeta?: boolean;
}

export interface Persona {
  id: number;
  nombre: string;
}

export interface TraspasoSaldoPersona {
  personaId: number;
  persona: string;
  totalTraspasado: number;
  totalAbonado: number;
  saldo: number;
  estado: 'DEBE' | 'AL_CORRIENTE' | 'A_FAVOR' | string;
}

export interface TraspasosResumen {
  totalTraspasado: number;
  totalAbonado: number;
  saldoPendiente: number;
  personas: Persona[];
  saldosPorPersona: TraspasoSaldoPersona[];
  traspasos: Traspaso[];
  abonos: TraspasoAbono[];
}

export interface InversionItem {
  id: number;
  tipo: 'PRODUCTO' | 'INFRAESTRUCTURA' | string;
  concepto: string;
  cantidad: number | null;
  precioUnidad: number | null;
  monto: number;
}

export interface InversionResumen {
  /** Mercancía del arranque (ítems PRODUCTO). */
  totalProductosIniciales: number;
  totalInfraestructura: number;
  /** Productos iniciales + infraestructura = lo que hay que recuperar. */
  inversionInicial: number;
  totalStockAlta: number;
  totalEntradas: number;
  /** Compras posteriores con lo ganado (no suma al “faltante inicial”). */
  totalReinversion: number;
  totalVentas: number;
  retornoSobreInicial: number;
  inversionInicialRecuperada: boolean;
  faltantePorRecuperarInicial: number;
  gananciaSobreInicial: number;
  /** Costo de compra de lo vendido. */
  costoMercanciaVendida: number;
  /** Ventas − costo. */
  gananciaBruta: number;
  /** % sobre ventas. */
  margenPorcentaje: number;
  /** Stock actual × precio de compra. */
  inventarioActualCosto?: number;
  /** Efectivo de caja + banco. */
  dineroDisponible?: number;
  /** Deuda a admin (préstamos). */
  deudaPrestamosAdmin?: number;
  /** Saldo pendiente con proveedores. */
  deudaProveedores?: number;
  /** Adelanto al proveedor aún no usado en pedidos. */
  adelantoProveedor?: number;
  /** Estimado para traspasar el negocio. */
  valorNegocioTraspaso?: number;
  items: InversionItem[];
}

export interface PedidoLinea {
  productoId: number;
  productoNombre: string;
  vendePor: UnidadVenta;
  vendePorLabel: string;
  stockActual: number;
  /** Salida real en el periodo observado. */
  consumoObservado: number;
  /** Ritmo proyectado a los días de cobertura (p. ej. mes). */
  consumoBase: number;
  consumoConColchon: number;
  /** Faltante de pedidos abiertos anteriores. */
  faltanteAnterior: number;
  sugerido: number;
  /** Tamaño típico de compra (L o pza). */
  loteCompra?: number;
  departamento?: DepartamentoProducto;
}

export interface InsumoAlerta {
  productoInsumoId: number;
  productoInsumoNombre: string;
  productoResultadoId: number;
  productoResultadoNombre: string;
  stockInsumo: number;
  stockResultado: number;
  sugeridoPedir: number;
  motivo: string;
}

export interface PedidoSugerido {
  desde: string;
  hasta: string;
  diasObservados: number;
  diasCobertura: number;
  porcentajeExtra: number;
  lineas: PedidoLinea[];
  alertasInsumos: InsumoAlerta[];
}

export interface PedidoItemRegistrado {
  id: number;
  productoId: number;
  productoNombre: string;
  vendePor: UnidadVenta;
  vendePorLabel: string;
  cantidadPedida: number;
  cantidadRecibida: number;
  cantidadFaltante: number;
  /** Precio de compra actual en catálogo (prefill al recibir). */
  precioCompra: number | null;
}

export interface PedidoAbono {
  id: number;
  pedidoId: number;
  fecha: string;
  monto: number;
  nota: string | null;
  /** Pagado con dinero del admin → el negocio se lo debe. */
  conDineroPropio?: boolean;
  /** Apartado del que se descontó (PRODUCTOS, SALARIOS…); null si fue mi dinero. */
  categoriaApartado?: string | null;
  /** Cubierto con adelanto al proveedor. */
  desdeAdelanto?: boolean;
}

export interface AdelantoProveedor {
  id: number;
  fecha: string;
  monto: number;
  nota: string | null;
  conDineroPropio?: boolean;
  categoriaApartado?: string | null;
}

export interface AdelantoProveedorResumen {
  saldoDisponible: number;
  totalAdelantado: number;
  totalAplicado: number;
  movimientos: AdelantoProveedor[];
}

export interface PrestamoAdminMov {
  id: number;
  fecha: string;
  monto: number;
  tipo: 'PRESTAMO' | 'DEVOLUCION';
  nota: string | null;
  pedidoId: number | null;
  pedidoAbonoId: number | null;
  categoria?: string | null;
}

export interface PrestamoAdminResumen {
  saldo: number;
  totalPrestamos: number;
  totalDevoluciones: number;
  movimientos: PrestamoAdminMov[];
}

export interface PedidoRegistrado {
  id: number;
  /** Contador visible 1, 2, 3… (no el id de BD). */
  numero?: number | null;
  fecha: string;
  estado: 'ABIERTO' | 'PARCIAL' | 'CERRADO';
  periodoDesde: string | null;
  periodoHasta: string | null;
  diasCobertura: number | null;
  porcentajeExtra: number | null;
  nota: string | null;
  fechaLimitePago: string | null;
  totalProveedor: number;
  totalPagado: number;
  saldoProveedor: number;
  totalItems: number;
  itemsConFalta: number;
  /** Ya hay mercancía/entradas; no se cancela, se elimina (stock queda). */
  tieneEntradas?: boolean;
  items: PedidoItemRegistrado[];
  abonos: PedidoAbono[];
}

export type EstadoPedidoDomicilio = 'PENDIENTE' | 'ENTREGADA' | 'CANCELADA';

export interface PedidoDomicilioItem {
  id: number;
  productoId: number | null;
  productoNombre: string | null;
  tipoVenta: TipoVenta;
  tipoVentaLabel: string;
  cantidad: number;
  total: number;
  pagoTarjeta: boolean;
}

export interface PedidoDomicilio {
  id: number;
  fecha: string;
  estado: EstadoPedidoDomicilio;
  cliente: string | null;
  telefono: string | null;
  nota: string | null;
  fechaEntrega: string | null;
  total: number;
  items: PedidoDomicilioItem[];
}

/** Galería Amorcas (publicidad editable). */
export interface PublicidadGaleriaItem {
  id: string;
  titulo: string;
  descripcion: string;
  src: string;
  textoShare: string;
  eliminable: boolean;
}

/** Categoría editable de publicidad (productos N:N). */
export interface PublicidadCategoria {
  id: string;
  nombre: string;
  departamento: DepartamentoProducto;
  /** IDs de productos del inventario; un producto puede estar en varias categorías. */
  productoIds: number[];
  slogan?: string | null;
  imagenSrc?: string | null;
  imagenCustom: boolean;
  orden: number;
}

export const MODOS_VENTA: { value: ModoVenta; label: string }[] = [
  { value: 'MENUDEO', label: 'Menudeo' },
  { value: 'PESOS', label: 'Pesos' },
  { value: 'CASA', label: 'Casa' },
  { value: 'MAYOREO', label: 'Mayoreo' },
  { value: 'MUESTRA', label: 'Muestra' },
];

/** @deprecated Usar MODOS_VENTA; se mantiene por compatibilidad. */
export const TIPOS_VENTA: { value: TipoVenta; label: string }[] = [
  { value: 'LITROS', label: 'Litros' },
  { value: 'PIEZA', label: 'Pieza' },
  { value: 'MAYOREO', label: 'Mayoreo' },
  { value: 'MUESTRA', label: 'Muestra' },
  { value: 'PESOS', label: 'Pesos' },
];
