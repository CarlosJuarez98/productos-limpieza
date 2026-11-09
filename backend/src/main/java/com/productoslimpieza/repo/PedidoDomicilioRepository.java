package com.productoslimpieza.repo;

import com.productoslimpieza.domain.EstadoPedidoDomicilio;
import com.productoslimpieza.domain.PedidoDomicilio;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PedidoDomicilioRepository extends JpaRepository<PedidoDomicilio, Long> {
  List<PedidoDomicilio> findAllByOrderByFechaDescIdDesc();

  List<PedidoDomicilio> findByEstadoOrderByFechaDescIdDesc(EstadoPedidoDomicilio estado);

  /** Ventas ligadas a un pedido a domicilio (fuente de verdad del chip). */
  @Query("select distinct vid from PedidoDomicilio p join p.ventaIds vid")
  List<Long> findAllVentaIdsLigadas();
}
