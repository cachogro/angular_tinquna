// Entrega de algo del almacén a un deudor, a cuenta de lo que nos debe (sql 236).
// Una sola operación en el back: DEBE en el kardex del deudor y HABER en el
// kardex de almacén por lo cobrado, guardando el costo (ganancia = cobrado - costo).
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';
import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { formatFechaIso } from '../../components/personal-interno.util';
import { Kardex } from '../../models/kardex.models';
import { AlmacenOpcion, EntregaAlmacenResponse } from '../../models/almacen.models';
import { AlmacenService } from '../../services/almacen.service';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';

export interface EntregaAlmacenDialogData {
  /** Kardex del deudor al que se le entrega (actor, asociado o personal). */
  kardex: Kardex;
}

@Component({
  selector: 'app-entrega-almacen-dialog',
  standalone: true,
  imports: [
    FechaInputDirective,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    DecimalPipe,
    MontoInputDirective,
    MayusculasDirective,
  ],
  templateUrl: './entrega-almacen-dialog.component.html',
  styleUrl: './entrega-almacen-dialog.component.scss',
})
export class EntregaAlmacenDialogComponent {
  readonly data = inject<EntregaAlmacenDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<EntregaAlmacenDialogComponent, EntregaAlmacenResponse>);
  private readonly almacenService = inject(AlmacenService);
  private readonly snackBar = inject(MatSnackBar);

  readonly hoy = ahoraServidor();
  readonly almacenes = signal<AlmacenOpcion[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);

  readonly form = new FormGroup({
    idKardexAlmacen: new FormControl<string | null>(null, [Validators.required]),
    fecha: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    detalle: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(200)],
    }),
    monto: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01)]),
    costo: new FormControl<number | null>(null, [Validators.required, Validators.min(0)]),
    nroComprobante: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
  });
  readonly f = this.form.controls;

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  /** Ganancia de la entrega (cobrado - costo). */
  readonly ganancia = computed(() => {
    const v = this.valores();
    if (v.monto == null || v.costo == null) return null;
    return Math.round((Number(v.monto) - Number(v.costo)) * 100) / 100;
  });

  constructor() {
    this.almacenService.listar().subscribe({
      next: (lista) => {
        this.almacenes.set(lista);
        if (lista.length === 1) this.f.idKardexAlmacen.setValue(lista[0].id);
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.snackBar.open('No se pudieron cargar los almacenes', 'Cerrar', { duration: 4000 });
      },
    });
  }

  guardar(): void {
    if (this.form.invalid || this.guardando()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.guardando.set(true);
    this.almacenService
      .entregar({
        idKardex: String(this.data.kardex.id),
        idKardexAlmacen: v.idKardexAlmacen!,
        fecha: formatFechaIso(v.fecha!),
        monto: Number(v.monto),
        costo: Number(v.costo),
        detalle: v.detalle.trim(),
        ...(v.nroComprobante.trim() ? { nroComprobante: v.nroComprobante.trim() } : {}),
      })
      .subscribe({
        next: (r) => this.dialogRef.close(r),
        error: (err) => {
          this.guardando.set(false);
          const msg = err?.error?.message;
          this.snackBar.open(
            Array.isArray(msg) ? msg.join(' · ') : msg ?? 'No se pudo registrar la entrega',
            'Cerrar',
            { duration: 6000 },
          );
        },
      });
  }
}
