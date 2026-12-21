package com.productoslimpieza.repo;

import com.productoslimpieza.domain.AdelantoProveedor;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AdelantoProveedorRepository extends JpaRepository<AdelantoProveedor, Long> {

  List<AdelantoProveedor> findAllByOrderByFechaDescIdDesc();

  List<AdelantoProveedor> findByConDineroPropioTrue();

  @Query("select coalesce(sum(a.monto), 0) from AdelantoProveedor a")
  BigDecimal sumMonto();
}
