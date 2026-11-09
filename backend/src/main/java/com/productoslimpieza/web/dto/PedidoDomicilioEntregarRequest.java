package com.productoslimpieza.web.dto;

import java.time.LocalDate;

/**
 * @param fecha día en que se entrega (auditoría; hoy por defecto). La venta se registra con la
 *     fecha en que se levantó el pedido, no con esta.
 * @param pagoTarjeta si true, las ventas van a banco (como en Ventas); si false, efectivo.
 */
public record PedidoDomicilioEntregarRequest(LocalDate fecha, Boolean pagoTarjeta) {}
