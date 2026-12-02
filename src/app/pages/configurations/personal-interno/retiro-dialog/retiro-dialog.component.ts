// src/app/pages/configurations/personal-interno/retiro-dialog/retiro-dialog.component.ts
// Registrar (o anular) el retiro de una persona del personal interno:
// último día trabajado y motivo. Admite fecha pasada, para cuando la baja se
// acuerda días después. La persona sigue activa: su boleta de sueldo y la
// planilla para firmas cortan los días en esa fecha y después se le paga el
// finiquito.
import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { PlanillaService } from '../../../contabilidad/services/planilla.service';
import { fechaFmt, formatFechaIso } from '../../../contabilidad/components/personal-interno.util';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';
export interface RetiroDialogData {
  idPersona: string;
  nombre: string;
  fechaIngreso?: string | null;
  /** Retiro ya registrado (para verlo o anularlo). */
  fechaFinLabores?: string | null;
  motivoRetiro?: string | null;
  observacionRetiro?: string | null;
}

/** Motivos sugeridos (el back admite cualquier texto). */
const MOTIVOS = [
  'RENUNCIA',
  'DESPIDO',
  'CONCLUSIÓN DE CONTRATO',
  'ABANDONO DE TRABAJO',
  'JUBILACIÓN',
  'FALLECIMIENTO',
  'OTRO',
];

@Component({
  selector: 'app-retiro-dialog',
  standalone: true,
  imports: [
    MayusculasDirective,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDatepickerModule,
    MatButtonModule,
    MatIconModule,
    FechaInputDirective,
  ],
  templateUrl: './retiro-dialog.component.html',
  styleUrl: './retiro-dialog.component.scss',
})
export class RetiroDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<RetiroDialogComponent>);
  readonly data = inject<RetiroDialogData>(MAT_DIALOG_DATA);
  private readonly planillaService = inject(PlanillaService);
  private readonly snackBar = inject(MatSnackBar);

  readonly motivos = MOTIVOS;
  readonly guardando = signal(false);
  /** Avisos del back (boleta pagada que cubre días posteriores al retiro). */
  readonly avisos = signal<string[]>([]);
  readonly yaRetirado = !!this.data.fechaFinLabores;
  readonly minFecha = this.data.fechaIngreso ? new Date(`${this.data.fechaIngreso.slice(0, 10)}T00:00:00`) : null;

  readonly form = new FormGroup({
    fechaRetiro: new FormControl<Date | null>(
      this.data.fechaFinLabores ? new Date(`${this.data.fechaFinLabores.slice(0, 10)}T00:00:00`) : ahoraServidor(),
      [Validators.required],
    ),
    motivoRetiro: new FormControl(this.data.motivoRetiro ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    observacion: new FormControl(this.data.observacionRetiro ?? '', {
      nonNullable: true,
      validators: [Validators.maxLength(255)],
    }),
  });

  fechaFmt = fechaFmt;

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.guardando.set(true);
    this.planillaService
      .registrarRetiro(this.data.idPersona, {
        fechaRetiro: formatFechaIso(v.fechaRetiro!),
        motivoRetiro: v.motivoRetiro,
        observacion: v.observacion.trim() || undefined,
      })
      .subscribe({
        next: (res) => {
          this.guardando.set(false);
          if (res.avisos?.length) {
            // Se registró, pero hay algo que revisar: se muestra antes de cerrar.
            this.avisos.set(res.avisos);
            return;
          }
          this.snackBar.open('Retiro registrado', 'Cerrar', { duration: 3000 });
          this.dialogRef.close(true);
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(this.mensaje(err, 'No se pudo registrar el retiro'), 'Cerrar', { duration: 6000 });
        },
      });
  }

  anular(): void {
    this.guardando.set(true);
    this.planillaService.anularRetiro(this.data.idPersona).subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open('Retiro anulado: vuelve a figurar como personal en funciones', 'Cerrar', { duration: 4000 });
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(this.mensaje(err, 'No se pudo anular el retiro'), 'Cerrar', { duration: 6000 });
      },
    });
  }

  cerrar(): void {
    // Con avisos mostrados el retiro ya quedó registrado: se recarga el listado.
    this.dialogRef.close(this.avisos().length > 0);
  }

  private mensaje(err: any, porDefecto: string): string {
    const msg = err?.error?.message;
    return (Array.isArray(msg) ? msg.join(', ') : msg) ?? porDefecto;
  }
}
