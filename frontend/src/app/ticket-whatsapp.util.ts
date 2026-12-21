/** Cotización visual Amorcas para compartir por WhatsApp. */

export type TicketLinea = {
  nombre: string;
  detalle: string;
  total: number;
};

export type TicketDatos = {
  cliente?: string | null;
  /** Teléfono del cliente (opcional; no el de Amorcas). */
  telefonoCliente?: string | null;
  /** Fecha ISO yyyy-MM-dd preferida; si no, se parsea `fecha`. */
  fechaIso?: string | null;
  fecha: string;
  lineas: TicketLinea[];
  total: number;
  nota?: string | null;
  /**
   * Publicidad por categoría: mismo diseño que domicilio,
   * textos de lista de precios (no “pedido”).
   */
  modoPublicidad?: boolean;
  /** Hasta 2 fotos bajo el logo (productos de la categoría). */
  stripUrls?: string[] | null;
};

/** Paleta Amorcas (logo: navy + teal + verde limón). */
const C = {
  ink: '#0A2F5C',
  mute: '#5A7385',
  paper: '#FFFEFA',
  soft: '#E8F5F8',
  line: '#D0E4EA',
  navy: '#0A2F5C',
  teal: '#1A9BB5',
  lime: '#7CB82E',
  limeSoft: '#C8E86A',
  sky: '#E8F7FA',
  mint: '#F2F9E8',
  wa: '#25D366',
};

function money(n: number): string {
  return n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const finish = () =>
        resolve((img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0 ? img : null);
      if (typeof img.decode === 'function') {
        img.decode().then(finish).catch(finish);
      } else {
        finish();
      }
    };
    img.onerror = () => resolve(null);
    img.src =
      src.startsWith('/') ||
      src.startsWith('http') ||
      src.startsWith('blob:') ||
      src.startsWith('data:')
        ? src
        : `/${src}`;
  });
}

/** Fetch → blob → Image (más fiable que solo img.src en algunos móviles/Chrome). */
async function loadImageViaFetch(url: string): Promise<HTMLImageElement | null> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size < 200) return null;
    const objUrl = URL.createObjectURL(blob);
    const img = await loadImage(objUrl);
    if (!img) {
      URL.revokeObjectURL(objUrl);
      return null;
    }
    // Mantener blob vivo mientras el canvas dibuja (no revoke aquí).
    return img;
  } catch {
    return null;
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function truncate(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) {
    t = t.slice(0, -1);
  }
  return t + '…';
}

function drawSpark(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.fillStyle = color;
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

const MESES_LARGOS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const;

type FechaBonita = {
  diaNum: string;
  mesLargo: string;
  anio: string;
  weekday: string;
  labelCorta: string;
};

function fechaBonita(datos: TicketDatos): FechaBonita {
  let y = 0;
  let m = 0;
  let d = 0;
  const iso = (datos.fechaIso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const [yy, mm, dd] = iso.split('-');
    y = Number(yy);
    m = Number(mm);
    d = Number(dd);
  } else {
    const dmY = datos.fecha.match(/^(\d{1,2})-([a-z]{3})-(\d{4})$/i);
    if (dmY) {
      d = Number(dmY[1]);
      m = MESES_CORTOS.indexOf(dmY[2].toLowerCase() as (typeof MESES_CORTOS)[number]) + 1;
      y = Number(dmY[3]);
    }
  }
  if (!y || !m || !d) {
    return {
      diaNum: '—',
      mesLargo: '',
      anio: '',
      weekday: '',
      labelCorta: datos.fecha || '—',
    };
  }
  const dt = new Date(y, m - 1, d);
  const weekday = DIAS_SEMANA[dt.getDay()] || '';
  const mesLargo = MESES_LARGOS[m - 1] || '';
  return {
    diaNum: String(d),
    mesLargo,
    anio: String(y),
    weekday,
    labelCorta: `${d} de ${mesLargo} de ${y}`,
  };
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.min(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/**
 * Dibuja el círculo del logo recortando padding transparente del PNG landscape.
 * amorcas-chingon.png = 1152×896 con contenido opaco ~824×824 centrado.
 */
function drawLogoBadge(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  size: number
): void {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  // Crop fijo del asset chingon; si es otro logo, usa el cuadrado inscrito
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (iw === 1152 && ih === 896) {
    sx = 152;
    sy = 32;
    sw = 824;
    sh = 824;
  } else if (iw !== ih) {
    const side = Math.min(iw, ih);
    sx = Math.floor((iw - side) / 2);
    sy = Math.floor((ih - side) / 2);
    sw = side;
    sh = side;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, size, size);
}

/** Llena el rectángulo recortando el sobrante (sin dejar cajas vacías). */
function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const sx = x + (w - dw) / 2;
  const sy = y + (h - dh) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, sx, sy, dw, dh);
  ctx.restore();
}

function drawRoundedImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const sx = x + (w - dw) / 2;
  const sy = y + (h - dh) / 2;
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.drawImage(img, sx, sy, dw, dh);
  ctx.restore();
}

/** Foto completa dentro del marco (sin recortar; deja márgenes si hace falta). */
function drawRoundedImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  drawImageContain(ctx, img, x, y, w, h);
  ctx.restore();
}

function drawSticker(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  size: number,
  alpha = 1
): void {
  if (!img) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  drawImageContain(ctx, img, cx - size / 2, cy - size / 2, size, size);
  ctx.restore();
}

/** Patrón suave de burbujas para el fondo general del ticket. */
function drawBubblesWallpaper(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha = 0.3
): void {
  const cell = Math.max(90, Math.min(w, h) * 0.16);
  const cols = Math.ceil(w / cell) + 1;
  const rows = Math.ceil(h / cell) + 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cx = x + col * cell + (row % 2 === 0 ? cell * 0.2 : cell * 0.55);
      const cy = y + row * cell + cell * 0.5;
      const size = cell * (0.85 + ((row + col) % 3) * 0.1);
      drawImageContain(ctx, img, cx - size / 2, cy - size / 2, size, size);
    }
  }
  ctx.restore();
}

async function loadSticker(name: string): Promise<HTMLImageElement | null> {
  const safe = (name || '').split('/').pop()?.split('?')[0] || '';
  if (!safe) return null;
  const q = `?v=ticket11`;
  const urls = [`/publicidad/${safe}${q}`, `/api/publicidad/media/${safe}${q}`];
  for (const url of urls) {
    const viaFetch = await loadImageViaFetch(url);
    if (viaFetch) return viaFetch;
    const viaImg = await loadImage(url);
    if (viaImg) return viaImg;
  }
  return null;
}

function stripNameFromUrl(url: string): string {
  return (url || '').split('/').pop()?.split('?')[0] || '';
}

