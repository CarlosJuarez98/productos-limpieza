package com.productoslimpieza.web.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.time.LocalDate;

public record AdelantoProveedorRequest(
    @NotNull LocalDate fecha,
    @NotNull @Positive BigDecimal monto,
    String nota,
    /** Si true, el adelanto sale de tu bolsa (préstamo al negocio). */
    Boolean conDineroPropio,
    /** Apartado del que sale el dinero; por defecto PRODUCTOS. */
    String categoria
) {
  public boolean esConDineroPropio() {
    return Boolean.TRUE.equals(conDineroPropio);
  }
}
