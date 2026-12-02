import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MaterialModule } from 'src/app/material.module';
import { cerrarDevolviendo } from 'src/app/shared/utils/dialogo.util';
import {
  EditarPlanCuentasDialogComponent,
  EditarPlanCuentasDialogData,
} from '../../components/editar-plan-cuentas-dialog/editar-plan-cuentas-dialog.component';
import { FilaRevision, ItemRevision } from '../../models/revision-contable.models';
import { RevisionContableService } from '../../services/revision-contable.service';
import {
  cuandoRegistro,
  fechaRevision,
  iconoRevision,
  irAlOrigen,
  textoMonto,
  textoMontos,
} from '../revision-contable.util';

export interface RevisionDetalleData {
  item: ItemRevision;
}

/** 'revisado': se marcó; 'cambio': se corrigió alguna cuenta; 'origen': fue al documento. */
export type RevisionDetalleResultado = 'revisado' | 'cambio' | 'origen' | undefined;

const LUGAR: Record<string, string> = { CAJA: 'Caja', BANCO: 'Banco', KARDEX: 'Kardex' };

/**
 * Una operación por revisar: sus movimientos de caja, banco y kardex con las
 * cuentas que les pusieron. Desde aquí se corrige cada cuenta, se abre el
 * documento de origen o se marca como revisada.
 */
@Component({
  selector: 'app-revision-detalle-dialog',
  imports: [MaterialModule],
  templateUrl: './revision-detalle-dialog.component.html',
  styleUrl: './revision-detalle-dialog.component.scss',
})
export class RevisionDetalleDialogComponent {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly service = inject(RevisionContableService);
  private readonly dialogRef = inject(MatDialogRef<RevisionDetalleDialogComponent, RevisionDetalleResultado>);
  readonly item = inject<RevisionDetalleData>(MAT_DIALOG_DATA).item;

  readonly guardando = signal(false);
  /** Filas cuya cuenta se corrigió en este diálogo. */
  readonly corregidas = signal<Set<string>>(new Set());
  private resultado: RevisionDetalleResultado;

  readonly icono = iconoRevision(this.item.tipo);
  readonly cuando = cuandoRegistro(this.item.fechaRegistro);
  readonly montos = textoMontos(this.item.montos);
  readonly fecha = fechaRevision(this.item.fecha);

  constructor() {
    cerrarDevolviendo(this.dialogRef, () => this.resultado);
  }

  lugar(f: FilaRevision): string {
    return `${LUGAR[f.tabla]} · ${f.lugar}`;
  }

  monto = textoMonto;

  corregida(f: FilaRevision): boolean {
    return this.corregidas().has(`${f.tabla}:${f.id}`);
  }

  corregir(f: FilaRevision): void {
    const data: EditarPlanCuentasDialogData = {
      origen: f.tabla,
      id: f.id,
      descripcion: (f.folio ? `Folio ${f.folio} — ` : '') + f.concepto,
      idPlanCuentas: f.idPlanCuentas,
      idPlanCuentasMedio: f.idPlanCuentasMedio,
    };
    this.dialog
      .open(EditarPlanCuentasDialogComponent, {
        data,
        autoFocus: false,
        maxWidth: '95vw',
        panelClass: 'tema-contabilidad',
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.corregidas.update((s) => new Set(s).add(`${f.tabla}:${f.id}`));
        this.resultado = 'cambio';
      });
  }

  verOrigen(): void {
    this.dialogRef.close('origen');
    irAlOrigen(this.router, this.item);
  }

  marcarRevisado(): void {
    this.guardando.set(true);
    this.service.marcarRevisado([this.item]).subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open('Listo: quedó revisado.', 'Cerrar', { duration: 2500 });
        this.dialogRef.close('revisado');
      },
      error: (err) => {
        this.guardando.set(false);
        // Ya revisado por otra persona (o al corregir todas sus cuentas).
        if (err?.status === 400) {
          this.snackBar.open('Ya estaba revisado.', 'Cerrar', { duration: 2500 });
          this.dialogRef.close('revisado');
          return;
        }
        this.snackBar.open(err?.error?.message ?? 'No se pudo marcar como revisado.', 'Cerrar', {
          duration: 4000,
        });
      },
    });
  }

  cerrar(): void {
    this.dialogRef.close(this.resultado);
  }
}
