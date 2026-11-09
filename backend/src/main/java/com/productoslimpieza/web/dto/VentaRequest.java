package com.productoslimpieza.web.dto;

import com.productoslimpieza.domain.TipoVenta;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;

public record VentaRequest(
    @NotNull LocalDate fecha,
    Long productoId,
    @NotNull TipoVenta tipoVenta,
    @NotNull BigDecimal cantidad,
    /** Obligatorio en mayoreo: total cobrado. En otros tipos se ignora. */
    BigDecimal total,
    Boolean pagoTarjeta,
    /** Si true y el producto usa bastón: vende/descuenta solo la cabeza. */
    Boolean soloCabeza
) {
  /** Compat: clientes viejos sin soloCabeza. */
  public VentaRequest(
      LocalDate fecha,
      Long productoId,
      TipoVenta tipoVenta,
      BigDecimal cantidad,
      BigDecimal total,
      Boolean pagoTarjeta) {
    this(fecha, productoId, tipoVenta, cantidad, total, pagoTarjeta, null);
  }
}
