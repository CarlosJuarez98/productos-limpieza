import { DIR_AMORCAS, HORARIO_ATENCION, saludoPublicidad } from './ticket-whatsapp.util';

export type ProductoMensaje = {
  nombre: string;
  precioVentaHoy: number;
  vendePor?: string | null;
  vendePorLabel?: string | null;
  usaBaston?: boolean;
  esBaston?: boolean;
};

export type GrupoMensajeProducto = {
  pieza: boolean;
  precioUnitario: number;
  nombres: string[];
  lineas: LineaPrecioMensaje[];
};

/** Cobro al cliente: solo pesos enteros o .50 (13.10→13.50, 13.80→14). */
export function pesoCobroCliente(n: number): number {
  const v = Math.round(n * 100) / 100;
  const entero = Math.floor(v + 1e-9);
  const frac = Math.round((v - entero) * 100) / 100;
  if (frac === 0) return entero;
  if (frac <= 0.5) return entero + 0.5;
  return entero + 1;
}

export function esProductoPieza(p: ProductoMensaje | null | undefined): boolean {
  if (!p) return false;
  if (p.usaBaston && !p.esBaston) return true;
  if (p.vendePorLabel && /piez/i.test(p.vendePorLabel)) return true;
  const u = (p.vendePor || '').toString().trim().toUpperCase();
  return u === 'PIEZA' || u === 'PZA' || u === 'PZ' || u.startsWith('PIEZ');
}

export function precioCantidadProducto(p: ProductoMensaje, cantidad: number): number | null {
  const unit = Number(p.precioVentaHoy);
  const cant = Number(cantidad);
  if (!Number.isFinite(unit) || unit <= 0 || !Number.isFinite(cant) || cant <= 0) return null;
  return pesoCobroCliente(unit * cant);
}

export function fmtDineroMensaje(n: number): string {
  const entero = Math.abs(n - Math.round(n)) < 0.005;
  return entero ? `$${Math.round(n)}` : `$${n.toFixed(2)}`;
}

export function fmtCantidadMensaje(n: number): string {
  const r = Math.round(n * 1000) / 1000;
  return Number.isInteger(r) ? String(r) : String(r);
}

export type LineaPrecioMensaje = {
  cantidad: number;
  etiqueta: string;
  precio: number;
};

/** Precios que van en el mensaje: litro, medio y cuarto, o la pieza, más la cantidad extra si la hay. */
export function lineasPrecioMensaje(
  p: ProductoMensaje,
  cantidadExtra: number | null
): LineaPrecioMensaje[] {
  const pieza = esProductoPieza(p);
  const base = pieza
    ? [{ cantidad: 1, etiqueta: 'La pieza' }]
    : [
        { cantidad: 1, etiqueta: 'El litro' },
        { cantidad: 0.5, etiqueta: 'El medio litro' },
        { cantidad: 0.25, etiqueta: 'El cuarto de litro' },
      ];

  const extra = normalizarCantidad(cantidadExtra, pieza);
  const lineas = [...base];
  if (extra != null && !lineas.some((l) => Math.abs(l.cantidad - extra) < 0.0005)) {
    lineas.push({ cantidad: extra, etiqueta: etiquetaCantidad(extra, pieza) });
  }

  return lineas
    .map((l) => {
      const precio = precioCantidadProducto(p, l.cantidad);
      return precio == null ? null : { ...l, precio };
    })
    .filter((l): l is LineaPrecioMensaje => !!l);
}

/** Junta productos con el mismo precio y la misma unidad (litro o pieza). */
export function agruparProductosMensaje(
  productos: ProductoMensaje[],
  cantidadExtra: number | null
): GrupoMensajeProducto[] {
  const validos = (productos || []).filter((p) => {
    const nombre = (p.nombre || '').trim();
    const precio = Number(p.precioVentaHoy);
    return !!nombre && Number.isFinite(precio) && precio > 0;
  });
  const mismaUnidad = unidadComun(validos);
  const extra = mismaUnidad == null ? null : cantidadExtra;

  const mapa = new Map<string, ProductoMensaje[]>();
  for (const p of validos) {
    const pieza = esProductoPieza(p);
    const precio = Math.round(Number(p.precioVentaHoy) * 100) / 100;
    const key = `${pieza ? 'P' : 'L'}|${precio.toFixed(2)}`;
    const lista = mapa.get(key) || [];
    lista.push(p);
    mapa.set(key, lista);
  }

  return [...mapa.values()].map((lista) => {
    const ordenados = [...lista].sort((a, b) =>
      a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
    );
    const muestra = ordenados[0];
    return {
      pieza: esProductoPieza(muestra),
      precioUnitario: Math.round(Number(muestra.precioVentaHoy) * 100) / 100,
      nombres: ordenados.map((p) => p.nombre.trim()),
      lineas: lineasPrecioMensaje(muestra, extra),
    };
  });
}

