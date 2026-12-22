package com.productoslimpieza.web;

import com.productoslimpieza.domain.TipoVenta;
import com.productoslimpieza.web.dto.*;
import com.productoslimpieza.service.*;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ApiController {

  private final VentaService ventaService;
  private final EntradaService entradaService;
  private final InventarioService inventarioService;
  private final PrecioHistoricoService precioHistoricoService;
  private final CajaService cajaService;
  private final ApartadoService apartadoService;
  private final ApartadoRubroService apartadoRubroService;
  private final InversionService inversionService;
  private final ProduccionService produccionService;
  private final MargenService margenService;
  private final RecetaService recetaService;
  private final TraspasoService traspasoService;
  private final PedidoService pedidoService;
  private final PedidoRegistroService pedidoRegistroService;
  private final AjusteInventarioService ajusteInventarioService;
  private final ArmadoService armadoService;
  private final PedidoDomicilioService pedidoDomicilioService;
  private final PublicidadGaleriaService publicidadGaleriaService;
  private final PublicidadMediaService publicidadMediaService;
  private final PublicidadCategoriaService publicidadCategoriaService;
  private final PrestamoAdminService prestamoAdminService;
  private final AdelantoProveedorService adelantoProveedorService;
  private final CuentaDepositoService cuentaDepositoService;

  public ApiController(
      VentaService ventaService,
      EntradaService entradaService,
      InventarioService inventarioService,
      PrecioHistoricoService precioHistoricoService,
      CajaService cajaService,
      ApartadoService apartadoService,
      ApartadoRubroService apartadoRubroService,
      InversionService inversionService,
      ProduccionService produccionService,
      MargenService margenService,
      RecetaService recetaService,
      TraspasoService traspasoService,
      PedidoService pedidoService,
      PedidoRegistroService pedidoRegistroService,
      AjusteInventarioService ajusteInventarioService,
      ArmadoService armadoService,
      PedidoDomicilioService pedidoDomicilioService,
      PublicidadGaleriaService publicidadGaleriaService,
      PublicidadMediaService publicidadMediaService,
      PublicidadCategoriaService publicidadCategoriaService,
      PrestamoAdminService prestamoAdminService,
      AdelantoProveedorService adelantoProveedorService,
      CuentaDepositoService cuentaDepositoService) {
    this.ventaService = ventaService;
    this.entradaService = entradaService;
    this.inventarioService = inventarioService;
    this.precioHistoricoService = precioHistoricoService;
    this.cajaService = cajaService;
    this.apartadoService = apartadoService;
    this.apartadoRubroService = apartadoRubroService;
    this.inversionService = inversionService;
    this.produccionService = produccionService;
    this.margenService = margenService;
    this.recetaService = recetaService;
    this.traspasoService = traspasoService;
    this.pedidoService = pedidoService;
    this.pedidoRegistroService = pedidoRegistroService;
    this.ajusteInventarioService = ajusteInventarioService;
    this.armadoService = armadoService;
    this.pedidoDomicilioService = pedidoDomicilioService;
    this.publicidadGaleriaService = publicidadGaleriaService;
    this.publicidadMediaService = publicidadMediaService;
    this.publicidadCategoriaService = publicidadCategoriaService;
    this.cuentaDepositoService = cuentaDepositoService;
    this.prestamoAdminService = prestamoAdminService;
    this.adelantoProveedorService = adelantoProveedorService;
  }

  @GetMapping("/ventas")
  public List<VentaDto> ventas(
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta) {
    return ventaService.listar(desde, hasta);
  }

  @GetMapping("/ventas/folio/{folio}")
  public List<VentaDto> ventasPorFolio(
      @PathVariable Long folio,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fecha) {
    return ventaService.listarPorFolio(folio, fecha);
  }

  @GetMapping("/casa")
  public List<VentaDto> usoCasa() {
    return ventaService.listarPorTipo(TipoVenta.CASA);
  }

  @PostMapping("/ventas")
  public VentaDto crearVenta(@Valid @RequestBody VentaRequest req) {
    return ventaService.crear(req);
  }

  @PostMapping("/ventas/lote")
  public List<VentaDto> crearVentasLote(@Valid @RequestBody VentasLoteRequest req) {
    return ventaService.crearLote(req);
  }

  @PutMapping("/ventas/{id}")
  public VentaDto actualizarVenta(@PathVariable Long id, @Valid @RequestBody VentaRequest req) {
    return ventaService.actualizar(id, req);
  }

  @DeleteMapping("/ventas/{id}")
  public void eliminarVenta(@PathVariable Long id) {
    ventaService.eliminar(id);
  }

  @GetMapping("/entradas")
  public List<EntradaDto> entradas() {
    return entradaService.listar();
  }

  @PostMapping("/entradas")
  public EntradaDto crearEntrada(@Valid @RequestBody EntradaRequest req) {
    return entradaService.crear(req);
  }

  @PostMapping("/entradas/lote")
  public List<EntradaDto> crearEntradasLote(@Valid @RequestBody EntradasLoteRequest req) {
    return entradaService.crearLote(req);
  }

  @PutMapping("/entradas/{id}")
  public EntradaDto actualizarEntrada(@PathVariable Long id, @Valid @RequestBody EntradaRequest req) {
    return entradaService.actualizar(id, req);
  }

  @DeleteMapping("/entradas/{id}")
  public void eliminarEntrada(@PathVariable Long id) {
    entradaService.eliminar(id);
  }

  @GetMapping("/producciones")
  public List<ProduccionDto> producciones() {
    return produccionService.listar();
  }

  @GetMapping("/producciones/receta/{productoResultadoId}")
  public RecetaSugeridaDto recetaProduccion(@PathVariable Long productoResultadoId) {
    return produccionService.sugerir(productoResultadoId);
  }

  @PostMapping("/producciones")
  public ProduccionDto crearProduccion(@Valid @RequestBody ProduccionRequest req) {
    return produccionService.crear(req);
  }

  @PutMapping("/producciones/{id}")
  public ProduccionDto actualizarProduccion(@PathVariable Long id, @Valid @RequestBody ProduccionRequest req) {
    return produccionService.actualizar(id, req);
  }

  @DeleteMapping("/producciones/{id}")
  public void eliminarProduccion(@PathVariable Long id) {
    produccionService.eliminar(id);
  }

  @GetMapping("/inventario")
  public List<InventarioDto> inventario() {
    return inventarioService.listar();
  }

  @PostMapping("/inventario")
  public InventarioDto crearProducto(@Valid @RequestBody ProductoRequest req) {
    return inventarioService.crear(req);
  }

  @PutMapping("/inventario/{id}")
  public InventarioDto actualizarProducto(@PathVariable Long id, @Valid @RequestBody ProductoRequest req) {
    return inventarioService.actualizar(id, req);
  }

  @DeleteMapping("/inventario/{id}")
  public void eliminarProducto(@PathVariable Long id) {
    inventarioService.eliminar(id);
  }

  @PostMapping("/armar")
  public ArmadoDto armar(@Valid @RequestBody ArmadoRequest req) {
    return armadoService.armar(req);
  }

  @GetMapping("/ajustes-inventario")
  public List<AjusteInventarioDto> ajustesInventario() {
    return ajusteInventarioService.listar();
  }

  @PostMapping("/ajustes-inventario")
  public AjusteInventarioDto crearAjusteInventario(@Valid @RequestBody AjusteInventarioRequest req) {
    return ajusteInventarioService.crear(req);
  }

  @PutMapping("/ajustes-inventario/{id}")
  public AjusteInventarioDto actualizarAjusteInventario(
      @PathVariable Long id, @Valid @RequestBody AjusteInventarioRequest req) {
    return ajusteInventarioService.actualizar(id, req);
  }

  @DeleteMapping("/ajustes-inventario/{id}")
  public void eliminarAjusteInventario(@PathVariable Long id) {
    ajusteInventarioService.eliminar(id);
  }

  @GetMapping("/margenes")
  public MargenConfigDto margenes() {
    return margenService.dto();
  }

  @PutMapping("/margenes")
  public MargenConfigDto actualizarMargenes(@Valid @RequestBody MargenConfigRequest req) {
    return margenService.actualizar(req);
  }

  @PostMapping("/margenes/aplicar-precios")
  public MargenConfigDto aplicarPreciosDesdeMargenes() {
    return margenService.aplicarPrecios();
  }

  @GetMapping("/recetas")
  public List<RecetaDto> recetas() {
    return recetaService.listar();
  }

  @PostMapping("/recetas")
  public RecetaDto crearReceta(@Valid @RequestBody RecetaRequest req) {
    return recetaService.crear(req);
  }

  @PutMapping("/recetas/{id}")
  public RecetaDto actualizarReceta(@PathVariable Long id, @Valid @RequestBody RecetaRequest req) {
    return recetaService.actualizar(id, req);
  }

  @DeleteMapping("/recetas/{id}")
  public void eliminarReceta(@PathVariable Long id) {
    recetaService.eliminar(id);
  }

  @GetMapping("/traspasos")
  public TraspasosResumenDto traspasos() {
    return traspasoService.resumen();
  }

  @GetMapping("/personas")
  public List<PersonaDto> personas() {
    return traspasoService.listarPersonas();
  }

  @PostMapping("/personas")
  public PersonaDto crearPersona(@Valid @RequestBody PersonaRequest req) {
    return traspasoService.crearPersona(req.nombre());
  }

  @PostMapping("/traspasos")
  public TraspasoDto crearTraspaso(@Valid @RequestBody TraspasoRequest req) {
    return traspasoService.crear(req);
  }

  @PutMapping("/traspasos/{id}")
  public TraspasoDto actualizarTraspaso(@PathVariable Long id, @Valid @RequestBody TraspasoRequest req) {
    return traspasoService.actualizar(id, req);
  }

  @DeleteMapping("/traspasos/{id}")
  public void eliminarTraspaso(@PathVariable Long id) {
    traspasoService.eliminar(id);
  }

  @PostMapping("/traspasos/abonos")
  public TraspasoAbonoDto crearAbonoTraspaso(@Valid @RequestBody TraspasoAbonoRequest req) {
    return traspasoService.crearAbono(req);
  }

  @PutMapping("/traspasos/abonos/{id}")
  public TraspasoAbonoDto actualizarAbonoTraspaso(
      @PathVariable Long id, @Valid @RequestBody TraspasoAbonoRequest req) {
    return traspasoService.actualizarAbono(id, req);
  }

  @DeleteMapping("/traspasos/abonos/{id}")
  public void eliminarAbonoTraspaso(@PathVariable Long id) {
    traspasoService.eliminarAbono(id);
  }

  @GetMapping("/precios")
  public List<PrecioHistoricoDto> precios() {
    return precioHistoricoService.listar();
  }

  @PostMapping("/precios")
  public PrecioHistoricoDto crearPrecio(@Valid @RequestBody PrecioHistoricoRequest req) {
    return precioHistoricoService.crear(req);
  }

  @DeleteMapping("/precios/{id}")
  public void eliminarPrecio(@PathVariable Long id) {
    precioHistoricoService.eliminar(id);
  }

  @GetMapping("/lista-precios")
  public List<InventarioDto> listaPrecios() {
    return inventarioService.listar();
  }

  @GetMapping("/caja")
  public CajaResumenDto caja() {
    return cajaService.resumen();
  }

  @PutMapping("/caja/config")
  public Object cajaConfig(@RequestBody CajaConfigRequest req) {
    return cajaService.actualizarConfig(req);
  }

  @PostMapping("/caja/cortes")
  public Object marcarCorte(@Valid @RequestBody MarcarCorteRequest req) {
    return cajaService.marcarCorte(req);
  }

  @GetMapping("/caja/cortes/{fecha}")
  public CortePeriodoDto detalleCorte(
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fecha) {
    return cajaService.detalleCorte(fecha);
  }

  @PostMapping("/caja/movimientos")
  public MovimientoCajaDto crearMovimiento(@Valid @RequestBody MovimientoCajaRequest req) {
    return cajaService.crearMovimiento(req);
  }

  @PutMapping("/caja/movimientos/{id}")
  public MovimientoCajaDto actualizarMovimiento(
      @PathVariable Long id, @Valid @RequestBody MovimientoCajaRequest req) {
    return cajaService.actualizarMovimiento(id, req);
  }

  @DeleteMapping("/caja/movimientos/{id}")
  public void eliminarMovimiento(@PathVariable Long id) {
    cajaService.eliminarMovimiento(id);
  }

  @GetMapping("/cuentas-deposito")
  public List<CuentaDepositoDto> cuentasDeposito(
      @RequestParam(required = false, defaultValue = "false") boolean soloActivas) {
    return cuentaDepositoService.listar(soloActivas);
  }

  @PostMapping("/cuentas-deposito")
  public CuentaDepositoDto crearCuentaDeposito(@Valid @RequestBody CuentaDepositoRequest req) {
    return cuentaDepositoService.crear(req);
  }

  @PutMapping("/cuentas-deposito/{id}")
  public CuentaDepositoDto actualizarCuentaDeposito(
      @PathVariable Long id, @Valid @RequestBody CuentaDepositoRequest req) {
    return cuentaDepositoService.actualizar(id, req);
  }

  @DeleteMapping("/cuentas-deposito/{id}")
  public void eliminarCuentaDeposito(@PathVariable Long id) {
    cuentaDepositoService.eliminar(id);
  }

  @GetMapping("/apartados")
  public ApartadosResumenDto apartados() {
    return apartadoService.resumen();
  }

  @PostMapping("/apartados")
  public ApartadoDto crearApartado(@Valid @RequestBody ApartadoRequest req) {
    return apartadoService.crear(req);
  }

  @PostMapping("/apartados/lote")
  public List<ApartadoDto> crearApartadosLote(@Valid @RequestBody ApartadosLoteRequest req) {
    return apartadoService.crearLote(req);
  }

  @PutMapping("/apartados/{id}")
  public ApartadoDto actualizarApartado(@PathVariable Long id, @Valid @RequestBody ApartadoRequest req) {
    return apartadoService.actualizar(id, req);
  }

  @DeleteMapping("/apartados/{id}")
  public void eliminarApartado(@PathVariable Long id) {
    apartadoService.eliminar(id);
  }

  @GetMapping("/apartados/rubros")
  public List<ApartadoRubroDto> apartadosRubros() {
    return apartadoRubroService.listarActivos();
  }

  @PostMapping("/apartados/rubros")
  public ApartadoRubroDto crearApartadoRubro(@Valid @RequestBody ApartadoRubroRequest req) {
    return apartadoRubroService.crear(req);
  }

  @PutMapping("/apartados/rubros/{id}")
  public ApartadoRubroDto renombrarApartadoRubro(
      @PathVariable Long id, @Valid @RequestBody ApartadoRubroRequest req) {
    return apartadoRubroService.renombrar(id, req);
  }

  @DeleteMapping("/apartados/rubros/{id}")
  public void eliminarApartadoRubro(@PathVariable Long id) {
    apartadoRubroService.eliminar(id);
  }

  @GetMapping("/inversion")
  public InversionResumenDto inversion() {
    return inversionService.resumen();
  }

  @GetMapping("/pedido-sugerido")
  public PedidoSugeridoDto pedidoSugerido(
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
      @RequestParam(required = false) Integer diasCobertura,
      @RequestParam(required = false) BigDecimal porcentajeExtra) {
    return pedidoService.sugerir(desde, hasta, diasCobertura, porcentajeExtra);
  }

  @GetMapping("/pedidos")
  public List<PedidoDto> pedidos() {
    return pedidoRegistroService.listar();
  }

  @GetMapping("/pedidos/abiertos")
  public List<PedidoDto> pedidosAbiertos() {
    return pedidoRegistroService.listarAbiertos();
  }

  @GetMapping("/pedidos/{id}")
  public PedidoDto pedido(@PathVariable Long id) {
    return pedidoRegistroService.obtener(id);
  }

  @PostMapping("/pedidos")
  public PedidoDto crearPedido(@Valid @RequestBody PedidoRequest req) {
    return pedidoRegistroService.crear(req);
  }

  @PostMapping("/pedidos/{id}/cerrar")
  public PedidoDto cerrarPedido(@PathVariable Long id) {
    return pedidoRegistroService.cerrar(id);
  }

  @PostMapping("/pedidos/{id}/recepcion")
  public PedidoDto registrarRecepcionPedido(
      @PathVariable Long id, @Valid @RequestBody PedidoRecepcionRequest req) {
    return pedidoRegistroService.registrarRecepcion(id, req);
  }

  @PutMapping("/pedidos/{id}/credito")
  public PedidoDto actualizarCreditoPedido(
      @PathVariable Long id, @RequestBody PedidoCreditoRequest req) {
    return pedidoRegistroService.actualizarCredito(id, req);
  }

  @PostMapping("/pedidos/{id}/items")
  public PedidoDto agregarItemPedido(
      @PathVariable Long id, @Valid @RequestBody PedidoItemRequest req) {
    return pedidoRegistroService.agregarItem(id, req);
  }

  @PutMapping("/pedidos/{id}/items/{itemId}")
  public PedidoDto actualizarItemPedido(
      @PathVariable Long id,
      @PathVariable Long itemId,
      @Valid @RequestBody PedidoItemRequest req) {
    return pedidoRegistroService.actualizarItem(id, itemId, req);
  }

  @DeleteMapping("/pedidos/{id}/items/{itemId}")
  public PedidoDto eliminarItemPedido(@PathVariable Long id, @PathVariable Long itemId) {
    return pedidoRegistroService.eliminarItem(id, itemId);
  }

  @GetMapping("/prestamos-admin")
  public PrestamoAdminResumenDto prestamosAdmin() {
    return prestamoAdminService.resumen();
  }

  @PostMapping("/prestamos-admin")
  public PrestamoAdminResumenDto registrarPrestamoAdmin(@Valid @RequestBody PrestamoAdminRequest req) {
    return prestamoAdminService.registrar(req);
  }

  @DeleteMapping("/prestamos-admin/{id}")
  public PrestamoAdminResumenDto eliminarPrestamoAdmin(@PathVariable Long id) {
    return prestamoAdminService.eliminar(id);
  }

  @GetMapping("/adelantos-proveedor")
  public AdelantoProveedorResumenDto adelantosProveedor() {
    return adelantoProveedorService.resumen();
  }

  @PostMapping("/adelantos-proveedor")
  public AdelantoProveedorResumenDto registrarAdelantoProveedor(
      @Valid @RequestBody AdelantoProveedorRequest req) {
    return adelantoProveedorService.registrar(req);
  }

  @PutMapping("/adelantos-proveedor/{id}")
  public AdelantoProveedorResumenDto actualizarAdelantoProveedor(
      @PathVariable Long id, @Valid @RequestBody AdelantoProveedorRequest req) {
    return adelantoProveedorService.actualizar(id, req);
  }

  @DeleteMapping("/adelantos-proveedor/{id}")
  public AdelantoProveedorResumenDto eliminarAdelantoProveedor(@PathVariable Long id) {
    return adelantoProveedorService.eliminar(id);
  }

  @PostMapping("/pedidos/{id}/aplicar-adelanto")
  public PedidoDto aplicarAdelantoPedido(
      @PathVariable Long id, @RequestBody(required = false) PedidoAplicarAdelantoRequest req) {
    return pedidoRegistroService.aplicarAdelantoAlPedido(
        id, req != null ? req.fecha() : null, req != null ? req.monto() : null);
  }

  @PostMapping("/pedidos/{id}/abonos")
  public PedidoDto crearAbonoPedido(
      @PathVariable Long id, @Valid @RequestBody PedidoAbonoRequest req) {
    return pedidoRegistroService.crearAbono(id, req);
  }

  @PutMapping("/pedidos/abonos/{abonoId}")
  public PedidoDto actualizarAbonoPedido(
      @PathVariable Long abonoId, @Valid @RequestBody PedidoAbonoRequest req) {
    return pedidoRegistroService.actualizarAbono(abonoId, req);
  }

  @DeleteMapping("/pedidos/abonos/{abonoId}")
  public PedidoDto eliminarAbonoPedido(@PathVariable Long abonoId) {
    return pedidoRegistroService.eliminarAbono(abonoId);
  }

  @DeleteMapping("/pedidos/{id}")
  public void eliminarPedido(@PathVariable Long id) {
    pedidoRegistroService.eliminar(id);
  }

  @PostMapping("/pedidos/{id}/cancelar")
  public void cancelarPedido(@PathVariable Long id) {
    pedidoRegistroService.cancelar(id);
  }

  @GetMapping("/domicilios")
  public List<PedidoDomicilioDto> domicilios() {
    return pedidoDomicilioService.listar();
  }

  @GetMapping("/domicilios/pendientes")
  public List<PedidoDomicilioDto> domiciliosPendientes() {
    return pedidoDomicilioService.listarPendientes();
  }

  @GetMapping("/domicilios/{id}")
  public PedidoDomicilioDto domicilio(@PathVariable Long id) {
    return pedidoDomicilioService.obtener(id);
  }

  @PostMapping("/domicilios")
  public PedidoDomicilioDto crearDomicilio(@Valid @RequestBody PedidoDomicilioRequest req) {
    return pedidoDomicilioService.crear(req);
  }

  @PutMapping("/domicilios/{id}")
  public PedidoDomicilioDto actualizarDomicilio(
      @PathVariable Long id, @Valid @RequestBody PedidoDomicilioRequest req) {
    return pedidoDomicilioService.actualizar(id, req);
  }

  @PostMapping("/domicilios/{id}/entregar")
  public PedidoDomicilioDto entregarDomicilio(
      @PathVariable Long id, @RequestBody(required = false) PedidoDomicilioEntregarRequest req) {
    return pedidoDomicilioService.entregar(id, req);
  }

  @PostMapping("/domicilios/{id}/cancelar")
  public PedidoDomicilioDto cancelarDomicilio(@PathVariable Long id) {
    return pedidoDomicilioService.cancelar(id);
  }

  @DeleteMapping("/domicilios/{id}")
  public void eliminarDomicilio(@PathVariable Long id) {
    pedidoDomicilioService.eliminar(id);
  }

  @PostMapping("/inversion")
  public InversionItemDto crearInversion(@Valid @RequestBody InversionItemRequest req) {
    return inversionService.crear(req);
  }

  @PutMapping("/inversion/{id}")
  public InversionItemDto actualizarInversion(
      @PathVariable Long id, @Valid @RequestBody InversionItemRequest req) {
    return inversionService.actualizar(id, req);
  }

  @DeleteMapping("/inversion/{id}")
  public void eliminarInversion(@PathVariable Long id) {
    inversionService.eliminar(id);
  }

  @GetMapping("/publicidad/galeria")
  public List<PublicidadGaleriaItemDto> publicidadGaleria() {
    return publicidadGaleriaService.listar();
  }

  @PostMapping(value = "/publicidad/galeria", consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
  public PublicidadGaleriaItemDto subirPublicidadGaleria(
      @RequestParam("file") org.springframework.web.multipart.MultipartFile file,
      @RequestParam(value = "titulo", required = false) String titulo,
      @RequestParam(value = "descripcion", required = false) String descripcion)
      throws java.io.IOException {
    return publicidadGaleriaService.subir(file, titulo, descripcion);
  }

  @DeleteMapping("/publicidad/galeria/{id}")
  public void eliminarPublicidadGaleria(@PathVariable String id) throws java.io.IOException {
    publicidadGaleriaService.eliminar(id);
  }

  @GetMapping("/publicidad/galeria/archivo/{nombre}")
  public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> archivoPublicidadGaleria(
      @PathVariable String nombre) throws java.io.IOException {
    var resource = publicidadGaleriaService.archivo(nombre);
    return org.springframework.http.ResponseEntity.ok()
        .header(
            org.springframework.http.HttpHeaders.CONTENT_TYPE,
            publicidadGaleriaService.contentType(nombre))
        .header(org.springframework.http.HttpHeaders.CACHE_CONTROL, "public, max-age=86400")
        .body(resource);
  }

  /** Promos / arte de frontend/public/publicidad (MIME correcto para Chrome). */
  @GetMapping("/publicidad/media/{nombre}")
  public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> publicidadMedia(
      @PathVariable String nombre) throws java.io.IOException {
    var resource = publicidadMediaService.archivo(nombre);
    return org.springframework.http.ResponseEntity.ok()
        .header(
            org.springframework.http.HttpHeaders.CONTENT_TYPE,
            publicidadMediaService.contentType(nombre))
        .header(org.springframework.http.HttpHeaders.CACHE_CONTROL, "public, max-age=3600")
        .header("X-Content-Type-Options", "nosniff")
        .body(resource);
  }

  @GetMapping("/publicidad/categorias")
  public List<PublicidadCategoriaDto> publicidadCategorias() {
    return publicidadCategoriaService.listar();
  }

  @PostMapping("/publicidad/categorias")
  public PublicidadCategoriaDto crearPublicidadCategoria(@RequestBody PublicidadCategoriaRequest req) {
    return publicidadCategoriaService.crear(req);
  }

  @PutMapping("/publicidad/categorias/{id}")
  public PublicidadCategoriaDto actualizarPublicidadCategoria(
      @PathVariable String id, @RequestBody PublicidadCategoriaRequest req) {
    return publicidadCategoriaService.actualizar(id, req);
  }

  @DeleteMapping("/publicidad/categorias/{id}")
  public void eliminarPublicidadCategoria(@PathVariable String id) {
    publicidadCategoriaService.eliminar(id);
  }

  @PostMapping(
      value = "/publicidad/categorias/{id}/imagen",
      consumes = org.springframework.http.MediaType.MULTIPART_FORM_DATA_VALUE)
  public PublicidadCategoriaDto subirImagenCategoria(
      @PathVariable String id, @RequestParam("file") org.springframework.web.multipart.MultipartFile file)
      throws java.io.IOException {
    return publicidadCategoriaService.subirImagen(id, file);
  }

  @DeleteMapping("/publicidad/categorias/{id}/imagen")
  public PublicidadCategoriaDto quitarImagenCategoria(@PathVariable String id) {
    return publicidadCategoriaService.quitarImagen(id);
  }

  @GetMapping("/publicidad/categorias/archivo/{nombre}")
  public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> archivoCategoria(
      @PathVariable String nombre) throws java.io.IOException {
    var resource = publicidadCategoriaService.archivo(nombre);
    return org.springframework.http.ResponseEntity.ok()
        .header(
            org.springframework.http.HttpHeaders.CONTENT_TYPE,
            publicidadCategoriaService.contentType(nombre))
        .header(org.springframework.http.HttpHeaders.CACHE_CONTROL, "public, max-age=3600")
        .header("X-Content-Type-Options", "nosniff")
        .body(resource);
  }
}
