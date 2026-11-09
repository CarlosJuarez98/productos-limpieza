package com.productoslimpieza.service;

import com.productoslimpieza.domain.CuentaDeposito;
import com.productoslimpieza.repo.CuentaDepositoRepository;
import com.productoslimpieza.web.dto.CuentaDepositoDto;
import com.productoslimpieza.web.dto.CuentaDepositoRequest;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class CuentaDepositoService {

  private static final Set<String> TIPOS = Set.of("TARJETA", "CUENTA", "CLABE", "OTRO");

  private final CuentaDepositoRepository repo;

  public CuentaDepositoService(CuentaDepositoRepository repo) {
    this.repo = repo;
  }

  @Transactional(readOnly = true)
  public List<CuentaDepositoDto> listar(boolean soloActivas) {
    List<CuentaDeposito> list =
        soloActivas ? repo.findByActivoTrueOrderByOrdenAscIdAsc() : repo.findAllByOrderByOrdenAscIdAsc();
    return list.stream().map(this::toDto).toList();
  }

  @Transactional
  public CuentaDepositoDto crear(CuentaDepositoRequest req) {
    CuentaDeposito c = new CuentaDeposito();
    aplicar(c, req);
    if (c.getOrden() == 0) {
      c.setOrden(repo.findAllByOrderByOrdenAscIdAsc().size() + 1);
    }
    return toDto(repo.save(c));
  }

  @Transactional
  public CuentaDepositoDto actualizar(Long id, CuentaDepositoRequest req) {
    CuentaDeposito c =
        repo.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Cuenta no encontrada"));
    aplicar(c, req);
    return toDto(repo.save(c));
  }

  @Transactional
  public void eliminar(Long id) {
    if (!repo.existsById(id)) {
      throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Cuenta no encontrada");
    }
    repo.deleteById(id);
  }

  private void aplicar(CuentaDeposito c, CuentaDepositoRequest req) {
    String alias = trim(req.alias());
    String numero = normalizarNumero(req.numero());
    if (alias.isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Indica un alias (ej. BBVA mamá)");
    }
    if (numero.isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Indica el número de tarjeta o cuenta");
    }
    String tipo = normalizarTipo(req.tipo());
    c.setAlias(alias);
    c.setBanco(blankToNull(req.banco()));
    c.setTipo(tipo);
    c.setNumero(numero);
    c.setTitular(blankToNull(req.titular()));
    c.setNota(blankToNull(req.nota()));
    if (req.orden() != null) c.setOrden(req.orden());
    if (req.activo() != null) c.setActivo(req.activo());
  }

  private static String normalizarTipo(String tipo) {
    String t = (tipo == null || tipo.isBlank()) ? "TARJETA" : tipo.trim().toUpperCase(Locale.ROOT);
    if (!TIPOS.contains(t)) {
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Tipo inválido (usa TARJETA, CUENTA, CLABE u OTRO)");
    }
    return t;
  }

  /** Solo dígitos (y X si enmascaran); espacios/guiones se quitan. */
  private static String normalizarNumero(String raw) {
    if (raw == null) return "";
    return raw.replaceAll("[^0-9Xx]", "").trim();
  }

  private static String trim(String s) {
    return s == null ? "" : s.trim();
  }

  private static String blankToNull(String s) {
    if (s == null) return null;
    String t = s.trim();
    return t.isEmpty() ? null : t;
  }

  private CuentaDepositoDto toDto(CuentaDeposito c) {
    return new CuentaDepositoDto(
        c.getId(),
        c.getAlias(),
        c.getBanco(),
        c.getTipo(),
        c.getNumero(),
        c.getTitular(),
        c.getNota(),
        c.getOrden(),
        c.isActivo());
  }
}
