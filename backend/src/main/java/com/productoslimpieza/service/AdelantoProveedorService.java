package com.productoslimpieza.service;

import com.productoslimpieza.domain.AdelantoProveedor;
import com.productoslimpieza.domain.CategoriaApartado;
import com.productoslimpieza.domain.TipoMovimientoApartado;
import com.productoslimpieza.repo.AdelantoProveedorRepository;
import com.productoslimpieza.repo.PedidoAbonoRepository;
import com.productoslimpieza.web.dto.AdelantoProveedorDto;
import com.productoslimpieza.web.dto.AdelantoProveedorRequest;
import com.productoslimpieza.web.dto.AdelantoProveedorResumenDto;
import com.productoslimpieza.web.dto.ApartadoDto;
import com.productoslimpieza.web.dto.ApartadoRequest;
import com.productoslimpieza.web.dto.PedidoAbonoParteRequest;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AdelantoProveedorService {

  private static final ZoneId ZONA = ZoneId.of("America/Mexico_City");

  private final AdelantoProveedorRepository adelantoRepo;
  private final PedidoAbonoRepository abonoRepo;
  private final ApartadoService apartadoService;
  private final PrestamoAdminService prestamoAdminService;
  private final PedidoRegistroService pedidoRegistroService;

  public AdelantoProveedorService(
      AdelantoProveedorRepository adelantoRepo,
      PedidoAbonoRepository abonoRepo,
      ApartadoService apartadoService,
      PrestamoAdminService prestamoAdminService,
      @Lazy PedidoRegistroService pedidoRegistroService) {
    this.adelantoRepo = adelantoRepo;
    this.abonoRepo = abonoRepo;
    this.apartadoService = apartadoService;
    this.prestamoAdminService = prestamoAdminService;
    this.pedidoRegistroService = pedidoRegistroService;
  }

  @Transactional(readOnly = true)
  public AdelantoProveedorResumenDto resumen() {
    BigDecimal totalAdelantado = nz(adelantoRepo.sumMonto()).setScale(2, RoundingMode.HALF_UP);
    BigDecimal totalAplicado = nz(abonoRepo.sumMontoDesdeAdelanto()).setScale(2, RoundingMode.HALF_UP);
    BigDecimal saldo = totalAdelantado.subtract(totalAplicado).setScale(2, RoundingMode.HALF_UP);
    if (saldo.compareTo(BigDecimal.ZERO) < 0) {
      saldo = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }
    List<AdelantoProveedorDto> movs =
        adelantoRepo.findAllByOrderByFechaDescIdDesc().stream().map(this::toDto).toList();
    return new AdelantoProveedorResumenDto(saldo, totalAdelantado, totalAplicado, movs);
  }

  @Transactional(readOnly = true)
  public BigDecimal saldoDisponible() {
    return resumen().saldoDisponible();
  }

  @Transactional
  public AdelantoProveedorResumenDto registrar(AdelantoProveedorRequest req) {
    if (req.fecha() != null && req.fecha().isAfter(LocalDate.now(ZONA))) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La fecha no puede ser posterior a hoy");
    }
    BigDecimal monto = req.monto().setScale(2, RoundingMode.HALF_UP);
    LocalDate fecha = req.fecha() != null ? req.fecha() : LocalDate.now(ZONA);
    String nota = req.nota() != null && !req.nota().isBlank() ? req.nota().trim() : null;

    List<ParteNorm> partes = normalizarPartes(req, monto);
    for (ParteNorm parte : partes) {
      crearParte(fecha, parte.monto(), nota, parte.propio(), parte.categoria());
    }
    pedidoRegistroService.aplicarAdelantosAPedidosPendientes(fecha);
    return resumen();
  }

  @Transactional
  public AdelantoProveedorResumenDto actualizar(Long id, AdelantoProveedorRequest req) {
    AdelantoProveedor a =
        adelantoRepo
            .findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Adelanto no encontrado"));
    if (req.fecha() != null && req.fecha().isAfter(LocalDate.now(ZONA))) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La fecha no puede ser posterior a hoy");
    }
    BigDecimal nuevo = req.monto().setScale(2, RoundingMode.HALF_UP);
    BigDecimal anterior = nz(a.getMonto()).setScale(2, RoundingMode.HALF_UP);
    BigDecimal disponible = saldoDisponible();
    BigDecimal minimo = anterior.subtract(disponible).setScale(2, RoundingMode.HALF_UP);
    if (minimo.compareTo(BigDecimal.ZERO) < 0) {
      minimo = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    }
    if (nuevo.compareTo(minimo.subtract(new BigDecimal("0.01"))) < 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "Ese adelanto ya se usó en pedidos. Solo puedes bajarlo hasta $"
              + minimo.toPlainString()
              + ". Quita primero el pago del pedido si hace falta.");
    }

    LocalDate fecha = req.fecha() != null ? req.fecha() : a.getFecha();
    String nota = req.nota() != null && !req.nota().isBlank() ? req.nota().trim() : null;

    // Edición de un solo movimiento (no partes múltiples).
    boolean propio = req.esConDineroPropio();
    String cat =
        propio
            ? null
            : (req.categoria() != null && !req.categoria().isBlank()
                ? req.categoria().trim()
                : CategoriaApartado.PRODUCTOS.name());

    revertirOrigen(a);
    a.setFecha(fecha);
    a.setMonto(nuevo);
    a.setNota(nota);
    a.setConDineroPropio(propio);
    a.setCategoria(cat);
    a.setApartadoId(null);
    aplicarOrigen(a, fecha, nuevo, nota, propio, cat);
    adelantoRepo.save(a);
    return resumen();
  }

  @Transactional
  public AdelantoProveedorResumenDto eliminar(Long id) {
    AdelantoProveedor a =
        adelantoRepo
            .findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Adelanto no encontrado"));
    BigDecimal disponible = saldoDisponible();
    BigDecimal monto = nz(a.getMonto()).setScale(2, RoundingMode.HALF_UP);
    if (monto.compareTo(disponible.add(new BigDecimal("0.01"))) > 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "Ese adelanto ya se usó en pedidos. Solo puedes quitar hasta $"
              + disponible.toPlainString()
              + " que aún no se han aplicado. Quita primero el pago del pedido si hace falta.");
    }
    revertirOrigen(a);
    adelantoRepo.delete(a);
    return resumen();
  }

  private void crearParte(
      LocalDate fecha, BigDecimal monto, String nota, boolean propio, String categoria) {
    AdelantoProveedor a = new AdelantoProveedor();
    a.setFecha(fecha);
    a.setMonto(monto);
    a.setNota(nota);
    a.setConDineroPropio(propio);
    a.setCategoria(propio ? null : categoria);
    if (!propio) {
      a.setApartadoId(crearGastoApartado(fecha, categoria, monto, nota));
    }
    adelantoRepo.save(a);
    if (propio) {
      prestamoAdminService.registrarPrestamoPorAdelanto(a.getId(), fecha, monto, nota);
    }
  }

  /** Tras revertir el origen anterior: aplica apartado o préstamo al adelanto ya persistido. */
  private void aplicarOrigen(
      AdelantoProveedor a,
      LocalDate fecha,
      BigDecimal monto,
      String nota,
      boolean propio,
      String categoria) {
    if (propio) {
      a.setApartadoId(null);
      a.setCategoria(null);
      prestamoAdminService.borrarPorAdelanto(a.getId());
      prestamoAdminService.registrarPrestamoPorAdelanto(a.getId(), fecha, monto, nota);
      return;
    }
    prestamoAdminService.borrarPorAdelanto(a.getId());
    a.setApartadoId(crearGastoApartado(fecha, categoria, monto, nota));
    a.setCategoria(categoria);
  }

  private Long crearGastoApartado(LocalDate fecha, String categoria, BigDecimal monto, String nota) {
    BigDecimal saldoApartado = apartadoService.saldoCategoria(categoria);
    if (monto.compareTo(saldoApartado.add(new BigDecimal("0.01"))) > 0) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          "En "
              + categoria
              + " no hay suficiente ($"
              + saldoApartado.setScale(2, RoundingMode.HALF_UP).toPlainString()
              + ")");
    }
    String motivo = nota != null ? "Adelanto proveedor · " + nota : "Adelanto al proveedor";
    ApartadoDto gasto =
        apartadoService.crear(
            new ApartadoRequest(fecha, categoria, monto, TipoMovimientoApartado.GASTO, motivo));
    return gasto.id();
  }

  private void revertirOrigen(AdelantoProveedor a) {
    if (a.isConDineroPropio()) {
      prestamoAdminService.borrarPorAdelanto(a.getId());
    } else if (a.getApartadoId() != null) {
      try {
        apartadoService.eliminar(a.getApartadoId());
      } catch (ResponseStatusException ex) {
        if (ex.getStatusCode() != HttpStatus.NOT_FOUND) {
          throw ex;
        }
      }
    }
    a.setApartadoId(null);
  }

  private List<ParteNorm> normalizarPartes(AdelantoProveedorRequest req, BigDecimal total) {
    List<ParteNorm> out = new ArrayList<>();
    if (req.tienePartes()) {
      BigDecimal suma = BigDecimal.ZERO;
      for (PedidoAbonoParteRequest parte : req.partes()) {
        if (parte == null || parte.monto() == null || parte.monto().compareTo(BigDecimal.ZERO) <= 0) {
          continue;
        }
        BigDecimal m = parte.monto().setScale(2, RoundingMode.HALF_UP);
        suma = suma.add(m);
        if (parte.esMiDinero()) {
          out.add(new ParteNorm(true, null, m));
        } else {
          String cat = parte.codigoApartado();
          if (cat == null) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "Cada parte debe indicar un apartado o MI_DINERO");
          }
          out.add(new ParteNorm(false, cat, m));
        }
      }
      suma = suma.setScale(2, RoundingMode.HALF_UP);
      if (suma.subtract(total).abs().compareTo(new BigDecimal("0.02")) > 0) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST,
            "La suma de las partes ($"
                + suma.toPlainString()
                + ") debe igualar el adelanto ($"
                + total.toPlainString()
                + ")");
      }
      if (out.isEmpty()) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Indica de dónde sale el adelanto");
      }
      return out;
    }
    if (req.esConDineroPropio()) {
      out.add(new ParteNorm(true, null, total));
      return out;
    }
    String cat =
        req.categoria() != null && !req.categoria().isBlank()
            ? req.categoria().trim()
            : CategoriaApartado.PRODUCTOS.name();
    out.add(new ParteNorm(false, cat, total));
    return out;
  }

  private AdelantoProveedorDto toDto(AdelantoProveedor a) {
    return new AdelantoProveedorDto(
        a.getId(),
        a.getFecha(),
        nz(a.getMonto()).setScale(2, RoundingMode.HALF_UP),
        a.getNota(),
        a.isConDineroPropio(),
        a.isConDineroPropio() ? null : a.getCategoria());
  }

  private static BigDecimal nz(BigDecimal v) {
    return v != null ? v : BigDecimal.ZERO;
  }

  private record ParteNorm(boolean propio, String categoria, BigDecimal monto) {}
}
