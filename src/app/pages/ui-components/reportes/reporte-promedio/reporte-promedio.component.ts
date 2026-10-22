// src/app/pages/ui-components/reportes/reporte-promedio/reporte-promedio.component.ts
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subscription, debounceTime, merge } from 'rxjs';

import { formatFechaIso } from 'src/app/pages/contabilidad/components/personal-interno.util';
import {
  descargarBlob,
  mensajeErrorBlob,
} from 'src/app/shared/utils/descarga-archivo.util';
import { RangoFechasComponent } from 'src/app/shared/components/rango-fechas/rango-fechas.component';
import {
  CodificacionLote,
  ESTADOS_REPORTE_PROMEDIO,
  EstadoVentaReportePromedio,
  FiltroReportePromedio,
  ResumenReportePromedio,
} from '../../models/promedio-mineral.models';
import { CodificacionCatalogo } from '../../models/registro-mineral.models';
import { PromedioMineralService } from '../../services/promedio-mineral.service';
import { RegistroMineralService } from '../../services/registro-mineral.service';
import { MESES } from '../meses';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';

/** Mes completo (por defecto el actual) o un rango libre de fechas. */
type ModoPeriodo = 'mes' | 'fechas';

/**
 * Pantalla "Reportes › Promedios": período → filtros → resumen de los lotes
 * del período → descarga del Excel que arma el backend (lotes con su estado
 * de venta, codificación de lote y de valorización). No lista filas.
 */
