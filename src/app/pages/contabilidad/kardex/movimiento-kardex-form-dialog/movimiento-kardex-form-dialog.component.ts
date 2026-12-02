import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
// src/app/pages/contabilidad/kardex/movimiento-kardex-form-dialog/movimiento-kardex-form-dialog.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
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
import { MatButtonToggleModule } from '@angular/material/button-toggle';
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
import {
  catchError,
  combineLatest,
  forkJoin,
  map,
  Observable,
  of,
  startWith,
} from 'rxjs';
import { PersonaCI } from '../../../configurations/models/persona.models';
import {
  CuentaFinanciera,
  PlanCuentas,
  filtrarPlanCuentas,
  textoPlanCuentas,
  EntidadFinanciera,
  FormaPago,
  MonedaCuenta,
  SIMBOLO_MONEDA,
} from '../../../configurations/parametricas/models/parametricas.models';
import { PersonaService } from '../../../configurations/services/persona.service';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import { APP_CONFIG } from 'src/app/config';
import {
  GuardarMovimientoKardexRequest,
  MovimientoKardex,
  PersonaEnMovimientoKardex,
  TipoMovimientoKardexLinea,
} from '../../models/movimiento-kardex.models';
import { TipoKardex } from '../../models/kardex.models';
import { MovimientoKardexService } from '../../services/movimiento-kardex.service';
import { ReciboService } from '../../services/recibo.service';
import { mensajeErrorBlob } from '../../../../shared/utils/descarga-archivo.util';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import {
  PagosAdicionalesFieldsComponent,
  crearFormPagosAdicionales,
  errorPagosMixtos,
  leerPagosMixtos,
} from '../../components/pagos-adicionales-fields/pagos-adicionales-fields.component';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { fijarAutorizoBancario, precargarAutorizoUsuario } from '../../../../shared/utils/autorizo.util';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { unirComprobante } from 'src/app/shared/utils/comprobante.util';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';
import { fechaPropuesta, fechaTrabajoIso } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';

export interface MovimientoKardexFormDialogData {
  idKardex: string;
  /** Tipo del kardex: en el de un CLIENTE la línea es una liquidación de
   *  minerales (DEBE, sin dinero) o un anticipo recibido (HABER, con recibo). */
  tipoKardex?: TipoKardex;
  movimiento?: MovimientoKardex | null;
  /** "YYYY-MM-DD" a proponer al crear. */
  fechaSugerida?: string;
  /** Dueño del kardex (actor o persona), para el título y como cobrador
   *  sugerido por defecto al crear. */
  nombreDestinatario?: string;
  /** Si el kardex es de tipo PERSONAL, el id de esa persona: permite
   *  precargarla como cobrador ya vinculado (no solo el texto). */
  idPersonaPropietario?: string;
}

/** El control puede tener: una PersonaCI recién elegida del autocomplete, el
 *  cobrador anidado (subset) que ya venía en un movimiento al editar, texto
 *  suelto tecleado (se ignora al guardar), o nada. */
type Cobrador = PersonaCI | PersonaEnMovimientoKardex | string | null;

/** El autocomplete de plan de cuentas guarda el objeto elegido, o el texto
 *  suelto mientras se escribe (se ignora al guardar si no coincide). */
type PlanCuentasControlValue = PlanCuentas | string | null;

