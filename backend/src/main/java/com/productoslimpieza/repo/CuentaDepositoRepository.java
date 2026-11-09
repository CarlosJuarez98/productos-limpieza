package com.productoslimpieza.repo;

import com.productoslimpieza.domain.CuentaDeposito;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CuentaDepositoRepository extends JpaRepository<CuentaDeposito, Long> {
  List<CuentaDeposito> findAllByOrderByOrdenAscIdAsc();

  List<CuentaDeposito> findByActivoTrueOrderByOrdenAscIdAsc();
}
