/** Formato de captura de dinero: $1,293.55 */

export function parseDinero(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/\$/g, '').replace(/\s/g, '');
  if (!s) return null;

  if (s.includes(',') && !s.includes('.')) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
      s = parts[0].replace(/,/g, '') + '.' + parts[1];
    } else {
      s = s.replace(/,/g, '');
    }
  } else {
    s = s.replace(/,/g, '');
  }

  s = s.replace(/[^\d.]/g, '');
  const firstDot = s.indexOf('.');
  if (firstDot >= 0) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
  }
  if (!s || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Extrae la parte editable (dígitos y un punto) sin $ ni comas. */
export function dineroEditable(raw: string): string {
  let s = String(raw ?? '')
    .replace(/\$/g, '')
    .replace(/\s/g, '');
  if (s.includes(',') && !s.includes('.')) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      s = parts[0].replace(/,/g, '') + '.' + parts[1];
    } else {
      s = s.replace(/,/g, '');
    }
  } else {
    s = s.replace(/,/g, '');
  }
  s = s.replace(/[^\d.]/g, '');
  const firstDot = s.indexOf('.');
  if (firstDot >= 0) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
    const [ent, dec] = s.split('.');
    s = (ent || '0') + '.' + (dec ?? '').slice(0, 2);
    if (s.startsWith('0') && !s.startsWith('0.') && (ent || '').length > 1) {
      s = String(Number(ent || '0')) + '.' + (dec ?? '').slice(0, 2);
    }
  } else if (s.length > 1) {
    s = s.replace(/^0+(?=\d)/, '');
  }
  return s;
}

export function formatDineroLive(raw: string, opts?: { pad?: boolean; keepDollar?: boolean }): string {
  const editable = dineroEditable(raw);
  if (!editable) {
    return opts?.keepDollar ? '$' : '';
  }
  const hasDot = editable.includes('.');
  let [ent, dec] = editable.split('.');
  ent = (ent || '0').replace(/^0+(?=\d)/, '') || '0';
  const conComas = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (opts?.pad) {
    const cents = ((dec ?? '') + '00').slice(0, 2);
    return `$${conComas}.${cents}`;
  }
  if (hasDot) return `$${conComas}.${(dec ?? '').slice(0, 2)}`;
  return `$${conComas}`;
}

export function formatDineroModelo(valor: unknown): string {
  const n = parseDinero(valor);
  if (n == null) return '';
  return formatDineroLive(String(n), { pad: Math.abs(n % 1) > 0.0000001 });
}
