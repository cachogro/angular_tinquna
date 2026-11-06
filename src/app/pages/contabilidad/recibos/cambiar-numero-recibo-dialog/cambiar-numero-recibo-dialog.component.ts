import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Recibo } from '../../models/recibo.models';
import { ReciboService } from '../../services/recibo.service';

export interface CambiarNumeroReciboDialogData {
  recibo: Recibo;
}

/**
 * Etapa de migración: cambia el N° de un recibo ya registrado por el del
 * talonario físico (la serie no cambia). Solo ADMINISTRADOR y con
 * RECIBO_NUMERO_MANUAL=true en el back. Devuelve el recibo actualizado.
 */
@Component({
  selector: 'app-cambiar-numero-recibo-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>Cambiar N° del recibo {{ codigoActual }}</h2>
    <mat-dialog-content>
      <p class="cnr-nota">
        Pon el número que tiene el recibo en el talonario físico. La serie ({{ data.recibo.serie }}) no cambia,
        y tampoco los montos ni los movimientos; solo se actualiza el código en la caja, el banco y el kardex.
      </p>
      <mat-form-field appearance="outline" class="cnr-campo">
        <mat-label>N° de recibo — {{ data.recibo.serie }}</mat-label>
        <input matInput type="number" min="1" step="1" [formControl]="numero" (keyup.enter)="guardar()" />
        @if (numero.invalid && numero.touched) {
        <mat-error>Número entero mayor a 0</mat-error>
        }
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" (click)="cancelar()" [disabled]="guardando()">Cancelar</button>
      <button mat-flat-button color="primary" type="button" (click)="guardar()" [disabled]="guardando()">
        {{ guardando() ? 'Guardando...' : 'Guardar' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .cnr-nota { font-size: 13px; opacity: 0.8; margin: 0 0 12px; }
      .cnr-campo { width: 100%; }
    `,
  ],
})
export class CambiarNumeroReciboDialogComponent {
  readonly data = inject<CambiarNumeroReciboDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<CambiarNumeroReciboDialogComponent>);
  private readonly reciboService = inject(ReciboService);
  private readonly snackBar = inject(MatSnackBar);

  readonly guardando = signal(false);
  readonly codigoActual = `${this.data.recibo.serie}-${String(this.data.recibo.numero).padStart(4, '0')}`;
  readonly numero = new FormControl<number | null>(Number(this.data.recibo.numero), [
    Validators.required,
    Validators.min(1),
    Validators.pattern(/^[0-9]+$/),
  ]);

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.numero.invalid) {
      this.numero.markAsTouched();
      return;
    }
    const nuevo = Number(this.numero.value);
    if (nuevo === Number(this.data.recibo.numero)) {
      this.dialogRef.close();
      return;
    }
    this.guardando.set(true);
    this.reciboService.cambiarNumero(this.data.recibo.id, nuevo).subscribe({
      next: (recibo) => {
        this.guardando.set(false);
        this.snackBar.open(
          `Recibo ${this.codigoActual} → ${recibo.serie}-${String(recibo.numero).padStart(4, '0')}`,
          'Cerrar',
          { duration: 4000 },
        );
        this.dialogRef.close(recibo);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err?.error?.message ?? 'No se pudo cambiar el N° del recibo', 'Cerrar', {
          duration: 6000,
        });
      },
    });
  }
}
