// src/app/pages/contabilidad/boletas-pago/boleta-especial-dialog/boleta-especial-dialog.component.ts
// Aguinaldo, finiquito y retroactivo: primero "Calcular" (vista previa del
// back, no guarda) y luego "Emitir y pagar" con los mismos datos. Cada rubro
// sale de la configuración de sueldos de la persona: lo que no tiene marcado
// no se calcula, y el back explica qué omitió y por qué.
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, merge, startWith } from 'rxjs';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { PersonaCI } from '../../../configurations/models/persona.models';
import { PersonaService } from '../../../configurations/services/persona.service';
import { BoletaPago } from '../../models/boleta-pago.models';
import {
  CalcularAguinaldoRequest,
  CalcularFiniquitoRequest,
  CalcularRetroactivoRequest,
  CalculoBoleta,
  ETIQUETA_TIPO_BOLETA,
  PagoBoletaRequest,
} from '../../models/planilla.models';
import { PlanillaService } from '../../services/planilla.service';
import {
  DatosPagoFieldsComponent,
  crearFormDatosPago,
  errorDatosPago,
  leerDatosPago,
} from '../../components/datos-pago-fields/datos-pago-fields.component';
import {
  cargarPersonalInterno,
  fechaFmt,
  formatFechaIso,
  nombrePersona,
  num,
} from '../../components/personal-interno.util';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
export type TipoBoletaEspecial = 'AGUINALDO' | 'FINIQUITO' | 'RETROACTIVO';

export interface BoletaEspecialDialogData {
  tipo: TipoBoletaEspecial;
  idPersona?: string | null;
}

/** Cuenta del plan por defecto del recibo, por código (parametrica.plan_cuentas). */
const PLAN_CUENTAS: Record<TipoBoletaEspecial, string> = {
  AGUINALDO: '610104001', // Aguinaldos
  FINIQUITO: '610104002', // Beneficios Sociales
  RETROACTIVO: '610101001', // Sueldos y Salarios Personal Administrativo
};

const vacio = (v: unknown) => v === null || v === undefined || `${v}`.trim() === '';
const montoOpcional = () =>
  new FormControl<number | string | null>(null, [montoDosDecimales, Validators.min(0.01)]);

