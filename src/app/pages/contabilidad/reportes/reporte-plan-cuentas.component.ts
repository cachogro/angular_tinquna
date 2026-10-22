// src/app/pages/contabilidad/reportes/reporte-plan-cuentas.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import {
  Caja,
  MonedaCuenta,
  NOMBRES_NIVEL_PLAN_CUENTAS,
} from '../../configurations/parametricas/models/parametricas.models';
import { PlanCuentaPipe } from '../../../shared/pipes/plan-cuenta.pipe';
import { ParametricasService } from '../../configurations/services/parametricas.service';
import {
  DetallePlanCuentas,
  FilaPlanCuentas,
  FiltroReportePlanCuentas,
  GrupoPlanCuentas,
  ResumenCuentasPlan,
} from '../models/reporte-plan-cuentas.models';
import { ReportePlanCuentasService } from '../services/reporte-plan-cuentas.service';
import { RangoFechasComponent } from '../../../shared/components/rango-fechas/rango-fechas.component';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
@Component({
  selector: 'app-reporte-plan-cuentas',
  standalone: true,
  imports: [
    RangoFechasComponent,
    PlanCuentaPipe,
    CommonModule,
    FormsModule,
    MatCardModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './reporte-plan-cuentas.component.html',
  styleUrl: './reporte-plan-cuentas.component.scss',
})
export class ReportePlanCuentasComponent implements OnInit {
  private readonly reporteService = inject(ReportePlanCuentasService);
  private readonly parametricasService = inject(ParametricasService);

  readonly columnasResumen = [
    'destino',
    'movimientos',
    'ingreso',
    'egreso',
    'neto',
    'acciones',
  ];
  readonly columnasDetalle = [
    'fecha',
    'cuenta',
    'planCuentas',
    'concepto',
    'contraparte',
    'facturaRecibo',
    'formaPago',
    'ingreso',
    'egreso',
  ];

  readonly columnasKardex = [
    'titular',
    'kardex',
    'lineas',
    'cargos',
    'abonos',
    'neto',
    'saldo',
  ];

  readonly nombresNivel = NOMBRES_NIVEL_PLAN_CUENTAS;
  readonly niveles = [1, 2, 3, 4, 5];
  /** Profundidad del árbol: 5 = hasta las subcuentas. */
  readonly nivelMaximo = signal(5);

  readonly cajas = signal<Caja[]>([]);
  readonly cajasActivas = computed(() =>
    this.cajas().filter((c) => c.activo !== false),
  );

  readonly monedaSel = signal<MonedaCuenta>('BS');
  /** null = todas las cajas (no se envía idCaja). */
  readonly cajaSelId = signal<number | null>(null);
  readonly fechaDesdeControl = new FormControl<Date | null>(
    new Date(ahoraServidor().getFullYear(), 0, 1),
  );
  readonly fechaHastaControl = new FormControl<Date | null>(ahoraServidor());

  readonly cargando = signal(false);
  readonly cargandoDetalle = signal(false);
  readonly error = signal<string | null>(null);
  readonly resumen = signal<ResumenCuentasPlan | null>(null);
  readonly detalle = signal<DetallePlanCuentas | null>(null);
  readonly destinoDetalleId = signal<number | null>(null);

  /** Árbol: subtotales de los grupos y las subcuentas, por código, hasta el
   *  nivel elegido. "SIN PLAN DE CUENTAS" (sin código) va al final. */
  readonly filas = computed<(FilaPlanCuentas | GrupoPlanCuentas)[]>(() => {
    const r = this.resumen();
    if (!r) return [];
    const max = this.nivelMaximo();
    return [...(r.grupos ?? []), ...r.planCuentas]
      .filter((f) => f.nivel === null || f.nivel <= max)
      .sort((a, b) => (a.codigo ?? '~').localeCompare(b.codigo ?? '~'));
  });

  ngOnInit(): void {
    this.parametricasService.obtenerCajas().subscribe({
      next: (cajas) => this.cajas.set(cajas),
      // El selector de caja es opcional: sin cajas el reporte suma todas.
      error: () => this.cajas.set([]),
    });
    this.generar();
  }

  /** Filtro vigente; el detalle se pide con el mismo. */
  private filtro(): FiltroReportePlanCuentas {
    return {
      moneda: this.monedaSel(),
      idCaja: this.cajaSelId() ?? undefined,
      fechaDesde: this.dateAIso(this.fechaDesdeControl.value) || undefined,
      fechaHasta: this.dateAIso(this.fechaHastaControl.value) || undefined,
    };
  }

  generar(): void {
    this.cargando.set(true);
    this.error.set(null);
    this.detalle.set(null);
    this.destinoDetalleId.set(null);
    this.reporteService.resumen(this.filtro()).subscribe({
      next: (r) => {
        this.resumen.set(r);
        this.cargando.set(false);
      },
      error: (err) => {
        this.resumen.set(null);
        this.cargando.set(false);
        this.error.set(this.mensajeError(err));
      },
    });
  }

  verDetalle(fila: FilaPlanCuentas | GrupoPlanCuentas): void {
    if (fila.idPlanCuentas === null) return;
    this.error.set(null);
    this.cargandoDetalle.set(true);
    this.destinoDetalleId.set(fila.idPlanCuentas);
    this.reporteService.detalle(fila.idPlanCuentas, this.filtro()).subscribe({
      next: (d) => {
        this.detalle.set(d);
        this.cargandoDetalle.set(false);
      },
      error: (err) => {
        this.detalle.set(null);
        this.destinoDetalleId.set(null);
        this.cargandoDetalle.set(false);
        this.error.set(this.mensajeError(err));
      },
    });
  }

  cerrarDetalle(): void {
    this.detalle.set(null);
    this.destinoDetalleId.set(null);
  }

  /** El back devuelve `message` como arreglo cuando falla la validación. */
  private mensajeError(err: any): string {
    const m = err?.error?.message;
    if (Array.isArray(m)) return m.join(', ');
    return m ?? 'No se pudo generar el reporte';
  }

  /** El datepicker trabaja con Date; el back espera ISO (yyyy-mm-dd). */
  private dateAIso(d: Date | null): string {
    if (!d) return '';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  fechaFmt(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return d && m && a ? `${d}/${m}/${a}` : iso;
  }
}