@Component({
  selector: 'app-movimiento-kardex-form-dialog',
  standalone: true,
  imports: [
    EnteroInputDirective,
    ConceptoAutocompleteComponent,
    FechaInputDirective,
    MontoInputDirective,
    MayusculasDirective,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatAutocompleteModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    PagosAdicionalesFieldsComponent,
  ],
  templateUrl: './movimiento-kardex-form-dialog.component.html',
  styleUrl: './movimiento-kardex-form-dialog.component.scss',
})
export class MovimientoKardexFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(
    MatDialogRef<MovimientoKardexFormDialogComponent>,
  );
  readonly data = inject<MovimientoKardexFormDialogData>(
    MAT_DIALOG_DATA,
  );
  private readonly movimientoService = inject(MovimientoKardexService);
  private readonly reciboService = inject(ReciboService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly personaService = inject(PersonaService);
  private readonly authService = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  readonly cargandoCatalogos = signal(true);
  readonly guardando = signal(false);

  readonly formasPago = signal<FormaPago[]>([]);
  readonly cuentasPlan = signal<PlanCuentas[]>([]);
  readonly personas = signal<PersonaCI[]>([]);
  readonly personasAutorizadas = signal<PersonaCI[]>([]);
  readonly entidadesFinancieras = signal<EntidadFinanciera[]>([]);

  /** Códigos de forma de pago que NO usan cuenta bancaria (efectivo). El resto
   *  (transacción, QR, cheque, depósito…) exige cuenta + n° de comprobante. */
  private readonly CODIGOS_SIN_BANCO = new Set(['EFECTIVO']);

  get esEdicion(): boolean {
    return !!this.data.movimiento;
  }

  /** Documento que generó la línea: solo deja reclasificarla. */
  get origen(): MovimientoKardex['origen'] {
    return this.data.movimiento?.origen ?? null;
  }

  readonly form = new FormGroup({
    // Migración: con fecha de trabajo, se propone esa.
    fecha: new FormControl<Date | null>(fechaTrabajoIso() ? fechaPropuesta() : null, [Validators.required]),
    /** Migración: N° del recibo físico cuando el pago genera recibo. */
    numeroRecibo: new FormControl<number | null>(null, [Validators.min(1), Validators.pattern(/^[0-9]+$/)]),
    tipo: new FormControl<TipoMovimientoKardexLinea | null>(null, [
      Validators.required,
    ]),
    monto: new FormControl<number | string | null>(null, [
      Validators.required,
      montoDosDecimales,
      Validators.min(0.01),
    ]),
    // Moneda de la línea: en USD la caja o el banco reciben dólares y el
    // kardex el equivalente en Bs (monto × tipo de cambio).
    moneda: new FormControl<MonedaCuenta>('BS', { nonNullable: true }),
    // Bs por 1 USD; validadores dinámicos (obligatorio solo en USD).
    tipoCambio: new FormControl<number | string | null>(null),
    detalle: new FormControl('', [
      Validators.required,
      Validators.maxLength(255),
    ]),
    nroComprobante: new FormControl('', [Validators.maxLength(100)]),
    facturaRecibo: new FormControl('', [Validators.maxLength(50)]),
    // Obligatorio en la liquidación de minerales de un cliente.
    lote: new FormControl('', [Validators.maxLength(100)]),
    // "Aprobado por" del kardex; obligatorio en el kardex de un cliente.
    idPersonaAutorizo: new FormControl<string | null>(null),
    // Cheque recibido: se cobró en ventanilla (caja) o se depositó en una cuenta.
    destinoCheque: new FormControl<'CAJA' | 'CUENTA'>('CUENTA', { nonNullable: true }),
    // Sin campo en pantalla: solo conserva la subcuenta de las líneas viejas
    // al editarlas (el back la borra si no llega).
    idSubcuenta: new FormControl<number | null>(null),
    idFormaPago: new FormControl<number | null>(null),
    // Solo con forma de pago bancaria; validadores dinámicos.
    idCuentaBancaria: new FormControl<number | null>(null),
    planCuentas: new FormControl<PlanCuentasControlValue>(null),
    cobrador: new FormControl<Cobrador>(null),
    // Pago de deuda mixto: otros medios; la forma de pago principal cubre el resto.
    pagosAdicionales: crearFormPagosAdicionales(),
  });

  /** Migración: pide el N° del recibo físico cuando el registro emite un
   *  recibo de ingreso (pago de deuda, anticipo de cliente o pago mixto).
   *  Si al final no se emite recibo, el back lo ignora. */
  get pideNumeroRecibo(): boolean {
    return APP_CONFIG.migracion.reciboNumeroManual && (this.generaRecibo || this.permitePagoMixto);
  }

  get f() {
    return this.form.controls;
  }

  /** Todas las cuentas imputables: el signo lo da DEBE/HABER de la línea. */
  get cuentasPlanFiltrados(): PlanCuentas[] {
    return this.cuentasPlan();
  }

  displayPlanCuentas = (v: PlanCuentasControlValue): string =>
    !v ? '' : typeof v === 'string' ? v : textoPlanCuentas(v);

  /** Opciones del autocomplete por código, nombre o grupo; con una cuenta ya
   *  elegida se muestran todas. */
  cuentasPlanOpciones(): PlanCuentas[] {
    const v = this.f.planCuentas.value;
    return filtrarPlanCuentas(this.cuentasPlanFiltrados, typeof v === 'string' ? v : '');
  }

  private formaPagoSeleccionada(): FormaPago | undefined {
    const id = this.f.idFormaPago.value;
    return id == null ? undefined : this.formasPago().find((fp) => fp.id === id);
  }

  // ---------- Kardex de cliente ----------

  get esCliente(): boolean {
    return this.data.tipoKardex === 'CLIENTE';
  }

  /** DEBE en el kardex de un cliente: amortiza lo que le debemos con el
   *  mineral vendido. No mueve dinero; en caja queda una constancia en 0. */
  get esLiquidacionCliente(): boolean {
    return this.esCliente && this.f.tipo.value === 'DEBE';
  }

  /** HABER en el kardex de un cliente: anticipo que nos entrega (sube lo que
   *  le debemos). Entra a caja o a libreta con su recibo de ingreso. */
  get esAnticipoCliente(): boolean {
    return this.esCliente && this.f.tipo.value === 'HABER';
  }

  /** Forma de pago interna (no mueve fondos) con la que va la liquidación. */
  private formaInterna(): FormaPago | undefined {
    const internas = this.formasPago().filter((fp) => fp.afectaFondo === false);
    return (
      internas.find((fp) => (fp.codigo ?? '').toUpperCase() === 'TRANZADO') ??
      internas[0]
    );
  }

  /** Reconocimiento (bono): solo en kardex de actores, asociados o personal. */
  get admiteReconocimiento(): boolean {
    return (
      !this.esCliente &&
      this.data.tipoKardex !== 'LABORATORIO' &&
      this.data.tipoKardex !== 'INVERSION'
    );
  }

  /** Bono al titular: sale de la caja o del banco y no cambia su saldo. */
  get esReconocimiento(): boolean {
    return this.f.tipo.value === 'RECONOCIMIENTO';
  }

  /** El anticipo de un cliente y el reconocimiento son dinero real: sin
   *  formas internas. */
  formasPagoVisibles(): FormaPago[] {
    return this.esAnticipoCliente || this.esReconocimiento
      ? this.formasPago().filter((fp) => fp.afectaFondo !== false)
      : this.formasPago();
  }

  /** Cheque que nos entregan (HABER): puede ir a caja o a una cuenta. */
  get chequeRecibido(): boolean {
    return (
      this.f.tipo.value === 'HABER' &&
      (this.formaPagoSeleccionada()?.codigo ?? '').toUpperCase() === 'CHEQUE'
    );
  }

  /** Muestra "Autorizó" cuando la línea lo lleva: kardex de cliente o pago
   *  que genera recibo. */
  get muestraAutorizo(): boolean {
    // Al editar siempre: así no se pierde el que ya tenía la línea.
    return this.esCliente || this.esReconocimiento || this.generaRecibo || this.esEdicion;
  }

  /** Ajusta forma de pago, lote y autorizó según la liquidación o el
   *  anticipo de un cliente. */
  private sincronizarConceptoCliente(): void {
    const { idFormaPago, lote, idPersonaAutorizo, planCuentas } = this.f;
    const editable = !this.origen;
    const dineroObligatorio = (this.esAnticipoCliente || this.esReconocimiento) && editable;
    if (this.esLiquidacionCliente && editable) {
      const interna = this.formaInterna();
      if (interna && idFormaPago.value !== interna.id) {
        idFormaPago.setValue(interna.id, { emitEvent: false });
      }
      this.f.pagosAdicionales.clear({ emitEvent: false });
    } else if (dineroObligatorio) {
      const fp = this.formaPagoSeleccionada();
      if (fp && fp.afectaFondo === false) {
        idFormaPago.setValue(null, { emitEvent: false });
      }
    }
    idFormaPago.setValidators(dineroObligatorio ? [Validators.required] : []);
    lote.setValidators(
      this.esLiquidacionCliente && editable
        ? [Validators.required, Validators.maxLength(100)]
        : [Validators.maxLength(100)],
    );
    // Plan de cuentas siempre opcional: la contadora lo asigna después.
    planCuentas.setValidators([]);
    idFormaPago.updateValueAndValidity({ emitEvent: false });
    lote.updateValueAndValidity({ emitEvent: false });
    planCuentas.updateValueAndValidity({ emitEvent: false });
    this.sincronizarAutorizo();
    this.sincronizarCamposBanco();
  }

  /** "Autorizó" es obligatorio siempre que se muestra (sin opción vacía). */
  private sincronizarAutorizo(): void {
    const { idPersonaAutorizo } = this.f;
    idPersonaAutorizo.setValidators(
      this.muestraAutorizo && !this.origen ? [Validators.required] : [],
    );
    idPersonaAutorizo.updateValueAndValidity({ emitEvent: false });
  }

  /** El pago de una deuda personal (HABER nuevo en un kardex PERSONAL o
   *  ASOCIADO, con una forma de pago que mueve dinero) o el anticipo que nos
   *  entrega un cliente generan en el mismo paso un recibo de ingreso ya
   *  procesado. */
  get generaRecibo(): boolean {
    if (this.esEdicion || (!this.data.idPersonaPropietario && !this.esCliente)) return false;
    if (this.f.tipo.value !== 'HABER') return false;
    const formaPago = this.formasPago().find(
      (fp) => fp.id === this.f.idFormaPago.value,
    );
    return formaPago?.afectaFondo !== false;
  }

  /** Pago mixto: solo al registrar un pago (HABER) con una forma de pago que
   *  mueve dinero. Con medios adicionales el back emite un recibo de ingreso
   *  para cualquier tipo de kardex. */
  get permitePagoMixto(): boolean {
    if (this.esEdicion || this.f.tipo.value !== 'HABER') return false;
    const fp = this.formaPagoSeleccionada();
    return !!fp && fp.afectaFondo !== false;
  }

  /** Forma de pago bancaria: exige N° de comprobante (en un cheque, su N°). */
  get requiereComprobante(): boolean {
    const fp = this.formaPagoSeleccionada();
    return (
      !!fp &&
      fp.afectaFondo !== false &&
      !this.CODIGOS_SIN_BANCO.has((fp.codigo ?? '').toUpperCase())
    );
  }

  /** true cuando la forma de pago elegida exige cuenta bancaria. Un cheque
   *  recibido que se cobró en ventanilla entra a la caja, sin cuenta. */
  get requiereCuentaBancaria(): boolean {
    return (
      this.requiereComprobante &&
      !(this.chequeRecibido && this.f.destinoCheque.value === 'CAJA')
    );
  }

  /** Cuentas activas del banco en la moneda de la línea (el back rechaza
   *  una cuenta de otra moneda). */
  cuentasDe(e: EntidadFinanciera): CuentaFinanciera[] {
    const moneda = this.moneda;
    // Pagando con cheque solo se ofrecen las cuentas que tienen chequera.
    const soloChequera = this.pagoConCheque;
    return (e.cuentas ?? []).filter(
      (c) =>
        c.activo !== false &&
        c.moneda === moneda &&
        (!soloChequera || !!c.manejaCheques),
    );
  }

  /** DEBE o reconocimiento (sale plata) pagado con cheque. */
  get pagoConCheque(): boolean {
    return (
      (this.f.tipo.value === 'DEBE' || this.esReconocimiento) &&
      (this.formaPagoSeleccionada()?.codigo ?? '').toUpperCase() === 'CHEQUE'
    );
  }

  /** Al pasar a CHEQUE, si la cuenta elegida no tiene chequera se limpia. */
  private descartarCuentaSinChequera(): void {
    const id = this.f.idCuentaBancaria.value;
    if (id == null) return;
    const sigue = this.entidadesFinancieras().some((e) =>
      this.cuentasDe(e).some((c) => c.id === id),
    );
    if (!sigue) this.f.idCuentaBancaria.setValue(null);
  }

  /** Bancos con al menos una cuenta en la moneda de la línea. */
  entidadesConCuentas(): EntidadFinanciera[] {
    return this.entidadesFinancieras().filter(
      (e) => this.cuentasDe(e).length > 0,
    );
  }

  // ---------- Moneda y tipo de cambio ----------

  get moneda(): MonedaCuenta {
    return this.f.moneda.value;
  }

  get esUsd(): boolean {
    return this.moneda === 'USD';
  }

  /** "Bs" o "$us", para la etiqueta del monto. */
  get simbolo(): string {
    return SIMBOLO_MONEDA[this.moneda];
  }

  private sincronizarTipoCambio(): void {
    const tc = this.f.tipoCambio;
    if (this.esUsd) {
      tc.setValidators([
        Validators.required,
        tipoCambioCuatroDecimales,
        Validators.min(0.0001),
      ]);
    } else {
      tc.clearValidators();
      tc.setValue(null, { emitEvent: false });
    }
    tc.updateValueAndValidity({ emitEvent: false });
  }

  tipoCambio(): number {
    const v = Number(this.f.tipoCambio.value);
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  /** Lo que registra el kardex (siempre Bs): monto × T.C. en USD. */
  equivalenteBs(): number {
    const monto = Number(this.f.monto.value);
    if (!Number.isFinite(monto) || monto <= 0) return 0;
    return Math.round(monto * this.tipoCambio() * 100) / 100;
  }


  etiquetaCuenta(c: CuentaFinanciera): string {
    return `${c.numeroCuenta} · ${SIMBOLO_MONEDA[c.moneda]}${c.alias ? ` · ${c.alias}` : ''}`;
  }

  private sincronizarCamposBanco(): void {
    const { idCuentaBancaria, nroComprobante } = this.f;
    if (this.requiereCuentaBancaria) {
      // Por nuestras cuentas autoriza siempre la representante legal.
      fijarAutorizoBancario(this.f.idPersonaAutorizo, this.personasAutorizadas(), true);
      idCuentaBancaria.setValidators([Validators.required]);
    } else {
      idCuentaBancaria.clearValidators();
      idCuentaBancaria.setValue(null, { emitEvent: false });
    }
    // Por banco el N° también va a la libreta (hasta 30); si no, hasta 100.
    nroComprobante.setValidators(
      this.requiereComprobante
        ? [Validators.required, Validators.maxLength(30)]
        : [Validators.maxLength(100)],
    );
    idCuentaBancaria.updateValueAndValidity({ emitEvent: false });
    nroComprobante.updateValueAndValidity({ emitEvent: false });
  }

  /** Lista filtrada del autocomplete de cobrador. */
  readonly cobradoresFiltrados$: Observable<PersonaCI[]> = combineLatest([
    this.form.controls.cobrador.valueChanges.pipe(startWith('')),
    toObservable(this.personas),
  ]).pipe(map(([valor, lista]) => this.filtrarPersonas(valor, lista)));

  ngOnInit(): void {
    this.f.detalle.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.detalle.setValue(up, { emitEvent: false });
    });
    this.f.nroComprobante.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.nroComprobante.setValue(up, { emitEvent: false });
    });
    this.f.facturaRecibo.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.facturaRecibo.setValue(up, { emitEvent: false });
    });

    // Al cambiar DEBE/HABER cambia la lista de plan de cuentas: se limpia el
    // elegido si ya no aplica.
    this.f.tipo.valueChanges.subscribe(() => {
      const sel = this.f.planCuentas.value;
      if (
        sel &&
        typeof sel === 'object' &&
        !this.cuentasPlanFiltrados.some((d) => d.id === sel.id)
      ) {
        this.f.planCuentas.setValue(null);
      }
      this.descartarCuentaSinChequera();
      this.sincronizarConceptoCliente();
    });
    // Al cambiar la forma de pago se prende/apaga cuenta bancaria + comprobante.
    this.f.idFormaPago.valueChanges.subscribe(() => {
      this.sincronizarAutorizo();
      this.sincronizarCamposBanco();
      this.descartarCuentaSinChequera();
    });
    // Cheque recibido: en caja no lleva cuenta bancaria.
    this.f.destinoCheque.valueChanges.subscribe(() => this.sincronizarCamposBanco());
    // Al cambiar la moneda: T.C. obligatorio solo en USD y la cuenta elegida
    // se limpia (la lista se filtra por moneda).
    this.f.moneda.valueChanges.subscribe(() => {
      this.f.idCuentaBancaria.setValue(null, { emitEvent: false });
      this.sincronizarTipoCambio();
    });

    // Cada catálogo con su propio catchError: si uno falla, los demás igual
    // llenan sus listas (mismos GET que usa el diálogo de recibo).
    forkJoin({
      formasPago: this.parametricasService
        .obtenerFormasPago()
        .pipe(catchError(() => of([] as FormaPago[]))),
      cuentasPlan: this.parametricasService
        .obtenerCuentasPlan()
        .pipe(catchError(() => of([] as PlanCuentas[]))),
      personas: this.personaService
        .listarPersonas({ page: 1, limit: 1000, activo: true })
        .pipe(catchError(() => of({ data: [] as PersonaCI[] }))),
      entidadesFinancieras: this.parametricasService
        .obtenerEntidadesFinancieras()
        .pipe(catchError(() => of([] as EntidadFinanciera[]))),
      personasAutorizadas: this.personaService
        .listarPersonasAutorizadas()
        .pipe(catchError(() => of([] as PersonaCI[]))),
    }).subscribe({
      next: ({
        formasPago,
        cuentasPlan,
        personas,
        entidadesFinancieras,
        personasAutorizadas,
      }) => {
        this.formasPago.set(formasPago.filter((f) => f.activo !== false));
        this.cuentasPlan.set(
          cuentasPlan.filter((d) => d.activo !== false),
        );
        this.personas.set(personas.data ?? []);
        this.entidadesFinancieras.set(
          (entidadesFinancieras ?? []).filter((e) => e.activo !== false),
        );
        this.personasAutorizadas.set(
          (personasAutorizadas ?? []).filter(
            (p) => p.autorizado !== false && p.activo !== false,
          ),
        );
        this.cargandoCatalogos.set(false);
        this.precargarSiEdicion();
        if (!this.esEdicion) {
          precargarAutorizoUsuario(
            this.f.idPersonaAutorizo,
            this.personasAutorizadas(),
            this.authService.user(),
          );
        }
        this.sincronizarConceptoCliente();
        this.sincronizarTipoCambio();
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
      const esUsd = m.moneda === 'USD';
      const debe = Number(m.debe);
      const haber = Number(m.haber);
      // En USD el monto editable es el original en dólares; debe/haber
      // vienen convertidos a Bs.
      const monto = esUsd
        ? Number(m.debeUsd) > 0
          ? Number(m.debeUsd)
          : Number(m.haberUsd)
        : debe > 0
          ? debe
          : Number(m.haber);
      const planCuentas =
        m.planCuentas ??
        this.cuentasPlan().find((d) => d.id === m.idPlanCuentas) ??
        null;
      this.form.patchValue({
        fecha: this.parseFecha(m.fecha),
        tipo: debe > 0 && haber > 0 ? 'RECONOCIMIENTO' : debe > 0 ? 'DEBE' : 'HABER',
        monto,
        moneda: m.moneda ?? 'BS',
        tipoCambio: m.tipoCambio != null ? Number(m.tipoCambio) : null,
        detalle: m.detalle,
        // Campo único: comprobante o factura; si tenía los dos, la factura se conserva.
        nroComprobante: unirComprobante(m.nroComprobante, m.facturaRecibo).comprobante,
        facturaRecibo: unirComprobante(m.nroComprobante, m.facturaRecibo).facturaConservada,
        lote: m.lote ?? '',
        idPersonaAutorizo: m.idPersonaAutorizo ? String(m.idPersonaAutorizo) : null,
        destinoCheque: m.idCuentaBancaria || m.cuentaBancaria ? 'CUENTA' : 'CAJA',
        idSubcuenta: m.subcuenta?.id ?? m.idSubcuenta ?? null,
        idFormaPago: m.formaPago?.id ?? m.idFormaPago ?? null,
        idCuentaBancaria: m.cuentaBancaria?.id ?? m.idCuentaBancaria ?? null,
        planCuentas,
        cobrador: m.cobrador ?? m.cobradorNombre ?? null,
      });
      // Línea sin cobrador (ej. generada por un recibo antes de este ajuste):
      // se propone el titular del kardex.
      if (!m.cobrador && !m.cobradorNombre) this.precargarCobradorTitular();
      if (this.origen) {
        // El back solo aplica la clasificación de la línea y los datos que su
        // documento no trae (comprobante, autorizó, cobrador).
        for (const control of [
          this.f.fecha,
          this.f.tipo,
          this.f.monto,
          this.f.moneda,
          this.f.tipoCambio,
          this.f.facturaRecibo,
          this.f.idFormaPago,
          this.f.idCuentaBancaria,
        ]) {
          control.disable({ emitEvent: false });
        }
      }
    } else {
      if (this.data.fechaSugerida) {
        this.form.controls.fecha.setValue(
          this.parseFecha(this.data.fechaSugerida),
        );
      }
      this.precargarCobradorTitular();
    }
  }

  /** Cobrador por defecto: el propietario del kardex. Si es una persona
   *  registrada queda vinculada de verdad (con id); si es un cliente o un
   *  actor queda su nombre, que se guarda como texto. */
  private precargarCobradorTitular(): void {
    const propia = this.data.idPersonaPropietario
      ? this.personas().find(
          (p) => String(p.id) === String(this.data.idPersonaPropietario),
        )
      : null;
    if (propia) {
      this.form.controls.cobrador.setValue(propia);
    } else if (this.data.nombreDestinatario) {
      this.form.controls.cobrador.setValue(this.data.nombreDestinatario);
    }
  }

  /** El titular del kardex no es una persona registrada (cliente o actor):
   *  se ofrece en el autocomplete como texto. */
  get titularComoTexto(): string | null {
    return !this.data.idPersonaPropietario && this.data.nombreDestinatario
      ? this.data.nombreDestinatario
      : null;
  }

  // ---------- Autocomplete cobrador ----------

  nombreCompleto(
    p: PersonaCI | PersonaEnMovimientoKardex,
  ): string {
    return `${p.nombres} ${p.apellidoPaterno} ${p.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ');
  }

  displayCobrador = (valor: Cobrador): string => {
    if (!valor) return '';
    if (typeof valor === 'string') return valor;
    const doc = (valor as PersonaCI).numeroDocumento;
    return doc ? `${this.nombreCompleto(valor)} — ${doc}` : this.nombreCompleto(valor);
  };

  private filtrarPersonas(valor: Cobrador, lista: PersonaCI[]): PersonaCI[] {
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
          p.numeroDocumento.toLowerCase().includes(texto),
      )
      .slice(0, 50);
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
    const mixto = this.permitePagoMixto && this.f.pagosAdicionales.length > 0;
    if (mixto) {
      const error = errorPagosMixtos(this.f.pagosAdicionales, Number(this.f.monto.value));
      if (error) {
        this.snackBar.open(error, 'Cerrar', { duration: 5000 });
        return;
      }
    }
    this.guardando.set(true);
    const v = this.form.getRawValue();

    const request: GuardarMovimientoKardexRequest = {
      ...(this.data.movimiento ? { id: this.data.movimiento.id } : {}),
      idKardex: this.data.idKardex,
      fecha: this.formatFecha(v.fecha!),
      detalle: v.detalle!.trim(),
      tipo: v.tipo!,
      monto: Number(v.monto),
      moneda: v.moneda,
    };
    if (v.moneda === 'USD') request.tipoCambio = Number(v.tipoCambio);

    const nroComprobante = (v.nroComprobante ?? '').trim();
    if (nroComprobante) request.nroComprobante = nroComprobante;
    const facturaRecibo = (v.facturaRecibo ?? '').trim();
    if (facturaRecibo) request.facturaRecibo = facturaRecibo;
    const lote = (v.lote ?? '').trim();
    if (lote) request.lote = lote;
    if (this.muestraAutorizo && v.idPersonaAutorizo) {
      request.idPersonaAutorizo = v.idPersonaAutorizo;
    }
    if (v.idSubcuenta) request.idSubcuenta = v.idSubcuenta;
    if (v.idFormaPago) request.idFormaPago = v.idFormaPago;
    if (this.pideNumeroRecibo && v.numeroRecibo != null && String(v.numeroRecibo).trim() !== '') {
      request.numeroRecibo = Number(v.numeroRecibo);
    }
    if (this.requiereCuentaBancaria && v.idCuentaBancaria) {
      request.idCuentaBancaria = v.idCuentaBancaria;
    }
    if (v.planCuentas && typeof v.planCuentas === 'object') {
      request.idPlanCuentas = v.planCuentas.id;
    }
    if (mixto) {
      request.pagos = leerPagosMixtos(
        {
          idFormaPago: v.idFormaPago!,
          ...(this.requiereCuentaBancaria
            ? { idCuentaBancaria: v.idCuentaBancaria! }
            : {}),
          ...(this.requiereComprobante
            ? { nroComprobante: (v.nroComprobante ?? '').trim() }
            : {}),
        },
        this.f.pagosAdicionales,
        Number(v.monto),
      );
    }

    const cobrador = v.cobrador;
    if (cobrador && typeof cobrador === 'object' && 'id' in cobrador) {
      request.idCobrador = String(cobrador.id);
    } else if (typeof cobrador === 'string' && cobrador.trim()) {
      // No es una persona registrada (ej. el titular cliente): va como texto.
      request.cobradorNombre = cobrador.trim().toUpperCase();
    }

    this.movimientoService.guardar(request).subscribe({
      next: (movimiento) => {
        this.guardando.set(false);
        const recibo = movimiento?.recibo;
        this.snackBar.open(
          recibo
            ? `Registrado: se generó el recibo ${recibo.serie}-${String(recibo.numero).padStart(4, '0')}`
            : this.esEdicion
              ? 'Movimiento actualizado'
              : 'Movimiento registrado',
          'Cerrar',
          { duration: recibo ? 5000 : 3000 },
        );
        if (recibo) this.abrirPdfRecibo(recibo.id);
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

  /** Abre en otra pestaña el recibo de ingreso que generó el pago. */
  private abrirPdfRecibo(idRecibo: string): void {
    this.reciboService.obtenerPdfDetallado(idRecibo).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => window.URL.revokeObjectURL(url), 60000);
      },
      error: async (err) => {
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ??
            'El pago se registró, pero no se pudo abrir el PDF del recibo. Imprímelo desde Recibos.',
          'Cerrar',
          { duration: 6000 },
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
