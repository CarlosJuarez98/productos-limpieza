import { Promocion } from './modelos';

/**
 * Precio de promoción de un producto en una fecha (yyyy-mm-dd), aunque la promoción ya haya
 * terminado. Null si ese día no había promoción.
 */
export function precioPromo(
  promos: Promocion[],
  productoId: number | null | undefined,
  fecha: string
): number | null {
  if (productoId == null || !fecha) return null;
  for (const promo of promos) {
    if (fecha < promo.fechaInicio || fecha > promo.fechaFin) continue;
    const linea = promo.productos?.find((p) => p.productoId === productoId);
    if (linea) return Number(linea.precio) || null;
  }
  return null;
}
