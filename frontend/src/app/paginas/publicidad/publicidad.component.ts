import { CapturaDraftService } from '../../captura-draft.service';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../api.service';
import { ClearableDirective } from '../../clearable.directive';
import { ConfirmDialogService } from '../../confirm-dialog.service';
import { PageAlertsComponent } from '../../page-alerts.component';
import { InventarioItem, PublicidadGaleriaItem } from '../../modelos';
import { coincideBusqueda } from '../../buscar-texto.util';
import {
  GALERIA_LOCAL_SEMILLA,
  publicidadSrcCandidatos,
} from '../../publicidad-galeria-local';
import {
  armarTextoPublicidadWhatsApp,
  compartirPublicidad,
  copiarTextoWhatsApp,
  enviarTextoWhatsApp,
} from '../../ticket-whatsapp.util';

type FotoGaleria = {
  id: string;
  titulo: string;
  descripcion: string;
  src: string;
  textoShare: string;
  eliminable: boolean;
};

@Component({
  selector: 'app-publicidad',
  standalone: true,
  imports: [CommonModule, FormsModule, PageAlertsComponent, ClearableDirective],
  templateUrl: './publicidad.component.html',
  styleUrl: './publicidad.component.scss',
})
export class PublicidadComponent implements OnInit, OnDestroy {
  private readonly drafts = inject(CapturaDraftService);
  error = '';
  ok = '';
  cargando = false;
  enviando = false;

  /** Galería persistente (API). */
  galeria: FotoGaleria[] = [];
  cargandoGaleria = false;
  subiendo = false;
  borrandoId: string | null = null;
  nuevoTitulo = '';
  nuevoDesc = '';
  /** Foto elegida para el envío (null = solo texto). */
  fotoId: string | null = null;
  private galeriaBust = Date.now();
  private galeriaBlobUrls: string[] = [];

  productos: InventarioItem[] = [];
  filtro = '';
  /** ids seleccionados para el texto */
  seleccion = new Set<number>();
  texto = '';
  /** Mensaje que ya estaba (quizá retocado a mano) antes de recargar productos. */
  private textoPrevio = '';

  constructor(
    private api: ApiService,
    private confirmDlg: ConfirmDialogService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.drafts.restaurarCampos('publicidad', this);
    this.textoPrevio = this.texto;
    this.cargarGaleria();
    this.cargar();
  }

  ngOnDestroy(): void {
    this.drafts.guardarCampos(
      'publicidad',
      this,
      ['filtro', 'seleccion', 'fotoId', 'nuevoTitulo', 'nuevoDesc', 'texto']
    );
    this.limpiarGaleriaBlobs();
  }

  get fotoSeleccionada(): FotoGaleria | null {
    if (!this.fotoId) return null;
    return this.galeria.find((f) => f.id === this.fotoId) || null;
  }

  cargarGaleria(): void {
    this.cargandoGaleria = true;
    this.galeriaBust = Date.now();
    this.limpiarGaleriaBlobs();
    this.api.publicidadGaleria().subscribe({
      next: (items) => {
        this.aplicarGaleria(items || []);
      },
      error: () => {
        // Offline / sin API: fotos del proyecto en /publicidad/…
        this.aplicarGaleria(GALERIA_LOCAL_SEMILLA);
      },
    });
  }

  private aplicarGaleria(items: PublicidadGaleriaItem[]): void {
    const lista = items.length ? items : GALERIA_LOCAL_SEMILLA;
    this.galeria = lista.map((i) => this.fromApi(i));
    this.cargandoGaleria = false;
    // Blob estable: evita miniaturas grises (MIME / cache / Chrome).
    void this.hidratarGaleriaComoBlob(this.galeria);
  }

