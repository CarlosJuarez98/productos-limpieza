package com.productoslimpieza.repo;

import com.productoslimpieza.domain.Promocion;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Acceso a las promociones.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
public interface PromocionRepository extends JpaRepository<Promocion, Long> {

  /**
   * Lista las promociones de la mas reciente a la mas antigua.
   *
   * @return promociones ordenadas por fecha de inicio descendente
   */
  List<Promocion> findAllByOrderByFechaInicioDescIdDesc();
}
