package com.productoslimpieza.service;

import com.productoslimpieza.domain.DepartamentoProducto;
import com.productoslimpieza.domain.MargenConfig;
import com.productoslimpieza.domain.Producto;
import com.productoslimpieza.domain.TipoVenta;
import com.productoslimpieza.domain.UnidadVenta;
import com.productoslimpieza.repo.AjusteInventarioRepository;
import com.productoslimpieza.repo.EntradaRepository;
import com.productoslimpieza.repo.PedidoItemRepository;
import com.productoslimpieza.repo.PrecioHistoricoRepository;
import com.productoslimpieza.repo.ProductoRepository;
import com.productoslimpieza.repo.ProduccionRepository;
import com.productoslimpieza.repo.TraspasoLineaRepository;
import com.productoslimpieza.repo.VentaRepository;
import com.productoslimpieza.tenant.TenantGuard;
import com.productoslimpieza.util.NombreNatural;
import com.productoslimpieza.web.dto.InventarioDto;
import com.productoslimpieza.web.dto.ProductoRequest;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class InventarioService {

  private static final ZoneId ZONA = ZoneId.of("America/Mexico_City");

  private static final List<TipoVenta> TIPOS_SALIDA_UNIDADES =
      List.of(TipoVenta.LITROS, TipoVenta.PIEZA, TipoVenta.MUESTRA, TipoVenta.CASA, TipoVenta.MAYOREO);

  private final ProductoRepository productoRepo;
  private final EntradaRepository entradaRepo;
  private final VentaRepository ventaRepo;
  private final ProduccionRepository produccionRepo;
  private final TraspasoLineaRepository traspasoLineaRepo;
  private final AjusteInventarioRepository ajusteRepo;
  private final PedidoItemRepository pedidoItemRepo;
  private final PrecioHistoricoRepository precioHistoricoRepo;
  private final PrecioService precioService;
  /** Para quitar de promociones un producto que se borra. */
  private final PromocionService promocionService;
  private final PrecioHistoricoService precioHistoricoService;
  private final MargenService margenService;

  public InventarioService(
      ProductoRepository productoRepo,
      EntradaRepository entradaRepo,
      VentaRepository ventaRepo,
      ProduccionRepository produccionRepo,
      TraspasoLineaRepository traspasoLineaRepo,
      AjusteInventarioRepository ajusteRepo,
      PedidoItemRepository pedidoItemRepo,
      PrecioHistoricoRepository precioHistoricoRepo,
      PrecioService precioService,
      PrecioHistoricoService precioHistoricoService,
      MargenService margenService,
      PromocionService promocionService) {
    this.productoRepo = productoRepo;
    this.entradaRepo = entradaRepo;
    this.ventaRepo = ventaRepo;
    this.produccionRepo = produccionRepo;
    this.traspasoLineaRepo = traspasoLineaRepo;
    this.ajusteRepo = ajusteRepo;
    this.pedidoItemRepo = pedidoItemRepo;
    this.precioHistoricoRepo = precioHistoricoRepo;
    this.precioService = precioService;
    this.precioHistoricoService = precioHistoricoService;
    this.margenService = margenService;
    this.promocionService = promocionService;
  }

  @Transactional
  public List<InventarioDto> listar() {
    // Prod: si lo quitaron de Armar, el pendiente viejo seguía en BD y el badge no se iba.
    limpiarPendientesFueraDeListaArmar();

    MargenConfig margen = margenService.getConfig();
    List<Producto> productos = productoRepo.findByActivoTrueOrderByNombreAsc();
    if (productos.isEmpty()) {
      return List.of();
    }

    LocalDate hoy = LocalDate.now(ZONA);
    Map<Long, BigDecimal> precios = toMap(precioHistoricoRepo.findPreciosVigentesGroupByProducto(hoy));
    Map<Long, BigDecimal> entradas = toMap(entradaRepo.sumCantidadGroupByProducto());
    Map<Long, BigDecimal> producido = toMap(produccionRepo.sumResultadoGroupByProducto());
    Map<Long, BigDecimal> consumidoLineas = toMap(produccionRepo.sumInsumoLineasGroupByProducto());
    Map<Long, BigDecimal> consumidoLegacy = toMap(produccionRepo.sumInsumoLegacyGroupByProducto());
    Map<Long, BigDecimal> traspasos = toMap(traspasoLineaRepo.sumCantidadGroupByProducto());
    Map<Long, BigDecimal> ajustes = toMap(ajusteRepo.sumCantidadGroupByProducto());
    Map<Long, BigDecimal> salidas = toMap(ventaRepo.sumCantidadGroupByProductoAndTipos(TIPOS_SALIDA_UNIDADES));
    Map<Long, BigDecimal> pesos = toMap(ventaRepo.sumCantidadGroupByProductoAndTipo(TipoVenta.PESOS));
    Map<Long, BigDecimal> casa = toMap(ventaRepo.sumCantidadGroupByProductoAndTipo(TipoVenta.CASA));

    return productos.stream()
        .map(
            p ->
                toDtoBulk(
                    p,
                    margen,
                    precios,
                    entradas,
                    producido,
                    consumidoLineas,
                    consumidoLegacy,
                    traspasos,
                    ajustes,
                    salidas,
                    pesos,
                    casa))
        .sorted(Comparator.comparing(InventarioDto::nombre, NombreNatural.comparator()))
        .toList();
  }

  /** Recalcula mayoreo (≥5 / ≥10) como descuento sobre menudeo. No toca menudeo. */
  @Transactional
  public void aplicarPreciosDesdeMargenes(MargenConfig margen) {
    for (Producto p : productoRepo.findByActivoTrueOrderByNombreAsc()) {
      BigDecimal compra = nz(p.getPrecioCompra());
      if (compra.compareTo(BigDecimal.ZERO) <= 0) {
        continue;
      }
      aplicarMayoreoDesdeMenudeo(p, margen);
      productoRepo.save(p);
    }
  }

  @Transactional
  public InventarioDto crear(ProductoRequest req) {
    String nombre = req.nombre().trim();
    Optional<Producto> existente = productoRepo.findByNombreIgnoreCase(nombre);
    if (existente.isPresent()) {
      Producto previo = existente.get();
      if (previo.isActivo()) {
        throw new ResponseStatusException(HttpStatus.CONFLICT, "Ya existe un producto con ese nombre");
      }
      // Reactivar producto dado de baja (conserva su historial).
      MargenConfig margen = margenService.getConfig();
      previo.setActivo(true);
      previo.setNombre(nombre);
      if (req.precioCompra() != null) {
        previo.setPrecioCompra(nz(req.precioCompra()));
      }
      if (req.cantidadInicial() != null) {
        previo.setCantidadInicial(nz(req.cantidadInicial()));
      }
      if (req.vendePor() != null) {
        previo.setVendePor(req.vendePor());
      }
      previo.setDepartamento(resolverDepartamento(req, previo.getVendePor(), nombre));
      aplicarFlagsBaston(previo, req);
      aplicarBastonAlCrear(previo, req);
      validarPreciosVsCompra(previo.getPrecioCompra(), req);
      previo = productoRepo.save(previo);
      if (req.precioVenta() != null) {
        LocalDate fecha = req.fechaVigenciaPrecio() != null ? req.fechaVigenciaPrecio() : LocalDate.now(ZONA);
        precioHistoricoService.crearDirecto(previo, fecha, req.precioVenta());
      }
      aplicarMayoreoTrasMenudeo(previo, margen, req);
      previo = productoRepo.save(previo);
      return toDto(previo, margen);
    }
    MargenConfig margen = margenService.getConfig();
    Producto p = new Producto();
    p.setNombre(nombre);
    p.setPrecioCompra(nz(req.precioCompra()));
    p.setCantidadInicial(nz(req.cantidadInicial()));
    UnidadVenta vendePor = req.vendePor() != null ? req.vendePor() : UnidadVenta.LITROS;
    p.setVendePor(vendePor);
    p.setDepartamento(resolverDepartamento(req, vendePor, nombre));
    p.setActivo(true);
    aplicarFlagsBaston(p, req);
    aplicarBastonAlCrear(p, req);
    validarPreciosVsCompra(p.getPrecioCompra(), req);
    p = productoRepo.save(p);
    LocalDate fecha = req.fechaVigenciaPrecio() != null ? req.fechaVigenciaPrecio() : null;
    if (req.precioVenta() != null) {
      if (fecha == null || fecha.equals(LocalDate.now(ZONA))) {
        fecha = precioHistoricoService.fechaVigenciaActual(p).orElse(fecha);
      }
      if (fecha == null) {
        fecha = LocalDate.now(ZONA);
      }
      precioHistoricoService.crearDirecto(p, fecha, req.precioVenta());
    }
    aplicarMayoreoTrasMenudeo(p, margen, req);
    p = productoRepo.save(p);
    // Los % mín/máx solo alimentan columnas sugeridas; no crean menudeo automático.
    return toDto(p, margen);
  }

  @Transactional
  public InventarioDto actualizar(Long id, ProductoRequest req) {
    Producto p = productoRepo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Producto no encontrado"));
    TenantGuard.assertOwned(p);
    productoRepo.findByNombreIgnoreCase(req.nombre().trim()).ifPresent(other -> {
      if (!other.getId().equals(id)) {
        throw new ResponseStatusException(HttpStatus.CONFLICT, "Ya existe un producto con ese nombre");
      }
    });
    MargenConfig margen = margenService.getConfig();
    BigDecimal compraAnterior = p.getPrecioCompra();
    p.setNombre(req.nombre().trim());
    if (req.precioCompra() != null) {
      p.setPrecioCompra(req.precioCompra());
    }
    if (req.cantidadInicial() != null) {
      p.setCantidadInicial(req.cantidadInicial());
    }
    if (req.vendePor() != null) {
      p.setVendePor(req.vendePor());
    }
    if (req.departamento() != null) {
      p.setDepartamento(req.departamento());
    }
    aplicarFlagsBaston(p, req);
    validarPreciosVsCompra(p.getPrecioCompra(), req);
    // Mayoreo manual; si no viene y hay menudeo/compra, recalcular descuento s/ menudeo
    if (req.precioMayoreo5() != null || req.precioMayoreo10() != null) {
      if (req.precioMayoreo5() != null) {
        p.setPrecioMayoreo5(pesoEntero(req.precioMayoreo5()));
      }
      if (req.precioMayoreo10() != null) {
        p.setPrecioMayoreo10(pesoEntero(req.precioMayoreo10()));
      }
      asegurarMayoreoNoBajoCompra(p);
    } else if (req.precioCompra() != null || req.precioVenta() != null) {
      // se aplica abajo tras guardar menudeo
    }
    p = productoRepo.save(p);
    if (req.precioCompra() != null && esProductoBastonUsadoEnArmar(p)) {
      recalcularCompraTrasCambioPrecioBaston(p, compraAnterior, p.getPrecioCompra());
    }
    if (req.precioVenta() != null) {
      LocalDate fecha = req.fechaVigenciaPrecio() != null
          ? req.fechaVigenciaPrecio()
          : LocalDate.now(ZONA);
      precioHistoricoService.crearDirecto(p, fecha, req.precioVenta());
    }
    if (req.precioMayoreo5() == null && req.precioMayoreo10() == null
        && (req.precioCompra() != null || req.precioVenta() != null)) {
      aplicarMayoreoDesdeMenudeo(p, margen);
      p = productoRepo.save(p);
    }
    return toDto(p, margen);
  }

  /**
   * Quita el producto del inventario operativo (activo=false).
   * Ventas, entradas, traspasos, preparaciones y precios históricos se conservan.
   * Solo borra de verdad si no tiene ningún historial ligado.
   */
  @Transactional
  public void eliminar(Long id) {
    Producto p = productoRepo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Producto no encontrado"));
    TenantGuard.assertOwned(p);
    boolean conHistorial =
        ventaRepo.countByProducto(p) > 0
            || entradaRepo.countByProducto(p) > 0
            || traspasoLineaRepo.countByProducto(p) > 0
            || produccionRepo.countByProductoResultado(p) > 0
            || produccionRepo.countByProductoInsumo(p) > 0
            || ajusteRepo.countByProducto(p) > 0
            || pedidoItemRepo.countByProducto(p) > 0;
    if (conHistorial) {
      p.setActivo(false);
      productoRepo.save(p);
      return;
    }
    precioHistoricoService.eliminarPorProducto(p);
    promocionService.eliminarPorProducto(p);
    productoRepo.delete(p);
  }

  /**
   * Mayoreo = menudeo con descuento %. Nunca por debajo de la compra.
   * Si no hay % configurado o no hay menudeo, no cambia.
   */
  private void aplicarMayoreoDesdeMenudeo(Producto p, MargenConfig margen) {
    BigDecimal compra = nz(p.getPrecioCompra());
    BigDecimal menudeo = nz(precioService.precioHoy(p));
    if (menudeo.compareTo(BigDecimal.ZERO) <= 0) {
      return;
    }
    if (margen.getMargenMayoreo5() != null) {
      p.setPrecioMayoreo5(
          noBajoCompra(conDescuentoEntero(menudeo, margen.getMargenMayoreo5()), compra));
    }
    if (margen.getMargenMayoreo10() != null) {
      p.setPrecioMayoreo10(
          noBajoCompra(conDescuentoEntero(menudeo, margen.getMargenMayoreo10()), compra));
    }
    asegurarMayoreoNoBajoCompra(p);
  }

  private void aplicarMayoreoTrasMenudeo(Producto p, MargenConfig margen, ProductoRequest req) {
    if (req.precioMayoreo5() != null || req.precioMayoreo10() != null) {
      if (req.precioMayoreo5() != null) {
        p.setPrecioMayoreo5(pesoEntero(req.precioMayoreo5()));
      }
      if (req.precioMayoreo10() != null) {
        p.setPrecioMayoreo10(pesoEntero(req.precioMayoreo10()));
      }
      asegurarMayoreoNoBajoCompra(p);
      return;
    }
    aplicarMayoreoDesdeMenudeo(p, margen);
  }

  private void validarPreciosVsCompra(BigDecimal compraRaw, ProductoRequest req) {
    BigDecimal compra = nz(compraRaw);
    if (compra.compareTo(BigDecimal.ZERO) <= 0) {
      return;
    }
    if (req.precioVenta() != null && req.precioVenta().compareTo(compra) < 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "El menudeo no puede ser menor al precio de compra");
    }
    if (req.precioMayoreo5() != null && req.precioMayoreo5().compareTo(compra) < 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "El mayoreo ≥5 no puede ser menor al precio de compra");
    }
    if (req.precioMayoreo10() != null && req.precioMayoreo10().compareTo(compra) < 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "El mayoreo ≥10 no puede ser menor al precio de compra");
    }
  }

  private void asegurarMayoreoNoBajoCompra(Producto p) {
    BigDecimal compra = nz(p.getPrecioCompra());
    if (compra.compareTo(BigDecimal.ZERO) <= 0) {
      return;
    }
    if (p.getPrecioMayoreo5() != null && p.getPrecioMayoreo5().compareTo(compra) < 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "El mayoreo ≥5 no puede ser menor al precio de compra");
    }
    if (p.getPrecioMayoreo10() != null && p.getPrecioMayoreo10().compareTo(compra) < 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "El mayoreo ≥10 no puede ser menor al precio de compra");
    }
  }

  /** Menudeo sugerido / mayoreo: pesos enteros. */
  private static BigDecimal conMargenEntero(BigDecimal compra, BigDecimal margen) {
    return pesoEntero(compra.multiply(BigDecimal.ONE.add(nz(margen))));
  }

  /** Descuento fracción (0.20 = 20%) sobre menudeo → pesos enteros. */
  private static BigDecimal conDescuentoEntero(BigDecimal menudeo, BigDecimal descuento) {
    return pesoEntero(menudeo.multiply(BigDecimal.ONE.subtract(nz(descuento))));
  }

  private static BigDecimal noBajoCompra(BigDecimal precio, BigDecimal compra) {
    if (precio == null) {
      return null;
    }
    if (compra == null || compra.compareTo(BigDecimal.ZERO) <= 0) {
      return precio;
    }
    if (precio.compareTo(compra) >= 0) {
      return precio;
    }
    return compra.setScale(0, RoundingMode.CEILING);
  }

  /** Peso entero: 45.01→45, 45.50→46, 45.67→46. */
  private static BigDecimal pesoEntero(BigDecimal valor) {
    if (valor == null) return null;
    return valor.setScale(0, RoundingMode.HALF_UP);
  }

  private InventarioDto toDto(Producto p, MargenConfig margen) {
    BigDecimal venta = precioService.precioHoy(p);
    BigDecimal stock = stockActual(p);
    BigDecimal casa = nz(ventaRepo.sumCantidadByProductoAndTipo(p, TipoVenta.CASA));
    asegurarCompraFinalConBaston(p, stock);
    return toDtoValues(p, margen, venta, stock, casa);
  }

  private InventarioDto toDtoBulk(
      Producto p,
      MargenConfig margen,
      Map<Long, BigDecimal> precios,
      Map<Long, BigDecimal> entradas,
      Map<Long, BigDecimal> producido,
      Map<Long, BigDecimal> consumidoLineas,
      Map<Long, BigDecimal> consumidoLegacy,
      Map<Long, BigDecimal> traspasos,
      Map<Long, BigDecimal> ajustes,
      Map<Long, BigDecimal> salidas,
      Map<Long, BigDecimal> pesos,
      Map<Long, BigDecimal> casaMap) {
    Long id = p.getId();
    BigDecimal venta = precios.getOrDefault(id, BigDecimal.ZERO);
    BigDecimal consumidoPrep =
        consumidoLineas.getOrDefault(id, BigDecimal.ZERO).add(consumidoLegacy.getOrDefault(id, BigDecimal.ZERO));
    BigDecimal pesosAmt = pesos.getOrDefault(id, BigDecimal.ZERO);
    BigDecimal equivPesos = BigDecimal.ZERO;
    if (venta.compareTo(BigDecimal.ZERO) > 0 && pesosAmt.compareTo(BigDecimal.ZERO) > 0) {
      equivPesos = pesosAmt.divide(venta, 4, RoundingMode.HALF_UP);
    }
    BigDecimal stock =
        nz(p.getCantidadInicial())
            .add(entradas.getOrDefault(id, BigDecimal.ZERO))
            .add(producido.getOrDefault(id, BigDecimal.ZERO))
            .add(ajustes.getOrDefault(id, BigDecimal.ZERO))
            .subtract(consumidoPrep)
            .subtract(traspasos.getOrDefault(id, BigDecimal.ZERO))
            .subtract(salidas.getOrDefault(id, BigDecimal.ZERO))
            .subtract(equivPesos)
            .setScale(2, RoundingMode.HALF_UP);
    asegurarCompraFinalConBaston(p, stock);
    return toDtoValues(p, margen, venta, stock, casaMap.getOrDefault(id, BigDecimal.ZERO));
  }

  /**
   * Lista Armar: compra de catálogo = cabeza + bastón (precio final para márgenes / COGS).
   * Repara filas viejas que se quedaron en solo-cabeza.
   */
  private void asegurarCompraFinalConBaston(Producto p, BigDecimal stock) {
    if (p == null || !p.isUsaBaston()) {
      return;
    }
    BigDecimal costoB;
    try {
      costoB = costoBastonPorUnidad(p);
    } catch (ResponseStatusException ex) {
      return;
    }
    if (costoB.compareTo(BigDecimal.ZERO) <= 0) {
      return;
    }
    if (compraIncluyeBaston(p, stock)) {
      return;
    }
    BigDecimal cabeza = resolverPrecioCabeza(p, stock);
    BigDecimal finalCompra = cabeza.add(costoB).setScale(4, RoundingMode.HALF_UP);
    if (casiIgual(nz(p.getPrecioCompra()), finalCompra)) {
      return;
    }
    p.setPrecioCompra(finalCompra);
    productoRepo.save(p);
  }

  private InventarioDto toDtoValues(
      Producto p, MargenConfig margen, BigDecimal venta, BigDecimal stock, BigDecimal casa) {
    // Compra efectiva: en lista Armar siempre cabeza+bastón (márgenes sobre el costo listo).
    BigDecimal compra = nz(p.getPrecioCompra());
    if (p.isUsaBaston()) {
      try {
        BigDecimal costoB = costoBastonPorUnidad(p);
        if (costoB.compareTo(BigDecimal.ZERO) > 0) {
          BigDecimal cabeza = resolverPrecioCabeza(p, stock);
          compra = cabeza.add(costoB).setScale(4, RoundingMode.HALF_UP);
        }
      } catch (ResponseStatusException ignored) {
        /* sin bastón configurado */
      }
    }
    BigDecimal margenMin = nz(margen.getMargenMin());
    BigDecimal margenMax = nz(margen.getMargenMax());
    BigDecimal min = conMargenEntero(compra, margenMin);
    BigDecimal max = conMargenEntero(compra, margenMax);
    BigDecimal mayoreo5 =
        pesoEntero(
            p.getPrecioMayoreo5() != null
                ? p.getPrecioMayoreo5()
                : (margen.getMargenMayoreo5() != null && venta.compareTo(BigDecimal.ZERO) > 0
                    ? noBajoCompra(conDescuentoEntero(venta, margen.getMargenMayoreo5()), compra)
                    : null));
    BigDecimal mayoreo10 =
        pesoEntero(
            p.getPrecioMayoreo10() != null
                ? p.getPrecioMayoreo10()
                : (margen.getMargenMayoreo10() != null && venta.compareTo(BigDecimal.ZERO) > 0
                    ? noBajoCompra(conDescuentoEntero(venta, margen.getMargenMayoreo10()), compra)
                    : null));

    BigDecimal casaMonto = nz(casa).multiply(compra).setScale(2, RoundingMode.HALF_UP);

    BigDecimal ganancia = BigDecimal.ZERO;
    if (venta.compareTo(BigDecimal.ZERO) > 0) {
      ganancia =
          venta
              .subtract(compra)
              .divide(venta, 4, RoundingMode.HALF_UP)
              .multiply(new BigDecimal("100"))
              .setScale(2, RoundingMode.HALF_UP);
    }

    boolean bajoMinimo = venta.compareTo(BigDecimal.ZERO) > 0 && venta.compareTo(min) < 0;
    boolean enMinimo = venta.compareTo(BigDecimal.ZERO) > 0 && venta.compareTo(min) == 0;
    // Escobas/jaladores de Armar se venden por pieza (aunque en BD hayan quedado como litros).
    UnidadVenta vendePor = p.getVendePor() != null ? p.getVendePor() : UnidadVenta.LITROS;
    if (p.isUsaBaston() && !p.isEsBaston()) {
      vendePor = UnidadVenta.PIEZA;
    }
    DepartamentoProducto depto =
        p.getDepartamento() != null
            ? p.getDepartamento()
            : DepartamentoProducto.inferir(vendePor, p.getNombre());

    // Fuera de lista Armar no hay «sin armar» (aunque quede basura en BD).
    BigDecimal pend = p.isUsaBaston() ? nz(p.getPendienteArmar()) : BigDecimal.ZERO;
    BigDecimal stockArmado =
        stock.subtract(pend).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);

    BigDecimal compraCabeza = compra;
    BigDecimal minCabeza = min;
    BigDecimal maxCabeza = max;
    if (p.isUsaBaston()) {
      try {
        compraCabeza = resolverPrecioCabeza(p, stock).setScale(4, RoundingMode.HALF_UP);
        minCabeza = conMargenEntero(compraCabeza, margenMin);
        maxCabeza = conMargenEntero(compraCabeza, margenMax);
      } catch (ResponseStatusException ignored) {
        /* sin bastón configurado */
      }
    }

    return new InventarioDto(
        p.getId(),
        p.getNombre(),
        venta,
        mayoreo5,
        mayoreo10,
        compra,
        min,
        max,
        nz(p.getCantidadInicial()),
        stock,
        nz(casa),
        casaMonto,
        ganancia,
        bajoMinimo,
        enMinimo,
        vendePor,
        vendePor.toLabel(),
        depto,
        depto.toLabel(),
        p.isEsBaston(),
        p.isUsaBaston(),
        p.getBastonesPorUnidad() != null ? p.getBastonesPorUnidad() : BigDecimal.ONE,
        p.getBastonProductoId(),
        pend,
        stockArmado,
        compraCabeza,
        minCabeza,
        maxCabeza);
  }

  /** Quita pendientes huérfanos de productos que ya no están en la lista Armar. */
  private void limpiarPendientesFueraDeListaArmar() {
    for (Producto p : productoRepo.findByActivoTrueOrderByNombreAsc()) {
      boolean cambio = false;
      if (!p.isUsaBaston() && nz(p.getPendienteArmar()).compareTo(BigDecimal.ZERO) > 0) {
        p.setPendienteArmar(BigDecimal.ZERO);
        cambio = true;
      }
      // Armar (escoba/jalador): corregir vendePor si quedó en litros.
      if (p.isUsaBaston() && !p.isEsBaston() && p.getVendePor() != UnidadVenta.PIEZA) {
        p.setVendePor(UnidadVenta.PIEZA);
        cambio = true;
      }
      if (cambio) {
        productoRepo.save(p);
      }
    }
  }

  private static Map<Long, BigDecimal> toMap(List<Object[]> rows) {
    Map<Long, BigDecimal> map = new HashMap<>();
    if (rows == null) return map;
    for (Object[] row : rows) {
      if (row == null || row.length < 2 || row[0] == null) continue;
      Long id = ((Number) row[0]).longValue();
      BigDecimal val = row[1] instanceof BigDecimal bd ? bd : nz(row[1] == null ? null : new BigDecimal(row[1].toString()));
      map.put(id, val);
    }
    return map;
  }

  /** Stock disponible (misma fórmula que la lista de inventario). */
  @Transactional(readOnly = true)
  public BigDecimal stockActual(Producto p) {
    BigDecimal venta = precioService.precioHoy(p);
    BigDecimal entradas = nz(entradaRepo.sumCantidadByProducto(p));
    BigDecimal producido = nz(produccionRepo.sumResultadoByProducto(p));
    BigDecimal consumidoPrep =
        nz(produccionRepo.sumInsumoLineasByProducto(p))
            .add(nz(produccionRepo.sumInsumoLegacyByProducto(p)));
    BigDecimal traspasos = nz(traspasoLineaRepo.sumCantidadByProducto(p));
    BigDecimal ajustes = nz(ajusteRepo.sumCantidadByProducto(p));
    BigDecimal salidasUnidades =
        nz(ventaRepo.sumCantidadByProductoAndTipos(p, TIPOS_SALIDA_UNIDADES));
    BigDecimal pesos = nz(ventaRepo.sumCantidadByProductoAndTipo(p, TipoVenta.PESOS));
    BigDecimal equivPesos = BigDecimal.ZERO;
    if (venta.compareTo(BigDecimal.ZERO) > 0 && pesos.compareTo(BigDecimal.ZERO) > 0) {
      equivPesos = pesos.divide(venta, 4, RoundingMode.HALF_UP);
    }
    return nz(p.getCantidadInicial())
        .add(entradas)
        .add(producido)
        .add(ajustes)
        .subtract(consumidoPrep)
        .subtract(traspasos)
        .subtract(salidasUnidades)
        .subtract(equivPesos)
        .setScale(2, RoundingMode.HALF_UP);
  }

  private static DepartamentoProducto resolverDepartamento(
      ProductoRequest req, UnidadVenta vendePor, String nombre) {
    if (req.departamento() != null) {
      return req.departamento();
    }
    return DepartamentoProducto.inferir(vendePor, nombre);
  }

  /**
   * Bastón configurado para un producto de la lista Armar (usaBaston), o el marcado esBaston.
   */
  public Producto resolverBaston(Producto p) {
    if (p.getBastonProductoId() != null) {
      Producto b =
          productoRepo
              .findById(p.getBastonProductoId())
              .orElseThrow(
                  () ->
                      new ResponseStatusException(
                          HttpStatus.BAD_REQUEST, "No está configurado el producto bastón"));
      TenantGuard.assertOwned(b);
      return b;
    }
    return productoRepo
        .findFirstByEsBastonTrueAndActivoTrueOrderByIdAsc()
        .orElseThrow(
            () ->
                new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Marca un producto como «bastón» en Inventario o elige cuál usa cada escoba/jalador"));
  }

  /** Costo del bastón (× bastones por unidad) para un producto de la lista Armar. */
  public BigDecimal costoBastonPorUnidad(Producto p) {
    if (p == null || !p.isUsaBaston()) {
      return BigDecimal.ZERO;
    }
    BigDecimal porUnidad = bastonesPorUnidad(p);
    Producto baston = resolverBaston(p);
    return nz(baston.getPrecioCompra()).multiply(porUnidad).setScale(4, RoundingMode.HALF_UP);
  }

  private static final BigDecimal EPS_PRECIO = new BigDecimal("0.05");

  private static boolean casiIgual(BigDecimal a, BigDecimal b) {
    if (a == null || b == null) return false;
    return a.subtract(b).abs().compareTo(EPS_PRECIO) <= 0;
  }

  /**
   * Precio de la cabeza (proveedor), sin bastón.
   *
   * <p>La compra del catálogo a veces es solo cabeza (Falta armar / entradas) y a veces ya
   * incluye bastón (Trae bastón / tras Armar). Nunca restar el bastón a ciegas: eso convierte
   * $23+$14 en «cabeza $9».
   */
  public BigDecimal resolverPrecioCabeza(Producto p, BigDecimal stock) {
    BigDecimal compra = nz(p.getPrecioCompra());
    if (p == null || !p.isUsaBaston()) {
      return compra;
    }
    BigDecimal costoB = costoBastonPorUnidad(p);
    if (costoB.compareTo(BigDecimal.ZERO) <= 0) {
      return compra;
    }
    BigDecimal pend = nz(p.getPendienteArmar());
    BigDecimal ultimaCabeza =
        entradaRepo
            .findFirstByProductoIdAndPrecioProveedorIsNotNullOrderByFechaDescIdDesc(p.getId())
            .map(e -> nz(e.getPrecioProveedor()))
            .filter(u -> u.compareTo(BigDecimal.ZERO) > 0)
            .orElse(null);

    if (ultimaCabeza != null) {
      if (casiIgual(compra, ultimaCabeza)) {
        return ultimaCabeza;
      }
      if (casiIgual(compra, ultimaCabeza.add(costoB))) {
        return ultimaCabeza;
      }
    }
    // Hay unidades por armar → la compra vigente es la cabeza del proveedor.
    if (pend.compareTo(BigDecimal.ZERO) > 0) {
      return compra;
    }
    // Heurística cabeza vs cabeza+bastón (también con stock 0).
    // Si solo se aplicara con stock>0, asegurarCompraFinalConBaston sumaba el bastón
    // en cada listado cuando no había existencia → compra en miles.
    if (compra.compareTo(costoB) > 0) {
      BigDecimal restada = compra.subtract(costoB);
      // Si al restar queda una «cabeza» más barata que el bastón, la compra era solo cabeza
      // (ej. 23 − 14 = 9 con bastón a 14).
      if (restada.compareTo(costoB) < 0) {
        return compra;
      }
      return restada.max(BigDecimal.ZERO);
    }
    return compra;
  }

  /** true si {@code precioCompra} ya incluye el costo del bastón. */
  public boolean compraIncluyeBaston(Producto p, BigDecimal stock) {
    if (p == null || !p.isUsaBaston()) {
      return false;
    }
    BigDecimal costoB = costoBastonPorUnidad(p);
    if (costoB.compareTo(BigDecimal.ZERO) <= 0) {
      return false;
    }
    BigDecimal compra = nz(p.getPrecioCompra());
    BigDecimal cabeza = resolverPrecioCabeza(p, stock);
    return casiIgual(compra, cabeza.add(costoB));
  }

  /** Bastón marcado, o referenciado por productos de la lista Armar. */
  public boolean esProductoBastonUsadoEnArmar(Producto p) {
    if (p == null) return false;
    if (p.isEsBaston()) return true;
    Long id = p.getId();
    if (id == null) return false;
    for (Producto x : productoRepo.findByUsaBastonTrueAndActivoTrueOrderByNombreAsc()) {
      if (id.equals(x.getBastonProductoId())) {
        return true;
      }
    }
    return false;
  }

  /**
   * Si sube/baja el precio del bastón, actualiza la compra de productos de la lista Armar que ya
   * incluyen bastón (cabeza + bastón). Los que están solo-cabeza no se tocan.
   *
   * <p>Importante: la detección usa el precio <em>anterior</em> del bastón. Si se usara el nuevo,
   * {@code compra ≈ cabeza + costoNuevo} fallaría y no recalcularía nada.
   */
  public void recalcularCompraTrasCambioPrecioBaston(
      Producto baston, BigDecimal precioAnterior, BigDecimal precioNuevo) {
    if (baston == null || precioAnterior == null || precioNuevo == null) {
      return;
    }
    if (precioAnterior.compareTo(precioNuevo) == 0) {
      return;
    }
    Long bastonId = baston.getId();
    Long defaultBastonId =
        productoRepo.findFirstByEsBastonTrueAndActivoTrueOrderByIdAsc().map(Producto::getId).orElse(null);
    for (Producto p : productoRepo.findByUsaBastonTrueAndActivoTrueOrderByNombreAsc()) {
      Long usado =
          p.getBastonProductoId() != null ? p.getBastonProductoId() : defaultBastonId;
      if (usado == null || !usado.equals(bastonId)) {
        continue;
      }
      BigDecimal por = bastonesPorUnidad(p);
      BigDecimal costoAnt = precioAnterior.multiply(por).setScale(4, RoundingMode.HALF_UP);
      BigDecimal costoNue = precioNuevo.multiply(por).setScale(4, RoundingMode.HALF_UP);
      BigDecimal compra = nz(p.getPrecioCompra());
      if (compra.compareTo(BigDecimal.ZERO) <= 0) {
        continue;
      }

      BigDecimal ultimaCabeza =
          entradaRepo
              .findFirstByProductoIdAndPrecioProveedorIsNotNullOrderByFechaDescIdDesc(p.getId())
              .map(e -> nz(e.getPrecioProveedor()))
              .filter(u -> u.compareTo(BigDecimal.ZERO) > 0)
              .orElse(null);

      BigDecimal cabeza = null;
      if (ultimaCabeza != null) {
        if (casiIgual(compra, ultimaCabeza.add(costoAnt))) {
          // Compra ya era cabeza + bastón (precio viejo).
          cabeza = ultimaCabeza;
        } else if (casiIgual(compra, ultimaCabeza)) {
          // Solo cabeza (Falta armar / pendiente): no tocar.
          continue;
        }
      }
      if (cabeza == null) {
        BigDecimal pend = nz(p.getPendienteArmar());
        if (pend.compareTo(BigDecimal.ZERO) > 0) {
          // Con pendientes la compra suele ser solo cabeza.
          continue;
        }
        if (compra.compareTo(costoAnt) <= 0) {
          continue;
        }
        // Sin historial claro: asumir que compra = cabeza + bastón anterior.
        cabeza = compra.subtract(costoAnt).max(BigDecimal.ZERO);
      }

      p.setPrecioCompra(cabeza.add(costoNue).setScale(4, RoundingMode.HALF_UP));
      productoRepo.save(p);
    }
  }

  public static BigDecimal bastonesPorUnidad(Producto p) {
    if (p.getBastonesPorUnidad() != null && p.getBastonesPorUnidad().compareTo(BigDecimal.ZERO) > 0) {
      return p.getBastonesPorUnidad();
    }
    return BigDecimal.ONE;
  }

  /**
   * Alta de producto en lista Armar: Falta armar → pendiente = cantidad y compra += bastón;
   * Trae bastón → sin pendiente (compra = lo pagado, ya armado).
   */
  private void aplicarBastonAlCrear(Producto p, ProductoRequest req) {
    if (p == null || !p.isUsaBaston() || p.isEsBaston()) {
      return;
    }
    if (Boolean.TRUE.equals(req.traeBastonIncluido())) {
      p.setPendienteArmar(BigDecimal.ZERO);
      return;
    }
    // Falta armar: unidades iniciales quedan por armar; compra catálogo = cabeza + bastón.
    BigDecimal cant = nz(p.getCantidadInicial());
    p.setPendienteArmar(cant.max(BigDecimal.ZERO));
    try {
      BigDecimal baston = costoBastonPorUnidad(p);
      if (baston.compareTo(BigDecimal.ZERO) > 0) {
        p.setPrecioCompra(nz(p.getPrecioCompra()).add(baston).setScale(4, RoundingMode.HALF_UP));
      }
    } catch (ResponseStatusException ignored) {
      /* sin producto bastón en catálogo */
    }
  }

  private void aplicarFlagsBaston(Producto p, ProductoRequest req) {
    if (req.esBaston() != null) {
      p.setEsBaston(req.esBaston());
      if (req.esBaston()) {
        p.setUsaBaston(false);
        p.setBastonProductoId(null);
        p.setPendienteArmar(BigDecimal.ZERO);
      }
    }
    if (req.usaBaston() != null) {
      p.setUsaBaston(req.usaBaston());
      if (!req.usaBaston()) {
        p.setBastonProductoId(null);
        // Fuera de la lista Armar: ya no hay pendientes que mostrar.
        p.setPendienteArmar(BigDecimal.ZERO);
      } else if (!p.isEsBaston()) {
        // Escoba/jalador/mechudo: siempre por pieza.
        p.setVendePor(UnidadVenta.PIEZA);
      }
    }
    if (p.isUsaBaston() && !p.isEsBaston() && p.getVendePor() != UnidadVenta.PIEZA) {
      p.setVendePor(UnidadVenta.PIEZA);
    }
    if (req.bastonesPorUnidad() != null && req.bastonesPorUnidad().compareTo(BigDecimal.ZERO) > 0) {
      p.setBastonesPorUnidad(req.bastonesPorUnidad());
    }
    if (p.getBastonesPorUnidad() == null || p.getBastonesPorUnidad().compareTo(BigDecimal.ZERO) <= 0) {
      p.setBastonesPorUnidad(BigDecimal.ONE);
    }
    if (req.bastonProductoId() != null) {
      p.setBastonProductoId(req.bastonProductoId());
    }
    if (p.isUsaBaston() && p.isEsBaston()) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Un producto no puede ser bastón y usar bastón a la vez");
    }
    if (p.isUsaBaston() && p.getBastonProductoId() != null && p.getBastonProductoId().equals(p.getId())) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El bastón no puede ser el mismo producto");
    }
  }

  private static BigDecimal nz(BigDecimal v) {
    return v == null ? BigDecimal.ZERO : v;
  }
}
