import { esFormaEnEfectivo } from 'src/app/shared/utils/numero.util';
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
import { Component, OnInit, inject, signal } from '@angular/core';
import { ChequeHintComponent } from '../../components/cheque-hint/cheque-hint.component';
import {
  PagosAdicionalesFieldsComponent,
  crearFilaPagoAdicional,
  crearFormPagosAdicionales,
  errorPagosMixtos,
  leerPagosMixtos,
} from '../../components/pagos-adicionales-fields/pagos-adicionales-fields.component';
import { MedioPagoRequest, mediosMixtos } from '../../models/medio-pago.models';
import { toObservable } from '@angular/core/rxjs-interop';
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
import { precargarAutorizoUsuario } from '../../../../shared/utils/autorizo.util';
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

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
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
  /** Nombre del proveedor: se propone al elegir "Otro (Externo)". */
  nombreContraparte?: string;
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
    return 'Plan de cuentas';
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
    // Inversión con sub-kardex (KI-001-2 instalación eléctrica...): a cuál de
    // sus kardex va lo invertido. null = el principal.
    idKardexInversion: new FormControl<string | null>(null),
    textoContraparte: new FormControl<string | null>(null),
    // Reparto a kardex; el resto (montoTotal − suma) va a efectivo.
    detalles: new FormArray<FormGroup>([]),
  });

  get f() {
    return this.form.controls;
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
    this.f.textoContraparte.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.textoContraparte.setValue(up, { emitEvent: false });
    });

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
      this.f.idKardexInversion.setValue(null, { emitEvent: false });
      // Con "Otro (Externo)" se propone el nombre con el que se registró.
      this.f.textoContraparte.setValue(
        this.f.contraparteTipo.value === 'TEXTO'
          ? this.contrapartePendiente()
          : null,
        { emitEvent: false },
      );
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
        estado: 'ABIERTO',
        limit: 1000,
      }),
      kardexAsociado: this.kardexService.listar({
        tipo: 'ASOCIADO',
        estado: 'ABIERTO',
        limit: 1000,
      }),
      kardexActor: this.kardexService.listar({
        tipo: 'ACTOR',
        estado: 'ABIERTO',
        limit: 1000,
      }),
      kardexCliente: this.kardexService.listar({
        tipo: 'CLIENTE',
        estado: 'ABIERTO',
        limit: 1000,
      }),
      kardexLaboratorio: this.kardexService.listar({
        tipo: 'LABORATORIO',
        estado: 'ABIERTO',
        limit: 1000,
      }),
      kardexInversion: this.kardexService
        .listar({ tipo: 'INVERSION', estado: 'ABIERTO', limit: 1000 })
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
    // El monto debe coincidir con el anticipo de la recepción (o el líquido
    // pagable de la valorización) vinculada, y ambos se registran en Bs.
    if (this.montoVinculado) {
      this.f.montoTotal.disable({ emitEvent: false });
      this.f.moneda.setValue('BS', { emitEvent: false });
      this.f.moneda.disable({ emitEvent: false });
    }
    if (p.idCliente) this.aplicarCobroVentaLote(p);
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
    if (tipoCp === 'ACTOR') this.f.idActorContraparte.setValue(r.idActorProductivoMinero!);
    if (tipoCp === 'CLIENTE') this.f.idClienteContraparte.setValue(r.idCliente!);
    if (tipoCp === 'LABORATORIO') this.f.idLaboratorioContraparte.setValue(r.idLaboratorio!);
    if (tipoCp === 'INVERSION') this.f.idInversionContraparte.setValue(r.idInversion!);
    if (tipoCp === 'TEXTO') this.f.textoContraparte.setValue(r.nombresApellidos ?? '');
    if (tipoCp === 'PERSONA') {
      const persona =
        this.personas().find((p) => String(p.id) === String(r.idPersona)) ??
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
      if (d.destino === 'EFECTIVO') {
        this.f.planCuentasEfectivo.setValue(plan(d.idPlanCuentas));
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
      const destinatario = this.destinatariosKardex().find(
        (x) => x.tipo === d.destino && x.id === String(idTitular),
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
    for (const nombre of [
      'fecha',
      'montoTotal',
      'moneda',
      'tipoCambio',
      'concepto',
      'idPersonaAutorizo',
      'contraparteTipo',
      'personaContraparte',
      'idActorContraparte',
      'idClienteContraparte',
      'idLaboratorioContraparte',
      'idInversionContraparte',
      'textoContraparte',
    ] as const) {
      this.f[nombre].disable({ emitEvent: false });
    }
  }

  /** Contraparte de un recibo ya creado, en texto (para mostrar bloqueada). */
  contraparteTexto(r: Recibo): string {
    if (r.persona) {
      return `${r.persona.nombres} ${r.persona.apellidoPaterno} ${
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
    return r.nombresApellidos || '—';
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
      const tipo: DestinoFila =
        k.tipo === 'ACTOR' ? 'ACTOR'
          : k.tipo === 'CLIENTE' ? 'CLIENTE'
            : k.tipo === 'LABORATORIO' ? 'LABORATORIO'
              : k.tipo === 'INVERSION' ? 'INVERSION'
                : 'PERSONAL';
      const id = String(
        k.idActorProductivoMinero ?? k.idCliente ?? k.idLaboratorio ?? k.idInversion ?? k.idPersona ?? '',
      );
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
    const texto = (typeof v === 'string' ? v : v ? v.label : '')
      .trim()
      .toLowerCase();
    const lista = this.destinatariosKardex();
    if (!texto) return lista.slice(0, 50);
    return lista.filter((d) => d.buscar.includes(texto)).slice(0, 50);
  }

  // ---------- Forma de pago bancaria ----------

/** Efectivo o depósito en Bs: el monto se redondea a décimos (no hay
   *  monedas de menos de 10 centavos). */
  get redondeaEfectivo(): boolean {
    return !this.esUsd && esFormaEnEfectivo(this.formaPagoSeleccionada());
  }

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
      planCuentas: new FormControl<PlanCuentasControlValue>(null, [
        Validators.required,
      ]),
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
          p.numeroDocumento.toLowerCase().includes(texto),
      )
      .slice(0, 50);
  }

  // ---------- Guardar ----------

  cancelar(): void {
    this.dialogRef.close();
  }


  /** Resuelve la contraparte del formulario o devuelve un mensaje de error. */
  private resolverContraparte(): ContraparteReciboRequest | string {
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
      case 'TEXTO': {
        const texto = (v.textoContraparte ?? '').trim();
        return texto
          ? { nombresApellidos: texto }
          : `Escribe a nombre de quién va el recibo (${this.labelContraparte.toLowerCase()})`;
      }
      default: {
        const p = v.personaContraparte;
        return p && typeof p === 'object'
          ? { idPersona: String(p.id) }
          : `Elige una persona registrada (${this.labelContraparte.toLowerCase()})`;
      }
    }
  }

  private validarDetalles(): string | null {
    const dg = this.labelPlanCuentas.toLowerCase();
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
      if (!(v.planCuentas && typeof v.planCuentas === 'object')) {
        return `Elige ${dg} en cada fila de reparto`;
      }
    }
    if (this.excedeTotal()) {
      return 'El reparto a kardex supera el monto total';
    }
    if (this.montoEfectivo() > 0) {
      const e = this.f.planCuentasEfectivo.value;
      if (!(e && typeof e === 'object')) {
        return `Elige ${dg} para la porción de efectivo`;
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
  } {
    const src: ContraparteReciboRequest = this.esBorrador
      ? {
          idPersona: this.data.recibo!.idPersona ?? undefined,
          idActorProductivoMinero:
            this.data.recibo!.idActorProductivoMinero ?? undefined,
          idCliente: this.data.recibo!.idCliente ?? undefined,
          idLaboratorio: this.data.recibo!.idLaboratorio ?? undefined,
          idInversion: this.data.recibo!.idInversion ?? undefined,
        }
      : (contraparte ?? {});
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
  /** Inversión de la contraparte (la del borrador al procesarlo). */
  private idInversionActual(): string | null {
    const id = this.esBorrador
      ? this.data.recibo!.idInversion
      : this.f.contraparteTipo.value === 'INVERSION'
        ? this.f.idInversionContraparte.value
        : null;
    return id != null ? String(id) : null;
  }

  /** Kardex abiertos de la inversión elegida: el principal (id null) y sus
   *  sub-kardex. Con un solo kardex no hace falta elegir (lista de 1). */
  kardexDeInversion(): { id: string | null; label: string }[] {
    const idInv = this.idInversionActual();
    if (!idInv) return [];
    const principal = this.codigosKardex().get(`INVERSION:${idInv}`);
    const subs = this.subKardexAbiertos()
      .filter((k) => k.tipo === 'INVERSION' && String(k.idInversion ?? k.inversion?.id ?? '') === idInv)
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
    } = {},
  ): DetalleReciboRequest[] {
    const detalles: DetalleReciboRequest[] = this.filas.map((fila) => {
      const fv = fila.getRawValue() as {
        destinatario: DestinatarioKardex;
        planCuentas: PlanCuentas;
        monto: number | null;
      };
      const linea: DetalleReciboRequest = {
        destino: fv.destinatario.tipo,
        monto: this.redondear(Number(fv.monto)),
        idPlanCuentas: fv.planCuentas.id,
      };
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
      // Inversión: lo invertido va al sub-kardex elegido (sin él, al principal).
      const idKardex = this.f.idKardexInversion.value;
      if (cpEfectivo.idInversion && idKardex &&
          this.kardexDeInversion().some((k) => k.id === idKardex)) {
        linea.idKardex = idKardex;
      }
      const e = this.f.planCuentasEfectivo.value;
      if (e && typeof e === 'object') linea.idPlanCuentas = e.id;
      detalles.push(linea);
    }
    return detalles;
  }





  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.filas.forEach((fila) => fila.markAllAsTouched());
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
      const proc: ProcesarReciboRequest = {
        detalles: this.construirDetalles(this.contraparteEfectivo()),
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

  /** Hoy a medianoche (fecha contable, sin hora). */
  private hoy(): Date {
    const d = ahoraServidor();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  private parseFecha(valor?: string | null): Date | null {
    if (!valor) return null;
    const [anio, mes, dia] = valor.slice(0, 10).split('-').map(Number);
    if (!anio || !mes || !dia) return null;
    return new Date(anio, mes - 1, dia);
  }
}