@Component({
  selector: 'app-reporte-promedio',
  standalone: true,
  imports: [
    EnteroInputDirective,
    RangoFechasComponent,
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDatepickerModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './reporte-promedio.component.html',
  styleUrl: './reporte-promedio.component.scss',
})
export class ReportePromedioComponent implements OnInit {
  private readonly promedioService = inject(PromedioMineralService);
  private readonly registroMineralService = inject(RegistroMineralService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly estados = ESTADOS_REPORTE_PROMEDIO;
  readonly meses = MESES;
  readonly codificacionesLote = signal<CodificacionLote[]>([]);
  readonly codificaciones = signal<CodificacionCatalogo[]>([]);
  readonly generando = signal(false);
  readonly resumen = signal<ResumenReportePromedio | null>(null);
  readonly cargandoResumen = signal(false);
  /** Motivo por el que el período todavía no se puede consultar. */
  readonly periodoIncompleto = signal<string | null>(null);

  /** No se permiten fechas futuras en los filtros. */
  readonly hoy = ahoraServidor();

  readonly periodoModoControl = new FormControl<ModoPeriodo>('mes', {
    nonNullable: true,
  });
  readonly anioControl = new FormControl<number | null>(this.hoy.getFullYear());
  readonly mesControl = new FormControl<number | null>(this.hoy.getMonth() + 1);
  readonly fechaDesdeControl = new FormControl<Date | null>(null);
  readonly fechaHastaControl = new FormControl<Date | null>(null);
  readonly estadoControl = new FormControl<EstadoVentaReportePromedio>('todos', {
    nonNullable: true,
  });
  readonly codificacionLoteControl = new FormControl<string | null>(null);
  readonly codificacionControl = new FormControl<string | null>(null);

  private resumenSub?: Subscription;

  ngOnInit(): void {
    this.promedioService
      .codificacionesLote()
      .subscribe((data) => this.codificacionesLote.set(data));
    this.registroMineralService
      .getAllCodificaciones()
      .subscribe((data) => this.codificaciones.set(data));

    // Mes y rango son excluyentes: al cambiar de modo se limpia el rango y el
    // mes vuelve a la gestión y mes actuales si quedó vacío.
    this.periodoModoControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((modo) => {
        this.fechaDesdeControl.setValue(null, { emitEvent: false });
        this.fechaHastaControl.setValue(null, { emitEvent: false });
        if (modo === 'mes') {
          if (!this.anioControl.value)
            this.anioControl.setValue(this.hoy.getFullYear(), {
              emitEvent: false,
            });
          if (!this.mesControl.value)
            this.mesControl.setValue(this.hoy.getMonth() + 1, {
              emitEvent: false,
            });
        }
      });

    merge(
      this.periodoModoControl.valueChanges,
      this.anioControl.valueChanges,
      this.mesControl.valueChanges,
      this.fechaDesdeControl.valueChanges,
      this.fechaHastaControl.valueChanges,
      this.estadoControl.valueChanges,
      this.codificacionLoteControl.valueChanges,
      this.codificacionControl.valueChanges,
    )
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cargarResumen());

    this.cargarResumen();
  }

  /** Devuelve qué falta para que el período sea válido, o null si está completo. */
  private validarPeriodo(): string | null {
    if (this.periodoModoControl.value === 'fechas')
      return this.fechaDesdeControl.value || this.fechaHastaControl.value
        ? null
        : 'Indica al menos una fecha del rango';
    if (!this.anioControl.value) return 'Indica la gestión';
    if (!this.mesControl.value) return 'Elige el mes';
    return null;
  }

  cargarResumen(): void {
    this.resumenSub?.unsubscribe();
    const falta = this.validarPeriodo();
    this.periodoIncompleto.set(falta);
    if (falta) {
      this.resumen.set(null);
      this.cargandoResumen.set(false);
      return;
    }

    this.cargandoResumen.set(true);
    this.resumenSub = this.promedioService
      .resumenReporte(this.construirFiltros())
      .subscribe({
        next: (res) => {
          this.resumen.set(res);
          this.cargandoResumen.set(false);
        },
        error: async (err) => {
          this.resumen.set(null);
          this.cargandoResumen.set(false);
          this.avisar(
            err?.error?.message ?? 'No se pudo calcular el resumen',
          );
        },
      });
  }

  /** Solo se descarga con período válido, resumen al día y al menos un lote. */
  puedeDescargar(): boolean {
    return (
      !this.periodoIncompleto() &&
      !this.cargandoResumen() &&
      (this.resumen()?.cantidad ?? 0) > 0
    );
  }

  limpiarFiltros(): void {
    this.periodoModoControl.setValue('mes', { emitEvent: false });
    this.anioControl.setValue(this.hoy.getFullYear(), { emitEvent: false });
    this.mesControl.setValue(this.hoy.getMonth() + 1, { emitEvent: false });
    this.fechaDesdeControl.setValue(null, { emitEvent: false });
    this.fechaHastaControl.setValue(null, { emitEvent: false });
    this.estadoControl.setValue('todos', { emitEvent: false });
    this.codificacionLoteControl.setValue(null, { emitEvent: false });
    this.codificacionControl.setValue(null, { emitEvent: false });
    this.cargarResumen();
  }

  generarExcel(): void {
    if (!this.puedeDescargar()) return;
    this.generando.set(true);
    this.promedioService.descargarReporteExcel(this.construirFiltros()).subscribe({
      next: (res) => {
        this.generando.set(false);
        if (!res.body) {
          this.avisar('El servidor no devolvió el archivo');
          return;
        }
        descargarBlob(res.body, this.nombreArchivo(res.headers.get('content-disposition')));
        this.snackBar.open('Reporte generado', 'Cerrar', { duration: 2500 });
      },
      error: async (err) => {
        this.generando.set(false);
        this.avisar(
          (await mensajeErrorBlob(err)) ??
            'No se pudo generar el reporte. Revisa los filtros.',
        );
      },
    });
  }

  /** El back resuelve el mes con periodo=mensual + cualquier fecha del mes. */
  private construirFiltros(): FiltroReportePromedio {
    const filtros: FiltroReportePromedio = { estado: this.estadoControl.value };

    if (this.periodoModoControl.value === 'mes') {
      const mes = String(this.mesControl.value).padStart(2, '0');
      filtros.periodo = 'mensual';
      filtros.fecha = `${this.anioControl.value}-${mes}-01`;
    } else {
      filtros.periodo = 'rango';
      filtros.fechaDesde = this.fechaFiltro(this.fechaDesdeControl.value);
      filtros.fechaHasta = this.fechaFiltro(this.fechaHastaControl.value);
    }

    if (this.codificacionLoteControl.value) {
      filtros.idCodificacionLote = this.codificacionLoteControl.value;
    }
    if (this.codificacionControl.value) {
      filtros.idCodificacion = Number(this.codificacionControl.value);
    }
    return filtros;
  }

  private fechaFiltro(fecha: Date | null): string | undefined {
    return fecha ? formatFechaIso(fecha) : undefined;
  }

  /** Nombre que manda el back en Content-Disposition; si no llega (p. ej. el
   *  header no está expuesto por CORS), uno armado con los filtros. */
  private nombreArchivo(disposition: string | null): string {
    const match = disposition?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
    if (match?.[1]) return decodeURIComponent(match[1]);
    return `reporte-promedios-${this.estadoControl.value}-${formatFechaIso(ahoraServidor())}.xlsx`;
  }

  private avisar(mensaje: string): void {
    this.snackBar.open(mensaje, 'Cerrar', { duration: 4000 });
  }
}
