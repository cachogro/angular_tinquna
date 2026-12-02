import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PagoValorizacionService } from '../../services/pago-valorizacion.service';
import { PagoValorizacion } from '../../models/pago-valorizacion.models';

export interface CambiarFechaPagoDialogData {
  idPago: string;
  /** Código de la valorización, para el título (ej. AC-2158). */
  codigo?: string | null;
  /** Fecha actual del pago (YYYY-MM-DD). */
  fecha: string;
}

/**
 * Cambia la fecha de un pago de valorización sin anularlo: el back mueve el
 * pago, su egreso de caja o banco y sus líneas de kardex, y recalcula los
 * saldos. Devuelve el pago actualizado, o nada si se canceló.
 */
@Component({
  selector: 'app-cambiar-fecha-pago-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
  ],
  template: `
    <h2 mat-dialog-title>Cambiar fecha del pago{{ data.codigo ? ' — ' + data.codigo : '' }}</h2>
    <mat-dialog-content class="cfp">
      <mat-form-field appearance="outline">
        <mat-label>Nueva fecha</mat-label>
        <input matInput [matDatepicker]="picker" [formControl]="fecha" [max]="hoy" />
        <mat-datepicker-toggle matSuffix [for]="picker"></mat-datepicker-toggle>
        <mat-datepicker #picker></mat-datepicker>
        @if (fecha.hasError('required') && fecha.touched) {
        <mat-error>Obligatorio</mat-error>
        }
      </mat-form-field>
      <p class="cfp__nota">
        Se mueven juntos el egreso de caja o banco y las líneas del kardex, y se recalculan los saldos.
        El abono de la valorización en el kardex conserva la fecha de la valorización.
        Solo dentro del mes en curso.
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" (click)="cerrar()" [disabled]="guardando()">Cancelar</button>
      <button mat-flat-button color="primary" type="button" (click)="guardar()" [disabled]="guardando()">
        {{ guardando() ? 'Guardando...' : 'Cambiar fecha' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .cfp { display: flex; flex-direction: column; gap: 8px; min-width: min(420px, 80vw); }
      .cfp mat-form-field { width: 100%; }
      .cfp__nota { font-size: 12px; opacity: 0.75; margin: 0; }
    `,
  ],
})
export class CambiarFechaPagoDialogComponent {
  readonly data = inject<CambiarFechaPagoDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<CambiarFechaPagoDialogComponent, PagoValorizacion>);
  private readonly pagoService = inject(PagoValorizacionService);
  private readonly snackBar = inject(MatSnackBar);

  readonly guardando = signal(false);
  readonly hoy = new Date();
  readonly fecha = new FormControl<Date | null>(this.parse(this.data.fecha), [Validators.required]);

  cerrar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.fecha.invalid || !this.fecha.value) {
      this.fecha.markAsTouched();
      return;
    }
    const nueva = this.format(this.fecha.value);
    if (nueva === this.data.fecha.slice(0, 10)) {
      this.dialogRef.close();
      return;
    }
    this.guardando.set(true);
    this.pagoService.cambiarFecha(this.data.idPago, nueva).subscribe({
      next: (pago) => {
        this.guardando.set(false);
        this.snackBar.open('Fecha del pago actualizada', 'Cerrar', { duration: 3000 });
        this.dialogRef.close(pago);
      },
      error: (err) => {
        this.guardando.set(false);
        const msg = err?.error?.message;
        this.snackBar.open(
          (Array.isArray(msg) ? msg.join(', ') : msg) ?? 'No se pudo cambiar la fecha',
          'Cerrar',
          { duration: 6000 },
        );
      },
    });
  }

  private parse(iso: string): Date | null {
    if (!iso) return null;
    const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
    return new Date(a, m - 1, d);
  }

  private format(fecha: Date): string {
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${fecha.getFullYear()}-${mes}-${dia}`;
  }
}
