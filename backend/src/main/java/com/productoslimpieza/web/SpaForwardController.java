package com.productoslimpieza.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * Forward de rutas Angular a {@code index.html}.
 * Sin esto, Ctrl+Shift+R / URL directa en p.ej. {@code /cuentas-deposito} responde
 * {@code No static resource …} en lugar de cargar la SPA.
 */
@Controller
public class SpaForwardController {

  @RequestMapping(value = {
      "/login",
      "/ventas",
      "/entradas",
      "/armar",
      "/inventario",
      "/uso-casa",
      "/traspasos",
      "/caja",
      "/cuentas-deposito",
      "/apartados",
      "/inversion",
      "/precios",
      "/calcular-precios",
      "/lista-precios",
      "/surtir",
      "/domicilio",
      "/publicidad",
      "/mensaje-producto"
  })
  public String forward() {
    return "forward:/index.html";
  }
}