/** Fondo de publicidad: URL completa (foto de categoría) o nombre en /publicidad. */
async function loadFondoPublicidad(stripRef: string | null | undefined): Promise<{
  img: HTMLImageElement | null;
  /** Foto subida: contain (no recortar). Strips de stock: cover. */
  custom: boolean;
}> {
  const raw = (stripRef || '').trim();
  if (!raw) {
    return { img: await loadSticker('ticket-productos-strip.png'), custom: false };
  }
  const esUrl =
    raw.startsWith('/') ||
    raw.startsWith('http') ||
    raw.startsWith('blob:') ||
    raw.includes('/api/publicidad/categorias/');
  if (esUrl) {
    const bust = raw.includes('?') ? raw : `${raw}?t=${Date.now()}`;
    const img =
      (await loadImageViaFetch(bust)) ||
      (await loadImage(bust)) ||
      (await loadSticker('ticket-productos-strip.png'));
    const custom =
      raw.includes('/categorias/') ||
      raw.includes('/galeria/') ||
      raw.startsWith('blob:');
    return { img, custom };
  }
  const name = stripNameFromUrl(raw) || 'ticket-productos-strip.png';
  const img = (await loadSticker(name)) || (await loadSticker('ticket-productos-strip.png'));
  return { img, custom: false };
}

