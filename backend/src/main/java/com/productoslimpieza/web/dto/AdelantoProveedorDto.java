package com.productoslimpieza.web.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record AdelantoProveedorDto(
    Long id,
    LocalDate fecha,
    BigDecimal monto,
    String nota,
    boolean conDineroPropio,
    String categoriaApartado
) {}
