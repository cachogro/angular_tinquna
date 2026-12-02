// src/app/pages/contabilidad/boletas-pago/boleta-form-dialog/boleta-form-dialog.component.ts
// Emitir y pagar la boleta de SUELDO de una persona del personal interno.
// Los importes los calcula el back (POST boleta-pago/calcular) con la
// configuración de sueldos de la persona: salario básico proporcional a los
// días, bono de antigüedad, horas extra, descuentos laborales y aportes de la
// empresa. Cada importe "automático" se puede escribir a mano (manda sobre el
// cálculo) y volver a automático dejándolo vacío. El recibo de EGRESO sale
// solo por el neto (líquido pagable − descuentos de préstamos).
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subscription, debounceTime, merge, startWith } from 'rxjs';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { PersonaCI } from '../../../configurations/models/persona.models';
import { PersonaService } from '../../../configurations/services/persona.service';
import {
  EmitirBoletaRequest,
  PrepararBoletaResponse,
  PrestamoParaBoleta,
} from '../../models/boleta-pago.models';
import { CalcularBoletaRequest, CalculoBoleta, LineaDetalleBoleta, ResumenAtrasos } from '../../models/planilla.models';
import { BoletaPagoService } from '../../services/boleta-pago.service';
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

import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
export interface BoletaFormDialogData {
  idPersona?: string | null;
}

const importe = (inicial: number | null = 0) =>
  new FormControl<number | string | null>(inicial, [montoDosDecimales, Validators.min(0)]);

/** '' / null = sin valor (automático). */
const vacio = (v: unknown) => v === null || v === undefined || `${v}`.trim() === '';

