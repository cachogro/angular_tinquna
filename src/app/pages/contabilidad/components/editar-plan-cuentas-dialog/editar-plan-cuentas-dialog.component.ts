import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PlanCuentas } from 'src/app/pages/configurations/parametricas/models/parametricas.models';
import { ParametricasService } from 'src/app/pages/configurations/services/parametricas.service';
import { PlanCuentasFieldComponent } from '../plan-cuentas-field/plan-cuentas-field.component';
import {
  EditarPlanCuentasMovimientoRequest,
  OrigenPlanCuentas,
  PlanCuentasMovimientoService,
} from '../../services/plan-cuentas-movimiento.service';

export interface EditarPlanCuentasDialogData {
  origen: OrigenPlanCuentas;
  id: string;
  /** Texto para el título, ej. "Folio 33 — ANTICIPO A CTA SACOS". */
  descripcion: string;
  idPlanCuentas: number | null | undefined;
  /** Solo caja/banco. */
  idPlanCuentasMedio?: number | null;
}

/**
 * Etapa de migración: corrige la imputación contable de un movimiento ya
 * registrado (caja, banco: cuenta del medio + contrapartida; kardex: su
 * cuenta). No cambia montos ni saldos. Devuelve true si guardó.
 */
@Component({
  selector: 'app-editar-plan-cuentas-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, PlanCuentasFieldComponent],
  template: `
    <h2 mat-dialog-title>Plan de cuentas — {{ data.descripcion }}</h2>
    <mat-dialog-content class="epc">
      @if (conMedio) {
      <app-plan-cuentas-field [control]="medio" [opciones]="cuentasDisponible()"
        [label]="data.origen === 'CAJA' ? 'Plan de cuentas de la caja (medio)' : 'Plan de cuentas del banco (medio)'"
        hint="Preseleccionada; cambiala solo si corresponde a otra caja o cuenta" />
      }
      <app-plan-cuentas-field [control]="contrapartida" [opciones]="cuentas()"
        [label]="data.origen === 'KARDEX' ? 'Plan de cuentas (opcional)' : 'Plan de cuentas — contrapartida (opcional)'"
        [hint]="data.origen === 'KARDEX'
          ? 'Se copia también al movimiento de caja/banco de la misma operación'
          : 'Anticipos sacos, cargas, concentrados, reconocimiento, gasto…'" />
      <p class="epc__nota">Solo cambia la imputación contable: montos, folios y saldos quedan igual.</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button type="button" (click)="cerrar()" [disabled]="guardando()">Cancelar</button>
      <button mat-flat-button color="primary" type="button" (click)="guardar()" [disabled]="guardando()">
        {{ guardando() ? 'Guardando...' : 'Guardar' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .epc { display: flex; flex-direction: column; gap: 8px; min-width: min(520px, 80vw); }
      .epc__nota { font-size: 12px; opacity: 0.75; margin: 4px 0 0; }
    `,
  ],
})
export class EditarPlanCuentasDialogComponent {
  readonly data = inject<EditarPlanCuentasDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<EditarPlanCuentasDialogComponent>);
  private readonly service = inject(PlanCuentasMovimientoService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly snackBar = inject(MatSnackBar);

  readonly conMedio = this.data.origen !== 'KARDEX';
  readonly guardando = signal(false);
  readonly cuentas = signal<PlanCuentas[]>([]);
  /** Para el medio: solo cajas y bancos (grupo 1101 Activo disponible). */
  readonly cuentasDisponible = signal<PlanCuentas[]>([]);

  readonly contrapartida = new FormControl<number | null>(this.data.idPlanCuentas ?? null);
  readonly medio = new FormControl<number | null>(this.data.idPlanCuentasMedio ?? null);

  constructor() {
    this.parametricasService.obtenerCuentasPlan().subscribe((lista) => {
      this.cuentas.set(lista);
      this.cuentasDisponible.set(lista.filter((c) => c.codigo.startsWith('1101')));
    });
  }

  cerrar(): void {
    this.dialogRef.close(false);
  }

  guardar(): void {
    if (this.contrapartida.invalid || this.medio.invalid) {
      this.contrapartida.markAsTouched();
      this.medio.markAsTouched();
      return;
    }
    const body: EditarPlanCuentasMovimientoRequest = {};
    if ((this.contrapartida.value ?? null) !== (this.data.idPlanCuentas ?? null)) {
      body.idPlanCuentas = this.contrapartida.value ?? null;
    }
    if (this.conMedio && (this.medio.value ?? null) !== (this.data.idPlanCuentasMedio ?? null)) {
      body.idPlanCuentasMedio = this.medio.value ?? null;
    }
    if (!Object.keys(body).length) {
      this.dialogRef.close(false);
      return;
    }
    this.guardando.set(true);
    this.service.editar(this.data.origen, this.data.id, body).subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open('Plan de cuentas actualizado', 'Cerrar', { duration: 3000 });
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err?.error?.message ?? 'No se pudo actualizar el plan de cuentas', 'Cerrar', {
          duration: 6000,
        });
      },
    });
  }
}
