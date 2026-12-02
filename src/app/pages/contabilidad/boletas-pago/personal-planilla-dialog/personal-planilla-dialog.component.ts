// src/app/pages/contabilidad/boletas-pago/personal-planilla-dialog/personal-planilla-dialog.component.ts
// Configuración de sueldo de cada persona del personal interno (qué le
// corresponde y qué no) y su registro de vacaciones. El tipo de contrato
// solo propone valores por defecto: cada check y cada descuento/aporte se
// puede cambiar por persona.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import {
  AsistenciaPeriodo,
  BeneficioPlanilla,
  EstadoPersonalBeneficio,
  PersonalBeneficio,
  DiaAsistencia,
  HorarioTrabajo,
  CHECKS_PLANILLA,
  ChecksPlanilla,
  GuardarPersonalPlanillaRequest,
  PersonalPlanillaDetalle,
  PersonalPlanillaResumen,
  SaldoVacaciones,
  TipoContrato,
  Vacacion,
} from '../../models/planilla.models';
import { PlanillaService } from '../../services/planilla.service';
import { fechaFmt, formatFechaIso, num } from '../../components/personal-interno.util';

import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
import { MesFieldComponent } from 'src/app/shared/components/mes-field/mes-field.component';
import { fechaInputAIso } from 'src/app/shared/utils/fecha-bolivia.util';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';
export interface PersonalPlanillaDialogData {
  idPersona?: string | null;
  /** Solo la persona de `idPersona`, sin la lista lateral (desde el listado de personal interno). */
  soloPersona?: boolean;
}

/** Fila editable de la grilla de asistencia ("HH:MM" o ''). */
interface FilaAsistencia {
  dia: DiaAsistencia;
  horaIngreso: string;
  horaSalidaAlmuerzo: string;
  horaRetornoAlmuerzo: string;
  horaSalida: string;
  falta: boolean;
  justificado: boolean;
  justificacion: string;
  editado: boolean;
}

