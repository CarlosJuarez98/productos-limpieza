/**
 * Publicidad por categoría: mismo diseño que el ticket de domicilio (WhatsApp).
 */
import { generarTicketPng } from './ticket-whatsapp.util';

/** Departamento de un lote de publicidad. */
export type DeptoPromo = 'LIMPIEZA' | 'JARCERIA';

/** @deprecated Preferir id de categoría editable (string). */
export type CategoriaPromo =
  | 'lavado'
  | 'cocina'
  | 'suavizante'
  | 'aroma'
  | 'manos'
  | 'jarceria'
  | string;

/** Definición editable de categoría (viene del API). */
export type CategoriaPromoDef = {
  id: string;
  nombre: string;
  depto: DeptoPromo;
  /** Productos del inventario (N:N con otras categorías). */
  productoIds: number[];
  slogan?: string | null;
  /** URL de foto realista (upload o /publicidad/…). */
  imagenSrc?: string | null;
};

export type CategoriaConteo = CategoriaPromoDef & { count: number; label: string };

export type PromoGenerada = {
  id: string;
  titulo: string;
  descripcion: string;
  src: string;
  textoShare: string;
  blob: Blob;
  vertical?: boolean;
  /** Departamento del lote (limpieza / jarcería). */
  departamento?: DeptoPromo;
  /** Id de categoría editable. */
  categoria?: string;
};

export type ProductoPromo = {
  id: number;
  nombre: string;
  precioVentaHoy: number;
  vendePor: 'LITROS' | 'PIEZA';
  departamento?: 'LIMPIEZA' | 'JARCERIA' | string;
};

type PrecioItem = { nombre: string; precio: string };

type Categoria = 'LIMPIEZA' | 'JARCERIA' | 'MIXTO';

type GrupoTema = 'lavado' | 'cocina' | 'suavizante' | 'aroma' | 'manos' | 'jarceria' | 'mixto';

type StickerKey = 'detergente' | 'trastes' | 'jarceria' | 'burbujas';

/** Motivo visual ligado al producto (PNG o dibujo canvas). */
type StickerMotivo =
  | StickerKey
  | 'guantes'
  | 'fibra'
  | 'escoba'
  | 'trapeador'
  | 'jalador'
  | 'recogedor'
  | 'cubeta'
  | 'cepillo'
  | 'esponja'
  | 'suavizante'
  | 'cloro'
  | 'aroma'
  | 'manos';

type TemaFlyer = {
  titulo: string;
  categoria: Categoria;
  grupo: GrupoTema;
  headline: string;
  slogan: string;
  fondo: string;
  acentoTitulo: string;
  acentoSlogan: string;
};

type Composicion = {
  id: string;
  tema: TemaFlyer;
  vertical: boolean;
  precios: PrecioItem[];
};

/** Paleta Amorcas extraída del logo (navy · teal · lima). */
const Brand = {
  navy: '#183060',
  navyDeep: '#102038',
  teal: '#28A0B8',
  tealDeep: '#1A7A8C',
  lime: '#B0D040',
  limeDeep: '#7CB82E',
  limeSoft: '#D4E878',
  soft: '#E8F5F8',
  mint: '#F2F8E8',
  paper: '#F7FBFC',
  sky: '#E4F4F8',
  drop: '#A8D0D8',
} as const;

const CONTACTO = 'WhatsApp 247-120-6128 · Fracc. Los Álamos #121-C';
const TEL = '247-120-6128';
const DIR = 'FRACC. LOS ALAMOS #121-C';

/** Familias estrictas (sin mezclar jabón de manos con suavizante, etc.). */
const KEY_GRUPO: Record<GrupoTema, RegExp> = {
  manos: /jab[oó]n\s*manos|crema\s*manos/i,
  suavizante: /downy|suavitel|suaviz/i,
  aroma: /aromatiz|fabuloso|^pino$|pinol|creolina|almorol/i,
  lavado: /jab[oó]n\s*tipo|ariel|persil|zote|vanish|carisma|detercon|mas\s*color|\broma\b|deterg/i,
  cocina:
    /axion|brazo|braso|cloro|desengr|sosa|sarro|vidrios|hipoclor|teflon|abrillantador|pastilla\s*de\s*cloro/i,
  jarceria:
    /escoba|trapo|fibra|jalador|recogedor|trapeador|cepillo|esponja|cubeta|trape|mechudo|pa[nñ]o|guante/i,
  mixto: /./,
};

/** Orden de clasificación: lo más específico primero. */
const ORDEN_GRUPO: GrupoTema[] = ['manos', 'suavizante', 'aroma', 'lavado', 'cocina', 'jarceria'];

function clasificarProducto(nombre: string): GrupoTema {
  const n = nombre || '';
  for (const g of ORDEN_GRUPO) {
    if (KEY_GRUPO[g].test(n)) return g;
  }
  return 'mixto';
}

/** Pool de eslóganes por familia (≥3 para que el lote no repita). */
function poolSlogans(grupo: GrupoTema): string[] {
  switch (grupo) {
    case 'aroma':
      return [
        '¡AROMA QUE LLENA TU CASA AL PRECIO DEL GRANEL!',
        '¡TU HOGAR HUELE INCREÍBLE SIN GASTAR DE MÁS!',
        '¡FRAGANCIA DE MARCA, LITRO A PRECIO AMORCAS!',
        '¡PERFUME EN CADA RINCÓN, AHORRO EN CADA LITRO!',
      ];
    case 'suavizante':
      return [
        '¡ROPA SUAVE Y PERFUMADA AL PRECIO DEL GRANEL!',
        '¡SUAVIDAD QUE DURA Y PRECIO QUE CONVIENE!',
        '¡TU ROPA QUEDA COMO NUEVA, SIN GASTAR DE MÁS!',
        '¡SUAVITEL Y DOWNY AL PRECIO DEL GRANEL!',
      ];
    case 'manos':
      return [
        '¡MANOS LIMPIAS Y SUAVES, LITRO A BUEN PRECIO!',
        '¡JABÓN PARA MANOS A GRANEL: AHORRA CADA DÍA!',
        '¡HIGIENE DIARIA SIN PAGAR DE MÁS!',
      ];
    case 'cocina':
      return [
        '¡DESENGRASA FUERTE Y AHORRA EN CADA LITRO!',
        '¡TRASTES Y COCINA BRILLANTES SIN GASTAR DE MÁS!',
        '¡QUITA LA GRASA FÁCIL, AL PRECIO DEL GRANEL!',
      ];
    case 'lavado':
      return [
        '¡LAVA MÁS ROPA Y GASTA MENOS EN CADA LITRO!',
        '¡JABÓN DE MARCA, PRECIO DE GRANEL!',
        '¡ROPA LIMPIA Y AHORRO EN CADA LAVADA!',
        '¡DETERGENTE QUE RINDE, PRECIO QUE CONVIENE!',
      ];
    case 'jarceria':
      return [
        '¡TODO PARA DEJAR TU CASA IMPECABLE!',
        '¡DE LA ESCOBA AL TRAPEADOR, LO TENEMOS!',
        '¡JARCERÍA COMPLETA AL MEJOR PRECIO!',
        '¡LO QUE NECESITAS PARA LIMPIAR DE VERDAD!',
      ];
    default:
      return [
        '¡CALIDAD DE MARCA, PRECIO DE GRANEL!',
        '¡LLEVA SOLO LO QUE NECESITAS Y AHORRA!',
        '¡PRODUCTOS DE LIMPIEZA AL PRECIO AMORCAS!',
      ];
  }
}

function familiaDePreciosOGrupo(precios: PrecioItem[], grupo: GrupoTema): GrupoTema {
  const votos: Partial<Record<GrupoTema, number>> = {};
  for (const p of precios) {
    const g = clasificarProducto(p.nombre);
    votos[g] = (votos[g] || 0) + 1;
  }
  let familia = grupo;
  let best = 0;
  for (const [g, n] of Object.entries(votos) as [GrupoTema, number][]) {
    if (n > best && g !== 'mixto') {
      best = n;
      familia = g;
    }
  }
  return familia;
}

/** Un eslogan acorde a la familia; si `usados` viene, no repite. */
function sloganParaProductos(
  precios: PrecioItem[],
  grupo: GrupoTema,
  usados?: Set<string>
): string {
  const familia = familiaDePreciosOGrupo(precios, grupo);
  const pool = poolSlogans(familia);
  const libres = usados ? pool.filter((s) => !usados.has(s)) : pool;
  const pick = libres.length ? rand(libres) : rand(pool);
  if (usados) usados.add(pick);
  return pick;
}