export async function generarTicketPng(datos: TicketDatos): Promise<Blob> {
  const esPub = !!datos.modoPublicidad;

  // Publicidad: foto de categoría (si hay) o strip de local. Domicilio: 2 strips lifestyle.
  const fondoPubRef = (datos.stripUrls || [])[0] || 'ticket-productos-strip.png';

  const [logo, stripProductos, stripJarceria, fondoPub, stickerBubbles, iconWa] =
    await Promise.all([
      loadImageViaFetch('/publicidad/amorcas-chingon.png?v=ticket11').then(
        (i) =>
          i ||
          loadImage('/publicidad/amorcas-chingon.png?v=ticket11').then(
            (j) =>
              j ||
              loadImage('/amorcas-logo.png').then((k) => k || loadImage('/publicidad/amorcas-c.jpg'))
          )
      ),
      loadSticker('ticket-productos-strip.png'),
      loadSticker('ticket-jarceria-strip.png'),
      esPub ? loadFondoPublicidad(fondoPubRef) : Promise.resolve({ img: null, custom: false }),
      loadSticker('deco-burbujas.png'),
      esPub
        ? loadSticker('icon-wa-fijo.png').then(
            (i) =>
              i ||
              loadImage('/publicidad/icon-wa-fijo.png?v=47').then(
                (j) => j || loadImage('/api/publicidad/media/icon-wa-fijo.png?v=47')
              )
          )
        : Promise.resolve(null),
    ]);
  const fondoLocal = fondoPub.img;
  const fondoCustom = fondoPub.custom;

  const W = 1080;
  const margin = 36;
  const cardX = margin;
  const cardW = W - margin * 2;
  const pad = 40;
  const n = Math.max(datos.lineas.length, 1);
  const fb = fechaBonita(datos);
  const clienteNom = (datos.cliente || '').trim();
  const tieneCliente = !!clienteNom;

  // Logo: proporción fija del asset (1152×896) — igual que domicilio
  const LOGO_AR = 1152 / 896;
  const logoBoxW = 520;
  const logoBoxH = Math.round(logoBoxW / LOGO_AR);
  const logoTop = 28;
  const headerBandH = 64;
  // Publicidad: banner; foto subida → más alto para que no se vea aplastada
  const stripH = esPub ? (fondoCustom ? 420 : 300) : 260;
  const stripGap = 16;
  const afterBrandGap = 28;
  const fechaH = 132;
  const clienteH = 108;
  const metaH = fechaH + 18 + clienteH;
  const itemH = 112;
  const itemsGap = 14;
  const itemsH = n * itemH + Math.max(0, n - 1) * itemsGap;
  const totalH = 150;
  const notaH = datos.nota && !esPub ? 64 : 0;
  const contactH = 88;
  const brandH = logoTop + logoBoxH + stripGap + stripH + afterBrandGap;
  const cardH =
    brandH + metaH + 28 + itemsH + 36 + totalH + (notaH ? notaH + 16 : 0) + contactH + 48;
  const H = cardH + margin * 2;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');

  const bg = ctx.createLinearGradient(0, 0, W * 0.3, H);
  bg.addColorStop(0, C.sky);
  bg.addColorStop(0.5, C.paper);
  bg.addColorStop(1, C.mint);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Burbujas en el fondo general (márgenes claros de la imagen)
  if (stickerBubbles) {
    drawBubblesWallpaper(ctx, stickerBubbles, 0, 0, W, H, 0.28);
  }

  drawSpark(ctx, 70, 90, 14, 'rgba(26,155,181,0.35)');
  drawSpark(ctx, W - 80, 160, 18, 'rgba(124,184,46,0.35)');
  drawSpark(ctx, W - 100, H - 120, 12, 'rgba(10,47,92,0.2)');

  const cardY = margin;
  ctx.save();
  ctx.shadowColor = 'rgba(10, 47, 92, 0.14)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  roundRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = C.paper;
  ctx.fill();
  ctx.restore();

  // También un toque suave de burbujas en el papel blanco de la tarjeta
  if (stickerBubbles) {
    ctx.save();
    roundRect(ctx, cardX, cardY, cardW, cardH, 36);
    ctx.clip();
    drawBubblesWallpaper(ctx, stickerBubbles, cardX, cardY, cardW, cardH, 0.14);
    ctx.restore();
  }

  // Franja superior
  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, headerBandH + 48, 36);
  ctx.clip();
  const topG = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
  topG.addColorStop(0, C.navy);
  topG.addColorStop(0.5, C.teal);
  topG.addColorStop(1, C.lime);
  ctx.fillStyle = topG;
  ctx.fillRect(cardX, cardY, cardW, headerBandH + 48);
  ctx.restore();

  // Logo (proporción correcta, centrado)
  const logoX = (W - logoBoxW) / 2;
  const logoY = cardY + logoTop;
  ctx.save();
  ctx.shadowColor = 'rgba(18, 38, 58, 0.14)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  roundRect(ctx, logoX - 10, logoY - 10, logoBoxW + 20, logoBoxH + 20, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  if (logo) {
    // Contain estricto dentro del rect proporcional
    drawImageContain(ctx, logo, logoX, logoY, logoBoxW, logoBoxH);
  } else {
    ctx.fillStyle = C.navy;
    ctx.font = '900 48px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AMORCAS', W / 2, logoY + logoBoxH / 2 + 16);
  }

  // Bajo el logo: publicidad = 1 fondo de local; domicilio = 2 strips
  const stripY = logoY + logoBoxH + stripGap;
  const listX = cardX + pad;
  const listW = cardW - pad * 2;
  const halfGap = 14;
  const halfW = (listW - halfGap) / 2;

  if (esPub) {
    let fondo = fondoLocal || stripProductos;
    if (!fondo) {
      fondo = (await loadSticker('ticket-productos-strip.png'));
    }
    roundRect(ctx, listX, stripY, listW, stripH, 22);
    ctx.fillStyle = '#E8F5F8';
    ctx.fill();
    if (fondo && (fondo.naturalWidth || fondo.width) > 0) {
      // Foto de categoría: contain (entera). Strips de stock: cover.
      if (fondoCustom) {
        drawRoundedImageContain(ctx, fondo, listX, stripY, listW, stripH, 22);
      } else {
        drawRoundedImageCover(ctx, fondo, listX, stripY, listW, stripH, 22);
      }
    }
    ctx.strokeStyle = 'rgba(11, 42, 74, 0.16)';
    ctx.lineWidth = 2.5;
    roundRect(ctx, listX, stripY, listW, stripH, 22);
    ctx.stroke();
  } else {
    const drawPhotoPanel = (x: number, photo: HTMLImageElement | null) => {
      roundRect(ctx, x, stripY, halfW, stripH, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      if (photo && (photo.naturalWidth || photo.width) > 0) {
        drawRoundedImageCover(ctx, photo, x, stripY, halfW, stripH, 22);
      }
      ctx.strokeStyle = 'rgba(11, 42, 74, 0.14)';
      ctx.lineWidth = 2;
      roundRect(ctx, x, stripY, halfW, stripH, 22);
      ctx.stroke();
    };
    let stripA = stripProductos;
    let stripB = stripJarceria;
    if (!stripA || !stripB) {
      const [retryA, retryB] = await Promise.all([
        stripA ? Promise.resolve(stripA) : loadSticker('ticket-productos-strip.png'),
        stripB ? Promise.resolve(stripB) : loadSticker('ticket-jarceria-strip.png'),
      ]);
      stripA = stripA || retryA;
      stripB = stripB || retryB;
    }
    drawPhotoPanel(listX, stripA);
    drawPhotoPanel(listX + halfW + halfGap, stripB);
  }

  let y = cardY + brandH;
  // listX/listW already set

  // —— Fecha ——
  const fechaBoxH = fechaH;
  roundRect(ctx, listX, y, listW, fechaBoxH, 24);
  const fechaGrad = ctx.createLinearGradient(listX, y, listX + listW, y + fechaBoxH);
  fechaGrad.addColorStop(0, C.navy);
  fechaGrad.addColorStop(1, '#0E4A6E');
  ctx.fillStyle = fechaGrad;
  ctx.fill();

  const dayBoxW = 150;
  roundRect(ctx, listX + 18, y + 16, dayBoxW, fechaBoxH - 32, 18);
  ctx.fillStyle = C.limeSoft;
  ctx.fill();
  ctx.fillStyle = C.navy;
  ctx.textAlign = 'center';
  ctx.font = '900 64px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(fb.diaNum, listX + 18 + dayBoxW / 2, y + fechaBoxH / 2 + 22);

  ctx.textAlign = 'left';
  const textLeft = listX + 18 + dayBoxW + 28;
  ctx.fillStyle = C.limeSoft;
  ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
  ctx.fillText((esPub ? 'precios' : fb.weekday || 'pedido').toUpperCase(), textLeft, y + 48);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 40px "Segoe UI", system-ui, sans-serif';
  const mesAnio = fb.mesLargo
    ? `${fb.mesLargo.charAt(0).toUpperCase()}${fb.mesLargo.slice(1)} ${fb.anio}`
    : fb.labelCorta;
  ctx.fillText(truncate(ctx, mesAnio, listW - dayBoxW - 80), textLeft, y + 98);

  y += fechaBoxH + 18;

  // —— Cliente / eslogan publicidad ——
  roundRect(ctx, listX, y, listW, clienteH, 24);
  ctx.fillStyle = C.soft;
  ctx.fill();
  ctx.strokeStyle = C.navy;
  ctx.lineWidth = 2.5;
  roundRect(ctx, listX, y, listW, clienteH, 24);
  ctx.stroke();

  const cTextX = listX + 28;
  const cMaxW = listW - 56;
  ctx.textAlign = 'left';
  if (esPub) {
    // Solo el eslogan (sin etiqueta CATEGORÍA ni nombre de categoría)
    const slogan = (datos.nota || 'Precios menudeo · Amorcas').trim();
    ctx.fillStyle = C.ink;
    ctx.font = '900 30px "Segoe UI", system-ui, sans-serif';
    const words = slogan.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const trial = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(trial).width <= cMaxW) cur = trial;
      else {
        if (cur) lines.push(cur);
        cur = w;
        if (lines.length >= 1) break;
      }
    }
    if (cur && lines.length < 2) lines.push(cur);
    if (lines.length === 1) {
      ctx.fillText(truncate(ctx, lines[0], cMaxW), cTextX, y + clienteH / 2 + 10);
    } else {
      ctx.fillText(truncate(ctx, lines[0] || slogan, cMaxW), cTextX, y + 42);
      ctx.fillText(truncate(ctx, lines[1] || '', cMaxW), cTextX, y + 80);
    }
  } else {
    ctx.fillStyle = C.navy;
    ctx.font = '800 17px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PEDIDO PARA', cTextX, y + 36);
    ctx.fillStyle = C.ink;
    ctx.font = '900 36px "Segoe UI", system-ui, sans-serif';
    const nombreShow = tieneCliente ? clienteNom : 'Cliente (sin nombre)';
    ctx.fillText(truncate(ctx, nombreShow, cMaxW), cTextX, y + 74);
    if (datos.telefonoCliente?.trim()) {
      ctx.fillStyle = C.navy;
      ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(truncate(ctx, datos.telefonoCliente.trim(), cMaxW), cTextX, y + 98);
    } else {
      ctx.fillStyle = C.navy;
      ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('Entrega a domicilio · Amorcas', cTextX, y + 98);
    }
  }

  y += clienteH + 28;

  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(listX + 20, y);
  ctx.lineTo(listX + listW - 20, y);
  ctx.stroke();
  y += 28;

  // Ítems
  datos.lineas.forEach((l, i) => {
    const rowY = y + i * (itemH + itemsGap);
    const accent = i % 2 === 0 ? C.teal : C.lime;
    const rowBg = i % 2 === 0 ? C.soft : C.mint;

    ctx.save();
    ctx.shadowColor = 'rgba(18, 38, 58, 0.06)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    roundRect(ctx, listX, rowY, listW, itemH, 22);
    ctx.fillStyle = rowBg;
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = accent;
    roundRect(ctx, listX, rowY, 12, itemH, 22);
    ctx.fill();
    ctx.fillRect(listX + 6, rowY, 10, itemH);

    if (!esPub) {
      ctx.beginPath();
      ctx.arc(listX + 50, rowY + itemH / 2, 24, 0, Math.PI * 2);
      ctx.fillStyle = C.navy;
      ctx.fill();
      ctx.fillStyle = C.limeSoft;
      ctx.font = '900 20px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), listX + 50, rowY + itemH / 2 + 7);
    }

    const textX = esPub ? listX + 36 : listX + 90;
    const textMax = esPub ? listW - 250 : listW - 270;
    ctx.textAlign = 'left';
    ctx.fillStyle = C.ink;
    if (esPub) {
      ctx.font = '900 34px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(truncate(ctx, l.nombre, textMax), textX, rowY + itemH / 2 + 12);
    } else {
      ctx.font = '900 34px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(truncate(ctx, l.nombre, textMax), textX, rowY + 46);
      ctx.fillStyle = C.navy;
      ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(truncate(ctx, l.detalle, textMax), textX, rowY + 82);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = C.navy;
    ctx.font = '900 38px "Segoe UI", system-ui, sans-serif';
    const precioDer = esPub
      ? (l.detalle || '').trim() || `$${money(l.total)}`
      : `$${money(l.total)}`;
    ctx.fillText(precioDer, listX + listW - 28, rowY + itemH / 2 + 13);
    ctx.textAlign = 'left';
  });

  y += itemsH + 36;

  roundRect(ctx, listX, y, listW, totalH, 26);
  ctx.fillStyle = C.navy;
  ctx.fill();
  ctx.fillStyle = C.limeSoft;
  roundRect(ctx, listX, y, 14, totalH, 26);
  ctx.fill();
  ctx.fillRect(listX + 7, y, 14, totalH);

  ctx.fillStyle = C.limeSoft;
  ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(esPub ? 'PEDIDOS' : 'TOTAL A PAGAR', listX + 44, y + 46);
  if (esPub) {
    // Logo fijo de WhatsApp + número (sin la palabra "WhatsApp")
    const iconSize = 72;
    const iconX = listX + 44;
    const iconY = y + 110 - iconSize + 10;
    if (iconWa && (iconWa.naturalWidth || iconWa.width) > 0) {
      drawImageContain(ctx, iconWa, iconX, iconY, iconSize, iconSize);
    } else {
      ctx.beginPath();
      ctx.arc(iconX + iconSize / 2, iconY + iconSize / 2, iconSize / 2, 0, Math.PI * 2);
      ctx.fillStyle = C.wa;
      ctx.fill();
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 52px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(TEL_AMORCAS, iconX + iconSize + 18, y + 110);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 56px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`$${money(datos.total)}`, listX + 44, y + 110);
  }

  if (!esPub) {
    ctx.textAlign = 'right';
    ctx.fillStyle = C.limeSoft;
    ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${n} producto${n === 1 ? '' : 's'}`, listX + listW - 36, y + 78);
    ctx.textAlign = 'left';
  }

  y += totalH + 16;

  // En publicidad el eslogan ya va en el bloque de categoría (no repetir como nota).
  if (datos.nota && !esPub) {
    roundRect(ctx, listX, y, listW, 52, 16);
    ctx.fillStyle = C.mint;
    ctx.fill();
    ctx.fillStyle = C.teal;
    ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(truncate(ctx, `Nota: ${datos.nota}`, listW - 36), listX + 20, y + 34);
    y += notaH;
  }

  roundRect(ctx, listX, y, listW, contactH - 8, 20);
  ctx.fillStyle = C.soft;
  ctx.fill();
  ctx.strokeStyle = C.navy;
  ctx.lineWidth = 2.5;
  roundRect(ctx, listX, y, listW, contactH - 8, 20);
  ctx.stroke();

  const pinCx = listX + 46;
  const pinCy = y + (contactH - 8) / 2 - 4;
  ctx.beginPath();
  ctx.arc(pinCx, pinCy - 6, 16, 0, Math.PI * 2);
  ctx.fillStyle = C.teal;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(pinCx - 12, pinCy);
  ctx.lineTo(pinCx + 12, pinCy);
  ctx.lineTo(pinCx, pinCy + 18);
  ctx.closePath();
  ctx.fillStyle = C.teal;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(pinCx, pinCy - 6, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = C.navy;
  ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('NOS ENCUENTRAS EN', listX + 88, y + 30);
  ctx.fillStyle = C.ink;
  ctx.font = '900 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('Fracc. Los Álamos #121-C', listX + 88, y + 62);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se generó la imagen'))),
      'image/png',
      0.96
    );
  });
}

/** Mensaje de domicilio en portapapeles (efectivo / ¿exacto?). */
export function textoPortapapelesDomicilio(total: number): string {
  const t = Number(total);
  const monto = Number.isFinite(t) ? money(t) : '0.00';
  return `Es un total de $${monto}. ¿Será pago exacto?`;
}

/**
 * Imagen del pedido + mensaje en portapapeles para pegar en «Añadir mensaje».
 */
export async function compartirTicketWhatsApp(
  datos: TicketDatos
): Promise<'compartido' | 'descargado'> {
  const caption = textoPortapapelesDomicilio(datos.total);
  await copiarTextoSeguro(caption);

  const blob = await generarTicketPng(datos);
  const safePart = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w\-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'x';
  const safeFecha = safePart(datos.fechaIso || datos.fecha || 'fecha');
  const safeCliente = safePart((datos.cliente || '').trim() || 'cliente');
  const fileName = `pedido-domicilio-AMORCAS-${safeFecha}-${safeCliente}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });
  return shareFile(file, 'Pedido Amorcas', '');
}

