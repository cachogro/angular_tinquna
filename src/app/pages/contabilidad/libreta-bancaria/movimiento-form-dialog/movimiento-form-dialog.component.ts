// src/app/pages/contabilidad/libreta-bancaria/movimiento-form-dialog/movimiento-form-dialog.component.ts
import { coincideBusqueda, descripcionBuscable } from '../../utils/busqueda.util';
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  KardexBuscadorComponent,
  OpcionBuscadorKardex,
  opcionesDesdeKardex,
} from '../../components/kardex-buscador/kardex-buscador.component';
import { AdvertenciasRegistroComponent } from '../../components/advertencias-registro/advertencias-registro.component';
import { AdvertenciasRegistroRequest } from '../../services/asistente-registro.service';
import { ChequeHintComponent } from '../../components/cheque-hint/cheque-hint.component';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  montoDosDecimales,
  tipoCambioCuatroDecimales,
} from '../../../../shared/utils/numero.util';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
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
import { catchError, combineLatest, map, Observable, of, startWith } from 'rxjs';
import { PersonaCI } from '../../../configurations/models/persona.models';
import { PersonaService } from '../../../configurations/services/persona.service';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import {
  FormaPago,
  MonedaCuenta,
  PlanCuentas,
  SIMBOLO_MONEDA,
} from '../../../configurations/parametricas/models/parametricas.models';
import {
  GuardarMovimientoBancoRequest,
  MovimientoBanco,
  TipoMovimientoBanco,
} from '../../models/libreta-banco.models';
import { LibretaBancoService } from '../../services/libreta-banco.service';
import { KardexService } from '../../services/kardex.service';
import { Kardex } from '../../models/kardex.models';
import { kardexPorDefectoDePersona, titularDeKardex } from '../../utils/kardex-sugerido.util';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { PlanCuentasFieldComponent } from '../../components/plan-cuentas-field/plan-cuentas-field.component';
import { unirComprobante } from 'src/app/shared/utils/comprobante.util';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';

export interface MovimientoFormDialogData {
  idCuentaBancaria: number;
  /** Moneda de la cuenta: en USD el monto va en $us y se pide el tipo de
   *  cambio. Sin esto se asume Bs. */
  moneda?: MonedaCuenta;
  movimiento?: MovimientoBanco | null;
  /** "YYYY-MM-DD" a proponer cuando se crea desde un mes filtrado. */
  fechaSugerida?: string;
}

/**
 * Igual que la caja de flujo: "Entregué fondos a / Recibí fondos de" es el
 * nombre físico (texto libre, con sugerencias de personas registradas) y,
 * aparte, opcionalmente el kardex (de cualquier tipo, sub-kardex incluidos)
 * al que también se carga el movimiento.
 */
