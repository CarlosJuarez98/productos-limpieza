package com.productoslimpieza.web;

import com.productoslimpieza.service.PromocionService;
import com.productoslimpieza.web.dto.PromocionDto;
import com.productoslimpieza.web.dto.PromocionRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * API de promociones.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
@RestController
@RequestMapping("/api/promociones")
public class PromocionController {

  /** Servicio de promociones. */
  private final PromocionService promocionService;

  /**
   * @param promocionService servicio de promociones
   */
  public PromocionController(PromocionService promocionService) {
    this.promocionService = promocionService;
  }

  /**
   * @return promociones del usuario
   */
  @GetMapping
  public List<PromocionDto> listar() {
    return promocionService.listar();
  }

  /**
   * @param req datos de la promocion
   * @return promocion creada
   */
  @PostMapping
  public PromocionDto crear(@Valid @RequestBody PromocionRequest req) {
    return promocionService.crear(req);
  }

  /**
   * @param id promocion a modificar
   * @param req datos nuevos
   * @return promocion modificada
   */
  @PutMapping("/{id}")
  public PromocionDto actualizar(@PathVariable Long id, @Valid @RequestBody PromocionRequest req) {
    return promocionService.actualizar(id, req);
  }

  /**
   * @param id promocion a borrar
   */
  @DeleteMapping("/{id}")
  public void eliminar(@PathVariable Long id) {
    promocionService.eliminar(id);
  }
}