export function unidadComun(productos: ProductoMensaje[]): 'LITROS' | 'PIEZA' | null {
  if (!productos.length) return null;
  const pieza = esProductoPieza(productos[0]);
  if (productos.some((p) => esProductoPieza(p) !== pieza)) return null;
  return pieza ? 'PIEZA' : 'LITROS';
}

/**
 * Mensaje para cuando preguntan por uno o varios productos.
 * Si varios cuestan lo mismo, van juntos con un solo bloque de precios.
 */
export function armarTextoMensajeProductos(
  productos: ProductoMensaje[],
  cantidadExtra: number | null
): string {
  const grupos = agruparProductosMensaje(productos, cantidadExtra);
  if (!grupos.length) return '';

  const cuerpo: string[] = [];
  if (grupos.length === 1 && grupos[0].nombres.length === 1) {
    cuerpo.push(`Sí, tengo ${grupos[0].nombres[0]}.`, '');
    cuerpo.push(...grupos[0].lineas.map((l) => `• ${l.etiqueta}: ${fmtDineroMensaje(l.precio)}`));
  } else if (grupos.length === 1) {
    cuerpo.push('Sí, los tengo. Todos cuestan lo mismo:', '');
    cuerpo.push(...grupos[0].nombres.map((n) => `• ${n}`));
    cuerpo.push('');
    cuerpo.push(...grupos[0].lineas.map((l) => `• ${l.etiqueta}: ${fmtDineroMensaje(l.precio)}`));
  } else {
    cuerpo.push('Sí, los tengo:', '');
    grupos.forEach((g, i) => {
      if (i > 0) cuerpo.push('');
      if (g.nombres.length === 1) {
        cuerpo.push(g.nombres[0]);
      } else {
        cuerpo.push('Estos cuestan lo mismo:');
        cuerpo.push(...g.nombres.map((n) => `• ${n}`));
        cuerpo.push('');
      }
      cuerpo.push(...g.lineas.map((l) => `• ${l.etiqueta}: ${fmtDineroMensaje(l.precio)}`));
    });
  }

  return [
    saludoPublicidad(),
    '',
    ...cuerpo,
    '',
    '💳 Aceptamos pago con tarjeta o efectivo',
    `🕘 Horario de atención: ${HORARIO_ATENCION}`,
    `📍 ${DIR_AMORCAS}`,
  ].join('\n');
}

/** Un solo producto. */
export function armarTextoMensajeProducto(
  p: ProductoMensaje | null,
  cantidadExtra: number | null
): string {
  return armarTextoMensajeProductos(p ? [p] : [], cantidadExtra);
}

function normalizarCantidad(raw: number | null, pieza: boolean): number | null {
  if (raw == null || (raw as unknown) === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (pieza) {
    const ent = Math.round(n);
    return ent >= 1 ? ent : null;
  }
  return Math.round(n * 1000) / 1000;
}

function etiquetaCantidad(cant: number, pieza: boolean): string {
  if (pieza) {
    return cant === 1 ? 'La pieza' : `${fmtCantidadMensaje(cant)} piezas`;
  }
  if (Math.abs(cant - 1) < 0.0005) return 'El litro';
  if (Math.abs(cant - 0.5) < 0.0005) return 'El medio litro';
  if (Math.abs(cant - 0.25) < 0.0005) return 'El cuarto de litro';
  if (Math.abs(cant - 1.5) < 0.0005) return 'Litro y medio';
  return `${fmtCantidadMensaje(cant)} litros`;
}
