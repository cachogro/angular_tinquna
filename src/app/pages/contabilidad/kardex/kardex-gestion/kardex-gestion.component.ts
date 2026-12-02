// src/app/pages/contabilidad/kardex/kardex-gestion/kardex-gestion.component.ts
// Gestión del kardex de un destinatario (actor, persona o cliente) como
// página propia (/contabilidad/kardex/gestionar), igual que el formulario de
// recepción de mineral: se entra desde la bandeja de Kardex o desde el botón
// "Kardex" de actores/clientes/personal, y se sale con la flecha de volver.
import { EntregaAlmacenDialogComponent, EntregaAlmacenDialogData } from '../entrega-almacen-dialog/entrega-almacen-dialog.component';
import { AlmacenService } from '../../services/almacen.service';
import { EntregaAlmacenResponse, ResumenAlmacen } from '../../models/almacen.models';
import { AnulacionPipe } from 'src/app/shared/pipes/anulacion.pipe';
import { ANCHO_DIALOGO_PAGO } from 'src/app/shared/utils/dialogo.util';
import { CommonModule, Location } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatTooltipModule } from '@angular/material/tooltip';
import { forkJoin } from 'rxjs';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import {
  FilaResumenInversion,
  ModificarAperturaKardexRequest,
  Kardex,
  ResumenInversion,
  TipoKardex,
  ValorizacionDeKardex,
} from '../../models/kardex.models';
import { MovimientoKardex } from '../../models/movimiento-kardex.models';
import { APP_CONFIG } from 'src/app/config';
import {
  EditarPlanCuentasDialogComponent,
  EditarPlanCuentasDialogData,
} from '../../components/editar-plan-cuentas-dialog/editar-plan-cuentas-dialog.component';
import { BienDacionPagoService } from '../../services/bien-dacion-pago.service';
import { KardexService } from '../../services/kardex.service';
import { MovimientoKardexService } from '../../services/movimiento-kardex.service';
import { ReciboService } from '../../services/recibo.service';
import { ValorizacionMineralService } from '../../../ui-components/services/valorizacion-mineral.service';
import {
  BienesDacionDialogComponent,
  BienesDacionDialogData,
} from '../bienes-dacion-dialog/bienes-dacion-dialog.component';
import {
  CerrarKardexDialogComponent,
  CerrarKardexDialogData,
} from '../cerrar-kardex-dialog/cerrar-kardex-dialog.component';
import {
  SaldoInicialKardexDialogComponent,
  SaldoInicialKardexDialogData,
} from '../saldo-inicial-kardex-dialog/saldo-inicial-kardex-dialog.component';
import { formatFechaIso } from '../../components/personal-interno.util';
import {
  KardexInteresDialogComponent,
  KardexInteresDialogData,
} from '../kardex-interes-dialog/kardex-interes-dialog.component';
import {
  CondonacionDeudaDialogComponent,
  CondonacionDeudaDialogData,
} from '../condonacion-deuda-dialog/condonacion-deuda-dialog.component';
import {
  MovimientoKardexFormDialogComponent,
  MovimientoKardexFormDialogData,
} from '../movimiento-kardex-form-dialog/movimiento-kardex-form-dialog.component';
import { CambiarKardexLineaDialogComponent } from '../cambiar-kardex-linea-dialog/cambiar-kardex-linea-dialog.component';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import {
  abrirBlobEnPestana,
  descargarBlob,
  extensionReporte,
  FormatoReporte,
  mensajeErrorBlob,
} from '../../../../shared/utils/descarga-archivo.util';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { PERMISO } from 'src/app/core/auth/models/permisos';

import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import { MatAutocompleteModule } from '@angular/material/autocomplete';

/** Conceptos habituales por tipo de kardex, para no abrir con nombres
 *  genéricos ("APERTURA DE KARDEX"). Se puede escribir otro. */
const CONCEPTOS_KARDEX: Record<string, string[]> = {
  ACTOR: ['ANTICIPO A CTA SACOS DE MINERAL', 'ANTICIPO A CTA CONCENTRADO', 'ANTICIPO A CTA CARGAS DE MINERAL', 'ANTICIPO A CTA CARGA DE COMPLEJO', 'ANTICIPO A CTA INGENIO', 'ANTICIPO A CTA PERSONAL', 'PRESTAMO PARA VOLQUETA', 'ANTICIPO A CTA COMPRESORA', 'DEUDA ANTERIOR'],
  ASOCIADO: ['ANTICIPO A CTA SACOS DE MINERAL', 'ANTICIPO A CTA CONCENTRADO', 'ANTICIPO A CTA CARGAS DE MINERAL', 'ANTICIPO A CTA CARGA DE COMPLEJO', 'ANTICIPO A CTA PERSONAL', 'PRESTAMO DE DINERO', 'ANTICIPO A CTA COMPRA DE MAQUINARIA', 'DEUDA ANTERIOR'],
  PERSONAL: ['ANTICIPO A CTA SUELDO Y SALARIO', 'ANTICIPO A CTA PERSONAL', 'PRESTAMO PERSONAL'],
  CLIENTE: ['VENTA DE LOTES DE CONCENTRADO - CUENTA CORRIENTE DEL CLIENTE', 'VENTAS INTERNAS - ANTICIPOS RECIBIDOS POR SACOS DE MINERAL'],
  LABORATORIO: ['SERVICIO DE ANALISIS QUIMICO', 'TOMA DE MUESTRA Y SUPERVISION'],
  INVERSION: ['CONSTRUCCION', 'COMPRA DE VEHICULO', 'COMPRA DE MAQUINARIA', 'COMPRA DE TERRENO', 'INSTALACION ELECTRICA', 'INSTALACION DE AGUA', 'GASTOS DE ORGANIZACION'],
};
export interface KardexGestionData {
  tipo: TipoKardex;
  idActorProductivoMinero?: string;
  idPersona?: string;
  idCliente?: string;
  idLaboratorio?: string;
  idInversion?: string;
  nombreDestinatario: string;
  /** Sub-kardex del titular (2, 3...; ej. KA-005-2), o 'nuevo' para abrir
   *  uno. Sin él se gestiona el kardex principal. */
  subKardex?: number | 'nuevo';
}