export type ResultadoSharePublicidad = {
  modo: 'compartido' | 'descargado';
  texto: string;
  /** true si imagen + texto (caption) ya se compartieron juntos. */
  automatico: boolean;
  mensajeFile?: File;
};

export const HORARIO_ATENCION = 'lunes a domingo de 9 am a 8 pm';
const HORARIO_TICKET = '9:00 am – 8:00 pm';
export const DIR_AMORCAS = 'Fracc. Los Álamos #121-C';
const TEL_AMORCAS = '247-120-6128';
/** Fallback si un texto custom no menciona WhatsApp. */
const LINEA_WHATSAPP =
  'Escríbanos por WhatsApp al 2471206128 o al 2411368613.';

/** Cada frase ya incluye el contacto por WhatsApp, con redacción coherente. */
const FRASES_SERVICIO = [
  'Ya estamos atendiendo.🫡\nVisítenos o escríbanos por WhatsApp al 2471206128 o al 2411368613.',
  '¡Ya abrimos! ✅🟢\nEstamos listos para servirles 🧼✨\nEscríbanos por WhatsApp al 2471206128 o al 2411368613.',
  'En servicio 🟢\nPase a visitarnos, pida a domicilio 🛵🏠 o escríbanos por WhatsApp al 2471206128 o al 2411368613.',
  '¡Negocio abierto! 🚪✨\nLo esperamos, le llevamos su pedido 🏠 o escríbanos por WhatsApp al 2471206128 o al 2411368613.',
  'Atendiendo con gusto 🙌\nVisítenos o escríbanos por WhatsApp al 2471206128 o al 2411368613.',
];

/**
 * Solo el flyer. El texto va en el campo «Añadir mensaje» de WhatsApp:
 * - iOS: files + text (suele llenar el caption).
 * - Android: solo files (si mandamos text, WA lo pone en otra burbuja);
 *   el mensaje queda en portapapeles para pegar en «Añadir mensaje».
 * Nunca se pinta el texto sobre la imagen.
 */
