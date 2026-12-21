import { DineroDirective } from '../../dinero.directive';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../api.service';
import { CapturaDraftService } from '../../captura-draft.service';
import { ClearableDirective } from '../../clearable.directive';
import { PageAlertsComponent } from '../../page-alerts.component';
import {
  noBajoCompra,
  precioConDescuentoEntero,
  precioConMargenEntero,
} from '../../captura-focus.util';

type ModoVenta = 'LITROS' | 'PIEZA';

type DraftCalcular = {
  nombre: string;
  compra: number | null;
  modo: ModoVenta;
  menudeo: number | null;
};

interface FilaVolumen {
  ml: number;
  etiqueta: string;
  min: number;
  max: number;
  menudeo: number | null;
  destacado: boolean;
}

/** De 50 ml al litro, de 50 en 50. */
const VOLUMENES_ML: number[] = Array.from({ length: 20 }, (_, i) => (i + 1) * 50);

/** Los más usados al menudeo. */
const VOLUMENES_DESTACADOS = new Set([50, 250, 750, 1000]);

@Component({
  selector: 'app-calcular-precios',
  standalone: true,
  imports: [PageAlertsComponent, CommonModule, FormsModule, ClearableDirective, DineroDirective],
  templateUrl: './calcular-precios.component.html',
  styleUrl: './calcular-precios.component.scss',
})
export class CalcularPreciosComponent implements OnInit, OnDestroy {
  private static readonly DRAFT = 'calcular-precios';

  nombre = '';
  compra: number | null = null;
  modo: ModoVenta = 'LITROS';
  /** Menudeo tentativo ($/L o $/pieza); opcional para ver mayoreo y ml. */
  menudeo: number | null = null;

  pct = {
    min: 46.5,
    max: 63,
    mayoreo5: null as number | null,
    mayoreo10: null as number | null,
  };

  private draftTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private api: ApiService,
    private drafts: CapturaDraftService
  ) {}

  ngOnInit(): void {
    this.restaurarDraft();
    this.api.margenes().subscribe({
      next: (m) => {
        this.pct.min = Number(m.porcentajeMin) || 46.5;
        this.pct.max = Number(m.porcentajeMax) || 63;
        this.pct.mayoreo5 =
          m.porcentajeMayoreo5 == null ? null : Number(m.porcentajeMayoreo5);
        this.pct.mayoreo10 =
          m.porcentajeMayoreo10 == null ? null : Number(m.porcentajeMayoreo10);
      },
    });
  }

  ngOnDestroy(): void {
    this.guardarDraftAhora();
  }

  onCampoChange(): void {
    this.programarDraft();
  }

  get compraNum(): number {
    const c = Number(this.compra);
    return Number.isFinite(c) && c > 0 ? c : 0;
  }

  get sugeridoMin(): number {
    return this.compraNum > 0 ? precioConMargenEntero(this.compraNum, this.pct.min) : 0;
  }

  get sugeridoMax(): number {
    return this.compraNum > 0 ? precioConMargenEntero(this.compraNum, this.pct.max) : 0;
  }

  get menudeoNum(): number | null {
    const m = Number(this.menudeo);
    if (!Number.isFinite(m) || m <= 0) return null;
    return m;
  }

  get mayoreo5(): number | null {
    const base = this.menudeoNum ?? this.sugeridoMin;
    if (!base || this.pct.mayoreo5 == null) return null;
    return noBajoCompra(precioConDescuentoEntero(base, this.pct.mayoreo5), this.compraNum);
  }

  get mayoreo10(): number | null {
    const base = this.menudeoNum ?? this.sugeridoMin;
    if (!base || this.pct.mayoreo10 == null) return null;
    return noBajoCompra(precioConDescuentoEntero(base, this.pct.mayoreo10), this.compraNum);
  }

  get unidad(): string {
    return this.modo === 'LITROS' ? '/ L' : '/ pza';
  }

  get pistaMenudeo(): string {
    if (this.sugeridoMin <= 0) return 'opcional';
    return `mín $${this.sugeridoMin} – máx $${this.sugeridoMax}`;
  }

  get filasVolumen(): FilaVolumen[] {
    if (this.modo !== 'LITROS' || this.compraNum <= 0) return [];
    const minL = this.sugeridoMin;
    const maxL = this.sugeridoMax;
    const menL = this.menudeoNum;
    return VOLUMENES_ML.map((ml) => ({
      ml,
      etiqueta: this.etiquetaMl(ml),
      min: this.precioPorMl(minL, ml),
      max: this.precioPorMl(maxL, ml),
      menudeo: menL != null ? this.precioPorMl(menL, ml) : null,
      destacado: VOLUMENES_DESTACADOS.has(ml),
    }));
  }

  setModo(m: ModoVenta): void {
    this.modo = m;
    this.programarDraft();
  }

  limpiar(): void {
    this.nombre = '';
    this.compra = null;
    this.menudeo = null;
    this.modo = 'LITROS';
    this.drafts.clear(CalcularPreciosComponent.DRAFT);
  }

  private programarDraft(): void {
    if (this.draftTimer) clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.guardarDraftAhora(), 200);
  }

  private guardarDraftAhora(): void {
    if (this.draftTimer) {
      clearTimeout(this.draftTimer);
      this.draftTimer = null;
    }
    const draft: DraftCalcular = {
      nombre: this.nombre,
      compra: this.compraNum > 0 ? this.compraNum : null,
      modo: this.modo,
      menudeo: this.menudeoNum,
    };
    const vacio =
      !draft.nombre.trim() && draft.compra == null && draft.menudeo == null && draft.modo === 'LITROS';
    if (vacio) {
      this.drafts.clear(CalcularPreciosComponent.DRAFT);
      return;
    }
    this.drafts.save(CalcularPreciosComponent.DRAFT, draft);
  }

  private restaurarDraft(): void {
    const draft = this.drafts.load<DraftCalcular>(CalcularPreciosComponent.DRAFT);
    if (!draft) return;
    this.nombre = draft.nombre || '';
    this.compra = draft.compra != null && Number(draft.compra) > 0 ? Number(draft.compra) : null;
    this.modo = draft.modo === 'PIEZA' ? 'PIEZA' : 'LITROS';
    this.menudeo =
      draft.menudeo != null && Number(draft.menudeo) > 0 ? Number(draft.menudeo) : null;
  }

  private precioPorMl(precioLitro: number, ml: number): number {
    const crudo = precioLitro * (ml / 1000);
    // Solo pesos cerrados o .50 (nunca .30, .20, etc.).
    return this.redondearMedioPeso(crudo);
  }

  /** Redondea al múltiplo de $0.50 más cercano; si hay monto y cae en 0 → $0.50. */
  private redondearMedioPeso(n: number): number {
    if (!Number.isFinite(n) || n <= 0) return 0;
    const r = Math.round(n * 2) / 2;
    return r <= 0 ? 0.5 : r;
  }

  private etiquetaMl(ml: number): string {
    if (ml >= 1000) {
      const L = ml / 1000;
      return Number.isInteger(L) ? `${L} L` : `${L} L`;
    }
    return `${ml} ml`;
  }
}