@Component({
  selector: 'app-personal-planilla-dialog',
  standalone: true,
  imports: [
    MayusculasDirective,
    MesFieldComponent,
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
    MatDatepickerModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
  ],
  templateUrl: './personal-planilla-dialog.component.html',
  styleUrl: './personal-planilla-dialog.component.scss',
})
export class PersonalPlanillaDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<PersonalPlanillaDialogComponent>);
  private readonly data = inject<PersonalPlanillaDialogData | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly planillaService = inject(PlanillaService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  readonly checks = CHECKS_PLANILLA;
  readonly soloPersona = !!this.data?.soloPersona && !!this.data?.idPersona;

  readonly cargandoLista = signal(true);
  readonly personal = signal<PersonalPlanillaResumen[]>([]);
  readonly tiposContrato = signal<TipoContrato[]>([]);
  readonly seleccionado = signal<string | null>(null);
  readonly detalle = signal<PersonalPlanillaDetalle | null>(null);
  readonly cargandoDetalle = signal(false);
  readonly guardando = signal(false);
  readonly vacaciones = signal<SaldoVacaciones | null>(null);
  readonly registrandoVacacion = signal(false);
  /** ids de conceptos marcados en el formulario. */
  readonly marcados = signal<Set<number>>(new Set());

  readonly laborales = computed(() => (this.detalle()?.conceptos ?? []).filter((c) => c.tipo === 'DESCUENTO_LABORAL'));
  readonly patronales = computed(() => (this.detalle()?.conceptos ?? []).filter((c) => c.tipo === 'APORTE_PATRONAL'));
  readonly tiposActivos = computed(() => this.tiposContrato().filter((t) => t.activo !== false));

  readonly horarios = signal<HorarioTrabajo[]>([]);
  /** Horarios base activos (los de temporada se aplican solos). */
  readonly horariosBase = computed(() => this.horarios().filter((h) => !h.idHorarioReemplaza && h.activo !== false));

  // ---------------------------------------------------------- asistencia
  mesAsistencia = fechaInputAIso(ahoraServidor()).slice(0, 7);
  readonly asistencia = signal<AsistenciaPeriodo | null>(null);
  readonly cargandoAsistencia = signal(false);
  readonly guardandoAsistencia = signal(false);
  filasAsistencia: FilaAsistencia[] = [];

  readonly form = new FormGroup({
    controlaAsistencia: new FormControl(false, { nonNullable: true }),
    // Descuentos a mano en la boleta: sin el check no aparecen.
    aplicaRcIva: new FormControl(false, { nonNullable: true }),
    aplicaOtrosDescuentosLey: new FormControl(false, { nonNullable: true }),
    idHorarioTrabajo: new FormControl<number | null>(null),
    idTipoContrato: new FormControl<number | null>(null),
    cargo: new FormControl('', [Validators.maxLength(100)]),
    nuaCua: new FormControl('', [Validators.maxLength(30)]),
    matriculaCns: new FormControl('', [Validators.maxLength(30)]),
    observaciones: new FormControl('', [Validators.maxLength(500)]),
    aplicaBonoAntiguedad: new FormControl(false, { nonNullable: true }),
    aplicaHorasExtra: new FormControl(false, { nonNullable: true }),
    aplicaAguinaldo: new FormControl(false, { nonNullable: true }),
    aplicaVacaciones: new FormControl(false, { nonNullable: true }),
    aplicaIndemnizacion: new FormControl(false, { nonNullable: true }),
    aplicaDesahucio: new FormControl(false, { nonNullable: true }),
  });

  // ------------------------------------------- beneficios (lactancia...)
  readonly etiquetaEstado: Record<EstadoPersonalBeneficio, string> = {
    POR_INICIAR: 'Por iniciar',
    VIGENTE: 'Vigente',
    CONCLUIDO: 'Concluido',
    ANULADO: 'Anulado',
  };
  readonly beneficiosCatalogo = signal<BeneficioPlanilla[]>([]);
  readonly beneficios = signal<PersonalBeneficio[]>([]);
  readonly guardandoBeneficio = signal(false);
  beneficioEditando: PersonalBeneficio | null = null;
  readonly beneficioForm = new FormGroup({
    idBeneficioPlanilla: new FormControl<number | null>(null),
    mesInicio: new FormControl(fechaInputAIso(ahoraServidor()).slice(0, 7), { nonNullable: true }),
    meses: new FormControl<number | null>(1),
    tipoValor: new FormControl<'PORCENTAJE' | 'MONTO'>('PORCENTAJE', { nonNullable: true }),
    porcentaje: new FormControl<number | null>(null),
    monto: new FormControl<number | null>(null),
    cotiza: new FormControl(false, { nonNullable: true }),
    observaciones: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(255)] }),
  });

  readonly vacacionForm = new FormGroup({
    tipo: new FormControl<'TOMADA' | 'AJUSTE'>('TOMADA', { nonNullable: true }),
    fechaDesde: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    fechaHasta: new FormControl<Date | null>(null),
    dias: new FormControl<number | null>(null, [Validators.required]),
    observaciones: new FormControl('', [Validators.maxLength(500)]),
  });

  fechaFmt = fechaFmt;
  num = num;

  ngOnInit(): void {
    for (const c of [
      this.form.controls.cargo,
      this.form.controls.observaciones,
      this.vacacionForm.controls.observaciones,
      this.beneficioForm.controls.observaciones,
    ]) {
      c.valueChanges.subscribe((v) => {
        if (typeof v !== 'string') return;
        const up = v.toUpperCase();
        if (up !== v) c.setValue(up, { emitEvent: false });
      });
    }
    // Persona sin configurar: al elegir contrato se proponen sus valores.
    this.form.controls.idTipoContrato.valueChanges.subscribe((id) => {
      if (!this.detalle()?.configurado && id) this.copiarDelContrato();
    });
    this.planillaService.configuracion().subscribe({
      next: (c) => {
        this.tiposContrato.set(c.tiposContrato);
        this.horarios.set(c.horarios ?? []);
        this.beneficiosCatalogo.set((c.beneficios ?? []).filter((b) => b.activo !== false));
      },
      error: () => this.tiposContrato.set([]),
    });
    this.cargarLista(this.data?.idPersona ?? null);
  }

  private cargarLista(seleccionar: string | null): void {
    this.cargandoLista.set(true);
    this.planillaService.listarPersonal().subscribe({
      next: (lista) => {
        this.personal.set(lista);
        this.cargandoLista.set(false);
        const id = seleccionar ?? this.seleccionado() ?? lista[0]?.id ?? null;
        if (id && id !== this.seleccionado()) this.seleccionar(id);
      },
      error: (err) => {
        this.cargandoLista.set(false);
        this.snackBar.open(this.mensaje(err, 'No se pudo cargar el personal'), 'Cerrar', { duration: 4000 });
      },
    });
  }

  seleccionar(idPersona: string): void {
    this.seleccionado.set(idPersona);
    this.cargandoDetalle.set(true);
    this.planillaService.obtenerPersonal(idPersona).subscribe({
      next: (d) => {
        this.aplicarDetalle(d);
        this.cargandoDetalle.set(false);
      },
      error: (err) => {
        this.cargandoDetalle.set(false);
        this.detalle.set(null);
        this.snackBar.open(this.mensaje(err, 'No se pudo cargar la configuración'), 'Cerrar', { duration: 4000 });
      },
    });
    this.cargarVacaciones(idPersona);
    this.cargarBeneficios(idPersona);
  }

  private aplicarDetalle(d: PersonalPlanillaDetalle): void {
    this.detalle.set(d);
    const c = d.configuracion;
    this.form.reset(
      {
        controlaAsistencia: c.controlaAsistencia,
        aplicaRcIva: c.aplicaRcIva ?? false,
        aplicaOtrosDescuentosLey: c.aplicaOtrosDescuentosLey ?? false,
        idHorarioTrabajo: c.idHorarioTrabajo,
        idTipoContrato: c.idTipoContrato,
        // Sin cargo guardado se propone el tipo con que se registró a la persona.
        cargo: c.cargo || (d.persona.tipos ?? []).join(', ').slice(0, 100),
        nuaCua: c.nuaCua ?? '',
        matriculaCns: c.matriculaCns ?? '',
        observaciones: c.observaciones ?? '',
        aplicaBonoAntiguedad: c.aplicaBonoAntiguedad,
        aplicaHorasExtra: c.aplicaHorasExtra,
        aplicaAguinaldo: c.aplicaAguinaldo,
        aplicaVacaciones: c.aplicaVacaciones,
        aplicaIndemnizacion: c.aplicaIndemnizacion,
        aplicaDesahucio: c.aplicaDesahucio,
      },
      { emitEvent: false },
    );
    this.marcados.set(new Set(d.conceptos.filter((x) => x.aplica).map((x) => x.id)));
    this.asistencia.set(null);
    this.filasAsistencia = [];
    if (c.controlaAsistencia) this.cargarAsistencia();
  }

  /** Copia al formulario los checks y conceptos por defecto del contrato elegido. */
  copiarDelContrato(): void {
    const tipo = this.tiposContrato().find((t) => t.id === this.form.controls.idTipoContrato.value);
    if (!tipo) {
      this.snackBar.open('Elige primero un tipo de contrato.', 'Cerrar', { duration: 3000 });
      return;
    }
    for (const ch of this.checks) this.form.controls[ch.clave].setValue(tipo[ch.clave]);
    this.marcados.set(new Set((tipo.conceptos ?? []).map((c) => c.id)));
  }

  marcado(id: number): boolean {
    return this.marcados().has(id);
  }

  alternarConcepto(id: number, valor: boolean): void {
    const s = new Set(this.marcados());
    if (valor) s.add(id);
    else s.delete(id);
    this.marcados.set(s);
  }

  marcarTodos(tipo: 'DESCUENTO_LABORAL' | 'APORTE_PATRONAL', valor: boolean): void {
    const s = new Set(this.marcados());
    for (const c of this.detalle()?.conceptos ?? []) {
      if (c.tipo !== tipo) continue;
      if (valor) s.add(c.id);
      else s.delete(c.id);
    }
    this.marcados.set(s);
  }

  guardar(): void {
    const d = this.detalle();
    if (!d || this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    if (v.controlaAsistencia && !v.idHorarioTrabajo) {
      this.snackBar.open('Para controlar asistencia elige su horario de trabajo.', 'Cerrar', { duration: 4000 });
      return;
    }
    const checks = Object.fromEntries(this.checks.map((ch) => [ch.clave, v[ch.clave]])) as unknown as ChecksPlanilla;
    const body: GuardarPersonalPlanillaRequest = {
      idPersona: d.persona.id,
      controlaAsistencia: v.controlaAsistencia,
      aplicaRcIva: v.aplicaRcIva,
      aplicaOtrosDescuentosLey: v.aplicaOtrosDescuentosLey,
      idHorarioTrabajo: v.idHorarioTrabajo ?? null,
      idTipoContrato: v.idTipoContrato ?? null,
      cargo: (v.cargo ?? '').trim(),
      nuaCua: (v.nuaCua ?? '').trim(),
      matriculaCns: (v.matriculaCns ?? '').trim(),
      observaciones: (v.observaciones ?? '').trim(),
      ...checks,
      idsConceptos: [...this.marcados()],
    };
    this.guardando.set(true);
    this.planillaService.guardarPersonal(body).subscribe({
      next: (res) => {
        this.guardando.set(false);
        this.aplicarDetalle(res);
        this.snackBar.open('Configuración de sueldo guardada', 'Cerrar', { duration: 3000 });
        this.cargarLista(d.persona.id);
        this.cargarVacaciones(d.persona.id);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(this.mensaje(err, 'No se pudo guardar'), 'Cerrar', { duration: 5000 });
      },
    });
  }

  // -------------------------------------------------------------- asistencia
  cargarAsistencia(): void {
    const id = this.seleccionado();
    if (!id || !/^\d{4}-\d{2}$/.test(this.mesAsistencia)) return;
    const [a, m] = this.mesAsistencia.split('-').map(Number);
    const desde = `${this.mesAsistencia}-01`;
    const hasta = `${this.mesAsistencia}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`;
    this.cargandoAsistencia.set(true);
    this.planillaService.asistencia(id, desde, hasta).subscribe({
      next: (res) => this.aplicarAsistencia(res),
      error: (err) => {
        this.cargandoAsistencia.set(false);
        this.snackBar.open(this.mensaje(err, 'No se pudo cargar la asistencia'), 'Cerrar', { duration: 4000 });
      },
    });
  }

  private aplicarAsistencia(res: AsistenciaPeriodo): void {
    this.cargandoAsistencia.set(false);
    this.asistencia.set(res);
    this.filasAsistencia = res.dias.map((d) => ({
      dia: d,
      horaIngreso: d.registro?.horaIngreso ?? '',
      horaSalidaAlmuerzo: d.registro?.horaSalidaAlmuerzo ?? '',
      horaRetornoAlmuerzo: d.registro?.horaRetornoAlmuerzo ?? '',
      horaSalida: d.registro?.horaSalida ?? '',
      falta: d.registro?.falta ?? false,
      justificado: d.registro?.justificado ?? false,
      justificacion: d.registro?.justificacion ?? '',
      editado: false,
    }));
  }

  /** Llena las marcas del día con las horas del horario (marcó puntual). */
  puntual(f: FilaAsistencia): void {
    const h = f.dia.horario;
    if (!h) return;
    f.horaIngreso = h.horaIngreso;
    f.horaSalidaAlmuerzo = h.horaSalidaAlmuerzo ?? '';
    f.horaRetornoAlmuerzo = h.horaRetornoAlmuerzo ?? '';
    f.horaSalida = h.horaSalida;
    f.falta = false;
    f.editado = true;
  }

  marcarEditado(f: FilaAsistencia): void {
    f.editado = true;
    if (f.falta) {
      f.horaIngreso = f.horaSalidaAlmuerzo = f.horaRetornoAlmuerzo = f.horaSalida = '';
    }
  }

  get hayCambiosAsistencia(): boolean {
    return this.filasAsistencia.some((f) => f.editado);
  }

  guardarAsistencia(): void {
    const id = this.seleccionado();
    const cambios = this.filasAsistencia.filter((f) => f.editado);
    if (!id || !cambios.length) return;
    if (cambios.some((f) => f.justificado && !f.justificacion.trim())) {
      this.snackBar.open('Indica el justificativo de los días justificados.', 'Cerrar', { duration: 4000 });
      return;
    }
    this.guardandoAsistencia.set(true);
    this.planillaService
      .guardarAsistencia({
        idPersona: id,
        registros: cambios.map((f) => ({
          fecha: f.dia.fecha,
          horaIngreso: f.horaIngreso || null,
          horaSalidaAlmuerzo: f.horaSalidaAlmuerzo || null,
          horaRetornoAlmuerzo: f.horaRetornoAlmuerzo || null,
          horaSalida: f.horaSalida || null,
          falta: f.falta,
          justificado: f.justificado,
          justificacion: f.justificacion.trim() || null,
        })),
      })
      .subscribe({
        next: () => {
          this.guardandoAsistencia.set(false);
          this.snackBar.open('Asistencia guardada', 'Cerrar', { duration: 3000 });
          this.cargarAsistencia();
        },
        error: (err) => {
          this.guardandoAsistencia.set(false);
          this.snackBar.open(this.mensaje(err, 'No se pudo guardar la asistencia'), 'Cerrar', { duration: 5000 });
        },
      });
  }

  // ------------------------------------------- beneficios (lactancia...)
  private cargarBeneficios(idPersona: string): void {
    this.beneficios.set([]);
    this.limpiarBeneficio();
    this.planillaService.beneficiosPersona(idPersona).subscribe({
      next: (lista) => this.beneficios.set(lista),
      error: () => this.beneficios.set([]),
    });
  }

  /** Propone los valores del catálogo para el beneficio elegido (solo al asignar uno nuevo). */
  copiarDelCatalogo(): void {
    if (this.beneficioEditando) return;
    const b = this.beneficiosCatalogo().find((x) => x.id === this.beneficioForm.controls.idBeneficioPlanilla.value);
    if (!b) return;
    this.beneficioForm.patchValue({
      meses: b.meses,
      tipoValor: b.porcentaje != null ? 'PORCENTAJE' : 'MONTO',
      porcentaje: b.porcentaje != null ? Number(b.porcentaje) : null,
      monto: b.monto != null ? Number(b.monto) : null,
      cotiza: b.cotiza,
    });
  }

  editarBeneficio(b: PersonalBeneficio): void {
    this.beneficioEditando = b;
    this.beneficioForm.reset({
      idBeneficioPlanilla: b.idBeneficioPlanilla,
      mesInicio: b.fechaInicio.slice(0, 7),
      meses: b.meses,
      tipoValor: b.porcentaje != null ? 'PORCENTAJE' : 'MONTO',
      porcentaje: b.porcentaje,
      monto: b.monto,
      cotiza: b.cotiza,
      observaciones: b.observaciones ?? '',
    });
  }

  limpiarBeneficio(): void {
    this.beneficioEditando = null;
    this.beneficioForm.reset({ mesInicio: fechaInputAIso(ahoraServidor()).slice(0, 7), meses: 1, porcentaje: null, monto: null });
  }

  guardarBeneficio(): void {
    const id = this.seleccionado();
    if (!id) return;
    const v = this.beneficioForm.getRawValue();
    const porPorcentaje = v.tipoValor === 'PORCENTAJE';
    const valor = porPorcentaje ? v.porcentaje : v.monto;
    if (!v.idBeneficioPlanilla || !/^\d{4}-\d{2}$/.test(v.mesInicio) || !(Number(v.meses) >= 1) || !(Number(valor) > 0)) {
      this.snackBar.open(
        `Elige el beneficio, el mes de inicio, los meses y ${porPorcentaje ? 'el porcentaje' : 'el monto'} (mayor a 0).`,
        'Cerrar',
        { duration: 4000 },
      );
      return;
    }
    this.guardandoBeneficio.set(true);
    this.planillaService
      .guardarBeneficioPersona({
        id: this.beneficioEditando?.id,
        idPersona: id,
        idBeneficioPlanilla: v.idBeneficioPlanilla,
        fechaInicio: `${v.mesInicio}-01`,
        meses: Number(v.meses),
        porcentaje: porPorcentaje ? Number(v.porcentaje) : null,
        monto: porPorcentaje ? null : Number(v.monto),
        cotiza: v.cotiza,
        observaciones: v.observaciones.trim() || null,
      })
      .subscribe({
        next: (lista) => {
          this.guardandoBeneficio.set(false);
          this.beneficios.set(lista);
          this.snackBar.open(this.beneficioEditando ? 'Beneficio actualizado' : 'Beneficio asignado', 'Cerrar', { duration: 3000 });
          this.limpiarBeneficio();
        },
        error: (err) => {
          this.guardandoBeneficio.set(false);
          this.snackBar.open(this.mensaje(err, 'No se pudo guardar el beneficio'), 'Cerrar', { duration: 5000 });
        },
      });
  }

  anularBeneficio(b: PersonalBeneficio): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Anular beneficio',
          message: `¿Anular "${b.nombre}"? Deja de pagarse desde la próxima boleta; las ${b.cuotasPagadas} cuota(s) ya pagadas quedan en sus boletas.`,
          confirmLabel: 'Anular',
          cancelLabel: 'Cancelar',
          tone: 'default',
          icon: 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.planillaService.anularBeneficioPersona(b.id).subscribe({
          next: (lista) => {
            this.beneficios.set(lista);
            if (this.beneficioEditando?.id === b.id) this.limpiarBeneficio();
          },
          error: (err) => this.snackBar.open(this.mensaje(err, 'No se pudo anular'), 'Cerrar', { duration: 4000 }),
        });
      });
  }

  /** "2026-11-01" → "nov/2026". */
  mesFmt(fecha: string): string {
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const [a, m] = fecha.slice(0, 7).split('-');
    return `${meses[Number(m) - 1]}/${a}`;
  }

  pagosTexto(b: PersonalBeneficio): string {
    return b.pagos.length
      ? b.pagos.map((p) => `${this.mesFmt(p.mes)}: boleta N° ${p.numeroBoleta} (Bs ${p.monto.toFixed(2)})`).join('\n')
      : 'Todavía no se pagó ninguna cuota';
  }

  // -------------------------------------------------------------- vacaciones
  private cargarVacaciones(idPersona: string): void {
    this.vacaciones.set(null);
    this.planillaService.vacaciones(idPersona).subscribe({
      next: (v) => this.vacaciones.set(v),
      error: () => this.vacaciones.set(null),
    });
  }

  registrarVacacion(): void {
    const id = this.seleccionado();
    if (!id) return;
    if (this.vacacionForm.invalid) {
      this.vacacionForm.markAllAsTouched();
      return;
    }
    const v = this.vacacionForm.getRawValue();
    this.registrandoVacacion.set(true);
    this.planillaService
      .registrarVacacion({
        idPersona: id,
        tipo: v.tipo,
        fechaDesde: formatFechaIso(v.fechaDesde!),
        fechaHasta: v.fechaHasta ? formatFechaIso(v.fechaHasta) : undefined,
        dias: Number(v.dias),
        observaciones: (v.observaciones ?? '').trim() || undefined,
      })
      .subscribe({
        next: (saldo) => {
          this.registrandoVacacion.set(false);
          this.vacaciones.set(saldo);
          this.vacacionForm.reset({ tipo: v.tipo, fechaDesde: ahoraServidor(), fechaHasta: null, dias: null, observaciones: '' });
          this.snackBar.open('Vacación registrada', 'Cerrar', { duration: 3000 });
        },
        error: (err) => {
          this.registrandoVacacion.set(false);
          this.snackBar.open(this.mensaje(err, 'No se pudo registrar'), 'Cerrar', { duration: 5000 });
        },
      });
  }

  anularVacacion(m: Vacacion): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Anular registro de vacación',
          message: `¿Anular ${m.tipo === 'TOMADA' ? 'la vacación tomada' : 'el ajuste'} del ${fechaFmt(m.fechaDesde)} (${num(m.dias)} días)?`,
          confirmLabel: 'Anular',
          cancelLabel: 'Cancelar',
          tone: 'default',
          icon: 'event_busy',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.planillaService.anularVacacion(m.id).subscribe({
          next: (saldo) => this.vacaciones.set(saldo),
          error: (err) => this.snackBar.open(this.mensaje(err, 'No se pudo anular'), 'Cerrar', { duration: 4000 }),
        });
      });
  }

  cerrar(): void {
    this.dialogRef.close(true);
  }

  private mensaje(err: any, porDefecto: string): string {
    const msg = err?.error?.message;
    return (Array.isArray(msg) ? msg.join(', ') : msg) ?? porDefecto;
  }
}
