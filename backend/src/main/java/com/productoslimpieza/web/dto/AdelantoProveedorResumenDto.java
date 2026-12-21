package com.productoslimpieza.web.dto;

import java.math.BigDecimal;
import java.util.List;

public record AdelantoProveedorResumenDto(
    /** Lo que aún no se ha usado en pedidos: el proveedor te lo debe en mercancía o dinero. */
    BigDecimal saldoDisponible,
    BigDecimal totalAdelantado,
    BigDecimal totalAplicado,
    List<AdelantoProveedorDto> movimientos
) {}
