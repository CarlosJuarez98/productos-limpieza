package com.productoslimpieza.web.dto;

import jakarta.validation.constraints.NotBlank;

public record CuentaDepositoRequest(
    @NotBlank String alias,
    String banco,
    String tipo,
    @NotBlank String numero,
    String titular,
    String nota,
    Integer orden,
    Boolean activo) {}
