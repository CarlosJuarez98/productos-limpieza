import { Injectable, NgZone } from '@angular/core';
import { HttpBackend, HttpClient, HttpResponse } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { PullRefreshService } from './pull-refresh.service';

export type OfflineQueueItem = {
  id: string;
  user: string;
  method: string;
  url: string;
  body: unknown;
  label: string;
  createdAt: number;
  lastError?: string;
};

type CacheEntry = {
  user: string;
  key: string;
  status: number;
  body: unknown;
  updatedAt: number;
};

const DB_NAME = 'pl-offline-v1';
const DB_VERSION = 1;
const STORE_CACHE = 'cache';
const STORE_QUEUE = 'queue';

/** Header informativo (el sync usa HttpBackend y no pasa por el interceptor). */
export const OFFLINE_SYNC_HEADER = 'X-Offline-Sync';

@Injectable({ providedIn: 'root' })
export class OfflineService {
  readonly online$ = new BehaviorSubject<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);
  readonly pendingCount$ = new BehaviorSubject<number>(0);
  readonly syncing$ = new BehaviorSubject<boolean>(false);
  readonly lastMessage$ = new BehaviorSubject<string>('');

  private dbPromise: Promise<IDBDatabase> | null = null;
  private flushing = false;
  private flushPromise: Promise<{ ok: number; fail: number }> | null = null;
  /** Evita banner offline al saltar de WiFi (blip de 1–2 s). */
  private offlineConfirmTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly offlineConfirmMs = 2800;
  /** Respuestas GET en RAM: offline sin esperar IndexedDB. */
  private readonly memCache = new Map<string, unknown>();
  /** Http sin interceptors: evita ciclos y re-encolar al sincronizar. */
  private readonly rawHttp: HttpClient;

  constructor(
    backend: HttpBackend,
    private auth: AuthService,
    private pullRefresh: PullRefreshService,
    private zone: NgZone
  ) {
    this.rawHttp = new HttpClient(backend);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.zone.run(() => this.onOnline()));
      // Debounce: cambio de WiFi dispara «offline» un instante y no debe mostrar el banner.
      window.addEventListener('offline', () => this.zone.run(() => this.reportPossibleOffline()));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.zone.run(() => this.reconcileConnectivity());
        }
      });
      void this.refreshPendingCount();
      void this.warmMemCache();
    }
  }

  get online(): boolean {
    return this.online$.value;
  }

  get pendingCount(): number {
    return this.pendingCount$.value;
  }

  /**
   * Posible corte de red (evento offline o status 0).
   * Solo confirma offline si se sostiene; un salto WiFi↔WiFi/datos no debe entrar.
   */
  reportPossibleOffline(): void {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      // El SO aún reporta red: solo fue un blip de petición.
      this.clearOfflineConfirm();
      return;
    }
    if (this.offlineConfirmTimer != null) return;
    this.offlineConfirmTimer = setTimeout(() => {
      this.offlineConfirmTimer = null;
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        this.markOnline();
        return;
      }
      if (!this.online$.value) return;
      this.online$.next(false);
    }, this.offlineConfirmMs);
  }

  /** @deprecated preferir reportPossibleOffline (debounce). */
  markOffline(): void {
    this.reportPossibleOffline();
  }

  markOnline(): void {
    this.clearOfflineConfirm();
    const wasOffline = !this.online$.value;
    if (!wasOffline) return;
    this.online$.next(true);
    // Al recuperar red: subir pendientes solos (no hay que repetir altas/edits).
    void this.flush();
  }

  /** Si el SO dice online y nosotros offline, recuperar. */
  reconcileConnectivity(): void {
    if (typeof navigator === 'undefined') return;
    if (navigator.onLine) {
      this.markOnline();
    } else {
      this.reportPossibleOffline();
    }
  }

  private clearOfflineConfirm(): void {
    if (this.offlineConfirmTimer == null) return;
    clearTimeout(this.offlineConfirmTimer);
    this.offlineConfirmTimer = null;
  }

  /** Lectura síncrona del cache en memoria (undefined = miss). */
  getCachedSync<T = unknown>(method: string, url: string): T | undefined {
    const key = `${this.currentUser()}::${this.cacheKey(method, url)}`;
    if (!this.memCache.has(key)) return undefined;
    return this.memCache.get(key) as T;
  }
  currentUser(): string {
    const raw = this.auth.username || this.auth.usuario || 'anon';
    return String(raw).trim().toLowerCase() || 'anon';
  }

  cacheKey(method: string, url: string): string {
    return `${method.toUpperCase()} ${this.normalizeUrl(url)}`;
  }

  async getCached<T = unknown>(method: string, url: string): Promise<T | null> {
    const mem = this.getCachedSync<T>(method, url);
    if (mem !== undefined) return mem;
    const db = await this.db();
    const key = this.cacheKey(method, url);
    const user = this.currentUser();
    const row = await this.idbGet<CacheEntry>(db, STORE_CACHE, `${user}::${key}`);
    if (!row || row.user !== user) return null;
    this.memCache.set(`${user}::${key}`, row.body);
    return row.body as T;
  }

  async putCache(method: string, url: string, status: number, body: unknown): Promise<void> {
    if (status < 200 || status >= 300) return;
    const user = this.currentUser();
    const key = this.cacheKey(method, url);
    this.memCache.set(`${user}::${key}`, body);
    const db = await this.db();
    const entry: CacheEntry = {
      user,
      key,
      status,
      body,
      updatedAt: Date.now(),
    };
    await this.idbPut(db, STORE_CACHE, `${user}::${key}`, entry);
  }

  async enqueue(method: string, url: string, body: unknown): Promise<OfflineQueueItem> {
    const storeBody = await this.serializeBodyForQueue(body);
    const item: OfflineQueueItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      user: this.currentUser(),
      method: method.toUpperCase(),
      url: this.normalizeUrl(url),
      body: storeBody,
      label: this.labelFor(method, url),
      createdAt: Date.now(),
    };
    // Primero UI/cache en memoria; IndexedDB en segundo plano no debe trabar el botón.
    await this.applyOptimisticCache(item);
    this.pendingCount$.next(this.pendingCount$.value + 1);
    this.lastMessage$.next(`Guardado: ${item.label}`);
    void this.persistQueueItem(item);
    return item;
  }

  /**
   * Encola offline rápido: aplica cache en memoria ya, responde, y persiste IDB en fondo.
   * Así el botón no espera disco y el historial sí ve el cambio.
   */
  async enqueueQuick(method: string, url: string, body: unknown): Promise<HttpResponse<unknown>> {
    const storeBody = await this.serializeBodyForQueue(body);
    const item: OfflineQueueItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      user: this.currentUser(),
      method: method.toUpperCase(),
      url: this.normalizeUrl(url),
      body: storeBody,
      label: this.labelFor(method, url),
      createdAt: Date.now(),
    };
    await this.applyOptimisticCache(item);
    this.pendingCount$.next(this.pendingCount$.value + 1);
    this.lastMessage$.next(`Guardado: ${item.label}`);
    void this.persistQueueItem(item);
    return this.syntheticSuccess(method, url, body);
  }

  private async persistQueueItem(item: OfflineQueueItem): Promise<void> {
    try {
      const db = await this.db();
      await this.idbPut(db, STORE_QUEUE, item.id, item);
      await this.refreshPendingCount();
    } catch {
      /* el alta ya se reflejó en memoria */
    }
  }

  /** Precarga cache IDB → RAM para lecturas offline síncronas. */
  async warmMemCache(): Promise<void> {
    try {
      const db = await this.db();
      const user = this.currentUser();
      const all = await this.idbGetAll<CacheEntry>(db, STORE_CACHE);
      for (const row of all) {
        if (!row || row.user !== user || !row.key) continue;
        this.memCache.set(`${user}::${row.key}`, row.body);
      }
    } catch {
      /* ignore */
    }
  }
  async listQueue(): Promise<OfflineQueueItem[]> {
    const db = await this.db();
    const user = this.currentUser();
    const all = await this.idbGetAll<OfflineQueueItem>(db, STORE_QUEUE);
    return all
      .filter((i) => i.user === user)
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  /**
   * Sube la cola. Web Locks: dos pestañas/PWA abiertas no deben reproducir la misma cola a la vez
   * (duplicaba altas en el servidor). La cola se relee dentro del candado.
   */
  flush(): Promise<{ ok: number; fail: number }> {
    if (this.flushPromise) return this.flushPromise;
    if (!this.online) return Promise.resolve({ ok: 0, fail: 0 });
    const locks = (typeof navigator !== 'undefined'
      ? (navigator as Navigator & { locks?: LockManager }).locks
      : undefined);
    const run = () => this.flushInterno();
    const p: Promise<{ ok: number; fail: number }> = locks
      ? (locks.request('pl-offline-flush', run) as Promise<{ ok: number; fail: number }>)
      : run();
    this.flushPromise = p.finally(() => {
      this.flushPromise = null;
    });
    return this.flushPromise;
  }

  private async flushInterno(): Promise<{ ok: number; fail: number }> {
    if (this.flushing) return { ok: 0, fail: 0 };
    if (!this.online) return { ok: 0, fail: 0 };
    this.flushing = true;
    this.syncing$.next(true);
    let ok = 0;
    let fail = 0;
    try {
      const items = await this.listQueue();
      for (const item of items) {
        try {
          const requestBody =
            item.method === 'GET' || item.method === 'DELETE'
              ? undefined
              : this.deserializeBodyFromQueue(item.body);
          await firstValueFrom(
            this.rawHttp.request(item.method, item.url, {
              body: requestBody,
              withCredentials: true,
              observe: 'response',
              responseType: 'json',
              headers: { [OFFLINE_SYNC_HEADER]: '1' },
            })
          );
          const db = await this.db();
          await this.idbDelete(db, STORE_QUEUE, item.id);
          ok++;
        } catch (e: unknown) {
          fail++;
          const msg = this.errorMessage(e);
          const db = await this.db();
          await this.idbPut(db, STORE_QUEUE, item.id, { ...item, lastError: msg });
          // 401: detener; el usuario debe volver a entrar.
          if (this.isUnauthorized(e)) {
            this.lastMessage$.next('Sesión expirada. Entra de nuevo para subir pendientes.');
            break;
          }
          // 4xx de validación: dejar el ítem y seguir con los demás.
          if (this.isClientError(e)) {
            this.lastMessage$.next(`No se pudo subir ${item.label}: ${msg}`);
            continue;
          }
          // red/5xx: parar y reintentar luego
          this.lastMessage$.next(`Sin red al subir ${item.label}. Se reintenta luego.`);
          break;
        }
      }
      await this.refreshPendingCount();
      if (ok > 0) {
        this.lastMessage$.next(
          fail
            ? `Sincronizados ${ok}. Pendientes con error: ${fail}.`
            : `Sincronizados ${ok} cambio(s).`
        );
        this.pullRefresh.trigger();
      }
    } finally {
      this.flushing = false;
      this.syncing$.next(false);
    }
    return { ok, fail };
  }

  syntheticSuccess(method: string, url: string, body: unknown): HttpResponse<unknown> {
    const m = method.toUpperCase();
    if (m === 'DELETE') {
      return new HttpResponse({ status: 200, body: null });
    }
    if (
      m === 'POST' &&
      Array.isArray(body) === false &&
      body &&
      typeof body === 'object' &&
      !(typeof FormData !== 'undefined' && body instanceof FormData) &&
      'lineas' in (body as object)
    ) {
      // lotes: devolver arreglo vacío tipado como éxito
      return new HttpResponse({ status: 200, body: [] });
    }
    const pathId = this.idFromPath(url);
    if (body == null) {
      return new HttpResponse({
        status: 200,
        body: { offline: true, id: pathId ?? -Date.now() },
      });
    }
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      return new HttpResponse({
        status: 200,
        body: { offline: true, id: pathId ?? `offline-${Date.now()}`, ...this.formDataPreview(body) },
      });
    }
    if (typeof body === 'object') {
      const row = { ...(body as object), offline: true } as Record<string, unknown>;
      if (row['id'] == null) row['id'] = pathId ?? -Date.now();
      return new HttpResponse({ status: 200, body: row });
    }
    return new HttpResponse({ status: 200, body });
  }

  private onOnline(): void {
    this.markOnline();
    void this.flush();
  }

  private async refreshPendingCount(): Promise<void> {
    const items = await this.listQueue();
    this.pendingCount$.next(items.length);
  }

  private normalizeUrl(url: string): string {
    try {
      if (url.startsWith('http')) {
        const u = new URL(url);
        return u.pathname + u.search;
      }
    } catch {
      /* ignore */
    }
    return url.startsWith('/') ? url : `/${url}`;
  }

  private labelFor(method: string, url: string): string {
    const u = this.normalizeUrl(url);
    const m = method.toUpperCase();
    if (u.includes('/ventas')) return m === 'DELETE' ? 'Eliminar venta' : 'Venta(s)';
    if (u.includes('/casa')) return 'Uso en casa';
    if (u.includes('/entradas')) return m === 'DELETE' ? 'Eliminar entrada' : 'Entrada(s)';
    if (u.includes('/producciones')) return 'Preparación';
    if (u.includes('/traspasos/abonos')) return 'Abono traspaso';
    if (u.includes('/traspasos')) return m === 'DELETE' ? 'Eliminar traspaso' : 'Traspaso';
    if (u.includes('/personas')) return 'Persona';
    if (u.includes('/apartados/rubros')) return 'Rubro apartado';
    if (u.includes('/apartados')) return m === 'DELETE' ? 'Eliminar apartado' : 'Apartado(s)';
    if (u.includes('/caja/movimientos')) return 'Movimiento de caja';
    if (u.includes('/caja/cortes')) return 'Corte de caja';
    if (u.includes('/caja')) return 'Caja';
    if (u.includes('/ajustes-inventario')) return 'Ajuste inventario';
    if (u.includes('/inventario')) return m === 'DELETE' ? 'Eliminar producto' : 'Producto';
    if (u.includes('/recetas')) return 'Receta';
    if (u.includes('/precios')) return 'Precio';
    if (u.includes('/promociones')) return 'Promoción';
    if (u.includes('/permisos')) return 'Permisos de menú';
    if (u.includes('/pedidos')) return 'Pedido / surtir';
    if (u.includes('/domicilios')) return m === 'DELETE' ? 'Eliminar domicilio' : 'Domicilio';
    if (u.includes('/publicidad/galeria')) return m === 'DELETE' ? 'Eliminar publicidad' : 'Publicidad';
    if (u.includes('/publicidad/categorias')) return m === 'DELETE' ? 'Eliminar categoría' : 'Categoría publicidad';
    if (u.includes('/armar')) return 'Armar';
    if (u.includes('/inversion')) return 'Inversión';
    if (u.includes('/margenes')) return 'Márgenes';
    return `${m} ${u}`;
  }

  /** Refleja el cambio en el cache GET para que el historial se vea sin red. */
  private async applyOptimisticCache(item: OfflineQueueItem): Promise<void> {
    try {
      await this.ensureInvNombres();
      const path = item.url.split('?')[0];
      const body = this.plainBody(item.body);

      if (item.method === 'DELETE') {
        await this.applyOptimisticDelete(path);
        return;
      }
      if (item.method === 'PUT' || item.method === 'PATCH') {
        await this.applyOptimisticPut(path, body);
        return;
      }

      if (item.method === 'POST' && path.endsWith('/ventas/lote')) {
        const filas = this.expandVentaLote(body);
        await this.appendToListCache('/api/ventas', filas);
        const casa = filas.filter((v) => String(v['tipoVenta'] || '').toUpperCase() === 'CASA');
        if (casa.length) await this.appendToListCache('/api/casa', casa);
        await this.adjustInventarioFromVentas(body);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/ventas')) {
        const fila = this.filaVentaOffline(
          typeof body === 'object' && body ? (body as Record<string, unknown>) : {},
          (body as { fecha?: string })?.fecha,
          0
        );
        await this.appendToListCache('/api/ventas', [fila]);
        if (String(fila['tipoVenta'] || '').toUpperCase() === 'CASA') {
          await this.appendToListCache('/api/casa', [fila]);
        }
        await this.adjustInventarioFromVentas({ lineas: [body] });
        return;
      }
      if (item.method === 'POST' && path.endsWith('/entradas/lote')) {
        await this.appendToListCache('/api/entradas', this.expandEntradaLote(body));
        return;
      }
      if (item.method === 'POST' && path.endsWith('/entradas')) {
        await this.appendToListCache(
          '/api/entradas',
          this.expandEntradaLote({
            fecha: (body as { fecha?: string })?.fecha,
            lineas: [body as Record<string, unknown>],
          })
        );
        return;
      }
      if (item.method === 'POST' && path.endsWith('/apartados/lote')) {
        await this.patchApartadosCache(body);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/apartados')) {
        await this.patchApartadosCache({
          fecha: (body as { fecha?: string })?.fecha,
          lineas: [body],
        });
        return;
      }
      if (item.method === 'POST' && path.endsWith('/producciones')) {
        await this.appendToListCache('/api/producciones', [this.asOfflineRow(body)]);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/ajustes-inventario')) {
        const b = (body || {}) as Record<string, unknown>;
        await this.appendToListCache('/api/ajustes-inventario', [
          {
            ...this.asOfflineRow(b),
            productoNombre: b['productoNombre'] || this.nombreProductoSync(b['productoId']),
          },
        ]);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/caja/movimientos')) {
        return;
      }
      if (item.method === 'POST' && path.endsWith('/traspasos')) {
        await this.patchTraspasosCache(body);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/traspasos/abonos')) {
        await this.patchTraspasoAbonoCache(body);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/pedidos')) {
        await this.appendToListCache('/api/pedidos', [this.asOfflineRow(body)]);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/domicilios')) {
        await this.appendToListCache('/api/domicilios', [this.asOfflineRow(body)]);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/inventario')) {
        await this.appendToListCache('/api/inventario', [this.asOfflineRow(body)]);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/publicidad/categorias')) {
        await this.appendToListCache('/api/publicidad/categorias', [this.asOfflineRow(body)]);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/publicidad/galeria')) {
        const preview = this.formDataPreview(item.body);
        await this.appendToListCache('/api/publicidad/galeria', [
          {
            id: `offline-${Date.now()}`,
            titulo: preview['titulo'] || '',
            descripcion: preview['descripcion'] || '',
            offline: true,
          },
        ]);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/inversion')) {
        await this.appendToListCache('/api/inversion', [this.asOfflineRow(body)]);
        return;
      }
      if (item.method === 'POST' && path.endsWith('/recetas')) {
        await this.appendToListCache('/api/recetas', [this.asOfflineRow(body)]);
      }
    } catch {
      /* no bloquear el alta offline */
    }
  }

  private async applyOptimisticDelete(path: string): Promise<void> {
    const id = this.idFromPath(path);
    if (id == null) return;
    if (path.includes('/ventas/')) {
      await this.removeFromListCache('/api/ventas', id);
      await this.removeFromListCache('/api/casa', id);
      return;
    }
    if (path.includes('/entradas/')) {
      await this.removeFromListCache('/api/entradas', id);
      return;
    }
    if (path.includes('/producciones/')) {
      await this.removeFromListCache('/api/producciones', id);
      return;
    }
    if (path.includes('/ajustes-inventario/')) {
      await this.removeFromListCache('/api/ajustes-inventario', id);
      return;
    }
    if (path.includes('/inventario/')) {
      await this.removeFromListCache('/api/inventario', id);
      return;
    }
    if (path.includes('/recetas/')) {
      await this.removeFromListCache('/api/recetas', id);
      return;
    }
    if (path.includes('/apartados/') && !path.includes('/rubros')) {
      await this.removeFromApartadosMovimientos(id);
      return;
    }
    if (path.includes('/domicilios/')) {
      await this.removeFromListCache('/api/domicilios', id);
      return;
    }
    if (path.includes('/pedidos/') && !path.includes('/items') && !path.includes('/abonos')) {
      await this.removeFromListCache('/api/pedidos', id);
      return;
    }
    if (path.includes('/inversion/')) {
      await this.removeFromListCache('/api/inversion', id);
      return;
    }
    if (path.includes('/publicidad/galeria/')) {
      await this.removeFromListCache('/api/publicidad/galeria', id);
      return;
    }
    if (path.includes('/publicidad/categorias/') && !path.endsWith('/imagen')) {
      await this.removeFromListCache('/api/publicidad/categorias', id);
    }
  }

  private async applyOptimisticPut(path: string, body: unknown): Promise<void> {
    const id = this.idFromPath(path);
    if (id == null) return;
    const row: Record<string, unknown> =
      typeof body === 'object' && body
        ? { ...(body as Record<string, unknown>), id, offline: true }
        : { id, offline: true };
    if (path.includes('/ventas/')) {
      await this.upsertInListCache('/api/ventas', id, row);
      return;
    }
    if (path.includes('/entradas/')) {
      await this.upsertInListCache('/api/entradas', id, {
        ...row,
        productoNombre: row['productoNombre'] || this.nombreProductoSync(row['productoId']),
      });
      return;
    }
    if (path.includes('/producciones/')) {
      await this.upsertInListCache('/api/producciones', id, row);
      return;
    }
    if (path.includes('/ajustes-inventario/')) {
      await this.upsertInListCache('/api/ajustes-inventario', id, row);
      return;
    }
    if (path.includes('/inventario/')) {
      await this.upsertInListCache('/api/inventario', id, row);
      return;
    }
    if (path.includes('/recetas/')) {
      await this.upsertInListCache('/api/recetas', id, row);
      return;
    }
    if (path.includes('/apartados/') && !path.includes('/rubros')) {
      await this.upsertApartadoMovimiento(id, row);
      return;
    }
    if (path.includes('/domicilios/')) {
      await this.upsertInListCache('/api/domicilios', id, row);
      return;
    }
    if (path.includes('/inversion/')) {
      await this.upsertInListCache('/api/inversion', id, row);
      return;
    }
    if (path.includes('/publicidad/categorias/') && !path.endsWith('/imagen')) {
      await this.upsertInListCache('/api/publicidad/categorias', id, row);
    }
  }

  private expandVentaLote(body: unknown): Array<Record<string, unknown>> {
    const b = body as { fecha?: string; lineas?: Array<Record<string, unknown>> };
    const fecha = b?.fecha;
    return (b?.lineas || []).map((l, i) => this.filaVentaOffline(l, fecha, i));
  }

  private filaVentaOffline(
    l: Record<string, unknown>,
    fecha: string | undefined,
    i: number
  ): Record<string, unknown> {
    const tipo = String(l['tipoVenta'] || l['modo'] || 'LITROS').toUpperCase();
    return {
      ...l,
      id: -(Date.now() + i),
      fecha,
      tipoVenta: tipo,
      tipoVentaLabel: this.etiquetaTipoVenta(tipo),
      cantidad: Number(l['cantidad']) || 0,
      total: Number(l['total']) || 0,
      pagoTarjeta: !!l['pagoTarjeta'],
      productoId: l['productoId'] ?? null,
      productoNombre: l['productoNombre'] || this.nombreProductoSync(l['productoId']),
      offline: true,
    };
  }

  private expandEntradaLote(body: unknown): Array<Record<string, unknown>> {
    const b = body as { fecha?: string; lineas?: Array<Record<string, unknown>> };
    return (b?.lineas || []).map((l, i) => ({
      ...l,
      id: -(Date.now() + i),
      fecha: b?.fecha,
      productoId: l['productoId'],
      productoNombre: l['productoNombre'] || this.nombreProductoSync(l['productoId']),
      cantidad: Number(l['cantidad']) || 0,
      precioProveedor: l['precioProveedor'] ?? null,
      total: l['total'] ?? null,
      offline: true,
    }));
  }

  private invNombres = new Map<number, { nombre: string; precioCompra: number }>();

  private async ensureInvNombres(): Promise<void> {
    const inv = await this.getCached<Array<Record<string, unknown>>>('GET', '/api/inventario');
    this.invNombres = new Map();
    if (!Array.isArray(inv)) return;
    for (const p of inv) {
      const id = Number(p['id']);
      if (!Number.isFinite(id)) continue;
      this.invNombres.set(id, {
        nombre: String(p['nombre'] || '').trim() || 'Producto',
        precioCompra: Number(p['precioCompra']) || 0,
      });
    }
  }

  private nombreProductoSync(productoId: unknown): string {
    const id = Number(productoId);
    return this.invNombres.get(id)?.nombre || 'Producto';
  }

  private precioCompraSync(productoId: unknown): number {
    const id = Number(productoId);
    return this.invNombres.get(id)?.precioCompra || 0;
  }

  private etiquetaTipoVenta(tipo: string): string {
    switch (tipo) {
      case 'LITROS':
        return 'Litros';
      case 'PIEZA':
        return 'Pieza';
      case 'MUESTRA':
        return 'Muestra';
      case 'CASA':
        return 'Casa';
      case 'PESOS':
        return 'Pesos';
      case 'MAYOREO':
        return 'Mayoreo';
      case 'RECARGA':
        return 'Recarga';
      case 'PAGO_DE_SERVICIOS':
        return 'Pago de servicios';
      default:
        return tipo || 'Venta';
    }
  }

  private async patchTraspasosCache(body: unknown): Promise<void> {
    const b = body as {
      fecha?: string;
      persona?: string;
      nota?: string | null;
      lineas?: Array<{ productoId?: number; cantidad?: number }>;
    };
    const lineas = (b.lineas || []).map((l, i) => {
      const cantidad = Number(l.cantidad) || 0;
      const precioCompra = this.precioCompraSync(l.productoId);
      const total = Math.round(cantidad * precioCompra * 100) / 100;
      return {
        id: -(Date.now() + i),
        productoId: l.productoId,
        productoNombre: this.nombreProductoSync(l.productoId),
        cantidad,
        precioCompra,
        total,
      };
    });
    const total = Math.round(lineas.reduce((s, l) => s + l.total, 0) * 100) / 100;
    const row = {
      id: -Date.now(),
      fecha: b.fecha,
      personaId: null as number | null,
      persona: b.persona || '—',
      nota: b.nota || null,
      total,
      lineas,
      offline: true,
    };
    const cached = await this.getCached<Record<string, unknown>>('GET', '/api/traspasos');
    const prev = cached && typeof cached === 'object' ? cached : {};
    const traspasos = Array.isArray(prev['traspasos']) ? (prev['traspasos'] as unknown[]) : [];
    const saldos = Array.isArray(prev['saldosPorPersona'])
      ? [...(prev['saldosPorPersona'] as Array<Record<string, unknown>>)]
      : [];
    const personaNom = String(b.persona || '').trim();
    if (personaNom) {
      const idx = saldos.findIndex(
        (s) => String(s['persona'] || '').toLowerCase() === personaNom.toLowerCase()
      );
      if (idx >= 0) {
        const s = { ...saldos[idx] };
        const traspasado = Number(s['totalTraspasado'] || 0) + total;
        const abonado = Number(s['totalAbonado'] || 0);
        const saldo = Math.round((traspasado - abonado) * 100) / 100;
        s['totalTraspasado'] = traspasado;
        s['saldo'] = saldo;
        s['estado'] = saldo > 0.001 ? 'DEBE' : saldo < -0.001 ? 'A_FAVOR' : 'AL_CORRIENTE';
        saldos[idx] = s;
      } else {
        saldos.push({
          personaId: -(saldos.length + 1),
          persona: personaNom,
          totalTraspasado: total,
          totalAbonado: 0,
          saldo: total,
          estado: 'DEBE',
        });
      }
    }
    const totalTraspasado = Number(prev['totalTraspasado'] || 0) + total;
    const totalAbonado = Number(prev['totalAbonado'] || 0);
    await this.putCache('GET', '/api/traspasos', 200, {
      ...prev,
      totalTraspasado,
      totalAbonado,
      saldoPendiente: Math.round((totalTraspasado - totalAbonado) * 100) / 100,
      saldosPorPersona: saldos,
      traspasos: [row, ...traspasos],
      abonos: Array.isArray(prev['abonos']) ? prev['abonos'] : [],
      personas: Array.isArray(prev['personas']) ? prev['personas'] : [],
    });
  }

  private async patchTraspasoAbonoCache(body: unknown): Promise<void> {
    const b = body as { fecha?: string; monto?: number; personaId?: number; nota?: string | null };
    const cached = await this.getCached<Record<string, unknown>>('GET', '/api/traspasos');
    if (!cached || typeof cached !== 'object') return;
    const saldos = Array.isArray(cached['saldosPorPersona'])
      ? (cached['saldosPorPersona'] as Array<Record<string, unknown>>)
      : [];
    const persona =
      saldos.find((s) => Number(s['personaId']) === Number(b.personaId))?.['persona'] || '—';
    const row = {
      id: -Date.now(),
      fecha: b.fecha,
      monto: Number(b.monto) || 0,
      personaId: b.personaId ?? null,
      persona,
      nota: b.nota || null,
      offline: true,
    };
    const abonos = Array.isArray(cached['abonos']) ? (cached['abonos'] as unknown[]) : [];
    const monto = Number(b.monto) || 0;
    const nextSaldos = saldos.map((s) => {
      if (Number(s['personaId']) !== Number(b.personaId)) return s;
      const abonado = Number(s['totalAbonado'] || 0) + monto;
      const traspasado = Number(s['totalTraspasado'] || 0);
      const saldo = Math.round((traspasado - abonado) * 100) / 100;
      return {
        ...s,
        totalAbonado: abonado,
        saldo,
        estado: saldo > 0.001 ? 'DEBE' : saldo < -0.001 ? 'A_FAVOR' : 'AL_CORRIENTE',
      };
    });
    const totalAbonado = Number(cached['totalAbonado'] || 0) + monto;
    const totalTraspasado = Number(cached['totalTraspasado'] || 0);
    await this.putCache('GET', '/api/traspasos', 200, {
      ...cached,
      totalAbonado,
      saldoPendiente: Math.round((totalTraspasado - totalAbonado) * 100) / 100,
      saldosPorPersona: nextSaldos,
      abonos: [row, ...abonos],
    });
  }

  private asOfflineRow(body: unknown): Record<string, unknown> {
    return {
      ...(typeof body === 'object' && body && !this.isSerializedFormData(body)
        ? (body as object)
        : {}),
      id: -Date.now(),
      offline: true,
    };
  }

  private idFromPath(url: string): string | number | null {
    const path = (url || '').split('?')[0];
    const parts = path.split('/').filter(Boolean);
    if (!parts.length) return null;
    const last = parts[parts.length - 1];
    if (last === 'imagen' && parts.length >= 2) {
      const prev = parts[parts.length - 2];
      const n = Number(prev);
      return Number.isFinite(n) ? n : decodeURIComponent(prev);
    }
    if (!last || last === 'lote' || last === 'abonos' || last === 'items') return null;
    const n = Number(last);
    if (Number.isFinite(n) && String(n) === last) return n;
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  }

  private sameId(a: unknown, b: string | number): boolean {
    return String(a) === String(b);
  }

  private async appendToListCache(url: string, rows: unknown[]): Promise<void> {
    if (!rows.length) return;
    const cached = (await this.getCached<unknown[]>('GET', url)) || [];
    const list = Array.isArray(cached) ? cached : [];
    await this.putCache('GET', url, 200, [...rows, ...list]);
  }

  private async upsertInListCache(
    url: string,
    id: string | number,
    row: Record<string, unknown>
  ): Promise<void> {
    const cached = (await this.getCached<unknown[]>('GET', url)) || [];
    const list = Array.isArray(cached) ? [...cached] : [];
    const idx = list.findIndex((x) => this.sameId((x as { id?: unknown })?.id, id));
    if (idx >= 0) {
      list[idx] = { ...(list[idx] as object), ...row, id };
    } else {
      list.unshift({ ...row, id });
    }
    await this.putCache('GET', url, 200, list);
  }

  private async removeFromListCache(url: string, id: string | number): Promise<void> {
    const cached = await this.getCached<unknown[]>('GET', url);
    if (!Array.isArray(cached)) return;
    await this.putCache(
      'GET',
      url,
      200,
      cached.filter((x) => !this.sameId((x as { id?: unknown })?.id, id))
    );
  }

  private async removeFromApartadosMovimientos(id: string | number): Promise<void> {
    const cached = await this.getCached<Record<string, unknown>>('GET', '/api/apartados');
    if (!cached || typeof cached !== 'object') return;
    const movimientos = Array.isArray(cached['movimientos'])
      ? (cached['movimientos'] as Array<Record<string, unknown>>)
      : [];
    await this.putCache('GET', '/api/apartados', 200, {
      ...cached,
      movimientos: movimientos.filter((m) => !this.sameId(m['id'], id)),
    });
  }

  private async upsertApartadoMovimiento(
    id: string | number,
    row: Record<string, unknown>
  ): Promise<void> {
    const cached = await this.getCached<Record<string, unknown>>('GET', '/api/apartados');
    if (!cached || typeof cached !== 'object') return;
    const movimientos = Array.isArray(cached['movimientos'])
      ? [...(cached['movimientos'] as Array<Record<string, unknown>>)]
      : [];
    const idx = movimientos.findIndex((m) => this.sameId(m['id'], id));
    if (idx >= 0) movimientos[idx] = { ...movimientos[idx], ...row, id };
    else movimientos.unshift({ ...row, id });
    await this.putCache('GET', '/api/apartados', 200, { ...cached, movimientos });
  }

  private plainBody(body: unknown): unknown {
    if (this.isSerializedFormData(body)) return this.formDataPreview(body);
    return body;
  }

  private formDataPreview(body: unknown): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      body.forEach((v, k) => {
        if (typeof v === 'string') out[k] = v;
        else if (v && typeof v === 'object' && 'name' in v) out[k] = (v as File).name;
      });
      return out;
    }
    if (this.isSerializedFormData(body)) {
      for (const e of body.entries) {
        out[e.name] = typeof e.value === 'string' ? e.value : e.value.name;
      }
    }
    return out;
  }

  private isSerializedFormData(
    body: unknown
  ): body is {
    __formData: true;
    entries: Array<{
      name: string;
      value: string | { __file: true; name: string; type: string; data: ArrayBuffer };
    }>;
  } {
    return !!(
      body &&
      typeof body === 'object' &&
      (body as { __formData?: boolean }).__formData === true &&
      Array.isArray((body as { entries?: unknown }).entries)
    );
  }

  private async serializeBodyForQueue(body: unknown): Promise<unknown> {
    if (body == null) return null;
    if (typeof FormData === 'undefined' || !(body instanceof FormData)) return body;
    const entries: Array<{
      name: string;
      value: string | { __file: true; name: string; type: string; data: ArrayBuffer };
    }> = [];
    for (const [name, value] of body.entries()) {
      if (typeof value === 'string') {
        entries.push({ name, value });
        continue;
      }
      const file = value as File;
      const data = await file.arrayBuffer();
      entries.push({
        name,
        value: { __file: true, name: file.name || 'file', type: file.type || 'application/octet-stream', data },
      });
    }
    return { __formData: true, entries };
  }

  private deserializeBodyFromQueue(body: unknown): unknown {
    if (!this.isSerializedFormData(body)) return body;
    const fd = new FormData();
    for (const e of body.entries) {
      if (typeof e.value === 'string') {
        fd.append(e.name, e.value);
        continue;
      }
      const blob = new Blob([e.value.data], { type: e.value.type || 'application/octet-stream' });
      fd.append(e.name, blob, e.value.name || 'file');
    }
    return fd;
  }

  private async patchApartadosCache(body: unknown): Promise<void> {
    const cached = await this.getCached<Record<string, unknown>>('GET', '/api/apartados');
    if (!cached || typeof cached !== 'object') return;
    const b = body as { fecha?: string; lineas?: Array<Record<string, unknown>> };
    const nuevos = (b.lineas || []).map((l, i) => ({
      ...l,
      id: -(Date.now() + i),
      fecha: b.fecha,
      offline: true,
    }));
    const movimientos = Array.isArray(cached['movimientos']) ? (cached['movimientos'] as unknown[]) : [];
    await this.putCache('GET', '/api/apartados', 200, {
      ...cached,
      movimientos: [...nuevos, ...movimientos],
    });
  }

  private async adjustInventarioFromVentas(body: unknown): Promise<void> {
    const inv = await this.getCached<Array<Record<string, unknown>>>('GET', '/api/inventario');
    if (!Array.isArray(inv) || !inv.length) return;
    const lineas = (body as { lineas?: Array<{ productoId?: number; cantidad?: number }> })?.lineas || [];
    if (!lineas.length) return;
    const next = inv.map((p) => {
      const id = Number(p['id']);
      const used = lineas
        .filter((l) => Number(l.productoId) === id)
        .reduce((s, l) => s + (Number(l.cantidad) || 0), 0);
      if (!used) return p;
      const stock = Number(p['stockActual'] ?? p['stock']) || 0;
      return { ...p, stockActual: Math.round((stock - used) * 1000) / 1000 };
    });
    await this.putCache('GET', '/api/inventario', 200, next);
  }

  private errorMessage(e: unknown): string {
    const err = e as { error?: { error?: string; message?: string }; message?: string; status?: number };
    return err?.error?.error || err?.error?.message || err?.message || `Error ${err?.status || ''}`.trim();
  }

  private isUnauthorized(e: unknown): boolean {
    return (e as { status?: number })?.status === 401;
  }

  private isClientError(e: unknown): boolean {
    const s = (e as { status?: number })?.status || 0;
    return s >= 400 && s < 500 && s !== 401;
  }

  private db(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          db.createObjectStore(STORE_CACHE);
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        // Si el navegador cierra/actualiza la conexión, reabrir en la próxima operación.
        db.onversionchange = () => {
          db.close();
          this.dbPromise = null;
        };
        db.onclose = () => {
          this.dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        // Un fallo al abrir no debe dejar la promesa rota para siempre.
        this.dbPromise = null;
        reject(req.error);
      };
    });
    return this.dbPromise;
  }

  private idbGet<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  }

  private idbPut(db: IDBDatabase, store: string, key: string, value: unknown): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      // queue store uses keyPath id; cache uses out-of-line key
      const req = store === STORE_QUEUE ? os.put(value) : os.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  private idbDelete(db: IDBDatabase, store: string, key: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const req = tx.objectStore(store).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  private idbGetAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve((req.result || []) as T[]);
      req.onerror = () => reject(req.error);
    });
  }
}