const RUTA_GESTION = '/contabilidad/kardex/gestionar';
const RUTA_BANDEJA = '/contabilidad/kardex';
const TIPOS_KARDEX: TipoKardex[] = ['ACTOR', 'PERSONAL', 'ASOCIADO', 'CLIENTE', 'LABORATORIO', 'INVERSION'];

/** Navega a la página de gestión del kardex del destinatario. Los datos van
 *  en la URL (query params) para que la página sobreviva a un F5. */
export function irAGestionKardex(router: Router, d: KardexGestionData): void {
  router.navigate([RUTA_GESTION], {
    queryParams: {
      tipo: d.tipo,
      idActor: d.idActorProductivoMinero || null,
      idPersona: d.idPersona || null,
      idCliente: d.idCliente || null,
      idLaboratorio: d.idLaboratorio || null,
      idInversion: d.idInversion || null,
      nombre: d.nombreDestinatario || null,
      sub: d.subKardex ?? null,
    },
  });
}

@Component({
  selector: 'app-kardex-gestion',
  standalone: true,
  imports: [
    AnulacionPipe,
    MontoInputDirective,
    FechaInputDirective,
    MayusculasDirective,
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatTooltipModule,
    MatTableModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatDatepickerModule,
    MatAutocompleteModule,
  ],
  templateUrl: './kardex-gestion.component.html',
  styleUrl: './kardex-gestion.component.scss',
})
export class KardexGestionComponent implements OnInit {
  /** El Excel de los reportes es un permiso aparte (Roles y Permisos); el
   *  PDF lo descarga cualquiera que entre a la pantalla. */
  readonly puedeDescargarExcel = tienePermiso(
    PERMISO.DESCARGAR_EXCEL_CONTABILIDAD,
  );

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  /** Destinatario leído de la URL. `nombreDestinatario` se completa desde el
   *  kardex cargado si no vino en la URL. */
  readonly data: KardexGestionData = this.leerDestinatario();
  /** false si la URL no trae un destinatario válido (se vuelve a la bandeja). */
  readonly destinatarioValido =
    TIPOS_KARDEX.includes(this.data.tipo) &&
    !!(
      this.data.idActorProductivoMinero ||
      this.data.idPersona ||
      this.data.idCliente ||
      this.data.idLaboratorio ||
      this.data.idInversion
    );
  readonly nombre = signal(this.data.nombreDestinatario);
  private readonly kardexService = inject(KardexService);
  private readonly movimientoService = inject(MovimientoKardexService);
  private readonly bienDacionService = inject(BienDacionPagoService);
  private readonly reciboService = inject(ReciboService);
  private readonly valorizacionService = inject(ValorizacionMineralService);
  private readonly dialog = inject(MatDialog);
  private readonly almacenService = inject(AlmacenService);

  /** Migración: botón para corregir el plan de cuentas de una línea. */
  readonly editarPlanCuentas = APP_CONFIG.migracion.editarPlanCuentasMovimiento;