export async function compartirPublicidad(
  src: string,
  titulo: string,
  textoDespues?: string,
  blobPref?: Blob,
  opts?: { pieContacto?: boolean }
): Promise<ResultadoSharePublicidad> {
  const caption = textoParaPortapapeles(textoSharePublicidad(titulo, textoDespues));

  let blob = blobPref;
  if (!blob) {
    const url = src.startsWith('/') || src.startsWith('blob:') || src.startsWith('http') ? src : `/${src}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('No se pudo cargar la imagen');
    blob = await res.blob();
  }
  if (opts?.pieContacto) {
    try {
      blob = await anexarPieContactoPublicidad(blob);
    } catch {
      /* seguir con la imagen original */
    }
  }

  await copiarTextoSeguro(caption);

  const slug = (titulo.replace(/\s+/g, '-').toLowerCase() || 'promo').replace(/[^a-z0-9áéíóúñü\-]/gi, '');
  const file = new File([blob], `publicidad-${slug}.png`, { type: blob.type || 'image/png' });
  const esAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');

  const nav = navigator as Navigator & {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data: ShareData) => boolean;
  };

  if (typeof nav.share === 'function') {
    try {
      // Android: NUNCA enviar `text` junto con la foto (sale en burbuja aparte).
      // iOS/desktop: text suele ir al caption «Añadir mensaje».
      const payload: ShareData = esAndroid
        ? { files: [file], title: 'Amorcas' }
        : { files: [file], title: 'Amorcas', text: caption };

      if (!nav.canShare || nav.canShare(payload)) {
        await nav.share(payload);
        // Android: hay que pegar en «Añadir mensaje» (texto ya copiado)
        return { modo: 'compartido', texto: caption, automatico: !esAndroid };
      }
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: 'Amorcas' });
        return { modo: 'compartido', texto: caption, automatico: false };
      }
    } catch (e: unknown) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        return { modo: 'compartido', texto: caption, automatico: !esAndroid };
      }
    }
  }

  const dl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = dl;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(dl);
  return { modo: 'descargado', texto: caption, automatico: false };
}

/** Mensaje Buenos días con emojis (va de caption bajo la foto). */
function textoSharePublicidad(titulo: string, textoDespues?: string): string {
  const custom = (textoDespues || '').trim();
  const tit = (titulo || '').trim();
  const base = textoPublicidadLineas(titulo)
    .map((l) => l.text)
    .join('\n')
    .trim();

  // Galería / frases cortas o texto estilo “taxi corto”: usar mensaje completo con emojis
  if (
    !custom ||
    custom === tit ||
    custom.length < 48 ||
    /^\*Amorcas/i.test(custom) ||
    /^Amorcas · Soluciones/i.test(custom)
  ) {
    return base;
  }

  const tieneSaludo = /^Buen[oa]s (días|tardes|noches)/i.test(custom) || /^¡Hola!/i.test(custom);
  const tieneServicio =
    /Ya estamos|¡Ya abrimos|En servicio|¡Negocio abierto|Atendiendo con gusto/i.test(custom);
  const tienePagos = /tarjeta|efectivo/i.test(custom);
  const tieneHorario = /horario|9:00|9 am|lunes a domingo/i.test(custom);

  let out = custom;
  if (tieneSaludo && tieneServicio) {
    // ok
  } else if (tieneSaludo && !tieneServicio) {
    const lines = custom.split('\n');
    const saludoLine = lines[0];
    let i = 1;
    while (i < lines.length && !lines[i].trim()) i++;
    const frase = FRASES_SERVICIO[Math.floor(Math.random() * FRASES_SERVICIO.length)];
    out = [saludoLine, '', ...frase.split('\n'), '', ...lines.slice(i)].join('\n');
  } else {
    out = `${base}\n\n${custom}`;
  }

  const extras: string[] = [];
  if (!/escríbanos por WhatsApp|WhatsApp al \d/i.test(out)) extras.push(LINEA_WHATSAPP);
  if (!tienePagos) extras.push('💳 Aceptamos pago con tarjeta o efectivo');
  if (!tieneHorario) extras.push(`🕘 Horario de atención: ${HORARIO_ATENCION}`);
  if (extras.length) out = `${out.trim()}\n\n${extras.join('\n')}`;
  return out.trim();
}

/**
 * Paso 2 manual: solo el texto (con emojis), sin imagen.
 */
export async function enviarTextoWhatsApp(
  texto: string,
  _mensajeFilePref?: File
): Promise<'compartido' | 'abierto'> {
  const t = textoParaPortapapeles((texto || '').trim());
  if (!t) return 'abierto';
  await copiarTextoSeguro(t);

  const nav = navigator as Navigator & {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data: ShareData) => boolean;
  };
  try {
    if (typeof nav.share === 'function') {
      const payload: ShareData = { title: 'Amorcas', text: t };
      if (!nav.canShare || nav.canShare(payload)) {
        await nav.share(payload);
        return 'compartido';
      }
    }
  } catch (e: unknown) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'compartido';
  }

  window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank');
  return 'abierto';
}

/** Copia al portapapeles el texto ya listo para pegar en WhatsApp. */
export async function copiarTextoWhatsApp(texto: string): Promise<boolean> {
  return copiarTextoSeguro(textoParaPortapapeles((texto || '').trim()));
}

export type ProductoTextoPublicidad = {
  nombre: string;
  precioVentaHoy: number;
  vendePor?: string | null;
};

/**
 * Texto de publicidad para WhatsApp (sin imagen): saludo + lista de productos elegidos.
 */
export function armarTextoPublicidadWhatsApp(productos: ProductoTextoPublicidad[]): string {
  const precios = (productos || [])
    .map((p) => {
      const nombre = (p.nombre || '').trim();
      const precio = fmtPrecioPublicidad(p);
      if (!nombre || !precio) return null;
      return `• ${nombre} — ${precio}`;
    })
    .filter((x): x is string => !!x);
  if (!precios.length) return '';

  const frase = FRASES_SERVICIO[Math.floor(Math.random() * FRASES_SERVICIO.length)];
  return [
    saludoPublicidad(),
    '',
    ...frase.split('\n'),
    '',
    'Mira la variedad que tenemos en Amorcas:',
    '',
    'Precios menudeo:',
    ...precios,
    '',
    'Y muchos productos más · a domicilio o en tienda.',
    '',
    '💳 Aceptamos pago con tarjeta o efectivo',
    `🕘 Horario de atención: ${HORARIO_ATENCION}`,
    `📍 ${DIR_AMORCAS}`,
  ].join('\n');
}

function fmtPrecioPublicidad(p: ProductoTextoPublicidad): string {
  const n = Number(p.precioVentaHoy);
  if (!Number.isFinite(n) || n <= 0) return '';
  const entero = Math.abs(n - Math.round(n)) < 0.005;
  const num = entero ? `$${Math.round(n)}` : `$${n.toFixed(2)}`;
  const u = (p.vendePor || '').toString().trim().toUpperCase();
  const pieza =
    u === 'PIEZA' || u === 'PZA' || u === 'PZ' || u.startsWith('PIEZ');
  return pieza ? `${num}/pieza` : `${num}/litro`;
}

/** Franja inferior: pagos + horario (para fotos de galería ya guardadas). */
async function anexarPieContactoPublicidad(blob: Blob): Promise<Blob> {
  const img = await blobToImage(blob);
  const W = img.naturalWidth || img.width;
  const H = img.naturalHeight || img.height;
  if (!W || !H) return blob;
  const barH = Math.max(72, Math.round(H * 0.075));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H + barH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return blob;
  ctx.drawImage(img, 0, 0, W, H);
  const y0 = H;
  const grad = ctx.createLinearGradient(0, y0, 0, y0 + barH);
  grad.addColorStop(0, '#183060');
  grad.addColorStop(1, '#102038');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y0, W, barH);
  ctx.fillStyle = '#FFE566';
  ctx.font = `800 ${Math.round(barH * 0.32)}px "Segoe UI", "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('💳 Aceptamos tarjeta o efectivo', W / 2, y0 + barH * 0.38);

  const iconWa =
    (await loadImage('/publicidad/icon-wa-fijo.png?v=47')) ||
    (await loadImage('/api/publicidad/media/icon-wa-fijo.png?v=47'));
  const iconS = Math.round(barH * 0.42);
  const line2 = `🕘 Horario ${HORARIO_ATENCION}  ·  ${TEL_AMORCAS}`;
  ctx.font = `700 ${Math.round(barH * 0.26)}px "Segoe UI", sans-serif`;
  const tw = ctx.measureText(line2).width;
  const gap = 10;
  const totalW = (iconWa ? iconS + gap : 0) + tw;
  let x = (W - totalW) / 2;
  const cy = y0 + barH * 0.72;
  if (iconWa && (iconWa.naturalWidth || iconWa.width) > 0) {
    drawImageContain(ctx, iconWa, x, cy - iconS / 2, iconS, iconS);
    x += iconS + gap;
  }
  ctx.fillStyle = '#E8F6F8';
  ctx.textAlign = 'left';
  ctx.fillText(line2, x, cy);

  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('pie'))), 'image/png', 0.92);
  });
}

