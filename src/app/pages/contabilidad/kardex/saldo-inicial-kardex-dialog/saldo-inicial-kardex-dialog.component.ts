// src/app/pages/contabilidad/kardex/saldo-inicial-kardex-dialog/saldo-inicial-kardex-dialog.component.ts
// Corrige el saldo / deuda de apertura del kardex N°1. El back recalcula el
// saldo de cada línea y, si el kardex ya se cerró, el cierre y la apertura
// de los N° siguientes en cadena.
import { Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { Kardex } from '../../models/kardex.models';

export interface SaldoInicialKardexDialogData {
  /** Kardex N°1 del titular. */
  kardex: Kardex;
  /** Cuántos kardex se generaron después del N°1 (se recalculan también). */
  posteriores: number;
}

@Component({
  selector: 'app-saldo-inicial-kardex-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MontoInputDirective,
  ],
  templateUrl: './saldo-inicial-kardex-dialog.component.html',
  styleUrl: './saldo-inicial-kardex-dialog.component.scss',
})
export class SaldoInicialKardexDialogComponent {
  readonly data = inject<SaldoInicialKardexDialogData>(MAT_DIALOG_DATA);
  /** Devuelve el nuevo saldo inicial, o nada si se cancela. */
  private readonly dialogRef = inject(
    MatDialogRef<SaldoInicialKardexDialogComponent, number>,
  );

  readonly actual = Number(this.data.kardex.saldoInicial) || 0;
  readonly saldo = new FormControl<number | null>(this.actual, [
    Validators.required,
    montoDosDecimales,
    Validators.min(0),
  ]);

  confirmar(): void {
    if (this.saldo.invalid || this.saldo.value == null) {
      this.saldo.markAsTouched();
      return;
    }
    const nuevo = Number(this.saldo.value);
    if (nuevo === this.actual) {
      this.dialogRef.close();
      return;
    }
    this.dialogRef.close(nuevo);
  }
}
