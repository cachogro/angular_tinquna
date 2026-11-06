import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';
import { montoDosDecimales } from 'src/app/shared/utils/numero.util';
import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { ParametricaDialogShellComponent } from '../../parametricas/shared/parametrica-dialog-shell.component';
import {
  ESTADOS_INVERSION,
  EstadoInversion,
  GuardarInversionRequest,
  Inversion,
  TIPOS_INVERSION,
  TipoInversion,
} from '../../parametricas/models/parametricas.models';
import { ParametricasService } from '../../services/parametricas.service';

export interface InversionFormDialogData {
  /** null = nueva inversión. */
  inversion: Inversion | null;
}

/** Alta y edición de una inversión (construcción, vehículo, maquinaria). */
@Component({
  selector: 'app-inversion-form-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatDatepickerModule,
    MayusculasDirective,
    MontoInputDirective,
    FechaInputDirective,
    ParametricaDialogShellComponent,
  ],
  templateUrl: './inversion-form-dialog.component.html',
  styleUrl: './inversion-form-dialog.component.scss',
})
export class InversionFormDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<InversionFormDialogComponent>);
  private readonly data = inject<InversionFormDialogData>(MAT_DIALOG_DATA);
  private readonly parametricasService = inject(ParametricasService);
  private readonly snackBar = inject(MatSnackBar);

  readonly tipos = TIPOS_INVERSION;
  readonly estados = ESTADOS_INVERSION;
  readonly hoy = ahoraServidor();
  guardando = false;

  get modoEdicion(): boolean {
    return !!this.data.inversion;
  }

  readonly form = new FormGroup({
    nombre: new FormControl(this.data.inversion?.nombre ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3), Validators.maxLength(150)],
    }),
    tipo: new FormControl<TipoInversion>(this.data.inversion?.tipo ?? 'CONSTRUCCION', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    estado: new FormControl<EstadoInversion>(this.data.inversion?.estado ?? 'EN_CURSO', {
      nonNullable: true,
    }),
    placaSerie: new FormControl(this.data.inversion?.placaSerie ?? '', {
      nonNullable: true,
      validators: [Validators.maxLength(60)],
    }),
    fechaInicio: new FormControl<Date | null>(this.parseFecha(this.data.inversion?.fechaInicio)),
    presupuesto: new FormControl<number | string | null>(
      this.data.inversion?.presupuesto != null ? Number(this.data.inversion.presupuesto) : null,
      [montoDosDecimales, Validators.min(0)],
    ),
    descripcion: new FormControl(this.data.inversion?.descripcion ?? '', {
      nonNullable: true,
      validators: [Validators.maxLength(255)],
    }),
  });

  get f() {
    return this.form.controls;
  }

  /** La placa o serie solo tiene sentido en vehículos y maquinaria. */
  get llevaPlaca(): boolean {
    return this.f.tipo.value === 'VEHICULO' || this.f.tipo.value === 'MAQUINARIA';
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const request: GuardarInversionRequest = {
      ...(this.data.inversion ? { id: this.data.inversion.id } : {}),
      nombre: v.nombre.trim(),
      tipo: v.tipo,
      estado: v.estado,
    };
    if (v.descripcion.trim()) request.descripcion = v.descripcion.trim();
    if (this.llevaPlaca && v.placaSerie.trim()) request.placaSerie = v.placaSerie.trim();
    if (v.fechaInicio) request.fechaInicio = this.formatFecha(v.fechaInicio);
    if (v.presupuesto !== null && v.presupuesto !== '') request.presupuesto = Number(v.presupuesto);

    this.guardando = true;
    this.parametricasService.guardarInversion(request).subscribe({
      next: (inversion) => {
        this.guardando = false;
        this.snackBar.open(
          this.modoEdicion ? 'Inversión actualizada' : 'Inversión registrada: ahora abre su kardex',
          'Cerrar',
          { duration: 3500 },
        );
        this.dialogRef.close(inversion);
      },
      error: (err) => {
        this.guardando = false;
        this.snackBar.open(err?.error?.message ?? 'No se pudo guardar la inversión', 'Cerrar', {
          duration: 5000,
        });
      },
    });
  }

  private formatFecha(fecha: Date): string {
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${fecha.getFullYear()}-${mes}-${dia}`;
  }

  private parseFecha(valor?: string | null): Date | null {
    if (!valor) return null;
    const [anio, mes, dia] = valor.slice(0, 10).split('-').map(Number);
    return anio && mes && dia ? new Date(anio, mes - 1, dia) : null;
  }
}