function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('img'));
    };
    img.src = url;
  });
}

/** Tarjeta PNG con el mensaje (legible, paleta Amorcas). */
/** Glifo oficial WA (Bootstrap Icons) — mismo Path2D que el flyer. */
const WA_PATH_16 =
  'M13.601 2.326A7.85 7.85 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.9 7.9 0 0 0 13.6 2.326zM7.994 14.521a6.6 6.6 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.56 6.56 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592m3.615-4.934c-.197-.099-1.17-.578-1.353-.646-.182-.065-.315-.099-.445.099-.133.197-.513.646-.627.775-.114.133-.232.148-.43.05-.197-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.372-.114-.198-.011-.304.088-.403.087-.088.197-.232.296-.346.1-.114.133-.198.198-.33.065-.134.034-.248-.015-.347-.05-.099-.445-1.076-.612-1.47-.16-.389-.323-.335-.445-.34-.114-.007-.247-.007-.38-.007a.73.73 0 0 0-.529.247c-.182.198-.691.677-.691 1.654s.71 1.916.81 2.049c.098.133 1.394 2.132 3.383 2.992.47.205.84.326 1.129.418.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.943.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232';

const WA_ICON_DATA_SVG =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 16 16"><path fill="#25D366" d="${WA_PATH_16}"/></svg>`
  );

function drawWaIconMsg(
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
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 16, size / 16);
  ctx.fillStyle = '#25D366';
  ctx.fill(new Path2D(WA_PATH_16));
  ctx.restore();
}

