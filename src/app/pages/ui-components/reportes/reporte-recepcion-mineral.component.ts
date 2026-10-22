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
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subscription, debounceTime, merge } from 'rxjs';
import {
  CodificacionCatalogo,
  ESTADOS_OPERACION,
  FiltrosRegistroMineral,
  OrdenDireccion,
  ResumenReporteRecepcion,
} from '../models/registro-mineral.models';
import { RegistroMineralService } from '../services/registro-mineral.service';
import { descargarBlob } from 'src/app/shared/utils/descarga-archivo.util';
import { formatFechaIso } from '../../contabilidad/components/personal-interno.util';
import { MESES } from './meses';
import { RangoFechasComponent } from '../../../shared/components/rango-fechas/rango-fechas.component';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
interface OpcionOrden {
  value: string;
  label: string;
}

/** Mes completo (por defecto el actual) o un rango libre de fechas. */
type ModoPeriodo = 'mes' | 'fechas';

/** Desde esta cantidad se avisa que el PDF será pesado (el Excel aguanta más). */
const LIMITE_AVISO_PDF = 2000;

/**
 * Pantalla de reporte: el usuario elige período y filtros, ve el resumen de
 * todo el rango y descarga PDF/Excel. El detalle fila por fila va en el
 * archivo; para revisar registros en pantalla está la bandeja de Recepción.
 */
