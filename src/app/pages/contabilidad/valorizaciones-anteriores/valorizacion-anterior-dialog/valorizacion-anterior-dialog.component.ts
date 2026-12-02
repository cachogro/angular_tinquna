// src/app/pages/contabilidad/valorizaciones-anteriores/valorizacion-anterior-dialog/valorizacion-anterior-dialog.component.ts
// Valorización ANTERIOR AL SISTEMA: lote sin recepción ni valorización
// cargadas. Solo código, fecha, kardex del titular y el líquido pagable del
// papel. Como en el pago de una valorización: el anticipo (ya es deuda en su
// kardex) se descuenta del líquido; del saldo, lo que deja a su deuda queda
// solo en el kardex (sin caja) y lo que se le pagó sale de caja o banco.
import { coincideBusqueda, descripcionBuscable } from '../../utils/busqueda.util';
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, combineLatest, map, of, startWith } from 'rxjs';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import {
  DatosPagoFieldsComponent,
  crearFormDatosPago,
  errorDatosPago,
  leerDatosPago,
} from '../../components/datos-pago-fields/datos-pago-fields.component';
import { formatFechaIso } from '../../components/personal-interno.util';
import { Kardex } from '../../models/kardex.models';
import { RegistrarValorizacionAnteriorRequest } from '../../models/pago-valorizacion.models';
import { KardexService } from '../../services/kardex.service';
import { PagoValorizacionService } from '../../services/pago-valorizacion.service';
import { titularDeKardex } from '../../utils/kardex-sugerido.util';

/** Qué hizo el proveedor con su líquido pagable. */
type Destino = 'DEUDA' | 'PARTE' | 'PAGADO';

/** SIGLA-NÚMERO; si el talonario repitió el código, con sufijo: RAM-2124-1. */
const CODIGO = /^[A-Za-z]{1,6}-?\d{1,6}(-\d{1,3})?$/;

