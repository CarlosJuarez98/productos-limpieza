package com.productoslimpieza.service;

import com.productoslimpieza.domain.CategoriaApartado;
import com.productoslimpieza.domain.DepartamentoProducto;
import com.productoslimpieza.domain.Entrada;
import com.productoslimpieza.domain.EstadoPedido;
import com.productoslimpieza.domain.Pedido;
import com.productoslimpieza.domain.PedidoAbono;
import com.productoslimpieza.domain.PedidoItem;
import com.productoslimpieza.domain.Producto;
import com.productoslimpieza.domain.TipoMovimientoApartado;
import com.productoslimpieza.domain.UnidadVenta;
import com.productoslimpieza.repo.AdelantoProveedorRepository;
import com.productoslimpieza.repo.EntradaRepository;
import com.productoslimpieza.repo.PedidoAbonoRepository;
import com.productoslimpieza.repo.PedidoRepository;
import com.productoslimpieza.repo.ProductoRepository;
import com.productoslimpieza.tenant.TenantContext;
import com.productoslimpieza.web.dto.ApartadoDto;
import com.productoslimpieza.web.dto.ApartadoRequest;
import com.productoslimpieza.web.dto.PedidoAbonoDto;
import com.productoslimpieza.web.dto.PedidoAbonoParteRequest;
import com.productoslimpieza.web.dto.PedidoAbonoRequest;
import com.productoslimpieza.web.dto.PedidoCreditoRequest;
import com.productoslimpieza.web.dto.PedidoDto;
import com.productoslimpieza.web.dto.PedidoItemDto;
import com.productoslimpieza.web.dto.PedidoItemRequest;
import com.productoslimpieza.web.dto.PedidoRecepcionRequest;
import com.productoslimpieza.web.dto.PedidoRequest;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PedidoRegistroService {

  private static final ZoneId ZONA = ZoneId.of("America/Mexico_City");

  private final PedidoRepository pedidoRepo;
  private final ProductoRepository productoRepo;
  private final EntradaRepository entradaRepo;
  private final PedidoAbonoRepository abonoRepo;
  private final AdelantoProveedorRepository adelantoRepo;
  private final ApartadoService apartadoService;
  private final InventarioService inventarioService;
  private final PrestamoAdminService prestamoAdminService;

  public PedidoRegistroService(
      PedidoRepository pedidoRepo,
      ProductoRepository productoRepo,
      EntradaRepository entradaRepo,
      PedidoAbonoRepository abonoRepo,
      AdelantoProveedorRepository adelantoRepo,
      ApartadoService apartadoService,
      InventarioService inventarioService,
      PrestamoAdminService prestamoAdminService) {
    this.pedidoRepo = pedidoRepo;
    this.productoRepo = productoRepo;
    this.entradaRepo = entradaRepo;
    this.abonoRepo = abonoRepo;
    this.adelantoRepo = adelantoRepo;
    this.apartadoService = apartadoService;
    this.inventarioService = inventarioService;
    this.prestamoAdminService = prestamoAdminService;
  }

  @Transactional
  public List<PedidoDto> listar() {
    asignarNumerosFaltantes();
    return pedidoRepo.findAllByOrderByFechaDescIdDesc().stream().map(this::toDto).toList();
  }

  @Transactional
  public List<PedidoDto> listarAbiertos() {
    asignarNumerosFaltantes();
    return pedidoRepo
        .findByEstadoInOrderByFechaAscIdAsc(EnumSet.of(EstadoPedido.ABIERTO, EstadoPedido.PARCIAL))
        .stream()
        .map(this::toDto)
        .toList();
  }

  @Transactional
  public PedidoDto obtener(Long id) {
    asignarNumerosFaltantes();
    Pedido p = pedidoRepo.findByIdWithItems(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    return toDto(p);
  }

  /** Faltantes de pedidos abiertos/parciales, sumados por producto. */
  @Transactional(readOnly = true)
  public Map<Long, BigDecimal> faltantesAbiertosPorProducto() {
    Map<Long, BigDecimal> map = new HashMap<>();
    List<Pedido> abiertos = pedidoRepo.findByEstadoInOrderByFechaAscIdAsc(
        EnumSet.of(EstadoPedido.ABIERTO, EstadoPedido.PARCIAL));
    for (Pedido p : abiertos) {
      Pedido full = pedidoRepo.findByIdWithItems(p.getId()).orElse(p);
      for (PedidoItem item : full.getItems()) {
        BigDecimal fal = faltante(item);
        if (fal.compareTo(BigDecimal.ZERO) <= 0) continue;
        Long pid = item.getProducto().getId();
        map.merge(pid, fal, BigDecimal::add);
      }
    }
    return map;
  }

  @Transactional
  public PedidoDto crear(PedidoRequest req) {
    if (req.items() == null || req.items().isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El pedido no tiene productos");
    }
    Pedido pedido = new Pedido();
    pedido.setFecha(req.fecha() != null ? req.fecha() : LocalDate.now(ZONA));
    pedido.setEstado(EstadoPedido.ABIERTO);
    pedido.setPeriodoDesde(req.periodoDesde());
    pedido.setPeriodoHasta(req.periodoHasta());
    pedido.setDiasCobertura(req.diasCobertura());
    pedido.setPorcentajeExtra(req.porcentajeExtra());
    if (req.nota() != null && !req.nota().isBlank()) {
      pedido.setNota(req.nota().trim());
    }

    Map<Long, PedidoItem> porProducto = new HashMap<>();
    for (PedidoItemRequest linea : req.items()) {
      if (linea.cantidad() == null || linea.cantidad().compareTo(BigDecimal.ZERO) <= 0) {
        continue;
      }
      Producto producto = productoRepo.findById(linea.productoId())
          .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Producto no encontrado"));
      if (!producto.isActivo()) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Producto inactivo: " + producto.getNombre());
      }
      UnidadVenta u = producto.getVendePor() != null ? producto.getVendePor() : UnidadVenta.LITROS;
      BigDecimal pedida = u == UnidadVenta.PIEZA
          ? linea.cantidad().setScale(0, RoundingMode.CEILING)
          : linea.cantidad().setScale(2, RoundingMode.HALF_UP);
      PedidoItem existente = porProducto.get(producto.getId());
      if (existente != null) {
        existente.setCantidadPedida(existente.getCantidadPedida().add(pedida));
        continue;
      }
      PedidoItem item = new PedidoItem();
      item.setProducto(producto);
      item.setCantidadRecibida(BigDecimal.ZERO);
      item.setCantidadPedida(pedida);
      pedido.addItem(item);
      porProducto.put(producto.getId(), item);
    }
    if (pedido.getItems().isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El pedido no tiene productos");
    }
    asignarNumerosFaltantes();
    pedido.setNumero(siguienteNumero());
    return toDto(pedidoRepo.save(pedido));
  }

  /** Contador visible 1, 2, 3… por tenant (no usa el id IDENTITY de Oracle). */
  private Long siguienteNumero() {
    Long max = pedidoRepo.maxNumero(TenantContext.require());
    long base = max != null ? max : 0L;
    return base + 1L;
  }

  /** Rellena número en pedidos viejos (por fecha/id). */
  private void asignarNumerosFaltantes() {
    List<Pedido> sin = pedidoRepo.findByNumeroIsNullOrderByFechaAscIdAsc();
    if (sin.isEmpty()) {
      return;
    }
    String tenant = TenantContext.require();
    Long max = pedidoRepo.maxNumero(tenant);
    long next = (max != null ? max : 0L) + 1L;
    for (Pedido p : sin) {
      p.setNumero(next++);
    }
    pedidoRepo.saveAll(sin);
  }

  /**
   * Registra cuánto llegó. Si supera lo ya cubierto por entradas ligadas, crea la(s)
   * entrada(s) faltante(s) para que el stock y lo recibido queden alineados.
   */
  @Transactional
  public PedidoDto registrarRecepcion(Long pedidoId, PedidoRecepcionRequest req) {
    Pedido p = pedidoRepo.findByIdWithItems(pedidoId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    if (p.getEstado() == EstadoPedido.CERRADO) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El pedido ya está cerrado");
    }
    Map<Long, PedidoItem> byId = new HashMap<>();
    for (PedidoItem item : p.getItems()) {
      byId.put(item.getId(), item);
    }
    LocalDate hoy = LocalDate.now(ZONA);
    for (PedidoRecepcionRequest.Linea linea : req.lineas()) {
      PedidoItem item = byId.get(linea.itemId());
      if (item == null) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Línea de pedido no válida");
      }
      BigDecimal rec = linea.cantidadRecibida() != null ? linea.cantidadRecibida() : BigDecimal.ZERO;
      if (rec.compareTo(BigDecimal.ZERO) < 0) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La cantidad recibida no puede ser negativa");
      }
      UnidadVenta u = item.getProducto().getVendePor() != null
          ? item.getProducto().getVendePor()
          : UnidadVenta.LITROS;
      if (u == UnidadVenta.PIEZA) {
        rec = rec.setScale(0, RoundingMode.HALF_UP);
      } else {
        rec = rec.setScale(2, RoundingMode.HALF_UP);
      }
      BigDecimal fromEntradas = nz(entradaRepo.sumCantidadByPedidoAndProducto(p, item.getProducto()));
      if (rec.compareTo(fromEntradas) < 0) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST,
            "«"
                + item.getProducto().getNombre()
                + "» ya tiene "
                + fromEntradas.stripTrailingZeros().toPlainString()
                + " en entradas ligadas. Baja o borra esas entradas si quieres menos recibido.");
      }
      BigDecimal delta = rec.subtract(fromEntradas);
      if (delta.compareTo(BigDecimal.ZERO) > 0) {
        Entrada e = new Entrada();
        e.setFecha(hoy);
        e.setProducto(item.getProducto());
        e.setCantidad(delta);
        BigDecimal precio =
            linea.precioProveedor() != null
                ? linea.precioProveedor()
                : item.getProducto().getPrecioCompra();
        if (precio != null && precio.compareTo(BigDecimal.ZERO) < 0) {
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El precio del proveedor no puede ser negativo");
        }
        e.setPrecioProveedor(precio);
        if (precio != null) {
          e.setTotal(delta.multiply(precio).setScale(2, RoundingMode.HALF_UP));
        }
        e.setPedido(p);
        entradaRepo.save(e);
        actualizarPrecioCompraSiCambio(
            item.getProducto(), precio, linea.traeBastonIncluido());
        sumarPendienteArmarSiAplica(item.getProducto(), delta, linea.traeBastonIncluido());
      }
    }
    if (req.fechaLimitePago() != null) {
      p.setFechaLimitePago(req.fechaLimitePago());
      pedidoRepo.save(p);
    }
    recalcularRecibidoDesdeEntradas(pedidoId);
    // Solo registra pago si viene explícito (null = solo mercancía, el pago va después).
    if (req.pagadoAhora() != null && req.pagadoAhora().compareTo(BigDecimal.ZERO) > 0) {
      registrarPagoSiHay(p.getId(), req.pagadoAhora(), hoy, "Pago al recibir surtido");
    } else {
      activarCreditoSiHayDeudaSinPagos(pedidoId);
    }
    aplicarAdelantoAlPedidoInterno(pedidoId, hoy, null);
    return obtener(pedidoId);
  }

  /**
   * Actualiza precio de compra del catálogo.
   * <ul>
   *   <li>Falta armar: compra = cabeza + bastón (márgenes) y aparte suma pendienteArmar.
   *   <li>Trae bastón: compra = precio capturado; no suma el bastón de madera.
   * </ul>
   * Si el producto es el bastón y cambió de precio, recalcula compras de la lista Armar.
   */
  private void actualizarPrecioCompraSiCambio(
      Producto producto, BigDecimal precioProveedor, Boolean traeBastonIncluido) {
    if (precioProveedor == null) {
      return;
    }
    BigDecimal anterior = producto.getPrecioCompra();
    BigDecimal nuevo = precioProveedor;
    // Falta armar (default): compra = cabeza + bastón. Trae bastón: no sumar.
    if (producto.isUsaBaston() && !Boolean.TRUE.equals(traeBastonIncluido)) {
      BigDecimal baston = inventarioService.costoBastonPorUnidad(producto);
      if (baston.compareTo(BigDecimal.ZERO) > 0) {
        nuevo = precioProveedor.add(baston).setScale(4, RoundingMode.HALF_UP);
      }
    }
    if (anterior != null && anterior.compareTo(nuevo) == 0) {
      return;
    }
    producto.setPrecioCompra(nuevo);
    productoRepo.save(producto);
    if (inventarioService.esProductoBastonUsadoEnArmar(producto)) {
      inventarioService.recalcularCompraTrasCambioPrecioBaston(producto, anterior, nuevo);
    }
  }

  /**
   * Si el producto usa bastón y llegó sin él (Falta armar), suma a pendiente de armar.
   * Default = Falta armar (como en la UI): solo se omite si {@code traeBastonIncluido=true}.
   */
  public void sumarPendienteArmarSiAplica(
      Producto producto, BigDecimal delta, Boolean traeBastonIncluido) {
    if (producto == null) {
      return;
    }
    // Releer: el flag usaBaston debe estar fresco en BD.
    Producto p =
        producto.getId() != null
            ? productoRepo.findById(producto.getId()).orElse(producto)
            : producto;
    if (!p.isUsaBaston()) {
      return;
    }
    if (delta == null || delta.compareTo(BigDecimal.ZERO) <= 0) {
      return;
    }
    // Solo NO suma si el usuario marcó «Trae bastón».
    if (Boolean.TRUE.equals(traeBastonIncluido)) {
      return;
    }
    BigDecimal actual = p.getPendienteArmar() != null ? p.getPendienteArmar() : BigDecimal.ZERO;
    p.setPendienteArmar(actual.add(delta));
    productoRepo.save(p);
  }

  /** Sincroniza cantidad recibida = suma de entradas ligadas al pedido. */
  @Transactional
  public void recalcularRecibidoDesdeEntradas(Long pedidoId) {
    if (pedidoId == null) return;
    Pedido p = pedidoRepo.findByIdWithItems(pedidoId).orElse(null);
    if (p == null) return;
    for (PedidoItem item : p.getItems()) {
      BigDecimal fromEntradas = nz(entradaRepo.sumCantidadByPedidoAndProducto(p, item.getProducto()));
      UnidadVenta u = item.getProducto().getVendePor() != null
          ? item.getProducto().getVendePor()
          : UnidadVenta.LITROS;
      if (u == UnidadVenta.PIEZA) {
        item.setCantidadRecibida(fromEntradas.setScale(0, RoundingMode.HALF_UP));
      } else {
        item.setCantidadRecibida(fromEntradas.setScale(2, RoundingMode.HALF_UP));
      }
    }
    pedidoRepo.save(p);
    aplicarEstadoSegunItems(p);
    ajustarAdelantoSiExcede(pedidoId);
  }

  @Transactional
  public PedidoDto cerrar(Long id) {
    Pedido p = pedidoRepo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    p.setEstado(EstadoPedido.CERRADO);
    return toDto(pedidoRepo.save(p));
  }

  @Transactional
  public void eliminar(Long id) {
    Pedido p = pedidoRepo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    BigDecimal total = nz(entradaRepo.sumTotalByPedidoId(id)).setScale(2, RoundingMode.HALF_UP);
    BigDecimal pagado = nz(abonoRepo.sumMontoByPedidoId(id)).setScale(2, RoundingMode.HALF_UP);
    BigDecimal saldo = total.subtract(pagado);
    if (saldo.compareTo(new BigDecimal("0.009")) > 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "Todavía debes $"
              + saldo.setScale(2, RoundingMode.HALF_UP).toPlainString()
              + " en este pedido. Sáldalo o déjalo a crédito; no lo borres o pierdes el control de la deuda.");
    }
    // Quita pagos/gastos; el stock de entradas se conserva.
    List<PedidoAbono> abonos = abonoRepo.findByPedidoIdOrderByFechaDescIdDesc(id);
    for (PedidoAbono a : abonos) {
      borrarGastoLigado(a);
      abonoRepo.delete(a);
    }
    for (var e : entradaRepo.findByPedidoId(id)) {
      e.setPedido(null);
      entradaRepo.save(e);
    }
    pedidoRepo.delete(p);
  }

  /**
   * Cancela un pedido sin mercancía: no deja entradas ni stock. Si ya hubo recepción, usar {@link #eliminar}.
   */
  @Transactional
  public void cancelar(Long id) {
    Pedido p = pedidoRepo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    List<Entrada> entradas = entradaRepo.findByPedidoId(id);
    if (!entradas.isEmpty()) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "Ya hay mercancía registrada. Usa Eliminar (el stock se queda).");
    }
    Pedido full = pedidoRepo.findByIdWithItems(id).orElse(p);
    boolean algoRecibido = full.getItems().stream()
        .anyMatch(i -> nz(i.getCantidadRecibida()).compareTo(BigDecimal.ZERO) > 0);
    if (algoRecibido) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "Ya hay mercancía registrada. Usa Eliminar (el stock se queda).");
    }
    List<PedidoAbono> abonos = abonoRepo.findByPedidoIdOrderByFechaDescIdDesc(id);
    for (PedidoAbono a : abonos) {
      borrarGastoLigado(a);
      abonoRepo.delete(a);
    }
    pedidoRepo.delete(p);
  }

  @Transactional
  public PedidoDto actualizarCredito(Long id, PedidoCreditoRequest req) {
    Pedido p = pedidoRepo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    p.setFechaLimitePago(req.fechaLimitePago());
    pedidoRepo.save(p);
    return obtener(id);
  }

  @Transactional
  public PedidoDto agregarItem(Long pedidoId, PedidoItemRequest req) {
    Pedido p = pedidoRepo.findByIdWithItems(pedidoId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    if (p.getEstado() == EstadoPedido.CERRADO) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El pedido ya está cerrado");
    }
    agregarOSumarItem(p, req);
    pedidoRepo.save(p);
    aplicarEstadoSegunItems(p);
    return obtener(pedidoId);
  }

  @Transactional
  public PedidoDto actualizarItem(Long pedidoId, Long itemId, PedidoItemRequest req) {
    Pedido p = pedidoRepo.findByIdWithItems(pedidoId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    if (p.getEstado() == EstadoPedido.CERRADO) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El pedido ya está cerrado");
    }
    PedidoItem item = p.getItems().stream()
        .filter(i -> i.getId().equals(itemId))
        .findFirst()
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Producto no está en el pedido"));
    BigDecimal pedida = normalizarCantidad(item.getProducto(), req.cantidad());
    BigDecimal rec = recibido(item);
    if (pedida.compareTo(rec) < 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "No puedes pedir menos de lo ya recibido (" + rec.stripTrailingZeros().toPlainString() + ")");
    }
    item.setCantidadPedida(pedida);
    pedidoRepo.save(p);
    aplicarEstadoSegunItems(p);
    return obtener(pedidoId);
  }

  @Transactional
  public PedidoDto eliminarItem(Long pedidoId, Long itemId) {
    Pedido p = pedidoRepo.findByIdWithItems(pedidoId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    if (p.getEstado() == EstadoPedido.CERRADO) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El pedido ya está cerrado");
    }
    PedidoItem item = p.getItems().stream()
        .filter(i -> i.getId().equals(itemId))
        .findFirst()
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Producto no está en el pedido"));
    if (recibido(item).compareTo(BigDecimal.ZERO) > 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "Ya hay mercancía recibida de «" + item.getProducto().getNombre() + "». No se puede quitar.");
    }
    p.getItems().remove(item);
    item.setPedido(null);
    if (p.getItems().isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El pedido no puede quedarse sin productos");
    }
    pedidoRepo.save(p);
    aplicarEstadoSegunItems(p);
    return obtener(pedidoId);
  }

  @Transactional
  public PedidoDto crearAbono(Long pedidoId, PedidoAbonoRequest req) {
    Pedido p = pedidoRepo.findById(pedidoId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    if (req.fechaLimitePago() != null) {
      p.setFechaLimitePago(req.fechaLimitePago());
      pedidoRepo.save(p);
    }
    BigDecimal total = req.monto().setScale(2, RoundingMode.HALF_UP);
    String notaBase = req.nota() != null && !req.nota().isBlank() ? req.nota().trim() : null;

    if (req.tienePartes()) {
      BigDecimal suma = BigDecimal.ZERO;
      for (PedidoAbonoParteRequest parte : req.partes()) {
        if (parte == null || parte.monto() == null) continue;
        suma = suma.add(parte.monto().setScale(2, RoundingMode.HALF_UP));
      }
      suma = suma.setScale(2, RoundingMode.HALF_UP);
      if (suma.subtract(total).abs().compareTo(new BigDecimal("0.02")) > 0) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST,
            "La suma de las partes ($"
                + suma.toPlainString()
                + ") debe igualar el pago ($"
                + total.toPlainString()
                + ")");
      }
      for (PedidoAbonoParteRequest parte : req.partes()) {
        if (parte == null || parte.monto() == null || parte.monto().compareTo(BigDecimal.ZERO) <= 0) {
          continue;
        }
        BigDecimal m = parte.monto().setScale(2, RoundingMode.HALF_UP);
        if (parte.esMiDinero()) {
          String n = notaBase != null ? notaBase + " · Mi dinero" : "Parte mi dinero";
          registrarPagoSiHay(pedidoId, m, req.fecha(), n, true, null);
        } else {
          String cat = parte.codigoApartado();
          if (cat == null) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "Cada parte debe indicar un apartado o MI_DINERO");
          }
          String n = notaBase != null ? notaBase + " · " + cat : "Parte " + cat;
          registrarPagoSiHay(pedidoId, m, req.fecha(), n, false, cat);
        }
      }
      return obtener(pedidoId);
    }

    if (req.esConDineroPropio()) {
      registrarPagoSiHay(pedidoId, total, req.fecha(), notaBase, true, null);
      return obtener(pedidoId);
    }
    BigDecimal deMiDinero = nz(req.parteDineroPropio()).setScale(2, RoundingMode.HALF_UP);
    if (deMiDinero.compareTo(BigDecimal.ZERO) < 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El monto de tu dinero no puede ser negativo");
    }
    if (deMiDinero.compareTo(total) > 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Tu parte no puede ser mayor al pago total");
    }
    BigDecimal deProductos = total.subtract(deMiDinero).setScale(2, RoundingMode.HALF_UP);
    if (deProductos.compareTo(BigDecimal.ZERO) > 0) {
      String n =
          deMiDinero.compareTo(BigDecimal.ZERO) > 0
              ? (notaBase != null ? notaBase + " · Productos" : "Parte Productos")
              : notaBase;
      registrarPagoSiHay(pedidoId, deProductos, req.fecha(), n, false, CategoriaApartado.PRODUCTOS.name());
    }
    if (deMiDinero.compareTo(BigDecimal.ZERO) > 0) {
      String n =
          deProductos.compareTo(BigDecimal.ZERO) > 0
              ? (notaBase != null ? notaBase + " · Mi dinero" : "Parte mi dinero")
              : notaBase;
      registrarPagoSiHay(pedidoId, deMiDinero, req.fecha(), n, true, null);
    }
    return obtener(pedidoId);
  }

  @Transactional
  public PedidoDto actualizarAbono(Long abonoId, PedidoAbonoRequest req) {
    PedidoAbono a = abonoRepo.findById(abonoId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pago no encontrado"));
    Long pedidoId = a.getPedido().getId();
    BigDecimal total = nz(entradaRepo.sumTotalByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    BigDecimal pagadoOtros = nz(abonoRepo.sumMontoByPedidoId(pedidoId)).subtract(nz(a.getMonto()));
    BigDecimal max = total.subtract(pagadoOtros).setScale(2, RoundingMode.HALF_UP);
    if (req.monto().compareTo(max.add(new BigDecimal("0.01"))) > 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "El pago no puede ser mayor a lo que falta ($" + max.max(BigDecimal.ZERO).toPlainString() + ")");
    }
    BigDecimal nuevo = req.monto().setScale(2, RoundingMode.HALF_UP);
    BigDecimal anterior = nz(a.getMonto()).setScale(2, RoundingMode.HALF_UP);
    if (a.isDesdeAdelanto()) {
      BigDecimal extra = nuevo.subtract(anterior);
      if (extra.compareTo(new BigDecimal("0.009")) > 0) {
        BigDecimal disponible = saldoAdelantoDisponible();
        if (extra.compareTo(disponible.add(new BigDecimal("0.01"))) > 0) {
          throw new ResponseStatusException(
              HttpStatus.BAD_REQUEST,
              "Solo quedan $" + disponible.max(BigDecimal.ZERO).toPlainString() + " de adelanto");
        }
      }
    }
    a.setFecha(req.fecha());
    a.setMonto(nuevo);
    a.setNota(req.nota() != null && !req.nota().isBlank() ? req.nota().trim() : null);
    if (a.isDesdeAdelanto()) {
      abonoRepo.save(a);
      if (req.fechaLimitePago() != null) {
        Pedido p = a.getPedido();
        p.setFechaLimitePago(req.fechaLimitePago());
        pedidoRepo.save(p);
      }
      return obtener(pedidoId);
    }
    if (a.isConDineroPropio()) {
      prestamoAdminService.actualizarPorAbono(a.getId(), req.fecha(), nuevo, a.getNota());
    } else {
      String motivo = motivoGastoSurtir(pedidoId);
      String cat = CategoriaApartado.PRODUCTOS.name();
      if (a.getApartadoId() != null) {
        try {
          ApartadoDto actual = apartadoService.obtener(a.getApartadoId());
          if (actual.categoria() != null && !actual.categoria().isBlank()) {
            cat = actual.categoria();
          }
        } catch (ResponseStatusException ignored) {
          /* se recrea abajo */
        }
      }
      if (a.getApartadoId() != null) {
        try {
          apartadoService.actualizar(
              a.getApartadoId(),
              new ApartadoRequest(
                  req.fecha(),
                  cat,
                  nuevo,
                  TipoMovimientoApartado.GASTO,
                  motivo));
        } catch (ResponseStatusException ex) {
          if (ex.getStatusCode() != HttpStatus.NOT_FOUND) {
            throw ex;
          }
          ApartadoDto gasto =
              apartadoService.crear(
                  new ApartadoRequest(
                      req.fecha(),
                      cat,
                      nuevo,
                      TipoMovimientoApartado.GASTO,
                      motivo));
          a.setApartadoId(gasto.id());
        }
      } else {
        ApartadoDto gasto =
            apartadoService.crear(
                new ApartadoRequest(
                    req.fecha(),
                    cat,
                    nuevo,
                    TipoMovimientoApartado.GASTO,
                    motivo));
        a.setApartadoId(gasto.id());
      }
    }
    abonoRepo.save(a);
    if (req.fechaLimitePago() != null) {
      Pedido p = a.getPedido();
      p.setFechaLimitePago(req.fechaLimitePago());
      pedidoRepo.save(p);
    }
    return obtener(pedidoId);
  }

  @Transactional
  public PedidoDto eliminarAbono(Long abonoId) {
    PedidoAbono a = abonoRepo.findById(abonoId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pago no encontrado"));
    Long pedidoId = a.getPedido().getId();
    if (a.isDesdeAdelanto()) {
      abonoRepo.delete(a);
      return obtener(pedidoId);
    }
    if (a.isConDineroPropio()) {
      prestamoAdminService.borrarPorAbono(a.getId());
    } else {
      borrarGastoLigado(a);
    }
    abonoRepo.delete(a);
    return obtener(pedidoId);
  }

  /** Cubre lo pendiente del pedido con el adelanto disponible (sin volver a sacar dinero). */
  @Transactional
  public PedidoDto aplicarAdelantoAlPedido(Long pedidoId, LocalDate fecha) {
    return aplicarAdelantoAlPedido(pedidoId, fecha, null);
  }

  @Transactional
  public PedidoDto aplicarAdelantoAlPedido(Long pedidoId, LocalDate fecha, BigDecimal montoPedido) {
    BigDecimal disponible = saldoAdelantoDisponible();
    if (disponible.compareTo(new BigDecimal("0.009")) <= 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "No hay adelanto disponible con el proveedor");
    }
    if (montoPedido != null && montoPedido.compareTo(BigDecimal.ZERO) > 0) {
      BigDecimal pedido = montoPedido.setScale(2, RoundingMode.HALF_UP);
      if (pedido.compareTo(disponible.add(new BigDecimal("0.01"))) > 0) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST,
            "Solo hay $" + disponible.toPlainString() + " de adelanto");
      }
    }
    BigDecimal pagadoAntes = nz(abonoRepo.sumMontoByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    aplicarAdelantoAlPedidoInterno(pedidoId, fecha, montoPedido);
    BigDecimal pagadoDespues = nz(abonoRepo.sumMontoByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    if (pagadoDespues.subtract(pagadoAntes).compareTo(new BigDecimal("0.009")) <= 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "No se pudo tomar el adelanto para este pedido");
    }
    return obtener(pedidoId);
  }

  /** Tras un adelanto nuevo: cubre pedidos con deuda, del más viejo al más reciente. */
  @Transactional
  public void aplicarAdelantosAPedidosPendientes(LocalDate fecha) {
    List<Pedido> pedidos = pedidoRepo.findAllByOrderByFechaDescIdDesc();
    pedidos = pedidos.stream()
        .sorted((a, b) -> {
          int c = a.getFecha().compareTo(b.getFecha());
          if (c != 0) return c;
          return Long.compare(a.getId(), b.getId());
        })
        .toList();
    for (Pedido p : pedidos) {
      if (saldoAdelantoDisponible().compareTo(new BigDecimal("0.009")) <= 0) {
        break;
      }
      aplicarAdelantoAlPedidoInterno(p.getId(), fecha, null);
    }
  }

  /** Cuando entra mercancía ligada a un pedido (p. ej. desde Entradas). */
  @Transactional
  public void sincronizarAdelantoPedido(Long pedidoId) {
    if (pedidoId == null) return;
    ajustarAdelantoSiExcede(pedidoId);
    aplicarAdelantoAlPedidoInterno(pedidoId, LocalDate.now(ZONA), null);
  }

  public BigDecimal saldoAdelantoDisponible() {
    BigDecimal adelantado = nz(adelantoRepo.sumMonto()).setScale(2, RoundingMode.HALF_UP);
    BigDecimal aplicado = nz(abonoRepo.sumMontoDesdeAdelanto()).setScale(2, RoundingMode.HALF_UP);
    BigDecimal saldo = adelantado.subtract(aplicado).setScale(2, RoundingMode.HALF_UP);
    return saldo.compareTo(BigDecimal.ZERO) < 0 ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP) : saldo;
  }

  @Transactional
  public void refrescarEstado(Long pedidoId) {
    recalcularRecibidoDesdeEntradas(pedidoId);
  }

  /**
   * Pedido explícito para ligar una entrada: debe incluir el producto y no estar cerrado.
   * Permite sobrerecepción (faltante 0).
   */
  @Transactional(readOnly = true)
  public Optional<Pedido> pedidoParaEntrada(Long productoId, Long pedidoId) {
    if (pedidoId == null || productoId == null) return Optional.empty();
    return pedidoRepo.findByIdWithItems(pedidoId).filter(p ->
        p.getEstado() != EstadoPedido.CERRADO
            && p.getItems().stream().anyMatch(i -> i.getProducto().getId().equals(productoId)));
  }

  /** Resuelve pedido para producto (explícito o el más viejo con faltante). */
  @Transactional(readOnly = true)
  public Optional<Pedido> resolverPedidoParaProducto(Long productoId, Long pedidoIdPreferido) {
    if (pedidoIdPreferido != null) {
      return pedidoParaEntrada(productoId, pedidoIdPreferido);
    }
    List<Pedido> abiertos = pedidoRepo.findByEstadoInOrderByFechaAscIdAsc(
        EnumSet.of(EstadoPedido.ABIERTO, EstadoPedido.PARCIAL));
    for (Pedido p : abiertos) {
      Pedido full = pedidoRepo.findByIdWithItems(p.getId()).orElse(p);
      boolean match = full.getItems().stream().anyMatch(i ->
          i.getProducto().getId().equals(productoId)
              && faltante(i).compareTo(BigDecimal.ZERO) > 0);
      if (match) return Optional.of(full);
    }
    return Optional.empty();
  }

  private void aplicarEstadoSegunItems(Pedido p) {
    boolean algunaRecibida = false;
    boolean algunaFalta = false;
    for (PedidoItem item : p.getItems()) {
      BigDecimal rec = recibido(item);
      if (rec.compareTo(BigDecimal.ZERO) > 0) algunaRecibida = true;
      if (faltante(item).compareTo(BigDecimal.ZERO) > 0) algunaFalta = true;
    }
    if (!algunaFalta) {
      p.setEstado(EstadoPedido.CERRADO);
    } else if (algunaRecibida) {
      p.setEstado(EstadoPedido.PARCIAL);
    } else {
      p.setEstado(EstadoPedido.ABIERTO);
    }
    pedidoRepo.save(p);
  }

  private BigDecimal recibido(PedidoItem item) {
    return nz(item.getCantidadRecibida()).setScale(2, RoundingMode.HALF_UP);
  }

  private BigDecimal faltante(PedidoItem item) {
    BigDecimal fal = item.getCantidadPedida().subtract(recibido(item));
    return fal.compareTo(BigDecimal.ZERO) < 0 ? BigDecimal.ZERO : fal.setScale(2, RoundingMode.HALF_UP);
  }

  private PedidoDto toDto(Pedido p) {
    Pedido full = pedidoRepo.findByIdWithItems(p.getId()).orElse(p);
    List<PedidoItemDto> items = full.getItems().stream().map(i -> {
      Producto prod = i.getProducto();
      UnidadVenta u = prod.getVendePor() != null ? prod.getVendePor() : UnidadVenta.LITROS;
      // Lectura: preferir suma de entradas si el cache quedó viejo (sin escribir).
      BigDecimal fromEntradas = nz(entradaRepo.sumCantidadByPedidoAndProducto(full, prod));
      BigDecimal rec = fromEntradas.max(recibido(i));
      BigDecimal fal = i.getCantidadPedida().subtract(rec);
      if (fal.compareTo(BigDecimal.ZERO) < 0) fal = BigDecimal.ZERO;
      fal = fal.setScale(2, RoundingMode.HALF_UP);
      return new PedidoItemDto(
          i.getId(),
          prod.getId(),
          prod.getNombre(),
          u.name(),
          u.toLabel(),
          i.getCantidadPedida(),
          rec.setScale(2, RoundingMode.HALF_UP),
          fal,
          prod.getPrecioCompra());
    }).toList();
    int conFalta = (int) items.stream().filter(i -> i.cantidadFaltante().compareTo(BigDecimal.ZERO) > 0).count();
    BigDecimal totalProveedor = nz(entradaRepo.sumTotalByPedidoId(full.getId())).setScale(2, RoundingMode.HALF_UP);
    List<PedidoAbonoDto> abonos = abonoRepo.findByPedidoIdOrderByFechaDescIdDesc(full.getId()).stream()
        .map(a -> new PedidoAbonoDto(
            a.getId(),
            full.getId(),
            a.getFecha(),
            nz(a.getMonto()).setScale(2, RoundingMode.HALF_UP),
            a.getNota(),
            a.isConDineroPropio(),
            categoriaDeAbono(a),
            a.isDesdeAdelanto()))
        .toList();
    // Solo cuenta como pagado lo registrado en abonos. Mercancía sin pagos = deuda
    // (aunque aún no hayan puesto fecha de crédito).
    BigDecimal totalPagado = abonos.stream()
        .map(PedidoAbonoDto::monto)
        .reduce(BigDecimal.ZERO, BigDecimal::add)
        .setScale(2, RoundingMode.HALF_UP);
    BigDecimal saldo = totalProveedor.subtract(totalPagado).setScale(2, RoundingMode.HALF_UP);
    if (saldo.compareTo(BigDecimal.ZERO) < 0) {
      saldo = BigDecimal.ZERO;
    }
    boolean tieneEntradas = !entradaRepo.findByPedidoId(full.getId()).isEmpty()
        || items.stream().anyMatch(i -> i.cantidadRecibida().compareTo(BigDecimal.ZERO) > 0);
    Long numero = full.getNumero() != null ? full.getNumero() : full.getId();
    return new PedidoDto(
        full.getId(),
        numero,
        full.getFecha(),
        full.getEstado().name(),
        full.getPeriodoDesde(),
        full.getPeriodoHasta(),
        full.getDiasCobertura(),
        full.getPorcentajeExtra(),
        full.getNota(),
        full.getFechaLimitePago(),
        totalProveedor,
        totalPagado,
        saldo,
        items.size(),
        conFalta,
        tieneEntradas,
        items,
        abonos);
  }

  private void registrarPagoSiHay(Long pedidoId, BigDecimal monto, LocalDate fecha, String nota) {
    registrarPagoSiHay(pedidoId, monto, fecha, nota, false, CategoriaApartado.PRODUCTOS.name());
  }

  private void registrarPagoSiHay(
      Long pedidoId, BigDecimal monto, LocalDate fecha, String nota, boolean conDineroPropio) {
    registrarPagoSiHay(
        pedidoId,
        monto,
        fecha,
        nota,
        conDineroPropio,
        conDineroPropio ? null : CategoriaApartado.PRODUCTOS.name());
  }

  private void registrarPagoSiHay(
      Long pedidoId,
      BigDecimal monto,
      LocalDate fecha,
      String nota,
      boolean conDineroPropio,
      String categoriaApartado) {
    if (monto == null || monto.compareTo(BigDecimal.ZERO) <= 0) {
      return;
    }
    BigDecimal pago = monto.setScale(2, RoundingMode.HALF_UP);
    BigDecimal total = nz(entradaRepo.sumTotalByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    BigDecimal pagado = nz(abonoRepo.sumMontoByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    BigDecimal max = total.subtract(pagado);
    if (max.compareTo(BigDecimal.ZERO) <= 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Este pedido ya está saldado");
    }
    if (pago.compareTo(max) > 0) {
      pago = max;
    }
    Pedido p = pedidoRepo.findByIdWithItems(pedidoId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido no encontrado"));
    LocalDate f = fecha != null ? fecha : LocalDate.now(ZONA);
    String motivo = motivoGastoSurtir(p);
    PedidoAbono a = new PedidoAbono();
    a.setPedido(p);
    a.setFecha(f);
    a.setMonto(pago);
    a.setConDineroPropio(conDineroPropio);
    if (nota != null && !nota.isBlank()) {
      a.setNota(nota.trim());
    } else if (conDineroPropio) {
      a.setNota("Mi dinero · " + motivo);
    } else {
      a.setNota("Surtir · " + motivo);
    }
    if (!conDineroPropio) {
      String cat =
          categoriaApartado != null && !categoriaApartado.isBlank()
              ? categoriaApartado.trim()
              : CategoriaApartado.PRODUCTOS.name();
      ApartadoDto gasto =
          apartadoService.crear(
              new ApartadoRequest(
                  f,
                  cat,
                  pago,
                  TipoMovimientoApartado.GASTO,
                  motivo));
      a.setApartadoId(gasto.id());
    }
    abonoRepo.save(a);
    if (conDineroPropio) {
      prestamoAdminService.registrarPrestamoPorAbono(pedidoId, a.getId(), f, pago, a.getNota());
    }
  }

  private void borrarGastoLigado(PedidoAbono a) {
    if (a.getApartadoId() == null) return;
    try {
      apartadoService.eliminar(a.getApartadoId());
    } catch (ResponseStatusException ex) {
      if (ex.getStatusCode() != HttpStatus.NOT_FOUND) {
        throw ex;
      }
    }
    a.setApartadoId(null);
  }

  private void aplicarAdelantoAlPedidoInterno(Long pedidoId, LocalDate fecha, BigDecimal montoPedido) {
    if (pedidoId == null) return;
    BigDecimal disponible = saldoAdelantoDisponible();
    if (disponible.compareTo(new BigDecimal("0.009")) <= 0) return;
    BigDecimal total = nz(entradaRepo.sumTotalByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    if (total.compareTo(BigDecimal.ZERO) <= 0) return;
    BigDecimal pagado = nz(abonoRepo.sumMontoByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    BigDecimal falta = total.subtract(pagado).setScale(2, RoundingMode.HALF_UP);
    if (falta.compareTo(new BigDecimal("0.009")) <= 0) return;
    BigDecimal aplicar = falta.min(disponible).setScale(2, RoundingMode.HALF_UP);
    if (montoPedido != null && montoPedido.compareTo(BigDecimal.ZERO) > 0) {
      aplicar = aplicar.min(montoPedido.setScale(2, RoundingMode.HALF_UP));
    }
    if (aplicar.compareTo(new BigDecimal("0.009")) <= 0) return;
    Pedido p = pedidoRepo.findById(pedidoId).orElse(null);
    if (p == null) return;
    PedidoAbono a = new PedidoAbono();
    a.setPedido(p);
    a.setFecha(fecha != null ? fecha : LocalDate.now(ZONA));
    a.setMonto(aplicar);
    a.setDesdeAdelanto(true);
    a.setConDineroPropio(false);
    a.setNota("Tomado del adelanto al proveedor");
    abonoRepo.save(a);
  }

  /** Si bajó la mercancía, regresa al adelanto lo que ya no cubre el pedido. */
  private void ajustarAdelantoSiExcede(Long pedidoId) {
    if (pedidoId == null) return;
    BigDecimal total = nz(entradaRepo.sumTotalByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    BigDecimal pagado = nz(abonoRepo.sumMontoByPedidoId(pedidoId)).setScale(2, RoundingMode.HALF_UP);
    BigDecimal exceso = pagado.subtract(total).setScale(2, RoundingMode.HALF_UP);
    if (exceso.compareTo(new BigDecimal("0.009")) <= 0) return;
    List<PedidoAbono> abonos = abonoRepo.findByPedidoIdOrderByFechaDescIdDesc(pedidoId);
    for (PedidoAbono a : abonos) {
      if (exceso.compareTo(new BigDecimal("0.009")) <= 0) break;
      if (!a.isDesdeAdelanto()) continue;
      BigDecimal monto = nz(a.getMonto()).setScale(2, RoundingMode.HALF_UP);
      if (monto.compareTo(exceso) <= 0) {
        exceso = exceso.subtract(monto);
        abonoRepo.delete(a);
      } else {
        a.setMonto(monto.subtract(exceso).setScale(2, RoundingMode.HALF_UP));
        abonoRepo.save(a);
        exceso = BigDecimal.ZERO;
      }
    }
  }

  private String categoriaDeAbono(PedidoAbono a) {
    if (a.isDesdeAdelanto()) return "ADELANTO";
    if (a.isConDineroPropio()) return null;
    if (a.getApartadoId() == null) return CategoriaApartado.PRODUCTOS.name();
    try {
      return apartadoService.obtener(a.getApartadoId()).categoria();
    } catch (ResponseStatusException ex) {
      return CategoriaApartado.PRODUCTOS.name();
    }
  }

  /** Tras guardar mercancía sin pago, el saldo queda a crédito; la fecha la elige el usuario en Surtir. */
  private void activarCreditoSiHayDeudaSinPagos(Long pedidoId) {
    // Antes se forzaba fechaLimite = hoy; eso ocultaba el crédito real («puedo pagar hasta»).
  }

  /** Motivo del gasto según departamentos del pedido (recibidos; si no hay, todos). */
  private String motivoGastoSurtir(Long pedidoId) {
    Pedido p = pedidoRepo.findByIdWithItems(pedidoId).orElse(null);
    return p == null ? "productos" : motivoGastoSurtir(p);
  }

  private String motivoGastoSurtir(Pedido p) {
    boolean limpia = false;
    boolean jarceria = false;
    List<PedidoItem> base = p.getItems().stream()
        .filter(i -> recibido(i).compareTo(BigDecimal.ZERO) > 0)
        .toList();
    if (base.isEmpty()) {
      base = p.getItems();
    }
    for (PedidoItem item : base) {
      Producto prod = item.getProducto();
      DepartamentoProducto d = prod.getDepartamento();
      if (d == null) {
        d = DepartamentoProducto.inferir(prod.getVendePor(), prod.getNombre());
      }
      if (d == DepartamentoProducto.JARCERIA) {
        jarceria = true;
      } else {
        limpia = true;
      }
    }
    if (limpia && jarceria) return "Productos y jarcería";
    if (jarceria) return "Jarcería";
    return "Productos";
  }

  private void agregarOSumarItem(Pedido pedido, PedidoItemRequest linea) {
    if (linea.cantidad() == null || linea.cantidad().compareTo(BigDecimal.ZERO) <= 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La cantidad debe ser mayor a 0");
    }
    Producto producto = productoRepo.findById(linea.productoId())
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Producto no encontrado"));
    if (!producto.isActivo()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Producto inactivo: " + producto.getNombre());
    }
    BigDecimal pedida = normalizarCantidad(producto, linea.cantidad());
    for (PedidoItem existente : pedido.getItems()) {
      if (existente.getProducto().getId().equals(producto.getId())) {
        existente.setCantidadPedida(existente.getCantidadPedida().add(pedida));
        return;
      }
    }
    PedidoItem item = new PedidoItem();
    item.setProducto(producto);
    item.setCantidadRecibida(BigDecimal.ZERO);
    item.setCantidadPedida(pedida);
    pedido.addItem(item);
  }

  private BigDecimal normalizarCantidad(Producto producto, BigDecimal cantidad) {
    UnidadVenta u = producto.getVendePor() != null ? producto.getVendePor() : UnidadVenta.LITROS;
    return u == UnidadVenta.PIEZA
        ? cantidad.setScale(0, RoundingMode.CEILING)
        : cantidad.setScale(2, RoundingMode.HALF_UP);
  }

  private static BigDecimal nz(BigDecimal v) {
    return v == null ? BigDecimal.ZERO : v;
  }
}
