// src/app/pages/contabilidad/pago-valorizacion/pago-valorizacion-dialog/pago-valorizacion-dialog.component.ts
//
// Pago del líquido pagable de una valorización VALORIZADA. No genera recibo:
// el respaldo es el PDF de la valorización firmado por ambas partes.
//  - Lo que se paga (líquido − lo que se deja a kardex) sale de la caja de
//    flujo (efectivo) o de la libreta bancaria, y no se anota en ningún kardex.
//  - "Dejar a kardex" (opcional): HABER en el kardex elegido.
//  - Los anticipos que la valorización ya descontó se cancelan (HABER): el de
//    la recepción, solo, en el kardex donde su recibo lo cargó; los "otros
//    anticipos", en el kardex que se elija acá.
// Con el pago ya registrado el diálogo lo muestra y permite anularlo.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  KardexBuscadorComponent,
  OpcionBuscadorKardex,
} from '../../components/kardex-buscador/kardex-buscador.component';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSelectModule } from '@angular/material/select';
import { catchError, forkJoin, of } from 'rxjs';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { CambiarKardexLineaDialogComponent } from '../../kardex/cambiar-kardex-linea-dialog/cambiar-kardex-linea-dialog.component';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import {
  DatosPagoFieldsComponent,
  crearFormDatosPago,
  errorDatosPago,
  leerDatosPago,
} from '../../components/datos-pago-fields/datos-pago-fields.component';
import { formatFechaIso } from '../../components/personal-interno.util';
import { Kardex, KardexPaginado } from '../../models/kardex.models';
import {
  MedioPago,
  descripcionMedioPago,
  mediosMixtos,
} from '../../models/medio-pago.models';
import {
  ConceptoPagoValorizacion,
  DestinoKardexPago,
  KardexDestinoRequest,
  PagoValorizacion,
  PagoValorizacionDetalle,
  PrepararPagoValorizacion,
  RegistrarPagoValorizacionRequest,
} from '../../models/pago-valorizacion.models';
import { KardexService } from '../../services/kardex.service';
import { PagoValorizacionService } from '../../services/pago-valorizacion.service';

import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { PlanCuentaPipe } from '../../../../shared/pipes/plan-cuenta.pipe';
import { PlanCuentas } from '../../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import { PlanCuentasFieldComponent } from '../../components/plan-cuentas-field/plan-cuentas-field.component';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';
import { coincideBusqueda } from '../../utils/busqueda.util';
export interface PagoValorizacionDialogData {
  idValorizacion: string;
}

/** Kardex ABIERTO elegible: se muestra y se busca por código y nombre. */
interface OpcionKardex {
  destino: DestinoKardexPago;
  /** Id del dueño (persona, actor o cliente), que es lo que pide el back. */
  idDueno: string;
  idKardex: string;
  /** true = sub-kardex del titular (KA-005-2…). */
  sub: boolean;
  /** Nombre del titular (para "Entregué fondos a"). */
  nombre: string;
  label: string;
  buscar: string;
}

/** El kardex elegido del autocomplete, o el texto que se está escribiendo. */
type KardexControlValue = OpcionKardex | string | null;

/** Obligatorio y elegido de la lista (un texto suelto no vale). */
function kardexDeLaLista(c: AbstractControl) {
  const v = c.value as KardexControlValue;
  if (!v) return { required: true };
  return typeof v === 'object' ? null : { noSeleccionado: true };
}

