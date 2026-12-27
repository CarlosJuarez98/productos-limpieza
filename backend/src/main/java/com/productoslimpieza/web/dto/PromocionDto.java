package com.productoslimpieza.web.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Promocion para la pantalla y para calcular precios por fecha.
 *
 * @param id identificador
 * @param nombre nombre de la promocion
 * @param fechaInicio primer dia de vigencia
 * @param fechaFin ultimo dia de vigencia
 * @param productos productos con su precio de promocion
 * @author Carlos Antonio Juarez Rodriguez
 */
public record PromocionDto(
    Long id, String nombre, LocalDate fechaInicio, LocalDate fechaFin, List<Linea> productos) {

  /**
   * Producto dentro de la promocion.
   *
   * @param productoId producto del inventario
   * @param productoNombre nombre del producto
   * @param precio precio de promocion
   */
  public record Linea(Long productoId, String productoNombre, BigDecimal precio) {}
}
