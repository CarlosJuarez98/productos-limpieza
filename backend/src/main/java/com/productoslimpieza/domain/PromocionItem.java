package com.productoslimpieza.domain;

import com.productoslimpieza.tenant.TenantEntity;
import jakarta.persistence.*;
import java.math.BigDecimal;

/**
 * Producto incluido en una {@link Promocion} y su precio de menudeo durante la vigencia.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
@Entity
@Table(
    name = "promocion_items",
    indexes = @Index(name = "idx_promo_item_producto", columnList = "producto_id"))
public class PromocionItem extends TenantEntity {

  /** Identificador del renglon. */
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  /** Promocion a la que pertenece. */
  @ManyToOne(optional = false, fetch = FetchType.LAZY)
  @JoinColumn(name = "promocion_id")
  private Promocion promocion;

  /** Producto del inventario. */
  @ManyToOne(optional = false, fetch = FetchType.LAZY)
  @JoinColumn(name = "producto_id")
  private Producto producto;

  /** Precio unitario de menudeo mientras dure la promocion. */
  @Column(nullable = false, precision = 14, scale = 4)
  private BigDecimal precio;

  /**
   * @return promocion a la que pertenece
   */
  public Promocion getPromocion() {
    return promocion;
  }

  /**
   * @param promocion promocion a la que pertenece
   */
  public void setPromocion(Promocion promocion) {
    this.promocion = promocion;
  }

  /**
   * @return producto del inventario
   */
  public Producto getProducto() {
    return producto;
  }

  /**
   * @param producto producto del inventario
   */
  public void setProducto(Producto producto) {
    this.producto = producto;
  }

  /**
   * @return precio de promocion
   */
  public BigDecimal getPrecio() {
    return precio;
  }

  /**
   * @param precio precio de promocion
   */
  public void setPrecio(BigDecimal precio) {
    this.precio = precio;
  }
}