const TEMAS: TemaFlyer[] = [
  {
    titulo: 'Día de lavado',
    categoria: 'LIMPIEZA',
    grupo: 'lavado',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡LAVA MÁS ROPA Y GASTA MENOS EN CADA LITRO!',
    fondo: Brand.paper,
    acentoTitulo: Brand.teal,
    acentoSlogan: Brand.navy,
  },
  {
    titulo: 'Ropa limpia',
    categoria: 'LIMPIEZA',
    grupo: 'lavado',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡JABÓN DE MARCA, PRECIO DE GRANEL!',
    fondo: Brand.sky,
    acentoTitulo: Brand.limeDeep,
    acentoSlogan: Brand.navy,
  },
  {
    titulo: 'Cocina / trastes',
    categoria: 'LIMPIEZA',
    grupo: 'cocina',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡DESENGRASA FUERTE Y AHORRA EN CADA LITRO!',
    fondo: Brand.mint,
    acentoTitulo: Brand.navy,
    acentoSlogan: Brand.tealDeep,
  },
  {
    titulo: 'Aromatizantes',
    categoria: 'LIMPIEZA',
    grupo: 'aroma',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡AROMA QUE LLENA TU CASA AL PRECIO DEL GRANEL!',
    fondo: Brand.soft,
    acentoTitulo: Brand.teal,
    acentoSlogan: Brand.navy,
  },
  {
    titulo: 'Suavizantes',
    categoria: 'LIMPIEZA',
    grupo: 'suavizante',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡ROPA SUAVE Y PERFUMADA AL PRECIO DEL GRANEL!',
    fondo: Brand.paper,
    acentoTitulo: Brand.limeDeep,
    acentoSlogan: Brand.tealDeep,
  },
  {
    titulo: 'Jabón de manos',
    categoria: 'LIMPIEZA',
    grupo: 'manos',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡MANOS LIMPIAS Y SUAVES, LITRO A BUEN PRECIO!',
    fondo: Brand.sky,
    acentoTitulo: Brand.teal,
    acentoSlogan: Brand.navy,
  },
  {
    titulo: 'Jarcería y hogar',
    categoria: 'JARCERIA',
    grupo: 'jarceria',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡TODO PARA DEJAR TU CASA IMPECABLE!',
    fondo: Brand.sky,
    acentoTitulo: Brand.navy,
    acentoSlogan: Brand.teal,
  },
  {
    titulo: 'Equípate hoy',
    categoria: 'JARCERIA',
    grupo: 'jarceria',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡DE LA ESCOBA AL TRAPEADOR, LO TENEMOS!',
    fondo: Brand.mint,
    acentoTitulo: Brand.tealDeep,
    acentoSlogan: Brand.navy,
  },
  {
    titulo: 'Kit de limpieza',
    categoria: 'JARCERIA',
    grupo: 'jarceria',
    headline: 'PRODUCTOS DE LIMPIEZA\nA GRANEL',
    slogan: '¡LO ESENCIAL PARA UNA CASA QUE BRILLA!',
    fondo: Brand.paper,
    acentoTitulo: Brand.limeDeep,
    acentoSlogan: Brand.navy,
  },
];

/** Carga imagen por fetch→blob (más fiable que Image() con SW/caché). */
async function loadImage(src: string): Promise<HTMLImageElement | null> {
  try {
    const res = await fetch(src, { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const blob = await res.blob();
    if (!blob || blob.size < 32) return null;
    // Evitar HTML de SPA (index) o JSON de error pintados como “imagen”.
    if (ct.includes('text/html') || ct.includes('application/json')) return null;
    if (ct && !ct.startsWith('image/') && !ct.includes('octet-stream')) return null;
    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(blob);
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const cctx = c.getContext('2d');
        if (!cctx || !bmp.width || !bmp.height) {
          bmp.close();
          return null;
        }
        cctx.drawImage(bmp, 0, 0);
        bmp.close();
        const url = c.toDataURL('image/png');
        return await new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = url;
        });
      } catch {
        /* cae a blob URL */
      }
    }
    const url = URL.createObjectURL(blob);
    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (w > 0 && h > 0) resolve(img);
        else {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  } catch {
    return null;
  }
}

/** Prueba varias rutas: API (disco/JAR) y estáticos del front. */
async function loadPublicidadMedia(name: string, bust: string): Promise<HTMLImageElement | null> {
  const safe = encodeURIComponent(name).replace(/%2F/gi, '/');
  const urls = [
    `/api/publicidad/media/${safe}?${bust}`,
    `/publicidad/${safe}?${bust}`,
    `/publicidad/${safe}`,
  ];
  for (const u of urls) {
    const img = await loadImage(u);
    if (img) return img;
  }
  return null;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function rand<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function fmtPrecio(p: ProductoPromo): string {
  const n = Number(p.precioVentaHoy);
  if (!Number.isFinite(n) || n <= 0) return '';
  const entero = Math.abs(n - Math.round(n)) < 0.005;
  const num = entero ? `$${Math.round(n)}` : `$${n.toFixed(2)}`;
  return p.vendePor === 'LITROS' ? `${num}/litro` : `${num}/pieza`;
}

function deptoDe(p: ProductoPromo): 'LIMPIEZA' | 'JARCERIA' {
  if (p.departamento === 'JARCERIA' || p.departamento === 'LIMPIEZA') return p.departamento;
  return p.vendePor === 'PIEZA' ? 'JARCERIA' : 'LIMPIEZA';
}

/** Solo productos de la misma familia (nunca rellenar con otros). */
function pickDesdeInventario(
  inv: ProductoPromo[],
  categoria: Categoria,
  cuantos: number,
  grupo: GrupoTema
): PrecioItem[] {
  const activos = inv.filter((p) => Number(p.precioVentaHoy) > 0 && (p.nombre || '').trim());
  const depto: DeptoPromo = categoria === 'JARCERIA' ? 'JARCERIA' : 'LIMPIEZA';
  const delDepto = activos.filter((p) => deptoDe(p) === depto);
  if (!delDepto.length) return [];

  const delGrupo = delDepto.filter((p) => clasificarProducto(p.nombre) === grupo);
  if (!delGrupo.length) return [];

  return shuffle(delGrupo)
    .slice(0, Math.min(cuantos, delGrupo.length))
    .map((p) => ({
      nombre: p.nombre.trim(),
      precio: fmtPrecio(p),
    }));
}

/** ¿El producto está asignado a la categoría (por id)? */
export function productoEnCategoria(p: ProductoPromo, cat: CategoriaPromoDef): boolean {
  if (!p || !(p.nombre || '').trim()) return false;
  if (Number(p.precioVentaHoy) <= 0) return false;
  const ids = cat.productoIds || [];
  if (!ids.length) return false;
  return ids.includes(p.id);
}

export function productosDeCategoria(
  inventario: ProductoPromo[],
  cat: CategoriaPromoDef
): ProductoPromo[] {
  const ids = cat.productoIds || [];
  if (!ids.length) return [];
  const byId = new Map(inventario.map((p) => [p.id, p]));
  const out: ProductoPromo[] = [];
  for (const id of ids) {
    const p = byId.get(id);
    if (p && productoEnCategoria(p, cat)) out.push(p);
  }
  return out;
}

/** Cuenta productos con precio según categorías editables. */
export function contarCategoriasPublicidad(
  inventario: ProductoPromo[],
  categorias: CategoriaPromoDef[] = []
): CategoriaConteo[] {
  return categorias.map((c) => ({
    ...c,
    label: c.nombre,
    count: productosDeCategoria(inventario, c).length,
  }));
}

function familiaDePrecios(precios: PrecioItem[], fallback: GrupoTema): GrupoTema {
  const votos: Partial<Record<GrupoTema, number>> = {};
  for (const p of precios) {
    const g = clasificarProducto(p.nombre);
    if (g === 'mixto') continue;
    votos[g] = (votos[g] || 0) + 1;
  }
  let best = fallback;
  let n = 0;
  for (const [g, c] of Object.entries(votos) as [GrupoTema, number][]) {
    if (c > n) {
      n = c;
      best = g;
    }
  }
  return best;
}

/** Motivo visual según el nombre del producto (guantes → guantes, fibra → fibra…). */
function motivoDeProducto(nombre: string): StickerMotivo {
  const n = nombre || '';
  if (/guante/i.test(n)) return 'guantes';
  if (/fibra(?!\s*verde)/i.test(n) && !/esponja/i.test(n)) return 'fibra';
  if (/escoba/i.test(n)) return 'escoba';
  if (/trape|mechudo/i.test(n)) return 'trapeador';
  if (/jalador/i.test(n)) return 'jalador';
  if (/recogedor/i.test(n)) return 'recogedor';
  if (/cubeta/i.test(n)) return 'cubeta';
  if (/cepillo/i.test(n)) return 'cepillo';
  if (/esponja|fibr[ao]\s*verde|scotch/i.test(n)) return 'esponja';
  if (/downy|suavitel|suaviz/i.test(n)) return 'suavizante';
  if (/jab[oó]n\s*(de\s*)?manos|crema\s*manos/i.test(n)) return 'manos';
  if (/axion|brazo|braso|desengr|teflon|vidrios|trastes|lava\s*trastes/i.test(n)) return 'trastes';
  if (/cloro|sosa|hipoclor|sarro|destapaca|pastilla\s*de\s*cloro/i.test(n)) return 'cloro';
  if (/aromatiz|fabuloso|\bpino\b|pinol|creolina|almorol|aroma/i.test(n)) return 'aroma';
  if (/jab[oó]n|ariel|persil|zote|vanish|carisma|detercon|mas\s*color|\broma\b|deterg/i.test(n))
    return 'detergente';
  if (/trapo|pa[nñ]o|jarcer/i.test(n)) return 'jarceria';
  // Sin deco genérico: líquidos desconocidos → detergente
  return 'detergente';
}

/** 2–3 motivos del tema del lote (collage Canva, no una botella por renglón). */
function motivosCollage(precios: PrecioItem[], familia: GrupoTema): StickerMotivo[] {
  const fromList: StickerMotivo[] = [];
  for (const p of precios) {
    const m = motivoDeProducto(p.nombre);
    if (m === 'burbujas' || fromList.includes(m)) continue;
    fromList.push(m);
    if (fromList.length >= 3) break;
  }
  const extras: Record<GrupoTema, StickerMotivo[]> = {
    lavado: ['detergente', 'suavizante', 'esponja'],
    suavizante: ['suavizante', 'detergente', 'aroma'],
    aroma: ['aroma', 'cloro', 'manos'],
    cocina: ['trastes', 'esponja', 'guantes'],
    manos: ['manos', 'esponja', 'trastes'],
    jarceria: ['escoba', 'trapeador', 'guantes'],
    mixto: ['detergente', 'trastes', 'esponja'],
  };
  for (const m of extras[familia] || extras.mixto) {
    if (fromList.length >= 3) break;
    if (!fromList.includes(m)) fromList.push(m);
  }
  return fromList.slice(0, 3);
}

/** Quita fondo negro/blanco de stickers deco (como en Ropa / Trastes). */
function cleanSticker(img: HTMLImageElement, size: number): HTMLCanvasElement | null {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return null;
  const scale = Math.min(size / iw, size / ih);
  const dw = Math.max(1, Math.round(iw * scale));
  const dh = Math.max(1, Math.round(ih * scale));
  const off = document.createElement('canvas');
  off.width = dw;
  off.height = dh;
  const octx = off.getContext('2d', { willReadFrequently: true });
  if (!octx) return null;
  octx.clearRect(0, 0, dw, dh);
  octx.drawImage(img, 0, 0, dw, dh);
  const pix = octx.getImageData(0, 0, dw, dh);
  const d = pix.data;
  const n = dw * dh;
  const protect = new Uint8Array(n);
  const chroma = (r: number, g: number, b: number) =>
    Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (d[o + 3] < 180) continue;
    const r = d[o];
    const g = d[o + 1];
    const b = d[o + 2];
    // Fondo negro o casi blanco → no proteger (se elimina)
    const casiNegro = r < 28 && g < 28 && b < 28;
    const casiBlanco = r > 245 && g > 245 && b > 245;
    if (casiNegro || casiBlanco) continue;
    if (chroma(r, g, b) > 22 || r < 140) protect[i] = 1;
  }
  const rad = Math.max(3, Math.round(Math.min(dw, dh) * 0.01));
  const protect2 = new Uint8Array(n);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const i = y * dw + x;
      if (!protect[i]) continue;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy > rad * rad) continue;
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= dw || yy >= dh) continue;
          protect2[yy * dw + xx] = 1;
        }
      }
    }
  }
  for (let i = 0; i < n; i++) {
    if (protect2[i]) continue;
    const o = i * 4;
    d[o] = 0;
    d[o + 1] = 0;
    d[o + 2] = 0;
    d[o + 3] = 0;
  }
  octx.putImageData(pix, 0, 0);
  return off;
}

