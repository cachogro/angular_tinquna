// src/app/pages/contabilidad/recibos/recibo-form-dialog/recibo-form-dialog.component.ts
//
// Diálogo único para los dos caminos que llevan a un recibo:
//  - modo 'GENERAR'  → solo cabecera (fecha, forma de pago, monto total,
//    concepto, contraparte). POST sin `detalles` → recibo en BORRADOR.
//  - modo 'PROCESAR' → cabecera completa + reparto a kardex + efectivo resto.
//      · sin `data.recibo`  → alta directa: POST con `detalles` (one-shot,
//        queda PROCESADO sin pasar por BORRADOR).
//      · con `data.recibo`  → procesa ese BORRADOR: la cabecera básica
//        (fecha, monto, concepto, contraparte) va bloqueada; PATCH
//        /:id/procesar con `detalles` + forma de pago / banco / tipo mov.
//  - modo 'CORREGIR' (etapa de migración) → todo el recibo precargado y
//    editable menos el tipo; PUT /:id/corregir con el recibo completo. Si
//    estaba PROCESADO pide el reparto (el back rehace kardex, caja y banco);
//    un BORRADOR se corrige solo en su cabecera.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  KardexBuscadorComponent,
  OpcionBuscadorKardex,
} from '../../components/kardex-buscador/kardex-buscador.component';
import { ChequeHintComponent } from '../../components/cheque-hint/cheque-hint.component';
import {
  PagosAdicionalesFieldsComponent,
  crearFilaPagoAdicional,
  crearFormPagosAdicionales,
  errorPagosMixtos,
  leerPagosMixtos,
} from '../../components/pagos-adicionales-fields/pagos-adicionales-fields.component';
import { MedioPagoRequest, mediosMixtos } from '../../models/medio-pago.models';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AdvertenciasRegistroComponent } from '../../components/advertencias-registro/advertencias-registro.component';
import { AdvertenciasRegistroRequest } from '../../services/asistente-registro.service';
import {
  AbstractControl,
  FormArray,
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
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, combineLatest, forkJoin, map, Observable, of, startWith } from 'rxjs';
import {
  ActorProductivoMinero,
  PersonaCI,
} from '../../../configurations/models/persona.models';
import {
  Cliente,
  CuentaFinanciera,
  Inversion,
  Laboratorio,
  PlanCuentas,
  filtrarPlanCuentas,
  textoPlanCuentas,
  EntidadFinanciera,
  FormaPago,
  MonedaCuenta,
  SIMBOLO_MONEDA,
} from '../../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import { APP_CONFIG } from 'src/app/config';
import { PersonaService } from '../../../configurations/services/persona.service';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { fijarAutorizoBancario, precargarAutorizoUsuario } from '../../../../shared/utils/autorizo.util';
import {
  ContraparteReciboRequest,
  DestinoDetalleRecibo,
  DetalleReciboRequest,
  GenerarReciboRequest,
  ProcesarReciboRequest,
  Recibo,
  TipoRecibo,
} from '../../models/recibo.models';
import { KardexService } from '../../services/kardex.service';
import { Kardex } from '../../models/kardex.models';
import { ReciboService } from '../../services/recibo.service';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';

import { fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';
import { coincideBusqueda } from '../../utils/busqueda.util';
import {
  OpcionBuscable,
  SelectBuscableComponent,
} from '../../components/select-buscable/select-buscable.component';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
export type ReciboFormModo = 'GENERAR' | 'PROCESAR' | 'CORREGIR';

export interface ReciboFormDialogData {
  tipo: TipoRecibo;
  modo: ReciboFormModo;
  /** Solo en modo 'PROCESAR': el BORRADOR que se está procesando. */
  recibo?: Recibo;
  /** Sin `recibo`: datos ya conocidos (ej. anticipo de una recepción). */
  prefill?: ReciboPrefill;
}

/** Datos precargados del recibo. Con `idRecepcionMineral` o
 *  `idValorizacionMineral` el monto queda bloqueado (el back exige que
 *  coincida con el anticipo o con el líquido pagable, en Bs). */
export interface ReciboPrefill {
  /** YYYY-MM-DD */
  fecha: string;
  /** null = lo teclea el usuario (ej. anticipo de venta de lote). */
  montoTotal: number | null;
  concepto: string;
  /** Proveedor de la recepción: persona, actor productivo o externo. Solo
   *  se precarga como contraparte si tiene kardex abierto; si no, el usuario
   *  decide en el recibo a qué kardex afecta (ver `nombreContraparte`). */
  idPersona?: string | null;
  idActorProductivoMinero?: string | null;
  /** Nombre del titular del kardex (aviso si no tiene kardex abierto). */
  nombreContraparte?: string;
  /** Quien físicamente recibió / entregó la plata ("Entregué fondos a").
   *  Sin él se usa nombreContraparte. */
  nombreFisico?: string;
  idRecepcionMineral?: string;
  idValorizacionMineral?: string;
  /** Cobro a un cliente comprador (`idCliente`): contraparte fija = el
   *  cliente y TODO el monto va a su kardex (una sola línea CLIENTE, sin
   *  efectivo suelto); entra a caja o, con forma de pago bancaria, a la
   *  libreta. Moneda y tipo de cambio editables. Con `idVentaLote` es el
   *  anticipo/pago de ese lote; sin él, un anticipo a la cuenta corriente
   *  del cliente (paga sus lotes a medida que se liquidan). */
  idVentaLote?: string;
  idCliente?: string;
  /** Código de lote que se estampa en la línea del kardex. */
  lote?: string;
  moneda?: MonedaCuenta;
  tipoCambio?: number | null;
}

/** El control puede tener una PersonaCI recién elegida del autocomplete,
 *  texto suelto tecleado (inválido al guardar), o nada. */
type PersonaControlValue = PersonaCI | string | null;

type ContraparteTipo = 'PERSONA' | 'ACTOR' | 'CLIENTE' | 'LABORATORIO' | 'INVERSION' | 'TEXTO';

/** El autocomplete de plan de cuentas guarda el objeto elegido, o el texto
 *  suelto mientras se escribe (se ignora al guardar si no coincide). */
type PlanCuentasControlValue = PlanCuentas | string | null;

/** Las filas del formulario son solo reparto a kardex; el efectivo es el
 *  resto calculado (monto total − suma de filas) y no se teclea. */
type DestinoFila = Exclude<DestinoDetalleRecibo, 'EFECTIVO'>;

/** Opción del desplegable combinado de reparto: persona o actor, ambos con
 *  kardex ABIERTO. */
interface DestinatarioKardex {
  tipo: DestinoFila;
  id: string;
  /** Sub-kardex elegido (KA-005-2…); sin él, el kardex principal del titular. */
  idKardex?: string;
  label: string;
  buscar: string;
}

type DestinatarioControlValue = DestinatarioKardex | string | null;

@Component({
  selector: 'app-recibo-form-dialog',
  standalone: true,
  imports: [
    EnteroInputDirective,
    ConceptoAutocompleteComponent,
    AdvertenciasRegistroComponent,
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
    MatTooltipModule,
    MatAutocompleteModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    ChequeHintComponent,
    PagosAdicionalesFieldsComponent,
    KardexBuscadorComponent,
    SelectBuscableComponent,
  ],
  templateUrl: './recibo-form-dialog.component.html',
  styleUrl: './recibo-form-dialog.component.scss',
})
export class ReciboFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<ReciboFormDialogComponent>);
  readonly data = inject<ReciboFormDialogData>(MAT_DIALOG_DATA);
  private readonly reciboService = inject(ReciboService);
  private readonly kardexService = inject(KardexService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly personaService = inject(PersonaService);
  private readonly authService = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  readonly cargandoCatalogos = signal(true);
  readonly guardando = signal(false);

  readonly formasPago = signal<FormaPago[]>([]);
  readonly cuentasPlan = signal<PlanCuentas[]>([]);
  readonly personas = signal<PersonaCI[]>([]);
  /** Todas las personas activas, tengan o no kardex propio: sugerencias de
   *  "Entregué fondos a / Recibí fondos de" (ej. quien entrega a nombre de
   *  una corporación, `kardexEnActor`, no tiene kardex propio). */
  readonly personasTodas = signal<PersonaCI[]>([]);
  readonly actores = signal<ActorProductivoMinero[]>([]);
  readonly clientes = signal<Cliente[]>([]);
  readonly laboratorios = signal<Laboratorio[]>([]);
  /** Inversiones de la empresa (construcción, vehículo...) con kardex abierto. */
  readonly inversiones = signal<Inversion[]>([]);
  readonly entidadesFinancieras = signal<EntidadFinanciera[]>([]);
  readonly personasAutorizadas = signal<PersonaCI[]>([]);
  /** Código del kardex abierto por destinatario ("ACTOR:5" → "KA-001"). */
  readonly codigosKardex = signal<Map<string, string>>(new Map());
  /** Sub-kardex abiertos (KA-005-2…): opciones propias del reparto. */
  readonly subKardexAbiertos = signal<Kardex[]>([]);
  /** Todos los kardex abiertos (principales y sub-kardex) por id: al corregir,
   *  para mostrar en qué kardex está la línea aunque la cabecera del recibo
   *  no tenga persona/actor (recibos ligados a mano o de inversión). */
  private readonly kardexAbiertosPorId = signal<Map<string, Kardex>>(new Map());


  /** Nombre del proveedor de la recepción/valorización cuando no se pudo
   *  precargar como contraparte (no tiene kardex abierto): el usuario debe
   *  elegir a qué kardex afecta el recibo, o dejarlo como externo. */
  readonly contrapartePendiente = signal<string | null>(null);

  /** Códigos de forma de pago que NO usan cuenta bancaria (efectivo). El resto
   *  (QR, transferencia, cheque, depósito…) exige cuenta + n° de comprobante. */
  private readonly CODIGOS_SIN_BANCO = new Set(['EFECTIVO']);

  /** true en 'GENERAR': solo se guarda la cabecera mínima (BORRADOR). */
  get esGenerar(): boolean {
    return this.data.modo === 'GENERAR';
  }

  /** true cuando se está procesando un BORRADOR existente: la cabecera básica
   *  va de solo lectura y el submit es PATCH /:id/procesar. */
  get esBorrador(): boolean {
    return this.data.modo === 'PROCESAR' && !!this.data.recibo;
  }

  /** 'CORREGIR': recibo ya creado, todo editable menos el tipo. */
  get esCorregir(): boolean {
    return this.data.modo === 'CORREGIR' && !!this.data.recibo;
  }

  /** 'PROCESAR' (directo o sobre borrador) pide el reparto a kardex; al
   *  corregir, solo si el recibo ya estaba PROCESADO. */
  get pideDetalles(): boolean {
    if (this.esCorregir) return this.data.recibo!.estado === 'PROCESADO';
    return this.data.modo === 'PROCESAR';
  }

  get esIngreso(): boolean {
    return this.data.tipo === 'INGRESO';
  }

  get labelContraparte(): string {
    return this.esIngreso ? 'Recibí de' : 'Entregué a';
  }

  get labelPlanCuentas(): string {
    return 'Plan de cuentas (opcional)';
  }

  get titulo(): string {
    const t = this.esIngreso ? 'ingreso' : 'egreso';
    if (this.esGenerar) return `Generar ${t}`;
    if (this.esCorregir) {
      return `Corregir recibo ${this.codigoRecibo(this.data.recibo!)}`;
    }
    if (this.esBorrador) {
      return `Procesar recibo ${this.codigoRecibo(this.data.recibo!)}`;
    }
    return `Procesar ${t}`;
  }

  /** Migración: se teclea el N° del talonario físico. Al crear un recibo
   *  (vacío = lo asigna el sistema) y al corregirlo (precargado con el
   *  actual). Al procesar un BORRADOR el número ya existe: se cambia desde
   *  la bandeja ("Cambiar N°"). */
  get pideNumeroRecibo(): boolean {
    return APP_CONFIG.migracion.reciboNumeroManual && !this.esBorrador;
  }

  readonly form = new FormGroup({
    numeroRecibo: new FormControl<number | null>(null, [
      Validators.min(1),
      Validators.pattern(/^\d+$/),
    ]),
    // Arranca con la fecha actual; al procesar un borrador o precargar desde
    // recepción se reemplaza por la fecha que ya trae el recibo.
    fecha: new FormControl<Date | null>(this.hoy(), [Validators.required]),
    montoTotal: new FormControl<number | string | null>(null, [
      Validators.required,
      montoDosDecimales,
      Validators.min(0.01),
    ]),
    // Moneda del recibo: montoTotal y reparto van en esta moneda. Se fija al
    // crear el borrador; un anticipo de recepción solo puede ser BS.
    moneda: new FormControl<MonedaCuenta>('BS', { nonNullable: true }),
    // Bs por 1 USD; validadores dinámicos (obligatorio solo en USD).
    tipoCambio: new FormControl<number | string | null>(null),
    concepto: new FormControl('', [
      Validators.required,
      Validators.maxLength(255),
    ]),
    // Quién autorizó el recibo: obligatoria, debe salir del catálogo de
    // personas autorizadas. Fija desde que se crea el recibo.
    idPersonaAutorizo: new FormControl<string | null>(null, [
      Validators.required,
    ]),
    // Forma de pago: obligatoria en los dos modos.
    idFormaPago: new FormControl<number | null>(null, [Validators.required]),
    // Solo aplican con forma de pago bancaria; validadores dinámicos.
    idCuentaBancaria: new FormControl<number | null>(null),
    nroComprobante: new FormControl<string | null>(null),
    // Pago mixto: otros medios además de la forma de pago de arriba, que
    // cubre el resto (monto total − suma de estas filas).
    pagosAdicionales: crearFormPagosAdicionales(),
    // Plan de cuentas de la porción EFECTIVO (el de cada fila de reparto va
    // dentro de su propio FormGroup). Obligatorio solo si hay efectivo > 0.
    planCuentasEfectivo: new FormControl<PlanCuentasControlValue>(null),
    // Contraparte "Recibí de / Entregué a": una de las tres.
    contraparteTipo: new FormControl<ContraparteTipo>('PERSONA'),
    personaContraparte: new FormControl<PersonaControlValue>(null),
    idActorContraparte: new FormControl<string | null>(null),
    idClienteContraparte: new FormControl<string | null>(null),
    idLaboratorioContraparte: new FormControl<string | null>(null),
    idInversionContraparte: new FormControl<string | null>(null),
    // Titular con sub-kardex (KA-005-2 compra de camión, KI-001-2 instalación
    // eléctrica...): a cuál de sus kardex va el efectivo. null = el principal.
    idKardexContraparte: new FormControl<string | null>(null),
    // "Entregué fondos a" / "Recibí fondos de": quien físicamente recibió o
    // entregó la plata (texto libre). Es lo que sale impreso y lo que va en
    // caja/banco y cobrador del kardex; el kardex afectado se elige aparte
    // (contraparteTipo), y puede no haber ninguno.
    nombreFisico: new FormControl<string | null>(null, [
      Validators.required,
      Validators.maxLength(255),
    ]),
    // Reparto a kardex; el resto (montoTotal − suma) va a efectivo.
    detalles: new FormArray<FormGroup>([]),
  });

  get f() {
    return this.form.controls;
  }

  // ---------- Avisos antes de guardar ----------

  private readonly valoresAviso = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  /** N° de recibo ya usado en la serie, posible duplicado (misma persona y
   *  monto en fechas cercanas) y monto igual al N° de comprobante. */
  readonly datosAdvertencias = computed<AdvertenciasRegistroRequest | null>(() => {
    const v = this.valoresAviso();
    if (!v) return null;
    const monto = Number(String(v.montoTotal ?? '').replace(/,/g, ''));
    const p = v.personaContraparte as PersonaControlValue;
    const persona = !p ? '' : typeof p === 'string' ? p
      : [p.nombres, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(' ');
    const numero = Number(v.numeroRecibo);
    return {
      origen: 'RECIBO',
      fecha: v.fecha ? this.formatFecha(v.fecha) : null,
      // En moneda extranjera el monto no se compara con la caja en Bs; al
      // corregir, el propio recibo ya está en caja (no es duplicado).
      monto: monto > 0 && v.moneda !== 'USD' && !this.esCorregir ? monto : null,
      ingreso: this.esIngreso,
      nombre: [v.nombreFisico, persona].filter(Boolean).join(' ') || null,
      nroComprobante: v.nroComprobante || null,
      concepto: v.concepto || null,
      serie: this.pideNumeroRecibo ? (this.esIngreso ? 'R' : 'C') : null,
      numeroRecibo: this.pideNumeroRecibo && numero > 0 ? numero : null,
      idReciboExcluir: this.esCorregir ? this.data.recibo?.id ?? null : null,
    };
  });

  usarNumeroRecibo(n: number): void {
    this.f.numeroRecibo.setValue(n);
  }

  get detalles(): FormArray {
    return this.form.controls.detalles;
  }

  get filas(): FormGroup[] {
    return this.detalles.controls as FormGroup[];
  }

  get contraparteTipo(): ContraparteTipo {
    return this.f.contraparteTipo.value ?? 'PERSONA';
  }

  /** Autocomplete de la persona contraparte del recibo. */
  readonly personasContraparte$: Observable<PersonaCI[]> = combineLatest([
    this.form.controls.personaContraparte.valueChanges.pipe(startWith('')),
    toObservable(this.personas),
  ]).pipe(map(([valor, lista]) => this.filtrarPersonas(valor, lista)));

  /** Sugerencias de "Entregué fondos a / Recibí fondos de" (se guarda el texto). */
  readonly personasNombreFisico$: Observable<PersonaCI[]> = combineLatest([
    this.form.controls.nombreFisico.valueChanges.pipe(startWith('')),
    toObservable(this.personasTodas),
  ]).pipe(map(([valor, lista]) => this.filtrarPersonas(valor ?? '', lista)));

  /**
   * Persona elegida como "Entregué fondos a": si todavía no se eligió
   * kardex, se propone el que le corresponde. Un representante de un actor
   * (`kardexEnActor`, ej. un Puma) propone el kardex del actor (TOQA KASA);
   * si no, su propio kardex abierto. Es solo una sugerencia: el nombre no
   * obliga al kardex y se puede cambiar o dejar "Ninguno".
   */
  alElegirNombreFisico(p: PersonaCI): void {
    if (this.f.contraparteTipo.disabled || this.nombreTitularElegido()) return;
    const codigos = this.codigosKardex();
    const idActor = p.idActorProductivoMinero;
    if (p.kardexEnActor && idActor && codigos.has(`ACTOR:${idActor}`)) {
      this.f.contraparteTipo.setValue('ACTOR');
      this.f.idActorContraparte.setValue(String(idActor));
    } else if (codigos.has(`PERSONAL:${p.id}`)) {
      this.f.contraparteTipo.setValue('PERSONA');
      this.f.personaContraparte.setValue(p);
    }
  }

  ngOnInit(): void {
    this.f.concepto.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.concepto.setValue(up, { emitEvent: false });
    });
    this.f.nroComprobante.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.nroComprobante.setValue(up, { emitEvent: false });
    });
    this.f.nombreFisico.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.nombreFisico.setValue(up, { emitEvent: false });
    });
    // Al elegir el titular del kardex, si todavía no se escribió a quién se
    // entregó / de quién se recibió, se propone su nombre.
    for (const control of [
      this.f.personaContraparte,
      this.f.idActorContraparte,
      this.f.idClienteContraparte,
      this.f.idLaboratorioContraparte,
      this.f.idInversionContraparte,
    ] as AbstractControl[]) {
      control.valueChanges.subscribe(() => {
        // Otro titular: el sub-kardex elegido ya no corresponde.
        this.f.idKardexContraparte.setValue(null, { emitEvent: false });
        this.proponerNombreFisico();
      });
    }

    // Al cambiar la forma de pago, se prende/apaga cuenta bancaria + comprobante.
    this.f.idFormaPago.valueChanges.subscribe(() => {
      this.sincronizarCamposBanco();
      this.descartarCuentaSinChequera();
    });
    // Al cambiar la moneda: T.C. obligatorio solo en USD y la cuenta elegida
    // se limpia (la lista de cuentas se filtra por moneda).
    this.f.moneda.valueChanges.subscribe(() => {
      this.f.idCuentaBancaria.setValue(null, { emitEvent: false });
      this.sincronizarTipoCambio();
    });
    // Al cambiar el tipo de contraparte, se limpia lo que ya no aplica.
    this.f.contraparteTipo.valueChanges.subscribe(() => {
      this.f.personaContraparte.setValue(null, { emitEvent: false });
      this.f.idActorContraparte.setValue(null, { emitEvent: false });
      this.f.idClienteContraparte.setValue(null, { emitEvent: false });
      this.f.idLaboratorioContraparte.setValue(null, { emitEvent: false });
      this.f.idInversionContraparte.setValue(null, { emitEvent: false });
      this.f.idKardexContraparte.setValue(null, { emitEvent: false });
    });

    forkJoin({
      formasPago: this.parametricasService.obtenerFormasPago(),
      cuentasPlan: this.parametricasService.obtenerCuentasPlan(),
      personas: this.personaService.listarPersonas({
        page: 1,
        limit: 1000,
        activo: true,
      }),
      actores: this.personaService.getAllActoresMineros(),
      clientes: this.parametricasService.getAllClientes(),
      laboratorios: this.parametricasService.obtenerLaboratorios(),
      inversiones: this.parametricasService
        .obtenerInversiones()
        .pipe(catchError(() => of([] as Inversion[]))),
      entidadesFinancieras:
        this.parametricasService.obtenerEntidadesFinancieras(),
      personasAutorizadas: this.personaService.listarPersonasAutorizadas(),
      // Solo personas/actores/clientes con un kardex ABIERTO son elegibles en el recibo.
      // El kardex de personas se partió en dos tipos (PERSONAL = personal
      // interno de TINKURIKUNA, ASOCIADO = el resto), pero para el recibo
      // ambos siguen siendo "destino: PERSONAL" — hay que juntar los dos
      // listados para no perder a los asociados con kardex abierto.
      kardexPersonal: this.kardexService.listar({
        tipo: 'PERSONAL',
        estado: 'ABIERTO', soloActivos: true,
        limit: 1000,
      }),
      kardexAsociado: this.kardexService.listar({
        tipo: 'ASOCIADO',
        estado: 'ABIERTO', soloActivos: true,
        limit: 1000,
      }),
      kardexActor: this.kardexService.listar({
        tipo: 'ACTOR',
        estado: 'ABIERTO', soloActivos: true,
        limit: 1000,
      }),
      kardexCliente: this.kardexService.listar({
        tipo: 'CLIENTE',
        estado: 'ABIERTO', soloActivos: true,
        limit: 1000,
      }),
      kardexLaboratorio: this.kardexService.listar({
        tipo: 'LABORATORIO',
        estado: 'ABIERTO', soloActivos: true,
        limit: 1000,
      }),
      kardexInversion: this.kardexService
        .listar({ tipo: 'INVERSION', estado: 'ABIERTO', soloActivos: true, limit: 1000 })
        .pipe(catchError(() => of({ data: [] as Kardex[] }))),
    }).subscribe({
      next: ({
        formasPago,
        cuentasPlan,
        personas,
        actores,
        clientes,
        laboratorios,
        inversiones,
        entidadesFinancieras,
        personasAutorizadas,
        kardexPersonal,
        kardexAsociado,
        kardexActor,
        kardexCliente,
        kardexLaboratorio,
        kardexInversion,
      }) => {
        this.formasPago.set(formasPago.filter((f) => f.activo !== false));
        this.cuentasPlan.set(
          cuentasPlan.filter((d) => d.activo !== false),
        );

        const idsPersonaConKardex = new Set(
          [...(kardexPersonal.data ?? []), ...(kardexAsociado.data ?? [])]
            .map((k) => String(k.idPersona ?? k.persona?.id ?? ''))
            .filter(Boolean),
        );
        // Código del kardex principal abierto de cada destinatario
        // ("PERSONAL:15" → "KP-002"); los sub-kardex (KA-005-2…) van aparte
        // como opciones propias del reparto.
        const codigos = new Map<string, string>();
        const subs: Kardex[] = [];
        const registrar = (clave: string, k: Kardex) => {
          if (k.subKardex) subs.push(k);
          else codigos.set(clave, k.codigo);
        };
        for (const k of [
          ...(kardexPersonal.data ?? []),
          ...(kardexAsociado.data ?? []),
        ]) {
          registrar(`PERSONAL:${k.idPersona ?? k.persona?.id}`, k);
        }
        for (const k of kardexActor.data ?? []) {
          registrar(
            `ACTOR:${k.idActorProductivoMinero ?? k.actorProductivoMinero?.id}`,
            k,
          );
        }
        for (const k of kardexCliente.data ?? []) {
          registrar(`CLIENTE:${k.idCliente ?? k.cliente?.id}`, k);
        }
        for (const k of kardexLaboratorio.data ?? []) {
          registrar(`LABORATORIO:${k.idLaboratorio ?? k.laboratorio?.id}`, k);
        }
        for (const k of kardexInversion.data ?? []) {
          registrar(`INVERSION:${k.idInversion ?? k.inversion?.id}`, k);
        }
        this.codigosKardex.set(codigos);
        this.subKardexAbiertos.set(subs);
        this.kardexAbiertosPorId.set(
          new Map(
            [
              ...(kardexPersonal.data ?? []),
              ...(kardexAsociado.data ?? []),
              ...(kardexActor.data ?? []),
              ...(kardexCliente.data ?? []),
              ...(kardexLaboratorio.data ?? []),
              ...(kardexInversion.data ?? []),
            ].map((k) => [String(k.id), k] as [string, Kardex]),
          ),
        );
        const idsActorConKardex = new Set(
          (kardexActor.data ?? [])
            .map((k) =>
              String(k.idActorProductivoMinero ?? k.actorProductivoMinero?.id ?? ''),
            )
            .filter(Boolean),
        );
        const idsClienteConKardex = new Set(
          (kardexCliente.data ?? [])
            .map((k) => String(k.idCliente ?? k.cliente?.id ?? ''))
            .filter(Boolean),
        );
        this.personasTodas.set(personas.data ?? []);
        this.personas.set(
          (personas.data ?? []).filter((p) =>
            idsPersonaConKardex.has(String(p.id)),
          ),
        );
        this.actores.set(
          (actores ?? []).filter((a) => idsActorConKardex.has(String(a.id))),
        );
        this.clientes.set(
          (clientes ?? []).filter((c) => idsClienteConKardex.has(String(c.id))),
        );
        const idsLaboratorioConKardex = new Set(
          (kardexLaboratorio.data ?? [])
            .map((k) => String(k.idLaboratorio ?? k.laboratorio?.id ?? ''))
            .filter(Boolean),
        );
        this.laboratorios.set(
          (laboratorios ?? []).filter((l) =>
            idsLaboratorioConKardex.has(String(l.id)),
          ),
        );
        const idsInversionConKardex = new Set(
          (kardexInversion.data ?? [])
            .map((k) => String(k.idInversion ?? k.inversion?.id ?? ''))
            .filter(Boolean),
        );
        this.inversiones.set(
          (inversiones ?? []).filter(
            (i) => i.activo !== false && idsInversionConKardex.has(String(i.id)),
          ),
        );

        this.entidadesFinancieras.set(
          (entidadesFinancieras ?? []).filter((e) => e.activo !== false),
        );
        this.personasAutorizadas.set(
          (personasAutorizadas ?? []).filter(
            (p) => p.autorizado !== false && p.activo !== false,
          ),
        );
        this.cargandoCatalogos.set(false);
        if (this.esCorregir) this.prefillParaCorregir(this.data.recibo!);
        else if (this.data.recibo) this.prefillDesdeBorrador(this.data.recibo);
        else if (this.data.prefill) this.aplicarPrefill(this.data.prefill);
        precargarAutorizoUsuario(
          this.form.controls.idPersonaAutorizo,
          this.personasAutorizadas(),
          this.authService.user(),
        );
        this.sincronizarCamposBanco();
        this.sincronizarTipoCambio();
      },
      error: () => {
        this.cargandoCatalogos.set(false);
        this.snackBar.open('No se pudieron cargar los catálogos', 'Cerrar', {
          duration: 4000,
        });
      },
    });
  }

  /** Precarga la cabecera con datos ya conocidos; el usuario completa el resto. */
  private aplicarPrefill(p: ReciboPrefill): void {
    this.form.patchValue({
      fecha: this.parseFecha(p.fecha) ?? this.hoy(),
      montoTotal: p.montoTotal,
      concepto: p.concepto,
    });
    // La contraparte solo se precarga si el proveedor tiene kardex abierto
    // (las listas ya vienen filtradas así). Si no — externo, o persona/actor
    // sin kardex — queda vacía para que se decida acá a qué kardex afecta.
    const persona = p.idPersona
      ? this.personas().find((x) => String(x.id) === String(p.idPersona))
      : undefined;
    const actor = p.idActorProductivoMinero
      ? this.actores().find(
          (x) => String(x.id) === String(p.idActorProductivoMinero),
        )
      : undefined;
    if (persona) {
      this.f.contraparteTipo.setValue('PERSONA', { emitEvent: false });
      this.f.personaContraparte.setValue(persona, { emitEvent: false });
    } else if (actor) {
      this.f.contraparteTipo.setValue('ACTOR', { emitEvent: false });
      this.f.idActorContraparte.setValue(String(actor.id), { emitEvent: false });
    } else if (p.nombreContraparte) {
      this.contrapartePendiente.set(p.nombreContraparte);
    }
    // Quien entregó / recibió: el nombre de la recepción (ej. ADOLFO PUMA,
    // aunque el kardex sea el de su cooperativa) o, si no vino, el titular.
    const nombreFisico = p.nombreFisico || p.nombreContraparte;
    if (nombreFisico) {
      this.f.nombreFisico.setValue(nombreFisico.toUpperCase(), { emitEvent: false });
    } else {
      this.proponerNombreFisico();
    }
    // El monto debe coincidir con el anticipo de la recepción (o el líquido
    // pagable de la valorización) vinculada, y ambos se registran en Bs.
    if (this.montoVinculado) {
      this.f.montoTotal.disable({ emitEvent: false });
      this.f.moneda.setValue('BS', { emitEvent: false });
      this.f.moneda.disable({ emitEvent: false });
    }
    if (p.idCliente) {
      this.aplicarCobroVentaLote(p);
      this.proponerNombreFisico();
    }
  }

  /** Cobro a un cliente comprador (ver ReciboPrefill.idCliente): de un lote
   *  (`idVentaLote`) o un anticipo a su cuenta corriente, sin lote. */
  get esCobroVentaLote(): boolean {
    return !!this.data.prefill?.idCliente;
  }

  private aplicarCobroVentaLote(p: ReciboPrefill): void {
    if (p.moneda) this.f.moneda.setValue(p.moneda, { emitEvent: false });
    if (p.moneda === 'USD' && p.tipoCambio) {
      this.f.tipoCambio.setValue(p.tipoCambio, { emitEvent: false });
    }
    // Contraparte: el cliente comprador, fija.
    this.f.contraparteTipo.setValue('CLIENTE', { emitEvent: false });
    this.f.idClienteContraparte.setValue(p.idCliente ?? null, { emitEvent: false });
    this.f.contraparteTipo.disable({ emitEvent: false });
    this.f.idClienteContraparte.disable({ emitEvent: false });

    // Una sola línea CLIENTE por el monto total: HABER en su kardex.
    const destinatario = this.destinatariosKardex().find(
      (d) => d.tipo === 'CLIENTE' && d.id === String(p.idCliente),
    );
    const fila = this.crearFilaDetalle();
    fila.controls['destinatario'].setValue(destinatario ?? null);
    fila.controls['destinatario'].disable({ emitEvent: false });
    fila.controls['monto'].disable({ emitEvent: false });
    this.detalles.push(fila);
    const sincronizar = () =>
      fila.controls['monto'].setValue(this.montoTotal() || null, {
        emitEvent: false,
      });
    sincronizar();
    this.f.montoTotal.valueChanges.subscribe(sincronizar);
    if (!destinatario) {
      this.snackBar.open(
        'El cliente no tiene un kardex abierto: ábrelo antes de registrar el cobro.',
        'Cerrar',
        { duration: 6000 },
      );
    }
  }

  /** Carga TODO el recibo para corregirlo, sin bloquear nada: cabecera,
   *  medios de pago, contraparte y el reparto a kardex (la línea EFECTIVO
   *  no es una fila: es el resto, solo se toma su plan de cuentas). Las
   *  líneas cuyo kardex ya no está abierto no se pueden precargar. */
  /** Al corregir un recibo de una sola línea (ej. ingreso del cliente por el
   *  total), si se cambia el monto total la línea lo acompaña. Sin esto la
   *  línea quedaba con el monto viejo y la diferencia se mandaba como una
   *  segunda línea EFECTIVO (el "resto"): dos filas en caja y en kardex.
   *  Solo sigue al total mientras la línea siga igual al total anterior; si
   *  el usuario la cambia a mano, se respeta su reparto. */
  private seguirTotalConFilaUnica(): void {
    if (this.filas.length !== 1) return;
    const monto = this.filas[0].controls['monto'];
    let totalAnterior = this.montoTotal();
    if (Math.abs(Number(monto.value) - totalAnterior) > 0.005) return;
    this.f.montoTotal.valueChanges.subscribe(() => {
      const nuevo = this.montoTotal();
      if (this.filas.length === 1 && this.filas[0].controls['monto'] === monto &&
          Math.abs(Number(monto.value) - totalAnterior) <= 0.005) {
        monto.setValue(nuevo || null);
      }
      totalAnterior = nuevo;
    });
  }

  private prefillParaCorregir(r: Recibo): void {
    this.form.patchValue({
      numeroRecibo: r.numero != null ? Number(r.numero) : null,
      fecha: this.parseFecha(r.fecha),
      montoTotal: Number(r.montoTotal),
      moneda: r.moneda ?? 'BS',
      tipoCambio: r.tipoCambio != null ? Number(r.tipoCambio) : null,
      concepto: r.concepto ?? '',
      idPersonaAutorizo: r.idPersonaAutorizo ?? r.personaAutorizo?.id ?? null,
      idFormaPago: r.idFormaPago ?? null,
      idCuentaBancaria: r.idCuentaBancaria ?? null,
      nroComprobante: r.nroComprobante ?? null,
    });
    for (const medio of mediosMixtos(r.pagos).slice(1)) {
      this.f.pagosAdicionales.push(crearFilaPagoAdicional(medio));
    }

    // Contraparte (el valueChanges de contraparteTipo limpia los campos: se
    // asigna el tipo primero sin emitir).
    let tipoCp: ContraparteTipo = r.idActorProductivoMinero
      ? 'ACTOR'
      : r.idCliente
        ? 'CLIENTE'
        : r.idLaboratorio
          ? 'LABORATORIO'
          : r.idInversion
            ? 'INVERSION'
            : r.idPersona
            ? 'PERSONA'
            : 'TEXTO';
    // Sin persona/actor en la cabecera pero con la línea EFECTIVO cargada en
    // un kardex (recibos de inversión o ligados a mano): se muestra ese
    // kardex. Si no, decía "Ninguno" y al guardar se perdía la línea.
    const ids = {
      ACTOR: r.idActorProductivoMinero ?? null,
      CLIENTE: r.idCliente ?? null,
      LABORATORIO: r.idLaboratorio ?? null,
      INVERSION: r.idInversion ?? null,
      PERSONA: r.idPersona ?? null,
    } as Record<Exclude<ContraparteTipo, 'TEXTO'>, string | null>;
    if (tipoCp === 'TEXTO') {
      const lineaEfectivo = (r.detalles ?? []).find(
        (d) => d.activo !== false && d.destino === 'EFECTIVO' && d.movimientoKardex?.idKardex != null,
      );
      const k = lineaEfectivo
        ? this.kardexAbiertosPorId().get(String(lineaEfectivo.movimientoKardex!.idKardex))
        : undefined;
      if (k) {
        const { destino, id } = this.titularDeKardex(k);
        tipoCp = destino === 'PERSONAL' ? 'PERSONA' : destino;
        ids[tipoCp] = id;
      }
    }
    this.f.contraparteTipo.setValue(tipoCp, { emitEvent: false });
    if (tipoCp === 'ACTOR') this.f.idActorContraparte.setValue(ids.ACTOR!);
    if (tipoCp === 'CLIENTE') this.f.idClienteContraparte.setValue(ids.CLIENTE!);
    if (tipoCp === 'LABORATORIO') this.f.idLaboratorioContraparte.setValue(ids.LABORATORIO!);
    if (tipoCp === 'INVERSION') this.f.idInversionContraparte.setValue(ids.INVERSION!);
    this.f.nombreFisico.setValue(r.nombresApellidos ?? '', { emitEvent: false });
    if (tipoCp === 'PERSONA') {
      const persona =
        this.personas().find((p) => String(p.id) === String(ids.PERSONA)) ??
        (r.persona as unknown as PersonaCI | undefined) ??
        null;
      this.f.personaContraparte.setValue(persona);
    }

    if (!this.pideDetalles) return;
    const plan = (id?: number | null) =>
      id != null ? (this.cuentasPlan().find((c) => c.id === id) ?? null) : null;
    let sinKardex = 0;
    for (const d of r.detalles ?? []) {
      if (d.activo === false) continue;
      // Kardex al que fue la línea: si es un sub-kardex, se vuelve a elegir.
      const idKardexLinea = d.movimientoKardex?.idKardex != null ? String(d.movimientoKardex.idKardex) : null;
      const esSub = !!idKardexLinea && this.subKardexAbiertos().some((k) => String(k.id) === idKardexLinea);
      if (d.destino === 'EFECTIVO') {
        this.f.planCuentasEfectivo.setValue(plan(d.idPlanCuentas));
        if (esSub) this.f.idKardexContraparte.setValue(idKardexLinea, { emitEvent: false });
        continue;
      }
      const idTitular =
        d.destino === 'PERSONAL'
          ? d.idPersona
          : d.destino === 'ACTOR'
            ? d.idActorProductivoMinero
            : d.destino === 'CLIENTE'
              ? d.idCliente
              : d.destino === 'INVERSION'
                ? d.idInversion
                : d.idLaboratorio;
      const destinatario = this.destinatariosKardex().find((x) =>
        esSub
          ? x.idKardex === idKardexLinea
          : x.tipo === d.destino && x.id === String(idTitular) && !x.idKardex,
      );
      if (!destinatario) {
        sinKardex++;
        continue;
      }
      const fila = this.crearFilaDetalle();
      fila.patchValue({
        destinatario,
        planCuentas: plan(d.idPlanCuentas),
        monto: Number(d.monto),
      });
      this.detalles.push(fila);
    }
    this.seguirTotalConFilaUnica();
    if (sinKardex > 0) {
      this.snackBar.open(
        `${sinKardex} línea(s) del reparto no se pudieron cargar: su kardex ya no está abierto. Revisá el reparto antes de guardar.`,
        'Cerrar',
        { duration: 7000 },
      );
    }
  }

  /** Carga la cabecera del BORRADOR y bloquea los campos que no se pueden
   *  corregir al procesar (fecha, monto, concepto, contraparte). */
  private prefillDesdeBorrador(r: Recibo): void {
    this.form.patchValue({
      fecha: this.parseFecha(r.fecha),
      montoTotal: Number(r.montoTotal),
      moneda: r.moneda ?? 'BS',
      tipoCambio: r.tipoCambio != null ? Number(r.tipoCambio) : null,
      concepto: r.concepto ?? '',
      idPersonaAutorizo: r.idPersonaAutorizo ?? null,
      idFormaPago: r.idFormaPago ?? null,
      idCuentaBancaria: r.idCuentaBancaria ?? null,
      nroComprobante: r.nroComprobante ?? null,
    });
    // Borrador que ya era un pago mixto: el primer medio es el de la
    // cabecera; el resto se precarga como otros medios.
    for (const medio of mediosMixtos(r.pagos).slice(1)) {
      this.f.pagosAdicionales.push(crearFilaPagoAdicional(medio));
    }
    // "A cuenta del kardex de": el titular del borrador (o Ninguno); al
    // procesar se puede elegir o cambiar el kardex al que va el efectivo.
    const tipoCp: ContraparteTipo = r.idActorProductivoMinero
      ? 'ACTOR'
      : r.idCliente
        ? 'CLIENTE'
        : r.idLaboratorio
          ? 'LABORATORIO'
          : r.idInversion
            ? 'INVERSION'
            : r.idPersona
              ? 'PERSONA'
              : 'TEXTO';
    this.f.contraparteTipo.setValue(tipoCp, { emitEvent: false });
    if (tipoCp === 'ACTOR') this.f.idActorContraparte.setValue(String(r.idActorProductivoMinero));
    if (tipoCp === 'CLIENTE') this.f.idClienteContraparte.setValue(String(r.idCliente));
    if (tipoCp === 'LABORATORIO') this.f.idLaboratorioContraparte.setValue(String(r.idLaboratorio));
    if (tipoCp === 'INVERSION') this.f.idInversionContraparte.setValue(String(r.idInversion));
    if (tipoCp === 'PERSONA') {
      this.f.personaContraparte.setValue(
        this.personas().find((p) => String(p.id) === String(r.idPersona)) ??
          (r.persona as unknown as PersonaCI | undefined) ??
          null,
      );
    }
    this.f.nombreFisico.setValue(r.nombresApellidos ?? '', { emitEvent: false });
    for (const nombre of [
      'fecha',
      'montoTotal',
      'moneda',
      'tipoCambio',
      'concepto',
      'idPersonaAutorizo',
      'nombreFisico',
    ] as const) {
      this.f[nombre].disable({ emitEvent: false });
    }
  }

  /** Contraparte de un recibo ya creado, en texto (para mostrar bloqueada). */
  contraparteTexto(r: Recibo): string {
    const titular = this.titularTexto(r);
    const nombre = (r.nombresApellidos ?? '').trim();
    if (!nombre) return titular || '—';
    if (!titular || titular.toUpperCase().startsWith(nombre.toUpperCase())) {
      return titular || nombre;
    }
    return `${nombre} · a cuenta de ${titular}`;
  }

  /** Titular del kardex de un recibo ya creado ('' si no tiene ninguno). */
  private titularTexto(r: Recibo): string {
    if (r.persona) {
      return `${r.persona.nombres} ${r.persona.apellidoPaterno ?? ''} ${
        r.persona.apellidoMaterno ?? ''
      }`
        .trim()
        .replace(/\s+/g, ' ');
    }
    if (r.actorProductivoMinero) {
      return `${r.actorProductivoMinero.nombre} (actor productivo)`;
    }
    if (r.cliente) {
      return `${r.cliente.nombre} (cliente)`;
    }
    if (r.laboratorio) {
      return `${r.laboratorio.nombre} (laboratorio)`;
    }
    if (r.inversion) {
      return `${r.inversion.nombre} (inversión)`;
    }
    return '';
  }

  /** Nombre del titular elegido en "A cuenta del kardex de" ('' si ninguno). */
  private nombreTitularElegido(): string {
    const v = this.form.getRawValue();
    switch (v.contraparteTipo) {
      case 'ACTOR':
        return this.actores().find((a) => String(a.id) === String(v.idActorContraparte))?.nombre ?? '';
      case 'CLIENTE':
        return this.clientes().find((c) => String(c.id) === String(v.idClienteContraparte))?.nombre ?? '';
      case 'LABORATORIO':
        return this.laboratorios().find((l) => String(l.id) === String(v.idLaboratorioContraparte))?.nombre ?? '';
      case 'INVERSION':
        return this.inversiones().find((i) => String(i.id) === String(v.idInversionContraparte))?.nombre ?? '';
      case 'TEXTO':
        return '';
      default: {
        const p = v.personaContraparte;
        return p && typeof p === 'object' ? this.nombreCompleto(p) : '';
      }
    }
  }

  /** Si "Entregué fondos a / Recibí fondos de" está vacío, propone el nombre
   *  del titular elegido (el caso más común: se entrega al mismo titular). */
  private proponerNombreFisico(): void {
    if ((this.f.nombreFisico.value ?? '').trim()) return;
    const nombre = this.nombreTitularElegido();
    if (nombre) this.f.nombreFisico.setValue(nombre.toUpperCase(), { emitEvent: false });
  }

  /** Etiqueta de quien físicamente entregó / recibió. */
  get labelNombreFisico(): string {
    return this.esIngreso ? 'Recibí fondos de' : 'Entregué fondos a';
  }

  /** Quién autorizó un recibo ya creado, en texto (para mostrar bloqueada). */
  nombrePersonaAutorizo(r: Recibo): string {
    const p = r.personaAutorizo;
    if (!p) return '—';
    return `${p.nombres} ${p.apellidoPaterno ?? ''} ${p.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ');
  }

  codigoRecibo(r: Recibo): string {
    return `${r.serie}-${String(r.numero).padStart(4, '0')}`;
  }

  num(v: string | number | null | undefined): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  /** Todas las cuentas imputables, para el efectivo y para las filas de
   *  reparto: si entra o sale lo dice el recibo, no la cuenta. */
  get cuentasPlanFiltrados(): PlanCuentas[] {
    return this.cuentasPlan();
  }

  displayPlanCuentas = (v: PlanCuentasControlValue): string =>
    !v ? '' : typeof v === 'string' ? v : textoPlanCuentas(v);

  /** Por código, nombre o grupo; con una cuenta ya elegida se muestran todas. */
  private filtrarCuentasPlan(
    lista: PlanCuentas[],
    valor: PlanCuentasControlValue,
  ): PlanCuentas[] {
    return filtrarPlanCuentas(lista, typeof valor === 'string' ? valor : '');
  }

  /** Opciones del plan de cuentas de una fila de reparto. */
  planCuentasFilaOpciones(fila: AbstractControl): PlanCuentas[] {
    return this.filtrarCuentasPlan(
      this.cuentasPlanFiltrados,
      (fila as FormGroup).controls['planCuentas'].value as PlanCuentasControlValue,
    );
  }

  /** Opciones del plan de cuentas de la porción de efectivo. */
  planCuentasEfectivoOpciones(): PlanCuentas[] {
    return this.filtrarCuentasPlan(
      this.cuentasPlanFiltrados,
      this.f.planCuentasEfectivo.value,
    );
  }

  // ---------- Desplegable combinado de reparto (persona / actor con kardex) ----------

  /** Personas + actores con kardex ABIERTO, en una sola lista para el
   *  autocomplete de cada fila de reparto. */
  destinatariosKardex(): DestinatarioKardex[] {
    // El código del kardex va al inicio de la etiqueta y también se busca.
    const conCodigo = (
      tipo: DestinoFila,
      id: string,
      texto: string,
    ): DestinatarioKardex => {
      const codigo = this.codigosKardex().get(`${tipo}:${id}`);
      const label = codigo ? `${codigo} · ${texto}` : texto;
      return { tipo, id, label, buscar: label.toLowerCase() };
    };
    const dePersonas = this.personas().map((p) =>
      conCodigo(
        'PERSONAL',
        String(p.id),
        `${this.nombreCompleto(p)} — ${p.numeroDocumento}`,
      ),
    );
    const deActores = this.actores().map((a) =>
      conCodigo('ACTOR', String(a.id), `${a.nombre} · actor productivo`),
    );
    const deClientes = this.clientes().map((c) =>
      conCodigo('CLIENTE', String(c.id), `${c.nombre} · cliente`),
    );
    const deLaboratorios = this.laboratorios().map((l) =>
      conCodigo('LABORATORIO', String(l.id), `${l.nombre} · laboratorio`),
    );
    const deInversiones = this.inversiones().map((inv) =>
      conCodigo('INVERSION', String(inv.id), `${inv.nombre} · inversión`),
    );
    // Sub-kardex (KA-005-2 · TOQA KASA R.L. · COMPRA DE CAMIÓN): misma
    // contraparte, pero la línea va a ese kardex y no al principal.
    const deSubKardex = this.subKardexAbiertos().map((k): DestinatarioKardex => {
      const { destino: tipo, id } = this.titularDeKardex(k);
      const titular =
        k.actorProductivoMinero?.nombre ??
        k.cliente?.nombre ??
        k.laboratorio?.nombre ??
        k.inversion?.nombre ??
        (k.persona
          ? `${k.persona.nombres} ${k.persona.apellidoPaterno ?? ''} ${k.persona.apellidoMaterno ?? ''}`
              .trim()
              .replace(/\s+/g, ' ')
          : '');
      const label = [k.codigo, titular, k.descripcion || 'sub-kardex']
        .filter(Boolean)
        .join(' · ');
      return { tipo, id, idKardex: k.id, label, buscar: label.toLowerCase() };
    });
    // Cada sub-kardex justo debajo de su principal, para que se vea el -2, -3.
    const principales = [
      ...dePersonas,
      ...deActores,
      ...deClientes,
      ...deLaboratorios,
      ...deInversiones,
    ];
    const resultado: DestinatarioKardex[] = [];
    for (const p of principales) {
      resultado.push(p);
      resultado.push(...deSubKardex.filter((s) => s.tipo === p.tipo && s.id === p.id));
    }
    const sueltos = deSubKardex.filter((s) => !resultado.includes(s));
    return [...resultado, ...sueltos];
  }

  displayDestinatario = (v: DestinatarioControlValue): string => {
    if (!v) return '';
    return typeof v === 'string' ? v : v.label;
  };

  destinatariosFiltrados(fila: AbstractControl): DestinatarioKardex[] {
    const v = (fila as FormGroup).controls['destinatario']
      .value as DestinatarioControlValue;
    // Cada palabra debe aparecer, en cualquier orden y sin tildes:
    // "toqa ka-005-2", "camion toqa".
    const texto = typeof v === 'string' ? v : v ? v.label : '';
    return this.destinatariosKardex()
      .filter((d) => coincideBusqueda(texto, d.buscar))
      .slice(0, 50);
  }

  // ---------- Forma de pago bancaria ----------

  private formaPagoSeleccionada(): FormaPago | undefined {
    const id = this.f.idFormaPago.value;
    return id == null ? undefined : this.formasPago().find((fp) => fp.id === id);
  }

  /** true cuando la forma de pago elegida exige cuenta bancaria + comprobante
   *  (todo lo que no sea efectivo ni un movimiento interno). */
  get requiereCuentaBancaria(): boolean {
    const fp = this.formaPagoSeleccionada();
    return (
      !!fp &&
      fp.afectaFondo !== false &&
      !this.CODIGOS_SIN_BANCO.has((fp.codigo ?? '').toUpperCase())
    );
  }

  /** Recibo de EGRESO pagado con cheque: consume un cheque del talonario. */
  get pagoConCheque(): boolean {
    return (
      this.data.tipo === 'EGRESO' &&
      (this.formaPagoSeleccionada()?.codigo ?? '').toUpperCase() === 'CHEQUE'
    );
  }

  /** Los campos de banco se piden apenas se elige una forma de pago bancaria,
   *  en cualquier modo — el back ya exige idCuentaBancaria/nroComprobante
   *  desde el BORRADOR (GENERAR), no solo al procesar. */
  get mostrarCamposBanco(): boolean {
    return this.requiereCuentaBancaria;
  }

  private sincronizarCamposBanco(): void {
    const { idCuentaBancaria, nroComprobante } = this.f;
    if (this.mostrarCamposBanco) {
      // Por nuestras cuentas autoriza siempre la representante legal.
      fijarAutorizoBancario(this.f.idPersonaAutorizo, this.personasAutorizadas(), true);
      idCuentaBancaria.setValidators([Validators.required]);
      nroComprobante.setValidators([
        Validators.required,
        Validators.maxLength(30),
      ]);
    } else {
      idCuentaBancaria.clearValidators();
      nroComprobante.clearValidators();
      if (!this.requiereCuentaBancaria) {
        idCuentaBancaria.setValue(null, { emitEvent: false });
        nroComprobante.setValue(null, { emitEvent: false });
      }
    }
    idCuentaBancaria.updateValueAndValidity({ emitEvent: false });
    nroComprobante.updateValueAndValidity({ emitEvent: false });
  }

  /** Cuentas activas del banco en la moneda del recibo (el back rechaza una
   *  cuenta de otra moneda). */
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

  /** Al pasar a CHEQUE, si la cuenta elegida no tiene chequera se limpia
   *  junto con el N° de comprobante. */
  private descartarCuentaSinChequera(): void {
    const id = this.f.idCuentaBancaria.value;
    if (id == null) return;
    const sigue = this.entidadesFinancieras().some((e) =>
      this.cuentasDe(e).some((c) => c.id === id),
    );
    if (!sigue) {
      this.f.idCuentaBancaria.setValue(null);
      this.f.nroComprobante.setValue(null);
    }
  }

  /** Bancos con al menos una cuenta en la moneda del recibo. */
  entidadesConCuentas(): EntidadFinanciera[] {
    return this.entidadesFinancieras().filter(
      (e) => this.cuentasDe(e).length > 0,
    );
  }

  etiquetaCuenta(c: CuentaFinanciera): string {
    return `${c.numeroCuenta} · ${SIMBOLO_MONEDA[c.moneda]}${c.alias ? ` · ${c.alias}` : ''}`;
  }

  // ---------- Moneda y tipo de cambio ----------

  get moneda(): MonedaCuenta {
    return this.f.moneda.value;
  }

  get esUsd(): boolean {
    return this.moneda === 'USD';
  }

  /** "Bs" o "$us", para las etiquetas de montos del formulario. */
  get simbolo(): string {
    return SIMBOLO_MONEDA[this.moneda];
  }

  /** Recibo atado a una recepción (anticipo) o a una valorización (pago del
   *  saldo): monto fijo y solo en Bs. */
  private get montoVinculado(): boolean {
    const p = this.data.prefill;
    return !!(p?.idRecepcionMineral || p?.idValorizacionMineral);
  }

  /** Un anticipo de recepción o pago de valorización solo puede ser en Bs:
   *  sin selector de moneda. */
  get monedaBloqueada(): boolean {
    return this.montoVinculado;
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
      if (tc.enabled) tc.setValue(null, { emitEvent: false });
    }
    tc.updateValueAndValidity({ emitEvent: false });
  }

  tipoCambio(): number {
    const v = Number(this.f.tipoCambio.value);
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  /** Equivalente en Bs del monto total (solo USD con T.C. válido). */
  equivalenteBs(): number {
    return this.redondear(this.montoTotal() * this.tipoCambio());
  }

  // ---------- Filas de detalle ----------

  private crearFilaDetalle(): FormGroup {
    return new FormGroup({
      destinatario: new FormControl<DestinatarioControlValue>(null, [
        Validators.required,
      ]),
      // Opcional: la contadora asigna el plan de cuentas después.
      planCuentas: new FormControl<PlanCuentasControlValue>(null),
      monto: new FormControl<number | string | null>(null, [
        Validators.required,
        montoDosDecimales,
        Validators.min(0.01),
      ]),
    });
  }

  agregarFila(): void {
    this.detalles.push(this.crearFilaDetalle());
  }

  quitarFila(index: number): void {
    this.detalles.removeAt(index);
  }

  montoTotal(): number {
    const v = Number(this.form.controls.montoTotal.value);
    return Number.isFinite(v) && v > 0 ? this.redondear(v) : 0;
  }

  sumaKardex(): number {
    return this.redondear(
      this.detalles.controls.reduce((acc, fila) => {
        const monto = Number((fila as FormGroup).getRawValue().monto);
        return acc + (Number.isFinite(monto) ? monto : 0);
      }, 0),
    );
  }

  /** Resto que va como efectivo a caja: monto total − reparto a kardex. */
  montoEfectivo(): number {
    return this.redondear(this.montoTotal() - this.sumaKardex());
  }

  excedeTotal(): boolean {
    return this.sumaKardex() - this.montoTotal() > 0.005;
  }

  private redondear(n: number): number {
    return Math.round(n * 100) / 100;
  }

  // ---------- Autocomplete de personas ----------

  nombreCompleto(p: PersonaCI): string {
    return `${p.nombres} ${p.apellidoPaterno} ${p.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ');
  }

  displayPersona = (valor: PersonaControlValue): string => {
    if (!valor) return '';
    if (typeof valor === 'string') return valor;
    return `${this.nombreCompleto(valor)} — ${valor.numeroDocumento}`;
  };

  private filtrarPersonas(
    valor: PersonaControlValue,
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
          p.numeroDocumento.toLowerCase().includes(texto) ||
          this.codigoKardex('PERSONAL', p.id).toLowerCase().includes(texto),
      )
      .slice(0, 50);
  }

  // ---------- Buscador único de kardex ----------

  /** Todos los kardex habilitados del recibo (los que tienen kardex
   *  ABIERTO), de todos los tipos, para el buscador único. */
  readonly opcionesBuscador = computed<OpcionBuscadorKardex<string | PersonaCI>[]>(() => {
    this.codigosKardex();
    const op = (
      tipo: ContraparteTipo,
      tipoLabel: string,
      destino: DestinoFila,
      id: string | number,
      nombre: string,
      dato: string | PersonaCI,
      detalle?: string | null,
    ): OpcionBuscadorKardex<string | PersonaCI> => ({
      tipo,
      tipoLabel,
      clave: `${tipo}:${id}`,
      codigo: this.codigoKardex(destino, id) || null,
      nombre: (nombre ?? '').toUpperCase(),
      detalle: detalle ?? null,
      dato,
    });
    return [
      ...this.personas().map((p) =>
        op('PERSONA', 'Persona CI', 'PERSONAL', p.id, this.nombreCompleto(p), p, p.numeroDocumento),
      ),
      ...this.actores().map((a) => op('ACTOR', 'Actor productivo', 'ACTOR', a.id, a.nombre, String(a.id))),
      ...this.clientes().map((c) => op('CLIENTE', 'Cliente', 'CLIENTE', c.id, c.nombre, String(c.id))),
      ...this.laboratorios().map((l) =>
        op('LABORATORIO', 'Laboratorio', 'LABORATORIO', l.id, l.nombre, String(l.id)),
      ),
      ...this.inversiones().map((i) =>
        op('INVERSION', 'Inversión', 'INVERSION', i.id, i.nombre, String(i.id)),
      ),
      ...this.opcionesSubKardexBuscador(),
    ].sort((a, b) => (a.codigo ?? '~').localeCompare(b.codigo ?? '~', 'es', { numeric: true }));
  });

  // Opciones de los campos buscables de contraparte (código + nombre).
  readonly opcionesActor = computed<OpcionBuscable[]>(() =>
    this.actores().map((a) => ({ id: a.id, nombre: a.nombre, codigo: this.codigoKardex('ACTOR', a.id) || null })),
  );
  readonly opcionesCliente = computed<OpcionBuscable[]>(() =>
    this.clientes().map((c) => ({ id: c.id, nombre: c.nombre, codigo: this.codigoKardex('CLIENTE', c.id) || null })),
  );
  readonly opcionesLaboratorio = computed<OpcionBuscable[]>(() =>
    this.laboratorios().map((l) => ({
      id: l.id,
      nombre: l.nombre,
      codigo: this.codigoKardex('LABORATORIO', l.id) || null,
    })),
  );
  readonly opcionesInversion = computed<OpcionBuscable[]>(() =>
    this.inversiones().map((i) => ({
      id: i.id,
      nombre: i.nombre,
      codigo: this.codigoKardex('INVERSION', i.id) || null,
    })),
  );

  /** Sub-kardex (KA-005-2…) en el buscador: al elegirlo se marca su titular y
   *  el efectivo va a ese kardex. Solo al procesar (es cuando hay líneas). */
  private opcionesSubKardexBuscador(): OpcionBuscadorKardex<string | PersonaCI>[] {
    if (!this.pideDetalles) return [];
    const tipos: Record<DestinoFila, [ContraparteTipo, string]> = {
      PERSONAL: ['PERSONA', 'Persona CI'],
      ACTOR: ['ACTOR', 'Actor productivo'],
      CLIENTE: ['CLIENTE', 'Cliente'],
      LABORATORIO: ['LABORATORIO', 'Laboratorio'],
      INVERSION: ['INVERSION', 'Inversión'],
    };
    const resultado: OpcionBuscadorKardex<string | PersonaCI>[] = [];
    for (const k of this.subKardexAbiertos()) {
      const { destino, id } = this.titularDeKardex(k);
      const [tipo, tipoLabel] = tipos[destino];
      let dato: string | PersonaCI = id;
      let nombre = '';
      if (destino === 'PERSONAL') {
        const p = this.personas().find((x) => String(x.id) === id);
        if (!p) continue;
        dato = p;
        nombre = this.nombreCompleto(p);
      } else {
        nombre =
          k.actorProductivoMinero?.nombre ?? k.cliente?.nombre ?? k.laboratorio?.nombre ?? k.inversion?.nombre ?? '';
      }
      resultado.push({
        tipo,
        tipoLabel: `${tipoLabel} · sub-kardex`,
        clave: `SUB:${k.id}`,
        codigo: k.codigo,
        nombre: nombre.toUpperCase(),
        detalle: k.descripcion || 'sub-kardex',
        dato,
      });
    }
    return resultado;
  }

  /** Elegido en el buscador: se marca su tipo (el botón) y se llena su campo. */
  alElegirDelBuscador(o: OpcionBuscadorKardex<string | PersonaCI>): void {
    // Un sub-kardex: primero su titular (eso limpia el sub-kardex), luego él.
    const idSubKardex = o.clave.startsWith('SUB:') ? o.clave.slice(4) : null;
    this.elegirTitularDelBuscador(o);
    if (idSubKardex) this.f.idKardexContraparte.setValue(idSubKardex);
  }

  private elegirTitularDelBuscador(o: OpcionBuscadorKardex<string | PersonaCI>): void {
    const tipo = o.tipo as ContraparteTipo;
    // Cambiar el tipo limpia los campos (valueChanges), por eso va primero.
    if (this.contraparteTipo !== tipo) this.f.contraparteTipo.setValue(tipo);
    switch (tipo) {
      case 'PERSONA':
        this.f.personaContraparte.setValue(o.dato as PersonaCI);
        break;
      case 'ACTOR':
        this.f.idActorContraparte.setValue(o.dato as string);
        break;
      case 'CLIENTE':
        this.f.idClienteContraparte.setValue(o.dato as string);
        break;
      case 'LABORATORIO':
        this.f.idLaboratorioContraparte.setValue(o.dato as string);
        break;
      case 'INVERSION':
        this.f.idKardexContraparte.setValue(null, { emitEvent: false });
        this.f.idInversionContraparte.setValue(o.dato as string);
        break;
    }
    this.contrapartePendiente.set(null);
  }

  /** Código del kardex principal abierto ("KA-005"), o '' si no tiene. */
  codigoKardex(tipo: DestinoFila, id: string | number | null | undefined): string {
    if (id == null) return '';
    return this.codigosKardex().get(`${tipo}:${id}`) ?? '';
  }

  // ---------- Guardar ----------

  cancelar(): void {
    this.dialogRef.close();
  }


  /** Resuelve la contraparte del formulario o devuelve un mensaje de error. */
  private resolverContraparte(): ContraparteReciboRequest | string {
    const v = this.form.getRawValue();
    const nombre = (v.nombreFisico ?? '').trim();
    if (!nombre) {
      return `Escribe ${this.labelNombreFisico.toLowerCase()} (nombre de quien recibió o entregó la plata)`;
    }
    const titular = this.resolverTitularKardex();
    return typeof titular === 'string' ? titular : { ...titular, nombresApellidos: nombre };
  }

  /** Titular del kardex elegido ("A cuenta del kardex de"); {} = ninguno. */
  private resolverTitularKardex(): ContraparteReciboRequest | string {
    const v = this.form.getRawValue();
    switch (v.contraparteTipo) {
      case 'ACTOR':
        return v.idActorContraparte
          ? { idActorProductivoMinero: v.idActorContraparte }
          : `Elige el actor productivo (${this.labelContraparte.toLowerCase()})`;
      case 'CLIENTE':
        return v.idClienteContraparte
          ? { idCliente: v.idClienteContraparte }
          : `Elige el cliente (${this.labelContraparte.toLowerCase()})`;
      case 'LABORATORIO':
        return v.idLaboratorioContraparte
          ? { idLaboratorio: v.idLaboratorioContraparte }
          : `Elige el laboratorio (${this.labelContraparte.toLowerCase()})`;
      case 'INVERSION':
        return v.idInversionContraparte
          ? { idInversion: v.idInversionContraparte }
          : `Elige la inversión (${this.labelContraparte.toLowerCase()})`;
      case 'TEXTO':
        // Ninguno: no afecta ningún kardex, solo caja / banco.
        return {};
      default: {
        const p = v.personaContraparte;
        return p && typeof p === 'object'
          ? { idPersona: String(p.id) }
          : `Elige una persona registrada (${this.labelContraparte.toLowerCase()})`;
      }
    }
  }

  private validarDetalles(): string | null {
    // Plan de cuentas opcional (la contadora lo asigna después); solo se
    // rechaza un texto escrito que no se eligió de la lista.
    const textoSuelto = (v: unknown) => typeof v === 'string' && v.trim() !== '';
    for (const fila of this.filas) {
      const v = fila.getRawValue() as {
        destinatario: DestinatarioControlValue;
        planCuentas: PlanCuentasControlValue;
        monto: number | null;
      };
      if (!v.monto || v.monto <= 0) {
        return 'Cada fila de reparto necesita un monto mayor a 0';
      }
      if (!(v.destinatario && typeof v.destinatario === 'object')) {
        return 'Elige el destinatario (persona o actor con kardex) en cada fila';
      }
      if (textoSuelto(v.planCuentas)) {
        return 'Plan de cuentas: elige una opción de la lista o déjalo vacío (fila de reparto)';
      }
    }
    if (this.excedeTotal()) {
      return 'El reparto a kardex supera el monto total';
    }
    if (this.montoEfectivo() > 0) {
      const e = this.f.planCuentasEfectivo.value;
      if (textoSuelto(e)) {
        return 'Plan de cuentas: elige una opción de la lista o déjalo vacío (porción de efectivo)';
      }
    }
    return null;
  }

  /** Contraparte registrada del recibo (persona o actor), para estampar en la
   *  línea EFECTIVO: es a quién se le entrega / de quién se recibe el efectivo.
   *  En borrador viene fija del recibo; en alta directa, del `contraparte` ya
   *  resuelto. Vacío si la contraparte es texto libre. */
  private contraparteEfectivo(contraparte?: ContraparteReciboRequest): {
    idPersona?: string;
    idActorProductivoMinero?: string;
    idCliente?: string;
    idLaboratorio?: string;
    idInversion?: string;
    idKardex?: string;
  } {
    const src: ContraparteReciboRequest = contraparte ?? {};
    if (src.idPersona) return { idPersona: String(src.idPersona) };
    if (src.idActorProductivoMinero) {
      return { idActorProductivoMinero: String(src.idActorProductivoMinero) };
    }
    if (src.idCliente) return { idCliente: String(src.idCliente) };
    if (src.idLaboratorio) return { idLaboratorio: String(src.idLaboratorio) };
    // Recibo a cuenta de una inversión: el efectivo es lo invertido (DEBE en su kardex).
    if (src.idInversion) return { idInversion: String(src.idInversion) };
    return {};
  }

  /** Medios del pago mixto (el principal por el resto + los otros), o
   *  `undefined` si el recibo se mueve por un solo medio. */
  private construirPagos(): MedioPagoRequest[] | undefined {
    const v = this.form.getRawValue();
    if (!v.idFormaPago) return undefined;
    return leerPagosMixtos(
      {
        idFormaPago: v.idFormaPago,
        ...(this.mostrarCamposBanco
          ? {
              idCuentaBancaria: v.idCuentaBancaria!,
              nroComprobante: (v.nroComprobante ?? '').trim(),
            }
          : {}),
      },
      this.f.pagosAdicionales,
      this.montoConDinero(),
    );
  }

  /** Lo que efectivamente se paga o cobra (lo que cubren los medios de pago).
   *  En un EGRESO con reparto (pago con descuento) el reparto se descuenta de
   *  la deuda sin mover dinero: solo se entrega el resto en efectivo. */
  montoConDinero(): number {
    if (!this.esIngreso && this.pideDetalles && this.filas.length > 0) return this.montoEfectivo();
    return this.montoTotal();
  }

  /** Filas de reparto + fila EFECTIVO por el resto (si > 0). El destino del
   *  gasto viaja dentro de cada línea (`idPlanCuentas`); la línea EFECTIVO
   *  además lleva la contraparte (a quién se le entrega el efectivo). */
  /** Titular del kardex de la contraparte (el del borrador al procesarlo). */
  private titularActual(): { destino: DestinoFila; id: string } | null {
    const par = (destino: DestinoFila, id: string | number | null | undefined) =>
      id != null && id !== '' ? { destino, id: String(id) } : null;
    switch (this.f.contraparteTipo.value) {
      case 'ACTOR': return par('ACTOR', this.f.idActorContraparte.value);
      case 'CLIENTE': return par('CLIENTE', this.f.idClienteContraparte.value);
      case 'LABORATORIO': return par('LABORATORIO', this.f.idLaboratorioContraparte.value);
      case 'INVERSION': return par('INVERSION', this.f.idInversionContraparte.value);
      case 'PERSONA': {
        const p = this.f.personaContraparte.value;
        return p && typeof p === 'object' ? par('PERSONAL', p.id) : null;
      }
      default: return null;
    }
  }

  /** Tipo de destino y titular de un kardex (PERSONAL y ASOCIADO → PERSONAL). */
  private titularDeKardex(k: Kardex): { destino: DestinoFila; id: string } {
    const destino: DestinoFila =
      k.tipo === 'ACTOR' ? 'ACTOR'
        : k.tipo === 'CLIENTE' ? 'CLIENTE'
          : k.tipo === 'LABORATORIO' ? 'LABORATORIO'
            : k.tipo === 'INVERSION' ? 'INVERSION'
              : 'PERSONAL';
    const id = String(
      k.idActorProductivoMinero ?? k.actorProductivoMinero?.id ??
      k.idCliente ?? k.cliente?.id ??
      k.idLaboratorio ?? k.laboratorio?.id ??
      k.idInversion ?? k.inversion?.id ??
      k.idPersona ?? k.persona?.id ?? '',
    );
    return { destino, id };
  }

  /** Kardex abiertos del titular elegido: el principal (id null) y sus
   *  sub-kardex (KA-005-2…). Con un solo kardex no hace falta elegir. */
  kardexDeContraparte(): { id: string | null; label: string }[] {
    const t = this.titularActual();
    if (!t) return [];
    const principal = this.codigosKardex().get(`${t.destino}:${t.id}`);
    const subs = this.subKardexAbiertos()
      .filter((k) => {
        const tk = this.titularDeKardex(k);
        return tk.destino === t.destino && tk.id === t.id;
      })
      .map((k) => ({ id: String(k.id), label: `${k.codigo} · ${k.descripcion || 'sub-kardex'}` }));
    return [
      ...(principal ? [{ id: null, label: `${principal} · principal` }] : []),
      ...subs,
    ];
  }

  private construirDetalles(
    cpEfectivo: {
      idPersona?: string;
      idActorProductivoMinero?: string;
      idCliente?: string;
      idLaboratorio?: string;
      idInversion?: string;
      idKardex?: string;
    } = {},
  ): DetalleReciboRequest[] {
    const detalles: DetalleReciboRequest[] = this.filas.map((fila) => {
      const fv = fila.getRawValue() as {
        destinatario: DestinatarioKardex;
        planCuentas: PlanCuentasControlValue;
        monto: number | null;
      };
      const linea: DetalleReciboRequest = {
        destino: fv.destinatario.tipo,
        monto: this.redondear(Number(fv.monto)),
      };
      if (fv.planCuentas && typeof fv.planCuentas === 'object') {
        linea.idPlanCuentas = fv.planCuentas.id;
      }
      if (fv.destinatario.tipo === 'PERSONAL') linea.idPersona = fv.destinatario.id;
      else if (fv.destinatario.tipo === 'ACTOR') linea.idActorProductivoMinero = fv.destinatario.id;
      else if (fv.destinatario.tipo === 'LABORATORIO') linea.idLaboratorio = fv.destinatario.id;
      else if (fv.destinatario.tipo === 'INVERSION') linea.idInversion = fv.destinatario.id;
      else linea.idCliente = fv.destinatario.id;
      if (fv.destinatario.idKardex) linea.idKardex = fv.destinatario.idKardex;
      if (this.data.prefill?.lote) linea.lote = this.data.prefill.lote;
      return linea;
    });
    const efectivo = this.montoEfectivo();
    if (efectivo > 0) {
      const linea: DetalleReciboRequest = {
        destino: 'EFECTIVO',
        monto: efectivo,
        ...cpEfectivo,
      };
      // Sub-kardex elegido de la contraparte (sin él, va al principal).
      const idKardex = this.f.idKardexContraparte.value;
      if (idKardex &&
          this.kardexDeContraparte().some((k) => k.id === idKardex)) {
        linea.idKardex = idKardex;
      }
      const e = this.f.planCuentasEfectivo.value;
      if (e && typeof e === 'object') linea.idPlanCuentas = e.id;
      detalles.push(linea);
    }
    return detalles;
  }





  /**
   * Qué falta llenar y qué hay que corregir, con el nombre de cada campo tal
   * como se ve en el formulario (además de marcarlos en rojo).
   */
  private camposPendientes(): { faltan: string[]; corregir: string[] } {
    const faltan: string[] = [];
    const corregir: string[] = [];
    const revisar = (c: AbstractControl | null | undefined, etiqueta: string) => {
      if (!c || c.disabled || c.valid) return;
      if (c.hasError('required')) faltan.push(etiqueta);
      else corregir.push(etiqueta);
    };
    const f = this.f;
    revisar(f.numeroRecibo, 'N° de recibo (solo números)');
    revisar(f.fecha, 'Fecha');
    revisar(f.idFormaPago, 'Forma de pago');
    revisar(f.montoTotal, f.montoTotal.hasError('required') ? 'Monto total' : 'Monto total (mayor a 0, hasta 2 decimales)');
    revisar(f.tipoCambio, 'Tipo de cambio');
    revisar(f.idCuentaBancaria, 'Cuenta bancaria');
    revisar(f.nroComprobante, 'N° de comprobante');
    revisar(f.concepto, 'Concepto');
    revisar(f.idPersonaAutorizo, 'Autorizó');
    revisar(f.personaContraparte, this.labelContraparte + ' (persona)');
    revisar(f.idActorContraparte, this.labelContraparte + ' (actor)');
    revisar(f.idClienteContraparte, this.labelContraparte + ' (cliente)');
    revisar(f.idLaboratorioContraparte, this.labelContraparte + ' (laboratorio)');
    revisar(f.idInversionContraparte, this.labelContraparte + ' (inversión)');
    revisar(f.idKardexContraparte, 'Kardex (principal o sub-kardex)');
    revisar(f.nombreFisico, this.labelNombreFisico);
    revisar(f.planCuentasEfectivo, 'Plan de cuentas del efectivo');
    const pagos = f.pagosAdicionales as unknown as AbstractControl;
    if (pagos.enabled && pagos.invalid) corregir.push('Pago mixto (revisa los otros medios de pago)');
    this.filas.forEach((fila, i) => {
      const n = i + 1;
      revisar(fila.get('destinatario'), `Reparto fila ${n}: kardex`);
      revisar(fila.get('monto'), `Reparto fila ${n}: monto`);
      revisar(fila.get('planCuentas'), `Reparto fila ${n}: plan de cuentas`);
    });
    return { faltan, corregir };
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.filas.forEach((fila) => fila.markAllAsTouched());
      const { faltan, corregir } = this.camposPendientes();
      const partes = [
        faltan.length ? 'Falta llenar: ' + faltan.join(', ') + '.' : '',
        corregir.length ? 'Revisa: ' + corregir.join(', ') + '.' : '',
      ].filter(Boolean);
      this.snackBar.open(
        partes.length ? partes.join(' ') : 'Revisa los campos marcados en rojo.',
        'Cerrar',
        { duration: 7000 },
      );
      return;
    }
    if (this.pideDetalles) {
      const errorDetalles = this.validarDetalles();
      if (errorDetalles) {
        this.snackBar.open(errorDetalles, 'Cerrar', { duration: 4000 });
        return;
      }
    }
    const errorMixto = errorPagosMixtos(this.f.pagosAdicionales, this.montoConDinero());
    if (errorMixto) {
      this.snackBar.open(errorMixto, 'Cerrar', { duration: 5000 });
      return;
    }
    const pagos = this.construirPagos();


    

    const v = this.form.getRawValue();
    let request: GenerarReciboRequest | ProcesarReciboRequest;

    if (this.esBorrador) {
      const titular = this.resolverTitularKardex();
      if (typeof titular === 'string') {
        this.snackBar.open(titular, 'Cerrar', { duration: 5000 });
        return;
      }
      const proc: ProcesarReciboRequest = {
        detalles: this.construirDetalles(this.contraparteEfectivo(titular)),
      };
      if (v.idFormaPago) proc.idFormaPago = v.idFormaPago;
      if (this.mostrarCamposBanco) {
        proc.idCuentaBancaria = v.idCuentaBancaria!;
        proc.nroComprobante = (v.nroComprobante ?? '').trim();
      }
      if (pagos) proc.pagos = pagos;
      request = proc;
    } else {
      const contraparte = this.resolverContraparte();
      if (typeof contraparte === 'string') {
        this.snackBar.open(contraparte, 'Cerrar', { duration: 5000 });
        return;
      }
      const gen: GenerarReciboRequest = {
        tipo: this.data.tipo,
        fecha: this.formatFecha(v.fecha!),
        montoTotal: this.montoTotal(),
        concepto: v.concepto!.trim(),
        idPersonaAutorizo: v.idPersonaAutorizo!,
        idFormaPago: v.idFormaPago!,
        moneda: v.moneda,
        ...contraparte,
      };
      if (v.moneda === 'USD') gen.tipoCambio = Number(v.tipoCambio);
      if (this.pideNumeroRecibo && v.numeroRecibo != null && String(v.numeroRecibo).trim() !== '') {
        gen.numeroRecibo = Number(v.numeroRecibo);
      }
      // Al corregir se conservan los vínculos del recibo original.
      if (this.esCorregir) {
        const r = this.data.recibo!;
        if (r.idRecepcionMineral) gen.idRecepcionMineral = r.idRecepcionMineral;
        if (r.idValorizacionMineral) gen.idValorizacionMineral = r.idValorizacionMineral;
        if (r.idVentaLote) gen.idVentaLote = r.idVentaLote;
      }
      if (this.data.prefill?.idRecepcionMineral) {
        gen.idRecepcionMineral = this.data.prefill.idRecepcionMineral;
      }
      if (this.data.prefill?.idValorizacionMineral) {
        gen.idValorizacionMineral = this.data.prefill.idValorizacionMineral;
      }
      if (this.data.prefill?.idVentaLote) {
        gen.idVentaLote = this.data.prefill.idVentaLote;
      }
      if (this.mostrarCamposBanco) {
        gen.idCuentaBancaria = v.idCuentaBancaria!;
        gen.nroComprobante = (v.nroComprobante ?? '').trim();
      }
      if (pagos) gen.pagos = pagos;
      // 'PROCESAR' directo → one-shot con detalles (queda PROCESADO).
      if (this.pideDetalles) {
        gen.detalles = this.construirDetalles(
          this.contraparteEfectivo(contraparte),
        );
      }
      request = gen;
    }

    this.guardando.set(true);
    const envio = this.esCorregir
      ? this.reciboService.corregir(
          this.data.recibo!.id,
          request as GenerarReciboRequest,
        )
      : this.esBorrador
        ? this.reciboService.procesar(
            this.data.recibo!.id,
            request as ProcesarReciboRequest,
          )
        : this.reciboService.generar(request as GenerarReciboRequest);
    envio.subscribe({
      next: (recibo) => {
        this.guardando.set(false);
        this.snackBar.open(this.mensajeExito(), 'Cerrar', { duration: 3000 });
        this.dialogRef.close(recibo ?? true);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo guardar el recibo',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  private mensajeExito(): string {
    if (this.esCorregir) return 'Recibo corregido: saldos de kardex, caja y bancos recalculados';
    if (this.esGenerar) return 'Recibo generado (borrador)';
    return this.esIngreso ? 'Ingreso procesado' : 'Egreso procesado';
  }

  private formatFecha(fecha: Date): string {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  /** Hoy (o la fecha de trabajo de la migración) a medianoche. */
  private hoy(): Date {
    const d = fechaPropuesta();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  private parseFecha(valor?: string | null): Date | null {
    if (!valor) return null;
    const [anio, mes, dia] = valor.slice(0, 10).split('-').map(Number);
    if (!anio || !mes || !dia) return null;
    return new Date(anio, mes - 1, dia);
  }
}
