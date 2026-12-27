package com.productoslimpieza.web.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Cambio de menus ocultos de un usuario.
 *
 * @param ocultos rutas que ya no se le muestran
 * @author Carlos Antonio Juarez Rodriguez
 */
public record PermisosRequest(
    @NotNull @Size(max = 40) List<@NotNull @Pattern(regexp = "/[a-z-]{1,39}") String> ocultos) {}