function drawSticker(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  size: number,
  rotDeg: number
): void {
  if (!img) return;
  const cleaned = cleanSticker(img, size);
  if (!cleaned) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.drawImage(cleaned, -cleaned.width / 2, -cleaned.height / 2);
  ctx.restore();
}

/** Quita fondo blanco de fotos de producto (botella flota, no “sticker en caja”). */
function productoSinFondo(img: HTMLImageElement, maxSide: number): HTMLCanvasElement | null {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return null;
  const scale = Math.min(maxSide / iw, maxSide / ih, 1.35);
  const dw = Math.max(1, Math.round(iw * scale));
  const dh = Math.max(1, Math.round(ih * scale));
  const off = document.createElement('canvas');
  off.width = dw;
  off.height = dh;
  const octx = off.getContext('2d', { willReadFrequently: true });
  if (!octx) return null;
  octx.drawImage(img, 0, 0, dw, dh);
  const pix = octx.getImageData(0, 0, dw, dh);
  const d = pix.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const sat = mx - mn;
    // Fondo estudio blanco / casi blanco
    if (r > 228 && g > 228 && b > 228 && sat < 18) {
      d[i + 3] = 0;
      continue;
    }
    if (r > 242 && g > 242 && b > 242) {
      d[i + 3] = 0;
    }
  }
  octx.putImageData(pix, 0, 0);
  return off;
}

