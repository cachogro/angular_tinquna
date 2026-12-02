// src/app/pages/configurations/parametricas/planilla/planilla-config-dialog.component.ts
// Panel "Sueldos y planillas" de Paramétricas: parámetros (salario mínimo,
// recargo de horas extra...), descuentos y aportes con su porcentaje,
// escalas por antigüedad (bono y vacaciones) y tipos de contrato con lo que
// les corresponde por defecto. Los cambios rigen para las boletas que se
// emitan después; las ya emitidas guardan su propia copia.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { ParametricaDialogShellComponent } from '../shared/parametrica-dialog-shell.component';
import {
  BeneficioPlanilla,
  CHECKS_PLANILLA,
  ChecksPlanilla,
  ConceptoPlanilla,
  ConfiguracionPlanilla,
  DatosEmpleador,
  HorarioTrabajo,
  TipoContrato,
  TipoEscalaPlanilla,
} from '../../../contabilidad/models/planilla.models';
import { PlanillaService } from '../../../contabilidad/services/planilla.service';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { fechaBoliviaAInputDate, fechaInputAIso } from 'src/app/shared/utils/fecha-bolivia.util';

interface DiaEditable {
  diaSemana: number;
  laborable: boolean;
  continuo: boolean;
  horaIngreso: string;
  horaSalidaAlmuerzo: string;
  horaRetornoAlmuerzo: string;
  horaSalida: string;
}

interface TramoEditable {
  aniosDesde: number | null;
  aniosHasta: number | null;
  valor: number | null;
}

/** Explicación (tooltip) de los parámetros que no se entienden solo con la descripción. */
const AYUDA_PARAMETROS: Record<string, string> = {
  MODO_DESCUENTO_ATRASO:
    'Cómo se descuentan los minutos de atraso y salida antes de hora del mes.\n\n' +
    '1 = Proporcional: se descuenta el tiempo exacto.\n' +
    'Valor del minuto = salario / días del mes / horas de jornada / 60, ' +
    'multiplicado por el "factor de descuento de atraso".\n' +
    'Ej.: sueldo Bs 3.000 y 45 min → 45 × Bs 0,21 = Bs 9,38.\n\n' +
    '2 = Escala: los minutos acumulados se buscan en la escala "Atrasos (modo escala)" ' +
    '(pestaña Escalas), que indica cuántos días de haber se descuentan.\n' +
    'Ej.: tramo 31–60 min = 0,5 día → sueldo Bs 3.000: Bs 50.\n' +
    'Si la escala está vacía no se descuenta nada.',
};