  /** Corrige la cuenta de la línea; el back la copia también al movimiento
   *  de caja/banco de la misma operación. */
  editarCuentaContable(m: MovimientoKardex): void {
    const data: EditarPlanCuentasDialogData = {
      origen: 'KARDEX',
      id: String(m.id),
      descripcion: 'Línea ' + m.numeroLinea + ' — ' + m.detalle,
      idPlanCuentas: m.idPlanCuentas ?? m.planCuentas?.id ?? null,
    };
    this.dialog
      .open(EditarPlanCuentasDialogComponent, { data, autoFocus: false, maxWidth: '95vw' })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.cargar();
      });
  }
  private readonly snackBar = inject(MatSnackBar);

  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly descargandoExcel = signal(false);
  readonly registros = signal<Kardex[]>([]);

  readonly cargandoMovimientos = signal(false);
  readonly movimientos = signal<MovimientoKardex[]>([]);

  /** En un laboratorio el DEBE es el pago de sus servicios: su saldo positivo
   *  es lo pagado (egreso de caja), no algo que nos deba. */
  readonly esLaboratorio = this.data.tipo === 'LABORATORIO';

  /** En una inversión (construcción, vehículo...) el DEBE es lo invertido o
   *  gastado en el bien y el saldo positivo, el total invertido. */
  readonly esInversion = this.data.tipo === 'INVERSION';

  /** Inversión: principal + sub-kardex (instalación eléctrica, agua...) y el
   *  total invertido en el bien. Se ve igual desde el principal o un sub-kardex. */
  readonly resumenInversion = signal<ResumenInversion | null>(null);

  private cargarResumenInversion(): void {
    const alguno = this.todos()[0];
    // Inversión siempre; cualquier otro titular solo si tiene sub-kardex.
    const conSubKardex = this.todos().some((k) => !!k.subKardex);
    if (!alguno || (!this.esInversion && !conSubKardex)) {
      this.resumenInversion.set(null);
      return;
    }
    this.kardexService.resumenInversion(alguno.id).subscribe({
      next: (r) => {
        this.resumenInversion.set(r);
        // Los sub-kardex van plegados; desde un sub-kardex se abren para
        // que se vea su fila.
        this.resumenDesplegado.set(this.subActual() != null);
        this.cargarResumenAlmacen();
      },
      error: () => this.resumenInversion.set(null),
    });
  }

  // ------------------------------------------------------------ almacén (sql 236)
  /** El kardex es el del almacén (inversión tipo ALMACEN): muestra compras,
   *  entregas, costo y ganancia. */
  readonly esAlmacen = computed(() => this.resumenInversion()?.inversion?.tipo === 'ALMACEN');
  readonly resumenAlmacen = signal<ResumenAlmacen | null>(null);
  /** A los deudores (actor, asociado, personal) se les puede entregar algo del almacén. */
  readonly puedeRecibirDeAlmacen = ['ACTOR', 'ASOCIADO', 'PERSONAL'].includes(this.data.tipo);

  private cargarResumenAlmacen(): void {
    const ka = this.kardexAbierto();
    if (!this.esAlmacen() || !ka) {
      this.resumenAlmacen.set(null);
      return;
    }
    this.almacenService.resumen(ka.id).subscribe({
      next: (r) => this.resumenAlmacen.set(r),
      error: () => this.resumenAlmacen.set(null),
    });
  }

  /** Entrega algo del almacén a este deudor (DEBE aquí, HABER en el almacén). */
  entregaDeAlmacen(): void {
    const ka = this.kardexAbierto();
    if (!ka) return;
    const data: EntregaAlmacenDialogData = { kardex: ka };
    this.dialog
      .open(EntregaAlmacenDialogComponent, { data, width: '620px', maxWidth: '95vw', autoFocus: false })
      .afterClosed()
      .subscribe((r?: EntregaAlmacenResponse) => {
        if (!r) return;
        this.snackBar.open(
          `Entrega registrada: Bs ${r.monto.toFixed(2)} en ${r.deudor.codigo} y en el almacén ${r.almacen.codigo} (ganancia Bs ${r.ganancia.toFixed(2)}).`,
          'Cerrar',
          { duration: 6000 },
        );
        this.cargar();
      });
  }

  /** Línea del almacén con costo: "Costo Bs 5.000,00 · ganancia Bs 3.000,00". */
  costoAlmacenTexto(m: MovimientoKardex): string {
    const costo = Number(m.costoAlmacen ?? 0);
    const ganancia = Number(m.haber ?? 0) - costo;
    const fmt = (n: number) => n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `Costo Bs ${fmt(costo)} · ganancia Bs ${fmt(ganancia)}`;
  }

  /** Resumen: los sub-kardex se muestran recién al tocar el principal. */
  readonly resumenDesplegado = signal(false);

  cantidadSubsResumen(ri: ResumenInversion): number {
    return ri.kardex.filter((f) => !f.principal).length;
  }

  /** Clic en una fila del resumen: el principal despliega / pliega sus
   *  sub-kardex; un sub-kardex se abre. */
  clicFilaResumen(fila: FilaResumenInversion, ri: ResumenInversion): void {
    if (fila.principal && this.cantidadSubsResumen(ri) > 0) {
      this.resumenDesplegado.update((v) => !v);
      return;
    }
    this.irAKardexDelResumen(fila);
  }

  /** Clic en una fila del resumen: abre ese kardex (principal o sub-kardex). */
  irAKardexDelResumen(fila: FilaResumenInversion, ev?: Event): void {
    ev?.stopPropagation();
    const actual = this.subActual();
    if ((fila.subKardex ?? null) === actual) return;
    this.irASubKardex(fila.subKardex ?? undefined);
  }

  /** La fila del resumen que corresponde al kardex que se está viendo. */
  esFilaActual(fila: FilaResumenInversion): boolean {
    return (fila.subKardex ?? null) === this.subActual();
  }

  /** El consolidado sale desde el kardex que se está viendo (va primero). */
  filaReporte(ri: ResumenInversion): Pick<Kardex, 'id' | 'codigo' | 'numero'> {
    const f = ri.kardex.find((x) => this.esFilaActual(x)) ?? ri.kardex[0];
    return { id: f.idKardex, codigo: f.codigo, numero: f.numero };
  }

  /** PDF / Excel con el resumen y el detalle de las líneas de todos los
   *  kardex de la inversión (el actual primero). */
  descargarConsolidado(k: Pick<Kardex, 'id' | 'codigo' | 'numero'>, formato: FormatoReporte): void {
    if (this.descargandoExcel()) return;
    this.descargandoExcel.set(true);
    this.kardexService.descargarExcel(k.id, formato, true).subscribe({
      next: (blob) => {
        this.descargandoExcel.set(false);
        descargarBlob(
          blob,
          `kardex-${k.codigo ? k.codigo + '-' : ''}N${k.numero}-consolidado.${extensionReporte(formato)}`,
        );
      },
      error: async (err) => {
        this.descargandoExcel.set(false);
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ?? 'No se pudo generar el reporte consolidado',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  /** Bienes en dación de pago: solo aplican a actor y persona (no a cliente ni laboratorio). */
  readonly soportaBienes =
    this.data.tipo !== 'CLIENTE' && this.data.tipo !== 'LABORATORIO' && this.data.tipo !== 'INVERSION';
  readonly bienesTotal = signal(0);
  readonly bienesEnPosesion = signal(0);

  /** Intereses por mora: solo actor, asociado y personal (no cliente ni laboratorio). */
  readonly soportaIntereses =
    this.data.tipo !== 'CLIENTE' && this.data.tipo !== 'LABORATORIO' && this.data.tipo !== 'INVERSION';

  /** Más reciente primero (N° de línea descendente); el saldo de cada fila
   *  sigue siendo el de su momento. */
  readonly movimientosOrdenados = computed(() =>
    [...this.movimientos()].sort((a, b) => b.numeroLinea - a.numeroLinea),
  );

  /** Paginado de movimientos (lo hace el back, última línea primero). */
  readonly movimientosTotal = signal(0);
  movPageIndex = 0;
  movPageSize = 10;

  readonly columnasMovimientos = [
    'idRegistro',
    'fecha',
    'nroComprobante',
    'detalle',
    'recibo',
    'formaPago',
    'debeUsd',
    'haberUsd',
    'tipoCambio',
    'debe',
    'haber',
    'saldo',
    'acciones',
  ];

  /** Valorizaciones del titular, solo para consulta: no son líneas del kardex
   *  ni tocan su saldo. Van en el principal y cubren todos sus libros. Solo
   *  actores productivos y asociados (el personal interno no entrega mineral). */
  readonly soportaValorizaciones =
    this.data.tipo === 'ACTOR' ||
    this.data.tipo === 'ASOCIADO';
  readonly cargandoValorizaciones = signal(false);
  readonly valorizaciones = signal<ValorizacionDeKardex[]>([]);
  readonly valorizacionesTotal = signal(0);
  valPageIndex = 0;
  valPageSize = 10;

  readonly columnasValorizaciones = [
    'codigoOperacion',
    'fechaValorizacion',
    'estado',
    'entregadoPor',
    'totalLiquidacion',
    'anticipos',
    'liquidoPagable',
    'pago',
    'acciones',
  ];

  /** Tope del datepicker: no se abre un kardex con fecha futura. */
  readonly hoy = ahoraServidor();

  readonly columnas = [
    'idKardex', 'codigo',
    'gestion',
    'descripcion',
    'estado',
    'saldoInicial',
    'saldo',
    'acciones',
  ];

  readonly hayKardex = computed(() => this.registros().length > 0);

  /** Todos los libros del titular (principal y sub-kardex, con su historial). */
  readonly todos = signal<Kardex[]>([]);

  /** true si se está viendo (o abriendo) un sub-kardex. */
  readonly esSubKardex = signal(false);

  /** Código del principal (KA-005), para mostrar "sub-kardex de KA-005". */
  readonly codigoPrincipal = computed(
    () => this.todos().find((k) => !k.subKardex)?.codigo ?? '',
  );

  /** Un renglón por sub-kardex: su libro abierto o, si se cerró en forma
   *  definitiva, el último. */
  readonly subKardexes = computed(() => {
    const porSub = new Map<number, Kardex>();
    for (const k of this.todos()) {
      if (!k.subKardex) continue;
      const actual = porSub.get(k.subKardex);
      if (!actual || k.estado === 'ABIERTO' || (actual.estado !== 'ABIERTO' && k.numero > actual.numero)) {
        porSub.set(k.subKardex, k);
      }
    }
    return [...porSub.values()].sort((a, b) => (a.subKardex ?? 0) - (b.subKardex ?? 0));
  });

  readonly ordenados = computed(() =>
    [...this.registros()].sort((a, b) => b.numero - a.numero),
  );

  readonly kardexAbierto = computed(
    () => this.registros().find((k) => k.estado === 'ABIERTO') ?? null,
  );

  readonly maxNumero = computed(() =>
    this.registros().length
      ? Math.max(...this.registros().map((k) => k.numero))
      : 0,
  );

  /** La baja lógica solo tiene sentido cuando el único registro es el N°1 (sin historial). */
  readonly puedeDarBaja = computed(() => {
    const regs = this.registros();
    return regs.length === 1 && regs[0].numero === 1;
  });

  /** Conceptos sugeridos para el tipo de este kardex, filtrados por lo escrito. */
  conceptosSugeridos(): string[] {
    const texto = (this.form?.controls.descripcion.value ?? '').toUpperCase().trim();
    return (CONCEPTOS_KARDEX[this.data.tipo] ?? []).filter((c) => !texto || c.includes(texto));
  }

  readonly form = new FormGroup({
    descripcion: new FormControl('', [Validators.maxLength(150)]),
    /** Fecha de apertura (día/mes/año): hoy, o una pasada al cargar un
     *  kardex histórico. Su año es la gestión del kardex. */
    fechaApertura: new FormControl<Date | null>(fechaPropuesta(), [
      Validators.required,
    ]),
    /** DEBE: el titular nos debe (saldo positivo). HABER: la empresa le
     *  debe (se guarda negativo, porque saldo = DEBE − HABER). */
    sentidoSaldo: new FormControl<'DEBE' | 'HABER'>('DEBE', { nonNullable: true }),
    // Arranca en blanco: el usuario siempre escribe el dato, incluso si es 0.
    saldoInicial: new FormControl<number | null>(null, [
      Validators.required,
      montoDosDecimales,
      Validators.min(0),
    ]),
  });

  get f() {
    return this.form.controls;
  }

  ngOnInit(): void {
    this.f.descripcion.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.descripcion.setValue(up, { emitEvent: false });
    });
    if (!this.destinatarioValido) {
      this.snackBar.open('No se indicó de quién es el kardex', 'Cerrar', {
        duration: 4000,
      });
      this.router.navigate([RUTA_BANDEJA]);
      return;
    }
    // Pasar del principal a un sub-kardex (o a abrir uno) reusa esta misma
    // página: solo cambia `sub` en la URL.
    this.route.queryParamMap.subscribe((q) => {
      this.data.subKardex = this.leerSub(q.get('sub'));
      this.movPageIndex = 0;
      this.form.reset({
        descripcion: '',
        fechaApertura: fechaPropuesta(),
        sentidoSaldo: 'DEBE',
        saldoInicial: null,
      });
      this.cargar();
    });
  }

  private leerDestinatario(): KardexGestionData {
    const q = this.route.snapshot.queryParamMap;
    return {
      tipo: (q.get('tipo') ?? '') as TipoKardex,
      idActorProductivoMinero: q.get('idActor') ?? undefined,
      idPersona: q.get('idPersona') ?? undefined,
      idCliente: q.get('idCliente') ?? undefined,
      idLaboratorio: q.get('idLaboratorio') ?? undefined,
      idInversion: q.get('idInversion') ?? undefined,
      nombreDestinatario: q.get('nombre') ?? '',
      subKardex: this.leerSub(q.get('sub')),
    };
  }

  private leerSub(valor: string | null): number | 'nuevo' | undefined {
    if (valor === 'nuevo') return 'nuevo';
    const n = Number(valor);
    return valor && Number.isInteger(n) && n >= 2 ? n : undefined;
  }

  /** Sub-kardex que se está viendo (null = el principal). */
  private subActual(): number | null {
    const s = this.data.subKardex;
    return typeof s === 'number' ? s : null;
  }

  /** Va al principal, a un sub-kardex o a abrir uno nuevo, en la misma página. */
  irASubKardex(sub: number | 'nuevo' | undefined): void {
    irAGestionKardex(this.router, { ...this.data, subKardex: sub });
  }

  /** Nombre del titular tomado del kardex, por si la URL no lo trae. */
  private nombreDesdeKardex(k: Kardex): string {
    if (k.actorProductivoMinero) return k.actorProductivoMinero.nombre;
    if (k.cliente) return k.cliente.nombre;
    if (k.laboratorio) return k.laboratorio.nombre;
    if (k.inversion) return k.inversion.nombre;
    const p = k.persona;
    return p
      ? `${p.nombres} ${p.apellidoPaterno ?? ''} ${p.apellidoMaterno ?? ''}`
          .trim()
          .replace(/\s+/g, ' ')
      : '';
  }

  /** Flecha de volver: regresa a la pantalla de origen (bandeja de Kardex,
   *  actores, clientes…); si se entró directo por URL, va a la bandeja. */
  volver(): void {
    const nav = this.location.getState() as { navigationId?: number } | null;
    if ((nav?.navigationId ?? 1) > 1) {
      this.location.back();
    } else {
      // Entró directo por URL: a la bandeja, en la pestaña de su tipo.
      this.router.navigate([RUTA_BANDEJA], {
        queryParams: { tipo: this.data.tipo ?? null },
      });
    }
  }

  private cargar(): void {
    this.cargando.set(true);
    this.esSubKardex.set(this.data.subKardex !== undefined);
    this.kardexService
      .listar({
        tipo: this.data.tipo,
        idActorProductivoMinero: this.data.idActorProductivoMinero,
        idPersona: this.data.idPersona,
        idCliente: this.data.idCliente,
        idLaboratorio: this.data.idLaboratorio,
        idInversion: this.data.idInversion,
        // Historial completo de este destinatario: no debería pasar de unos
        // pocos números, pero por si acaso pedimos harto margen.
        limit: 100,
        orderBy: 'numero',
        orderDirection: 'ASC',
      })
      .subscribe({
        next: (res) => {
          this.todos.set(res.data);
          // Esta página muestra un solo libro: el principal o el sub-kardex
          // de la URL ('nuevo' = ninguno todavía, se muestra la apertura).
          const sub = this.subActual();
          res = {
            ...res,
            data:
              this.data.subKardex === 'nuevo'
                ? []
                : res.data.filter((k) => (k.subKardex ?? null) === sub),
          };
          this.registros.set(res.data);
          if (!this.nombre() && this.todos().length) {
            this.nombre.set(this.nombreDesdeKardex(this.todos()[0]));
            this.data.nombreDestinatario = this.nombre();
          }
          if (!this.nombre() && res.data.length) {
            this.nombre.set(this.nombreDesdeKardex(res.data[0]));
            this.data.nombreDestinatario = this.nombre();
          }
          this.cargando.set(false);
          const abierto = res.data.find((k) => k.estado === 'ABIERTO');
          if (abierto) this.cargarMovimientos(abierto.id);
          else this.movimientos.set([]);
          if (res.data.length) this.cargarResumenBienes();
          this.cargarResumenInversion();
          this.valPageIndex = 0;
          this.cargarValorizaciones();
        },
        error: (err) => {
          this.cargando.set(false);
          this.snackBar.open(
            err?.error?.message ?? 'No se pudo cargar el kardex',
            'Cerrar',
            { duration: 4000 },
          );
        },
      });
  }

  private cargarMovimientos(idKardex: string): void {
    this.cargandoMovimientos.set(true);
    this.movimientoService
      .listar(idKardex, this.movPageIndex + 1, this.movPageSize)
      .subscribe({
        next: (res) => {
          // Si la página quedó vacía (p. ej. se desactivó la única línea de
          // la última página), retrocede una.
          if (!res.data.length && this.movPageIndex > 0) {
            this.movPageIndex--;
            this.cargarMovimientos(idKardex);
            return;
          }
          this.movimientos.set(res.data);
          this.movimientosTotal.set(res.total);
          this.cargandoMovimientos.set(false);
        },
        error: () => {
          this.movimientos.set([]);
          this.movimientosTotal.set(0);
          this.cargandoMovimientos.set(false);
        },
      });
  }

  onMovimientosPage(event: PageEvent): void {
    this.movPageIndex = event.pageIndex;
    this.movPageSize = event.pageSize;
    const ka = this.kardexAbierto();
    if (ka) this.cargarMovimientos(ka.id);
  }

  private cargarValorizaciones(): void {
    const kardex = this.registros()[0];
    if (!this.soportaValorizaciones || this.esSubKardex() || !kardex) {
      this.valorizaciones.set([]);
      this.valorizacionesTotal.set(0);
      return;
    }
    this.cargandoValorizaciones.set(true);
    this.kardexService
      .valorizaciones(kardex.id, this.valPageIndex + 1, this.valPageSize)
      .subscribe({
        next: (res) => {
          this.valorizaciones.set(res.data);
          this.valorizacionesTotal.set(res.total);
          this.cargandoValorizaciones.set(false);
        },
        error: () => {
          this.valorizaciones.set([]);
          this.valorizacionesTotal.set(0);
          this.cargandoValorizaciones.set(false);
        },
      });
  }

  onValorizacionesPage(event: PageEvent): void {
    this.valPageIndex = event.pageIndex;
    this.valPageSize = event.pageSize;
    this.cargarValorizaciones();
  }

  /** Abre en otra pestaña el PDF de la valorización. */
  verValorizacion(v: ValorizacionDeKardex): void {
    this.valorizacionService.obtenerPdf(v.id).subscribe({
      next: (blob) => abrirBlobEnPestana(blob),
      error: async (err) => {
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ?? 'No se pudo generar el PDF de la valorización',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  /** Solo los conteos (limit=1, se usa `total`) para el tile y el botón. */
  private cargarResumenBienes(): void {
    if (!this.soportaBienes) return;
    const destinatario = this.destinatarioBienes();
    forkJoin({
      todos: this.bienDacionService.listar({ ...destinatario, limit: 1 }),
      enPosesion: this.bienDacionService.listar({
        ...destinatario,
        estado: 'EN_POSESION',
        limit: 1,
      }),
    }).subscribe({
      next: ({ todos, enPosesion }) => {
        this.bienesTotal.set(todos.total);
        this.bienesEnPosesion.set(enPosesion.total);
      },
      error: () => {
        this.bienesTotal.set(0);
        this.bienesEnPosesion.set(0);
      },
    });
  }

  private destinatarioBienes(): {
    idActorProductivoMinero?: string;
    idPersona?: string;
  } {
    return this.data.tipo === 'ACTOR'
      ? { idActorProductivoMinero: this.data.idActorProductivoMinero }
      : { idPersona: this.data.idPersona };
  }

  abrirBienes(): void {
    if (!this.soportaBienes) return;
    const data: BienesDacionDialogData = {
      ...this.destinatarioBienes(),
      nombreDestinatario: this.data.nombreDestinatario,
      tieneKardexAbierto: !!this.kardexAbierto(),
    };
    this.dialog
      .open(BienesDacionDialogComponent, {
        data,
        width: '1120px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((huboCambios) => {
        // Vender un bien postea un HABER en el kardex: recargar saldo y
        // movimientos, no solo el resumen de bienes (cargar() incluye ambos).
        if (huboCambios) this.cargar();
      });
  }

  /** Condonar deuda por acuerdo (representante legal) y ver su historial. */
  abrirCondonacion(k: Kardex): void {
    const data: CondonacionDeudaDialogData = {
      idKardex: k.id,
      codigoKardex: k.codigo,
      nombreDestinatario: this.data.nombreDestinatario,
      saldoActual: Number(k.saldoActual),
    };
    this.dialog
      .open(CondonacionDeudaDialogComponent, { data, width: '900px', maxWidth: '95vw', autoFocus: false })
      .afterClosed()
      .subscribe((huboCambios) => {
        if (huboCambios) this.cargar();
      });
  }

  /** Sección de intereses por mora del kardex (aplicar, ver mes a mes,
   *  cambiar la tasa, condonar o cargarlos al kardex). */
  abrirIntereses(k: Kardex): void {
    if (!this.soportaIntereses) return;
    const data: KardexInteresDialogData = {
      idKardex: k.id,
      codigoKardex: k.codigo,
      nombreDestinatario: this.data.nombreDestinatario,
    };
    this.dialog
      .open(KardexInteresDialogComponent, {
        data,
        width: '980px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((huboCambios) => {
        // Cargar o revertir postea en el kardex: recargar saldo, intereses
        // y movimientos.
        if (huboCambios) this.cargar();
      });
  }

  abrir(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const descripcion = (v.descripcion ?? '').trim();
    const nuevoSub = this.data.subKardex === 'nuevo';
    if (nuevoSub && !descripcion) {
      // Es lo que identifica al sub-kardex en los listados (ej. CAMIÓN).
      this.f.descripcion.setErrors({ required: true });
      this.f.descripcion.markAsTouched();
      return;
    }
    this.guardando.set(true);

    this.kardexService
      .abrir({
        ...(nuevoSub ? { subKardex: true } : {}),
        tipo: this.data.tipo,
        idActorProductivoMinero: this.data.idActorProductivoMinero,
        idPersona: this.data.idPersona,
        idCliente: this.data.idCliente,
        idLaboratorio: this.data.idLaboratorio,
        idInversion: this.data.idInversion,
        ...(descripcion ? { descripcion } : {}),
        gestion: v.fechaApertura!.getFullYear(),
        fechaApertura: formatFechaIso(v.fechaApertura!),
        saldoInicial:
          v.sentidoSaldo === 'HABER'
            ? -Number(v.saldoInicial)
            : Number(v.saldoInicial),
      })
      .subscribe({
        next: (k) => {
          this.guardando.set(false);
          this.snackBar.open(
            nuevoSub
              ? `Sub-kardex ${k?.codigo ?? ''} abierto correctamente`
              : 'Kardex N°1 abierto correctamente',
            'Cerrar',
            { duration: 3000 },
          );
          if (nuevoSub && k?.subKardex) {
            this.irASubKardex(k.subKardex);
          } else {
            this.cargar();
          }
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(
            err?.error?.message ?? 'No se pudo abrir el kardex',
            'Cerrar',
            { duration: 5000 },
          );
        },
      });
  }

  /** Inversión: cerrar sin abrir el N° siguiente. El total invertido queda
   *  en este kardex y sigue sumando en el resumen; se puede reabrir. */
  cerrarDefinitivo(k: Kardex): void {
    this.cerrar(k, true);
  }

  cerrar(k: Kardex, definitivo = false): void {
    const data: CerrarKardexDialogData = {
      kardex: k,
      saldoTexto: this.num(k.saldoActual).toFixed(2),
      definitivo,
    };
    this.dialog
      .open(CerrarKardexDialogComponent, { data, autoFocus: false })
      .afterClosed()
      .subscribe((fechaCierre?: string) => {
        if (!fechaCierre) return;
        this.guardando.set(true);
        this.kardexService.cerrar(k.id, fechaCierre, !definitivo).subscribe({
          next: (res) => {
            this.guardando.set(false);
            this.movPageIndex = 0; // cambia el kardex abierto
            this.snackBar.open(
              definitivo
                ? `Cerrado ${k.codigo} N°${k.numero} con Bs ${this.num(k.saldoActual).toFixed(2)} invertidos (sin abrir otro). Se puede reabrir desde el historial.`
                : `Cerrado ${k.codigo} N°${k.numero}. Abierto N°${res.nuevo?.numero ?? k.numero + 1}`,
              'Cerrar',
              { duration: 5000 },
            );
            this.cargar();
          },
          error: (err) => {
            this.guardando.set(false);
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo cerrar el kardex',
              'Cerrar',
              { duration: 5000 },
            );
          },
        });
      });
  }

  /** Solo el N°1 (vigente) tiene saldo de apertura propio; los siguientes
   *  arrastran el cierre del anterior. */
  puedeEditarSaldoInicial(k: Kardex): boolean {
    return k.numero === 1 && k.activo !== false;
  }

  editarSaldoInicial(k: Kardex): void {
    const data: SaldoInicialKardexDialogData = {
      kardex: k,
      posteriores: this.registros().filter((r) => r.numero > 1).length,
    };
    this.dialog
      .open(SaldoInicialKardexDialogComponent, { data, autoFocus: false })
      .afterClosed()
      .subscribe((cambios?: ModificarAperturaKardexRequest) => {
        if (!cambios) return;
        this.guardando.set(true);
        this.kardexService.modificarSaldoInicial(k.id, cambios).subscribe({
          next: () => {
            this.guardando.set(false);
            this.snackBar.open(
              `Apertura de ${k.codigo} actualizada${cambios.saldoInicial !== undefined ? ' y kardex recalculado' : ''}`,
              'Cerrar',
              { duration: 4000 },
            );
            this.cargar();
          },
          error: (err) => {
            this.guardando.set(false);
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo modificar el saldo de apertura',
              'Cerrar',
              { duration: 5000 },
            );
          },
        });
      });
  }

  reabrir(k: Kardex): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Reabrir kardex',
          message: `¿Confirmas reabrir el kardex ${k.codigo} (N°${k.numero})? Si el N°${k.numero + 1} no tiene movimientos, se elimina.`,
          confirmLabel: 'Reabrir',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'lock_open',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.guardando.set(true);
        this.kardexService.reabrir(k.id).subscribe({
          next: () => {
            this.guardando.set(false);
            this.movPageIndex = 0; // cambia el kardex abierto
            this.snackBar.open('Kardex reabierto', 'Cerrar', {
              duration: 3000,
            });
            this.cargar();
          },
          error: (err) => {
            this.guardando.set(false);
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo reabrir el kardex',
              'Cerrar',
              { duration: 5000 },
            );
          },
        });
      });
  }

  toggleActivo(k: Kardex): void {
    const activar = k.activo === false;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: activar ? 'Activar kardex' : 'Dar de baja el kardex',
          message: activar
            ? `¿Confirmas activar el kardex ${k.codigo}?`
            : `¿Confirmas dar de baja el kardex ${k.codigo}? Solo aplica porque todavía no tiene historial.`,
          confirmLabel: activar ? 'Activar' : 'Dar de baja',
          cancelLabel: 'Cancelar',
          tone: activar ? 'default' : 'danger',
          icon: activar ? 'check_circle_outline' : 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.guardando.set(true);
        this.kardexService.cambiarEstado(k.id, activar).subscribe({
          next: () => {
            this.guardando.set(false);
            this.snackBar.open(
              activar ? 'Kardex activado' : 'Kardex dado de baja',
              'Cerrar',
              { duration: 3000 },
            );
            this.cargar();
          },
          error: (err) => {
            this.guardando.set(false);
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo cambiar el estado',
              'Cerrar',
              { duration: 5000 },
            );
          },
        });
      });
  }

  // ---------- Movimientos del kardex abierto ----------

  nuevoMovimiento(): void {
    const ka = this.kardexAbierto();
    if (!ka) return;
    const data: MovimientoKardexFormDialogData = {
      idKardex: ka.id,
      tipoKardex: this.data.tipo,
      nombreDestinatario: this.data.nombreDestinatario,
      idPersonaPropietario:
        this.data.tipo === 'PERSONAL' || this.data.tipo === 'ASOCIADO'
          ? this.data.idPersona
          : undefined,
    };
    this.dialog
      .open(MovimientoKardexFormDialogComponent, {
        data,
        width: ANCHO_DIALOGO_PAGO,
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        // La línea nueva es la última: queda arriba en la página 1.
        this.movPageIndex = 0;
        this.cargar();
      });
  }

  editarMovimiento(m: MovimientoKardex): void {
    const data: MovimientoKardexFormDialogData = {
      idKardex: m.idKardex,
      tipoKardex: this.data.tipo,
      movimiento: m,
      nombreDestinatario: this.data.nombreDestinatario,
      idPersonaPropietario:
        this.data.tipo === 'PERSONAL' || this.data.tipo === 'ASOCIADO'
          ? this.data.idPersona
          : undefined,
    };
    this.dialog
      .open(MovimientoKardexFormDialogComponent, {
        data,
        width: ANCHO_DIALOGO_PAGO,
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((r) => {
        if (r) this.cargar();
      });
  }

  /** Línea cargada al kardex equivocado: se pasa a otro (o se saca del kardex). */
  cambiarKardexLinea(m: MovimientoKardex): void {
    this.dialog
      .open(CambiarKardexLineaDialogComponent, {
        data: { linea: m, codigoActual: this.kardexAbierto()?.codigo ?? 'este kardex' },
        width: '640px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.cargar();
      });
  }

  desactivarMovimiento(m: MovimientoKardex): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Desactivar movimiento',
          message: `¿Confirmas desactivar el movimiento "${m.detalle}"? Se recalcula el saldo del kardex sin él y también se da de baja su movimiento en la caja de flujo o en la libreta bancaria.`,
          confirmLabel: 'Desactivar',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.movimientoService.cambiarEstado(m.id, false).subscribe({
          next: () => {
            this.snackBar.open('Movimiento desactivado', 'Cerrar', {
              duration: 3000,
            });
            this.cargar();
          },
          error: (err) =>
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo desactivar el movimiento',
              'Cerrar',
              { duration: 4000 },
            ),
        });
      });
  }

  descargarExcel(k: Kardex, formato: FormatoReporte = 'EXCEL'): void {
    if (this.descargandoExcel()) return;
    this.descargandoExcel.set(true);
    this.kardexService.descargarExcel(k.id, formato).subscribe({
      next: (blob) => {
        this.descargandoExcel.set(false);
        // Mismo nombre con el que lo sirve el back: kardex-KA-001.xlsx / .pdf
        descargarBlob(
          blob,
          `kardex-${k.codigo ? k.codigo + '-' : ''}N${k.numero}.${extensionReporte(formato)}`,
        );
      },
      error: async (err) => {
        this.descargandoExcel.set(false);
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ?? 'No se pudo generar el reporte del kardex',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  num(v: string | number | null | undefined): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  /** Saldo sin signo: cuando le debemos al titular no se muestra en negativo. */
  abs(v: string | null | undefined): number {
    return Math.abs(this.num(v));
  }

  /** "R-0030" a partir de la referencia de la línea ("REC:R-0030"). */
  numeroRecibo(m: MovimientoKardex): string {
    return (m.facturaRecibo ?? '').replace(/^REC:/i, '') || 'Recibo';
  }

  /** Abre en otra pestaña el PDF del recibo que generó la línea. */
  verRecibo(m: MovimientoKardex): void {
    if (m.origen?.tipo !== 'RECIBO') return;
    this.reciboService.obtenerPdfDetallado(m.origen.id).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => window.URL.revokeObjectURL(url), 60000);
      },
      error: async (err) => {
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ?? 'No se pudo abrir el recibo. Búscalo en Recibos.',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  /** Lo que el titular nos debe (saldo positivo); 0 si no nos debe nada. */
  nosDebe(v: string | null | undefined): number {
    return Math.max(this.num(v), 0);
  }

  /** Lo que la empresa le debe al titular (saldo negativo); 0 si no le debemos. */
  leDebemos(v: string | null | undefined): number {
    return Math.max(-this.num(v), 0);
  }

  /** Aclara el sentido del saldo de apertura: positivo nos debe, negativo le debemos. */
  sentidoTexto(v: string | null | undefined): string {
    const n = this.num(v);
    return n > 0
      ? this.esLaboratorio
        ? ' · pagado'
        : this.esInversion
          ? ' · invertido'
          : ' · nos debe'
      : n < 0
        ? ' · le debemos'
        : '';
  }

  /** Importe en $us de una línea USD; 0 en líneas Bs (celda vacía). */
  usd(m: MovimientoKardex, v: string | null | undefined): number {
    return m.moneda === 'USD' ? this.num(v) : 0;
  }

  fechaFmt(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return d && m && a ? `${d}/${m}/${a}` : iso;
  }
}
