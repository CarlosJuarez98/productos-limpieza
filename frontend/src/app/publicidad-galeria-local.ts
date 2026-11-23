import { PublicidadGaleriaItem } from './modelos';

/**
 * Semilla de galería (mismas piezas que el backend).
 * Archivos en frontend/public/publicidad/.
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
    // API media: MIME correcto en prod (Chrome a veces falla con /publicidad/…).
    src: `/api/publicidad/media/${file}`,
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

/** Nombre de archivo si es pieza estática del proyecto. */
export function publicidadNombreEstatico(raw: string): string | null {
  const s = (raw || '').trim().split('?')[0];
  const m = s.match(/^\/(?:api\/publicidad\/media\/|publicidad\/)([^/]+)$/);
  return m ? m[1] : null;
}

/** Candidatos de URL para cargar/pintar una imagen de galería. */
export function publicidadSrcCandidatos(raw: string): string[] {
  const s = (raw || '').trim().split('?')[0];
  if (!s) return [];
  if (s.startsWith('blob:') || s.startsWith('data:')) return [s];
  const nombre = publicidadNombreEstatico(s);
  if (nombre) {
    return [`/api/publicidad/media/${nombre}`, `/publicidad/${nombre}`];
  }
  if (s.startsWith('/api/publicidad/galeria/archivo/')) return [s];
  return [s];
}
