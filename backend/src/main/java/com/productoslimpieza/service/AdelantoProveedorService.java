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
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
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
    boolean propio = req.esConDineroPropio();
    String cat =
        req.categoria() != null && !req.categoria().isBlank()
            ? req.categoria().trim()
            : CategoriaApartado.PRODUCTOS.name();
    String nota = req.nota() != null && !req.nota().isBlank() ? req.nota().trim() : null;

    AdelantoProveedor a = new AdelantoProveedor();
    a.setFecha(fecha);
    a.setMonto(monto);
    a.setNota(nota);
    a.setConDineroPropio(propio);
    a.setCategoria(propio ? null : cat);

    if (!propio) {
      BigDecimal saldoApartado = apartadoService.saldoCategoria(cat);
      if (monto.compareTo(saldoApartado.add(new BigDecimal("0.01"))) > 0) {
        throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST,
            "En "
                + cat
                + " no hay suficiente ($"
                + saldoApartado.setScale(2, RoundingMode.HALF_UP).toPlainString()
                + ")");
      }
      String motivo = nota != null ? "Adelanto proveedor · " + nota : "Adelanto al proveedor";
      ApartadoDto gasto =
          apartadoService.crear(
              new ApartadoRequest(fecha, cat, monto, TipoMovimientoApartado.GASTO, motivo));
      a.setApartadoId(gasto.id());
    }

    adelantoRepo.save(a);
    if (propio) {
      prestamoAdminService.registrarPrestamoPorAdelanto(a.getId(), fecha, monto, nota);
    }
    pedidoRegistroService.aplicarAdelantosAPedidosPendientes(fecha);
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
    adelantoRepo.delete(a);
    return resumen();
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
}
