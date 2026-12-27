package com.productoslimpieza.domain;

import com.productoslimpieza.tenant.TenantEntity;
import jakarta.persistence.*;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Promocion con precio fijo de menudeo para algunos productos entre dos fechas (inclusive).
 *
 * <p>No modifica el historico de precios: al terminar el rango vuelve a regir el precio normal.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
@Entity
@Table(name = "promociones")
public class Promocion extends TenantEntity {

  /** Identificador de la promocion. */
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  /** Nombre con el que se reconoce la promocion. */
  @Column(nullable = false, length = 120)
  private String nombre;

  /** Primer dia en que rige el precio. */
  @Column(name = "fecha_inicio", nullable = false)
  private LocalDate fechaInicio;

  /** Ultimo dia en que rige el precio. */
  @Column(name = "fecha_fin", nullable = false)
  private LocalDate fechaFin;

  /** Productos incluidos con su precio de promocion. */
  @OneToMany(mappedBy = "promocion", cascade = CascadeType.ALL, orphanRemoval = true)
  @OrderBy("id ASC")
  private List<PromocionItem> items = new ArrayList<>();

  /**
   * @return identificador
   */
  public Long getId() {
    return id;
  }

  /**
   * @return nombre de la promocion
   */
  public String getNombre() {
    return nombre;
  }

  /**
   * @param nombre nombre de la promocion
   */
  public void setNombre(String nombre) {
    this.nombre = nombre;
  }

  /**
   * @return primer dia de vigencia
   */
  public LocalDate getFechaInicio() {
    return fechaInicio;
  }

  /**
   * @param fechaInicio primer dia de vigencia
   */
  public void setFechaInicio(LocalDate fechaInicio) {
    this.fechaInicio = fechaInicio;
  }

  /**
   * @return ultimo dia de vigencia
   */
  public LocalDate getFechaFin() {
    return fechaFin;
  }

  /**
   * @param fechaFin ultimo dia de vigencia
   */
  public void setFechaFin(LocalDate fechaFin) {
    this.fechaFin = fechaFin;
  }

  /**
   * @return productos en promocion
   */
  public List<PromocionItem> getItems() {
    return items;
  }
}
