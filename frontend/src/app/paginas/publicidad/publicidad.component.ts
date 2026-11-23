import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../api.service';
import { ClearableDirective } from '../../clearable.directive';
import { PageAlertsComponent } from '../../page-alerts.component';
import { InventarioItem } from '../../modelos';
import { coincideBusqueda } from '../../buscar-texto.util';
import {
  armarTextoPublicidadWhatsApp,
  copiarTextoWhatsApp,
  enviarTextoWhatsApp,
} from '../../ticket-whatsapp.util';

@Component({
  selector: 'app-publicidad',
  standalone: true,
  imports: [CommonModule, FormsModule, PageAlertsComponent, ClearableDirective],
  templateUrl: './publicidad.component.html',
  styleUrl: './publicidad.component.scss',
})
export class PublicidadComponent implements OnInit {
  error = '';
  ok = '';
  cargando = false;
  enviando = false;

  productos: InventarioItem[] = [];
  filtro = '';
  /** ids seleccionados para el texto */
  seleccion = new Set<number>();
  texto = '';

  constructor(private api: ApiService) {}

  ngOnInit(): void {
    this.cargar();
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
      const modo = await enviarTextoWhatsApp(this.texto);
      this.ok =
        modo === 'compartido'
          ? 'Listo: texto enviado a WhatsApp.'
          : 'Texto copiado · se abrió WhatsApp para pegarlo.';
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
}
