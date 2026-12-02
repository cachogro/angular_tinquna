// src/app/pages/contabilidad/kardex/cambiar-kardex-linea-dialog/cambiar-kardex-linea-dialog.component.ts
// Corrige el kardex de una línea cargada por error: la pasa a otro kardex
// (otro titular, el principal o un sub-kardex) o la saca del kardex (el
// dinero queda en la caja o la libreta). El back recalcula los dos kardex y
// rechaza las líneas que generó un documento (recibo, pago de valorización…).
import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, catchError, of } from 'rxjs';
import {
  KardexBuscadorComponent,
  OpcionBuscadorKardex,
  opcionesDesdeKardex,
} from '../../components/kardex-buscador/kardex-buscador.component';
import { Kardex } from '../../models/kardex.models';
import { MovimientoKardex } from '../../models/movimiento-kardex.models';
import { KardexService } from '../../services/kardex.service';
import { MovimientoKardexService } from '../../services/movimiento-kardex.service';
import { PagoValorizacionService } from '../../services/pago-valorizacion.service';
import { titularDeKardex } from '../../utils/kardex-sugerido.util';

export interface CambiarKardexLineaDialogData {
  /** Una línea suelta del kardex (por defecto)… */
  linea?: MovimientoKardex;
  /** …o un pago de valorización entero (todas sus líneas del kardex). */
  pago?: { id: string; idKardex: string; codigoOperacion: string; monto: number; fecha: string };
  /** Código del kardex actual (ej. KA-011), para el texto. */
  codigoActual: string;
}

@Component({
  selector: 'app-cambiar-kardex-linea-dialog',
  standalone: true,
  imports: [
    DecimalPipe,
    MatDialogModule,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatProgressSpinnerModule,
    KardexBuscadorComponent,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.pago ? 'Pasar el pago a otro kardex' : 'Pasar a otro kardex' }}</h2>
    <mat-dialog-content>
      <div class="ck-linea">
        @if (data.pago; as p) {
        <div><strong>Pago de la valorización {{ p.codigoOperacion }}</strong></div>
        <div class="ck-sub">{{ fecha }} · líquido {{ p.monto | number: '1.2-2' }} · hoy en <strong>{{ data.codigoActual }}</strong></div>
        } @else if (data.linea; as l) {
        <div><strong>{{ l.detalle }}</strong></div>
        <div class="ck-sub">
          {{ fecha }} · DEBE {{ +l.debe | number: '1.2-2' }} · HABER {{ +l.haber | number: '1.2-2' }}
          · hoy en <strong>{{ data.codigoActual }}</strong>
        </div>
        }
      </div>

      @if (!quitar()) {
      <app-kardex-buscador [opciones]="opciones()" (elegido)="elegir($any($event))" />
      @if (destino(); as d) {
      <div class="ck-destino">
        <mat-icon>swap_horiz</mat-icon>
        <span>Se pasa de <strong>{{ data.codigoActual }}</strong> a <strong>{{ d.codigo }}</strong> {{ titular(d) }}.
          Se recalculan los saldos de los dos kardex.</span>
      </div>
      }
      }

      @if (data.pago) {
      <p class="ck-aviso">Se mueven todas las líneas del pago que están en {{ data.codigoActual }} (valorización,
        descuento de ley, cancelado, lo que dejó a su deuda). Si al pagar se descontaron anticipos que ya estaban en
        {{ data.codigoActual }} (por ejemplo un cuaderno), pasalos también con el botón ⇄ de esa línea en el kardex.</p>
      } @else {
      <mat-checkbox [checked]="quitar()" (change)="quitar.set($event.checked)">
        No va a ningún kardex: sacarla del kardex (el dinero queda en la caja o la libreta)
      </mat-checkbox>
      }
      @if (quitar()) {
      <p class="ck-aviso">La línea se borra de {{ data.codigoActual }} y se recalcula su saldo. Solo se puede si la
        línea movió dinero; si no, desactivala.</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button (click)="cerrar()" [disabled]="guardando()">Cancelar</button>
      <button mat-flat-button color="primary" (click)="guardar()"
        [disabled]="guardando() || (!quitar() && !destino())">
        @if (guardando()) { <mat-spinner diameter="18"></mat-spinner> } @else { Guardar }
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .ck-linea { margin-bottom: 12px; }
    .ck-sub { font-size: 0.85em; opacity: 0.8; margin-top: 2px; }
    .ck-destino { display: flex; gap: 8px; align-items: center; margin: 4px 0 12px; }
    .ck-aviso { font-size: 0.85em; margin: 6px 0 0; }
    app-kardex-buscador { display: block; width: 100%; }
  `],
})
export class CambiarKardexLineaDialogComponent {
  readonly data = inject<CambiarKardexLineaDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<CambiarKardexLineaDialogComponent, boolean>);
  private readonly kardexService = inject(KardexService);
  private readonly movimientoService = inject(MovimientoKardexService);
  private readonly pagoService = inject(PagoValorizacionService);
  private readonly idKardexActual = String(this.data.pago?.idKardex ?? this.data.linea?.idKardex ?? '');
  private readonly snackBar = inject(MatSnackBar);

  private readonly kardexAbiertos = signal<Kardex[]>([]);
  readonly destino = signal<Kardex | null>(null);
  readonly quitar = signal(false);
  readonly guardando = signal(false);

  readonly fecha = String(this.data.pago?.fecha ?? this.data.linea?.fecha ?? '')
    .slice(0, 10)
    .split('-')
    .reverse()
    .join('/');

  /** Todos los kardex abiertos y activos menos el actual. */
  readonly opciones = computed(() =>
    opcionesDesdeKardex(
      this.kardexAbiertos().filter((k) => String(k.id) !== this.idKardexActual),
      (k) => titularDeKardex(k),
    ),
  );

  constructor() {
    this.kardexService
      .listar({ estado: 'ABIERTO', soloActivos: true, limit: 1000, orderBy: 'codigo', orderDirection: 'ASC' })
      .pipe(catchError(() => of({ data: [] as Kardex[] })))
      .subscribe((r) => this.kardexAbiertos.set((r.data ?? []).filter((k) => k.activo !== false)));
  }

  titular(k: Kardex): string {
    return titularDeKardex(k);
  }

  elegir(o: OpcionBuscadorKardex<Kardex>): void {
    this.destino.set(o.dato);
  }

  cerrar(): void {
    this.dialogRef.close(false);
  }

  guardar(): void {
    const d = this.destino();
    const quitar = this.quitar();
    if (!quitar && !d) return;
    this.guardando.set(true);
    const peticion: Observable<unknown> = this.data.pago
      ? this.pagoService.cambiarKardex(this.data.pago.id, String(d!.id))
      : this.movimientoService.cambiarKardex(
          this.data.linea!.id,
          quitar ? { quitarKardex: true } : { idKardex: String(d!.id) },
        );
    peticion.subscribe({
        next: () => {
          this.guardando.set(false);
          const que = this.data.pago ? 'Pago pasado' : 'Línea pasada';
          this.snackBar.open(quitar ? 'Línea sacada del kardex' : `${que} a ${d!.codigo}`, 'Cerrar', {
            duration: 3000,
          });
          this.dialogRef.close(true);
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(err?.error?.message ?? 'No se pudo cambiar el kardex', 'Cerrar', {
            duration: 6000,
          });
        },
      });
  }
}