async function renderTextoComoImagen(texto: string): Promise<Blob> {
  const W = 1080;
  const padX = 56;
  const padY = 52;
  const maxW = W - padX * 2;
  const lineGap = 10;
  // Data-URL primero (sin red); luego PNG/SVG del servidor
  const iconWa =
    (await loadImage(WA_ICON_DATA_SVG)) ||
    (await loadImage('/publicidad/icon-wa-fijo.png?v=46')) ||
    (await loadImage('/publicidad/icon-wa-fijo.svg?v=46')) ||
    (await loadImage('/api/publicidad/media/icon-wa-fijo.png?v=46'));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');

  type Row = {
    text: string;
    size: number;
    bold: boolean;
    accent: boolean;
    mute: boolean;
    waIcon?: boolean;
    /** Icono WA al final de la línea (después del texto). */
    waTail?: boolean;
  };
  const rows: Row[] = [];
  const raw = texto.split('\n');
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (!line.trim()) {
      rows.push({ text: '', size: 18, bold: false, accent: false, mute: false });
      continue;
    }
    // "WA_ICON 247-…" / "WhatsApp 247-…" → fila con logo fijo + número
    const waMatch = line.match(/^(?:WA_ICON|💬\s*WhatsApp|WhatsApp)\s+(.+)$/i);
    if (waMatch) {
      rows.push({
        text: waMatch[1].trim(),
        size: 36,
        bold: true,
        accent: false,
        mute: false,
        waIcon: true,
      });
      continue;
    }
    // "… por WA_TAIL" o "… por WhatsApp 💬" → texto + icono al final
    if (/\bWA_TAIL\b/i.test(line) || /por\s+WhatsApp\s*💬?\s*$/i.test(line)) {
      const prefix = line
        .replace(/\s*WA_TAIL\s*$/i, '')
        .replace(/\s+WhatsApp\s*💬?\s*$/i, '')
        .trimEnd();
      rows.push({
        text: prefix || 'Visítenos o escríbanos por',
        size: 34,
        bold: false,
        accent: false,
        mute: false,
        waTail: true,
      });
      continue;
    }
    const esSaludo = i === 0 && /^Buen[oa]s |^¡Hola!/i.test(line);
    const esBullet = /^\s*[•*]/.test(line);
    const esMeta = /^[🕘📍💬📌💳]/.test(line) || /^Amorcas/i.test(line);
    const size = esSaludo ? 44 : esBullet ? 36 : esMeta ? 32 : 34;
    const bold =
      esSaludo || esBullet || /^Ya |^¡Ya |^En servicio|^¡Negocio|^Atendiendo|^Precios|^Mira /i.test(line);
    ctx.font = `${bold ? 800 : 600} ${size}px "Segoe UI", system-ui, sans-serif`;
    const wrapped = wrapCanvasLines(ctx, line, maxW);
    for (const w of wrapped) {
      rows.push({
        text: w,
        size,
        bold,
        accent: esSaludo,
        mute: esMeta && !esSaludo,
      });
    }
  }

  let contentH = 0;
  for (const r of rows) {
    if (!r.text && !r.waIcon && !r.waTail) contentH += 22;
    else if (r.waIcon) contentH += Math.max(r.size, 52) + lineGap;
    else contentH += Math.max(r.size, r.waTail ? 40 : 0) + lineGap;
  }
  const H = Math.max(720, padY * 2 + contentH + 40);
  canvas.width = W;
  canvas.height = H;

  // Fondo marca
  ctx.fillStyle = '#F7FBFC';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#28A0B8';
  ctx.fillRect(0, 0, 14, H);
  ctx.fillStyle = '#B0D040';
  ctx.fillRect(14, 0, 8, H);

  let y = padY + 8;
  for (const r of rows) {
    if (!r.text && !r.waIcon && !r.waTail) {
      y += 22;
      continue;
    }
    if (r.waIcon) {
      const iconS = 52;
      const x0 = padX + 12;
      const cx = x0 + iconS / 2;
      const cy = y + iconS / 2;
      drawWaIconMsg(ctx, cx, cy, iconS, iconWa);
      ctx.font = `800 ${r.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#183060';
      ctx.fillText(r.text, x0 + iconS + 14, cy);
      y += iconS + lineGap;
      continue;
    }
    if (r.waTail) {
      const iconS = 36;
      const x0 = padX + 12;
      ctx.font = `${r.bold ? 800 : 600} ${r.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#183060';
      const cy = y + Math.max(r.size, iconS) / 2;
      ctx.fillText(r.text + ' ', x0, cy);
      const tw = ctx.measureText(r.text + ' ').width;
      drawWaIconMsg(ctx, x0 + tw + iconS / 2, cy, iconS, iconWa);
      y += Math.max(r.size, iconS) + lineGap;
      continue;
    }
    ctx.font = `${r.bold ? 800 : 600} ${r.size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (r.accent) ctx.fillStyle = '#28A0B8';
    else if (r.mute) ctx.fillStyle = '#5a7a88';
    else ctx.fillStyle = '#183060';
    ctx.fillText(r.text, padX + 12, y + r.size * 0.85);
    y += r.size + lineGap;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se generó el mensaje'))), 'image/png', 0.92);
  });
}

/** Marcadores internos → texto con emojis (el resto de emojis se conserva). */
function textoParaPortapapeles(texto: string): string {
  return (texto || '')
    // En imagen: logo WA; en portapapeles: emoji de chat + número
    .replace(/^WA_ICON\s+/gm, '💬 ')
    .replace(/\bWA_TAIL\b/g, 'WhatsApp')
    .replace(/💬\s*WhatsApp\s+/gi, '💬 ')
    .replace(/WhatsApp\s*💬\s*/gi, '💬 ')
    .replace(/^WhatsApp\s+/gim, '💬 ')
    .replace(/\r\n/g, '\n')
    .replace(/\n?https?:\/\/wa\.me\/\d+/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function copiarTextoSeguro(texto: string): Promise<boolean> {
  const t = (texto || '').trim();
  if (!t) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(t);
      return true;
    }
  } catch {
    /* fallback abajo */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

type LineaPub = { text: string; bold?: boolean; mute?: boolean; accent?: boolean; size?: 'title' | 'body' };

function textoPublicidadLineas(_tituloPromo?: string): LineaPub[] {
  const frase = FRASES_SERVICIO[Math.floor(Math.random() * FRASES_SERVICIO.length)];
  const fraseParts = frase.split('\n');
  return [
    { text: saludoPublicidad(), bold: true, size: 'title', accent: true },
    { text: '' },
    ...fraseParts.map((t, i) => ({ text: t, bold: i === 0, size: 'body' as const })),
    { text: '' },
    { text: `💳 Aceptamos pago con tarjeta o efectivo`, size: 'body' },
    { text: `🕘 Horario de atención: ${HORARIO_ATENCION}`, size: 'body' },
    { text: `📍 ${DIR_AMORCAS}`, size: 'body' },
    { text: '' },
    { text: 'Amorcas · Soluciones de Limpieza', mute: true, size: 'body' },
  ];
}

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const rows: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const trial = `${cur} ${words[i]}`;
    if (ctx.measureText(trial).width <= maxW) cur = trial;
    else {
      rows.push(cur);
      cur = words[i];
    }
  }
  rows.push(cur);
  return rows;
}

function horaMexico(): number {
  try {
    const parts = new Intl.DateTimeFormat('es-MX', {
      timeZone: 'America/Mexico_City',
      hour: 'numeric',
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value);
    return Number.isFinite(h) ? h : new Date().getHours();
  } catch {
    return new Date().getHours();
  }
}

export function saludoPublicidad(): string {
  const h = horaMexico();
  if (h < 12) return 'Buenos días 🌻✨';
  if (h < 19) return 'Buenas tardes ☀️✨';
  return 'Buenas noches 🌙✨';
}

/** Texto de publicidad (copia / caption WhatsApp con emojis). */
export function textoPublicidadWhatsApp(tituloPromo?: string): string {
  return textoPublicidadLineas(tituloPromo)
    .map((l) => l.text)
    .join('\n');
}

/** Comparte varias imágenes en una sola hoja (paquete). */
async function shareFiles(files: File[], title: string): Promise<'compartido' | 'descargado' | 'no-soportado'> {
  if (!files.length) return 'no-soportado';
  const nav = navigator as Navigator & {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data: ShareData) => boolean;
  };
  if (typeof nav.share !== 'function') {
    // PC sin Web Share: descargar ambas en orden
    for (const f of files) {
      await shareFile(f, title, '');
    }
    return 'descargado';
  }
  try {
    const payload: ShareData = { files, title };
    if (nav.canShare && !nav.canShare(payload)) return 'no-soportado';
    await nav.share(payload);
    return 'compartido';
  } catch (e: unknown) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      return 'compartido';
    }
    return 'no-soportado';
  }
}

async function shareFile(
  file: File,
  title: string,
  text: string
): Promise<'compartido' | 'descargado'> {
  const nav = navigator as Navigator & {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data: ShareData) => boolean;
  };

  if (typeof nav.share === 'function') {
    try {
      const conTexto: ShareData = { files: [file], title };
      if (text?.trim()) conTexto.text = text;
      if (!nav.canShare || nav.canShare(conTexto)) {
        await nav.share(conTexto);
        return 'compartido';
      }
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title });
        return 'compartido';
      }
    } catch (e: unknown) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        return 'compartido';
      }
    }
  }

  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'descargado';
}

export type TicketVentaLinea = {
  nombre: string;
  cantidad: number;
  unidad?: string;
  total: number;
  sinCobro?: boolean;
};

export type TicketVentaDatos = {
  fecha: string;
  folio?: string;
  lineas: TicketVentaLinea[];
  total: number;
  pagoTarjeta?: boolean;
};

function dashLine(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function monoFit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

/** Recibo térmico estilo supermercado (nota de venta). */
export async function generarTicketVentaTermico(datos: TicketVentaDatos): Promise<Blob> {
  const logo = await loadImage('/publicidad/amorcas-chingon.png').then(
    (i) => i || loadImage('/amorcas-logo.png').then((j) => j || loadImage('/publicidad/amorcas-c.jpg'))
  );

  const W = 540;
  const pad = 28;
  const n = Math.max(datos.lineas.length, 1);
  const rowH = 44;
  // Círculo del logo (~74% del ancho): recorte cuadrado, sin padding del PNG
  const logoSize = logo ? 400 : 0;
  const headerExtra = logo ? logoSize + 18 : 0;
  const H = 260 + headerExtra + n * rowH + 140;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');

  ctx.fillStyle = '#f7f7f4';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  ctx.fillRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = '#ddd';
  ctx.strokeRect(10.5, 10.5, W - 21, H - 21);

  const cx = W / 2;
  let y = 28;

  if (logo) {
    const lx = (W - logoSize) / 2;
    drawLogoBadge(ctx, logo, lx, y, logoSize);
    y += logoSize + 14;
  } else {
    y = 48;
    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    ctx.font = '900 28px "Courier New", Courier, monospace';
    ctx.fillText('AMORCAS', cx, y);
    y += 26;
  }

  ctx.fillStyle = '#111';
  ctx.textAlign = 'center';
  ctx.font = '600 13px "Courier New", Courier, monospace';
  ctx.fillText(DIR_AMORCAS, cx, y);
  y += 18;
  ctx.fillText(`Horario: ${HORARIO_TICKET}`, cx, y);
  y += 22;

  dashLine(ctx, pad, y, W - pad * 2);
  y += 28;

  const folio = datos.folio || `V-${Date.now().toString().slice(-8)}`;
  ctx.textAlign = 'left';
  ctx.font = '700 14px "Courier New", Courier, monospace';
  ctx.fillText(`FECHA: ${datos.fecha}`, pad, y);
  ctx.textAlign = 'right';
  ctx.fillText(`FOLIO: #${folio}`, W - pad, y);
  y += 22;
  dashLine(ctx, pad, y, W - pad * 2);
  y += 26;

  ctx.textAlign = 'left';
  ctx.font = '700 12px "Courier New", Courier, monospace';
  ctx.fillText('CANTIDAD', pad, y);
  ctx.fillText('DESCRIPCION', pad + 110, y);
  ctx.textAlign = 'right';
  ctx.fillText('IMPORTE', W - pad, y);
  y += 10;
  dashLine(ctx, pad, y, W - pad * 2);
  y += 28;

  for (const l of datos.lineas) {
    const cant = Number(l.cantidad) || 0;
    const cantTxt = Number.isInteger(cant) ? String(cant) : String(Math.round(cant * 1000) / 1000);
    const uni = (l.unidad || '').trim();
    const left = uni ? `${cantTxt} ${uni}` : cantTxt;
    ctx.textAlign = 'left';
    ctx.font = '700 14px "Courier New", Courier, monospace';
    ctx.fillText(monoFit(ctx, left, 100), pad, y);
    ctx.fillText(monoFit(ctx, l.nombre, 250), pad + 110, y);
    ctx.textAlign = 'right';
    ctx.font = '800 15px "Courier New", Courier, monospace';
    ctx.fillText(l.sinCobro ? '0.00' : money(l.total), W - pad, y);
    y += rowH - 8;
  }

  dashLine(ctx, pad, y, W - pad * 2);
  y += 34;

  ctx.textAlign = 'left';
  ctx.font = '900 20px "Courier New", Courier, monospace';
  ctx.fillText('TOTAL', pad, y);
  ctx.textAlign = 'right';
  ctx.font = '900 26px "Courier New", Courier, monospace';
  ctx.fillText(`$${money(datos.total)}`, W - pad, y);
  y += 28;

  dashLine(ctx, pad, y, W - pad * 2);
  y += 30;

  ctx.textAlign = 'center';
  ctx.font = '800 15px "Courier New", Courier, monospace';
  ctx.fillText('¡GRACIAS POR SU COMPRA!', cx, y);
  y += 22;
  ctx.font = '600 12px "Courier New", Courier, monospace';
  ctx.fillText('Conserve este ticket como su nota de venta.', cx, y);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se generó el ticket'))),
      'image/png',
      0.96
    );
  });
}

