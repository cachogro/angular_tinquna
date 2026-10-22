// src/app/pages/contabilidad/boletas-pago/planilla-firmas-dialog/planilla-firmas-dialog.component.ts
// Planilla de sueldos para FIRMAS: todo el personal activo del mes con su
// salario establecido (no depende de boletas emitidas). Se imprime antes de
// pagar (ej. el 1 de octubre la de septiembre) y cada uno firma al recoger
// su pago y su boleta. Filtro opcional por tipo de contrato.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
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
import { FilaPlanillaFirmas, PlanillaFirmas, TipoContrato } from '../../models/planilla.models';
import { PlanillaService } from '../../services/planilla.service';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

@Component({
  selector: 'app-planilla-firmas-dialog',
  standalone: true,
  imports: [
    EnteroInputDirective,
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './planilla-firmas-dialog.component.html',
  styleUrl: './planilla-firmas-dialog.component.scss',
})
export class PlanillaFirmasDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<PlanillaFirmasDialogComponent>);
  private readonly planillaService = inject(PlanillaService);
  private readonly snackBar = inject(MatSnackBar);

  readonly puedeDescargar = tienePermiso(PERMISO.DESCARGAR_EXCEL_CONTABILIDAD);
  readonly meses = MESES;

  // Por defecto el mes anterior: se paga hasta el 10 del mes siguiente.
  private readonly anterior = new Date(ahoraServidor().getFullYear(), ahoraServidor().getMonth() - 1, 1);
  gestion = this.anterior.getFullYear();
  mes = this.anterior.getMonth() + 1;
  /** null = todo el personal. */
  idTipoContrato: number | null = null;

  readonly tiposContrato = signal<TipoContrato[]>([]);
  readonly cargando = signal(false);
  readonly descargando = signal(false);
  readonly planilla = signal<PlanillaFirmas | null>(null);

  /** Datos que faltan para la planilla oficial (nacionalidad, sexo, configuración). */
  readonly incompletos = computed(() => (this.planilla()?.filas ?? []).filter((f) => this.faltantes(f).length));

  ngOnInit(): void {
    this.planillaService.configuracion().subscribe({
      next: (c) => this.tiposContrato.set(c.tiposContrato.filter((t) => t.activo !== false)),
      error: () => this.tiposContrato.set([]),
    });
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.planillaService.planillaFirmas(this.gestion, this.mes, this.idTipoContrato).subscribe({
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

  faltantes(f: FilaPlanillaFirmas): string[] {
    const faltan: string[] = [];
    if (!f.configurado) faltan.push('configuración de sueldo (sin AFP)');
    if (!f.nacionalidad) faltan.push('nacionalidad');
    if (!f.sexo) faltan.push('sexo');
    if (!f.fechaNacimiento) faltan.push('fecha de nacimiento');
    return faltan;
  }

  descargar(formato: FormatoReporte): void {
    if (this.descargando()) return;
    this.descargando.set(true);
    this.planillaService.planillaFirmasArchivo(this.gestion, this.mes, formato, this.idTipoContrato).subscribe({
      next: (blob) => {
        this.descargando.set(false);
        const nombre = `planilla-firmas-${this.gestion}-${String(this.mes).padStart(2, '0')}.${extensionReporte(formato)}`;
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
