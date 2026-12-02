import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ParametricaDialogShellComponent } from 'src/app/pages/configurations/parametricas/shared/parametrica-dialog-shell.component';
import { formatFechaIso } from 'src/app/pages/contabilidad/components/personal-interno.util';
import { APP_CONFIG } from 'src/app/config';
import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';
import { fechaDeIso } from 'src/app/shared/utils/fecha-bolivia.util';
import {
  ActualizarDatosValorizacionRequest,
  ValorizacionMineral,
} from '../../models/valorizacion-mineral.models';
import { ValorizacionMineralService } from '../../services/valorizacion-mineral.service';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';

export interface CorregirDatosValorizacionDialogData {
  valorizacion: ValorizacionMineral;
}

/**
 * Corrige los datos de fondo de una valorización ya VALORIZADA (fecha de la
 * transacción y observaciones), sin tocar el cálculo. Etapa de migración:
 * el back solo lo acepta con VALORIZACION_PERMITIR_EDITAR_DATOS=true.
 * Devuelve la valorización actualizada al cerrar (undefined si se cancela).
 */
@Component({
  selector: 'app-corregir-datos-valorizacion-dialog',
  standalone: true,
  imports: [
    MayusculasDirective,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatDatepickerModule,
    FechaInputDirective,
    ParametricaDialogShellComponent,
  ],
  templateUrl: './corregir-datos-valorizacion-dialog.component.html',
  styleUrl: './corregir-datos-valorizacion-dialog.component.scss',
})
export class CorregirDatosValorizacionDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<CorregirDatosValorizacionDialogComponent>);
  private readonly data = inject<CorregirDatosValorizacionDialogData>(MAT_DIALOG_DATA);
  private readonly valorizacionService = inject(ValorizacionMineralService);
  private readonly snackBar = inject(MatSnackBar);

  readonly v = this.data.valorizacion;
  readonly hoy = ahoraServidor();
  /** La fecha de la transacción no puede ser anterior a la entrega del
   *  mineral, salvo en la migración (recepción cargada con otra fecha). */
  private readonly recepcion = parseFecha(this.v.recepcionMineral?.fechaRecepcion);
  readonly minima = APP_CONFIG.migracion.valorizarAntesDeRecepcion ? null : this.recepcion;

  /** Migración: la fecha elegida es anterior a la recepción (se avisa). */
  get antesDeRecepcion(): boolean {
    const fecha = this.form.controls.fechaValorizacion.value;
    return !!fecha && !!this.recepcion && fecha.getTime() < this.recepcion.getTime();
  }
  readonly lote = this.v.recepcionMineral?.codigoOperacion ?? '—';
  readonly fechaEntrega = fechaDeIso(this.v.recepcionMineral?.fechaRecepcion);
  guardando = false;

  private readonly fechaOriginal = this.v.fechaValorizacion?.slice(0, 10) ?? null;
  private readonly observacionesOriginal = this.v.observaciones ?? '';

  readonly form = new FormGroup({
    fechaValorizacion: new FormControl<Date | null>(parseFecha(this.v.fechaValorizacion), [
      Validators.required,
    ]),
    observaciones: new FormControl(this.observacionesOriginal, {
      nonNullable: true,
      validators: [Validators.maxLength(255)],
    }),
  });

  get f() {
    return this.form.controls;
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const valores = this.form.getRawValue();
    const request: ActualizarDatosValorizacionRequest = {};
    const fecha = valores.fechaValorizacion ? formatFechaIso(valores.fechaValorizacion) : null;
    if (fecha && fecha !== this.fechaOriginal) request.fechaValorizacion = fecha;
    if (valores.observaciones.trim() !== this.observacionesOriginal.trim()) {
      request.observaciones = valores.observaciones.trim();
    }
    if (!Object.keys(request).length) {
      this.dialogRef.close();
      return;
    }

    this.guardando = true;
    this.valorizacionService.actualizarDatos(this.v.id, request).subscribe({
      next: (actualizada) => {
        this.guardando = false;
        this.snackBar.open('Datos de la valorización corregidos', 'Cerrar', { duration: 3500 });
        this.dialogRef.close(actualizada);
      },
      error: (err) => {
        this.guardando = false;
        this.snackBar.open(
          err?.error?.message ?? 'No se pudieron corregir los datos de la valorización',
          'Cerrar',
          { duration: 6000 },
        );
      },
    });
  }
}

/** 'YYYY-MM-DD…' → Date local (sin corrimiento por huso horario). */
function parseFecha(valor?: string | null): Date | null {
  if (!valor) return null;
  const [anio, mes, dia] = valor.slice(0, 10).split('-').map(Number);
  return anio && mes && dia ? new Date(anio, mes - 1, dia) : null;
}
