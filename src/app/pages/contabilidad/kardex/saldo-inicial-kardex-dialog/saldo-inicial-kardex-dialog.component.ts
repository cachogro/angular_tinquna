// src/app/pages/contabilidad/kardex/saldo-inicial-kardex-dialog/saldo-inicial-kardex-dialog.component.ts
// Corrige el saldo / deuda de apertura y la fecha de apertura del kardex
// N°1. El back recalcula el saldo de cada línea y, si el kardex ya se cerró,
// el cierre y la apertura de los N° siguientes en cadena.
import { Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { fechaBoliviaAInputDate } from '../../../../shared/utils/fecha-bolivia.util';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { formatFechaIso } from '../../components/personal-interno.util';
import { Kardex, ModificarAperturaKardexRequest } from '../../models/kardex.models';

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
    MatButtonToggleModule,
    MatIconModule,
    MatDatepickerModule,
    MontoInputDirective,
    FechaInputDirective,
  ],
  templateUrl: './saldo-inicial-kardex-dialog.component.html',
  styleUrl: './saldo-inicial-kardex-dialog.component.scss',
})
export class SaldoInicialKardexDialogComponent {
  readonly data = inject<SaldoInicialKardexDialogData>(MAT_DIALOG_DATA);
  /** Devuelve solo lo que cambió (saldo y/o fecha), o nada si se cancela. */
  private readonly dialogRef = inject(
    MatDialogRef<SaldoInicialKardexDialogComponent, ModificarAperturaKardexRequest>,
  );

  /** En un laboratorio el DEBE es lo que se le pagó, no algo que nos deba. */
  readonly esLaboratorio = this.data.kardex.tipo === 'LABORATORIO';
  /** En una inversión el DEBE es lo invertido en el bien. */
  readonly esInversion = this.data.kardex.tipo === 'INVERSION';

  /** Saldo con signo: positivo nos debe (DEBE), negativo le debemos (HABER). */
  readonly actual = Number(this.data.kardex.saldoInicial) || 0;
  readonly actualSinSigno = Math.abs(this.actual);
  readonly sentido = new FormControl<'DEBE' | 'HABER'>(
    this.actual < 0 ? 'HABER' : 'DEBE',
    { nonNullable: true },
  );
  /** Se escribe siempre en positivo; el signo lo da el sentido. */
  readonly saldo = new FormControl<number | null>(Math.abs(this.actual), [
    Validators.required,
    montoDosDecimales,
    Validators.min(0),
  ]);

  /** Fecha de apertura (para kardex históricos transcritos). No futura; el
   *  back valida además que no pase de su primera línea ni de su cierre. */
  readonly hoy = ahoraServidor();
  private readonly fechaActual = (this.data.kardex.fechaApertura ?? '').slice(0, 10);
  readonly fecha = new FormControl<Date | null>(
    this.fechaActual ? fechaBoliviaAInputDate(this.fechaActual) : null,
    [Validators.required],
  );

  confirmar(): void {
    if (this.saldo.invalid || this.saldo.value == null || this.fecha.invalid || !this.fecha.value) {
      this.saldo.markAsTouched();
      this.fecha.markAsTouched();
      return;
    }
    const cambios: ModificarAperturaKardexRequest = {};
    const monto = Number(this.saldo.value);
    const nuevo = this.sentido.value === 'HABER' ? -monto : monto;
    if (nuevo !== this.actual) cambios.saldoInicial = nuevo;
    const fecha = formatFechaIso(this.fecha.value);
    if (fecha !== this.fechaActual) cambios.fechaApertura = fecha;
    this.dialogRef.close(Object.keys(cambios).length ? cambios : undefined);
  }
}