@Component({
  selector: 'app-valorizacion-anterior-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatAutocompleteModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
    MontoInputDirective,
    MayusculasDirective,
    DatosPagoFieldsComponent,
  ],
  templateUrl: './valorizacion-anterior-dialog.component.html',
  styleUrl: './valorizacion-anterior-dialog.component.scss',
})
export class ValorizacionAnteriorDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<ValorizacionAnteriorDialogComponent>);
  private readonly kardexService = inject(KardexService);
  private readonly pagoService = inject(PagoValorizacionService);
  private readonly snackBar = inject(MatSnackBar);

  readonly hoy = ahoraServidor();
  readonly guardando = signal(false);
  readonly kardexAbiertos = signal<Kardex[]>([]);

  readonly codigo = new FormControl<string>('', [
    Validators.required,
    Validators.pattern(CODIGO),
  ]);
  readonly fechaValorizacion = new FormControl<Date | null>(null, Validators.required);
  readonly kardex = new FormControl<Kardex | string | null>(null, Validators.required);
  readonly liquido = new FormControl<number | string | null>(null, [
    Validators.required,
    Validators.min(0.01),
  ]);
  /** Anticipo del papel (opcional): ya es deuda en su kardex; se descuenta
   *  del líquido y el HABER de la valorización lo cancela (sin caja). */
  readonly anticipo = new FormControl<number | string | null>(null, [Validators.min(0)]);
  /** Descuentos de ley del papel (opcional). */
  readonly descuentoLey = new FormControl<number | string | null>(null, [Validators.min(0)]);
  readonly destino = new FormControl<Destino>('DEUDA', { nonNullable: true });
  readonly montoDeuda = new FormControl<number | string | null>(null);
  readonly fechaPago = new FormControl<Date | null>(null);
  readonly entregaFondosA = new FormControl<string>('');
  readonly pago = crearFormDatosPago();

  private readonly liquidoV = toSignal(
    this.liquido.valueChanges.pipe(startWith(this.liquido.value)),
    { initialValue: null },
  );
  private readonly anticipoV = toSignal(
    this.anticipo.valueChanges.pipe(startWith(this.anticipo.value)),
    { initialValue: null },
  );
  private readonly descuentoLeyV = toSignal(
    this.descuentoLey.valueChanges.pipe(startWith(this.descuentoLey.value)),
    { initialValue: null },
  );
  private readonly destinoV = toSignal(
    this.destino.valueChanges.pipe(startWith(this.destino.value)),
    { initialValue: 'DEUDA' as Destino },
  );
  private readonly montoDeudaV = toSignal(
    this.montoDeuda.valueChanges.pipe(startWith(this.montoDeuda.value)),
    { initialValue: null },
  );

  readonly totalLiquido = computed(() => this.num(this.liquidoV()));
  readonly totalAnticipo = computed(() => Math.max(this.num(this.anticipoV()), 0));
  /** Saldo a pagar = líquido − anticipo: es lo que se reparte entre su deuda y lo pagado. */
  readonly saldoAPagar = computed(() => this.r2(Math.max(this.totalLiquido() - this.totalAnticipo(), 0)));
  readonly anticipoExcede = computed(() => this.totalAnticipo() > this.totalLiquido());
  readonly totalDescuentoLey = computed(() => Math.max(this.num(this.descuentoLeyV()), 0));
  /** HABER en el kardex: valor bruto = líquido + descuentos de ley. */
  readonly totalBruto = computed(() => this.r2(this.totalLiquido() + this.totalDescuentoLey()));
  /** Lo que deja a pago de su deuda (sin caja), del saldo a pagar. */
  readonly aDeuda = computed(() => {
    const total = this.saldoAPagar();
    switch (this.destinoV()) {
      case 'DEUDA':
        return total;
      case 'PAGADO':
        return 0;
      default:
        return Math.min(this.num(this.montoDeudaV()), total);
    }
  });
  /** Lo que se le pagó: sale de caja o banco. */
  readonly aPagar = computed(() => this.r2(this.saldoAPagar() - this.aDeuda()));
  readonly excede = computed(
    () => this.destinoV() === 'PARTE' && this.num(this.montoDeudaV()) > this.saldoAPagar(),
  );

  readonly kardexFiltrados$ = combineLatest([
    this.kardex.valueChanges.pipe(startWith('')),
    toObservable(this.kardexAbiertos),
  ]).pipe(map(([v, lista]) => this.filtrarKardex(v, lista)));

  constructor() {
    // Código siempre en mayúsculas y con guion (bzl2050 → BZL-2050) al salir.
    this.codigo.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => {
      const up = (v ?? '').toUpperCase();
      if (up !== v) this.codigo.setValue(up, { emitEvent: false });
    });
    // Por defecto se pagó el mismo día de la valorización.
    this.fechaValorizacion.valueChanges.pipe(takeUntilDestroyed()).subscribe((f) => {
      if (f && !this.fechaPago.dirty) this.fechaPago.setValue(f);
    });
  }

  ngOnInit(): void {
    this.kardexService
      .listar({ estado: 'ABIERTO', soloActivos: true, limit: 1000, orderBy: 'codigo', orderDirection: 'ASC' })
      .pipe(catchError(() => of({ data: [] as Kardex[] })))
      .subscribe((r) => this.kardexAbiertos.set(r.data ?? []));
  }

  normalizarCodigo(): void {
    const v = (this.codigo.value ?? '').trim().toUpperCase();
    const m = v.match(/^([A-Z]+)-?(\d+)(-\d+)?$/);
    this.codigo.setValue(m ? `${m[1]}-${m[2]}${m[3] ?? ''}` : v);
  }

  titular(k: Kardex): string {
    return titularDeKardex(k);
  }

  kardexInactivo(k: Kardex): boolean {
    return k.actividad?.estado === 'INACTIVO';
  }

  displayKardex = (v: Kardex | string | null): string => {
    if (!v) return '';
    if (typeof v === 'string') return v;
    return `${v.codigo} ${this.titular(v)}`.trim();
  };

  private filtrarKardex(v: Kardex | string | null, lista: Kardex[]): Kardex[] {
    const texto = typeof v === 'string' ? v : v ? this.displayKardex(v) : '';
    return lista
      .filter((k) => coincideBusqueda(texto, k.codigo, this.titular(k), descripcionBuscable(k)))
      .slice(0, 50);
  }

  registrar(): void {
    const k = this.kardex.value;
    const kardexOk = !!k && typeof k === 'object';
    const saleDinero = this.aPagar() > 0;
    const pagoInvalido = saleDinero
      ? this.pago.invalid
      : this.pago.controls.idPersonaAutorizo.invalid;
    const deudaInvalida =
      this.destino.value === 'PARTE' &&
      (this.num(this.montoDeuda.value) <= 0 || this.excede());

    if (
      this.codigo.invalid ||
      this.fechaValorizacion.invalid ||
      !kardexOk ||
      this.liquido.invalid ||
      this.anticipo.invalid ||
      this.anticipoExcede() ||
      this.descuentoLey.invalid ||
      deudaInvalida ||
      pagoInvalido ||
      (saleDinero && !this.fechaPago.value)
    ) {
      this.codigo.markAsTouched();
      this.fechaValorizacion.markAsTouched();
      this.kardex.markAsTouched();
      if (!kardexOk) this.kardex.setErrors({ noSeleccionado: true });
      this.liquido.markAsTouched();
      this.anticipo.markAsTouched();
      this.descuentoLey.markAsTouched();
      this.montoDeuda.markAsTouched();
      this.fechaPago.markAsTouched();
      if (saleDinero) this.pago.markAllAsTouched();
      else this.pago.controls.idPersonaAutorizo.markAsTouched();
      if (this.anticipoExcede()) {
        this.snackBar.open('El anticipo no puede superar el líquido pagable', 'Cerrar', {
          duration: 4000,
        });
      } else if (deudaInvalida) {
        this.snackBar.open(
          'Indica cuánto deja a su deuda (mayor a 0 y no más que el saldo a pagar)',
          'Cerrar',
          { duration: 4000 },
        );
      } else {
        avisarCamposPendientes(this.snackBar);
      }
      return;
    }
    const errorMixto = saleDinero ? errorDatosPago(this.pago, this.aPagar()) : null;
    if (errorMixto) {
      this.snackBar.open(errorMixto, 'Cerrar', { duration: 5000 });
      return;
    }

    this.normalizarCodigo();
    // Aunque no salga dinero, el plan de cuentas elegido va a la línea del kardex.
    const planCuentas = this.pago.controls.planCuentas.value;
    const request: RegistrarValorizacionAnteriorRequest = {
      ...(saleDinero
        ? leerDatosPago(this.pago, this.aPagar())
        : {
            idPersonaAutorizo: this.pago.controls.idPersonaAutorizo.value!,
            ...(planCuentas && typeof planCuentas === 'object'
              ? { idPlanCuentas: planCuentas.id }
              : {}),
          }),
      codigoOperacion: this.codigo.value!,
      fechaValorizacion: formatFechaIso(this.fechaValorizacion.value!),
      idKardex: (k as Kardex).id,
      liquidoPagable: this.totalLiquido(),
      montoDeuda: this.aDeuda(),
    };
    if (this.totalAnticipo() > 0) request.anticipo = this.totalAnticipo();
    if (this.totalDescuentoLey() > 0) request.descuentoLey = this.totalDescuentoLey();
    if (saleDinero) {
      request.fecha = formatFechaIso(this.fechaPago.value!);
      const entrega = (this.entregaFondosA.value ?? '').trim().toUpperCase();
      if (entrega) request.entregaFondosA = entrega;
    }

    this.guardando.set(true);
    this.pagoService.registrarAnterior(request).subscribe({
      next: () => {
        this.guardando.set(false);
        this.snackBar.open(`Valorización ${request.codigoOperacion} registrada`, 'Cerrar', {
          duration: 3000,
        });
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.guardando.set(false);
        const msg = err?.error?.message;
        this.snackBar.open(
          (Array.isArray(msg) ? msg.join(', ') : msg) ?? 'No se pudo registrar la valorización',
          'Cerrar',
          { duration: 6000 },
        );
      },
    });
  }

  cerrar(): void {
    this.dialogRef.close(false);
  }

  private num(v: unknown): number {
    const n = Number(String(v ?? '').replace(/\s/g, ''));
    return Number.isFinite(n) ? this.r2(n) : 0;
  }

  private r2(n: number): number {
    return Math.round(n * 100) / 100;
  }
}