@Component({
  selector: 'app-boleta-form-dialog',
  standalone: true,
  imports: [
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
  templateUrl: './boleta-form-dialog.component.html',
  styleUrl: './boleta-form-dialog.component.scss',
})
export class BoletaFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<BoletaFormDialogComponent>);
  private readonly data = inject<BoletaFormDialogData | null>(MAT_DIALOG_DATA, {
    optional: true,
  });
  private readonly boletaService = inject(BoletaPagoService);
  private readonly planillaService = inject(PlanillaService);
  private readonly personaService = inject(PersonaService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly guardando = signal(false);
  readonly preparando = signal(false);
  readonly calculando = signal(false);
  readonly personal = signal<PersonaCI[]>([]);
  readonly prep = signal<PrepararBoletaResponse | null>(null);
  readonly calculo = signal<CalculoBoleta | null>(null);
  readonly errorCalculo = signal<string | null>(null);

  readonly form = new FormGroup({
    idPersona: new FormControl<string | null>(null, [Validators.required]),
    fechaDesde: new FormControl<Date | null>(null, [Validators.required]),
    fechaHasta: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    fechaPago: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    diasTrabajados: new FormControl<number | string | null>(null, [Validators.min(0), Validators.max(31)]),
    // Salario básico, bono de antigüedad y aporte laboral no se escriben:
    // salen de la ficha y la configuración de sueldo de la persona.
    // Siempre a mano: horas extra y dominicales se pagan con la cantidad y
    // el valor de cada una (importe = cantidad × valor); con uno solo, no.
    valorHoraExtra: importe(null),
    valorDominical: importe(null),
    horasExtra: new FormControl<number | string | null>(0, [montoDosDecimales, Validators.min(0)]),
    // Domingos trabajados en el periodo.
    diasDominicales: new FormControl<number | string | null>(0, [montoDosDecimales, Validators.min(0), Validators.max(31)]),
    otrosIngresos: importe(),
    // Casillas que despliegan los ingresos poco frecuentes (el formulario
    // queda liviano); al desmarcar, sus importes vuelven a 0.
    conHorasExtra: new FormControl(false, { nonNullable: true }),
    conDominicales: new FormControl(false, { nonNullable: true }),
    conOtrosIngresos: new FormControl(false, { nonNullable: true }),
    rcIva: importe(),
    otrosDescuentosLey: importe(),
    // Atrasos y faltas sin justificar del periodo (solo si marca asistencia).
    descontarAtrasos: new FormControl(true, { nonNullable: true }),
    // Sanciones pendientes de memorándums (días de haber o multas).
    descontarSanciones: new FormControl(true, { nonNullable: true }),
    // Pagar los beneficios del mes (lactancia, natalidad...).
    incluirBeneficios: new FormControl(true, { nonNullable: true }),
    // Un control por préstamo vigente, en el orden de prep().prestamos
    descuentos: new FormArray<FormControl<number | null>>([]),
    // Anticipo de su kardex PERSONAL que se descuenta de este sueldo.
    descuentoAnticipo: new FormControl<number | null>(0, [montoDosDecimales, Validators.min(0)]),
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

  private readonly anticipoValor = toSignal(
    this.form.controls.descuentoAnticipo.valueChanges.pipe(startWith(0 as number | null)),
    { initialValue: 0 as number | null },
  );

  /** Totales del back + el descuento de préstamos y de anticipo elegidos acá. */
  readonly resumen = computed(() => {
    const c = this.calculo();
    const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
    const totalDescuentoPrestamos = r2(
      (this.descuentosValor() ?? []).reduce((s: number, d) => s + num(d), 0),
    );
    const descuentoAnticipo = r2(num(this.anticipoValor()));
    const liquidoPagable = c?.liquidoPagable ?? 0;
    return {
      totalGanado: c?.totalGanado ?? 0,
      totalDescuentosLey: c?.totalDescuentosLey ?? 0,
      liquidoPagable,
      totalAportePatronal: c?.totalAportePatronal ?? 0,
      totalDescuentoPrestamos,
      descuentoAnticipo,
      // Lo que sale de caja/banco; el recibo sale por esto + el anticipo.
      montoPagado: r2(liquidoPagable - totalDescuentoPrestamos - descuentoAnticipo),
      montoRecibo: r2(liquidoPagable - totalDescuentoPrestamos),
    };
  });

  /** Atrasos del periodo que calculó el back (se descuenten o no). */
  readonly atrasos = computed<ResumenAtrasos | null>(() => this.calculo()?.explicacion?.['atrasos'] ?? null);

  /** Sanciones pendientes de memorándums (se descuenten o no en esta boleta). */
  readonly sanciones = computed<LineaDetalleBoleta[]>(() => this.calculo()?.explicacion?.['sanciones']?.lineas ?? []);
  readonly totalSanciones = computed(() => this.sanciones().reduce((s, l) => s + num(l.monto), 0));

  /** Beneficios que tocan en el mes (lactancia, natalidad...), se paguen o no, y los omitidos. */
  readonly beneficios = computed<{ lineas: (LineaDetalleBoleta & { cotiza?: boolean })[]; omitidos: string[] }>(() => {
    const b = this.calculo()?.explicacion?.['beneficios'];
    return { lineas: b?.lineas ?? [], omitidos: b?.omitidos ?? [] };
  });

  readonly laborales = computed(() =>
    (this.calculo()?.detalles ?? []).filter((d) => d.tipo === 'DESCUENTO_LABORAL'),
  );
  readonly patronales = computed(() =>
    (this.calculo()?.detalles ?? []).filter((d) => d.tipo === 'APORTE_PATRONAL'),
  );

  /** Horas extra / dominicales con la cantidad sin el valor o al revés (no se puede emitir). */
  readonly pendientes = computed<string[]>(() => this.calculo()?.explicacion?.['pendientes'] ?? []);

  /** Mensaje de por qué no se puede emitir (null si está bien). */
  readonly errorResumen = computed(() => {
    if (this.errorCalculo()) return this.errorCalculo();
    if (this.pendientes().length) return this.pendientes().join(' ');
    const r = this.resumen();
    if (r.totalDescuentoPrestamos > r.liquidoPagable)
      return 'Los descuentos de préstamos superan el líquido pagable.';
    if (r.totalDescuentoPrestamos + r.descuentoAnticipo > r.liquidoPagable)
      return 'Los descuentos de préstamos y anticipo superan el líquido pagable.';
    const prep = this.prep();
    if (prep && !prep.kardex && r.totalDescuentoPrestamos > 0)
      return 'La persona no tiene kardex PERSONAL abierto: no se pueden descontar préstamos.';
    if (r.descuentoAnticipo > 0 && !prep?.kardex)
      return 'La persona no tiene kardex PERSONAL abierto: no se puede descontar un anticipo.';
    if (prep?.kardex && r.descuentoAnticipo > Math.max(0, num(prep.kardex.saldoActual)))
      return `El anticipo a descontar supera lo que debe en su kardex ${prep.kardex.codigo} (Bs ${num(prep.kardex.saldoActual).toFixed(2)}).`;
    return null;
  });

  nombre = nombrePersona;
  num = num;
  fechaFmt = fechaFmt;

  /** true mientras el concepto sea el autogenerado (no tocado a mano). */
  private conceptoAutomatico = true;
  private calculoSub?: Subscription;

  ngOnInit(): void {
    this.f.observaciones.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.observaciones.setValue(up, { emitEvent: false });
    });
    // Concepto: se autogenera desde el periodo hasta que el usuario lo edite
    // (si lo vacía, vuelve a autogenerarse).
    this.f.concepto.valueChanges.subscribe((v) => {
      this.conceptoAutomatico = !(v ?? '').trim();
      if (this.conceptoAutomatico) this.actualizarConcepto();
    });
    this.f.fechaDesde.valueChanges.subscribe(() => this.actualizarConcepto());
    this.f.fechaHasta.valueChanges.subscribe(() => this.actualizarConcepto());

    // Periodo sugerido: del mismo día del mes anterior a hoy.
    const hoy = ahoraServidor();
    this.f.fechaDesde.setValue(new Date(hoy.getFullYear(), hoy.getMonth() - 1, hoy.getDate()));

    this.f.idPersona.valueChanges.subscribe((id) => this.preparar(id));

    // Al desmarcar una casilla, sus importes vuelven a 0 (no se envían).
    const c = this.f;
    c.conHorasExtra.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((on) => {
      if (on) return;
      c.horasExtra.setValue(0);
      c.valorHoraExtra.setValue(null);
    });
    c.conDominicales.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((on) => {
      if (on) return;
      c.diasDominicales.setValue(0);
      c.valorDominical.setValue(null);
    });
    c.conOtrosIngresos.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((on) => {
      if (!on) c.otrosIngresos.setValue(null);
    });

    // Cualquier cambio en lo que influye en el cálculo vuelve a pedirlo al back.
    merge(
      c.fechaDesde.valueChanges,
      c.fechaHasta.valueChanges,
      c.diasTrabajados.valueChanges,
      c.valorHoraExtra.valueChanges,
      c.valorDominical.valueChanges,
      c.diasDominicales.valueChanges,
      c.horasExtra.valueChanges,
      c.otrosIngresos.valueChanges,
      c.rcIva.valueChanges,
      c.otrosDescuentosLey.valueChanges,
      c.descontarAtrasos.valueChanges,
      c.descontarSanciones.valueChanges,
      c.incluirBeneficios.valueChanges,
    )
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.calcular());

    cargarPersonalInterno(this.personaService).subscribe({
      next: (lista) => {
        this.personal.set(lista);
        if (this.data?.idPersona) this.f.idPersona.setValue(this.data.idPersona);
      },
      error: () => this.personal.set([]),
    });
  }

  /** "Pago de sueldos y salarios - 28 Febrero a 28 Marzo 2026" (el año va
   *  una sola vez al final; si el periodo cruza de año, en ambas fechas). */
  private actualizarConcepto(): void {
    if (!this.conceptoAutomatico) return;
    const desde = this.f.fechaDesde.value;
    const hasta = this.f.fechaHasta.value;
    if (!desde || !hasta) return;
    const MESES = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
    ];
    const txt = (d: Date, conAnio: boolean) =>
      `${d.getDate()} ${MESES[d.getMonth()]}${conAnio ? ` ${d.getFullYear()}` : ''}`;
    const mismoAnio = desde.getFullYear() === hasta.getFullYear();
    const concepto = `Pago de sueldos y salarios - ${txt(desde, !mismoAnio)} a ${txt(hasta, true)}`;
    this.f.concepto.setValue(concepto, { emitEvent: false });
  }

  /** Trae configuración, kardex y préstamos vigentes de la persona elegida. */
  private preparar(idPersona: string | null): void {
    this.prep.set(null);
    this.calculo.set(null);
    this.f.descuentos.clear();
    this.f.descuentoAnticipo.setValue(0);
    this.f.conHorasExtra.setValue(false);
    this.f.conDominicales.setValue(false);
    this.f.conOtrosIngresos.setValue(false);
    if (!idPersona) return;
    this.preparando.set(true);
    this.boletaService.preparar(idPersona).subscribe({
      next: (res) => {
        this.prep.set(res);
        for (const p of res.prestamos) {
          this.f.descuentos.push(
            new FormControl<number | null>(p.descuentoSugerido, [
              montoDosDecimales,
              Validators.min(0),
              Validators.max(p.saldo),
            ]),
          );
        }
        this.preparando.set(false);
        if (res.persona.salarioMensual == null) {
          this.snackBar.open(
            'La persona no tiene salario mensual registrado: cárgalo en su ficha de personal.',
            'Cerrar',
            { duration: 6000 },
          );
        }
        this.calcular();
      },
      error: (err) => {
        this.preparando.set(false);
        this.snackBar.open(err?.error?.message ?? 'No se pudo preparar la boleta', 'Cerrar', {
          duration: 5000,
        });
      },
    });
  }

  /** Body común de calcular y emitir: los automáticos vacíos no se envían. */
  private cuerpoCalculo(): CalcularBoletaRequest | null {
    const v = this.form.getRawValue();
    if (!v.idPersona || !v.fechaDesde || !v.fechaHasta) return null;
    const cfg = this.prep()?.configuracionSueldo;
    const body: CalcularBoletaRequest = {
      idPersona: v.idPersona,
      fechaDesde: formatFechaIso(v.fechaDesde),
      fechaHasta: formatFechaIso(v.fechaHasta),
      horasExtra: num(v.horasExtra),
      diasDominicales: num(v.diasDominicales),
      otrosIngresos: num(v.otrosIngresos),
      // Sin el check en su configuración el campo no se muestra ni se envía.
      rcIva: cfg?.aplicaRcIva ? num(v.rcIva) : 0,
      otrosDescuentosLey: cfg?.aplicaOtrosDescuentosLey ? num(v.otrosDescuentosLey) : 0,
      incluirBeneficios: v.incluirBeneficios,
    };
    if (!vacio(v.diasTrabajados)) body.diasTrabajados = Number(v.diasTrabajados);
    if (this.prep()?.configuracionSueldo?.controlaAsistencia) body.descontarAtrasos = v.descontarAtrasos;
    body.descontarSanciones = v.descontarSanciones;
    if (!vacio(v.valorHoraExtra)) body.valorHoraExtra = num(v.valorHoraExtra);
    if (!vacio(v.valorDominical)) body.valorDominical = num(v.valorDominical);
    return body;
  }

  private calcular(): void {
    const body = this.cuerpoCalculo();
    if (!body || !this.prep()) return;
    if (
      this.f.diasTrabajados.invalid ||
      this.f.valorHoraExtra.invalid || this.f.horasExtra.invalid ||
      this.f.diasDominicales.invalid || this.f.valorDominical.invalid ||
      this.f.otrosIngresos.invalid || this.f.rcIva.invalid || this.f.otrosDescuentosLey.invalid
    ) return;
    this.calculoSub?.unsubscribe();
    this.calculando.set(true);
    this.calculoSub = this.planillaService.calcularSueldo(body).subscribe({
      next: (c) => {
        this.calculo.set(c);
        this.errorCalculo.set(null);
        this.calculando.set(false);
      },
      error: (err) => {
        const msg = err?.error?.message;
        this.errorCalculo.set((Array.isArray(msg) ? msg.join(', ') : msg) ?? 'No se pudo calcular la boleta');
        this.calculando.set(false);
      },
    });
  }

  /** Salario básico: "(Bs 3.000,00 / 30 × 30 días)", del salario de su ficha. */
  textoSalario(): string {
    const e = this.calculo()?.explicacion;
    if (!e?.['salarioMensual']) return '';
    const salario = Number(e['salarioMensual']).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `(Bs ${salario} / ${e['diasMes']} × ${e['diasTrabajados']} días)`;
  }

  /** Hay algo que mostrar en "Descuentos de ley" según su configuración. */
  readonly hayDescuentosLey = computed(() => {
    const cfg = this.prep()?.configuracionSueldo;
    return (
      this.laborales().length > 0 ||
      this.patronales().length > 0 ||
      !!cfg?.aplicaRcIva ||
      !!cfg?.aplicaOtrosDescuentosLey
    );
  });

  /** Bono: explica de dónde sale (años, % y base) o por qué no corresponde. */
  textoBono(): string {
    const e = this.calculo()?.explicacion?.['bonoAntiguedad'];
    if (e && typeof e === 'object') return `${e.aniosCumplidos} años · ${e.porcentaje}% de Bs ${e.base}`;
    return e === 'no corresponde' ? 'No le corresponde' : '';
  }

  /** Días trabajados: solo dígitos. */
  soloDigitos(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.key.length > 1) return;
    if (!/^\d$/.test(event.key)) event.preventDefault();
  }

  controlDescuento(i: number): FormControl<number | null> {
    return this.f.descuentos.at(i);
  }

  /** Descuento sugerido = cuota pactada (o saldo si es menor). */
  usarSugerido(i: number, p: PrestamoParaBoleta): void {
    this.controlDescuento(i).setValue(p.descuentoSugerido);
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    const neto = this.resumen().montoPagado;
    // Si todo el sueldo va a la deuda no hay recibo: la forma de pago sobra.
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
    if (!this.calculo() || this.calculando()) {
      this.snackBar.open('Espera a que termine el cálculo de la boleta.', 'Cerrar', { duration: 3000 });
      return;
    }
    const error = this.errorResumen() ?? errorDatosPago(this.pago, neto);
    if (error) {
      this.snackBar.open(error, 'Cerrar', { duration: 5000 });
      return;
    }
    const v = this.form.getRawValue();
    if (v.fechaDesde! > v.fechaHasta!) {
      this.snackBar.open('La fecha desde no puede ser posterior a la fecha hasta.', 'Cerrar', {
        duration: 4000,
      });
      return;
    }
    const prestamos = this.prep()?.prestamos ?? [];

    // Mismos importes que el cálculo en pantalla: el back recalcula igual.
    const request: EmitirBoletaRequest = {
      ...leerDatosPago(this.pago, neto),
      ...this.cuerpoCalculo()!,
      fechaPago: formatFechaIso(v.fechaPago!),
      // Siempre explícito: lo que se ve en pantalla es lo que se descuenta.
      descuentos: prestamos
        .map((p, i) => ({ idPrestamo: p.id, monto: num(v.descuentos[i]) }))
        .filter((d) => d.monto > 0),
    };
    if (this.resumen().descuentoAnticipo > 0) request.descuentoAnticipo = this.resumen().descuentoAnticipo;
    const concepto = (v.concepto ?? '').trim();
    if (concepto) request.concepto = concepto;
    const obs = (v.observaciones ?? '').trim();
    if (obs) request.observaciones = obs;

    this.guardando.set(true);
    this.boletaService.emitir(request).subscribe({
      next: (boleta) => {
        this.guardando.set(false);
        this.snackBar.open(
          boleta.idRecibo
            ? `Boleta N° ${boleta.numero} emitida y pagada`
            : `Boleta N° ${boleta.numero} emitida (todo el sueldo fue a la deuda: sin recibo)`,
          'Cerrar',
          { duration: 4000 },
        );
        this.dialogRef.close(boleta);
      },
      error: (err) => {
        this.guardando.set(false);
        const msg = err?.error?.message;
        this.snackBar.open((Array.isArray(msg) ? msg.join(', ') : msg) ?? 'No se pudo emitir la boleta', 'Cerrar', {
          duration: 6000,
        });
      },
    });
  }
}
