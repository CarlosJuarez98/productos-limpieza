package com.productoslimpieza.web.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record PedidoAplicarAdelantoRequest(LocalDate fecha, BigDecimal monto) {}
