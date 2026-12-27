package com.productoslimpieza.service;

import com.productoslimpieza.domain.MenuOculto;
import com.productoslimpieza.repo.MenuOcultoRepository;
import com.productoslimpieza.web.dto.PermisosDto;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Stream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Menus visibles por usuario; solo el administrador los cambia.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
@Service
public class PermisoService {

  /** Repositorio de menus ocultos. */
  private final MenuOcultoRepository repo;

  /** Usuario administrador. */
  private final String admin;

  /** Usuarios normales, a los que se les pueden quitar menus. */
  private final List<String> usuarios;

  /**
   * @param repo repositorio de menus ocultos
   * @param admin usuario administrador
   * @param mama usuario normal
   * @param eloisa usuario normal
   */
  public PermisoService(
      MenuOcultoRepository repo,
      @Value("${app.auth.admin.username:admin}") String admin,
      @Value("${app.auth.mama.username:mama}") String mama,
      @Value("${app.auth.eloisa.username:eloisa}") String eloisa) {
    this.repo = repo;
    this.admin = normalizar(admin);
    this.usuarios = Stream.of(mama, eloisa).map(PermisoService::normalizar).toList();
  }

  /**
   * @param username usuario en sesion
   * @return sus permisos; el administrador nunca tiene ocultos
   */
  @Transactional(readOnly = true)
  public PermisosDto de(String username) {
    String usuario = normalizar(username);
    boolean esAdmin = admin.equals(usuario);
    List<String> ocultos =
        esAdmin
            ? List.of()
            : repo.findByUsername(usuario).stream().map(MenuOculto::getMenu).toList();
    return new PermisosDto(usuario, esAdmin, ocultos);
  }

  /**
   * @return permisos de los usuarios normales
   */
  @Transactional(readOnly = true)
  public List<PermisosDto> usuarios() {
    return usuarios.stream().map(this::de).toList();
  }

  /**
   * Deja ocultos exactamente los menus indicados.
   *
   * @param username usuario a cambiar
   * @param ocultos rutas que no se le muestran
   * @return permisos guardados
   */
  @Transactional
  public PermisosDto guardar(String username, List<String> ocultos) {
    String usuario = normalizar(username);
    if (!usuarios.contains(usuario)) {
      throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Usuario no encontrado");
    }
    Set<String> pendientes = new HashSet<>(ocultos);
    // Se conserva lo que sigue oculto para no chocar con la llave unica al reinsertar.
    for (MenuOculto actual : repo.findByUsername(usuario)) {
      if (!pendientes.remove(actual.getMenu())) {
        repo.delete(actual);
      }
    }
    pendientes.forEach(menu -> repo.save(new MenuOculto(usuario, menu)));
    return de(usuario);
  }

  /**
   * @param username nombre capturado
   * @return nombre en minusculas y sin espacios
   */
  private static String normalizar(String username) {
    return username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
  }
}
