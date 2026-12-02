// src/app/pages/contabilidad/fondo-rendir/fondo-rendir-reposicion-dialog/fondo-rendir-reposicion-dialog.component.ts
// Devolución del excedente de un fondo rendido en exceso: el destinatario
// puso plata de su bolsillo y se le repone con un recibo de EGRESO (sale de
// la caja de flujo en efectivo, o de la libreta si el medio es bancario).
import { coincideBusqueda, descripcionBuscable } from '../../utils/busqueda.util';
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { toObservable } from '@angular/core/rxjs-interop';
import { combineLatest, map, startWith } from 'rxjs';
import { titularDeKardex } from '../../utils/kardex-sugerido.util';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { FondoRendirCuentas } from '../../models/fondo-rendir.models';
import { FondoRendirService } from '../../services/fondo-rendir.service';
import {
  DatosPagoFieldsComponent,
  crearFormDatosPago,
  leerDatosPago,
} from '../../components/datos-pago-fields/datos-pago-fields.component';
import { formatFechaIso } from '../../components/personal-interno.util';
import { errorDatosPago } from '../../components/datos-pago-fields/datos-pago-fields.component';
import { KardexService } from '../../services/kardex.service';
import { Kardex, etiquetaKardex } from '../../models/kardex.models';

import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
export interface FondoRendirReposicionDialogData {
  fondo: FondoRendirCuentas;
  /** Nombre ya armado del destinatario, para el resumen. */
  destinatario: string;
}

