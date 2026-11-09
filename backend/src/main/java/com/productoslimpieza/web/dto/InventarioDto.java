package com.productoslimpieza.web.dto;

import com.productoslimpieza.domain.DepartamentoProducto;
import com.productoslimpieza.domain.UnidadVenta;
import java.math.BigDecimal;

public record InventarioDto(
    Long id,
    String nombre,
    BigDecimal precioVentaHoy,
    BigDecimal precioMayoreo5,
    BigDecimal precioMayoreo10,
    BigDecimal precioCompra,
    BigDecimal precioMinimoSugerido,
    BigDecimal precioMaximoSugerido,
    BigDecimal cantidadInicial,
    BigDecimal stockActual,
    BigDecimal utilizadoEnCasa,
    BigDecimal utilizadoEnCasaMonto,
    BigDecimal porcentajeGanancia,
    boolean precioVentaBajoMinimo,
    boolean precioVentaEnMinimo,
    UnidadVenta vendePor,
    String vendePorLabel,
    DepartamentoProducto departamento,
    String departamentoLabel,
    boolean esBaston,
    boolean usaBaston,
    BigDecimal bastonesPorUnidad,
    Long bastonProductoId,
    BigDecimal pendienteArmar,
    /** stockActual − pendienteArmar (lo vendible ya armado). */
    BigDecimal stockArmado,
    /** Precio de compra solo de la cabeza (sin bastón). */
    BigDecimal precioCompraCabeza,
    /** Min/máx sugeridos si se vende solo la cabeza. */
    BigDecimal precioMinimoCabeza,
    BigDecimal precioMaximoCabeza
) {}
