package com.productoslimpieza.repo;

import com.productoslimpieza.domain.Producto;
import com.productoslimpieza.domain.PromocionItem;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Consultas de los productos en promocion.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
public interface PromocionItemRepository extends JpaRepository<PromocionItem, Long> {

  /**
   * Renglones del producto cuya promocion cruza el rango de fechas.
   *
   * @param producto producto consultado
   * @param desde inicio del rango
   * @param hasta fin del rango
   * @return renglones encontrados
   */
  @Query(
      """
      select i from PromocionItem i
      where i.producto = :producto
        and i.promocion.fechaInicio <= :hasta
        and i.promocion.fechaFin >= :desde
      """)
  List<PromocionItem> findEnRango(
      @Param("producto") Producto producto,
      @Param("desde") LocalDate desde,
      @Param("hasta") LocalDate hasta);

  /**
   * Quita el producto de todas las promociones.
   *
   * @param producto producto a quitar
   */
  void deleteByProducto(Producto producto);
}
