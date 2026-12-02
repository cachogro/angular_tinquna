import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { formatNumeroConMiles } from 'src/app/shared/utils/numero.util';

export interface LeyPrecioVisualizacion {
  simbolo: string;
  ley: number | string | null;
  leyUnidad: string;
  precioPorKilo: number;
}

export interface DescuentoVisualizacion {
  entidad: string;
  porcentaje: number;
  importe: number;
}

/** Datos ya resueltos (sin lookups pendientes) que arma el formulario antes
 *  de abrir este diálogo: es una vista de solo lectura, no vuelve a
 *  consultar servicios ni el form. */
export interface VerValorizacionDialogData {
  numero: string;
  producto: string;
  cliente: string;
  numeroDocumento: string;
  lote: string;
  fechaEntrega: string;
  fechaTransaccion: string;
  cooperativa: string;
  pesoBruto: number;
  pesoNeto: number;
  leyesYPrecios: LeyPrecioVisualizacion[];
  valorBrutoVentaBs: number;
  anticipo: number;
  otrosAnticipo: number;
  transporte: number;
  /** Migración: LP del papel − LP calculado (0 = no se muestra). */
  ajusteMigracion?: number;
  liquidoPagableBs: number;
  descuentos: DescuentoVisualizacion[];
  descuentoTotal: number;
  telefonoCliente?: string;
}

@Component({
  selector: 'app-ver-valorizacion-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule],
  templateUrl: './ver-valorizacion-dialog.component.html',
  styleUrl: './ver-valorizacion-dialog.component.scss',
})
export class VerValorizacionDialogComponent {
  private readonly dialogRef = inject(
    MatDialogRef<VerValorizacionDialogComponent>,
  );
  readonly data = inject<VerValorizacionDialogData>(MAT_DIALOG_DATA);

  cerrar(): void {
    this.dialogRef.close();
  }

  formatNumero(valor: number | string | null | undefined): string {
    return formatNumeroConMiles(valor) || '0';
  }

  /** VBV sin decimales, como la hoja real (solo presentación). */
  redondearEntero(valor: number | string | null | undefined): number {
    return Math.round(Number(valor ?? 0));
  }
}