@Component({
  selector: 'app-boleta-especial-dialog',
  standalone: true,
  imports: [
    EnteroInputDirective,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
    MayusculasDirective,
    MontoInputDirective,
    DatosPagoFieldsComponent,
  ],
  templateUrl: './boleta-especial-dialog.component.html',
  styleUrl: './boleta-especial-dialog.component.scss',
})
export class BoletaEspecialDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<BoletaEspecialDialogComponent>);
  readonly data = inject<BoletaEspecialDialogData>(MAT_DIALOG_DATA);
  private readonly planillaService = inject(PlanillaService);
  private readonly personaService = inject(PersonaService);
  private readonly snackBar = inject(MatSnackBar);

  readonly tipo = this.data.tipo;
  readonly titulo = ETIQUETA_TIPO_BOLETA[this.tipo];
  readonly codigoPlanCuentas = PLAN_CUENTAS[this.tipo];

  readonly personal = signal<PersonaCI[]>([]);
  readonly calculando = signal(false);
  readonly guardando = signal(false);
  readonly calculo = signal<CalculoBoleta | null>(null);

  private readonly hoy = ahoraServidor();

  readonly form = new FormGroup({
    idPersona: new FormControl<string | null>(null, [Validators.required]),
    // Aguinaldo
    gestion: new FormControl<number | null>(this.hoy.getFullYear(), [Validators.min(2000)]),
    diasTrabajados: new FormControl<number | string | null>(null, [Validators.min(1), Validators.max(360)]),
    promedio: montoOpcional(),
    // Finiquito
    fechaRetiro: new FormControl<Date | null>(this.hoy),
    motivoRetiro: new FormControl('', [Validators.maxLength(100)]),
    incluirIndemnizacion: new FormControl(true, { nonNullable: true }),
    incluirDesahucio: new FormControl(false, { nonNullable: true }),
    incluirAguinaldo: new FormControl(true, { nonNullable: true }),
    incluirVacaciones: new FormControl(true, { nonNullable: true }),
    diasVacacion: new FormControl<number | string | null>(null, [Validators.min(0)]),
    otrosIngresos: new FormArray<FormGroup<{ nombre: FormControl<string>; monto: FormControl<number | string | null> }>>([]),
    registrarRetiro: new FormControl(true, { nonNullable: true }),
    // Retroactivo
    fechaDesde: new FormControl<Date | null>(new Date(this.hoy.getFullYear(), 0, 1)),
    fechaHasta: new FormControl<Date | null>(this.hoy),
    nuevoSalario: montoOpcional(),
    actualizarSalario: new FormControl(true, { nonNullable: true }),
    // Pago
    fechaPago: new FormControl<Date | null>(this.hoy, [Validators.required]),
    descuentos: new FormArray<FormControl<number | null>>([]),
    concepto: new FormControl('', [Validators.maxLength(150)]),
    observaciones: new FormControl('', [Validators.maxLength(255)]),
  });
  readonly pago = crearFormDatosPago();

  get f() {
    return this.form.controls;
  }

  private readonly descuentosValor = toSignal(
    this.form.controls.descuentos.valueChanges.pipe(startWith([] as (number | null)[])),
    { initialValue: [] as (number | null)[] },
  );

  readonly ingresos = computed(() => (this.calculo()?.detalles ?? []).filter((d) => d.tipo === 'INGRESO'));
  readonly laborales = computed(() =>
    (this.calculo()?.detalles ?? []).filter((d) => d.tipo === 'DESCUENTO_LABORAL'),
  );
  readonly patronales = computed(() =>
    (this.calculo()?.detalles ?? []).filter((d) => d.tipo === 'APORTE_PATRONAL'),
  );

  readonly resumen = computed(() => {
    const c = this.calculo();
    const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
    const prestamos = r2((this.descuentosValor() ?? []).reduce((s: number, d) => s + num(d), 0));
    const liquido = c?.liquidoPagable ?? 0;
    return { prestamos, neto: r2(liquido - prestamos) };
  });

  readonly errorResumen = computed(() =>
    this.resumen().prestamos > (this.calculo()?.liquidoPagable ?? 0)
      ? 'Los descuentos de préstamos superan el líquido pagable.'
      : null,
  );

  nombre = nombrePersona;
  num = num;
  fechaFmt = fechaFmt;

  ngOnInit(): void {
    for (const c of [this.f.motivoRetiro, this.f.observaciones]) {
      c.valueChanges.subscribe((v) => {
        if (typeof v !== 'string') return;
        const up = v.toUpperCase();
        if (up !== v) c.setValue(up, { emitEvent: false });
      });
    }
    // Cualquier cambio en los datos del cálculo lo invalida: hay que recalcular.
    const c = this.f;
    merge(
      c.idPersona.valueChanges, c.gestion.valueChanges, c.diasTrabajados.valueChanges,
      c.promedio.valueChanges, c.fechaRetiro.valueChanges, c.incluirIndemnizacion.valueChanges,
      c.incluirDesahucio.valueChanges, c.incluirAguinaldo.valueChanges, c.incluirVacaciones.valueChanges,
      c.diasVacacion.valueChanges, c.otrosIngresos.valueChanges, c.fechaDesde.valueChanges,
      c.fechaHasta.valueChanges, c.nuevoSalario.valueChanges,
    ).subscribe(() => this.limpiarCalculo());

    cargarPersonalInterno(this.personaService).subscribe({
      next: (lista) => {
        this.personal.set(lista);
        if (this.data.idPersona) this.f.idPersona.setValue(this.data.idPersona);
      },
      error: () => this.personal.set([]),
    });
  }

  private limpiarCalculo(): void {
    if (!this.calculo()) return;
    this.calculo.set(null);
    this.f.descuentos.clear();
  }

  // --------------------------------------------------------- otros ingresos
  agregarOtroIngreso(): void {
    this.f.otrosIngresos.push(
      new FormGroup({
        nombre: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(150)] }),
        monto: new FormControl<number | string | null>(null, [Validators.required, montoDosDecimales, Validators.min(0.01)]),
      }),
    );
  }

  quitarOtroIngreso(i: number): void {
    this.f.otrosIngresos.removeAt(i);
  }

  // ------------------------------------------------------------- requests
  private cuerpo(): CalcularAguinaldoRequest | CalcularFiniquitoRequest | CalcularRetroactivoRequest | null {
    const v = this.form.getRawValue();
    if (!v.idPersona) return null;
    if (this.tipo === 'AGUINALDO') {
      if (!v.gestion) return null;
      const b: CalcularAguinaldoRequest = { idPersona: v.idPersona, gestion: Number(v.gestion) };
      if (!vacio(v.promedio)) b.promedio = num(v.promedio);
      if (!vacio(v.diasTrabajados)) b.diasTrabajados = Number(v.diasTrabajados);
      return b;
    }
    if (this.tipo === 'FINIQUITO') {
      if (!v.fechaRetiro) return null;
      const b: CalcularFiniquitoRequest = {
        idPersona: v.idPersona,
        fechaRetiro: formatFechaIso(v.fechaRetiro),
        incluirIndemnizacion: v.incluirIndemnizacion,
        incluirDesahucio: v.incluirDesahucio,
        incluirAguinaldo: v.incluirAguinaldo,
        incluirVacaciones: v.incluirVacaciones,
      };
      const motivo = (v.motivoRetiro ?? '').trim();
      if (motivo) b.motivoRetiro = motivo;
      if (!vacio(v.promedio)) b.promedio = num(v.promedio);
      if (!vacio(v.diasVacacion)) b.diasVacacion = num(v.diasVacacion);
      const otros = v.otrosIngresos
        .filter((o) => o.nombre.trim() && num(o.monto) > 0)
        .map((o) => ({ nombre: o.nombre.trim(), monto: num(o.monto) }));
      if (otros.length) b.otrosIngresos = otros;
      return b;
    }
    if (!v.fechaDesde || !v.fechaHasta) return null;
    const b: CalcularRetroactivoRequest = {
      idPersona: v.idPersona,
      fechaDesde: formatFechaIso(v.fechaDesde),
      fechaHasta: formatFechaIso(v.fechaHasta),
    };
    if (!vacio(v.nuevoSalario)) b.nuevoSalario = num(v.nuevoSalario);
    return b;
  }

  calcular(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      avisarCamposPendientes(this.snackBar);
      return;
    }
    const body = this.cuerpo();
    if (!body) {
      this.form.markAllAsTouched();
      this.snackBar.open('Completa los datos del cálculo.', 'Cerrar', { duration: 3000 });
      return;
    }
    const obs: Observable<CalculoBoleta> =
      this.tipo === 'AGUINALDO'
        ? this.planillaService.calcularAguinaldo(body as CalcularAguinaldoRequest)
        : this.tipo === 'FINIQUITO'
          ? this.planillaService.calcularFiniquito(body as CalcularFiniquitoRequest)
          : this.planillaService.calcularRetroactivo(body as CalcularRetroactivoRequest);
    this.calculando.set(true);
    obs.subscribe({
      next: (c) => {
        this.calculando.set(false);
        this.f.descuentos.clear();
        // Finiquito: por defecto no se descuenta nada; el usuario elige.
        for (const p of c.prestamos ?? []) {
          this.f.descuentos.push(
            new FormControl<number | null>(0, [montoDosDecimales, Validators.min(0), Validators.max(p.saldo)]),
          );
        }
        this.calculo.set(c);
      },
      error: (err) => {
        this.calculando.set(false);
        this.calculo.set(null);
        this.snackBar.open(this.mensaje(err, 'No se pudo calcular'), 'Cerrar', { duration: 6000 });
      },
    });
  }

  /** Finiquito: descontar todo el saldo de un préstamo. */
  descontarSaldo(i: number, saldo: number): void {
    this.f.descuentos.at(i).setValue(saldo);
  }

  textoOrigenPromedio(): string {
    const e = this.calculo()?.explicacion;
    if (!e) return '';
    if (e['origen'] === 'MANUAL') return 'ingresado a mano';
    if (e['origen'] === 'SALARIO_REGISTRADO') return 'salario registrado (no hay boletas de sueldo)';
    const n = (e['boletas'] ?? []).length;
    return `promedio de ${n} boleta${n === 1 ? '' : 's'} de sueldo`;
  }

  emitir(): void {
    const c = this.calculo();
    if (!c) return;
    const neto = this.resumen().neto;
    const fp = this.pago.controls.idFormaPago;
    if (neto <= 0) {
      fp.clearValidators();
      this.pago.controls.pagosAdicionales.clear();
    } else fp.setValidators([Validators.required]);
    fp.updateValueAndValidity({ emitEvent: false });

    if (this.form.invalid || this.pago.invalid) {
      this.form.markAllAsTouched();
      this.pago.markAllAsTouched();
      avisarCamposPendientes(this.snackBar);
      return;
    }
    const error = this.errorResumen() ?? errorDatosPago(this.pago, neto);
    if (error) {
      this.snackBar.open(error, 'Cerrar', { duration: 5000 });
      return;
    }
    const v = this.form.getRawValue();
    const prestamos = c.prestamos ?? [];
    const pagoBody: PagoBoletaRequest = {
      ...leerDatosPago(this.pago, neto),
      fechaPago: formatFechaIso(v.fechaPago!),
    };
    if (this.tipo !== 'AGUINALDO') {
      pagoBody.descuentos = prestamos
        .map((p, i) => ({ idPrestamo: p.id, monto: num(v.descuentos[i]) }))
        .filter((d) => d.monto > 0);
    }
    const concepto = (v.concepto ?? '').trim();
    if (concepto) pagoBody.concepto = concepto;
    const obsTxt = (v.observaciones ?? '').trim();
    if (obsTxt) pagoBody.observaciones = obsTxt;

    const body = { ...this.cuerpo()!, ...pagoBody };
    const obs: Observable<BoletaPago> =
      this.tipo === 'AGUINALDO'
        ? this.planillaService.emitirAguinaldo(body as any)
        : this.tipo === 'FINIQUITO'
          ? this.planillaService.emitirFiniquito({ ...(body as any), registrarRetiro: v.registrarRetiro })
          : this.planillaService.emitirRetroactivo({ ...(body as any), actualizarSalario: v.actualizarSalario });

    this.guardando.set(true);
    obs.subscribe({
      next: (boleta) => {
        this.guardando.set(false);
        this.snackBar.open(`${this.titulo} N° ${boleta.numero} emitido y pagado`, 'Cerrar', { duration: 4000 });
        this.dialogRef.close(boleta);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(this.mensaje(err, `No se pudo emitir el ${this.titulo.toLowerCase()}`), 'Cerrar', {
          duration: 6000,
        });
      },
    });
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  private mensaje(err: any, porDefecto: string): string {
    const msg = err?.error?.message;
    return (Array.isArray(msg) ? msg.join(', ') : msg) ?? porDefecto;
  }
}
