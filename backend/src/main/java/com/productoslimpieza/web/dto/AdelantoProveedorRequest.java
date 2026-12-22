package com.productoslimpieza.web.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record AdelantoProveedorRequest(
    @NotNull LocalDate fecha,
    @NotNull @Positive BigDecimal monto,
    String nota,
    /** Si true, el adelanto sale de tu bolsa (préstamo al negocio). */
    Boolean conDineroPropio,
    /** Apartado del que sale el dinero; por defecto PRODUCTOS. */
    String categoria,
    /**
     * Reparto: N apartados y/o MI_DINERO. La suma debe igualar {@code monto}.
     * Si viene lleno, manda sobre {@code conDineroPropio}/{@code categoria}.
     */
    @Valid List<PedidoAbonoParteRequest> partes
) {
  public boolean esConDineroPropio() {
    return Boolean.TRUE.equals(conDineroPropio);
  }

  public boolean tienePartes() {
    return partes != null && !partes.isEmpty();
  }
}
