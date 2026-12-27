package com.productoslimpieza.web.dto;

import java.util.List;

/**
 * Menus que no puede ver un usuario.
 *
 * @param username usuario
 * @param admin si es el administrador
 * @param ocultos rutas que no se le muestran
 * @author Carlos Antonio Juarez Rodriguez
 */
public record PermisosDto(String username, boolean admin, List<String> ocultos) {}