  private fromApi(i: PublicidadGaleriaItem): FotoGaleria {
    const candidatos = publicidadSrcCandidatos(i.src || '');
    const url = candidatos[0] || '';
    return {
      id: i.id,
      titulo: i.titulo,
      descripcion: i.descripcion || '',
      src: url ? `${url}${url.includes('?') ? '&' : '?'}v=${this.galeriaBust}` : '',
      textoShare: i.textoShare || i.titulo,
      eliminable: i.eliminable,
    };
  }

  /** Carga cada foto por candidatos y deja blob: (miniaturas fiables). */
  private async hidratarGaleriaComoBlob(fotos: FotoGaleria[]): Promise<void> {
    if (!fotos.length) return;
    await Promise.all(
      fotos.map(async (f) => {
        const raw = (f.src || '').split('?')[0];
        if (!raw || raw.startsWith('blob:') || raw.startsWith('data:')) return;
        const candidatos = publicidadSrcCandidatos(raw);
        for (const c of candidatos) {
          try {
            const res = await fetch(c, { cache: 'no-cache', credentials: 'same-origin' });
            if (!res.ok) continue;
            const blob = await res.blob();
            const tipo = (blob.type || '').toLowerCase();
            if (tipo && !tipo.startsWith('image/') && !tipo.includes('octet-stream')) continue;
            if (blob.size < 32) continue;
            const obj = URL.createObjectURL(blob);
            this.galeriaBlobUrls.push(obj);
            f.src = obj;
            this.cdr.markForCheck();
            return;
          } catch {
            /* siguiente candidato */
          }
        }
      })
    );
    this.cdr.markForCheck();
  }

  /** Si el <img> falla, prueba el siguiente candidato. */
  onThumbError(f: FotoGaleria, ev: Event): void {
    const img = ev.target as HTMLImageElement | null;
    if (!img || f.src.startsWith('blob:') || f.src.startsWith('data:')) return;
    const raw = f.src.split('?')[0];
    const candidatos = publicidadSrcCandidatos(raw);
    const idx = candidatos.indexOf(raw);
    const next = idx >= 0 ? candidatos[idx + 1] : candidatos[0];
    if (!next || next === raw) return;
    f.src = `${next}?v=${this.galeriaBust}`;
    this.cdr.markForCheck();
  }

