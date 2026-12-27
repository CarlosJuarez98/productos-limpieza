package com.productoslimpieza.web.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Alta o cambio de una promocion.
 *
 * @param nombre nombre de la promocion
 * @param fechaInicio primer dia de vigencia
 * @param fechaFin ultimo dia de vigencia
 * @param productos productos con su precio de promocion
 * @author Carlos Antonio Juarez Rodriguez
 */
public record PromocionRequest(
    @NotBlank @Size(max = 120) String nombre,
    @NotNull LocalDate fechaInicio,
    @NotNull LocalDate fechaFin,
    @NotEmpty @Size(max = 500) List<@NotNull @Valid Linea> productos) {

  /**
   * Producto y precio dentro de la promocion.
   *
   * @param productoId producto del inventario
   * @param precio precio unitario de menudeo
   */
  public record Linea(
      @NotNull Long productoId,
      @NotNull
          @DecimalMin("0.01")
          @DecimalMax("999999")
          @Digits(integer = 6, fraction = 2)
          BigDecimal precio) {}
}
