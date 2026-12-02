import { coincideBusqueda, descripcionBuscable } from '../../utils/busqueda.util';
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
// src/app/pages/contabilidad/caja-flujo/movimiento-caja-form-dialog/movimiento-caja-form-dialog.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  KardexBuscadorComponent,
  OpcionBuscadorKardex,
  opcionesDesdeKardex,
} from '../../components/kardex-buscador/kardex-buscador.component';
import { AdvertenciasRegistroComponent } from '../../components/advertencias-registro/advertencias-registro.component';
import { AdvertenciasRegistroRequest } from '../../services/asistente-registro.service';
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
import { catchError, combineLatest, forkJoin, map, Observable, of, startWith, switchMap } from 'rxjs';
import { PersonaCI } from '../../../configurations/models/persona.models';
import {
  PlanCuentas,
  FormaPago,
  MonedaCuenta,
  EntidadFinanciera,
} from '../../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import { PersonaService } from '../../../configurations/services/persona.service';
import {
  GuardarMovimientoCajaRequest,
  MovimientoCaja,
  OrigenMovimiento,
  TipoMovimientoCaja,
} from '../../models/movimiento-caja.models';
import { PersonaMovimientoRef } from '../../models/libreta-banco.models';
import { MovimientoCajaService } from '../../services/movimiento-caja.service';
import { PagoValorizacionService } from '../../services/pago-valorizacion.service';
import { KardexService } from '../../services/kardex.service';
import { Kardex } from '../../models/kardex.models';
import { kardexPorDefectoDePersona, titularDeKardex } from '../../utils/kardex-sugerido.util';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { PlanCuentasFieldComponent } from '../../components/plan-cuentas-field/plan-cuentas-field.component';
import { unirComprobante } from 'src/app/shared/utils/comprobante.util';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';

export interface MovimientoCajaFormDialogData {
  idCaja: number;
  moneda: MonedaCuenta;
  movimiento?: MovimientoCaja | null;
  /** "YYYY-MM-DD" a proponer cuando se crea desde un mes filtrado. */
  fechaSugerida?: string;
}

type Beneficiario = PersonaCI | PersonaMovimientoRef | string | null;

