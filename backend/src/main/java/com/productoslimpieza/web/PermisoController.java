package com.productoslimpieza.web;

import com.productoslimpieza.service.PermisoService;
import com.productoslimpieza.web.dto.PermisosDto;
import com.productoslimpieza.web.dto.PermisosRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * API de menus por usuario. Las rutas de {@code /usuarios} solo las permite el administrador (ver
 * SecurityConfig).
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
@RestController
@RequestMapping("/api/permisos")
public class PermisoController {

  /** Servicio de permisos. */
  private final PermisoService permisoService;

  /**
   * @param permisoService servicio de permisos
   */
  public PermisoController(PermisoService permisoService) {
    this.permisoService = permisoService;
  }

  /**
   * @param auth sesion actual
   * @return permisos del usuario en sesion
   */
  @GetMapping("/mios")
  public PermisosDto mios(Authentication auth) {
    return permisoService.de(auth.getName());
  }

  /**
   * @return permisos de los usuarios normales
   */
  @GetMapping("/usuarios")
  public List<PermisosDto> usuarios() {
    return permisoService.usuarios();
  }

  /**
   * @param username usuario a cambiar
   * @param req menus ocultos
   * @return permisos guardados
   */
  @PutMapping("/usuarios/{username}")
  public PermisosDto guardar(
      @PathVariable String username, @Valid @RequestBody PermisosRequest req) {
    return permisoService.guardar(username, req.ocultos());
  }
}