@Component({
  selector: 'app-planilla-config-dialog',
  standalone: true,
  imports: [
    FechaInputDirective,
    MatDatepickerModule,
    EnteroInputDirective,
    MontoInputDirective,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatTabsModule,
    MatProgressSpinnerModule,
    ParametricaDialogShellComponent,
  ],
  templateUrl: './planilla-config-dialog.component.html',
  styleUrl: './planilla-config-dialog.component.scss',
})
export class PlanillaConfigDialogComponent implements OnInit {
  private readonly planillaService = inject(PlanillaService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  readonly checks = CHECKS_PLANILLA;
  readonly ayudaParametros = AYUDA_PARAMETROS;
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly config = signal<ConfiguracionPlanilla | null>(null);

  /** Valores editados de los parámetros, por código. */
  valores: Record<string, number | null> = {};
  tramosBono: TramoEditable[] = [];
  tramosVacacion: TramoEditable[] = [];
  tramosAtraso: TramoEditable[] = [];

  /** Las tablas de la pestaña Escalas (se arman de nuevo al recargar). */
  get escalas(): { tipo: TipoEscalaPlanilla; titulo: string; unidad: string; rango: string; lista: TramoEditable[] }[] {
    return [
      { tipo: 'BONO_ANTIGUEDAD', titulo: 'Bono de antigüedad', unidad: '% sobre la base', rango: 'años', lista: this.tramosBono },
      { tipo: 'VACACION', titulo: 'Vacaciones', unidad: 'días hábiles por año', rango: 'años', lista: this.tramosVacacion },
      { tipo: 'ATRASO', titulo: 'Atrasos (modo escala)', unidad: 'días de haber a descontar', rango: 'minutos del mes', lista: this.tramosAtraso },
    ];
  }

  private listaEscala(tipo: TipoEscalaPlanilla): TramoEditable[] {
    return tipo === 'BONO_ANTIGUEDAD' ? this.tramosBono : tipo === 'VACACION' ? this.tramosVacacion : this.tramosAtraso;
  }

  readonly conceptosActivos = computed(() => (this.config()?.conceptos ?? []).filter((c) => c.activo !== false));

  // ---------------------------------------------------------- concepto
  conceptoEditando: ConceptoPlanilla | null = null;
  readonly conceptoForm = new FormGroup({
    codigo: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(40), Validators.pattern(/^[A-Z0-9_]*$/)] }),
    nombre: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(120)] }),
    tipo: new FormControl<'DESCUENTO_LABORAL' | 'APORTE_PATRONAL'>('DESCUENTO_LABORAL', { nonNullable: true }),
    entidad: new FormControl('GESTORA', { nonNullable: true, validators: [Validators.required, Validators.maxLength(30)] }),
    porcentaje: new FormControl<number | null>(null, [Validators.required, Validators.min(0), Validators.max(100)]),
    montoDesde: new FormControl<number | null>(0, [Validators.min(0)]),
    orden: new FormControl<number | null>(0),
  });

  // ---------------------------------------------- beneficios (lactancia...)
  beneficioEditando: BeneficioPlanilla | null = null;
  readonly beneficioForm = new FormGroup({
    nombre: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(3), Validators.maxLength(80)] }),
    tipoValor: new FormControl<'PORCENTAJE' | 'MONTO'>('PORCENTAJE', { nonNullable: true }),
    porcentaje: new FormControl<number | null>(100, [Validators.min(0)]),
    monto: new FormControl<number | null>(null, [Validators.min(0)]),
    meses: new FormControl<number | null>(1, [Validators.required, Validators.min(1), Validators.max(120)]),
    cotiza: new FormControl(false, { nonNullable: true }),
    descripcion: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(255)] }),
  });

  // ------------------------------------------------- datos del empleador
  readonly empleadorForm = new FormGroup({
    razonSocial: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(150)] }),
    nit: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    ruex: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    nim: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    sucursal: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(60)] }),
    puntoVenta: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(10)] }),
    direccion: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] }),
    telefono: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
    ciudad: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(60)] }),
    numeroEmpleadorMteps: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(40)] }),
    numeroEmpleadorCns: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(40)] }),
    representanteLegal: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(150)] }),
    ciRepresentanteLegal: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(30)] }),
  });

  // ---------------------------------------------------- tipo de contrato
  tipoEditando: TipoContrato | null = null;
  conceptosTipo = new Set<number>();
  readonly tipoForm = new FormGroup({
    descripcion: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(80)] }),
    aplicaBonoAntiguedad: new FormControl(false, { nonNullable: true }),
    aplicaHorasExtra: new FormControl(false, { nonNullable: true }),
    aplicaAguinaldo: new FormControl(false, { nonNullable: true }),
    aplicaVacaciones: new FormControl(false, { nonNullable: true }),
    aplicaIndemnizacion: new FormControl(false, { nonNullable: true }),
    aplicaDesahucio: new FormControl(false, { nonNullable: true }),
  });

  ngOnInit(): void {
    for (const c of [
      this.conceptoForm.controls.codigo,
      this.conceptoForm.controls.entidad,
      this.tipoForm.controls.descripcion,
      this.beneficioForm.controls.nombre,
      this.beneficioForm.controls.descripcion,
    ]) {
      c.valueChanges.subscribe((v) => {
        const up = (v ?? '').toUpperCase();
        if (up !== v) c.setValue(up, { emitEvent: false });
      });
    }
    this.cargar();
  }

  private cargar(): void {
    this.cargando.set(true);
    this.planillaService.configuracion().subscribe({
      next: (c) => {
        this.config.set(c);
        this.valores = Object.fromEntries(c.parametros.map((p) => [p.codigo, Number(p.valor)]));
        this.tramosBono = this.aEditables(c.escalas.bonoAntiguedad);
        this.tramosVacacion = this.aEditables(c.escalas.vacacion);
        this.tramosAtraso = this.aEditables(c.escalas.atraso ?? []);
        this.aplicarEmpleador(c.empleador);
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.snackBar.open(this.mensaje(err, 'No se pudo cargar la configuración'), 'Cerrar', { duration: 4000 });
      },
    });
  }

  private aEditables(tramos: { aniosDesde: number; aniosHasta: number | null; valor: string | number }[]): TramoEditable[] {
    return tramos.map((t) => ({ aniosDesde: t.aniosDesde, aniosHasta: t.aniosHasta ?? null, valor: Number(t.valor) }));
  }

  // -------------------------------------------------------------- parámetros
  guardarParametros(): void {
    const c = this.config();
    if (!c) return;
    const cambios = c.parametros
      .filter((p) => this.valores[p.codigo] != null && Number(this.valores[p.codigo]) !== Number(p.valor))
      .map((p) => ({ codigo: p.codigo, valor: Number(this.valores[p.codigo]) }));
    if (!cambios.length) {
      this.snackBar.open('No hay cambios en los parámetros.', 'Cerrar', { duration: 3000 });
      return;
    }
    if (cambios.some((x) => !(x.valor >= 0))) {
      this.snackBar.open('Los valores no pueden ser negativos.', 'Cerrar', { duration: 3000 });
      return;
    }
    this.confirmar('Guardar parámetros', `¿Guardar ${cambios.length} parámetro(s)? Rige para las boletas que se emitan desde ahora.`, () => {
      this.guardando.set(true);
      this.planillaService.guardarParametros(cambios).subscribe({
        next: () => this.listo('Parámetros guardados'),
        error: (err) => this.falla(err),
      });
    });
  }

  // ------------------------------------------------- datos del empleador
  private aplicarEmpleador(e?: DatosEmpleador): void {
    this.empleadorForm.reset({
      razonSocial: e?.razonSocial ?? '',
      nit: e?.nit ?? '',
      ruex: e?.ruex ?? '',
      nim: e?.nim ?? '',
      sucursal: e?.sucursal ?? '',
      puntoVenta: e?.puntoVenta ?? '',
      direccion: e?.direccion ?? '',
      telefono: e?.telefono ?? '',
      ciudad: e?.ciudad ?? '',
      numeroEmpleadorMteps: e?.numeroEmpleadorMteps ?? '',
      numeroEmpleadorCns: e?.numeroEmpleadorCns ?? '',
      representanteLegal: e?.representanteLegal ?? '',
      ciRepresentanteLegal: e?.ciRepresentanteLegal ?? '',
    });
  }

  guardarEmpleador(): void {
    if (this.empleadorForm.invalid) {
      this.empleadorForm.markAllAsTouched();
      return;
    }
    const v = this.empleadorForm.getRawValue();
    const texto = (x: string) => x.trim().toUpperCase() || null;
    this.guardando.set(true);
    this.planillaService
      .guardarDatosEmpleador({
        razonSocial: v.razonSocial.trim().toUpperCase(),
        nit: texto(v.nit),
        ruex: texto(v.ruex),
        nim: texto(v.nim),
        sucursal: texto(v.sucursal),
        puntoVenta: texto(v.puntoVenta),
        direccion: texto(v.direccion),
        telefono: texto(v.telefono),
        ciudad: texto(v.ciudad),
        numeroEmpleadorMteps: texto(v.numeroEmpleadorMteps),
        numeroEmpleadorCns: texto(v.numeroEmpleadorCns),
        representanteLegal: texto(v.representanteLegal),
        ciRepresentanteLegal: texto(v.ciRepresentanteLegal),
      })
      .subscribe({
        next: () => this.listo('Datos del empleador guardados'),
        error: (err) => this.falla(err),
      });
  }

  // ------------------------------------------------- descuentos y aportes
  editarConcepto(c: ConceptoPlanilla): void {
    this.conceptoEditando = c;
    this.conceptoForm.reset({
      codigo: c.codigo,
      nombre: c.nombre,
      tipo: c.tipo,
      entidad: c.entidad,
      porcentaje: Number(c.porcentaje),
      montoDesde: Number(c.montoDesde),
      orden: c.orden,
    });
  }

  limpiarConcepto(): void {
    this.conceptoEditando = null;
    this.conceptoForm.reset({ codigo: '', nombre: '', tipo: 'DESCUENTO_LABORAL', entidad: 'GESTORA', porcentaje: null, montoDesde: 0, orden: 0 });
  }

  guardarConcepto(): void {
    if (this.conceptoForm.invalid) {
      this.conceptoForm.markAllAsTouched();
      return;
    }
    const v = this.conceptoForm.getRawValue();
    this.guardando.set(true);
    this.planillaService
      .guardarConcepto({
        id: this.conceptoEditando?.id,
        codigo: v.codigo.trim(),
        nombre: v.nombre.trim(),
        tipo: v.tipo,
        entidad: v.entidad.trim(),
        porcentaje: Number(v.porcentaje),
        montoDesde: Number(v.montoDesde ?? 0),
        orden: Number(v.orden ?? 0),
      })
      .subscribe({
        next: () => {
          this.limpiarConcepto();
          this.listo('Concepto guardado');
        },
        error: (err) => this.falla(err),
      });
  }

  cambiarEstadoConcepto(c: ConceptoPlanilla): void {
    const activo = c.activo !== false;
    this.confirmar(
      activo ? 'Desactivar concepto' : 'Activar concepto',
      activo
        ? `¿Desactivar "${c.nombre}"? Deja de calcularse en las boletas nuevas aunque la persona lo tenga marcado.`
        : `¿Activar "${c.nombre}"?`,
      () =>
        this.planillaService.cambiarEstadoConcepto(c.id, !activo).subscribe({
          next: () => this.listo(activo ? 'Concepto desactivado' : 'Concepto activado'),
          error: (err) => this.falla(err),
        }),
    );
  }

  // ---------------------------------------------- beneficios (lactancia...)
  /** "100% del salario" o "Bs 500,00". */
  importeBeneficio(b: BeneficioPlanilla): string {
    if (b.porcentaje != null) return `${+b.porcentaje}% del salario`;
    return `Bs ${Number(b.monto ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  editarBeneficio(b: BeneficioPlanilla): void {
    this.beneficioEditando = b;
    this.beneficioForm.reset({
      nombre: b.nombre,
      tipoValor: b.porcentaje != null ? 'PORCENTAJE' : 'MONTO',
      porcentaje: b.porcentaje != null ? Number(b.porcentaje) : null,
      monto: b.monto != null ? Number(b.monto) : null,
      meses: b.meses,
      cotiza: b.cotiza,
      descripcion: b.descripcion ?? '',
    });
  }

  limpiarBeneficio(): void {
    this.beneficioEditando = null;
    this.beneficioForm.reset({ porcentaje: 100, monto: null, meses: 1 });
  }

  guardarBeneficio(): void {
    const v = this.beneficioForm.getRawValue();
    const porPorcentaje = v.tipoValor === 'PORCENTAJE';
    const valor = porPorcentaje ? v.porcentaje : v.monto;
    if (this.beneficioForm.invalid || !(Number(valor) > 0) || !(Number(v.meses) >= 1)) {
      this.beneficioForm.markAllAsTouched();
      this.snackBar.open(
        `Completa el nombre, ${porPorcentaje ? 'el porcentaje' : 'el monto'} (mayor a 0) y los meses.`,
        'Cerrar',
        { duration: 3500 },
      );
      return;
    }
    this.guardando.set(true);
    this.planillaService
      .guardarBeneficio({
        id: this.beneficioEditando?.id,
        nombre: v.nombre.trim(),
        porcentaje: porPorcentaje ? Number(v.porcentaje) : null,
        monto: porPorcentaje ? null : Number(v.monto),
        meses: Number(v.meses),
        cotiza: v.cotiza,
        descripcion: v.descripcion.trim() || null,
      })
      .subscribe({
        next: () => {
          this.limpiarBeneficio();
          this.listo('Beneficio guardado (lo ya asignado a las personas no cambia)');
        },
        error: (err) => this.falla(err),
      });
  }

  cambiarEstadoBeneficio(b: BeneficioPlanilla): void {
    const activo = b.activo !== false;
    this.confirmar(
      activo ? 'Desactivar beneficio' : 'Activar beneficio',
      activo
        ? `¿Desactivar "${b.nombre}"? Ya no se podrá asignar; lo ya asignado a las personas se sigue pagando.`
        : `¿Activar "${b.nombre}"?`,
      () =>
        this.planillaService.cambiarEstadoBeneficio(b.id, !activo).subscribe({
          next: () => this.listo(activo ? 'Beneficio desactivado' : 'Beneficio activado'),
          error: (err) => this.falla(err),
        }),
    );
  }

  // --------------------------------------------------------------- escalas
  agregarTramo(tipo: TipoEscalaPlanilla): void {
    const lista = this.listaEscala(tipo);
    const ultimo = lista[lista.length - 1];
    lista.push({ aniosDesde: ultimo?.aniosHasta != null ? ultimo.aniosHasta + 1 : 0, aniosHasta: null, valor: null });
  }

  quitarTramo(tipo: TipoEscalaPlanilla, i: number): void {
    this.listaEscala(tipo).splice(i, 1);
  }

  guardarEscala(tipo: TipoEscalaPlanilla): void {
    const lista = this.listaEscala(tipo);
    if (lista.some((t) => t.aniosDesde == null || t.valor == null || `${t.valor}` === '')) {
      this.snackBar.open('Completa "desde" y el valor de cada tramo.', 'Cerrar', { duration: 3000 });
      return;
    }
    const tramos = lista.map((t) => ({
      aniosDesde: Number(t.aniosDesde),
      aniosHasta: t.aniosHasta == null || `${t.aniosHasta}` === '' ? null : Number(t.aniosHasta),
      valor: Number(t.valor),
    }));
    this.confirmar('Guardar escala', '¿Reemplazar la tabla completa con estos tramos?', () => {
      this.guardando.set(true);
      this.planillaService.guardarEscala(tipo, tramos).subscribe({
        next: () => this.listo('Escala guardada'),
        error: (err) => this.falla(err),
      });
    });
  }

  // ---------------------------------------------------- tipos de contrato
  editarTipo(t: TipoContrato): void {
    this.tipoEditando = t;
    this.tipoForm.reset({
      descripcion: t.descripcion,
      aplicaBonoAntiguedad: t.aplicaBonoAntiguedad,
      aplicaHorasExtra: t.aplicaHorasExtra,
      aplicaAguinaldo: t.aplicaAguinaldo,
      aplicaVacaciones: t.aplicaVacaciones,
      aplicaIndemnizacion: t.aplicaIndemnizacion,
      aplicaDesahucio: t.aplicaDesahucio,
    });
    this.conceptosTipo = new Set((t.conceptos ?? []).map((c) => c.id));
  }

  limpiarTipo(): void {
    this.tipoEditando = null;
    this.tipoForm.reset();
    this.conceptosTipo = new Set();
  }

  alternarConceptoTipo(id: number, valor: boolean): void {
    if (valor) this.conceptosTipo.add(id);
    else this.conceptosTipo.delete(id);
  }

  guardarTipo(): void {
    if (this.tipoForm.invalid) {
      this.tipoForm.markAllAsTouched();
      return;
    }
    const v = this.tipoForm.getRawValue();
    const checks = Object.fromEntries(this.checks.map((ch) => [ch.clave, v[ch.clave]])) as unknown as ChecksPlanilla;
    this.guardando.set(true);
    this.planillaService
      .guardarTipoContrato({
        id: this.tipoEditando?.id,
        descripcion: v.descripcion.trim(),
        ...checks,
        idsConceptos: [...this.conceptosTipo],
      })
      .subscribe({
        next: () => {
          this.limpiarTipo();
          this.listo('Tipo de contrato guardado (las personas ya configuradas no cambian)');
        },
        error: (err) => this.falla(err),
      });
  }

  cambiarEstadoTipo(t: TipoContrato): void {
    const activo = t.activo !== false;
    this.confirmar(activo ? 'Desactivar tipo de contrato' : 'Activar tipo de contrato', `¿${activo ? 'Desactivar' : 'Activar'} "${t.descripcion}"?`, () =>
      this.planillaService.cambiarEstadoTipoContrato(t.id, !activo).subscribe({
        next: () => this.listo(activo ? 'Tipo de contrato desactivado' : 'Tipo de contrato activado'),
        error: (err) => this.falla(err),
      }),
    );
  }

  resumenChecks(t: TipoContrato): string {
    const si = this.checks.filter((ch) => t[ch.clave]).map((ch) => ch.etiqueta);
    return si.length ? si.join(', ') : 'Ninguno';
  }

  // --------------------------------------------------------------- horarios
  readonly nombresDia = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  horarioEditando: HorarioTrabajo | null = null;
  horario = this.horarioVacio();

  /** Horarios base (no de temporada), para elegir a cuál reemplaza el de invierno. */
  get horariosBase(): HorarioTrabajo[] {
    return (this.config()?.horarios ?? []).filter((h) => !h.idHorarioReemplaza && h.id !== this.horarioEditando?.id);
  }

  private horarioVacio() {
    return {
      descripcion: '',
      temporada: false,
      idHorarioReemplaza: null as number | null,
      vigenciaDesde: null as Date | null,
      vigenciaHasta: null as Date | null,
      observaciones: '',
      // Lunes a viernes discontinuo; sábado medio día (continuo); domingo libre.
      dias: [1, 2, 3, 4, 5, 6, 7].map(
        (d): DiaEditable => ({
          diaSemana: d,
          laborable: d <= 6,
          continuo: d === 6,
          horaIngreso: '08:30',
          horaSalidaAlmuerzo: '12:30',
          horaRetornoAlmuerzo: '14:30',
          horaSalida: d === 6 ? '12:30' : '18:30',
        }),
      ),
    };
  }

  private hhmm(h: string | null | undefined): string {
    return h ? h.slice(0, 5) : '';
  }

  editarHorario(h: HorarioTrabajo): void {
    this.horarioEditando = h;
    const base = this.horarioVacio();
    this.horario = {
      descripcion: h.descripcion,
      temporada: !!h.idHorarioReemplaza,
      idHorarioReemplaza: h.idHorarioReemplaza ?? null,
      vigenciaDesde: fechaBoliviaAInputDate(h.vigenciaDesde),
      vigenciaHasta: fechaBoliviaAInputDate(h.vigenciaHasta),
      observaciones: h.observaciones ?? '',
      dias: base.dias.map((d) => {
        const x = h.dias.find((y) => y.diaSemana === d.diaSemana);
        if (!x) return { ...d, laborable: false };
        return {
          diaSemana: d.diaSemana,
          laborable: true,
          continuo: !x.horaSalidaAlmuerzo,
          horaIngreso: this.hhmm(x.horaIngreso),
          horaSalidaAlmuerzo: this.hhmm(x.horaSalidaAlmuerzo) || '12:30',
          horaRetornoAlmuerzo: this.hhmm(x.horaRetornoAlmuerzo) || '14:30',
          horaSalida: this.hhmm(x.horaSalida),
        };
      }),
    };
  }

  limpiarHorario(): void {
    this.horarioEditando = null;
    this.horario = this.horarioVacio();
  }

  /**
   * Copia las horas de un día a los demás días laborables. Desde un día de
   * lunes a viernes no toca sábado ni domingo (suelen ser medio día o libres);
   * desde sábado o domingo, copia a todos.
   */
  copiarDia(d: DiaEditable): void {
    const soloSemana = d.diaSemana <= 5;
    for (const x of this.horario.dias) {
      if (x === d || !x.laborable || (soloSemana && x.diaSemana > 5)) continue;
      x.continuo = d.continuo;
      x.horaIngreso = d.horaIngreso;
      x.horaSalidaAlmuerzo = d.horaSalidaAlmuerzo;
      x.horaRetornoAlmuerzo = d.horaRetornoAlmuerzo;
      x.horaSalida = d.horaSalida;
    }
  }

  guardarHorario(): void {
    const h = this.horario;
    if (!h.descripcion.trim()) {
      this.snackBar.open('Escribe la descripción del horario.', 'Cerrar', { duration: 3000 });
      return;
    }
    const dias = h.dias.filter((d) => d.laborable);
    const incompleto = dias.some(
      (d) => !d.horaIngreso || !d.horaSalida || (!d.continuo && (!d.horaSalidaAlmuerzo || !d.horaRetornoAlmuerzo)),
    );
    if (incompleto) {
      this.snackBar.open('Completa las horas de cada día laborable.', 'Cerrar', { duration: 3000 });
      return;
    }
    this.guardando.set(true);
    this.planillaService
      .guardarHorario({
        id: this.horarioEditando?.id,
        descripcion: h.descripcion.trim(),
        idHorarioReemplaza: h.temporada ? h.idHorarioReemplaza : null,
        vigenciaDesde: h.temporada ? fechaInputAIso(h.vigenciaDesde) || null : null,
        vigenciaHasta: h.temporada ? fechaInputAIso(h.vigenciaHasta) || null : null,
        observaciones: h.observaciones.trim() || undefined,
        dias: dias.map((d) => ({
          diaSemana: d.diaSemana,
          horaIngreso: d.horaIngreso,
          horaSalidaAlmuerzo: d.continuo ? null : d.horaSalidaAlmuerzo,
          horaRetornoAlmuerzo: d.continuo ? null : d.horaRetornoAlmuerzo,
          horaSalida: d.horaSalida,
        })),
      })
      .subscribe({
        next: () => {
          this.limpiarHorario();
          this.listo('Horario guardado');
        },
        error: (err) => this.falla(err),
      });
  }

  cambiarEstadoHorario(h: HorarioTrabajo): void {
    const activo = h.activo !== false;
    this.confirmar(activo ? 'Desactivar horario' : 'Activar horario', `¿${activo ? 'Desactivar' : 'Activar'} "${h.descripcion}"?`, () =>
      this.planillaService.cambiarEstadoHorario(h.id, !activo).subscribe({
        next: () => this.listo(activo ? 'Horario desactivado' : 'Horario activado'),
        error: (err) => this.falla(err),
      }),
    );
  }

  /** "Lun–Vie 08:30–12:30 / 14:30–18:30 · Sáb 08:30–12:30 (continuo)": agrupa días iguales seguidos. */
  resumenHorario(h: HorarioTrabajo): string {
    const corto = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const texto = (d: HorarioTrabajo['dias'][number]) =>
      d.horaSalidaAlmuerzo
        ? `${this.hhmm(d.horaIngreso)}–${this.hhmm(d.horaSalidaAlmuerzo)} / ${this.hhmm(d.horaRetornoAlmuerzo)}–${this.hhmm(d.horaSalida)}`
        : `${this.hhmm(d.horaIngreso)}–${this.hhmm(d.horaSalida)} (continuo)`;
    const grupos: { desde: number; hasta: number; texto: string }[] = [];
    for (const d of [...h.dias].sort((a, b) => a.diaSemana - b.diaSemana)) {
      const t = texto(d);
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && ultimo.texto === t && ultimo.hasta === d.diaSemana - 1) ultimo.hasta = d.diaSemana;
      else grupos.push({ desde: d.diaSemana, hasta: d.diaSemana, texto: t });
    }
    return (
      grupos.map((g) => `${corto[g.desde]}${g.hasta !== g.desde ? '–' + corto[g.hasta] : ''} ${g.texto}`).join(' · ') ||
      'Sin días laborables'
    );
  }

  // ---------------------------------------------------------------- helpers
  private confirmar(title: string, message: string, accion: () => void): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: { title, message, confirmLabel: 'Confirmar', cancelLabel: 'Cancelar', tone: 'default', icon: 'save' },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (ok) accion();
      });
  }

  private listo(mensaje: string): void {
    this.guardando.set(false);
    this.snackBar.open(mensaje, 'Cerrar', { duration: 3000 });
    this.cargar();
  }

  private falla(err: any): void {
    this.guardando.set(false);
    this.snackBar.open(this.mensaje(err, 'Ocurrió un error al guardar'), 'Cerrar', { duration: 5000 });
  }

  private mensaje(err: any, porDefecto: string): string {
    const msg = err?.error?.message;
    return (Array.isArray(msg) ? msg.join(', ') : msg) ?? porDefecto;
  }
}