@Component({
  selector: 'app-pago-valorizacion-dialog',
  standalone: true,
  imports: [
    ConceptoAutocompleteComponent,
    PlanCuentaPipe,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatSelectModule,
    MatAutocompleteModule,
    MatButtonToggleModule,
    MayusculasDirective,
    MatCheckboxModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
    MontoInputDirective,
    DatosPagoFieldsComponent,
    PlanCuentasFieldComponent,
    KardexBuscadorComponent,
  ],
  templateUrl: './pago-valorizacion-dialog.component.html',
  styleUrl: './pago-valorizacion-dialog.component.scss',
})
export class PagoValorizacionDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<PagoValorizacionDialogComponent>);
  readonly data = inject<PagoValorizacionDialogData>(MAT_DIALOG_DATA);
  private readonly pagoService = inject(PagoValorizacionService);
  private readonly kardexService = inject(KardexService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly prep = signal<PrepararPagoValorizacion | null>(null);
  readonly kardexAbiertos = signal<OpcionKardex[]>([]);
  /** true si se registró o anuló algo: la bandeja debe recargar. */
  private huboCambios = false;

  readonly hoy = ahoraServidor();
  readonly fecha = new FormControl<Date | null>(fechaPropuesta(), [Validators.required]);
  /** Entregué fondos a: quien físicamente recibió el pago (texto libre). Se
   *  propone quien entregó el mineral o, si no, el proveedor. */
  readonly entregaFondosA = new FormControl<string | null>(null, [Validators.maxLength(255)]);
  /** Concepto del egreso: se prellena y se puede editar o completar. */
  readonly concepto = new FormControl<string>('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(255)],
  });
  readonly pago = crearFormDatosPago();

  // ---------- Reconocimiento de transporte (aparte del líquido) ----------
  /** Monto del transporte: viene de la valorización y se puede corregir. */
  readonly transporteMonto = new FormControl<number | string | null>(null, [Validators.min(0), montoDosDecimales]);
  /** Forma de pago del transporte (por defecto efectivo; a veces QR). */
  readonly transporteFormaPago = new FormControl<number | null>(1);
  readonly transporteCuenta = new FormControl<number | null>(null);
  readonly transporteComprobante = new FormControl<string | null>(null, [Validators.maxLength(30)]);
  readonly tpFormasPago = signal<{ id: number; nombre: string; codigo: string }[]>([]);
  readonly tpCuentas = signal<{ id: number; texto: string }[]>([]);

  /** La valorización trae transporte: se muestra su bloque. */
  get conTransporte(): boolean {
    return (this.prep()?.transporte ?? 0) > 0;
  }

  get transporteValor(): number {
    const n = Number(this.transporteMonto.value ?? 0);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }

  /** El transporte sale por banco (QR, transferencia…): pide cuenta y N°. */
  get transporteEsBanco(): boolean {
    const fp = this.tpFormasPago().find((f) => f.id === this.transporteFormaPago.value);
    return !!fp && (fp.codigo ?? '').toUpperCase() !== 'EFECTIVO';
  }
  /** Lo que el proveedor deja a kardex de su líquido (opcional). */
  readonly abonos = new FormArray<FormGroup>([]);
  /** Lo que deja sin pasar a otro kardex (ej. ingreso por deuda, REC:R-0030):
   *  no sale de caja, queda como DEBE en el kardex de la valorización. */
  readonly descuentos = new FormArray<FormGroup>([]);
  /** Cuentas contables para la contrapartida de los descuentos. */
  readonly cuentasPlan = signal<PlanCuentas[]>([]);
  /** Kardex donde se cancelan los "otros anticipos" (solo si los hay). */
  readonly kardexOtros = new FormControl<KardexControlValue>(null, [kardexDeLaLista]);
  /** Kardex de la valorización: se propone el del sistema y se puede cambiar
   *  por cualquier kardex abierto, o marcar "sin kardex". Vacío = automático. */
  readonly kardexValorizacion = new FormControl<KardexControlValue>(null, [
    (c: AbstractControl) => (typeof c.value === 'string' && c.value.trim() ? { noSeleccionado: true } : null),
  ]);
  readonly sinKardexValorizacion = new FormControl<boolean>(false, { nonNullable: true });
  /** Otros anticipos: DE_PALABRA = salen de caja ahora (DEBE + egreso);
   *  EN_KARDEX = ya están en su kardex (recibo anterior o migración del libro). */
  readonly origenOtros = new FormControl<'DE_PALABRA' | 'EN_KARDEX'>('DE_PALABRA', { nonNullable: true });
  /** ¿Qué hizo con su líquido pagable? Se le pagó todo, todo a pago de su
   *  deuda (queda en el kardex de la valorización, sin caja) o una parte a su
   *  deuda y el resto se le paga. Como en las valorizaciones anteriores. */
  readonly destinoLiquido = new FormControl<'PAGADO' | 'DEUDA' | 'PARTE'>('PAGADO', { nonNullable: true });
  /** "Una parte a su deuda": lo que deja en su kardex (el resto se le paga). */
  readonly montoDeuda = new FormControl<number | null>(null);
  /** Tipo de kardex, como en recibos: PERSONAL, ACTOR, CLIENTE o NINGUNO (sin kardex). */
  readonly tipoKardex = new FormControl<DestinoKardexPago | 'NINGUNO'>('PERSONAL', { nonNullable: true });
  /** Nombre del proveedor cuando no tiene kardex abierto (aviso). */
  readonly proveedorSinKardex = signal<string | null>(null);
  /** Sección "Descontar algo del pago" (casi nunca se usa): plegada. */
  readonly verDescuentos = signal(false);

  constructor() {
    this.sinKardexValorizacion.valueChanges.subscribe((sin) => {
      if (sin) this.kardexValorizacion.disable({ emitEvent: false });
      else this.kardexValorizacion.enable({ emitEvent: false });
    });
    // Ninguno = sin kardex. Otro tipo: el kardex del proveedor de ese tipo, si tiene.
    this.tipoKardex.valueChanges.subscribe((tipo) => {
      this.sinKardexValorizacion.setValue(tipo === 'NINGUNO');
      if (tipo === 'NINGUNO') return;
      const actual = this.kardexValorizacion.value;
      if (actual && typeof actual === 'object' && actual.destino === tipo) return;
      this.kardexValorizacion.setValue(this.kardexDelProveedor(tipo) ?? null);
    });
    // Con kardex y sin nombre en "Entregué fondos a", va el titular (como en recibos).
    this.kardexValorizacion.valueChanges.subscribe((v) => {
      if (v && typeof v === 'object' && !(this.entregaFondosA.value ?? '').trim()) {
        this.entregaFondosA.setValue(v.nombre.toUpperCase());
      }
    });
  }

  /** Kardex principal del proveedor (persona o actor) del tipo pedido. */
  private kardexDelProveedor(tipo: DestinoKardexPago): OpcionKardex | undefined {
    const prov = this.prep()?.proveedor;
    const id =
      tipo === 'ACTOR' ? prov?.idActorProductivoMinero : tipo === 'PERSONAL' ? prov?.idPersona : null;
    if (!id) return undefined;
    return this.kardexAbiertos().find((o) => !o.sub && o.destino === tipo && o.idDueno === String(id));
  }

  etiquetaTipoKardex(): string {
    switch (this.tipoKardex.value) {
      case 'ACTOR':
        return 'Kardex del actor productivo';
      case 'CLIENTE':
        return 'Kardex del cliente';
      default:
        return 'Kardex de la persona';
    }
  }

  /** Buscador único: todos los kardex abiertos (persona, actor, cliente y
   *  sus sub-kardex), para elegir sin marcar antes el tipo. */
  readonly opcionesBuscador = computed<OpcionBuscadorKardex<OpcionKardex>[]>(() => {
    const etiqueta: Record<DestinoKardexPago, string> = {
      PERSONAL: 'Persona CI',
      ACTOR: 'Actor productivo',
      CLIENTE: 'Cliente',
    };
    return this.kardexAbiertos().map((o) => {
      const partes = o.label.split(' · ');
      return {
        tipo: o.destino,
        tipoLabel: etiqueta[o.destino],
        clave: o.idKardex,
        codigo: partes[0] ?? null,
        nombre: o.nombre.toUpperCase(),
        detalle: o.sub ? (partes[partes.length - 1] || 'sub-kardex') : null,
        dato: o,
      };
    });
  });

  /** Elegido en el buscador: queda como kardex de la valorización y se
   *  marca su tipo (el botón). */
  alElegirDelBuscador(o: OpcionBuscadorKardex<OpcionKardex>): void {
    // Primero el kardex: así el cambio de tipo no lo reemplaza por el del proveedor.
    this.kardexValorizacion.setValue(o.dato);
    this.tipoKardex.setValue(o.dato.destino);
  }

  /** Kardex abiertos del tipo elegido, filtrados por lo que se escribe. */
  opcionesKardexValorizacion(): OpcionKardex[] {
    const tipo = this.tipoKardex.value;
    const v = this.kardexValorizacion.value as KardexControlValue;
    const texto = (typeof v === 'string' ? v : '').trim().toLowerCase();
    return this.kardexAbiertos()
      .filter((o) => o.destino === tipo && coincideBusqueda(texto, o.buscar))
      .slice(0, 50);
  }

  get filas(): FormGroup[] {
    return this.abonos.controls;
  }

  get filasDescuento(): FormGroup[] {
    return this.descuentos.controls;
  }

  /** Control de cuenta de una fila de descuento (tipado para el campo). */
  cuentaDe(fila: FormGroup): FormControl<number | null> {
    return fila.get('idPlanCuentas') as FormControl<number | null>;
  }

  ngOnInit(): void {
    this.cargar();
    forkJoin({
      formas: this.parametricasService.obtenerFormasPago(),
      entidades: this.parametricasService.obtenerEntidadesFinancieras(),
    }).subscribe({
      next: ({ formas, entidades }) => {
        this.tpFormasPago.set(
          formas
            .filter((f) => f.activo !== false && f.afectaFondo !== false)
            .map((f) => ({ id: f.id, nombre: f.nombre, codigo: f.codigo ?? '' })),
        );
        const cuentas: { id: number; texto: string }[] = [];
        for (const e of entidades ?? []) {
          for (const c of e.cuentas ?? []) {
            if (c.activo === false || (c.moneda && c.moneda !== 'BS')) continue;
            cuentas.push({ id: c.id, texto: `${e.sigla || e.nombre} · ${c.numeroCuenta}` });
          }
        }
        this.tpCuentas.set(cuentas.sort((a, b) => a.texto.localeCompare(b.texto)));
      },
      error: () => undefined,
    });
    this.parametricasService.obtenerCuentasPlan().subscribe({
      next: (cuentas) => this.cuentasPlan.set(cuentas.filter((c) => c.activo !== false)),
      error: () => this.cuentasPlan.set([]),
    });
  }

  private cargar(): void {
    this.cargando.set(true);
    forkJoin({
      prep: this.pagoService.preparar(this.data.idValorizacion),
      // Si falla, el pago igual se puede registrar sin dejar nada a kardex.
      kardex: this.kardexService
        .listar({ estado: 'ABIERTO', soloActivos: true, limit: 1000 })
        .pipe(catchError(() => of({ data: [] } as unknown as KardexPaginado))),
    }).subscribe({
      next: ({ prep, kardex }) => {
        this.prep.set(prep);
        if ((prep.transporte ?? 0) > 0) this.transporteMonto.setValue(prep.transporte!);
        this.concepto.setValue(`PAGO DE VALORIZACIÓN ${prep.codigoOperacion}`);
        this.entregaFondosA.setValue(
          (prep?.proveedor?.entregadoPor || prep?.proveedor?.nombre || '').toUpperCase(),
        );
        this.kardexAbiertos.set(
          (kardex.data ?? [])
            .filter((k) => k.activo !== false)
            .map((k) => this.opcionDe(k))
            .filter((o): o is OpcionKardex => !!o),
        );
        this.proponerKardexOtros(prep);
        // El que propone el sistema (anticipo o titular); si no, el del proveedor.
        const propuesto = prep?.kardexValorizacionPropuesto?.idKardex;
        const opcion =
          (propuesto ? this.kardexAbiertos().find((o) => o.idKardex === String(propuesto)) : undefined) ??
          this.kardexDelProveedor(prep?.proveedor?.idActorProductivoMinero ? 'ACTOR' : 'PERSONAL');
        if (opcion) {
          this.tipoKardex.setValue(opcion.destino, { emitEvent: false });
          this.kardexValorizacion.setValue(opcion, { emitEvent: false });
        } else {
          // El proveedor no tiene kardex abierto: como en recibos, sin kardex
          // salvo que se elija otro.
          this.proveedorSinKardex.set(prep?.proveedor?.nombre || 'El proveedor');
          this.tipoKardex.setValue('NINGUNO', { emitEvent: false });
          this.sinKardexValorizacion.setValue(true);
        }
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo cargar el pago de la valorización',
          'Cerrar',
          { duration: 5000 },
        );
        this.dialogRef.close(this.huboCambios);
      },
    });
  }

  private opcionDe(k: Kardex): OpcionKardex | null {
    let destino: DestinoKardexPago;
    let idDueno: string | null | undefined;
    let nombre: string;
    if (k.tipo === 'ACTOR') {
      destino = 'ACTOR';
      idDueno = k.idActorProductivoMinero ?? k.actorProductivoMinero?.id;
      nombre = `${k.actorProductivoMinero?.nombre ?? 'Actor'} · actor productivo`;
    } else if (k.tipo === 'CLIENTE') {
      destino = 'CLIENTE';
      idDueno = k.idCliente ?? k.cliente?.id;
      nombre = `${k.cliente?.nombre ?? 'Cliente'} · cliente`;
    } else {
      destino = 'PERSONAL';
      idDueno = k.idPersona ?? k.persona?.id;
      const p = k.persona;
      nombre = p
        ? `${p.nombres} ${p.apellidoPaterno ?? ''} ${p.apellidoMaterno ?? ''}`
            .trim()
            .replace(/\s+/g, ' ')
        : 'Persona';
    }
    if (!idDueno) return null;
    // Sub-kardex con su descripción: "KA-005-2 · TOQA KASA R.L. · COMPRA DE CAMIÓN".
    const label = k.subKardex
      ? `${k.codigo} · ${nombre} · ${k.descripcion || 'sub-kardex'}`
      : `${k.codigo} · ${nombre}`;
    return {
      destino,
      idDueno: String(idDueno),
      idKardex: String(k.id),
      sub: !!k.subKardex,
      nombre: nombre.split(' · ')[0],
      label,
      buscar: label.toLowerCase(),
    };
  }

  /** Otros anticipos: se propone el kardex del anticipo o el del proveedor. */
  private proponerKardexOtros(prep: PrepararPagoValorizacion): void {
    if (!(prep.otrosAnticipos > 0) || this.kardexOtros.value) return;
    const lista = this.kardexAbiertos();
    const delAnticipo = prep.anticipoEnKardex[0]?.idKardex;
    const propuesto =
      lista.find((o) => o.idKardex === String(delAnticipo)) ??
      // El principal del proveedor, no un sub-kardex.
      lista.find(
        (o) =>
          !o.sub &&
          ((o.destino === 'PERSONAL' &&
            o.idDueno === String(prep.proveedor.idPersona ?? '')) ||
            (o.destino === 'ACTOR' &&
              o.idDueno === String(prep.proveedor.idActorProductivoMinero ?? ''))),
      );
    if (propuesto) this.kardexOtros.setValue(propuesto);
  }

  // ---------- Autocomplete de kardex ----------

  displayKardex = (v: KardexControlValue): string => {
    if (!v) return '';
    return typeof v === 'string' ? v : v.label;
  };

  opcionesKardex(control: AbstractControl | null): OpcionKardex[] {
    const v = control?.value as KardexControlValue;
    const texto = (typeof v === 'string' ? v : '').trim().toLowerCase();
    const lista = this.kardexAbiertos();
    return lista.filter((o) => coincideBusqueda(texto, o.buscar)).slice(0, 50);
  }

  // ---------- Abonos a kardex ----------

  agregarAbono(): void {
    this.abonos.push(
      new FormGroup({
        kardex: new FormControl<KardexControlValue>(null, [kardexDeLaLista]),
        monto: new FormControl<string | null>(null, [
          Validators.required,
          montoDosDecimales,
          Validators.min(0.01),
        ]),
        // Como el libro físico: N° del talonario y detalle de la línea.
        nroComprobante: new FormControl<string | null>(null, [Validators.maxLength(30)]),
        detalle: new FormControl<string | null>(null, [Validators.maxLength(255)]),
      }),
    );
  }

  // ---------- Descuentos (sin otro kardex) ----------

  agregarDescuento(): void {
    this.descuentos.push(
      new FormGroup({
        monto: new FormControl<string | null>(null, [
          Validators.required,
          montoDosDecimales,
          Validators.min(0.01),
        ]),
        detalle: new FormControl<string | null>(null, [
          Validators.required,
          Validators.maxLength(255),
        ]),
        nroComprobante: new FormControl<string | null>(null, [Validators.maxLength(30)]),
        idPlanCuentas: new FormControl<number | null>(null),
      }),
    );
  }

  quitarDescuento(i: number): void {
    this.descuentos.removeAt(i);
  }

  sumaDescuentos(): number {
    return this.redondear(
      this.filasDescuento.reduce((s, f) => {
        const m = Number(f.getRawValue().monto);
        return s + (Number.isFinite(m) && m > 0 ? m : 0);
      }, 0),
    );
  }

  quitarAbono(i: number): void {
    this.abonos.removeAt(i);
  }

  private redondear(n: number): number {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  sumaAbonos(): number {
    return this.redondear(
      this.filas.reduce((s, f) => {
        const m = Number(f.getRawValue().monto);
        return s + (Number.isFinite(m) && m > 0 ? m : 0);
      }, 0),
    );
  }

  /** Lo que queda del líquido después de abonos y descuentos. */
  disponible(): number {
    return this.redondear(
      (this.prep()?.montoAPagar ?? 0) - this.sumaAbonos() - this.sumaDescuentos(),
    );
  }

  /** Lo que deja a pago de su deuda (kardex de la valorización, sin caja). */
  aDeuda(): number {
    switch (this.destinoLiquido.value) {
      case 'DEUDA':
        return Math.max(this.disponible(), 0);
      case 'PARTE': {
        const m = Number(this.montoDeuda.value);
        return Number.isFinite(m) && m > 0 ? this.redondear(m) : 0;
      }
      default:
        return 0;
    }
  }

  /** Lo que sale de verdad de caja o de la libreta. */
  aPagar(): number {
    return this.redondear(this.disponible() - this.aDeuda());
  }

  excede(): boolean {
    return this.aPagar() < -0.005;
  }

  // ---------- Pago ya registrado ----------

  /** Líneas del pago en el orden del kardex: el HABER del mineral, su
   *  descuento de ley debajo, los anticipos, abonos, descuentos y lo pagado. */
  detallesEnOrden<T extends { concepto: ConceptoPagoValorizacion; id?: string | number }>(
    detalles: T[],
  ): T[] {
    const orden: Record<ConceptoPagoValorizacion, number> = {
      OTROS_ANTICIPOS: 0,
      VALORIZACION: 1,
      DESCUENTO_LEY: 2,
      ANTICIPO: 3,
      ABONO: 4,
      DESCUENTO: 5,
      CANCELADO: 6,
    };
    return [...detalles].sort(
      (a, b) => (orden[a.concepto] ?? 9) - (orden[b.concepto] ?? 9) || Number(a.id) - Number(b.id),
    );
  }

  /** DEBE o HABER de cada línea del pago en su kardex. Un abono es DEBE en el
   *  kardex de la valorización y HABER en el kardex que lo recibe. */
  ladoDetalle(
    d: { concepto: ConceptoPagoValorizacion; idKardex?: string | number | null },
    detalles: { concepto: ConceptoPagoValorizacion; idKardex?: string | number | null }[],
  ): 'DEBE' | 'HABER' {
    switch (d.concepto) {
      case 'CANCELADO':
      case 'DESCUENTO':
      case 'DESCUENTO_LEY':
      case 'OTROS_ANTICIPOS':
        return 'DEBE';
      case 'ABONO': {
        const delMineral = detalles.find((x) => x.concepto === 'VALORIZACION');
        return delMineral && String(delMineral.idKardex) === String(d.idKardex) ? 'DEBE' : 'HABER';
      }
      default:
        return 'HABER';
    }
  }

  etiquetaConcepto(c: ConceptoPagoValorizacion): string {
    switch (c) {
      case 'ANTICIPO':
        return 'Descuento de anticipo';
      case 'OTROS_ANTICIPOS':
        return 'Descuento de otros anticipos';
      case 'VALORIZACION':
        return 'Valorización de minerales';
      case 'CANCELADO':
        return 'Se canceló';
      case 'DESCUENTO':
        return 'Descuento';
      case 'DESCUENTO_LEY':
        return 'Descuento de ley';
      default:
        return 'Abono a kardex';
    }
  }

  nombreKardex(d: PagoValorizacionDetalle): string {
    const k = d.kardex;
    if (!k) return `Kardex #${d.idKardex}`;
    const p = k.persona;
    const nombre =
      k.actorProductivoMinero?.nombre ??
      k.cliente?.nombre ??
      (p
        ? `${p.nombres} ${p.apellidoPaterno ?? ''} ${p.apellidoMaterno ?? ''}`
            .trim()
            .replace(/\s+/g, ' ')
        : '');
    return `${k.codigo} · ${nombre}`;
  }

  /** Medios del pago si fue mixto (efectivo + QR, etc.); vacío si no. */
  medios(p: PagoValorizacion): MedioPago[] {
    return mediosMixtos(p.medios);
  }

  readonly descripcionMedio = descripcionMedioPago;

  origenPago(p: PagoValorizacion): string {
    if (this.num(p.montoPagado) <= 0) return 'No salió dinero: todo quedó en kardex';
    if (this.medios(p).length) return 'Pago mixto';
    if (p.cuentaBancaria) {
      const banco =
        p.cuentaBancaria.entidadFinanciera?.sigla ||
        p.cuentaBancaria.entidadFinanciera?.nombre ||
        'Banco';
      return `Libreta bancaria · ${banco} ${p.cuentaBancaria.numeroCuenta}`;
    }
    return 'Caja de flujo';
  }

  nombreAutorizo(p: PagoValorizacion): string {
    const a = p.personaAutorizo;
    if (!a) return '—';
    return `${a.nombres} ${a.apellidoPaterno ?? ''} ${a.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ');
  }

  fechaFmt(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return d && m && a ? `${d}/${m}/${a}` : iso;
  }

  num(v: string | number | null | undefined): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  // ---------- Acciones ----------

  cerrar(): void {
    this.dialogRef.close(this.huboCambios);
  }

  private destinoDe(o: OpcionKardex): KardexDestinoRequest {
    switch (o.destino) {
      // idKardex: el kardex elegido de la lista (principal o sub-kardex).
      case 'ACTOR':
        return { destino: 'ACTOR', idActorProductivoMinero: o.idDueno, idKardex: o.idKardex };
      case 'CLIENTE':
        return { destino: 'CLIENTE', idCliente: o.idDueno, idKardex: o.idKardex };
      default:
        return { destino: 'PERSONAL', idPersona: o.idDueno, idKardex: o.idKardex };
    }
  }

  /** Qué falta llenar o corregir, con el nombre de cada campo. */
  private mensajeFaltantes(saleDinero: boolean): string {
    const faltan: string[] = [];
    const corregir: string[] = [];
    const revisar = (c: AbstractControl | null | undefined, etiqueta: string) => {
      if (!c || c.disabled || c.valid) return;
      if (c.hasError('required')) faltan.push(etiqueta);
      else corregir.push(etiqueta);
    };
    revisar(this.fecha, 'Fecha');
    revisar(this.concepto, 'Concepto');
    const pc = this.pago.controls;
    if (saleDinero) {
      revisar(pc.idFormaPago, 'Forma de pago');
      revisar(pc.idCuentaBancaria, 'Cuenta bancaria');
      revisar(pc.nroComprobante, 'N° de comprobante');
      revisar(pc.planCuentas, 'Plan de cuentas');
      const extra = pc.pagosAdicionales as unknown as AbstractControl;
      if (extra.enabled && extra.invalid) corregir.push('Pago mixto');
    }
    revisar(pc.idPersonaAutorizo, 'Autorizó');
    revisar(this.kardexValorizacion, 'Kardex de la valorización (elígelo de la lista)');
    this.filas.forEach((f, i) => {
      revisar(f.get('kardex'), `Dejar a kardex, fila ${i + 1}: kardex`);
      revisar(f.get('monto'), `Dejar a kardex, fila ${i + 1}: monto`);
    });
    this.filasDescuento.forEach((f, i) => {
      revisar(f.get('detalle'), `Descuento, fila ${i + 1}: detalle`);
      revisar(f.get('monto'), `Descuento, fila ${i + 1}: monto`);
    });
    const partes = [
      faltan.length ? 'Falta llenar: ' + faltan.join(', ') + '.' : '',
      corregir.length ? 'Revisa: ' + corregir.join(', ') + '.' : '',
    ].filter(Boolean);
    return partes.length ? partes.join(' ') : 'Revisa los campos marcados en rojo.';
  }

  registrar(): void {
    const prep = this.prep();
    if (!prep) return;
    const saleDinero = this.aPagar() > 0;
    // Los otros anticipos ya no piden kardex: van al kardex de la valorización.
    const pideOtros = false;
    // Sin dinero que salga, la forma de pago no hace falta; "Autorizó" sí.
    const pagoInvalido = saleDinero
      ? this.pago.invalid
      : this.pago.controls.idPersonaAutorizo.invalid;

    if (
      this.fecha.invalid ||
      this.concepto.invalid ||
      this.abonos.invalid ||
      this.descuentos.invalid ||
      pagoInvalido ||
      this.kardexValorizacion.invalid ||
      (pideOtros && this.kardexOtros.invalid)
    ) {
      this.fecha.markAsTouched();
      this.concepto.markAsTouched();
      this.kardexValorizacion.markAsTouched();
      this.abonos.markAllAsTouched();
      this.descuentos.markAllAsTouched();
      this.kardexOtros.markAsTouched();
      if (saleDinero) this.pago.markAllAsTouched();
      else this.pago.controls.idPersonaAutorizo.markAsTouched();
      if (this.abonos.invalid || this.descuentos.invalid) this.verDescuentos.set(true);
      this.snackBar.open(this.mensajeFaltantes(saleDinero), 'Cerrar', { duration: 7000 });
      return;
    }
    if (
      this.origenOtros.value === 'EN_KARDEX' &&
      (prep.otrosAnticiposEgresoCaja ?? 0) > 0 &&
      this.sinKardexValorizacion.value
    ) {
      this.snackBar.open(
        'Los otros anticipos ya están en un kardex: elige ese kardex (no "Ninguno")',
        'Cerrar',
        { duration: 5000 },
      );
      return;
    }
    if (this.destinoLiquido.value === 'PARTE' && this.aDeuda() <= 0) {
      this.montoDeuda.markAsTouched();
      this.snackBar.open('Escribe cuánto deja a pago de su deuda', 'Cerrar', { duration: 4000 });
      return;
    }
    if (this.aDeuda() > 0 && this.sinKardexValorizacion.value) {
      this.snackBar.open(
        'Para dejarlo a pago de su deuda elige su kardex (no "Ninguno")',
        'Cerrar',
        { duration: 5000 },
      );
      return;
    }
    if (this.excede()) {
      this.snackBar.open(
        this.aDeuda() > 0
          ? 'Lo que deja a su deuda, a otros kardex y en descuentos supera el líquido pagable'
          : 'Lo que se deja a kardex y en descuentos supera el líquido pagable',
        'Cerrar',
        { duration: 4000 },
      );
      return;
    }
    if (this.conTransporte) {
      if (this.transporteMonto.invalid) {
        this.transporteMonto.markAsTouched();
        this.snackBar.open('Revisa el monto del transporte', 'Cerrar', { duration: 4000 });
        return;
      }
      if (this.transporteValor > 0 && this.transporteEsBanco && (!this.transporteCuenta.value || !(this.transporteComprobante.value ?? '').trim())) {
        this.transporteCuenta.markAsTouched();
        this.transporteComprobante.markAsTouched();
        this.snackBar.open('Transporte por banco: elige la cuenta y escribe el N° de comprobante', 'Cerrar', { duration: 5000 });
        return;
      }
    }
    const errorMixto = saleDinero ? errorDatosPago(this.pago, this.aPagar()) : null;
    if (errorMixto) {
      this.snackBar.open(errorMixto, 'Cerrar', { duration: 5000 });
      return;
    }
    const kardexElegidos = this.filas.map(
      (f) => (f.getRawValue().kardex as OpcionKardex).idKardex,
    );
    if (new Set(kardexElegidos).size !== kardexElegidos.length) {
      this.snackBar.open(
        'Hay dos abonos al mismo kardex: júntalos en una sola línea',
        'Cerrar',
        { duration: 4000 },
      );
      return;
    }

    // Aunque no salga dinero, el plan de cuentas elegido va al kardex.
    const planCuentas = this.pago.controls.planCuentas.value;
    const request: RegistrarPagoValorizacionRequest = {
      ...(saleDinero
        ? leerDatosPago(this.pago, this.aPagar())
        : {
            idPersonaAutorizo: this.pago.controls.idPersonaAutorizo.value!,
            ...(planCuentas && typeof planCuentas === 'object'
              ? { idPlanCuentas: planCuentas.id }
              : {}),
          }),
      idValorizacionMineral: prep.idValorizacionMineral,
      fecha: formatFechaIso(this.fecha.value!),
    };
    request.concepto = this.concepto.value.trim().toUpperCase();
    const entrega = (this.entregaFondosA.value ?? '').trim().toUpperCase();
    if (saleDinero && entrega) request.entregaFondosA = entrega;
    if (this.filas.length) {
      request.abonos = this.filas.map((f) => {
        const v = f.getRawValue();
        const detalle = (v.detalle ?? '').trim().toUpperCase();
        const nro = (v.nroComprobante ?? '').trim().toUpperCase();
        return {
          ...this.destinoDe(v.kardex as OpcionKardex),
          monto: Number(v.monto),
          ...(detalle ? { detalle } : {}),
          ...(nro ? { nroComprobante: nro } : {}),
        };
      });
    }
    if (this.filasDescuento.length) {
      request.descuentos = this.filasDescuento.map((f) => {
        const v = f.getRawValue();
        const nro = (v.nroComprobante ?? '').trim().toUpperCase();
        return {
          monto: Number(v.monto),
          detalle: (v.detalle ?? '').trim().toUpperCase(),
          ...(nro ? { nroComprobante: nro } : {}),
          ...(v.idPlanCuentas != null ? { idPlanCuentas: Number(v.idPlanCuentas) } : {}),
        };
      });
    }
    if (pideOtros) {
      request.kardexOtrosAnticipos = this.destinoDe(this.kardexOtros.value as OpcionKardex);
    }
    // Kardex de la valorización: ninguno, el elegido, o (vacío) el automático.
    const kv = this.kardexValorizacion.value;
    if (this.origenOtros.value === 'EN_KARDEX' && (prep.otrosAnticiposEgresoCaja ?? 0) > 0) {
      request.otrosAnticiposEnKardex = true;
    }
    if (this.aDeuda() > 0) request.montoDeuda = this.aDeuda();
    if (this.conTransporte) {
      request.transporte = { monto: this.transporteValor };
      if (this.transporteValor > 0) {
        request.transporte.idFormaPago = this.transporteFormaPago.value ?? 1;
        if (this.transporteEsBanco) {
          request.transporte.idCuentaBancaria = this.transporteCuenta.value!;
          request.transporte.nroComprobante = (this.transporteComprobante.value ?? '').trim().toUpperCase();
        } else if ((this.transporteComprobante.value ?? '').trim()) {
          request.transporte.nroComprobante = (this.transporteComprobante.value ?? '').trim().toUpperCase();
        }
      }
    }
    if (this.sinKardexValorizacion.value) {
      request.sinKardexValorizacion = true;
    } else if (kv && typeof kv === 'object') {
      request.kardexValorizacion = this.destinoDe(kv);
    }

    this.guardando.set(true);
    this.pagoService.registrar(request).subscribe({
      next: () => {
        this.guardando.set(false);
        this.huboCambios = true;
        this.snackBar.open('Pago de la valorización registrado', 'Cerrar', {
          duration: 3000,
        });
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.guardando.set(false);
        const msg = err?.error?.message;
        this.snackBar.open(
          (Array.isArray(msg) ? msg.join(', ') : msg) ?? 'No se pudo registrar el pago',
          'Cerrar',
          { duration: 6000 },
        );
      },
    });
  }

  /** Código del kardex donde quedó el pago (del titular). */
  codigoKardexPago(pago: PagoValorizacion): string {
    const d = (pago.detalles ?? []).find((x) => String(x.idKardex) === String(pago.idKardexTitular));
    return d?.kardex?.codigo ?? 'su kardex';
  }

  /** Se pagó al kardex equivocado: se pasa el pago entero a otro, sin anularlo. */
  cambiarKardex(pago: PagoValorizacion): void {
    if (!pago.idKardexTitular) return;
    this.dialog
      .open(CambiarKardexLineaDialogComponent, {
        data: {
          pago: {
            id: pago.id,
            idKardex: String(pago.idKardexTitular),
            codigoOperacion: this.prep()?.codigoOperacion ?? '',
            monto: Number(pago.montoLiquido),
            fecha: pago.fecha,
          },
          codigoActual: this.codigoKardexPago(pago),
        },
        width: '640px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.huboCambios = true;
        this.cargar();
      });
  }

  anular(pago: PagoValorizacion): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Anular pago',
          message:
            `¿Confirmas anular el pago de la valorización ${this.prep()?.codigoOperacion}? ` +
            'Se da de baja su egreso de caja o de libreta y sus líneas de kardex; la valorización queda sin pagar.',
          confirmLabel: 'Anular pago',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.guardando.set(true);
        this.pagoService.anular(pago.id).subscribe({
          next: () => {
            this.guardando.set(false);
            this.huboCambios = true;
            this.snackBar.open('Pago anulado', 'Cerrar', { duration: 3000 });
            this.cargar();
          },
          error: (err) => {
            this.guardando.set(false);
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo anular el pago',
              'Cerrar',
              { duration: 6000 },
            );
          },
        });
      });
  }
}