@Component({
  selector: 'app-reporte-recepcion-mineral',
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
    MatTooltipModule,
  ],
  templateUrl: './reporte-recepcion-mineral.component.html',
  styleUrl: './reporte-recepcion-mineral.component.scss',
})
export class ReporteRecepcionMineralComponent implements OnInit {
  private readonly registroMineralService = inject(RegistroMineralService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly estados = ESTADOS_OPERACION;
  readonly codificaciones = signal<CodificacionCatalogo[]>([]);
  readonly meses = MESES;
  readonly limiteAvisoPdf = LIMITE_AVISO_PDF;
  readonly opcionesOrden: OpcionOrden[] = [
    { value: 'id', label: 'ID' },
    { value: 'codigoOperacion', label: 'Código de operación' },
    { value: 'fechaRecepcion', label: 'Fecha de recepción' },
    { value: 'numeroDocumento', label: 'N° de documento' },
    { value: 'estado', label: 'Estado' },
  ];

  readonly resumen = signal<ResumenReporteRecepcion | null>(null);
  readonly cargandoResumen = signal(false);
  readonly exportando = signal(false);
  readonly exportandoPdf = signal(false);
  /** Formato del reporte completo que se está generando (null = ninguno). */
  readonly exportandoCompleto = signal<'excel' | 'pdf' | null>(null);
  /** Motivo por el que el período todavía no se puede consultar. */
  readonly periodoIncompleto = signal<string | null>(null);

  /** No se permiten fechas futuras en los filtros. */
  readonly hoy = ahoraServidor();

  readonly searchControl = new FormControl('');
  readonly estadoControl = new FormControl<number | null>(null);
  readonly codificacionControl = new FormControl<string | null>(null);

  /** El período es obligatorio y arranca en el mes actual, para no
   *  descargar sin querer todo el histórico. */
  readonly periodoModoControl = new FormControl<ModoPeriodo>('mes', {
    nonNullable: true,
  });
  readonly fechaDesdeControl = new FormControl<Date | null>(null);
  readonly fechaHastaControl = new FormControl<Date | null>(null);
  readonly anioControl = new FormControl<number | null>(this.hoy.getFullYear());
  readonly mesControl = new FormControl<number | null>(this.hoy.getMonth() + 1);

  readonly orderByControl = new FormControl<string>('id');
  readonly orderDirectionControl = new FormControl<OrdenDireccion>('ASC');

  private resumenSub?: Subscription;

  ngOnInit(): void {
    this.periodoModoControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((modo) => {
        // Mes y rango son excluyentes para el backend: al cambiar de modo se
        // limpia el rango y el mes vuelve a la gestión y mes actuales si
        // quedó vacío.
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

    // El orden solo afecta al archivo, no al resumen.
    merge(
      this.searchControl.valueChanges,
      this.estadoControl.valueChanges,
      this.codificacionControl.valueChanges,
      this.periodoModoControl.valueChanges,
      this.fechaDesdeControl.valueChanges,
      this.fechaHastaControl.valueChanges,
      this.anioControl.valueChanges,
      this.mesControl.valueChanges,
    )
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cargarResumen());

    this.registroMineralService
      .getAllCodificaciones()
      .subscribe((data) => this.codificaciones.set(data));

    this.cargarResumen();
  }

  private fechaFiltro(fecha: Date | null): string | undefined {
    return fecha ? formatFechaIso(fecha) : undefined;
  }

  /** Devuelve qué falta para que el período sea válido, o null si está completo. */
  private validarPeriodo(): string | null {
    const modo = this.periodoModoControl.value;
    if (modo === 'fechas')
      return this.fechaDesdeControl.value || this.fechaHastaControl.value
        ? null
        : 'Indica al menos una fecha del rango';
    if (!this.anioControl.value) return 'Indica la gestión';
    if (!this.mesControl.value) return 'Elige el mes';
    return null;
  }

  private filtrosActuales(): FiltrosRegistroMineral {
    const filtros: FiltrosRegistroMineral = {
      page: 1,
      limit: 10,
      busqueda: this.searchControl.value || undefined,
      idCodificacion: this.codificacionControl.value ?? undefined,
      idEstado: this.estadoControl.value ?? undefined,
      orderBy:
        (this.orderByControl.value as FiltrosRegistroMineral['orderBy']) ??
        undefined,
      orderDirection: this.orderDirectionControl.value ?? undefined,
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
    this.resumenSub = this.registroMineralService
      .resumenReporte(this.filtrosActuales())
      .subscribe({
        next: (res) => {
          this.resumen.set(res);
          this.cargandoResumen.set(false);
        },
        error: () => {
          this.resumen.set(null);
          this.cargandoResumen.set(false);
          this.snackBar.open('No se pudo calcular el resumen', 'Cerrar', {
            duration: 4000,
          });
        },
      });
  }

  /** Solo se descarga con período válido, resumen al día y al menos un registro. */
  puedeDescargar(): boolean {
    return (
      !this.periodoIncompleto() &&
      !this.cargandoResumen() &&
      (this.resumen()?.cantidad ?? 0) > 0
    );
  }

  toggleOrden(): void {
    this.orderDirectionControl.setValue(
      this.orderDirectionControl.value === 'ASC' ? 'DESC' : 'ASC',
    );
  }

  limpiarFiltros(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.estadoControl.setValue(null, { emitEvent: false });
    this.codificacionControl.setValue(null, { emitEvent: false });
    this.periodoModoControl.setValue('mes', { emitEvent: false });
    this.fechaDesdeControl.setValue(null, { emitEvent: false });
    this.fechaHastaControl.setValue(null, { emitEvent: false });
    this.anioControl.setValue(this.hoy.getFullYear(), { emitEvent: false });
    this.mesControl.setValue(this.hoy.getMonth() + 1, { emitEvent: false });
    this.orderByControl.setValue('id', { emitEvent: false });
    this.orderDirectionControl.setValue('ASC', { emitEvent: false });
    this.cargarResumen();
  }

  exportarExcel(): void {
    if (!this.puedeDescargar()) return;
    this.exportando.set(true);
    this.registroMineralService
      .exportarExcel(this.filtrosActuales())
      .subscribe({
        next: (blob) => {
          this.exportando.set(false);
          descargarBlob(
            blob,
            `recepcion-mineral-${formatFechaIso(ahoraServidor())}.xlsx`,
          );
        },
        error: () => {
          this.exportando.set(false);
          this.snackBar.open('No se pudo generar el Excel', 'Cerrar', {
            duration: 4000,
          });
        },
      });
  }

  /** Reporte completo (todos los datos de la recepción), en Excel o PDF. */
  exportarCompleto(formato: 'excel' | 'pdf'): void {
    if (!this.puedeDescargar()) return;
    this.exportandoCompleto.set(formato);
    const descarga =
      formato === 'excel'
        ? this.registroMineralService.exportarReporteCompletoExcel(
            this.filtrosActuales(),
          )
        : this.registroMineralService.exportarReporteCompletoPdf(
            this.filtrosActuales(),
          );
    descarga.subscribe({
      next: (blob) => {
        this.exportandoCompleto.set(null);
        descargarBlob(
          blob,
          `recepcion-mineral-completo-${formatFechaIso(ahoraServidor())}.${
            formato === 'excel' ? 'xlsx' : 'pdf'
          }`,
        );
      },
      error: () => {
        this.exportandoCompleto.set(null);
        this.snackBar.open(
          `No se pudo generar el ${formato === 'excel' ? 'Excel' : 'PDF'} completo`,
          'Cerrar',
          { duration: 4000 },
        );
      },
    });
  }

  exportarPdf(): void {
    if (!this.puedeDescargar()) return;
    this.exportandoPdf.set(true);
    this.registroMineralService
      .exportarReportePdf(this.filtrosActuales())
      .subscribe({
        next: (blob) => {
          this.exportandoPdf.set(false);
          descargarBlob(
            blob,
            `recepcion-mineral-${formatFechaIso(ahoraServidor())}.pdf`,
          );
        },
        error: () => {
          this.exportandoPdf.set(false);
          this.snackBar.open('No se pudo generar el PDF', 'Cerrar', {
            duration: 4000,
          });
        },
      });
  }
}
