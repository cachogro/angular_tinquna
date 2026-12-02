// Historial del tipo de cambio oficial (TCO) del BCB para elegir con cuál
// valorizar. Por defecto la valorización usa el que regía la fecha de
// recepción; acá se puede elegir cualquier otro. Solo se copia el valor al
// campo "Tipo de cambio" (no se guarda relación con la paramétrica).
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
import { TipoCambioOficial } from 'src/app/pages/configurations/parametricas/models/parametricas.models';
import { ParametricasService } from 'src/app/pages/configurations/services/parametricas.service';

export interface ElegirTipoCambioDialogData {
  /** Valor que la valorización tiene ahora en el campo (puede ser a mano). */
  valorEnUso: number | null;
  /** Día de la recepción 'YYYY-MM-DD', para la nota del encabezado. */
  fechaRecepcion?: string | null;
  /** id del TCO que regía la fecha de recepción (el que se usa por defecto). */
  idRecepcion?: number | null;
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

@Component({
  selector: 'app-elegir-tipo-cambio-dialog',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './elegir-tipo-cambio-dialog.component.html',
  styleUrl: './elegir-tipo-cambio-dialog.component.scss',
})
export class ElegirTipoCambioDialogComponent implements OnInit {
  private readonly dialogRef = inject(
    MatDialogRef<ElegirTipoCambioDialogComponent, TipoCambioOficial>,
  );
  readonly data = inject<ElegirTipoCambioDialogData>(MAT_DIALOG_DATA);
  private readonly parametricasService = inject(ParametricasService);

  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly lista = signal<TipoCambioOficial[]>([]);

  ngOnInit(): void {
    this.parametricasService.listarTiposCambioOficial().subscribe({
      next: (l) => {
        this.lista.set(l);
        this.cargando.set(false);
        // El historial es largo: se muestra la fila de la recepción.
        setTimeout(
          () =>
            document
              .querySelector('.elegir-tc__fila--en-uso')
              ?.scrollIntoView({ block: 'center' }),
          300,
        );
      },
      error: () => {
        this.error.set(true);
        this.cargando.set(false);
      },
    });
  }

  deLaRecepcion(t: TipoCambioOficial): boolean {
    return this.data.idRecepcion != null && Number(t.id) === Number(this.data.idRecepcion);
  }

  /** El más reciente registrado (la lista viene del más nuevo al más viejo). */
  esActual(t: TipoCambioOficial): boolean {
    return Number(this.lista()[0]?.id) === Number(t.id);
  }

  /** Solo se guarda el valor: "en uso" = mismo valor que el campo. */
  enUso(t: TipoCambioOficial): boolean {
    return this.data.valorEnUso != null && Number(t.valorBolivianos) === Number(this.data.valorEnUso);
  }

  vigencia(t: TipoCambioOficial): string {
    const f = (iso: string) => {
      const [a, m, d] = iso.split('-').map(Number);
      return `${DIAS[new Date(a, m - 1, d).getDay()]} ${iso.split('-').reverse().join('/')}`;
    };
    return t.fechaVigenciaInicial === t.fechaVigenciaFinal
      ? f(t.fechaVigenciaInicial)
      : `${f(t.fechaVigenciaInicial)} al ${f(t.fechaVigenciaFinal)}`;
  }

  fechaRecepcionTexto(): string {
    return this.data.fechaRecepcion ? this.data.fechaRecepcion.split('-').reverse().join('/') : '';
  }

  valor(v: number): string {
    return Number(v).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }

  elegir(t: TipoCambioOficial): void {
    this.dialogRef.close(t);
  }

  cerrar(): void {
    this.dialogRef.close();
  }
}
