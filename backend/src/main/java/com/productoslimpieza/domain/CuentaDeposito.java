package com.productoslimpieza.domain;

import com.productoslimpieza.tenant.TenantEntity;
import jakarta.persistence.*;

/** Datos de tarjeta/cuenta para que clientes depositen (dictar o mandar por WhatsApp). */
@Entity
@Table(name = "cuentas_deposito")
public class CuentaDeposito extends TenantEntity {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  /** Nombre corto, ej. «BBVA mamá», «Tarjeta Banorte». */
  @Column(nullable = false, length = 80)
  private String alias;

  @Column(length = 60)
  private String banco;

  /** TARJETA | CUENTA | CLABE | OTRO */
  @Column(nullable = false, length = 20)
  private String tipo = "TARJETA";

  @Column(nullable = false, length = 40)
  private String numero;

  @Column(length = 120)
  private String titular;

  @Column(length = 200)
  private String nota;

  @Column(nullable = false)
  private int orden = 0;

  @Column(nullable = false)
  private boolean activo = true;

  public Long getId() {
    return id;
  }

  public void setId(Long id) {
    this.id = id;
  }

  public String getAlias() {
    return alias;
  }

  public void setAlias(String alias) {
    this.alias = alias;
  }

  public String getBanco() {
    return banco;
  }

  public void setBanco(String banco) {
    this.banco = banco;
  }

  public String getTipo() {
    return tipo;
  }

  public void setTipo(String tipo) {
    this.tipo = tipo;
  }

  public String getNumero() {
    return numero;
  }

  public void setNumero(String numero) {
    this.numero = numero;
  }

  public String getTitular() {
    return titular;
  }

  public void setTitular(String titular) {
    this.titular = titular;
  }

  public String getNota() {
    return nota;
  }

  public void setNota(String nota) {
    this.nota = nota;
  }

  public int getOrden() {
    return orden;
  }

  public void setOrden(int orden) {
    this.orden = orden;
  }

  public boolean isActivo() {
    return activo;
  }

  public void setActivo(boolean activo) {
    this.activo = activo;
  }
}