@Component({
  selector: 'app-fondo-rendir-reposicion-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatDatepickerModule,
    MatSelectModule,
    MatAutocompleteModule,
    MatSlideToggleModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
    DatosPagoFieldsComponent,
  ],
  templateUrl: './fondo-rendir-reposicion-dialog.component.html',
  styleUrl: './fondo-rendir-reposicion-dialog.component.scss',
})
export class FondoRendirReposicionDialogComponent {
  private readonly dialogRef = inject(
    MatDialogRef<FondoRendirReposicionDialogComponent>,
  );
  readonly data = inject<FondoRendirReposicionDialogData>(MAT_DIALOG_DATA);
  private readonly fondoRendirService = inject(FondoRendirService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly kardexService = inject(KardexService);

  /** Todos los kardex abiertos (principal y sub-kardex), los del destinatario primero. */
  readonly kardexOpciones = signal<Kardex[]>([]);
  readonly etiquetaKardex = etiquetaKardex;

  readonly guardando = signal(false);
  readonly hoy = ahoraServidor();

  readonly form = new FormGroup({
    fecha: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    // Entregué fondos a: se propone el destinatario del fondo.
    nombreFisico: new FormControl<string | null>(
      (this.data.fondo.nombresApellidos || this.data.destinatario || '').toUpperCase(),
      [Validators.required, Validators.maxLength(255)],
    ),
    /** Kardex (de cualquier titular) donde lo pagado queda como DEBE (deuda);
     *  vacío = gasto de la empresa. Autocomplete: objeto elegido o texto. */
    kardex: new FormControl<Kardex | string | null>(null),
    /** Off = sin recibo: un movimiento directo de caja/banco (un solo medio)
     *  y su DEBE en el kardex elegido. */
    emitirRecibo: new FormControl<boolean>(true, { nonNullable: true }),
  });
  readonly pago = crearFormDatosPago();

  readonly kardexFiltrados$ = combineLatest([
    this.form.controls.kardex.valueChanges.pipe(startWith(null)),
    toObservable(this.kardexOpciones),
  ]).pipe(
    map(([v, lista]) => {
      const texto = typeof v === 'string' ? v : '';
      return lista
        .filter((k) => coincideBusqueda(texto, k.codigo, descripcionBuscable(k), titularDeKardex(k)))
        .slice(0, 60);
    }),
  );

  textoKardex = (k: Kardex | string | null): string =>
    !k ? '' : typeof k === 'string' ? k : `${etiquetaKardex(k)} — ${titularDeKardex(k)}`;

  readonly titularDeKardex = titularDeKardex;

  constructor() {
    // Sin recibo no hay pago mixto: se quitan los otros medios.
    this.form.controls.emitirRecibo.valueChanges.subscribe((emitir) => {
      if (!emitir) this.pago.controls.pagosAdicionales.clear();
    });
    const f = this.data.fondo;
    const esDelDestinatario = (k: Kardex) =>
      (!!f.idActorProductivoMinero && String(k.idActorProductivoMinero) === String(f.idActorProductivoMinero)) ||
      (!!f.idPersona && String(k.idPersona) === String(f.idPersona));
    this.kardexService
      .listar({ estado: 'ABIERTO', soloActivos: true, limit: 1000, orderBy: 'codigo', orderDirection: 'ASC' })
      .subscribe((res) => {
        const lista = (res.data ?? []).filter((k) => k.activo !== false);
        // Los del destinatario (si está registrado) primero.
        lista.sort((a, b) => Number(esDelDestinatario(b)) - Number(esDelDestinatario(a)));
        this.kardexOpciones.set(lista);
        // En una rendición por reembolso de un destinatario registrado se
        // propone su sub-kardex de "RENDICIÓN" (ej. KA-004-2).
        if (this.esReembolso) {
          const rendicion = lista.find(
            (k) => esDelDestinatario(k) && k.subKardex && /RENDICI/i.test(k.descripcion ?? ''),
          );
          if (rendicion) this.form.controls.kardex.setValue(rendicion);
        }
      });
  }

  /** Abierta en 0: se paga el total rendido (no es un excedente). */
  get esReembolso(): boolean {
    return Number(this.data.fondo.montoEntregado) === 0;
  }

  get monto(): number {
    return Number(this.data.fondo.montoPorReponer) || 0;
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.form.invalid || this.pago.invalid) {
      this.form.markAllAsTouched();
      this.pago.markAllAsTouched();
      avisarCamposPendientes(this.snackBar);
      return;
    }
    const emitirRecibo = this.form.controls.emitirRecibo.value;
    const errorMixto = emitirRecibo ? errorDatosPago(this.pago, this.monto) : null;
    if (errorMixto) {
      this.snackBar.open(errorMixto, 'Cerrar', { duration: 5000 });
      return;
    }
    const k = this.form.controls.kardex.value;
    if (typeof k === 'string' && k.trim()) {
      this.snackBar.open('Elige el kardex de la lista (o déjalo vacío: gasto de la empresa)', 'Cerrar', { duration: 4000 });
      return;
    }
    const idKardex = k && typeof k === 'object' ? String(k.id) : null;
    const datosPago = leerDatosPago(this.pago, emitirRecibo ? this.monto : undefined);
    // Sin recibo no hay N° de talonario.
    if (!emitirRecibo) delete datosPago.numeroRecibo;
    this.guardando.set(true);
    this.fondoRendirService
      .reponer(this.data.fondo.id, {
        ...datosPago,
        emitirRecibo,
        ...(idKardex ? { idKardex } : {}),
        fecha: formatFechaIso(this.form.controls.fecha.value!),
        nombresApellidos: (this.form.controls.nombreFisico.value ?? '').trim().toUpperCase(),
      })
      .subscribe({
        next: (fondo) => {
          this.guardando.set(false);
          this.snackBar.open(
            (this.esReembolso ? 'Rendición pagada' : 'Excedente repuesto') +
              (emitirRecibo ? ': recibo de egreso generado' : ': egreso registrado en caja/banco, sin recibo'),
            'Cerrar',
            {
            duration: 4000,
          });
          this.dialogRef.close(fondo);
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(
            err?.error?.message ?? 'No se pudo reponer el excedente',
            'Cerrar',
            { duration: 5000 },
          );
        },
      });
  }
}
