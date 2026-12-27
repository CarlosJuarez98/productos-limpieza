export type NavIcon =
  | 'ventas'
  | 'domicilio'
  | 'publicidad'
  | 'mensaje'
  | 'inventario'
  | 'entradas'
  | 'surtir'
  | 'armar'
  | 'traspasos'
  | 'caja'
  | 'cuentas'
  | 'apartados'
  | 'inversion'
  | 'precios'
  | 'promociones'
  | 'calcular'
  | 'uso-casa'
  | 'lista'
  | 'usuarios'
  | 'menu';

export type NavLink = { path: string; label: string; short?: string; icon: NavIcon };

/** Escritorio: secciones frecuentes (el resto va en Más). */
export const LINKS: NavLink[] = [
  { path: '/ventas', label: 'Ventas', icon: 'ventas' },
  { path: '/domicilio', label: 'Domicilio', icon: 'domicilio' },
  { path: '/inventario', label: 'Inventario', icon: 'inventario' },
  { path: '/promociones', label: 'Promociones', short: 'Promos', icon: 'promociones' },
  { path: '/calcular-precios', label: 'Calcular precios', short: 'Calcular', icon: 'calcular' },
  { path: '/entradas', label: 'Entrada de proveedor', short: 'Entradas', icon: 'entradas' },
  { path: '/surtir', label: 'Surtir', icon: 'surtir' },
  { path: '/traspasos', label: 'Traspasos', icon: 'traspasos' },
  { path: '/caja', label: 'Caja', icon: 'caja' },
  { path: '/cuentas-deposito', label: 'Cuentas depósito', short: 'Cuentas', icon: 'cuentas' },
  { path: '/apartados', label: 'Apartados', icon: 'apartados' },
  { path: '/inversion', label: 'Inversión', icon: 'inversion' },
  { path: '/precios', label: 'Histórico precios', short: 'Precios', icon: 'precios' },
  { path: '/uso-casa', label: 'Uso en casa', short: 'Uso casa', icon: 'uso-casa' },
];

/** Móvil: barra inferior (atajos); mismo orden relativo que en escritorio. */
export const BOTTOM_LINKS: NavLink[] = [
  { path: '/ventas', label: 'Ventas', icon: 'ventas' },
  { path: '/domicilio', label: 'Domicilio', icon: 'domicilio' },
  { path: '/inventario', label: 'Inventario', icon: 'inventario' },
  { path: '/caja', label: 'Caja', icon: 'caja' },
];

/** Solo aparecen en Más (escritorio). */
export const MORE_ONLY_LINKS: NavLink[] = [
  { path: '/lista-precios', label: 'Lista precios', icon: 'lista' },
  { path: '/mensaje-producto', label: 'Mensaje de producto', short: 'Mensaje', icon: 'mensaje' },
  { path: '/publicidad', label: 'Publicidad', icon: 'publicidad' },
  { path: '/usuarios', label: 'Usuarios y menús', short: 'Usuarios', icon: 'usuarios' },
];
