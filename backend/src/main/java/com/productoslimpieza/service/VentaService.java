package com.productoslimpieza.service;

import com.productoslimpieza.domain.AjusteInventario;
import com.productoslimpieza.domain.CajaConfig;
import com.productoslimpieza.domain.Producto;
import com.productoslimpieza.domain.TipoVenta;
import com.productoslimpieza.domain.Venta;
import com.productoslimpieza.repo.AjusteInventarioRepository;
import com.productoslimpieza.repo.CajaConfigRepository;
import com.productoslimpieza.repo.PedidoDomicilioRepository;
import com.productoslimpieza.repo.ProductoRepository;
import com.productoslimpieza.repo.VentaRepository;
import com.productoslimpieza.tenant.TenantContext;
import com.productoslimpieza.web.dto.VentaDto;
import com.productoslimpieza.web.dto.VentaLineaLoteRequest;
import com.productoslimpieza.web.dto.VentaRequest;
import com.productoslimpieza.web.dto.VentasLoteRequest;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class VentaService {

  private static final ZoneId ZONA = ZoneId.of("America/Mexico_City");

  private final VentaRepository ventaRepo;
  private final ProductoRepository productoRepo;
  private final PedidoDomicilioRepository pedidoDomicilioRepo;
  private final PrecioService precioService;
  private final CajaConfigRepository cajaConfigRepo;
  private final InventarioService inventarioService;
  private final AjusteInventarioRepository ajusteRepo;
  /** Precio de promocion segun la fecha de la venta. */
  private final PromocionService promocionService;

  public VentaService(
      VentaRepository ventaRepo,
      ProductoRepository productoRepo,
      PedidoDomicilioRepository pedidoDomicilioRepo,
      PrecioService precioService,
      CajaConfigRepository cajaConfigRepo,
      InventarioService inventarioService,
      AjusteInventarioRepository ajusteRepo,
      PromocionService promocionService) {
    this.ventaRepo = ventaRepo;
    this.productoRepo = productoRepo;
    this.pedidoDomicilioRepo = pedidoDomicilioRepo;
    this.precioService = precioService;
    this.cajaConfigRepo = cajaConfigRepo;
    this.inventarioService = inventarioService;
    this.ajusteRepo = ajusteRepo;
    this.promocionService = promocionService;
  }

  @Transactional
  public List<VentaDto> listar(LocalDate desde, LocalDate hasta) {
    asignarFoliosFaltantes();
    List<Venta> ventas = (desde != null && hasta != null)
        ? ventaRepo.findByFechaBetweenOrderByFechaDescIdDesc(desde, hasta)
        : ventaRepo.findAllByOrderByFechaDescIdDesc();
    Set<Long> idsDom = idsVentasDomicilio();
    return ventas.stream().map(v -> toDto(v, idsDom)).toList();
  }

  @Transactional(readOnly = true)
  public List<VentaDto> listarPorTipo(TipoVenta tipo) {
    Set<Long> idsDom = idsVentasDomicilio();
    return ventaRepo.findByTipoVentaOrderByFechaDescIdDesc(tipo).stream()
        .map(v -> toDto(v, idsDom))
        .toList();
  }

  /** Solo ventas ligadas a un pedido a domicilio (no las de mostrador). */
  private Set<Long> idsVentasDomicilio() {
    List<Long> ids = pedidoDomicilioRepo.findAllVentaIdsLigadas();
    return ids == null || ids.isEmpty() ? Set.of() : new HashSet<>(ids);
  }

  @Transactional
  public VentaDto crear(VentaRequest req) {
    Venta v = new Venta();
    aplicar(v, req);
    v.setFolio(siguienteFolioDelDia(req.fecha()));
    Venta guardada = ventaRepo.save(v);
    aplicarInventarioSoloCabeza(guardada, true);
    return toDto(guardada);
  }

  /** Una sola transacción / round-trip HTTP para muchas filas (ticket). */
  @Transactional
  public List<VentaDto> crearLote(VentasLoteRequest req) {
    return crearLote(req, false, false);
  }

  /**
   * Lote de ventas. Si {@code permitirFechaCerrada}, solo exige fecha no futura (domicilio:
   * la venta queda con la fecha en que se levantó el pedido, aunque ya haya habido corte).
   */
  @Transactional
  public List<VentaDto> crearLote(VentasLoteRequest req, boolean permitirFechaCerrada) {
    return crearLote(req, permitirFechaCerrada, false);
  }

  /**
   * @param domicilio marca las líneas como venta de entrega a domicilio (distintivo en listado).
   */
  @Transactional
  public List<VentaDto> crearLote(
      VentasLoteRequest req, boolean permitirFechaCerrada, boolean domicilio) {
    if (req.lineas() == null || req.lineas().isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Agrega al menos una venta");
    }
    if (permitirFechaCerrada) {
      validarFechaNoFutura(req.fecha());
    } else {
      validarFechaPermitida(req.fecha());
    }

    Set<Long> ids =
        req.lineas().stream()
            .map(VentaLineaLoteRequest::productoId)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
    Map<Long, Producto> productos = new HashMap<>();
    if (!ids.isEmpty()) {
      for (Producto p : productoRepo.findAllById(ids)) {
        productos.put(p.getId(), p);
      }
    }

    Map<Long, BigDecimal> preciosCache = new HashMap<>();
    Long folio = siguienteFolioDelDia(req.fecha());
    // Una por una: stock/pendiente se actualizan y la siguiente línea ve el inventario real.
    List<Venta> guardadas = new ArrayList<>(req.lineas().size());
    for (VentaLineaLoteRequest linea : req.lineas()) {
      Venta v = new Venta();
      aplicarLote(v, req.fecha(), linea, productos, preciosCache);
      v.setFolio(folio);
      v.setDomicilio(domicilio);
      Venta guardada = ventaRepo.save(v);
      aplicarInventarioSoloCabeza(guardada, true);
      guardadas.add(guardada);
    }
    return guardadas.stream().map(this::toDto).toList();
  }

  @Transactional(readOnly = true)
  public List<VentaDto> listarPorFolio(Long folio, LocalDate fecha) {
    if (folio == null || folio <= 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Folio inválido");
    }
    LocalDate dia = fecha != null ? fecha : LocalDate.now(ZONA);
    Set<Long> idsDom = idsVentasDomicilio();
    List<VentaDto> list =
        ventaRepo.findByFolioAndFechaOrderByIdAsc(folio, dia).stream()
            .map(v -> toDto(v, idsDom))
            .toList();
    if (list.isEmpty()) {
      throw new ResponseStatusException(
          HttpStatus.NOT_FOUND, "No hay ventas con folio " + folio + " del " + dia);
    }
    return list;
  }

  /** Folio del día: 1, 2, 3… reinicia cada fecha de venta. */
  private Long siguienteFolioDelDia(LocalDate fecha) {
    LocalDate dia = fecha != null ? fecha : LocalDate.now(ZONA);
    Long max = ventaRepo.maxFolioDelDia(TenantContext.require(), dia);
    long base = max != null ? max : 0L;
    return base + 1L;
  }

  /** Asigna folio a ventas viejas sin folio (una por línea, por fecha). */
  private void asignarFoliosFaltantes() {
    List<Venta> sin = ventaRepo.findByFolioIsNullOrderByFechaAscIdAsc();
    if (sin.isEmpty()) {
      return;
    }
    LocalDate cur = null;
    long next = 1L;
    String tenant = TenantContext.require();
    for (Venta v : sin) {
      LocalDate f = v.getFecha();
      if (cur == null || !cur.equals(f)) {
        cur = f;
        Long max = ventaRepo.maxFolioDelDia(tenant, cur);
        next = (max != null ? max : 0L) + 1L;
      }
      v.setFolio(next++);
    }
    ventaRepo.saveAll(sin);
  }

  @Transactional
  public VentaDto actualizar(Long id, VentaRequest req) {
    Venta v = ventaRepo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Venta no encontrada"));
    aplicarInventarioSoloCabeza(v, false);
    aplicar(v, req);
    Venta guardada = ventaRepo.save(v);
    aplicarInventarioSoloCabeza(guardada, true);
    return toDto(guardada);
  }

  @Transactional
  public void eliminar(Long id) {
    Venta v =
        ventaRepo
            .findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Venta no encontrada"));
    aplicarInventarioSoloCabeza(v, false);
    ventaRepo.delete(v);
  }

  private void aplicar(Venta v, VentaRequest req) {
    validarFechaPermitida(req.fecha());
    Map<Long, Producto> productos = new HashMap<>();
    Map<Long, BigDecimal> preciosCache = new HashMap<>();
    aplicarLote(
        v,
        req.fecha(),
        new VentaLineaLoteRequest(
            req.productoId(),
            req.tipoVenta(),
            req.cantidad(),
            req.total(),
            req.pagoTarjeta(),
            req.soloCabeza()),
        productos,
        preciosCache);
  }

  private void aplicarLote(
      Venta v,
      LocalDate fecha,
      VentaLineaLoteRequest req,
      Map<Long, Producto> productos,
      Map<Long, BigDecimal> preciosCache) {
    TipoVenta tipo = req.tipoVenta();
    Producto producto = null;
    if (tipo.esProducto()) {
      if (req.productoId() == null) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Producto requerido");
      }
      producto = productos.get(req.productoId());
      if (producto == null) {
        producto =
            productoRepo
                .findById(req.productoId())
                .orElseThrow(
                    () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Producto no encontrado"));
        productos.put(producto.getId(), producto);
      }
      if (!producto.isActivo()) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST, "El producto está dado de baja del inventario");
      }
    }
    // Al editar, esta venta aún resta en stockActual: hay que acreditarla.
    BigDecimal creditoStock =
        v.getId() != null && v.getCantidad() != null ? v.getCantidad() : BigDecimal.ZERO;
    Long creditoProdId =
        v.getId() != null && v.getProducto() != null ? v.getProducto().getId() : null;

    boolean soloCabeza = Boolean.TRUE.equals(req.soloCabeza()) && producto != null && producto.isUsaBaston();
    BigDecimal desarmados = BigDecimal.ZERO;
    if (soloCabeza && producto != null) {
      // Recargar pendiente fresco (líneas previas del lote ya pudieron tocarlo).
      Producto fresco =
          productoRepo.findById(producto.getId()).orElse(producto);
      productos.put(fresco.getId(), fresco);
      producto = fresco;
      BigDecimal cant = req.cantidad() != null ? req.cantidad() : BigDecimal.ZERO;
      BigDecimal stock = inventarioService.stockActual(producto);
      if (creditoProdId != null && creditoProdId.equals(producto.getId())) {
        stock = stock.add(creditoStock);
      }
      BigDecimal pend =
          producto.getPendienteArmar() != null ? producto.getPendienteArmar() : BigDecimal.ZERO;
      if (pend.compareTo(BigDecimal.ZERO) < 0) {
        pend = BigDecimal.ZERO;
      }
      if (cant.compareTo(stock) > 0) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST,
            "Solo hay "
                + stock.stripTrailingZeros().toPlainString()
                + " cabezas de «"
                + producto.getNombre()
                + "» (sueltas + armadas)");
      }
      // Primero cabezas sueltas; el resto se desarma de las armadas.
      BigDecimal desdePend = cant.min(pend);
      desarmados = cant.subtract(desdePend).max(BigDecimal.ZERO);
    }
    v.setFecha(fecha);
    v.setProducto(producto);
    v.setTipoVenta(tipo);
    v.setCantidad(req.cantidad());
    // Solo cabeza: el total lo define el cobro unitario (no el menudeo armado).
    BigDecimal total =
        soloCabeza && !tipo.totalEsCero()
            ? calcularTotalSoloCabeza(req.cantidad(), req.total())
            : calcularTotal(tipo, req.cantidad(), producto, fecha, req.total(), preciosCache);
    v.setTotal(total);
    boolean tarjeta = Boolean.TRUE.equals(req.pagoTarjeta()) && !tipo.totalEsCero();
    v.setPagoTarjeta(tarjeta);
    v.setSoloCabeza(soloCabeza);
    v.setDesarmados(soloCabeza ? desarmados : BigDecimal.ZERO);
  }

  /** Total de línea cobrado por cabezas (el cliente envía cantidad × precio unitario). */
  private BigDecimal calcularTotalSoloCabeza(BigDecimal ignoredCantidad, BigDecimal totalManual) {
    if (totalManual == null || totalManual.compareTo(BigDecimal.ZERO) <= 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Indica el precio cobrado por la cabeza");
    }
    return pesoCobroCliente(totalManual);
  }

  /**
   * Solo cabeza: baja {@code pendienteArmar} de las sueltas; si faltan, desarma unidades
   * armadas (devuelve bastones al inventario). Al revertir, hace lo inverso.
   */
  private void aplicarInventarioSoloCabeza(Venta v, boolean descontar) {
    if (v == null || !v.isSoloCabeza() || v.getProducto() == null || v.getCantidad() == null) {
      return;
    }
    Producto p = v.getProducto();
    if (!p.isUsaBaston()) {
      return;
    }
    Producto managed = productoRepo.findById(p.getId()).orElse(p);
    BigDecimal cant = v.getCantidad();
    BigDecimal desarmados =
        v.getDesarmados() != null ? v.getDesarmados() : BigDecimal.ZERO;
    if (desarmados.compareTo(BigDecimal.ZERO) < 0) {
      desarmados = BigDecimal.ZERO;
    }
    if (desarmados.compareTo(cant) > 0) {
      desarmados = cant;
    }
    BigDecimal desdePend = cant.subtract(desarmados).max(BigDecimal.ZERO);

    BigDecimal pend =
        managed.getPendienteArmar() != null ? managed.getPendienteArmar() : BigDecimal.ZERO;
    BigDecimal nuevoPend =
        descontar ? pend.subtract(desdePend) : pend.add(desdePend);
    if (nuevoPend.compareTo(BigDecimal.ZERO) < 0) {
      nuevoPend = BigDecimal.ZERO;
    }
    managed.setPendienteArmar(nuevoPend);
    productoRepo.save(managed);

    if (desarmados.compareTo(BigDecimal.ZERO) > 0) {
      ajustarBastonesPorDesarme(managed, desarmados, descontar, v);
    }
  }

  /** Al desarmar: +bastones. Al revertir la venta: −bastones. */
  private void ajustarBastonesPorDesarme(
      Producto producto, BigDecimal unidades, boolean desarmar, Venta venta) {
    Producto baston = inventarioService.resolverBaston(producto);
    BigDecimal porUnidad = InventarioService.bastonesPorUnidad(producto);
    BigDecimal bastones = unidades.multiply(porUnidad).setScale(2, RoundingMode.HALF_UP);
    if (bastones.compareTo(BigDecimal.ZERO) <= 0) {
      return;
    }
    if (!desarmar) {
      BigDecimal stockB = inventarioService.stockActual(baston);
      if (bastones.compareTo(stockB) > 0) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST,
            "No se puede revertir: faltan bastones para volver a armar («"
                + baston.getNombre()
                + "» hay "
                + stockB.stripTrailingZeros().toPlainString()
                + ")");
      }
    }
    AjusteInventario ajuste = new AjusteInventario();
    ajuste.setFecha(venta.getFecha() != null ? venta.getFecha() : LocalDate.now(ZONA));
    ajuste.setProducto(baston);
    ajuste.setCantidad(desarmar ? bastones : bastones.negate());
    String cantTxt = unidades.stripTrailingZeros().toPlainString();
    ajuste.setMotivo(
        desarmar
            ? "Desarmar «" + producto.getNombre() + "» × " + cantTxt + " (venta solo cabeza)"
            : "Revertir desarmar «" + producto.getNombre() + "» × " + cantTxt);
    ajusteRepo.save(ajuste);
  }

  public BigDecimal calcularTotal(
      TipoVenta tipo, BigDecimal cantidad, Producto producto, LocalDate fecha, BigDecimal totalManual) {
    return calcularTotal(tipo, cantidad, producto, fecha, totalManual, null);
  }

  private BigDecimal calcularTotal(
      TipoVenta tipo,
      BigDecimal cantidad,
      Producto producto,
      LocalDate fecha,
      BigDecimal totalManual,
      Map<Long, BigDecimal> preciosCache) {
    // CASA/MUESTRA normalmente $0; si hay monto manual (p. ej. Casa), cobro en pesos/.50.
    if (tipo.totalEsCero()) {
      if (totalManual != null && totalManual.compareTo(BigDecimal.ZERO) > 0) {
        return pesoCobroCliente(totalManual);
      }
      return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }
    if (tipo.totalEsManual()) {
      if (totalManual != null && totalManual.compareTo(BigDecimal.ZERO) > 0) {
        return pesoCobroCliente(totalManual);
      }
      if (producto == null) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Producto requerido en mayoreo");
      }
      BigDecimal unitario = precioUnitarioMayoreo(producto, cantidad, fecha, preciosCache);
      if (unitario.compareTo(BigDecimal.ZERO) <= 0) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST, "Sin precio de mayoreo; indica el total cobrado");
      }
      return pesoCobroCliente(cantidad.multiply(unitario));
    }
    if (tipo.totalEsCantidad()) {
      // PESOS: la cantidad es el cobro
      return pesoCobroCliente(cantidad);
    }
    if (producto == null) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Producto requerido para este tipo de venta");
    }
    if (tipo == TipoVenta.LITROS || tipo == TipoVenta.PIEZA) {
      BigDecimal precio =
          promocionService
              .precioPromo(producto, fecha)
              .orElseGet(() -> precioVigenteCache(producto, fecha, preciosCache));
      return pesoCobroCliente(cantidad.multiply(precio));
    }
    if (totalManual != null && totalManual.compareTo(BigDecimal.ZERO) > 0) {
      return pesoCobroCliente(totalManual);
    }
    BigDecimal precio = precioVigenteCache(producto, fecha, preciosCache);
    return pesoCobroCliente(cantidad.multiply(precio));
  }

  /**
   * Precio unitario de mayoreo por cantidad; sin tramo aplica el menudeo o la promocion del dia
   * de la venta.
   *
   * @param producto producto vendido
   * @param cantidad cantidad vendida
   * @param fecha fecha de la venta
   * @param preciosCache precios ya consultados en el lote
   * @return precio unitario
   */
  private BigDecimal precioUnitarioMayoreo(
      Producto producto,
      BigDecimal cantidad,
      LocalDate fecha,
      Map<Long, BigDecimal> preciosCache) {
    BigDecimal cant = cantidad != null ? cantidad : BigDecimal.ZERO;
    if (cant.compareTo(new BigDecimal("10")) >= 0 && producto.getPrecioMayoreo10() != null) {
      return pesoCobroCliente(producto.getPrecioMayoreo10());
    }
    if (cant.compareTo(new BigDecimal("5")) >= 0 && producto.getPrecioMayoreo5() != null) {
      return pesoCobroCliente(producto.getPrecioMayoreo5());
    }
    return promocionService
        .precioPromo(producto, fecha)
        .orElseGet(() -> precioVigenteCache(producto, LocalDate.now(ZONA), preciosCache));
  }

  /**
   * Cobro al cliente: solo pesos enteros o .50 (sin otros centavos).
   * Fracción 0 → entero; &lt; .50 → X.50; = .50 → X.50; &gt; .50 → X+1.
   * Ej.: 13.10→13.50, 13.50→13.50, 13.80→14.
   */
  private static BigDecimal pesoCobroCliente(BigDecimal valor) {
    if (valor == null) {
      return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }
    BigDecimal v = valor.setScale(2, RoundingMode.HALF_UP);
    BigDecimal entero = v.setScale(0, RoundingMode.FLOOR);
    BigDecimal frac = v.subtract(entero);
    if (frac.compareTo(BigDecimal.ZERO) == 0) {
      return entero.setScale(2, RoundingMode.HALF_UP);
    }
    BigDecimal medio = new BigDecimal("0.50");
    if (frac.compareTo(medio) <= 0) {
      return entero.add(medio).setScale(2, RoundingMode.HALF_UP);
    }
    return entero.add(BigDecimal.ONE).setScale(2, RoundingMode.HALF_UP);
  }

  private BigDecimal precioVigenteCache(
      Producto producto, LocalDate fecha, Map<Long, BigDecimal> preciosCache) {
    if (producto == null) return BigDecimal.ZERO;
    if (preciosCache != null) {
      return preciosCache.computeIfAbsent(
          producto.getId(), id -> precioService.precioVigente(producto, fecha));
    }
    return precioService.precioVigente(producto, fecha);
  }

  private void validarFechaNoFutura(LocalDate fecha) {
    if (fecha == null) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Fecha requerida");
    }
    if (fecha.isAfter(LocalDate.now(ZONA))) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "No se pueden registrar ventas con fecha futura");
    }
  }

  private void validarFechaPermitida(LocalDate fecha) {
    validarFechaNoFutura(fecha);
    LocalDate inicioPeriodo = cajaConfigRepo.findByTenantId(TenantContext.require())
        .map(CajaConfig::getFechaInicio)
        .orElse(null);
    if (inicioPeriodo != null && fecha.isBefore(inicioPeriodo)) {
      LocalDate ultimoCorte = inicioPeriodo.minusDays(1);
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "No se pueden registrar ventas el " + ultimoCorte
              + " ni antes (ya hubo corte). Usa una fecha desde " + inicioPeriodo);
    }
  }

  private VentaDto toDto(Venta v) {
    return toDto(v, null);
  }

  private VentaDto toDto(Venta v, Set<Long> idsDomicilio) {
    Producto p = v.getProducto();
    // Chip solo si está ligada a un pedido a domicilio (o flag al entregar).
    boolean domicilio =
        idsDomicilio != null
            ? idsDomicilio.contains(v.getId())
            : v.isDomicilio();
    return new VentaDto(
        v.getId(),
        v.getFecha(),
        p != null ? p.getId() : null,
        p != null ? p.getNombre() : null,
        v.getTipoVenta(),
        v.getTipoVenta().toLabel(),
        v.getCantidad(),
        v.getTotal(),
        v.isPagoTarjeta(),
        v.getFolio(),
        domicilio,
        v.isSoloCabeza()
    );
  }
}
