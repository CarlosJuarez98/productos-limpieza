package com.productoslimpieza.domain;

import jakarta.persistence.*;

/**
 * Menu que el administrador le quito a un usuario.
 *
 * <p>No es por tenant: el administrador lee y cambia los de todos. Lo que no esta en la tabla se ve,
 * asi un menu nuevo aparece sin capturar nada.
 *
 * @author Carlos Antonio Juarez Rodriguez
 */
@Entity
@Table(
    name = "menus_ocultos",
    uniqueConstraints =
        @UniqueConstraint(name = "uk_menu_oculto", columnNames = {"username", "menu"}))
public class MenuOculto {

  /** Identificador del registro. */
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  /** Usuario al que no se le muestra. */
  @Column(nullable = false, length = 60)
  private String username;

  /** Ruta del menu, por ejemplo /caja. */
  @Column(nullable = false, length = 40)
  private String menu;

  /** Constructor que usa JPA. */
  protected MenuOculto() {}

  /**
   * @param username usuario
   * @param menu ruta del menu
   */
  public MenuOculto(String username, String menu) {
    this.username = username;
    this.menu = menu;
  }

  /**
   * @return ruta del menu
   */
  public String getMenu() {
    return menu;
  }
}
