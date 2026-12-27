package com.productoslimpieza.service;

import com.productoslimpieza.domain.Producto;
import com.productoslimpieza.domain.Promocion;
import com.productoslimpieza.domain.PromocionItem;
import com.productoslimpieza.repo.ProductoRepository;
import com.productoslimpieza.repo.PromocionItemRepository;
import com.productoslimpieza.repo.PromocionRepository;
import com.productoslimpieza.tenant.TenantGuard;
import com.productoslimpieza.web.dto.PromocionDto;
import com.productoslimpieza.web.dto.PromocionRequest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Alta, consulta y precio de las promociones.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
@Service
public class PromocionService {

  /** Repositorio de promociones. */
  private final PromocionRepository promocionRepo;

  /** Repositorio de productos en promocion. */
  private final PromocionItemRepository itemRepo;

  /** Repositorio de productos del inventario. */
  private final ProductoRepository productoRepo;

  /**
   * @param promocionRepo repositorio de promociones
   * @param itemRepo repositorio de productos en promocion
   * @param productoRepo repositorio de productos
   */
  public PromocionService(
      PromocionRepository promocionRepo,
      PromocionItemRepository itemRepo,
      ProductoRepository productoRepo) {
    this.promocionRepo = promocionRepo;
    this.itemRepo = itemRepo;
    this.productoRepo = productoRepo;
  }

  /**
   * @return todas las promociones, de la mas reciente a la mas antigua
   */
  @Transactional(readOnly = true)
  public List<PromocionDto> listar() {
    return promocionRepo.findAllByOrderByFechaInicioDescIdDesc().stream().map(this::toDto).toList();
  }

  /**
   * @param req datos de la promocion
   * @return promocion guardada
   */
  @Transactional
  public PromocionDto crear(PromocionRequest req) {
    return guardar(new Promocion(), req);
  }

  /**
   * @param id promocion a modificar
   * @param req datos nuevos
   * @return promocion guardada
   */
  @Transactional
  public PromocionDto actualizar(Long id, PromocionRequest req) {
    return guardar(require(id), req);
  }

  /**
   * Borra la promocion; las ventas ya registradas conservan su total.
   *
   * @param id promocion a borrar
   */
  @Transactional
  public void eliminar(Long id) {
    promocionRepo.delete(require(id));
  }

  /**
   * Precio de promocion que regia en la fecha indicada, aunque la promocion ya haya terminado.
   *
   * @param producto producto vendido
   * @param fecha fecha de la venta
   * @return precio de promocion, vacio si ese dia no habia promocion
   */
  @Transactional(readOnly = true)
  public Optional<BigDecimal> precioPromo(Producto producto, LocalDate fecha) {
    return itemRepo.findEnRango(producto, fecha, fecha).stream()
        .map(PromocionItem::getPrecio)
        .findFirst();
  }

  /**
   * Quita un producto que se va a borrar del inventario.
   *
   * @param producto producto a quitar
   */
  @Transactional
  public void eliminarPorProducto(Producto producto) {
    itemRepo.deleteByProducto(producto);
  }

  /**
   * Valida y guarda la promocion con sus productos.
   *
   * @param promo promocion nueva o existente
   * @param req datos capturados
   * @return promocion guardada
   */
  private PromocionDto guardar(Promocion promo, PromocionRequest req) {
    if (req.fechaFin().isBefore(req.fechaInicio())) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "La fecha final no puede ser anterior a la inicial");
    }
    // Se arma y valida todo antes de tocar la entidad administrada.
    Set<Long> vistos = new HashSet<>();
    List<PromocionItem> nuevos =
        req.productos().stream()
            .map(
                linea -> {
                  if (!vistos.add(linea.productoId())) {
                    throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Hay un producto repetido en la promocion");
                  }
                  return nuevoItem(promo, req, linea);
                })
            .toList();
    promo.setNombre(req.nombre().trim());
    promo.setFechaInicio(req.fechaInicio());
    promo.setFechaFin(req.fechaFin());
    promo.getItems().clear();
    promo.getItems().addAll(nuevos);
    return toDto(promocionRepo.save(promo));
  }

  /**
   * Arma el renglon de un producto y rechaza fechas que se crucen con otra promocion.
   *
   * @param promo promocion que se guarda
   * @param req datos capturados
   * @param linea producto y precio
   * @return renglon listo para guardar
   */
  private PromocionItem nuevoItem(
      Promocion promo, PromocionRequest req, PromocionRequest.Linea linea) {
    Producto producto =
        productoRepo
            .findById(linea.productoId())
            .orElseThrow(
                () ->
                    new ResponseStatusException(HttpStatus.NOT_FOUND, "Producto no encontrado"));
    TenantGuard.assertOwned(producto);
    boolean cruza =
        itemRepo.findEnRango(producto, req.fechaInicio(), req.fechaFin()).stream()
            .anyMatch(i -> !i.getPromocion().getId().equals(promo.getId()));
    if (cruza) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST,
          producto.getNombre() + " ya tiene otra promoción en esas fechas");
    }
    PromocionItem item = new PromocionItem();
    item.setPromocion(promo);
    item.setProducto(producto);
    item.setPrecio(linea.precio());
    return item;
  }

  /**
   * @param id identificador
   * @return promocion del usuario actual
   */
  private Promocion require(Long id) {
    Promocion promo =
        promocionRepo
            .findById(id)
            .orElseThrow(
                () ->
                    new ResponseStatusException(HttpStatus.NOT_FOUND, "Promoción no encontrada"));
    TenantGuard.assertOwned(promo);
    return promo;
  }

  /**
   * @param promo entidad
   * @return datos para la pantalla
   */
  private PromocionDto toDto(Promocion promo) {
    return new PromocionDto(
        promo.getId(),
        promo.getNombre(),
        promo.getFechaInicio(),
        promo.getFechaFin(),
        promo.getItems().stream()
            .map(
                i ->
                    new PromocionDto.Linea(
                        i.getProducto().getId(), i.getProducto().getNombre(), i.getPrecio()))
            .toList());
  }
}
