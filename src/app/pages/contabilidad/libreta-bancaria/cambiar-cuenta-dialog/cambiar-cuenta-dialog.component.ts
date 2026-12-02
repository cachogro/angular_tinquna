// src/app/pages/contabilidad/libreta-bancaria/cambiar-cuenta-dialog/cambiar-cuenta-dialog.component.ts
import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MovimientoBanco } from '../../models/libreta-banco.models';
import { LibretaBancoService } from '../../services/libreta-banco.service';

export interface CuentaDestinoOpcion {
  idCuenta: number;
  etiqueta: string;
  /** Motivo por el que no puede recibir el movimiento (null = disponible). */
  bloqueo: string | null;
}

export interface CambiarCuentaDialogData {
  movimiento: MovimientoBanco;
  cuentaActual: string;
  cuentas: CuentaDestinoOpcion[];
}

/**
 * Pasa un movimiento cargado en la cuenta equivocada a otra cuenta bancaria
 * de la misma moneda. El back le da folio en la cuenta nueva, cierra el hueco
 * en la de origen y recalcula los saldos de las dos.
 */
@Component({
  selector: 'app-cambiar-cuenta-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <h2 mat-dialog-title>Cambiar de cuenta bancaria</h2>

    <mat-dialog-content>
      <div class="cc-mov">
        <div><span class="cc-lbl">Folio</span> {{ data.movimiento.folio }} · {{ fechaFmt(data.movimiento.fecha) }}</div>
        <div><span class="cc-lbl">Concepto</span> {{ data.movimiento.concepto }}</div>
        <div>
          <span class="cc-lbl">Monto</span>
          @if (num(data.movimiento.debe) > 0) {
            DEBE {{ num(data.movimiento.debe) | number: '1.2-2' }}
          } @else {
            HABER {{ num(data.movimiento.haber) | number: '1.2-2' }}
          }
        </div>
        <div><span class="cc-lbl">Cuenta actual</span> {{ data.cuentaActual }}</div>
      </div>

      <mat-form-field appearance="outline" class="cc-campo">
        <mat-label>Pasar a la cuenta</mat-label>
        <mat-select [(ngModel)]="idDestino">
          @for (c of data.cuentas; track c.idCuenta) {
            <mat-option [value]="c.idCuenta" [disabled]="!!c.bloqueo">
              {{ c.etiqueta }}
              @if (c.bloqueo) { <small class="cc-bloqueo"> — {{ c.bloqueo }}</small> }
            </mat-option>
          }
        </mat-select>
      </mat-form-field>

      <p class="cc-nota">
        <mat-icon inline>info</mat-icon>
        El movimiento toma el folio siguiente de la cuenta nueva, los folios
        posteriores de la cuenta actual bajan en uno y se recalculan los saldos
        de las dos cuentas.
      </p>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-stroked-button (click)="dialogRef.close(false)" [disabled]="guardando()">
        Cancelar
      </button>
      <button mat-flat-button color="primary" (click)="guardar()"
        [disabled]="guardando() || idDestino == null">
        @if (guardando()) {
          <mat-spinner diameter="18" class="btn-spinner"></mat-spinner>
          <span>Moviendo...</span>
        } @else {
          <span>Cambiar de cuenta</span>
        }
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .cc-mov {
        display: grid;
        gap: 4px;
        margin-bottom: 16px;
        font-size: 14px;
      }
      .cc-lbl {
        display: inline-block;
        min-width: 110px;
        font-weight: 600;
        opacity: 0.75;
      }
      .cc-campo {
        width: 100%;
      }
      .cc-bloqueo {
        opacity: 0.7;
      }
      .cc-nota {
        font-size: 12px;
        opacity: 0.8;
        margin: 0;
      }
      .btn-spinner {
        display: inline-block;
        margin-right: 8px;
        vertical-align: middle;
      }
    `,
  ],
})
export class CambiarCuentaDialogComponent {
  readonly dialogRef = inject(MatDialogRef<CambiarCuentaDialogComponent>);
  readonly data = inject<CambiarCuentaDialogData>(MAT_DIALOG_DATA);
  private readonly libretaService = inject(LibretaBancoService);
  private readonly snackBar = inject(MatSnackBar);

  readonly guardando = signal(false);
  idDestino: number | null =
    this.data.cuentas.filter((c) => !c.bloqueo).length === 1
      ? this.data.cuentas.find((c) => !c.bloqueo)!.idCuenta
      : null;

  guardar(): void {
    if (this.idDestino == null || this.guardando()) return;
    this.guardando.set(true);
    this.libretaService
      .cambiarCuentaMovimiento(this.data.movimiento.id, this.idDestino)
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.snackBar.open('Movimiento pasado a la otra cuenta', 'Cerrar', {
            duration: 3000,
          });
          this.dialogRef.close(true);
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(
            err?.error?.message ?? 'No se pudo cambiar el movimiento de cuenta',
            'Cerrar',
            { duration: 6000 },
          );
        },
      });
  }

  fechaFmt(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  }

  num(v: string | number | null | undefined): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
}
