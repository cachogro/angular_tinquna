// Lista las tablas de escala de precio registradas de un mineral (una por
// día) para elegir con cuál valorizar. Por defecto la valorización usa la de
// la fecha de recepción (la más reciente registrada hasta ese día); acá se
// puede elegir la actual o cualquier otra. Mismo diseño que
// ElegirCotizacionDialogComponent (comparte sus estilos).
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TablaEscalaPrecio } from 'src/app/pages/configurations/parametricas/models/parametricas.models';
import { ParametricasService } from 'src/app/pages/configurations/services/parametricas.service';
import { formatearFechaBolivia } from 'src/app/shared/utils/fecha-bolivia.util';

export interface ElegirTablaPrecioDialogData {
  idMineral: number;
  /** "Estaño (Sn)" — para el título. */
  mineral: string;
  /** Día ("YYYY-MM-DD") de la tabla que la valorización usa ahora. */
  diaEnUso: string | null;
  /** Día de la tabla que corresponde a la fecha de recepción (la de por defecto). */
  diaRecepcion: string | null;
  fechaRecepcion?: string | null;
}

@Component({
  selector: 'app-elegir-tabla-precio-dialog',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './elegir-tabla-precio-dialog.component.html',
  styleUrl: '../elegir-cotizacion-dialog/elegir-cotizacion-dialog.component.scss',
})
export class ElegirTablaPrecioDialogComponent implements OnInit {
  private readonly dialogRef = inject(
    MatDialogRef<ElegirTablaPrecioDialogComponent, TablaEscalaPrecio>,
  );
  readonly data = inject<ElegirTablaPrecioDialogData>(MAT_DIALOG_DATA);
  private readonly parametricasService = inject(ParametricasService);

  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly tablas = signal<TablaEscalaPrecio[]>([]);

  ngOnInit(): void {
    this.parametricasService
      .listarTablasEscalaPrecio(this.data.idMineral)
      .subscribe({
        next: (tablas) => {
          this.tablas.set(tablas ?? []);
          this.cargando.set(false);
        },
        error: () => {
          this.error.set(true);
          this.cargando.set(false);
        },
      });
  }

  enUso(t: TablaEscalaPrecio): boolean {
    return t.dia === this.data.diaEnUso;
  }

  deLaRecepcion(t: TablaEscalaPrecio): boolean {
    return t.dia === this.data.diaRecepcion;
  }

  /** La última registrada: la primera de la lista (viene de la más nueva a la más vieja). */
  esActual(t: TablaEscalaPrecio): boolean {
    return this.tablas()[0]?.dia === t.dia;
  }

  fecha(valor: string | null | undefined): string {
    return formatearFechaBolivia(valor);
  }

  elegir(t: TablaEscalaPrecio): void {
    this.dialogRef.close(t);
  }

  cerrar(): void {
    this.dialogRef.close();
  }
}