@Component({
  selector: 'app-movimiento-form-dialog',
  standalone: true,
  imports: [
    KardexBuscadorComponent,
    ConceptoAutocompleteComponent,
    AdvertenciasRegistroComponent,
    FechaInputDirective,
    MontoInputDirective,
    MayusculasDirective,
    ChequeHintComponent,
    PlanCuentasFieldComponent,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatAutocompleteModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './movimiento-form-dialog.component.html',
  styleUrl: './movimiento-form-dialog.component.scss',
})
export class MovimientoFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(
    MatDialogRef<MovimientoFormDialogComponent>,
  );
  readonly data = inject<MovimientoFormDialogData>(MAT_DIALOG_DATA);
  private readonly libretaService = inject(LibretaBancoService);
  private readonly personaService = inject(PersonaService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly kardexService = inject(KardexService);
  private readonly snackBar = inject(MatSnackBar);

  readonly guardando = signal(false);
  /** Personas registradas: sugerencias del texto libre (y de su kardex). */
  readonly personas = signal<PersonaCI[]>([]);
  /** Cuentas imputables del plan de cuentas (catálogo). */
  readonly cuentasPlan = signal<PlanCuentas[]>([]);
  /** Mismo catálogo de "Forma de pago" que usa Recibos, reutilizado acá como
   *  "Tipo de transacción" (el back no valida contra ningún catálogo, pero
   *  el front sí ofrece opciones fijas en vez de texto libre). */
  readonly formasPago = signal<FormaPago[]>([]);
  /** Todos los kardex abiertos, de cualquier tipo (sub-kardex incluidos). */
  readonly kardexAbiertos = signal<Kardex[]>([]);

  /** Tipos de transacción del banco: sin EFECTIVO (el efectivo no pasa por
   *  la libreta). Si un movimiento viejo ya lo tenía, se conserva al editar
   *  para no dejar el campo vacío. */
  readonly tiposTransaccion = computed(() => {
    const actual = this.data.movimiento?.tipoTransaccion?.toUpperCase();
    return this.formasPago().filter((fp) => {
      const esEfectivo =
        (fp.codigo ?? '').toUpperCase() === 'EFECTIVO' ||
        (fp.nombre ?? '').toUpperCase() === 'EFECTIVO';
      return !esEfectivo || fp.nombre.toUpperCase() === actual;
    });
  });

  get esEdicion(): boolean {
    return !!this.data.movimiento;
  }

  /** Kardex en el que ya estaba cargado (al editar), si se puede corregir:
   *  para avisar del cambio y, si se deja vacío, sacarlo del kardex. */
  kardexOriginal: Kardex | null = null;

  /** Al editar: el kardex elegido es distinto del que tenía (se pasa la línea). */
  get kardexCambiado(): boolean {
    const k = this.f.kardex.value;
    return !!this.kardexOriginal && !!k && typeof k === 'object' && String(k.id) !== String(this.kardexOriginal.id);
  }

  /** Al editar: se dejó vacío el kardex que tenía (se saca del kardex). */
  get kardexQuitado(): boolean {
    return !!this.kardexOriginal && this.f.kardex.enabled && !this.kardexElegido();
  }

  /** Ya cargado en un kardex (al editar). */
  get yaCargadoEnKardex(): boolean {
    return !!this.data.movimiento?.kardexDestino?.length;
  }

  // ---------- Moneda y tipo de cambio ----------

  /** La moneda es la de la cuenta: no cambia mientras el diálogo está abierto. */
  readonly esUsd = this.data.moneda === 'USD';

  /** "Bs" o "$us", para la etiqueta del monto. */
  readonly simbolo = SIMBOLO_MONEDA[this.data.moneda ?? 'BS'];

  /** Movimiento en USD guardado sin tipo de cambio (anterior a la 086). */
  get faltaTipoCambio(): boolean {
    return this.esEdicion && this.data.movimiento?.tipoCambio == null;
  }

  tipoCambio(): number {
    const v = Number(this.f.tipoCambio.value);
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  /** Referencial: lo que representa el movimiento en Bs (monto × T.C.). */
  equivalenteBs(): number {
    const monto = Number(this.f.monto.value);
    if (!Number.isFinite(monto) || monto <= 0) return 0;
    return Math.round(monto * this.tipoCambio() * 100) / 100;
  }

  readonly form = new FormGroup({
    fecha: new FormControl<Date | null>(null, [Validators.required]),
    tipo: new FormControl<TipoMovimientoBanco | null>(null, [
      Validators.required,
    ]),
    monto: new FormControl<number | string | null>(null, [
      Validators.required,
      montoDosDecimales,
      Validators.min(0.01),
    ]),
    // Bs por 1 USD: obligatorio solo si la cuenta es en USD.
    tipoCambio: new FormControl<number | string | null>(
      null,
      this.esUsd
        ? [Validators.required, tipoCambioCuatroDecimales, Validators.min(0.0001)]
        : [],
    ),
    concepto: new FormControl('', [Validators.required, Validators.maxLength(255)]),
    tipoTransaccion: new FormControl<string | null>(null, [Validators.required]),
    nroTransaccion: new FormControl('', [Validators.maxLength(30)]),
    facturaRecibo: new FormControl('', [Validators.maxLength(30)]),
    // Nombre físico de quien recibió / entregó la plata (texto libre).
    beneficiario: new FormControl<string | null>(null, [Validators.maxLength(255)]),
    // Opcional: kardex al que también se carga. Texto sin elegir = sin kardex.
    kardex: new FormControl<Kardex | string | null>(null),
    idPlanCuentas: new FormControl<number | null>(null),
  });

  private readonly valoresAviso = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  /** Para los avisos antes de guardar (duplicado, N° de transacción ya
   *  usado, monto = N° de factura). */
  readonly datosAdvertencias = computed<AdvertenciasRegistroRequest | null>(() => {
    const v = this.valoresAviso();
    if (!v) return null;
    const monto = Number(String(v.monto ?? '').replace(/,/g, ''));
    const k = v.kardex;
    return {
      origen: 'BANCO',
      idExcluir: this.data.movimiento?.id ?? null,
      fecha: v.fecha ? this.formatFecha(v.fecha) : null,
      monto: monto > 0 ? monto : null,
      ingreso: v.tipo ? v.tipo === 'HABER' : null,
      nombre: [v.beneficiario, k && typeof k === 'object' ? k.codigo : null].filter(Boolean).join(' ') || null,
      nroComprobante: v.nroTransaccion || null,
      facturaRecibo: v.facturaRecibo || null,
      concepto: v.concepto || null,
    };
  });

  /** Egreso nuevo con cheque: consume un cheque del talonario de la cuenta. */
  get pagoConCheque(): boolean {
    return (
      !this.esEdicion &&
      this.form.controls.tipo.value === 'DEBE' &&
      (this.form.controls.tipoTransaccion.value ?? '').toUpperCase() === 'CHEQUE'
    );
  }

  get f() {
    return this.form.controls;
  }

  /** Personas sugeridas según lo tecleado (se guarda solo el nombre). */
  readonly personasFiltradas$: Observable<PersonaCI[]> = combineLatest([
    this.form.controls.beneficiario.valueChanges.pipe(startWith('')),
    toObservable(this.personas),
  ]).pipe(
    map(([valor, lista]) => {
      const texto = (valor ?? '').trim().toLowerCase();
      return (texto
        ? lista.filter((p) => this.nombrePersona(p).toLowerCase().includes(texto) ||
            (p.numeroDocumento ?? '').toLowerCase().includes(texto))
        : lista
      ).slice(0, 50);
    }),
  );

  /** Kardex abiertos filtrados por lo tecleado (código, titular, descripción o tipo). */
  readonly kardexFiltrados$: Observable<Kardex[]> = combineLatest([
    this.form.controls.kardex.valueChanges.pipe(startWith('')),
    toObservable(this.kardexAbiertos),
  ]).pipe(map(([valor, lista]) => this.filtrarKardex(valor, lista)));

  /** true cuando se eligió un kardex de la lista. */
  readonly kardexElegido = toSignal(
    this.form.controls.kardex.valueChanges.pipe(
      startWith(this.form.controls.kardex.value),
      map((v) => !!v && typeof v === 'object' && 'id' in v),
    ),
    { initialValue: false },
  );

  ngOnInit(): void {
    // Siempre hay alguien que entrega o recibe la plata: obligatorio al
    // registrar (al editar no, para no trabar movimientos viejos sin nombre).
    if (!this.esEdicion) {
      this.f.beneficiario.addValidators(Validators.required);
      this.f.beneficiario.updateValueAndValidity({ emitEvent: false });
    }
    // Concepto y nombre siempre en mayúsculas.
    for (const control of [this.f.concepto, this.f.beneficiario]) {
      control.valueChanges.subscribe((v) => {
        if (typeof v !== 'string') return;
        const up = v.toUpperCase();
        if (up !== v) control.setValue(up, { emitEvent: false });
      });
    }

    // Kardex elegido sin nombre escrito: el nombre se completa con su titular.
    this.f.kardex.valueChanges.subscribe((k) => {
      if (k && typeof k === 'object' && !(this.f.beneficiario.value ?? '').trim()) {
        this.f.beneficiario.setValue(this.titularKardex(k));
      }
    });

    this.kardexService
      .listar({ estado: 'ABIERTO', soloActivos: true, limit: 1000, orderBy: 'codigo', orderDirection: 'ASC' })
      .pipe(catchError(() => of({ data: [] as Kardex[] })))
      .subscribe((r) => {
        this.kardexAbiertos.set((r.data ?? []).filter((k) => k.activo !== false));
        this.habilitarCambioDeKardex();
      });

    this.personaService
      .listarPersonas({ page: 1, limit: 1000, activo: true })
      .subscribe({
        next: (res) => this.personas.set(res.data ?? []),
        error: () => this.personas.set([]),
      });

    this.cargarSugerenciasConcepto();

    this.parametricasService.obtenerFormasPago().subscribe({
      next: (data) => this.formasPago.set(data.filter((fp) => fp.activo !== false)),
      error: () => this.formasPago.set([]),
    });

    const m = this.data.movimiento;
    if (m) {
      const debe = Number(m.debe);
      this.form.patchValue({
        fecha: this.parseFecha(m.fecha),
        tipo: debe > 0 ? 'DEBE' : 'HABER',
        monto: debe > 0 ? debe : Number(m.haber),
        tipoCambio:
          this.esUsd && m.tipoCambio != null ? Number(m.tipoCambio) : null,
        concepto: m.concepto,
        tipoTransaccion: m.tipoTransaccion ?? null,
        // Campo único: comprobante o factura; si tenía los dos, la factura se conserva.
        nroTransaccion: unirComprobante(m.nroTransaccion, m.facturaRecibo).comprobante,
        facturaRecibo: unirComprobante(m.nroTransaccion, m.facturaRecibo).facturaConservada,
        idPlanCuentas: m.idPlanCuentas ?? null,
        beneficiario: m.nombresApellidos ?? (m.persona ? this.nombrePersona(m.persona) : null),
      });
      // Ya cargado en un kardex: se muestra cuál y no se cambia.
      if (this.yaCargadoEnKardex) {
        const destino = (m.kardexDestino ?? [])
          .map((d) => `${d.codigo} ${d.titular}`.trim())
          .join(', ');
        this.f.kardex.setValue(destino, { emitEvent: false });
        this.f.kardex.disable({ emitEvent: false });
      }
    } else if (this.data.fechaSugerida) {
      this.form.controls.fecha.setValue(this.parseFecha(this.data.fechaSugerida));
    }
  }

  /**
   * Al editar uno ya cargado en un kardex (abierto): se muestra ese kardex y
   * se deja corregir: elegir otro (otro titular, el principal o un
   * sub-kardex) o dejarlo vacío para sacarlo del kardex. Si el kardex ya no
   * está abierto, queda fijo.
   */
  private habilitarCambioDeKardex(): void {
    const codigos = (this.data.movimiento?.kardexDestino ?? []).map((d) => d.codigo);
    if (codigos.length !== 1) return;
    const actual = this.kardexAbiertos().find((k) => k.codigo === codigos[0]);
    if (!actual) return;
    this.kardexOriginal = actual;
    this.f.kardex.enable({ emitEvent: false });
    this.f.kardex.setValue(actual, { emitEvent: false });
  }

  // ---------- Autocomplete concepto ----------

  /** Catálogo del plan de cuentas. Los conceptos ya usados los sugiere
   *  <app-concepto-autocomplete> (busca en todos los movimientos). */
  private cargarSugerenciasConcepto(): void {
    this.parametricasService.obtenerCuentasPlan().subscribe({
      next: (destinos) => this.cuentasPlan.set(destinos.filter((d) => d.activo !== false)),
      error: () => this.cuentasPlan.set([]),
    });
  }

  // ---------- Nombre y kardex ----------

  private nombrePersona(p: Pick<PersonaCI, 'nombres' | 'apellidoPaterno'> & { apellidoMaterno?: string | null }): string {
    return `${p.nombres ?? ''} ${p.apellidoPaterno ?? ''} ${p.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ')
      .toUpperCase();
  }

  nombreDePersona(p: PersonaCI): string {
    return this.nombrePersona(p);
  }

  /** Buscador único de kardex (el mismo de recibos y fondos). */
  readonly opcionesBuscadorKardex = computed(() =>
    opcionesDesdeKardex(this.kardexAbiertos(), (k) => this.titularKardex(k)),
  );

  /** Elegido en el buscador: queda como kardex del movimiento (el nombre se
   *  completa solo si estaba vacío, ver valueChanges de kardex). */
  alElegirKardexBuscador(o: OpcionBuscadorKardex<Kardex>): void {
    if (this.f.kardex.enabled) this.f.kardex.setValue(o.dato);
  }

  titularKardex(k: Kardex): string {
    return titularDeKardex(k);
  }

  /** Persona elegida de las sugerencias: si todavía no hay kardex, se
   *  propone el suyo (o el de su actor si lo representa, ej. un Puma ->
   *  TOQA KASA). El nombre no obliga al kardex: se puede cambiar o quitar. */
  alElegirPersona(p: PersonaCI): void {
    if (!this.f.kardex.enabled || this.kardexElegido()) return;
    const k = kardexPorDefectoDePersona(p, this.kardexAbiertos());
    if (k) this.f.kardex.setValue(k);
  }

  kardexInactivo(k: Kardex): boolean {
    return k.actividad?.estado === 'INACTIVO';
  }

  displayKardex = (valor: Kardex | string | null): string => {
    if (!valor) return '';
    if (typeof valor === 'string') return valor;
    return `${valor.codigo} ${this.titularKardex(valor)}`.trim();
  };

  private filtrarKardex(valor: Kardex | string | null, lista: Kardex[]): Kardex[] {
    const texto = typeof valor === 'string' ? valor : valor ? this.displayKardex(valor) : '';
    return lista
      .filter((k) => coincideBusqueda(texto, k.codigo, this.titularKardex(k), descripcionBuscable(k), k.tipo))
      .slice(0, 50);
  }

  quitarKardex(): void {
    this.f.kardex.setValue(null);
  }

  // ---------- Guardar ----------

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      avisarCamposPendientes(this.snackBar);
      return;
    }
    const v = this.form.getRawValue();
    const k = this.f.kardex.enabled ? v.kardex : null;
    if (typeof k === 'string' && k.trim()) {
      this.snackBar.open('Elige el kardex de la lista, o déjalo vacío para no cargarlo a ningún kardex', 'Cerrar', {
        duration: 4000,
      });
      return;
    }
    this.guardando.set(true);

    const request: GuardarMovimientoBancoRequest = {
      ...(this.data.movimiento ? { id: this.data.movimiento.id } : {}),
      idCuentaBancaria: this.data.idCuentaBancaria,
      fecha: this.formatFecha(v.fecha!),
      concepto: v.concepto!.trim(),
      tipoTransaccion: v.tipoTransaccion!,
      tipo: v.tipo!,
      monto: Number(v.monto),
    };
    if (this.esUsd) request.tipoCambio = Number(v.tipoCambio);
    // El back lo resuelve siempre: sin él (también al editar) queda sin cuenta.
    if (v.idPlanCuentas != null) request.idPlanCuentas = v.idPlanCuentas;

    const nroTransaccion = (v.nroTransaccion ?? '').trim();
    if (nroTransaccion) request.nroTransaccion = nroTransaccion;

    // En edición se manda siempre (vacío = borrarla): si se omite, el back
    // conserva la que ya tenía.
    const facturaRecibo = (v.facturaRecibo ?? '').trim();
    if (facturaRecibo || this.esEdicion) request.facturaRecibo = facturaRecibo;

    const nombre = (v.beneficiario ?? '').trim() ||
      (k && typeof k === 'object' ? this.titularKardex(k) : '');
    if (nombre) request.nombresApellidos = nombre;
    // Kardex elegido: el back toma su titular como contraparte. Ya cargado
    // en un kardex (edición): no se manda y el back conserva el mismo.
    if (k && typeof k === 'object' && 'id' in k) {
      request.idKardex = String(k.id);
    } else if (this.esEdicion && this.kardexOriginal && this.f.kardex.enabled) {
      // Se dejó vacío el kardex que tenía: se saca del kardex.
      request.quitarKardex = true;
    }

    this.libretaService.guardarMovimiento(request).subscribe({
      next: (movimiento) => {
        this.guardando.set(false);
        this.snackBar.open(
          this.esEdicion ? 'Movimiento actualizado' : 'Movimiento registrado',
          'Cerrar',
          { duration: 3000 },
        );
        this.dialogRef.close(movimiento ?? true);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo guardar el movimiento',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  private formatFecha(fecha: Date): string {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  private parseFecha(valor?: string | null): Date | null {
    if (!valor) return null;
    const [anio, mes, dia] = valor.slice(0, 10).split('-').map(Number);
    if (!anio || !mes || !dia) return null;
    return new Date(anio, mes - 1, dia);
  }
}
