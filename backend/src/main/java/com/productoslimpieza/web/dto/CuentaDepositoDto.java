package com.productoslimpieza.web.dto;

public record CuentaDepositoDto(
    Long id,
    String alias,
    String banco,
    String tipo,
    String numero,
    String titular,
    String nota,
    int orden,
    boolean activo) {}
