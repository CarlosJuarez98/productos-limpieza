package com.productoslimpieza.repo;

import com.productoslimpieza.domain.MenuOculto;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Acceso a los menus ocultos por usuario.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
public interface MenuOcultoRepository extends JpaRepository<MenuOculto, Long> {

  /**
   * @param username usuario
   * @return menus ocultos del usuario
   */
  List<MenuOculto> findByUsername(String username);
}