/** Aura + brillos de limpieza detrás del producto. */
function drawAuraProducto(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  tema: TemaFlyer
): void {
  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(w, h) * 0.62);
  glow.addColorStop(0, hexAlpha(tema.acentoTitulo, 0.38));
  glow.addColorStop(0.45, hexAlpha(Brand.lime, 0.18));
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.58, h * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Burbujas (frescura / limpieza)
  const bubbles: [number, number, number, number][] = [
    [cx - w * 0.38, cy - h * 0.28, w * 0.07, 0.35],
    [cx + w * 0.34, cy - h * 0.18, w * 0.05, 0.4],
    [cx + w * 0.28, cy + h * 0.22, w * 0.09, 0.28],
    [cx - w * 0.3, cy + h * 0.3, w * 0.045, 0.45],
    [cx + w * 0.12, cy - h * 0.42, w * 0.035, 0.5],
  ];
  for (const [bx, by, br, a] of bubbles) {
    ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = Math.max(2, br * 0.12);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(bx - br * 0.28, by - br * 0.28, br * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Producto hero flotante (sin marco): quita fondo blanco, aura y sombra.
 * Se ve a anuncio de limpieza, no a sticker en caja.
 */
function drawProductoHeroFlotante(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  safe: { xMin: number; xMax: number; yMin: number; yMax: number },
  tema: TemaFlyer
): void {
  const colW = Math.max(40, safe.xMax - safe.xMin);
  const colH = Math.max(40, safe.yMax - safe.yMin);
  const cx = (safe.xMin + safe.xMax) / 2 + colW * 0.04;
  const cy = (safe.yMin + safe.yMax) / 2;
  const maxSide = Math.min(colW * 1.15, colH * 0.98);

  drawAuraProducto(ctx, cx, cy, colW, colH, tema);

  const cleaned = productoSinFondo(img, Math.round(maxSide * 1.5));
  const drawW = cleaned ? cleaned.width : 0;
  const drawH = cleaned ? cleaned.height : 0;
  if (!cleaned || !drawW || !drawH) {
    // Fallback contain si no se pudo limpiar
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const sc = Math.min(maxSide / iw, maxSide / ih);
    const dw = iw * sc;
    const dh = ih * sc;
    ctx.save();
    ctx.shadowColor = 'rgba(16, 32, 56, 0.35)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 18;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.restore();
    return;
  }

  const sc = Math.min(maxSide / drawW, maxSide / drawH);
  const dw = drawW * sc;
  const dh = drawH * sc;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-3 * Math.PI) / 180);
  // Sombra elíptica en la base
  ctx.fillStyle = 'rgba(16, 32, 56, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, dh * 0.48, dw * 0.38, dh * 0.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'rgba(16, 32, 56, 0.4)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 16;
  ctx.drawImage(cleaned, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

/**
 * Columna derecha: producto flotante con aura (categoría o foto del tema).
 */
function drawCanvaCollage(
  ctx: CanvasRenderingContext2D,
  motivos: StickerMotivo[],
  fotos: Stickers,
  safe: { xMin: number; xMax: number; yMin: number; yMax: number },
  tema: TemaFlyer,
  fotoCategoria: HTMLImageElement | null = null
): void {
  const hero =
    fotoCategoria ||
    motivos.map((m) => fotos[m] ?? null).find((img): img is HTMLImageElement => !!img) ||
    null;

  if (hero) {
    drawProductoHeroFlotante(ctx, hero, safe, tema);
    return;
  }

  const motivo = motivos.find((m) => m !== 'burbujas') || 'detergente';
  const cx = (safe.xMin + safe.xMax) / 2;
  const cy = (safe.yMin + safe.yMax) / 2;
  const colW = safe.xMax - safe.xMin;
  const colH = safe.yMax - safe.yMin;
  drawAuraProducto(ctx, cx, cy, colW, colH, tema);
  ctx.save();
  ctx.translate(cx, cy);
  drawCanvasMotivo(ctx, motivo, Math.min(colW, colH) * 0.82);
  ctx.restore();
}

/** Iconos simples y coloridos por tipo de producto (centrados en 0,0). */
function drawCanvasMotivo(ctx: CanvasRenderingContext2D, motivo: StickerMotivo, size: number): void {
  const s = size;
  ctx.save();
  switch (motivo) {
    case 'guantes': {
      // Un solo guante (antes el par parecía sticker repetido)
      ctx.fillStyle = '#F5D76E';
      ctx.strokeStyle = '#C9A227';
      ctx.lineWidth = s * 0.04;
      ctx.beginPath();
      ctx.ellipse(0, s * 0.06, s * 0.18, s * 0.3, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const fx = -s * 0.12 + i * s * 0.08;
        ctx.beginPath();
        ctx.ellipse(fx, -s * 0.24, s * 0.038, s * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'fibra': {
      // Fibra verde típica
      const w = s * 0.55;
      const h = s * 0.38;
      ctx.fillStyle = '#2E8B57';
      ctx.strokeStyle = '#1B5E3A';
      ctx.lineWidth = s * 0.03;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 8, -h / 2);
      ctx.arcTo(w / 2, -h / 2, w / 2, h / 2, 8);
      ctx.arcTo(w / 2, h / 2, -w / 2, h / 2, 8);
      ctx.arcTo(-w / 2, h / 2, -w / 2, -h / 2, 8);
      ctx.arcTo(-w / 2, -h / 2, w / 2, -h / 2, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const yy = -h / 2 + 6 + i * (h / 6);
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 4, yy);
        ctx.lineTo(w / 2 - 4, yy);
        ctx.stroke();
      }
      ctx.fillStyle = '#FF6B4A';
      ctx.fillRect(-w / 2, h / 2 - h * 0.22, w, h * 0.22);
      break;
    }
    case 'escoba': {
      ctx.fillStyle = '#C4A574';
      ctx.fillRect(-s * 0.04, -s * 0.4, s * 0.08, s * 0.55);
      ctx.fillStyle = '#E85D04';
      ctx.beginPath();
      ctx.moveTo(-s * 0.28, s * 0.12);
      ctx.lineTo(s * 0.28, s * 0.12);
      ctx.lineTo(s * 0.22, s * 0.4);
      ctx.lineTo(-s * 0.22, s * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#9A3B02';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    }
    case 'trapeador': {
      ctx.fillStyle = '#8B6914';
      ctx.fillRect(-s * 0.035, -s * 0.42, s * 0.07, s * 0.5);
      ctx.fillStyle = '#5B8DEF';
      for (let i = 0; i < 7; i++) {
        const a = -0.7 + i * 0.22;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.05);
        ctx.quadraticCurveTo(Math.sin(a) * s * 0.25, s * 0.25, Math.sin(a) * s * 0.35, s * 0.42);
        ctx.lineWidth = s * 0.045;
        ctx.strokeStyle = i % 2 ? '#4A7AD4' : '#7BA3F0';
        ctx.stroke();
      }
      break;
    }
    case 'jalador': {
      ctx.fillStyle = '#555';
      ctx.fillRect(-s * 0.03, -s * 0.35, s * 0.06, s * 0.45);
      ctx.fillStyle = '#2EC4B6';
      ctx.fillRect(-s * 0.32, s * 0.08, s * 0.64, s * 0.12);
      ctx.fillStyle = '#1A8A80';
      ctx.fillRect(-s * 0.32, s * 0.18, s * 0.64, s * 0.06);
      break;
    }
    case 'recogedor': {
      ctx.fillStyle = '#E63946';
      ctx.beginPath();
      ctx.moveTo(-s * 0.28, s * 0.05);
      ctx.lineTo(s * 0.28, s * 0.05);
      ctx.lineTo(s * 0.2, s * 0.35);
      ctx.lineTo(-s * 0.2, s * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#C4A574';
      ctx.fillRect(s * 0.08, -s * 0.35, s * 0.07, s * 0.42);
      break;
    }
    case 'cubeta': {
      ctx.fillStyle = '#457B9D';
      ctx.beginPath();
      ctx.moveTo(-s * 0.22, -s * 0.1);
      ctx.lineTo(s * 0.22, -s * 0.1);
      ctx.lineTo(s * 0.18, s * 0.32);
      ctx.lineTo(-s * 0.18, s * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1D3557';
      ctx.lineWidth = s * 0.04;
      ctx.beginPath();
      ctx.arc(0, -s * 0.1, s * 0.22, Math.PI, 0);
      ctx.stroke();
      break;
    }
    case 'cepillo': {
      ctx.fillStyle = '#F4A261';
      ctx.fillRect(-s * 0.08, -s * 0.35, s * 0.16, s * 0.4);
      ctx.fillStyle = '#E76F51';
      ctx.fillRect(-s * 0.22, s * 0.05, s * 0.44, s * 0.18);
      ctx.fillStyle = '#264653';
      for (let i = 0; i < 8; i++) {
        ctx.fillRect(-s * 0.2 + i * s * 0.055, s * 0.2, s * 0.03, s * 0.18);
      }
      break;
    }
    case 'esponja': {
      ctx.fillStyle = '#F4D35E';
      ctx.beginPath();
      ctx.moveTo(-s * 0.28 + 8, -s * 0.18);
      ctx.arcTo(s * 0.28, -s * 0.18, s * 0.28, s * 0.18, 8);
      ctx.arcTo(s * 0.28, s * 0.18, -s * 0.28, s * 0.18, 8);
      ctx.arcTo(-s * 0.28, s * 0.18, -s * 0.28, -s * 0.18, 8);
      ctx.arcTo(-s * 0.28, -s * 0.18, s * 0.28, -s * 0.18, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#E09F3E';
      ctx.fillRect(-s * 0.28, s * 0.02, s * 0.56, s * 0.16);
      break;
    }
    case 'suavizante': {
      // Botella redondeada + flor (no se confunde con detergente)
      ctx.fillStyle = '#9B5DE5';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.08, s * 0.2, s * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F15BB5';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.28, s * 0.1, s * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEE440';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * s * 0.12, -s * 0.02 + Math.sin(a) * s * 0.12, s * 0.04, s * 0.06, a, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'cloro': {
      // Galón cuadrado amarillo (silueta distinta)
      ctx.fillStyle = '#FFD60A';
      ctx.fillRect(-s * 0.2, -s * 0.12, s * 0.4, s * 0.42);
      ctx.fillStyle = '#003566';
      ctx.fillRect(-s * 0.14, -s * 0.32, s * 0.28, s * 0.22);
      ctx.fillStyle = '#001D3D';
      ctx.font = `900 ${Math.round(s * 0.16)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Cl', 0, s * 0.1);
      break;
    }
    case 'aroma': {
      // Atomizador / spray
      ctx.fillStyle = '#06D6A0';
      ctx.fillRect(-s * 0.12, -s * 0.05, s * 0.24, s * 0.4);
      ctx.fillStyle = '#118AB2';
      ctx.fillRect(-s * 0.08, -s * 0.28, s * 0.16, s * 0.24);
      ctx.fillStyle = '#073B4C';
      ctx.fillRect(s * 0.08, -s * 0.32, s * 0.18, s * 0.06);
      ctx.beginPath();
      ctx.moveTo(s * 0.26, -s * 0.29);
      ctx.lineTo(s * 0.38, -s * 0.35);
      ctx.lineTo(s * 0.38, -s * 0.23);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'manos': {
      // Dispensador con bomba (silueta rectangular)
      ctx.fillStyle = '#48CAE4';
      ctx.fillRect(-s * 0.16, -s * 0.02, s * 0.32, s * 0.38);
      ctx.fillStyle = '#0077B6';
      ctx.fillRect(-s * 0.06, -s * 0.26, s * 0.12, s * 0.24);
      ctx.fillStyle = '#023E8A';
      ctx.fillRect(-s * 0.1, -s * 0.34, s * 0.2, s * 0.08);
      ctx.beginPath();
      ctx.arc(s * 0.14, -s * 0.3, s * 0.055, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'detergente': {
      // Bidón con asa (perfil distinto a suavizante/cloro)
      ctx.fillStyle = '#3A86FF';
      ctx.beginPath();
      ctx.moveTo(-s * 0.2, s * 0.35);
      ctx.lineTo(-s * 0.22, -s * 0.05);
      ctx.lineTo(-s * 0.08, -s * 0.3);
      ctx.lineTo(s * 0.12, -s * 0.3);
      ctx.lineTo(s * 0.22, -s * 0.05);
      ctx.lineTo(s * 0.2, s * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FF006E';
      ctx.fillRect(-s * 0.08, -s * 0.4, s * 0.18, s * 0.12);
      // asa
      ctx.strokeStyle = '#1B4F9C';
      ctx.lineWidth = s * 0.05;
      ctx.beginPath();
      ctx.arc(-s * 0.22, s * 0.05, s * 0.1, -0.4, 1.2);
      ctx.stroke();
      break;
    }
    case 'trastes': {
      // Botella squeeze + plato
      ctx.fillStyle = '#2EC4B6';
      ctx.beginPath();
      ctx.ellipse(s * 0.08, s * 0.05, s * 0.14, s * 0.28, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FF9F1C';
      ctx.fillRect(s * 0.02, -s * 0.35, s * 0.12, s * 0.16);
      ctx.fillStyle = '#E8E8E8';
      ctx.beginPath();
      ctx.ellipse(-s * 0.18, s * 0.18, s * 0.16, s * 0.1, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#AAA';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    }
    case 'jarceria': {
      ctx.fillStyle = '#E9C46A';
      ctx.beginPath();
      ctx.moveTo(-s * 0.3, -s * 0.05);
      ctx.lineTo(s * 0.25, -s * 0.15);
      ctx.lineTo(s * 0.3, s * 0.2);
      ctx.lineTo(-s * 0.25, s * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#B08900';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    }
    case 'burbujas':
    default: {
      const cols = ['#90E0EF', '#48CAE4', '#00B4D8'];
      const pts: [number, number, number][] = [
        [0, 0, 0.16],
        [-0.14, -0.1, 0.09],
        [0.12, 0.08, 0.1],
      ];
      for (let i = 0; i < pts.length; i++) {
        const [bx, by, br] = pts[i];
        ctx.beginPath();
        ctx.fillStyle = cols[i % cols.length];
        ctx.arc(bx * s, by * s, s * br, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

/** Quita el rectángulo blanco del PNG del logo. */
function logoSinFondo(img: HTMLImageElement, boxW: number, boxH: number): HTMLCanvasElement | null {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return null;
  const sc = Math.min(boxW / iw, boxH / ih);
  const dw = Math.max(1, Math.round(iw * sc));
  const dh = Math.max(1, Math.round(ih * sc));
  const off = document.createElement('canvas');
  off.width = dw;
  off.height = dh;
  const octx = off.getContext('2d', { willReadFrequently: true });
  if (!octx) return null;
  octx.clearRect(0, 0, dw, dh);
  octx.drawImage(img, 0, 0, dw, dh);
  const pix = octx.getImageData(0, 0, dw, dh);
  const d = pix.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    // Blanco / casi blanco del fondo → transparente
    if (r > 232 && g > 232 && b > 232) {
      d[i + 3] = 0;
    }
  }
  octx.putImageData(pix, 0, 0);
  return off;
}

/** Logo arriba a la derecha, sin fondo blanco ni sombra (como Ropa / Trastes). */
function drawLogoTopRight(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement | null,
  W: number,
  margin: number,
  boxW: number
): number {
  const LOGO_AR = 1152 / 896;
  const boxH = Math.round(boxW / LOGO_AR);
  const x = W - margin - boxW;
  const y = margin - 6;
  if (!logo) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = `900 ${Math.round(boxW * 0.2)}px "Segoe UI", sans-serif`;
    ctx.fillStyle = Brand.navy;
    ctx.fillText('AMORCAS', W - margin, y + boxH * 0.35);
    return boxH;
  }
  const cleaned = logoSinFondo(logo, boxW, boxH);
  if (cleaned) {
    ctx.drawImage(cleaned, x + (boxW - cleaned.width) / 2, y + (boxH - cleaned.height) / 2);
  } else {
    const iw = logo.naturalWidth || logo.width;
    const ih = logo.naturalHeight || logo.height;
    const sc = Math.min(boxW / iw, boxH / ih);
    const dw = iw * sc;
    const dh = ih * sc;
    ctx.drawImage(logo, x + (boxW - dw) / 2, y + (boxH - dh) / 2, dw, dh);
  }
  return boxH;
}

/**
 * Destellos solo en zona de stickers / bordes: nunca sobre título, slogan ni lista.
 * (Columna izq. ~0–55% y franja superior/pie quedan libres.)
 */
function drawSparkles(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const colors = [Brand.teal, Brand.lime, Brand.limeSoft, Brand.drop];
  // Solo derecha / esquinas lejos del texto
  const pts = [
    [W * 0.9, H * 0.16],
    [W * 0.96, H * 0.32],
    [W * 0.88, H * 0.48],
    [W * 0.94, H * 0.62],
    [W * 0.08, H * 0.88],
    [W * 0.72, H * 0.86],
  ];
  ctx.save();
  ctx.globalAlpha = 0.28;
  for (const [x, y] of pts) {
    const s = 7 + Math.random() * 7;
    ctx.fillStyle = rand(colors);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 - Math.PI / 2;
      const r = i % 2 === 0 ? s : s * 0.35;
      const px = x + Math.cos(ang) * r;
      const py = y + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const rows: string[] = [];
  let cur = '';
  const pushWord = (w: string) => {
    if (!cur) {
      if (ctx.measureText(w).width <= maxW) {
        cur = w;
        return;
      }
      // Palabra más ancha que la columna: cortar por caracteres
      let chunk = '';
      for (const ch of w) {
        const trial = chunk + ch;
        if (ctx.measureText(trial).width <= maxW) chunk = trial;
        else {
          if (chunk) rows.push(chunk);
          chunk = ch;
        }
      }
      cur = chunk;
      return;
    }
    const trial = `${cur} ${w}`;
    if (ctx.measureText(trial).width <= maxW) cur = trial;
    else {
      rows.push(cur);
      cur = '';
      pushWord(w);
    }
  };
  for (const w of words) pushWord(w);
  if (cur) rows.push(cur);
  return rows;
}

function pickComposiciones(
  n: number,
  inv: ProductoPromo[],
  depto: DeptoPromo,
  grupoFijo?: GrupoTema
): Composicion[] {
  const temasDepto = TEMAS.filter((t) => {
    if (t.categoria !== depto) return false;
    if (grupoFijo && t.grupo !== grupoFijo) return false;
    return true;
  });
  // Si piden categoría concreta sin tema dedicado, clonar uno del depto con ese grupo.
  let temas = temasDepto.length ? [...temasDepto] : [...TEMAS.filter((t) => t.categoria === depto)];
  if (grupoFijo && !temas.length) {
    const base = TEMAS.find((t) => t.categoria === depto) || TEMAS[0];
    temas = [{ ...base, grupo: grupoFijo, titulo: labelCategoria(grupoFijo) }];
  }
  temas = shuffle(temas.length ? temas : [...TEMAS]);
  const out: Composicion[] = [];
  const pushComp = (tema: TemaFlyer, precios: PrecioItem[], i: number, tag: string) => {
    const familia = familiaDePrecios(precios, tema.grupo);
    out.push({
      id: `gen-${Date.now().toString(36)}-${tag}${i}-${Math.random().toString(36).slice(2, 6)}`,
      tema: { ...tema, slogan: sloganParaProductos(precios, familia) },
      vertical: true,
      precios,
    });
  };
  for (let i = 0; i < n; i++) {
    const tema = temas[i % temas.length];
    const grupo = grupoFijo || tema.grupo;
    const cuantos = Math.min(5, 3 + Math.floor(Math.random() * 3)); // 3–5
    const precios = pickDesdeInventario(inv, tema.categoria, cuantos, grupo);
    if (!precios.length) continue;
    pushComp({ ...tema, grupo }, precios, i, '');
  }
  let guard = 0;
  while (out.length < n && guard++ < n * 4) {
    const tema = rand(temas);
    const grupo = grupoFijo || tema.grupo;
    const precios = pickDesdeInventario(inv, tema.categoria, 5, grupo);
    if (!precios.length) break;
    pushComp({ ...tema, grupo }, precios, guard, 'x');
  }
  return shuffle(out).slice(0, n);
}

function labelCategoria(g: GrupoTema): string {
  switch (g) {
    case 'suavizante':
      return 'Suavizantes';
    case 'lavado':
      return 'Lavado / detergente';
    case 'cocina':
      return 'Trastes / cocina';
    case 'aroma':
      return 'Aromatizantes';
    case 'manos':
      return 'Jabón de manos';
    case 'jarceria':
      return 'Jarcería';
    default:
      return 'Mixto';
  }
}

function pickDesdeCategoriaDef(
  inv: ProductoPromo[],
  cat: CategoriaPromoDef,
  cuantos: number
): PrecioItem[] {
  const delGrupo = productosDeCategoria(inv, cat);
  if (!delGrupo.length) return [];
  return shuffle(delGrupo)
    .slice(0, Math.min(cuantos, delGrupo.length))
    .map((p) => ({
      nombre: p.nombre.trim(),
      precio: fmtPrecio(p),
    }));
}

/** Eslogan propio de la categoría (el del formulario o uno inventado con su nombre). */
export function sloganDeCategoria(cat: CategoriaPromoDef, grupo?: GrupoTema): string {
  const propio = (cat.slogan || '').trim();
  if (propio) return propio;
  const g =
    grupo ||
    (cat.depto === 'JARCERIA'
      ? 'jarceria'
      : clasificarProducto(cat.nombre) !== 'mixto'
        ? clasificarProducto(cat.nombre)
        : 'lavado');
  const porGrupo = sloganParaProductos([], g);
  if (porGrupo) return porGrupo;
  const nombre = (cat.nombre || 'Amorcas').trim().toUpperCase();
  return `¡${nombre} AL PRECIO DEL GRANEL!`;
}

function temaDesdeCategoriaDef(cat: CategoriaPromoDef): TemaFlyer {
  const grupoFallback: GrupoTema =
    cat.depto === 'JARCERIA'
      ? 'jarceria'
      : clasificarProducto(cat.nombre) !== 'mixto'
        ? clasificarProducto(cat.nombre)
        : 'lavado';
  const base =
    TEMAS.find((t) => t.grupo === grupoFallback && t.categoria === cat.depto) ||
    TEMAS.find((t) => t.categoria === cat.depto) ||
    TEMAS[0];
  return {
    ...base,
    titulo: cat.nombre,
    categoria: cat.depto,
    grupo: grupoFallback,
    slogan: sloganDeCategoria(cat, grupoFallback),
  };
}

/** Cada frase ya incluye el contacto por WhatsApp, con redacción coherente. */
const FRASES_SERVICIO = [
  'Ya estamos atendiendo.🫡\nVisítenos o escríbanos por WhatsApp al 2471206128 o al 2411368613.',
  '¡Ya abrimos! ✅🟢\nEstamos listos para servirles 🧼✨\nEscríbanos por WhatsApp al 2471206128 o al 2411368613.',
  'En servicio 🟢\nPase a visitarnos, pida a domicilio 🛵🏠 o escríbanos por WhatsApp al 2471206128 o al 2411368613.',
  '¡Negocio abierto! 🚪✨\nLo esperamos, le llevamos su pedido 🏠 o escríbanos por WhatsApp al 2471206128 o al 2411368613.',
  'Atendiendo con gusto 🙌\nVisítenos o escríbanos por WhatsApp al 2471206128 o al 2411368613.',
];

function textoShareDe(_titulo: string, precios: PrecioItem[]): string {
  const lista = precios.map((p) => `• ${p.nombre} — ${p.precio}`).join('\n');
  const frase = FRASES_SERVICIO[Math.floor(Math.random() * FRASES_SERVICIO.length)];
  return [
    saludo(),
    '',
    ...frase.split('\n'),
    '',
    'Mira la variedad que tenemos en Amorcas:',
    '',
    'Precios menudeo:',
    lista,
    '',
    'Y muchos productos más · a domicilio o en tienda.',
    '',
    '💳 Aceptamos pago con tarjeta o efectivo',
    `🕘 Horario de atención: lunes a domingo de 9 am a 8 pm`,
    `📍 ${DIR}`,
  ].join('\n');
}

function saludo(): string {
  try {
    const parts = new Intl.DateTimeFormat('es-MX', {
      timeZone: 'America/Mexico_City',
      hour: 'numeric',
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value) || new Date().getHours();
    if (h < 12) return 'Buenos días 🌻✨';
    if (h < 19) return 'Buenas tardes ☀️✨';
    return 'Buenas noches 🌙✨';
  } catch {
    return '¡Hola! ✨';
  }
}

/** Fotos realistas por motivo (JPG en /publicidad). Sin PNG deco/stickers. */
type Stickers = Partial<Record<StickerMotivo, HTMLImageElement | null>>;

/** Archivos en /publicidad (fotos de producto). */
const FOTO_PRODUCTO: Partial<Record<StickerMotivo, string>> = {
  detergente: 'prod-detergente.jpg',
  suavizante: 'prod-suavizante.jpg',
  cloro: 'prod-cloro.jpg',
  aroma: 'prod-aroma.jpg',
  trastes: 'prod-trastes.jpg',
  manos: 'prod-manos.jpg',
  escoba: 'prod-escoba.jpg',
  trapeador: 'prod-trapeador.jpg',
  guantes: 'prod-guantes.jpg',
  fibra: 'prod-fibra.jpg',
  cubeta: 'prod-cubeta.jpg',
  jalador: 'prod-jalador.jpg',
  recogedor: 'prod-recogedor.jpg',
  cepillo: 'prod-cepillo.jpg',
  esponja: 'prod-esponja.jpg',
  jarceria: 'prod-jarceria.jpg',
};

/** Título fijo en todas las promos. */
const HEADLINE_FIJO = 'PRODUCTOS DE LIMPIEZA\nA GRANEL';

/** Colores del logo Amorcas (navy · teal · lima) para rotar letra a letra. */
const LOGO_LETTER_COLORS = [
  Brand.navy,
  Brand.teal,
  Brand.limeDeep,
  Brand.tealDeep,
  Brand.lime,
  Brand.navyDeep,
] as const;

/**
 * Título fijo con colorimetría del logo por palabra
 * (sombra lima + brillo blanco + un color por palabra).
 */
function drawHeadlineLogoColors(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  size: number
): number {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `900 ${size}px "Segoe UI", "Arial Black", Impact, sans-serif`;
  const lh = size + 12;
  const spaceW = ctx.measureText(' ').width;
  let wordIdx = 0;
  lines.forEach((ln, i) => {
    const yy = y + i * lh;
    let cx = x;
    const words = ln.split(/\s+/).filter(Boolean);
    words.forEach((word, wi) => {
      const fill = LOGO_LETTER_COLORS[wordIdx % LOGO_LETTER_COLORS.length];
      wordIdx++;
      ctx.fillStyle = Brand.limeSoft;
      ctx.fillText(word, cx + 3, yy + 3);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(word, cx + 1.5, yy + 1.5);
      ctx.fillStyle = fill;
      ctx.fillText(word, cx, yy);
      cx += ctx.measureText(word).width;
      if (wi < words.length - 1) cx += spaceW;
    });
  });
  return lines.length * lh;
}

function drawHeadlineShadowed(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  size: number,
  align: CanvasTextAlign,
  fill: string
): number {
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `900 ${size}px "Segoe UI", "Arial Black", Impact, sans-serif`;
  const lh = size + 12;
  lines.forEach((ln, i) => {
    const yy = y + i * lh;
    ctx.fillStyle = Brand.limeSoft;
    ctx.fillText(ln, x + 3, yy + 3);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(ln, x + 1.5, yy + 1.5);
    ctx.fillStyle = fill;
    ctx.fillText(ln, x, yy);
  });
  return lines.length * lh;
}

/**
 * WhatsApp fijo: PNG icon-wa-fijo.png. Si no carga, Path2D del glifo oficial (siempre igual).
 */
const WA_PATH_16 =
  'M13.601 2.326A7.85 7.85 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.9 7.9 0 0 0 13.6 2.326zM7.994 14.521a6.6 6.6 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.56 6.56 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592m3.615-4.934c-.197-.099-1.17-.578-1.353-.646-.182-.065-.315-.099-.445.099-.133.197-.513.646-.627.775-.114.133-.232.148-.43.05-.197-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.372-.114-.198-.011-.304.088-.403.087-.088.197-.232.296-.346.1-.114.133-.198.198-.33.065-.134.034-.248-.015-.347-.05-.099-.445-1.076-.612-1.47-.16-.389-.323-.335-.445-.34-.114-.007-.247-.007-.38-.007a.73.73 0 0 0-.529.247c-.182.198-.691.677-.691 1.654s.71 1.916.81 2.049c.098.133 1.394 2.132 3.383 2.992.47.205.84.326 1.129.418.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.943.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232';

function drawWhatsAppIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  img: HTMLImageElement | null
): void {
  if (img && (img.naturalWidth || img.width) > 0) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const sc = Math.min(size / iw, size / ih);
    const dw = Math.max(1, Math.round(iw * sc));
    const dh = Math.max(1, Math.round(ih * sc));
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    return;
  }
  // Respaldo idéntico al PNG (glifo Bootstrap WA), no se inventa ni varía
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 16, size / 16);
  ctx.fillStyle = '#25D366';
  ctx.fill(new Path2D(WA_PATH_16));
  ctx.restore();
}

/** Pin ubicación (rojo + casita); usa PNG de Ropa si está disponible. */
function drawIconImg(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  size: number,
  fallback: (c: CanvasRenderingContext2D, x: number, y: number, s: number) => void
): void {
  if (img && (img.naturalWidth || img.width) > 0) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const sc = Math.min(size / iw, size / ih);
    const dw = Math.max(1, Math.round(iw * sc));
    const dh = Math.max(1, Math.round(ih * sc));
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    return;
  }
  fallback(ctx, cx, cy, size);
}

/** Fallback: pin rojo + casita blanca (Ropa 1 / 2). */
function drawLocationPinFallback(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  const s = size;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.42, s * 0.28, s * 0.09, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#E53935';
  ctx.fill();
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth = Math.max(2, s * 0.035);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.12, s * 0.36, Math.PI * 0.82, Math.PI * 2.18);
  ctx.lineTo(cx, cy + s * 0.42);
  ctx.closePath();
  ctx.fillStyle = '#E53935';
  ctx.fill();
  ctx.strokeStyle = '#1a1a1a';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.22, cy + s * 0.18);
  ctx.quadraticCurveTo(cx, cy + s * 0.38, cx + s * 0.22, cy + s * 0.18);
  ctx.strokeStyle = '#4DD0E1';
  ctx.lineWidth = Math.max(3, s * 0.05);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.14, s * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  const hx = cx;
  const hy = cy - s * 0.18;
  const hw = s * 0.14;
  ctx.fillStyle = '#E53935';
  ctx.beginPath();
  ctx.moveTo(hx, hy - hw);
  ctx.lineTo(hx + hw, hy - hw * 0.05);
  ctx.lineTo(hx + hw * 0.62, hy - hw * 0.05);
  ctx.lineTo(hx + hw * 0.62, hy + hw * 0.85);
  ctx.lineTo(hx - hw * 0.62, hy + hw * 0.85);
  ctx.lineTo(hx - hw * 0.62, hy - hw * 0.05);
  ctx.lineTo(hx - hw, hy - hw * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(hx - hw * 0.55, hy - hw * 1.05, hw * 0.22, hw * 0.35);
  ctx.restore();
}

/** Fila de producto a ancho completo: nombre + precio. */
function drawProductoFila(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  nombre: string,
  precio: string,
  fontPx: number,
  i: number
): void {
  const rr = Math.min(20, h / 2);
  ctx.save();
  ctx.shadowColor = 'rgba(16, 32, 56, 0.12)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.96)' : 'rgba(232, 245, 248, 0.95)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = hexAlpha(Brand.navy, 0.08);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Acento lima
  ctx.fillStyle = Brand.lime;
  ctx.fillRect(x + 4, y + 10, 8, h - 20);

  const mid = y + h / 2;
  ctx.fillStyle = Brand.navy;
  ctx.font = `800 ${fontPx}px "Segoe UI", "Arial Black", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const precioW = precio ? ctx.measureText(precio).width + 28 : 0;
  const maxNom = w - 36 - precioW;
  let nom = nombre;
  while (nom.length > 3 && ctx.measureText(nom).width > maxNom) {
    nom = nom.slice(0, -2);
  }
  if (nom !== nombre && nom.length > 3) nom = nom.slice(0, -1) + '…';
  ctx.fillText(nom, x + 28, mid);

  if (precio) {
    ctx.textAlign = 'right';
    ctx.fillStyle = Brand.tealDeep;
    ctx.font = `900 ${Math.round(fontPx * 1.05)}px "Segoe UI", "Arial Black", sans-serif`;
    ctx.fillText(precio, x + w - 22, mid);
  }
  ctx.restore();
}

/** Arte de marca abstracto (gota / ondas) — sin botellas ni clipart. */
function drawArteMarcaLimpieza(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  tema: TemaFlyer
): void {
  ctx.save();
  // Marca de agua tipográfica
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = Brand.navy;
  ctx.font = `900 120px "Segoe UI", "Arial Black", Impact, sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.translate(W - 40, H * 0.42);
  ctx.rotate((-18 * Math.PI) / 180);
  ctx.fillText('GRANEL', 0, 0);
  ctx.restore();

  // Gota grande (identidad Amorcas)
  const cx = W - 160;
  const cy = H * 0.38;
  ctx.save();
  ctx.globalAlpha = 0.2;
  const drop = ctx.createRadialGradient(cx, cy - 20, 10, cx, cy, 130);
  drop.addColorStop(0, Brand.limeSoft);
  drop.addColorStop(0.45, Brand.teal);
  drop.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = drop;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 110);
  ctx.bezierCurveTo(cx + 90, cy - 20, cx + 70, cy + 90, cx, cy + 100);
  ctx.bezierCurveTo(cx - 70, cy + 90, cx - 90, cy - 20, cx, cy - 110);
  ctx.fill();
  ctx.restore();

  // Ondas inferiores suaves
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = tema.acentoTitulo;
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const yy = H * 0.62 + i * 28;
    ctx.beginPath();
    ctx.moveTo(60, yy);
    for (let x = 60; x < W - 60; x += 40) {
      ctx.quadraticCurveTo(x + 20, yy + (i % 2 === 0 ? -16 : 16), x + 40, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Flyer 1080×1350 tipográfico (sin botellas):
 * atmósfera + arte de marca + filas nombre/precio + pie navy.
 */
async function renderFlyer(
  comp: Composicion,
  logo: HTMLImageElement | null,
  _stickers: Stickers,
  icons: { wa: HTMLImageElement | null; pin: HTMLImageElement | null },
  _fotoCategoria: HTMLImageElement | null = null
): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');

  const { tema, precios } = comp;
  const margin = 48;

  drawFlyerBackground(ctx, W, H, tema);
  drawArteMarcaLimpieza(ctx, W, H, tema);

  const logoW = 220;
  drawLogoTopRight(ctx, logo, W, margin, logoW);

  // Título
  const headLines = HEADLINE_FIJO.split('\n');
  const titleMaxW = W - margin * 2 - logoW * 0.4;
  ctx.save();
  ctx.font = `900 68px "Segoe UI", "Arial Black", Impact, sans-serif`;
  const tooWide = headLines.some((ln) => ctx.measureText(ln).width > titleMaxW);
  ctx.restore();
  const size = tooWide ? 50 : 62;
  let y = margin + size;
  drawHeadlineLogoColors(ctx, headLines, margin, y, size);
  y += headLines.length * (size + 10) + 16;

  // Badge
  const badge = 'CALIDAD DE MARCA  ·  PRECIO A GRANEL';
  ctx.font = `800 18px "Segoe UI", sans-serif`;
  const badgeW = Math.min(W - margin * 2, ctx.measureText(badge).width + 40);
  const badgeH = 34;
  ctx.save();
  ctx.fillStyle = Brand.navy;
  const brr = badgeH / 2;
  ctx.beginPath();
  ctx.moveTo(margin + brr, y);
  ctx.arcTo(margin + badgeW, y, margin + badgeW, y + badgeH, brr);
  ctx.arcTo(margin + badgeW, y + badgeH, margin, y + badgeH, brr);
  ctx.arcTo(margin, y + badgeH, margin, y, brr);
  ctx.arcTo(margin, y, margin + badgeW, y, brr);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = Brand.limeSoft;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, margin + 20, y + badgeH / 2 + 1);
  ctx.restore();
  y += badgeH + 22;

  // Slogan
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const sloganSize = 26;
  ctx.font = `800 ${sloganSize}px "Segoe UI", "Arial Black", sans-serif`;
  const sloganRows = wrapLines(ctx, tema.slogan.replace(/^¡|!$/g, '').trim(), W - margin * 2 - 48);
  const sloganPadY = 14;
  const sloganBlockH = sloganRows.length * (sloganSize + 8) + sloganPadY * 2;
  const sloganY0 = y;
  ctx.save();
  const srr = 18;
  ctx.beginPath();
  ctx.moveTo(margin + srr, sloganY0);
  ctx.arcTo(W - margin, sloganY0, W - margin, sloganY0 + sloganBlockH, srr);
  ctx.arcTo(W - margin, sloganY0 + sloganBlockH, margin, sloganY0 + sloganBlockH, srr);
  ctx.arcTo(margin, sloganY0 + sloganBlockH, margin, sloganY0, srr);
  ctx.arcTo(margin, sloganY0, W - margin, sloganY0, srr);
  ctx.closePath();
  const sg = ctx.createLinearGradient(margin, sloganY0, W - margin, sloganY0);
  sg.addColorStop(0, Brand.tealDeep);
  sg.addColorStop(1, Brand.navy);
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.fillStyle = '#fff';
  let sy = sloganY0 + sloganPadY + sloganSize;
  for (const row of sloganRows) {
    ctx.fillText(row.toUpperCase(), W / 2, sy);
    sy += sloganSize + 8;
  }
  ctx.restore();
  y = sloganY0 + sloganBlockH + 28;

  // Lista a todo el ancho (protagonista: productos + precios)
  const listX = margin;
  const listW = W - margin * 2;
  const footReserve = 240;
  const listBottom = H - footReserve;
  const items = precios.map((p) => ({
    nombre: p.nombre.trim().toUpperCase(),
    precio: (p.precio || '').trim(),
  }));
  let nameSize = 32;
  let rowH = 72;
  let gap = 14;

  const totalH = (n: number, rh: number, g: number) => n * rh + Math.max(0, n - 1) * g;
  while (items.length > 2 && y + totalH(items.length, rowH, gap) > listBottom) {
    items.pop();
  }
  while (y + totalH(items.length, rowH, gap) > listBottom && (nameSize > 22 || rowH > 52)) {
    if (nameSize > 22) nameSize -= 2;
    if (rowH > 52) rowH -= 2;
    gap = Math.max(10, gap - 1);
  }

  items.forEach((it, i) => {
    drawProductoFila(ctx, listX, y, listW, rowH, it.nombre, it.precio, nameSize, i);
    y += rowH + gap;
  });

  // Pie navy
  const footTop = H - 210;
  ctx.save();
  ctx.fillStyle = Brand.navy;
  ctx.beginPath();
  ctx.moveTo(0, footTop + 24);
  ctx.quadraticCurveTo(W * 0.5, footTop - 10, W, footTop + 24);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = Brand.lime;
  ctx.fillRect(0, footTop + 24, W, 5);
  ctx.restore();

  const footY = H - 112;
  const iconSize = 74;
  const footGap = 12;
  drawWhatsAppIcon(ctx, margin + iconSize / 2, footY - 16, iconSize, icons.wa);
  drawIconImg(ctx, icons.pin, W - margin - iconSize / 2, footY - 16, iconSize, drawLocationPinFallback);

  ctx.textBaseline = 'middle';
  const footFont = (px: number, color: string) => {
    ctx.font = `800 ${px}px "Segoe UI", "Arial Black", sans-serif`;
    ctx.fillStyle = color;
  };
  const leftTextX = margin + iconSize + footGap;
  footFont(20, Brand.limeSoft);
  ctx.textAlign = 'left';
  ctx.fillText('Haz tu pedido', leftTextX, footY - 38);
  footFont(30, '#fff');
  ctx.fillText(TEL, leftTextX, footY - 4);

  const rightTextX = W - margin - iconSize - footGap;
  footFont(20, Brand.limeSoft);
  ctx.textAlign = 'right';
  ctx.fillText('Estamos cerca de ti', rightTextX, footY - 38);
  footFont(22, '#fff');
  ctx.fillText(DIR, rightTextX, footY - 4);

  ctx.textAlign = 'center';
  footFont(20, Brand.limeSoft);
  ctx.fillText('Servicio a domicilio (dentro del fracc.)', W / 2, footY + 34);
  footFont(20, '#fff');
  ctx.fillText('Tarjeta o efectivo  ·  lun–dom 9 am a 8 pm', W / 2, footY + 64);

  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se generó la promo'))), 'image/png', 0.94);
  });
}

/** Fondo “frescura / limpieza”: agua, luz y burbujas (sin clipart infantil). */
function drawFlyerBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  tema: TemaFlyer
): void {
  const base = ctx.createLinearGradient(0, 0, W * 0.2, H);
  base.addColorStop(0, '#F4FBFD');
  base.addColorStop(0.35, tema.fondo);
  base.addColorStop(0.7, hexAlpha(Brand.teal, 0.14));
  base.addColorStop(1, hexAlpha(tema.acentoTitulo, 0.22));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Haz de luz suave (anuncio premium)
  ctx.save();
  const ray = ctx.createLinearGradient(W * 0.55, 0, W, H * 0.55);
  ray.addColorStop(0, 'rgba(255,255,255,0.55)');
  ray.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  ray.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = ray;
  ctx.beginPath();
  ctx.moveTo(W * 0.45, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, H * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = Brand.lime;
  ctx.beginPath();
  ctx.ellipse(W * 0.08, H * 0.12, 200, 130, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = Brand.teal;
  ctx.beginPath();
  ctx.ellipse(W * 0.92, H * 0.55, 280, 220, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Burbujas de ambiente (derecha / arriba)
  ctx.save();
  const ambient: [number, number, number, number][] = [
    [W * 0.72, H * 0.14, 18, 0.25],
    [W * 0.88, H * 0.22, 28, 0.2],
    [W * 0.78, H * 0.72, 22, 0.18],
    [W * 0.95, H * 0.4, 14, 0.28],
    [W * 0.62, H * 0.82, 16, 0.15],
  ];
  for (const [bx, by, br, a] of ambient) {
    ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function hexAlpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${a})`;
}

/** Panel claro para que el texto se lea sobre el fondo. */
function drawSoftPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.save();
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(24,48,96,0.06)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

async function cargarAssetsPublicidad(): Promise<{
  logo: HTMLImageElement | null;
  stickers: Stickers;
  icons: { wa: HTMLImageElement | null; pin: HTMLImageElement | null };
}> {
  const bust = `v=56&t=${Date.now()}`;
  const media = (name: string) => loadPublicidadMedia(name, bust);

  const logo =
    (await media('amorcas-chingon.png')) ||
    (await loadImage(`/amorcas-logo.png?${bust}`)) ||
    (await media('amorcas-c.jpg'));
  const iconWa = (await media('icon-wa-fijo.png')) || (await media('icon-wa-verde.png'));
  const iconPin = await media('icon-pin-casa.png');

  // Ya no cargamos botellas/prod-*.jpg: el flyer es tipográfico.
  return { logo, stickers: {}, icons: { wa: iconWa, pin: iconPin } };
}

/**
 * Genera un lote (default 5) formato Ropa/Trastes 4:5.
 * Solo productos del departamento indicado (LIMPIEZA o JARCERIA).
 * Nombres en imagen; precios menudeo en el texto de WhatsApp.
 */
export async function generarLotePublicidad(
  cantidad = 5,
  inventario: ProductoPromo[] = [],
  depto: DeptoPromo = 'LIMPIEZA'
): Promise<PromoGenerada[]> {
  const { logo, stickers, icons } = await cargarAssetsPublicidad();
  const comps = pickComposiciones(cantidad, inventario, depto);
  return await renderComposiciones(comps, logo, stickers, icons, depto);
}

/** Genera promos (default 1) con el diseño del ticket de domicilio. */
export async function generarLoteDesdeCategoriaDef(
  cantidad = 1,
  inventario: ProductoPromo[] = [],
  cat: CategoriaPromoDef
): Promise<PromoGenerada[]> {
  const depto = cat.depto;
  const tema = temaDesdeCategoriaDef(cat);
  const pool = productosDeCategoria(inventario, cat);
  if (!pool.length) {
    throw new Error(`No hay productos de «${cat.nombre}» con precio para armar promos`);
  }

  const hoy = new Date();
  const y = hoy.getFullYear();
  const m = String(hoy.getMonth() + 1).padStart(2, '0');
  const d = String(hoy.getDate()).padStart(2, '0');
  const fechaIso = `${y}-${m}-${d}`;

  const out: PromoGenerada[] = [];
  const slogansUsados = new Set<string>();
  // Si la categoría tiene eslogan propio, ocupa el primero; el resto no lo repite
  const propio = (cat.slogan || '').trim();
  // Foto de la categoría si la subieron; si no, strip de local.
  const fotoCat = (cat.imagenSrc || '').trim();
  const fondosLocal =
    depto === 'JARCERIA'
      ? ['ticket-jarceria-strip.png', 'ticket-productos-strip.png']
      : ['ticket-productos-strip.png', 'ticket-jarceria-strip.png'];
  let guard = 0;
  while (out.length < cantidad && guard++ < cantidad * 4) {
    const cuantos = Math.min(5, Math.max(2, pool.length));
    const prods = shuffle(pool).slice(0, cuantos);
    if (!prods.length) break;

    const precios: PrecioItem[] = prods.map((p) => ({
      nombre: p.nombre.trim(),
      precio: fmtPrecio(p),
    }));
    const lineas = prods.map((p) => ({
      nombre: p.nombre.trim(),
      detalle: fmtPrecio(p),
      total: Number(p.precioVentaHoy) || 0,
    }));
    const total = lineas.reduce((s, l) => s + l.total, 0);
    const fondo = fotoCat || fondosLocal[out.length % fondosLocal.length];

    let slogan: string;
    if (propio && out.length === 0) {
      slogan = propio;
      slogansUsados.add(propio);
    } else {
      slogan = sloganParaProductos(precios, tema.grupo, slogansUsados);
    }

    const blob = await generarTicketPng({
      cliente: cat.nombre,
      fecha: fechaIso,
      fechaIso,
      lineas,
      total,
      nota: slogan,
      modoPublicidad: true,
      stripUrls: [fondo],
    });
    if (!blob || blob.size < 500) continue;

    const id = `gen-${Date.now().toString(36)}-c${out.length}-${Math.random().toString(36).slice(2, 6)}`;
    out.push({
      id,
      titulo: cat.nombre,
      descripcion: '',
      src: URL.createObjectURL(blob),
      textoShare: textoShareDe(cat.nombre, precios),
      blob,
      vertical: true,
      departamento: depto,
      categoria: cat.id,
    });
  }

  if (!out.length) {
    throw new Error(`No hay productos de «${cat.nombre}» con precio para armar promos`);
  }
  return out;
}

async function loadImagePreferente(src: string): Promise<HTMLImageElement | null> {
  const base = (src || '').split('?')[0];
  if (!base) return null;
  const bust = `t=${Date.now()}`;
  return (
    (await loadImage(`${base}?${bust}`)) ||
    (await loadImage(base)) ||
    (base.startsWith('/publicidad/')
      ? await loadPublicidadMedia(base.replace(/^\/publicidad\//, ''), bust)
      : null)
  );
}

async function renderComposiciones(
  comps: Composicion[],
  logo: HTMLImageElement | null,
  stickers: Stickers,
  icons: { wa: HTMLImageElement | null; pin: HTMLImageElement | null },
  depto: DeptoPromo,
  cat?: CategoriaPromoDef,
  fotoCategoria?: HTMLImageElement | null
): Promise<PromoGenerada[]> {
  const out: PromoGenerada[] = [];
  for (const comp of comps) {
    if (!comp.precios.length) continue;
    const blob = await renderFlyer(comp, logo, stickers, icons, fotoCategoria || null);
    if (!blob || blob.size < 500) continue;
    const src = URL.createObjectURL(blob);
    out.push({
      id: comp.id,
      titulo: comp.tema.titulo,
      descripcion: '',
      src,
      textoShare: textoShareDe(comp.tema.titulo, comp.precios),
      blob,
      vertical: true,
      departamento: depto,
      categoria: cat?.id,
    });
  }
  if (!out.length && !cat) {
    throw new Error(
      depto === 'JARCERIA'
        ? 'No hay productos de jarcería con precio para armar promos'
        : 'No hay productos de limpieza con precio para armar promos'
    );
  }
  return out;
}
