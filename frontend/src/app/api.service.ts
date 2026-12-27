import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AjusteInventario,
  Apartado,
  ApartadoRubro,
  ApartadosResumen,
  ArmadoResultado,
  CajaResumen,
  CuentaDeposito,
  CortePeriodo,
  Entrada,
  InventarioItem,
  InversionItem,
  InversionResumen,
  MargenConfig,
  MovimientoCaja,
  Persona,
  PrecioHistorico,
  Promocion,
  Produccion,
  Receta,
  RecetaSugerida,
  PedidoSugerido,
  PedidoRegistrado,
  PedidoDomicilio,
  PrestamoAdminResumen,
  AdelantoProveedorResumen,
  Traspaso,
  TraspasoAbono,
  TraspasosResumen,
  Venta,
  PublicidadGaleriaItem,
  PublicidadCategoria,
} from './modelos';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly base = '/api';

  constructor(private http: HttpClient) {}

  ventas(desde?: string, hasta?: string): Observable<Venta[]> {
    let params = new HttpParams();
    if (desde) params = params.set('desde', desde);
    if (hasta) params = params.set('hasta', hasta);
    return this.http.get<Venta[]>(`${this.base}/ventas`, { params });
  }

  usoCasa(): Observable<Venta[]> {
    return this.http.get<Venta[]>(`${this.base}/casa`);
  }

  crearVenta(body: unknown): Observable<Venta> {
    return this.http.post<Venta>(`${this.base}/ventas`, body);
  }

  crearVentasLote(body: { fecha: string; lineas: unknown[] }): Observable<Venta[]> {
    return this.http.post<Venta[]>(`${this.base}/ventas/lote`, body);
  }

  actualizarVenta(id: number, body: unknown): Observable<Venta> {
    return this.http.put<Venta>(`${this.base}/ventas/${id}`, body);
  }

  eliminarVenta(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/ventas/${id}`);
  }

  ventasPorFolio(folio: number, fecha?: string): Observable<Venta[]> {
    let params = new HttpParams();
    if (fecha) params = params.set('fecha', fecha);
    return this.http.get<Venta[]>(`${this.base}/ventas/folio/${folio}`, { params });
  }

  entradas(): Observable<Entrada[]> {
    return this.http.get<Entrada[]>(`${this.base}/entradas`);
  }

  crearEntrada(body: unknown): Observable<Entrada> {
    return this.http.post<Entrada>(`${this.base}/entradas`, body);
  }

  crearEntradasLote(body: unknown): Observable<Entrada[]> {
    return this.http.post<Entrada[]>(`${this.base}/entradas/lote`, body);
  }

  actualizarEntrada(id: number, body: unknown): Observable<Entrada> {
    return this.http.put<Entrada>(`${this.base}/entradas/${id}`, body);
  }

  eliminarEntrada(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/entradas/${id}`);
  }

  producciones(): Observable<Produccion[]> {
    return this.http.get<Produccion[]>(`${this.base}/producciones`);
  }

  recetaProduccion(productoResultadoId: number): Observable<RecetaSugerida> {
    return this.http.get<RecetaSugerida>(`${this.base}/producciones/receta/${productoResultadoId}`);
  }

  crearProduccion(body: unknown): Observable<Produccion> {
    return this.http.post<Produccion>(`${this.base}/producciones`, body);
  }

  actualizarProduccion(id: number, body: unknown): Observable<Produccion> {
    return this.http.put<Produccion>(`${this.base}/producciones/${id}`, body);
  }

  eliminarProduccion(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/producciones/${id}`);
  }

  inventario(): Observable<InventarioItem[]> {
    return this.http.get<InventarioItem[]>(`${this.base}/inventario`);
  }

  crearProducto(body: unknown): Observable<InventarioItem> {
    return this.http.post<InventarioItem>(`${this.base}/inventario`, body);
  }

  actualizarProducto(id: number, body: unknown): Observable<InventarioItem> {
    return this.http.put<InventarioItem>(`${this.base}/inventario/${id}`, body);
  }

  eliminarProducto(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/inventario/${id}`);
  }

  armarProducto(body: { productoId: number; cantidad: number }): Observable<ArmadoResultado> {
    return this.http.post<ArmadoResultado>(`${this.base}/armar`, body);
  }

  ajustesInventario(): Observable<AjusteInventario[]> {
    return this.http.get<AjusteInventario[]>(`${this.base}/ajustes-inventario`);
  }

  crearAjusteInventario(body: unknown): Observable<AjusteInventario> {
    return this.http.post<AjusteInventario>(`${this.base}/ajustes-inventario`, body);
  }

  actualizarAjusteInventario(id: number, body: unknown): Observable<AjusteInventario> {
    return this.http.put<AjusteInventario>(`${this.base}/ajustes-inventario/${id}`, body);
  }

  eliminarAjusteInventario(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/ajustes-inventario/${id}`);
  }

  margenes(): Observable<MargenConfig> {
    return this.http.get<MargenConfig>(`${this.base}/margenes`);
  }

  actualizarMargenes(body: {
    porcentajeMin: number;
    porcentajeMax: number;
    porcentajeMayoreo5: number | null;
    porcentajeMayoreo10: number | null;
  }): Observable<MargenConfig> {
    return this.http.put<MargenConfig>(`${this.base}/margenes`, body);
  }

  aplicarPreciosDesdeMargenes(): Observable<MargenConfig> {
    return this.http.post<MargenConfig>(`${this.base}/margenes/aplicar-precios`, {});
  }

  recetas(): Observable<Receta[]> {
    return this.http.get<Receta[]>(`${this.base}/recetas`);
  }

  crearReceta(body: unknown): Observable<Receta> {
    return this.http.post<Receta>(`${this.base}/recetas`, body);
  }

  actualizarReceta(id: number, body: unknown): Observable<Receta> {
    return this.http.put<Receta>(`${this.base}/recetas/${id}`, body);
  }

  eliminarReceta(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/recetas/${id}`);
  }

  traspasos(): Observable<TraspasosResumen> {
    return this.http.get<TraspasosResumen>(`${this.base}/traspasos`);
  }

  personas(): Observable<Persona[]> {
    return this.http.get<Persona[]>(`${this.base}/personas`);
  }

  crearPersona(nombre: string): Observable<Persona> {
    return this.http.post<Persona>(`${this.base}/personas`, { nombre });
  }

  crearTraspaso(body: unknown): Observable<Traspaso> {
    return this.http.post<Traspaso>(`${this.base}/traspasos`, body);
  }

  actualizarTraspaso(id: number, body: unknown): Observable<Traspaso> {
    return this.http.put<Traspaso>(`${this.base}/traspasos/${id}`, body);
  }

  eliminarTraspaso(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/traspasos/${id}`);
  }

  crearAbonoTraspaso(body: unknown): Observable<TraspasoAbono> {
    return this.http.post<TraspasoAbono>(`${this.base}/traspasos/abonos`, body);
  }

  actualizarAbonoTraspaso(id: number, body: unknown): Observable<TraspasoAbono> {
    return this.http.put<TraspasoAbono>(`${this.base}/traspasos/abonos/${id}`, body);
  }

  eliminarAbonoTraspaso(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/traspasos/abonos/${id}`);
  }

  precios(): Observable<PrecioHistorico[]> {
    return this.http.get<PrecioHistorico[]>(`${this.base}/precios`);
  }

  crearPrecio(body: unknown): Observable<PrecioHistorico> {
    return this.http.post<PrecioHistorico>(`${this.base}/precios`, body);
  }

  eliminarPrecio(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/precios/${id}`);
  }

  promociones(): Observable<Promocion[]> {
    return this.http.get<Promocion[]>(`${this.base}/promociones`);
  }

  crearPromocion(body: unknown): Observable<Promocion> {
    return this.http.post<Promocion>(`${this.base}/promociones`, body);
  }

  actualizarPromocion(id: number, body: unknown): Observable<Promocion> {
    return this.http.put<Promocion>(`${this.base}/promociones/${id}`, body);
  }

  eliminarPromocion(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/promociones/${id}`);
  }

  caja(): Observable<CajaResumen> {
    return this.http.get<CajaResumen>(`${this.base}/caja`);
  }

  actualizarCajaConfig(body: unknown): Observable<unknown> {
    return this.http.put(`${this.base}/caja/config`, body);
  }

  marcarCorte(body: {
    fechaCorte: string;
    fondoInicial?: number;
    totalCalculadora?: number;
    fondoPeriodo?: number;
  }): Observable<unknown> {
    return this.http.post(`${this.base}/caja/cortes`, body);
  }

  detalleCorte(fecha: string): Observable<CortePeriodo> {
    return this.http.get<CortePeriodo>(`${this.base}/caja/cortes/${fecha}`);
  }

  crearMovimientoCaja(body: unknown): Observable<MovimientoCaja> {
    return this.http.post<MovimientoCaja>(`${this.base}/caja/movimientos`, body);
  }

  actualizarMovimientoCaja(id: number, body: unknown): Observable<MovimientoCaja> {
    return this.http.put<MovimientoCaja>(`${this.base}/caja/movimientos/${id}`, body);
  }

  eliminarMovimientoCaja(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/caja/movimientos/${id}`);
  }

  cuentasDeposito(soloActivas = false): Observable<CuentaDeposito[]> {
    let params = new HttpParams();
    if (soloActivas) params = params.set('soloActivas', 'true');
    return this.http.get<CuentaDeposito[]>(`${this.base}/cuentas-deposito`, { params });
  }

  crearCuentaDeposito(body: unknown): Observable<CuentaDeposito> {
    return this.http.post<CuentaDeposito>(`${this.base}/cuentas-deposito`, body);
  }

  actualizarCuentaDeposito(id: number, body: unknown): Observable<CuentaDeposito> {
    return this.http.put<CuentaDeposito>(`${this.base}/cuentas-deposito/${id}`, body);
  }

  eliminarCuentaDeposito(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/cuentas-deposito/${id}`);
  }

  apartados(): Observable<ApartadosResumen> {
    return this.http.get<ApartadosResumen>(`${this.base}/apartados`);
  }

  crearApartado(body: unknown): Observable<Apartado> {
    return this.http.post<Apartado>(`${this.base}/apartados`, body);
  }

  crearApartadosLote(body: {
    fecha: string;
    lineas: Array<{
      categoria: string;
      ingreso: number;
      tipo: string;
      motivo?: string | null;
    }>;
  }): Observable<Apartado[]> {
    return this.http.post<Apartado[]>(`${this.base}/apartados/lote`, body);
  }

  eliminarApartado(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/apartados/${id}`);
  }

  actualizarApartado(id: number, body: unknown): Observable<Apartado> {
    return this.http.put<Apartado>(`${this.base}/apartados/${id}`, body);
  }

  crearApartadoRubro(nombre: string, liquidaCorte = true): Observable<ApartadoRubro> {
    return this.http.post<ApartadoRubro>(`${this.base}/apartados/rubros`, { nombre, liquidaCorte });
  }

  renombrarApartadoRubro(id: number, nombre: string, liquidaCorte: boolean): Observable<ApartadoRubro> {
    return this.http.put<ApartadoRubro>(`${this.base}/apartados/rubros/${id}`, { nombre, liquidaCorte });
  }

  eliminarApartadoRubro(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/apartados/rubros/${id}`);
  }

  inversion(): Observable<InversionResumen> {
    return this.http.get<InversionResumen>(`${this.base}/inversion`);
  }

  pedidoSugerido(opts?: {
    desde?: string;
    hasta?: string;
    diasCobertura?: number;
    porcentajeExtra?: number;
  }): Observable<PedidoSugerido> {
    let params = new HttpParams();
    if (opts?.desde) params = params.set('desde', opts.desde);
    if (opts?.hasta) params = params.set('hasta', opts.hasta);
    if (opts?.diasCobertura != null && opts.diasCobertura !== undefined) {
      params = params.set('diasCobertura', String(opts.diasCobertura));
    }
    if (opts?.porcentajeExtra != null && opts.porcentajeExtra !== undefined) {
      params = params.set('porcentajeExtra', String(opts.porcentajeExtra));
    }
    return this.http.get<PedidoSugerido>(`${this.base}/pedido-sugerido`, { params });
  }

  pedidos(): Observable<PedidoRegistrado[]> {
    return this.http.get<PedidoRegistrado[]>(`${this.base}/pedidos`);
  }

  pedidosAbiertos(): Observable<PedidoRegistrado[]> {
    return this.http.get<PedidoRegistrado[]>(`${this.base}/pedidos/abiertos`);
  }

  crearPedido(body: unknown): Observable<PedidoRegistrado> {
    return this.http.post<PedidoRegistrado>(`${this.base}/pedidos`, body);
  }

  cerrarPedido(id: number): Observable<PedidoRegistrado> {
    return this.http.post<PedidoRegistrado>(`${this.base}/pedidos/${id}/cerrar`, {});
  }

  registrarRecepcionPedido(
    id: number,
    body: {
      lineas: { itemId: number; cantidadRecibida: number; precioProveedor?: number | null }[];
      pagadoAhora?: number | null;
      fechaLimitePago?: string | null;
    }
  ): Observable<PedidoRegistrado> {
    return this.http.post<PedidoRegistrado>(`${this.base}/pedidos/${id}/recepcion`, body);
  }

  actualizarCreditoPedido(id: number, fechaLimitePago: string | null): Observable<PedidoRegistrado> {
    return this.http.put<PedidoRegistrado>(`${this.base}/pedidos/${id}/credito`, { fechaLimitePago });
  }

  agregarItemPedido(id: number, productoId: number, cantidad: number): Observable<PedidoRegistrado> {
    return this.http.post<PedidoRegistrado>(`${this.base}/pedidos/${id}/items`, { productoId, cantidad });
  }

  actualizarItemPedido(id: number, itemId: number, productoId: number, cantidad: number): Observable<PedidoRegistrado> {
    return this.http.put<PedidoRegistrado>(`${this.base}/pedidos/${id}/items/${itemId}`, { productoId, cantidad });
  }

  eliminarItemPedido(id: number, itemId: number): Observable<PedidoRegistrado> {
    return this.http.delete<PedidoRegistrado>(`${this.base}/pedidos/${id}/items/${itemId}`);
  }

  crearAbonoPedido(
    id: number,
    body: {
      fecha: string;
      monto: number;
      nota?: string | null;
      fechaLimitePago?: string | null;
      conDineroPropio?: boolean;
      montoDineroPropio?: number | null;
      /** Reparto: N apartados y/o { categoria: 'MI_DINERO', monto }. */
      partes?: { categoria: string; monto: number }[];
    }
  ): Observable<PedidoRegistrado> {
    return this.http.post<PedidoRegistrado>(`${this.base}/pedidos/${id}/abonos`, body);
  }

  actualizarAbonoPedido(
    abonoId: number,
    body: { fecha: string; monto: number; nota?: string | null; conDineroPropio?: boolean }
  ): Observable<PedidoRegistrado> {
    return this.http.put<PedidoRegistrado>(`${this.base}/pedidos/abonos/${abonoId}`, body);
  }

  prestamosAdmin(): Observable<PrestamoAdminResumen> {
    return this.http.get<PrestamoAdminResumen>(`${this.base}/prestamos-admin`);
  }

  registrarPrestamoAdmin(body: {
    fecha: string;
    monto: number;
    tipo: 'PRESTAMO' | 'DEVOLUCION';
    nota?: string | null;
    categoria?: string | null;
  }): Observable<PrestamoAdminResumen> {
    return this.http.post<PrestamoAdminResumen>(`${this.base}/prestamos-admin`, body);
  }

  eliminarPrestamoAdmin(id: number): Observable<PrestamoAdminResumen> {
    return this.http.delete<PrestamoAdminResumen>(`${this.base}/prestamos-admin/${id}`);
  }

  adelantosProveedor(): Observable<AdelantoProveedorResumen> {
    return this.http.get<AdelantoProveedorResumen>(`${this.base}/adelantos-proveedor`);
  }

  registrarAdelantoProveedor(body: {
    fecha: string;
    monto: number;
    nota?: string | null;
    conDineroPropio?: boolean;
    categoria?: string | null;
    partes?: { categoria: string; monto: number }[];
  }): Observable<AdelantoProveedorResumen> {
    return this.http.post<AdelantoProveedorResumen>(`${this.base}/adelantos-proveedor`, body);
  }

  actualizarAdelantoProveedor(
    id: number,
    body: {
      fecha: string;
      monto: number;
      nota?: string | null;
      conDineroPropio?: boolean;
      categoria?: string | null;
    }
  ): Observable<AdelantoProveedorResumen> {
    return this.http.put<AdelantoProveedorResumen>(`${this.base}/adelantos-proveedor/${id}`, body);
  }

  eliminarAdelantoProveedor(id: number): Observable<AdelantoProveedorResumen> {
    return this.http.delete<AdelantoProveedorResumen>(`${this.base}/adelantos-proveedor/${id}`);
  }

  aplicarAdelantoPedido(
    id: number,
    body?: { fecha?: string | null; monto?: number | null }
  ): Observable<PedidoRegistrado> {
    return this.http.post<PedidoRegistrado>(`${this.base}/pedidos/${id}/aplicar-adelanto`, body || {});
  }

  eliminarAbonoPedido(abonoId: number): Observable<PedidoRegistrado> {
    return this.http.delete<PedidoRegistrado>(`${this.base}/pedidos/abonos/${abonoId}`);
  }

  eliminarPedido(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/pedidos/${id}`);
  }

  cancelarPedido(id: number): Observable<void> {
    return this.http.post<void>(`${this.base}/pedidos/${id}/cancelar`, {});
  }

  crearInversion(body: unknown): Observable<InversionItem> {
    return this.http.post<InversionItem>(`${this.base}/inversion`, body);
  }

  actualizarInversion(id: number, body: unknown): Observable<InversionItem> {
    return this.http.put<InversionItem>(`${this.base}/inversion/${id}`, body);
  }

  eliminarInversion(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/inversion/${id}`);
  }

  domicilios(): Observable<PedidoDomicilio[]> {
    return this.http.get<PedidoDomicilio[]>(`${this.base}/domicilios`);
  }

  domiciliosPendientes(): Observable<PedidoDomicilio[]> {
    return this.http.get<PedidoDomicilio[]>(`${this.base}/domicilios/pendientes`);
  }

  domicilio(id: number): Observable<PedidoDomicilio> {
    return this.http.get<PedidoDomicilio>(`${this.base}/domicilios/${id}`);
  }

  crearDomicilio(body: unknown): Observable<PedidoDomicilio> {
    return this.http.post<PedidoDomicilio>(`${this.base}/domicilios`, body);
  }

  actualizarDomicilio(id: number, body: unknown): Observable<PedidoDomicilio> {
    return this.http.put<PedidoDomicilio>(`${this.base}/domicilios/${id}`, body);
  }

  entregarDomicilio(
    id: number,
    body?: { fecha?: string; pagoTarjeta?: boolean }
  ): Observable<PedidoDomicilio> {
    return this.http.post<PedidoDomicilio>(`${this.base}/domicilios/${id}/entregar`, body || {});
  }

  cancelarDomicilio(id: number): Observable<PedidoDomicilio> {
    return this.http.post<PedidoDomicilio>(`${this.base}/domicilios/${id}/cancelar`, {});
  }

  eliminarDomicilio(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/domicilios/${id}`);
  }

  publicidadGaleria(): Observable<PublicidadGaleriaItem[]> {
    return this.http.get<PublicidadGaleriaItem[]>(`${this.base}/publicidad/galeria`);
  }

  subirPublicidadGaleria(
    file: File,
    titulo?: string,
    descripcion?: string
  ): Observable<PublicidadGaleriaItem> {
    const fd = new FormData();
    fd.append('file', file);
    if (titulo?.trim()) fd.append('titulo', titulo.trim());
    if (descripcion?.trim()) fd.append('descripcion', descripcion.trim());
    return this.http.post<PublicidadGaleriaItem>(`${this.base}/publicidad/galeria`, fd);
  }

  eliminarPublicidadGaleria(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/publicidad/galeria/${encodeURIComponent(id)}`);
  }

  publicidadCategorias(): Observable<PublicidadCategoria[]> {
    return this.http.get<PublicidadCategoria[]>(`${this.base}/publicidad/categorias`);
  }

  crearPublicidadCategoria(body: {
    nombre: string;
    departamento: string;
    productoIds: number[];
    slogan?: string | null;
    imagenEstatica?: string | null;
    orden?: number;
  }): Observable<PublicidadCategoria> {
    return this.http.post<PublicidadCategoria>(`${this.base}/publicidad/categorias`, body);
  }

  actualizarPublicidadCategoria(
    id: string,
    body: {
      nombre: string;
      departamento: string;
      productoIds: number[];
      slogan?: string | null;
      imagenEstatica?: string | null;
      orden?: number;
    }
  ): Observable<PublicidadCategoria> {
    return this.http.put<PublicidadCategoria>(
      `${this.base}/publicidad/categorias/${encodeURIComponent(id)}`,
      body
    );
  }

  eliminarPublicidadCategoria(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/publicidad/categorias/${encodeURIComponent(id)}`);
  }

  subirImagenCategoria(id: string, file: File): Observable<PublicidadCategoria> {
    const fd = new FormData();
    fd.append('file', file);
    return this.http.post<PublicidadCategoria>(
      `${this.base}/publicidad/categorias/${encodeURIComponent(id)}/imagen`,
      fd
    );
  }

  quitarImagenCategoria(id: string): Observable<PublicidadCategoria> {
    return this.http.delete<PublicidadCategoria>(
      `${this.base}/publicidad/categorias/${encodeURIComponent(id)}/imagen`
    );
  }
}
