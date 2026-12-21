package com.productoslimpieza.domain;

import com.productoslimpieza.tenant.TenantEntity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDate;

/** Dinero que le adelantas al proveedor; al surtir se toma de este saldo. */
@Entity
@Table(name = "adelantos_proveedor")
public class AdelantoProveedor extends TenantEntity {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(nullable = false)
  private LocalDate fecha;

  @Column(nullable = false, precision = 14, scale = 4)
  private BigDecimal monto;

  @Column(length = 255)
  private String nota;

  /** Gasto en apartado ligado a este adelanto (se borra con el adelanto). */
  @Column(name = "apartado_id")
  private Long apartadoId;

  /** true = salió de tu bolsa; no descuenta Productos y genera préstamo. */
  @Column(name = "con_dinero_propio", nullable = false)
  private boolean conDineroPropio = false;

  @Column(length = 40)
  private String categoria;

  public Long getId() { return id; }
  public void setId(Long id) { this.id = id; }
  public LocalDate getFecha() { return fecha; }
  public void setFecha(LocalDate fecha) { this.fecha = fecha; }
  public BigDecimal getMonto() { return monto; }
  public void setMonto(BigDecimal monto) { this.monto = monto; }
  public String getNota() { return nota; }
  public void setNota(String nota) { this.nota = nota; }
  public Long getApartadoId() { return apartadoId; }
  public void setApartadoId(Long apartadoId) { this.apartadoId = apartadoId; }
  public boolean isConDineroPropio() { return conDineroPropio; }
  public void setConDineroPropio(boolean conDineroPropio) { this.conDineroPropio = conDineroPropio; }
  public String getCategoria() { return categoria; }
  public void setCategoria(String categoria) { this.categoria = categoria; }
}