/** Mismo ticket térmico, empaquetado como PDF de una página. */
export async function generarTicketVentaPdf(datos: TicketVentaDatos): Promise<Blob> {
  const pngBlob = await generarTicketVentaTermico(datos);
  const pngUrl = URL.createObjectURL(pngBlob);
  try {
    const img = await loadImage(pngUrl);
    if (!img) throw new Error('No se pudo leer el ticket');
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      const c = document.createElement('canvas');
      c.width = iw;
      c.height = ih;
      const cctx = c.getContext('2d');
      if (!cctx) {
        reject(new Error('Canvas no disponible'));
        return;
      }
      cctx.fillStyle = '#ffffff';
      cctx.fillRect(0, 0, iw, ih);
      cctx.drawImage(img, 0, 0);
      c.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('No se generó JPEG'))),
        'image/jpeg',
        0.93
      );
    });
    const jpeg = new Uint8Array(await jpegBlob.arrayBuffer());
    return jpegToSinglePagePdf(jpeg, iw, ih);
  } finally {
    URL.revokeObjectURL(pngUrl);
  }
}

/** PDF mínimo de 1 página con una imagen JPEG a página completa. */
function jpegToSinglePagePdf(jpeg: Uint8Array, imgW: number, imgH: number): Blob {
  const enc = new TextEncoder();
  const pageW = imgW;
  const pageH = imgH;

  const parts: Uint8Array[] = [];
  let pos = 0;
  const write = (data: string | Uint8Array) => {
    const b = typeof data === 'string' ? enc.encode(data) : data;
    parts.push(b);
    pos += b.length;
  };

  write('%PDF-1.4\n');

  const objOffsets: number[] = [0];

  const writeObj = (num: number, content: string) => {
    objOffsets[num] = pos;
    write(`${num} 0 obj\n`);
    write(content);
    write('\nendobj\n');
  };

  writeObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  writeObj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  writeObj(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>`
  );

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = enc.encode(contentStream);
  writeObj(4, `<< /Length ${contentBytes.length} >>\nstream\n${contentStream}endstream`);

  objOffsets[5] = pos;
  write('5 0 obj\n');
  write(
    `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`
  );
  write(jpeg);
  write('\nendstream\nendobj\n');

  const xrefPos = pos;
  write('xref\n');
  write(`0 ${objOffsets.length}\n`);
  write('0000000000 65535 f \n');
  for (let i = 1; i < objOffsets.length; i++) {
    write(`${String(objOffsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  write(`trailer\n<< /Size ${objOffsets.length} /Root 1 0 R >>\n`);
  write(`startxref\n${xrefPos}\n%%EOF\n`);

  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return new Blob([out], { type: 'application/pdf' });
}

/** Comparte el ticket de venta como PDF (mismo formato visual del recibo). */
export async function compartirTicketVenta(
  datos: TicketVentaDatos
): Promise<'compartido' | 'descargado'> {
  const blob = await generarTicketVentaPdf(datos);
  const file = new File([blob], 'ticket-digital-AMORCAS.pdf', { type: 'application/pdf' });
  return shareFile(file, 'ticket-digital-AMORCAS', '');
}

if (typeof window !== 'undefined') {
  (window as unknown as { __amorcasGenerarTicket?: typeof generarTicketPng }).__amorcasGenerarTicket =
    generarTicketPng;
}
