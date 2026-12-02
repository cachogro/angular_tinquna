// src/app/pages/contabilidad/fondo-rendir/fondo-rendir-devolucion-dialog/fondo-rendir-devolucion-dialog.component.ts
// Devolución del saldo no gastado de un fondo (en la hoja física, "POR
// REPONER A ..."): el destinatario devuelve el cambio y entra a la caja de
// flujo (efectivo) o a la libreta (banco), con recibo de ingreso opcional.
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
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
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import {
  DevolverFondoRendirRequest,
  FondoRendirCuentas,
} from '../../models/fondo-rendir.models';
import { FondoRendirService } from '../../services/fondo-rendir.service';
import {
  DatosPagoFieldsComponent,
  crearFormDatosPago,
  leerDatosPago,
} from '../../components/datos-pago-fields/datos-pago-fields.component';
import { formatFechaIso } from '../../components/personal-interno.util';
import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';
import { MatAutocompleteModule } from '@angular/material/autocomplete';

export interface FondoRendirDevolucionDialogData {
  fondo: FondoRendirCuentas;
  /** Nombre ya armado del destinatario, para el resumen. */
  destinatario: string;
}

@Component({
  selector: 'app-fondo-rendir-devolucion-dialog',
  standalone: true,
  imports: [
    ConceptoAutocompleteComponent,
    MatAutocompleteModule,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule,
    FechaInputDirective,
    MontoInputDirective,
    MayusculasDirective,
    DatosPagoFieldsComponent,
  ],
  templateUrl: './fondo-rendir-devolucion-dialog.component.html',
  styleUrl: './fondo-rendir-devolucion-dialog.component.scss',
})
export class FondoRendirDevolucionDialogComponent {
  private readonly dialogRef = inject(
    MatDialogRef<FondoRendirDevolucionDialogComponent>,
  );
  readonly data = inject<FondoRendirDevolucionDialogData>(MAT_DIALOG_DATA);
  private readonly fondoRendirService = inject(FondoRendirService);
  private readonly snackBar = inject(MatSnackBar);

  readonly guardando = signal(false);
  readonly hoy = ahoraServidor();

  /** Lo que falta rendir: tope de la devolución. */
  get saldoPendiente(): number {
    return Number(this.data.fondo.saldoPendiente) || 0;
  }

  readonly form = new FormGroup({
    fecha: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    monto: new FormControl<string | null>(
      String(Number(this.data.fondo.saldoPendiente) || 0),
      [
        Validators.required,
        montoDosDecimales,
        Validators.pattern(/^\d+(\.\d+)?$/),
        Validators.min(0.01),
        Validators.max(Number(this.data.fondo.saldoPendiente) || 0),
      ],
    ),
    concepto: new FormControl<string | null>('DEVOLUCIÓN DEL SALDO NO GASTADO', [
      Validators.required,
      Validators.maxLength(255),
    ]),
    // Recibí fondos de: se propone el destinatario del fondo.
    nombreFisico: new FormControl<string | null>(
      (this.data.fondo.nombresApellidos || this.data.destinatario || '').toUpperCase(),
      [Validators.required, Validators.maxLength(255)],
    ),
    emitirRecibo: new FormControl<boolean>(false, { nonNullable: true }),
  });
  readonly pago = crearFormDatosPago();

  get monto(): number {
    return Number(this.form.controls.monto.value) || 0;
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.form.invalid || this.pago.invalid) {
      this.form.markAllAsTouched();
      this.pago.markAllAsTouched();
      avisarCamposPendientes(this.snackBar);
      return;
    }
    const v = this.form.getRawValue();
    const datosPago = leerDatosPago(this.pago);
    const request: DevolverFondoRendirRequest = {
      ...datosPago,
      fecha: formatFechaIso(v.fecha!),
      monto: Number(v.monto),
      concepto: (v.concepto ?? '').trim().toUpperCase(),
      nombresApellidos: (v.nombreFisico ?? '').trim().toUpperCase(),
      emitirRecibo: v.emitirRecibo,
    };
    // Sin recibo no hay N° de talonario.
    if (!v.emitirRecibo) delete request.numeroRecibo;

    this.guardando.set(true);
    this.fondoRendirService.devolver(this.data.fondo.id, request).subscribe({
      next: (fondo) => {
        this.guardando.set(false);
        this.snackBar.open(
          v.emitirRecibo
            ? 'Devolución registrada: recibo de ingreso generado'
            : 'Devolución registrada: ingresó a caja/banco',
          'Cerrar',
          { duration: 4000 },
        );
        this.dialogRef.close(fondo);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo registrar la devolución',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }
}
