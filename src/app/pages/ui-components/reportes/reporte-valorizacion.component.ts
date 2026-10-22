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

import { CodificacionCatalogo } from '../models/registro-mineral.models';
import {
  EntregadoReporteValorizacion,
  EstadoReporteValorizacion,
  FiltroReporteValorizacion,
  ResumenReporteValorizacion,
} from '../models/valorizacion-mineral.models';
import { RegistroMineralService } from '../services/registro-mineral.service';
import { ValorizacionMineralService } from '../services/valorizacion-mineral.service';
import { RangoFechasComponent } from '../../../shared/components/rango-fechas/rango-fechas.component';
import { descargarBlob } from 'src/app/shared/utils/descarga-archivo.util';
import { formatFechaIso } from '../../contabilidad/components/personal-interno.util';
import { MESES } from './meses';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
/** Mes completo (por defecto el actual) o un rango libre de fechas. */
type ModoPeriodo = 'mes' | 'fechas';

/**
 * Pantalla "Reportes Valorización": el usuario elige período y filtros, ve el
 * resumen de todo lo que entra en el reporte y descarga el Excel que arma el
 * backend. No lista filas en pantalla.
 */
@Component({
  selector: 'app-reporte-valorizacion',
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
  templateUrl: './reporte-valorizacion.component.html',
  styleUrl: './reporte-valorizacion.component.scss',
})
export class ReporteValorizacionComponent implements OnInit {
  private readonly valorizacionService = inject(ValorizacionMineralService);
  private readonly registroMineralService = inject(RegistroMineralService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly meses = MESES;
  readonly codificaciones = signal<CodificacionCatalogo[]>([]);
  readonly generando = signal(false);
  readonly generandoPdf = signal(false);
  readonly resumen = signal<ResumenReporteValorizacion | null>(null);
  readonly cargandoResumen = signal(false);
  /** Motivo por el que el período todavía no se puede consultar. */
  readonly periodoIncompleto = signal<string | null>(null);

  /** No se permiten fechas futuras en los filtros. */
  readonly hoy = ahoraServidor();

  readonly estadoControl = new FormControl<EstadoReporteValorizacion>('ambas', {
    nonNullable: true,
  });
  readonly entregadoControl = new FormControl<EntregadoReporteValorizacion>(
    'ambos',
    { nonNullable: true },
  );
  readonly codificacionControl = new FormControl<string | null>(null);

  /** Arranca en el mes y la gestión actuales. */
  readonly periodoModoControl = new FormControl<ModoPeriodo>('mes', {
    nonNullable: true,
  });
  readonly fechaDesdeControl = new FormControl<Date | null>(null);
  readonly fechaHastaControl = new FormControl<Date | null>(null);
  readonly anioControl = new FormControl<number | null>(
    this.hoy.getFullYear(),
  );
  readonly mesControl = new FormControl<number | null>(this.hoy.getMonth() + 1);

  private resumenSub?: Subscription;

  ngOnInit(): void {
    this.registroMineralService
      .getAllCodificaciones()
      .subscribe((data) => this.codificaciones.set(data));

    // Mes y rango son excluyentes para el backend: al cambiar de modo se
    // limpia el rango y el mes vuelve a la gestión y mes actuales si quedó
    // vacío.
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
      this.estadoControl.valueChanges,
      this.entregadoControl.valueChanges,
      this.codificacionControl.valueChanges,
      this.periodoModoControl.valueChanges,
      this.fechaDesdeControl.valueChanges,
      this.fechaHastaControl.valueChanges,
      this.anioControl.valueChanges,
      this.mesControl.valueChanges,
    )
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cargarResumen());

    this.cargarResumen();
  }

  limpiarFiltros(): void {
    this.estadoControl.setValue('ambas', { emitEvent: false });
    this.entregadoControl.setValue('ambos', { emitEvent: false });
    this.codificacionControl.setValue(null, { emitEvent: false });
    this.periodoModoControl.setValue('mes', { emitEvent: false });
    this.fechaDesdeControl.setValue(null, { emitEvent: false });
    this.fechaHastaControl.setValue(null, { emitEvent: false });
    this.anioControl.setValue(this.hoy.getFullYear(), { emitEvent: false });
    this.mesControl.setValue(this.hoy.getMonth() + 1, { emitEvent: false });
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
    this.resumenSub = this.valorizacionService
      .resumenReporte(this.construirFiltros())
      .subscribe({
        next: (res) => {
          this.resumen.set(res);
          this.cargandoResumen.set(false);
        },
        error: () => {
          this.resumen.set(null);
          this.cargandoResumen.set(false);
          this.avisar('No se pudo calcular el resumen');
        },
      });
  }

  /** Solo se descarga con período válido, resumen al día y al menos una valorización. */
  puedeDescargar(): boolean {
    return (
      !this.periodoIncompleto() &&
      !this.cargandoResumen() &&
      (this.resumen()?.cantidad ?? 0) > 0
    );
  }

  generarPdf(): void {
    if (!this.puedeDescargar()) return;

    this.generandoPdf.set(true);
    this.valorizacionService
      .descargarReportePdf(this.construirFiltros())
      .subscribe({
        next: (blob) => {
          this.generandoPdf.set(false);
          descargarBlob(
            blob,
            `reporte-valorizaciones-${formatFechaIso(ahoraServidor())}.pdf`,
          );
        },
        error: () => {
          this.generandoPdf.set(false);
          this.avisar('No se pudo generar el PDF. Revisa los filtros.');
        },
      });
  }

  generarExcel(): void {
    if (!this.puedeDescargar()) return;

    this.generando.set(true);
    this.valorizacionService
      .descargarReporteExcel(this.construirFiltros())
      .subscribe({
        next: (blob) => {
          this.generando.set(false);
          descargarBlob(
            blob,
            `reporte-valorizaciones-${formatFechaIso(ahoraServidor())}.xlsx`,
          );
          this.snackBar.open('Reporte generado', 'Cerrar', { duration: 2500 });
        },
        error: () => {
          this.generando.set(false);
          this.avisar('No se pudo generar el reporte. Revisa los filtros.');
        },
      });
  }

  private construirFiltros(): FiltroReporteValorizacion {
    const filtros: FiltroReporteValorizacion = {
      estado: this.estadoControl.value,
      entregado: this.entregadoControl.value,
      idCodificacion: this.codificacionControl.value
        ? Number(this.codificacionControl.value)
        : undefined,
    };

    if (this.periodoModoControl.value === 'mes') {
      filtros.anio = this.anioControl.value ?? undefined;
      filtros.mes = this.mesControl.value ?? undefined;
    } else {
      filtros.fechaDesde = this.fechaFiltro(this.fechaDesdeControl.value);
      filtros.fechaHasta = this.fechaFiltro(this.fechaHastaControl.value);
    }

    return filtros;
  }

  private fechaFiltro(fecha: Date | null): string | undefined {
    return fecha ? formatFechaIso(fecha) : undefined;
  }

  private avisar(mensaje: string): void {
    this.snackBar.open(mensaje, 'Cerrar', { duration: 3500 });
  }
}
