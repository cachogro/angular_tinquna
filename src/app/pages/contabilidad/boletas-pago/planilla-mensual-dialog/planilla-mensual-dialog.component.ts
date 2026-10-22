// src/app/pages/contabilidad/boletas-pago/planilla-mensual-dialog/planilla-mensual-dialog.component.ts
// Planilla mensual de sueldos: boletas PAGADAS con fecha de pago en el mes,
// una columna por cada descuento y aporte usado, totales, lo que hay que
// pagar a cada entidad (Gestora, CNS...) y el costo para la empresa. Se
// descarga en Excel o PDF (permiso de descarga de contabilidad).
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import {
  FormatoReporte,
  abrirBlobEnPestana,
  descargarBlob,
  extensionReporte,
  mensajeErrorBlob,
} from 'src/app/shared/utils/descarga-archivo.util';
import { ETIQUETA_TIPO_BOLETA, PlanillaMensual, TipoBoletaPago } from '../../models/planilla.models';
import { PlanillaService } from '../../services/planilla.service';
import { fechaFmt } from '../../components/personal-interno.util';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

@Component({
  selector: 'app-planilla-mensual-dialog',
  standalone: true,
  imports: [
    EnteroInputDirective,
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './planilla-mensual-dialog.component.html',
  styleUrl: './planilla-mensual-dialog.component.scss',
})
export class PlanillaMensualDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<PlanillaMensualDialogComponent>);
  private readonly planillaService = inject(PlanillaService);
  private readonly snackBar = inject(MatSnackBar);

  readonly puedeDescargar = tienePermiso(PERMISO.DESCARGAR_EXCEL_CONTABILIDAD);
  readonly meses = MESES;
  readonly tiposDisponibles: TipoBoletaPago[] = ['SUELDO', 'RETROACTIVO', 'AGUINALDO', 'FINIQUITO'];
  readonly etiquetaTipo = ETIQUETA_TIPO_BOLETA;

  private readonly hoy = ahoraServidor();
  gestion = this.hoy.getFullYear();
  mes = this.hoy.getMonth() + 1;
  /** Por defecto las que cotizan: sueldo y retroactivo. */
  tipos: TipoBoletaPago[] = ['SUELDO', 'RETROACTIVO'];

  readonly cargando = signal(false);
  readonly descargando = signal(false);
  readonly planilla = signal<PlanillaMensual | null>(null);

  readonly laborales = computed(() => (this.planilla()?.columnas ?? []).filter((c) => c.tipo === 'DESCUENTO_LABORAL'));
  readonly patronales = computed(() => (this.planilla()?.columnas ?? []).filter((c) => c.tipo === 'APORTE_PATRONAL'));

  fechaFmt = fechaFmt;

  ngOnInit(): void {
    this.cargar();
  }

  alternarTipo(t: TipoBoletaPago, valor: boolean): void {
    this.tipos = valor ? [...this.tipos, t] : this.tipos.filter((x) => x !== t);
    this.cargar();
  }

  cargar(): void {
    if (!this.tipos.length) {
      this.planilla.set(null);
      return;
    }
    this.cargando.set(true);
    this.planillaService.planilla(this.gestion, this.mes, this.tipos).subscribe({
      next: (p) => {
        this.planilla.set(p);
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.planilla.set(null);
        const msg = err?.error?.message;
        this.snackBar.open((Array.isArray(msg) ? msg.join(', ') : msg) ?? 'No se pudo cargar la planilla', 'Cerrar', {
          duration: 5000,
        });
      },
    });
  }

  /** "APORTE DE VEJEZ 10%": sin el prefijo de la entidad, que ya va arriba. */
  tituloColumna(c: { codigo: string; nombre: string; porcentaje: number | null }): string {
    const corto = c.codigo === 'AFP'
      ? 'AFP'
      : c.nombre.split(' - ').pop()!.replace(/\s*\(.*\)\s*/g, ' ').trim();
    return `${corto}${c.porcentaje != null ? ` ${c.porcentaje}%` : ''}`;
  }

  descargar(formato: FormatoReporte): void {
    if (this.descargando()) return;
    this.descargando.set(true);
    this.planillaService.planillaArchivo(this.gestion, this.mes, formato, this.tipos).subscribe({
      next: (blob) => {
        this.descargando.set(false);
        const nombre = `planilla-sueldos-${this.gestion}-${String(this.mes).padStart(2, '0')}.${extensionReporte(formato)}`;
        if (formato === 'PDF' && abrirBlobEnPestana(blob)) return;
        descargarBlob(blob, nombre);
      },
      error: async (err) => {
        this.descargando.set(false);
        this.snackBar.open((await mensajeErrorBlob(err)) ?? 'No se pudo generar el archivo', 'Cerrar', {
          duration: 5000,
        });
      },
    });
  }

  cerrar(): void {
    this.dialogRef.close();
  }
}