  private limpiarGaleriaBlobs(): void {
    for (const u of this.galeriaBlobUrls) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        /* ignore */
      }
    }
    this.galeriaBlobUrls = [];
  }

  onFileInput(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.subir(file);
  }

  subir(file: File): void {
    this.error = '';
    this.ok = '';
    this.subiendo = true;
    this.api.subirPublicidadGaleria(file, this.nuevoTitulo, this.nuevoDesc).subscribe({
      next: (item) => {
        const nuevo = this.fromApi(item);
        this.galeria = [nuevo, ...this.galeria];
        void this.hidratarGaleriaComoBlob([nuevo]);
        this.fotoId = nuevo.id;
        this.nuevoTitulo = '';
        this.nuevoDesc = '';
        this.subiendo = false;
        this.ok = 'Foto agregada a la galería';
      },
      error: (e: unknown) => {
        this.subiendo = false;
        this.error = this.msgError(e, 'No se pudo subir la imagen');
      },
    });
  }

  elegirFoto(f: FotoGaleria): void {
    this.fotoId = this.fotoId === f.id ? null : f.id;
  }

  sinFoto(): void {
    this.fotoId = null;
  }

  async borrarFoto(f: FotoGaleria, ev?: Event): Promise<void> {
    ev?.stopPropagation();
    if (!f.eliminable) return;
    const ok = await this.confirmDlg.ask(`¿Quitar «${f.titulo}» de la galería?`, {
      titulo: 'Quitar de la galería',
      confirmarTexto: 'Quitar',
      cancelarTexto: 'Cancelar',
    });
    if (!ok) return;
    this.error = '';
    this.ok = '';
    this.borrandoId = f.id;
    this.api.eliminarPublicidadGaleria(f.id).subscribe({
      next: () => {
        this.galeria = this.galeria.filter((x) => x.id !== f.id);
        if (this.fotoId === f.id) this.fotoId = null;
        this.borrandoId = null;
        this.ok = 'Foto quitada de la galería';
      },
      error: (e: unknown) => {
        this.borrandoId = null;
        this.error = this.msgError(e, 'No se pudo borrar');
      },
    });
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.api.inventario().subscribe({
      next: (lista) => {
        this.productos = (lista || [])
          .filter((p) => Number(p.precioVentaHoy) > 0 && (p.nombre || '').trim())
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
        this.cargando = false;
        this.regenerarTexto();
        if (this.textoPrevio) this.texto = this.textoPrevio;
        this.textoPrevio = '';
      },
      error: () => {
        this.cargando = false;
        this.error = 'No se pudo cargar el inventario';
      },
    });
  }

  get filtrados(): InventarioItem[] {
    const q = this.filtro.trim();
    if (!q) return this.productos;
    return this.productos.filter((p) => coincideBusqueda(p.nombre, q));
  }

  get seleccionCount(): number {
    return this.seleccion.size;
  }

  estaSeleccionado(id: number): boolean {
    return this.seleccion.has(id);
  }

  toggle(p: InventarioItem): void {
    if (this.seleccion.has(p.id)) this.seleccion.delete(p.id);
    else this.seleccion.add(p.id);
    this.seleccion = new Set(this.seleccion);
    this.regenerarTexto();
  }

  regenerarTexto(): void {
    const elegidos = this.productos.filter((p) => this.seleccion.has(p.id));
    this.texto = armarTextoPublicidadWhatsApp(elegidos);
  }

  async copiar(): Promise<void> {
    this.error = '';
    this.ok = '';
    if (!this.texto.trim()) {
      this.error = 'Elige al menos un producto';
      return;
    }
    this.enviando = true;
    try {
      const ok = await copiarTextoWhatsApp(this.texto);
      this.ok = ok ? 'Texto copiado. Pégalo en WhatsApp.' : 'No se pudo copiar';
      if (!ok) this.error = this.ok;
    } catch {
      this.error = 'No se pudo copiar el texto';
    } finally {
      this.enviando = false;
    }
  }

  async enviarWhatsApp(): Promise<void> {
    this.error = '';
    this.ok = '';
    if (!this.texto.trim()) {
      this.error = 'Elige al menos un producto';
      return;
    }
    this.enviando = true;
    try {
      const foto = this.fotoSeleccionada;
      if (foto?.src) {
        const { modo, automatico } = await compartirPublicidad(
          foto.src,
          foto.titulo,
          this.texto,
          undefined,
          { pieContacto: true }
        );
        if (automatico) {
          this.ok =
            modo === 'compartido'
              ? 'Listo: foto + mensaje en WhatsApp.'
              : 'Foto descargada · texto copiado para pegar en WhatsApp.';
        } else {
          this.ok =
            'Foto lista. En WhatsApp → «Añadir mensaje» y pega el texto (ya está copiado).';
        }
      } else {
        const modo = await enviarTextoWhatsApp(this.texto);
        this.ok =
          modo === 'compartido'
            ? 'Listo: texto enviado a WhatsApp.'
            : 'Texto copiado · se abrió WhatsApp para pegarlo.';
      }
    } catch {
      this.error = 'No se pudo abrir WhatsApp';
    } finally {
      this.enviando = false;
    }
  }

  precioLabel(p: InventarioItem): string {
    const n = Number(p.precioVentaHoy);
    if (!Number.isFinite(n) || n <= 0) return '—';
    const entero = Math.abs(n - Math.round(n)) < 0.005;
    const num = entero ? `$${Math.round(n)}` : `$${n.toFixed(2)}`;
    return p.vendePor === 'PIEZA' ? `${num}/pieza` : `${num}/litro`;
  }

  private msgError(e: unknown, fallback: string): string {
    const err = e as { error?: { error?: string; message?: string }; message?: string };
    return err?.error?.error || err?.error?.message || err?.message || fallback;
  }
}
