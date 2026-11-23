import { PublicidadGaleriaItem } from './modelos';

/**
 * Semilla de galería (mismas piezas que el backend).
 * Viven en frontend/public/publicidad/ → URL /publicidad/… sin API.
 */
export const GALERIA_LOCAL_SEMILLA: PublicidadGaleriaItem[] = (() => {
  const contacto = 'WhatsApp 247-120-6128 · Fracc. Los Álamos #121-C';
  const item = (
    id: string,
    titulo: string,
    descripcion: string,
    file: string,
    textoShare: string
  ): PublicidadGaleriaItem => ({
    id,
    titulo,
    descripcion,
    src: `/publicidad/${file}`,
    textoShare,
    eliminable: false,
  });
  return [
    item('chingon', 'Amorcas chingón', 'Logo / marca', 'amorcas-chingon.png', 'Amorcas — la química perfecta para tu hogar'),
    item('granel', 'Beneficios a granel', 'Promo a granel', 'beneficios-granel.jpg', '¿Ya conoces nuestros productos a granel? Ahorra con Amorcas'),
    item('ropa1', 'Ropa 1', 'Limpieza de ropa', 'ropa-1.jpg', 'Tu ropa limpia y con aroma… Amorcas te ayuda'),
    item('ropa2', 'Ropa 2', 'Limpieza de ropa', 'ropa-2.jpg', 'Limpieza que se nota. Amorcas'),
    item('trastes', 'Trastes', 'Cocina y trastes', 'trastes-1.jpg', 'Trastes brillantes sin esfuerzo — Amorcas'),
    item('coches', 'Lavado de coches', 'Autos', 'lavado-coches.jpg', 'También para tu coche — Amorcas'),
    item('servicios', 'Servicios y recargas', 'Recargas y pagos', 'servicios-recargas.jpg', 'En Amorcas también hay servicios y recargas'),
    item('tarjeta-f', 'Tarjeta frente', contacto, 'tarjeta-frente.jpg', `Amorcas · ${contacto}`),
    item('tarjeta-a', 'Tarjeta atrás', 'Presentación / sello', 'tarjeta-atras.jpg', 'Amorcas · Soluciones de Limpieza'),
    item('letras', 'Logo letras azul', 'Marca', 'letras-fondo-azul.jpg', 'Amorcas — la química perfecta para tu hogar'),
    item('amorcas-c', 'Amorcas C', 'Arte promocional', 'amorcas-c.jpg', 'Amorcas'),
  ];
})();

/** Normaliza src de API/media a archivo estático del front cuando aplica. */
export function publicidadSrcEstatico(raw: string): string {
  const s = (raw || '').trim().split('?')[0];
  const m = s.match(/^\/(?:api\/publicidad\/media\/|publicidad\/)([^/]+)$/);
  if (m) return `/publicidad/${m[1]}`;
  return s;
}
