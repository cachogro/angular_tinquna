// Pago COMPLEMENTARIO: horas extra, dominicales u otro ingreso de un periodo
// cuyo sueldo ya se pagó, con su propio recibo. En el kardex PERSONAL de la
// persona queda una línea de control (mismo monto en DEBE y HABER): no le
// debe ni le debemos, solo se ve el registro.
//
// El back calcula con los parámetros globales de planilla (valor sugerido de
// la hora extra y del dominical) y los descuentos de ley de la persona.
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { debounceTime, merge } from 'rxjs';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { EnteroInputDirective } from '../../../../shared/directives/entero-input.directive';
import { PersonaCI } from '../../../configurations/models/persona.models';
import { PersonaService } from '../../../configurations/services/persona.service';
import { BoletaPago } from '../../models/boleta-pago.models';
import {
  CalculoBoleta,
  EmitirComplementarioRequest,
  TipoIngresoComplementario,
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
  formatFechaIso,
  nombrePersona,
  num,
} from '../../components/personal-interno.util';
import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';

export interface PagoComplementarioDialogData {
  idPersona?: string | null;
}

const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

/** Textos libres: letras (con acentos y Ñ), números, espacio y . , - / ° # ( ) : */
const CARACTERES_NO_PERMITIDOS = /[^A-ZÁÉÍÓÚÑÜ0-9 .,\-/°#():]/g;

@Component({
  selector: 'app-pago-complementario-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatDatepickerModule,
    MatIconModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
    MayusculasDirective,
    MontoInputDirective,
    EnteroInputDirective,
    DatosPagoFieldsComponent,
  ],
  templateUrl: './pago-complementario-dialog.component.html',
  styleUrl: './pago-complementario-dialog.component.scss',
})
export class PagoComplementarioDialogComponent implements OnInit {
  private readonly data = inject<PagoComplementarioDialogData>(MAT_DIALOG_DATA, { optional: true }) ?? {};
  private readonly dialogRef = inject(MatDialogRef<PagoComplementarioDialogComponent, BoletaPago>);
  private readonly planillaService = inject(PlanillaService);
  private readonly personaService = inject(PersonaService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly personal = signal<PersonaCI[]>([]);
  readonly guardando = signal(false);
  readonly calculando = signal(false);
  /** Vista previa del back (parámetros globales + descuentos de ley). */
  readonly calculo = signal<CalculoBoleta | null>(null);
  readonly errorCalculo = signal<string | null>(null);
  readonly hoy = ahoraServidor();
  nombre = nombrePersona;
  num = num;

  readonly form = new FormGroup({
    idPersona: new FormControl<string | null>(null, [Validators.required]),
    tipoIngreso: new FormControl<TipoIngresoComplementario>('HORAS_EXTRA', { nonNullable: true }),
    fechaDesde: new FormControl<Date | null>(null, [Validators.required]),
    fechaHasta: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    fechaPago: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    // Horas extra (hasta 2 decimales) o domingos trabajados (enteros, 0-31).
    cantidad: new FormControl<number | string | null>(null, [montoDosDecimales, Validators.min(0)]),
    // Valor de cada hora / dominical: se completa solo con el de los
    // parámetros de planilla y se puede cambiar.
    valorUnitario: new FormControl<number | string | null>(null, [montoDosDecimales, Validators.min(0)]),
    // Otro ingreso (bono, comisión): se escribe el monto directo.
    monto: new FormControl<number | string | null>(null, [montoDosDecimales, Validators.min(0)]),
    concepto: new FormControl('', [Validators.maxLength(150)]),
    observaciones: new FormControl('', [Validators.maxLength(255)]),
  });
  readonly pago = crearFormDatosPago();

  get f() {
    return this.form.controls;
  }

  /** Con cantidad: horas extra o dominicales. */
  get conCantidad(): boolean {
    return this.f.tipoIngreso.value !== 'OTRO_INGRESO';
  }

  /** Lo que sale de caja/banco (líquido, tras los descuentos de ley). */
  get liquido(): number {
    return num(this.calculo()?.liquidoPagable);
  }

  /** Valor de los parámetros de planilla para el tipo elegido. */
  private sugeridoDe(r: CalculoBoleta | null): number {
    const e = r?.explicacion ?? {};
    return num(this.f.tipoIngreso.value === 'HORAS_EXTRA' ? e['valorHoraExtraSugerido'] : e['valorDominicalSugerido']);
  }

  ngOnInit(): void {
    const hoy = ahoraServidor();
    this.f.fechaDesde.setValue(new Date(hoy.getFullYear(), hoy.getMonth() - 1, hoy.getDate()));

    // Textos libres: mayúsculas (directiva) y sin caracteres especiales.
    for (const c of [this.f.concepto, this.f.observaciones]) {
      c.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
        const limpio = (v ?? '').toUpperCase().replace(CARACTERES_NO_PERMITIDOS, '');
        if (limpio !== v) c.setValue(limpio, { emitEvent: false });
      });
    }
    // Al cambiar de tipo, la cantidad y el valor ya no aplican.
    this.f.tipoIngreso.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.f.cantidad.setValue(null, { emitEvent: false });
      this.f.valorUnitario.setValue(null, { emitEvent: false });
      this.f.monto.setValue(null, { emitEvent: false });
    });
    // Cualquier cambio que influya en el cálculo lo vuelve a pedir al back.
    const c = this.f;
    merge(
      c.idPersona.valueChanges, c.tipoIngreso.valueChanges, c.fechaDesde.valueChanges,
      c.fechaHasta.valueChanges, c.cantidad.valueChanges, c.valorUnitario.valueChanges, c.monto.valueChanges,
    )
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.calcular());

    cargarPersonalInterno(this.personaService).subscribe({
      next: (lista) => {
        this.personal.set(lista);
        if (this.data.idPersona) this.f.idPersona.setValue(this.data.idPersona);
      },
      error: () => this.personal.set([]),
    });
  }

  /** Pide la vista previa. Sin cantidad/monto todavía, igual trae los
   *  valores sugeridos (con cantidad 1 de referencia). */
  private calcular(): void {
    const v = this.form.getRawValue();
    if (!v.idPersona || !v.fechaDesde || !v.fechaHasta) {
      this.calculo.set(null);
      return;
    }
    const sinDatos = this.conCantidad ? !(num(v.cantidad) > 0) : !(num(v.monto) > 0);
    const body = {
      idPersona: v.idPersona,
      fechaDesde: formatFechaIso(v.fechaDesde),
      fechaHasta: formatFechaIso(v.fechaHasta),
      tipoIngreso: v.tipoIngreso,
      ...(this.conCantidad
        ? {
            cantidad: sinDatos ? 1 : num(v.cantidad),
            ...(this.hayValor() ? { valorUnitario: num(v.valorUnitario) } : {}),
          }
        : { monto: sinDatos ? 1 : num(v.monto) }),
    };
    this.calculando.set(true);
    this.planillaService.calcularComplementario(body).subscribe({
      next: (r) => {
        this.calculando.set(false);
        this.errorCalculo.set(null);
        // Valor vacío: se completa con el de los parámetros (sin recalcular).
        if (this.conCantidad && !this.hayValor()) {
          const sugerido = this.sugeridoDe(r);
          if (sugerido > 0) this.f.valorUnitario.setValue(sugerido, { emitEvent: false });
        }
        // Con datos de referencia solo sirve para los valores sugeridos.
        this.calculo.set(sinDatos ? { ...r, liquidoPagable: 0, totalGanado: 0, totalDescuentosLey: 0 } : r);
      },
      error: (err) => {
        this.calculando.set(false);
        this.calculo.set(null);
        this.errorCalculo.set(err?.error?.message ?? 'No se pudo calcular el pago');
      },
    });
  }

  private hayValor(): boolean {
    const v = this.f.valorUnitario.value;
    return v != null && String(v).trim() !== '';
  }

  /** "PAGO DE HORAS EXTRA - 3 SEPTIEMBRE A 3 OCTUBRE 2026" (si no se escribe otro). */
  private conceptoPorDefecto(): string {
    const v = this.form.getRawValue();
    const que = { HORAS_EXTRA: 'HORAS EXTRA', DOMINICALES: 'DOMINICALES', OTRO_INGRESO: 'OTROS INGRESOS' }[v.tipoIngreso];
    const d = v.fechaDesde!;
    const h = v.fechaHasta!;
    const txt = (x: Date, anio: boolean) => `${x.getDate()} ${MESES[x.getMonth()]}${anio ? ` ${x.getFullYear()}` : ''}`;
    return `PAGO DE ${que} - ${txt(d, d.getFullYear() !== h.getFullYear())} A ${txt(h, true)}`;
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  emitir(): void {
    if (this.form.invalid || this.pago.invalid) {
      this.form.markAllAsTouched();
      this.pago.markAllAsTouched();
      avisarCamposPendientes(this.snackBar);
      return;
    }
    const v = this.form.getRawValue();
    if (this.conCantidad ? !(num(v.cantidad) > 0) : !(num(v.monto) > 0)) {
      this.snackBar.open(
        this.conCantidad ? 'Indica la cantidad.' : 'Indica el monto a pagar.',
        'Cerrar',
        { duration: 4000 },
      );
      return;
    }
    if (v.fechaDesde! > v.fechaHasta!) {
      this.snackBar.open('La fecha desde no puede ser posterior a la fecha hasta.', 'Cerrar', { duration: 4000 });
      return;
    }
    if (!this.calculo() || this.calculando()) {
      this.snackBar.open('Espera a que termine el cálculo.', 'Cerrar', { duration: 3000 });
      return;
    }
    const liquido = this.liquido;
    const error = errorDatosPago(this.pago, liquido);
    if (error) {
      this.snackBar.open(error, 'Cerrar', { duration: 5000 });
      return;
    }

    const request: EmitirComplementarioRequest = {
      ...leerDatosPago(this.pago, liquido),
      idPersona: v.idPersona!,
      fechaDesde: formatFechaIso(v.fechaDesde!),
      fechaHasta: formatFechaIso(v.fechaHasta!),
      fechaPago: formatFechaIso(v.fechaPago!),
      tipoIngreso: v.tipoIngreso,
      concepto: (v.concepto ?? '').trim() || this.conceptoPorDefecto(),
    };
    if (this.conCantidad) {
      request.cantidad = num(v.cantidad);
      if (this.hayValor()) request.valorUnitario = num(v.valorUnitario);
    } else {
      request.monto = num(v.monto);
    }
    const obs = (v.observaciones ?? '').trim();
    if (obs) request.observaciones = obs;

    this.guardando.set(true);
    this.planillaService.emitirComplementario(request).subscribe({
      next: (boleta) => {
        this.guardando.set(false);
        this.snackBar.open(`Pago complementario registrado (boleta N° ${boleta.numero})`, 'Cerrar', { duration: 4000 });
        this.dialogRef.close(boleta);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err?.error?.message ?? 'No se pudo registrar el pago complementario', 'Cerrar', {
          duration: 6000,
        });
      },
    });
  }
}