@Component({
  selector: 'app-movimiento-caja-form-dialog',
  standalone: true,
  imports: [
    KardexBuscadorComponent,
    ConceptoAutocompleteComponent,
    AdvertenciasRegistroComponent,
    FechaInputDirective,
    MontoInputDirective,
    MayusculasDirective,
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
  templateUrl: './movimiento-caja-form-dialog.component.html',
  styleUrl: './movimiento-caja-form-dialog.component.scss',
})
export class MovimientoCajaFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(
    MatDialogRef<MovimientoCajaFormDialogComponent>,
  );
  readonly data = inject<MovimientoCajaFormDialogData>(MAT_DIALOG_DATA);
  private readonly movimientoCajaService = inject(MovimientoCajaService);
  private readonly pagoValorizacionService = inject(PagoValorizacionService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly personaService = inject(PersonaService);
  private readonly kardexService = inject(KardexService);
  private readonly snackBar = inject(MatSnackBar);

  readonly cargandoCatalogos = signal(true);
  readonly guardando = signal(false);

  readonly formasPago = signal<FormaPago[]>([]);
  readonly personas = signal<PersonaCI[]>([]);
  /** Kardex abiertos de cualquier tipo (persona, actor, cliente, laboratorio, inversión). */
  readonly kardexAbiertos = signal<Kardex[]>([]);
  /** Cuentas bancarias de la empresa en la moneda de la caja. */
  readonly cuentasBancarias = signal<{ id: number; texto: string }[]>([]);

  /** La forma de pago elegida pasa por banco (todo menos EFECTIVO). */
  get formaPorBanco(): boolean {
    const fp = this.formasPago().find((x) => x.id === this.form.controls.idFormaPago.value);
    return !!fp && (fp.codigo ?? fp.nombre ?? '').toUpperCase().trim() !== 'EFECTIVO';
  }

  /** Movimiento generado por otro documento: no se pasa a banco desde acá. */
  get puedeElegirCuenta(): boolean {
    return this.formaPorBanco && !this.origen;
  }
  readonly cuentasPlan = signal<PlanCuentas[]>([]);

  get esEdicion(): boolean {
    return !!this.data.movimiento;
  }

  /** Documento que generó el movimiento: solo deja reclasificarlo. */
  get origen(): OrigenMovimiento | null {
    return this.data.movimiento?.origen ?? null;
  }

  /** Generado por un pago de valorización: además se le puede cambiar la
   *  fecha (el back mueve el pago entero: caja/banco y kardex). */
  get esPagoValorizacion(): boolean {
    return this.origen?.tipo === 'PAGO_VALORIZACION';
  }

  /** Generado por un traspaso (depósito, retiro, compra de USD): además se
   *  le puede corregir el N° de cheque / comprobante. */
  get esTraspaso(): boolean {
    return this.origen?.tipo === 'TRASPASO';
  }

  get esUsd(): boolean {
    return this.data.moneda === 'USD';
  }

  /** Kardex en el que ya estaba cargado (al editar): para avisar del cambio
   *  y, si se deja vacío, pedir que se saque del kardex. */
  kardexOriginal: Kardex | null = null;

  get cargadoDesdeKardex(): boolean {
    return !!this.data.movimiento?.idMovimientoKardex && !this.origen;
  }

  readonly form = new FormGroup({
    fecha: new FormControl<Date | null>(null, [Validators.required]),
    tipo: new FormControl<TipoMovimientoCaja | null>(null, [
      Validators.required,
    ]),
    monto: new FormControl<number | string | null>(null, [
      Validators.required,
      montoDosDecimales,
      Validators.min(0.01),
    ]),
    // Bs por 1 USD del día: obligatorio solo en la caja en dólares.
    tipoCambio: new FormControl<number | string | null>(
      null,
      this.data.moneda === 'USD'
        ? [Validators.required, tipoCambioCuatroDecimales, Validators.min(0.0001)]
        : [],
    ),
    concepto: new FormControl('', [
      Validators.required,
      Validators.maxLength(255),
    ]),
    // Plan de cuentas (EGRESO) u origen del ingreso (INGRESO), del catálogo.
    idPlanCuentas: new FormControl<number | null>(null),
    nroComprobante: new FormControl('', [Validators.maxLength(100)]),
    // "FACTURA Y/O RECIBO": documento que respalda el movimiento.
    facturaRecibo: new FormControl('', [Validators.maxLength(100)]),
    idFormaPago: new FormControl<number | null>(null),
    beneficiario: new FormControl<Beneficiario>(null, [
      Validators.maxLength(255),
    ]),
    // Opcional: kardex al que también se carga el movimiento. Texto tecleado
    // sin elegir de la lista = sin kardex.
    kardex: new FormControl<Kardex | string | null>(null),
    // Opcional, solo con forma de pago bancaria: con cuenta va a la libreta.
    idCuentaBancaria: new FormControl<number | null>(null),
  });

  get f() {
    return this.form.controls;
  }

  // ---------- Avisos antes de guardar ----------

  private readonly valores = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  /** Lo que se está por registrar, para los avisos (duplicado, comprobante
   *  usado, monto = N° de factura, debería ser traspaso). */
  readonly datosAdvertencias = computed<AdvertenciasRegistroRequest | null>(() => {
    const v = this.valores();
    if (!v || this.origen) return null;
    const b = v.beneficiario;
    const monto = Number(String(v.monto ?? '').replace(/,/g, ''));
    return {
      origen: 'CAJA',
      idExcluir: this.data.movimiento?.id ?? null,
      fecha: v.fecha ? this.formatFecha(v.fecha) : null,
      monto: monto > 0 ? monto : null,
      ingreso: v.tipo ? v.tipo === 'INGRESO' : null,
      nombre: !b ? null : typeof b === 'string' ? b : this.nombreCompleto(b),
      nroComprobante: v.nroComprobante || null,
      facturaRecibo: v.facturaRecibo || null,
      concepto: v.concepto || null,
    };
  });

  /** El aviso sugiere un traspaso: se cierra este formulario y la caja abre
   *  el de traspaso con lo ya escrito. */
  usarTraspaso(tipo: 'RETIRO' | 'DEPOSITO' | 'COMPRA_USD'): void {
    const v = this.form.getRawValue();
    const monto = Number(String(v.monto ?? '').replace(/,/g, ''));
    this.dialogRef.close({
      abrirTraspaso: {
        tipo,
        prefill: {
          fecha: v.fecha ? this.formatFecha(v.fecha) : null,
          concepto: v.concepto?.trim() || null,
          monto: monto > 0 ? monto : null,
          nroComprobante: v.nroComprobante?.trim() || null,
        },
      },
    });
  }

  /** Kardex abiertos filtrados por lo tecleado (código, titular o descripción). */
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

  /** Lista de personas filtrada según lo tecleado en el autocomplete. */
  readonly personasFiltradas$: Observable<PersonaCI[]> = combineLatest([
    this.form.controls.beneficiario.valueChanges.pipe(startWith('')),
    toObservable(this.personas),
  ]).pipe(map(([valor, lista]) => this.filtrarPersonas(valor, lista)));

  /** true cuando el valor actual del control es una persona elegida (objeto con id). */
  readonly personaVinculada = toSignal(
    this.form.controls.beneficiario.valueChanges.pipe(
      startWith(this.form.controls.beneficiario.value),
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
    this.f.concepto.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.concepto.setValue(up, { emitEvent: false });
    });
    // Al cambiar INGRESO/EGRESO cambia la lista: el destino que ya no
    // corresponde se limpia.
    this.f.tipo.valueChanges.subscribe(() => {
      const id = this.f.idPlanCuentas.value;
      if (id != null && !this.cuentasPlanFiltrados.some((d) => d.id === id)) {
        this.f.idPlanCuentas.setValue(null);
      }
    });
    // Kardex elegido sin nombre escrito: el nombre se completa con su titular.
    this.f.kardex.valueChanges.subscribe((k) => {
      const actual = this.f.beneficiario.value;
      const vacio = !actual || (typeof actual === 'string' && !actual.trim());
      if (k && typeof k === 'object' && vacio) {
        this.f.beneficiario.setValue(this.titularKardex(k));
      }
    });
    this.f.beneficiario.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.beneficiario.setValue(up, { emitEvent: false });
    });

    forkJoin({
      formasPago: this.parametricasService.obtenerFormasPago(),
      personas: this.personaService.listarPersonas({
        page: 1,
        limit: 1000,
        activo: true,
      }),
      // Es opcional: si falla, el formulario igual carga sin destinos.
      cuentasPlan: this.parametricasService
        .obtenerCuentasPlan()
        .pipe(catchError(() => of([] as PlanCuentas[]))),
      // Opcional: sin la lista, el movimiento igual se registra solo en caja.
      entidades: this.parametricasService
        .obtenerEntidadesFinancieras()
        .pipe(catchError(() => of([] as EntidadFinanciera[]))),
      kardex: this.kardexService
        .listar({ page: 1, limit: 1000, estado: 'ABIERTO', soloActivos: true, orderBy: 'codigo', orderDirection: 'ASC' })
        .pipe(
          map((r) => r.data ?? []),
          catchError(() => of([] as Kardex[])),
        ),
    }).subscribe({
      next: ({ formasPago, personas, cuentasPlan, kardex, entidades }) => {
        const cuentas: { id: number; texto: string }[] = [];
        for (const e of entidades ?? []) {
          for (const c of e.cuentas ?? []) {
            if (c.activo === false || c.moneda !== this.data.moneda) continue;
            cuentas.push({ id: c.id, texto: `${e.sigla || e.nombre} · ${c.numeroCuenta}` });
          }
        }
        this.cuentasBancarias.set(cuentas.sort((a, b) => a.texto.localeCompare(b.texto)));
        this.formasPago.set(formasPago.filter((f) => f.activo !== false));
        this.cuentasPlan.set(cuentasPlan.filter((d) => d.activo !== false));
        this.personas.set(personas.data ?? []);
        this.kardexAbiertos.set(kardex.filter((k) => k.activo !== false));
        this.cargandoCatalogos.set(false);
        this.precargarSiEdicion();
      },
      error: () => {
        this.cargandoCatalogos.set(false);
        this.snackBar.open('No se pudieron cargar los catálogos', 'Cerrar', {
          duration: 4000,
        });
        this.precargarSiEdicion();
      },
    });
  }

  private precargarSiEdicion(): void {
    const m = this.data.movimiento;
    if (m) {
      const ingreso = Number(m.ingreso);
      this.form.patchValue({
        fecha: this.parseFecha(m.fecha),
        tipo: ingreso > 0 ? 'INGRESO' : 'EGRESO',
        monto: ingreso > 0 ? ingreso : Number(m.egreso),
        tipoCambio: m.tipoCambio != null ? Number(m.tipoCambio) : null,
        concepto: m.concepto,
        idPlanCuentas:
          m.idPlanCuentas ??
          (m.planCuentas && typeof m.planCuentas === 'object'
            ? m.planCuentas.id
            : null),
        // Campo único: comprobante o factura; si tenía los dos, la factura se conserva.
        nroComprobante: unirComprobante(m.nroComprobante, m.facturaRecibo).comprobante,
        facturaRecibo: unirComprobante(m.nroComprobante, m.facturaRecibo).facturaConservada,
        idFormaPago: m.idFormaPago ?? null,
        beneficiario: m.persona ?? m.entregaFondosA ?? '',
      });
      if (this.origen) {
        // El back solo aplica concepto y plan de cuentas en estas filas.
        for (const control of [
          this.f.fecha,
          this.f.tipo,
          this.f.monto,
          this.f.tipoCambio,
          this.f.nroComprobante,
          this.f.facturaRecibo,
          this.f.idFormaPago,
          this.f.beneficiario,
          this.f.kardex,
        ]) {
          control.disable({ emitEvent: false });
        }
        if (this.esPagoValorizacion) this.f.fecha.enable({ emitEvent: false });
        // En un traspaso se corrige también el N° de cheque / comprobante (el
        // back lo copia al traspaso y a la libreta).
        if (this.esTraspaso) this.f.nroComprobante.enable({ emitEvent: false });
      } else if (this.cargadoDesdeKardex) {
        this.f.beneficiario.disable({ emitEvent: false });
      }
      // Ya cargado en un kardex: se muestra cuál. Si es un movimiento propio
      // de la caja (sin documento detrás) y su kardex sigue abierto, se puede
      // corregir: pasarlo a otro kardex (otro titular, el principal o un
      // sub-kardex) o dejarlo vacío para sacarlo del kardex.
      if (this.data.movimiento?.idMovimientoKardex) {
        const codigos = (m.kardexDestino ?? []).map((d) => d.codigo);
        const actual =
          codigos.length === 1
            ? this.kardexAbiertos().find((k) => k.codigo === codigos[0]) ?? null
            : null;
        if (actual && this.cargadoDesdeKardex) {
          this.kardexOriginal = actual;
          this.f.kardex.setValue(actual, { emitEvent: false });
        } else {
          const destino = (m.kardexDestino ?? [])
            .map((d) => `${d.codigo} ${d.titular}`.trim())
            .join(', ');
          this.f.kardex.setValue(destino || 'Cargado en un kardex', { emitEvent: false });
          this.f.kardex.disable({ emitEvent: false });
        }
      }
    } else if (this.data.fechaSugerida) {
      this.form.controls.fecha.setValue(this.parseFecha(this.data.fechaSugerida));
    }
  }

  /** Todas las cuentas imputables: si entra o sale lo dice el tipo del movimiento. */
  get cuentasPlanFiltrados(): PlanCuentas[] {
    return this.cuentasPlan();
  }

  // ---------- Autocomplete beneficiario ----------

  nombreCompleto(p: PersonaCI | PersonaMovimientoRef): string {
    return `${p.nombres} ${p.apellidoPaterno} ${p.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ');
  }

  displayBeneficiario = (valor: Beneficiario): string => {
    if (!valor) return '';
    if (typeof valor === 'string') return valor;
    const doc = (valor as PersonaCI).numeroDocumento;
    return doc
      ? `${this.nombreCompleto(valor)} — ${doc}`
      : this.nombreCompleto(valor);
  };

  private filtrarPersonas(
    valor: Beneficiario,
    lista: PersonaCI[],
  ): PersonaCI[] {
    const texto = (
      typeof valor === 'string' ? valor : valor ? this.nombreCompleto(valor) : ''
    )
      .trim()
      .toLowerCase();
    if (!texto) return lista.slice(0, 50);
    return lista
      .filter(
        (p) =>
          this.nombreCompleto(p).toLowerCase().includes(texto) ||
          (p.numeroDocumento ?? '').toLowerCase().includes(texto),
      )
      .slice(0, 50);
  }

  // ---------- Autocomplete kardex ----------

  /** Al editar: el kardex elegido es distinto del que tenía (se pasa la línea). */
  get kardexCambiado(): boolean {
    const k = this.f.kardex.value;
    return !!this.kardexOriginal && !!k && typeof k === 'object' && String(k.id) !== String(this.kardexOriginal.id);
  }

  /** Al editar: se dejó vacío el kardex que tenía (se saca del kardex). */
  get kardexQuitado(): boolean {
    return !!this.kardexOriginal && this.f.kardex.enabled && !this.kardexElegido();
  }

  titularKardex(k: Kardex): string {
    return titularDeKardex(k);
  }

  /** Persona elegida de la lista: si todavía no hay kardex, se propone el
   *  suyo (o el de su actor si lo representa, ej. un Puma -> TOQA KASA). El
   *  nombre no obliga al kardex: se puede cambiar o quitar. */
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

  /** Buscador único de kardex (el mismo de recibos y fondos): todos los
   *  kardex abiertos de cualquier tipo. */
  readonly opcionesBuscadorKardex = computed(() =>
    opcionesDesdeKardex(this.kardexAbiertos(), (k) => this.titularKardex(k)),
  );

  /** Kardex elegido en el buscador: queda en "A cuenta del kardex de" y, si
   *  no se escribió a quién se entregó, se completa con su titular. */
  alElegirKardexBuscador(o: OpcionBuscadorKardex<Kardex>): void {
    if (!this.f.kardex.enabled) return;
    this.f.kardex.setValue(o.dato);
    const b = this.f.beneficiario.value;
    if (!b || (typeof b === 'string' && !b.trim())) {
      this.f.beneficiario.setValue(this.titularKardex(o.dato));
    }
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
    this.guardando.set(true);
    const v = this.form.getRawValue();

    const request: GuardarMovimientoCajaRequest = {
      ...(this.data.movimiento ? { id: this.data.movimiento.id } : {}),
      idCaja: this.data.idCaja,
      moneda: this.data.moneda,
      fecha: this.formatFecha(v.fecha!),
      concepto: v.concepto!.trim(),
      tipo: v.tipo!,
      monto: Number(v.monto),
    };
    if (this.esUsd && v.tipoCambio != null && v.tipoCambio !== '') {
      request.tipoCambio = Number(v.tipoCambio);
    }

    const nroComprobante = (v.nroComprobante ?? '').trim();
    // En un traspaso se manda siempre (aunque vacío) para poder corregirlo o borrarlo.
    if (nroComprobante || (this.esTraspaso && this.esEdicion)) request.nroComprobante = nroComprobante;
    // Siempre se envía (aunque vacío) para poder borrarla al editar.
    request.facturaRecibo = (v.facturaRecibo ?? '').trim();
    if (v.idPlanCuentas != null) request.idPlanCuentas = v.idPlanCuentas;
    if (v.idFormaPago) request.idFormaPago = v.idFormaPago;

    const b = v.beneficiario;
    if (b && typeof b === 'object' && 'id' in b) {
      // Persona elegida de la lista: se manda su id y su nombre compuesto.
      request.idPersona = String(b.id);
      request.entregaFondosA = this.nombreCompleto(b);
    } else {
      const texto = (typeof b === 'string' ? b : '').trim();
      if (texto) request.entregaFondosA = texto;
    }

    // Kardex elegido de la lista (solo si el control está habilitado). Al
    // editar uno ya cargado: otro kardex = se pasa ahí; vacío = se saca del kardex.
    const k = this.f.kardex.enabled ? v.kardex : null;
    if (k && typeof k === 'object' && 'id' in k) {
      request.idKardex = String(k.id);
    } else if (this.esEdicion && this.kardexOriginal && this.f.kardex.enabled) {
      request.quitarKardex = true;
    }
    // Pagado por banco con cuenta de la empresa: va a la libreta.
    if (this.puedeElegirCuenta && v.idCuentaBancaria) {
      request.idCuentaBancaria = v.idCuentaBancaria;
    }

    // Pago de valorización con otra fecha: primero se mueve el pago entero
    // (caja/banco y kardex); después se guardan concepto y plan de cuentas.
    const fechaOriginal = (this.data.movimiento?.fecha ?? '').slice(0, 10);
    const cambiaFechaPago =
      this.esPagoValorizacion && !!this.origen && request.fecha !== fechaOriginal;
    const guardar$ = cambiaFechaPago
      ? this.pagoValorizacionService
          .cambiarFecha(this.origen!.id, request.fecha)
          .pipe(switchMap(() => this.movimientoCajaService.guardarMovimiento(request)))
      : this.movimientoCajaService.guardarMovimiento(request);

    guardar$.subscribe({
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
