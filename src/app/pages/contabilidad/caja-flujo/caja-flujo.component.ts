// src/app/pages/contabilidad/caja-flujo/caja-flujo.component.ts
import { AnulacionPipe } from 'src/app/shared/pipes/anulacion.pipe';
import { ANCHO_DIALOGO_PAGO } from 'src/app/shared/utils/dialogo.util';
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import {
  Caja,
  MonedaCuenta,
  textoPlanCuentas,
} from '../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../configurations/services/parametricas.service';
import { APP_CONFIG } from 'src/app/config';
import {
  EditarPlanCuentasDialogComponent,
  EditarPlanCuentasDialogData,
} from '../components/editar-plan-cuentas-dialog/editar-plan-cuentas-dialog.component';
import {
  CajaFlujoResponse,
  DESTINO_ORIGEN_MOVIMIENTO,
  MovimientoCaja,
  PeriodoCaja,
  ReflejoBancoCaja,
  ReflejoDeudaCaja,
} from '../models/movimiento-caja.models';

/** Fila de la tabla: un movimiento de caja, un reflejo bancario o lo que una
 *  valorización dejó a pago de deuda (estos dos no mueven el saldo). */
type FilaCaja = MovimientoCaja & {
  reflejoBanco?: ReflejoBancoCaja;
  reflejoDeuda?: ReflejoDeudaCaja;
};
type Reflejo =
  | { tipo: 'BANCO'; b: ReflejoBancoCaja }
  | { tipo: 'DEUDA'; d: ReflejoDeudaCaja };
import { MovimientoCajaService } from '../services/movimiento-caja.service';
import {
  TraspasoFormDialogComponent,
  TraspasoFormDialogData,
} from '../traspasos/traspaso-form-dialog/traspaso-form-dialog.component';
import { TipoTraspaso } from '../models/traspaso.models';
import {
  MovimientoCajaFormDialogComponent,
  MovimientoCajaFormDialogData,
} from './movimiento-caja-form-dialog/movimiento-caja-form-dialog.component';
import {
  extensionReporte,
  FormatoReporte,
  mensajeErrorBlob,
} from '../../../shared/utils/descarga-archivo.util';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { PERMISO } from 'src/app/core/auth/models/permisos';

import { fechaPropuesta, fechaTrabajoIso } from 'src/app/services/hora-servidor.service';
import { textoKardexDestino } from 'src/app/shared/utils/kardex-destino.util';
import {
  filtrarPorBusqueda,
  kardexBuscable,
  montoBuscable,
  textoBuscable,
} from 'src/app/shared/utils/buscador.util';
const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

@Component({
  selector: 'app-caja-flujo',
  standalone: true,
  imports: [
    AnulacionPipe,
    CommonModule,
    FormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatTableModule,
    MatProgressSpinnerModule,
    MatDialogModule,
  ],
  templateUrl: './caja-flujo.component.html',
  styleUrl: './caja-flujo.component.scss',
})
export class CajaFlujoComponent implements OnInit {
  /** El Excel de los reportes es un permiso aparte (Roles y Permisos); el
   *  PDF lo descarga cualquiera que entre a la pantalla. */
  readonly puedeDescargarExcel = tienePermiso(
    PERMISO.DESCARGAR_EXCEL_CONTABILIDAD,
  );

  private readonly parametricasService = inject(ParametricasService);
  private readonly movimientoCajaService = inject(MovimientoCajaService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);

  // La columna de tipo de cambio solo existe en la caja en dólares.
  readonly columnas = computed(() => [
    'idRegistro',
    'fecha',
    'nroComprobante',
    'entregaFondosA',
    'concepto',
    'planCuentas',
    'ingreso',
    'egreso',
    'saldo',
    ...(this.monedaSel() === 'USD' ? ['tipoCambio'] : []),
    'acciones',
  ]);

  readonly cargando = signal(false);
  readonly cargandoCajas = signal(true);
  readonly descargandoExcel = signal(false);
  readonly descargandoExcelCompleto = signal(false);

  readonly cajasCargadas = signal<Caja[]>([]);
  readonly cajaSelId = signal<number | null>(null);
  readonly monedaSel = signal<MonedaCuenta>('BS');

  readonly periodos = signal<PeriodoCaja[]>([]);
  readonly gestionSel = signal<number | null>(null);
  readonly mesSel = signal<number | null>(null);

  readonly resp = signal<CajaFlujoResponse | null>(null);

  // ---------- Derivados ----------

  readonly cajas = computed(() =>
    this.cajasCargadas().filter((c) => c.activo !== false),
  );

  readonly cajaSel = computed(
    () => this.cajas().find((c) => c.id === this.cajaSelId()) ?? null,
  );

  readonly saldoInicialConfigurado = computed(() => {
    const c = this.cajaSel();
    if (!c) return false;
    return this.monedaSel() === 'BS'
      ? !!c.fechaSaldoInicialBs
      : !!c.fechaSaldoInicialUsd;
  });

  readonly gestiones = computed(() => {
    const set = new Set<number>();
    for (const p of this.periodos()) set.add(p.gestion);
    return [...set].sort((a, b) => b - a);
  });

  readonly mesesDeGestion = computed(() => {
    const g = this.gestionSel();
    return this.periodos()
      .filter((p) => p.tipo === 'MENSUAL' && p.gestion === g)
      .sort((a, b) => (a.mes ?? 0) - (b.mes ?? 0));
  });

  readonly periodoMesSel = computed(() => {
    const g = this.gestionSel();
    const m = this.mesSel();
    if (g == null || m == null) return null;
    return (
      this.periodos().find(
        (p) => p.tipo === 'MENSUAL' && p.gestion === g && p.mes === m,
      ) ?? null
    );
  });

  readonly periodoGestionSel = computed(() => {
    const g = this.gestionSel();
    if (g == null) return null;
    return (
      this.periodos().find((p) => p.tipo === 'GESTION' && p.gestion === g) ??
      null
    );
  });

  /** Últimos registrados primero: se invierte y, si hay folio, se ordena
   *  descendente (el saldo de cada fila sigue siendo el de su momento). En
   *  la caja principal se intercalan, por fecha, los movimientos bancarios
   *  como reflejo: sin ingreso/egreso de caja y con el saldo de caja que
   *  había en ese momento (el dinero no pasó por caja). */
  readonly movimientos = computed<FilaCaja[]>(() => {
    const resp = this.resp();
    const caja = [...(resp?.movimientos ?? [])].sort(
      (a, b) =>
        String(a.fecha).localeCompare(String(b.fecha)) ||
        (Number(a.folio) || 0) - (Number(b.folio) || 0),
    );
    const registro = (r?: string | null) => (r ? new Date(r).getTime() : 0);
    const datosDe = (r: Reflejo) => (r.tipo === 'BANCO' ? r.b : r.d);
    const reflejos: Reflejo[] = [
      ...(resp?.movimientosBanco ?? []).map((b) => ({ tipo: 'BANCO' as const, b })),
      ...(resp?.movimientosDeuda ?? []).map((d) => ({ tipo: 'DEUDA' as const, d })),
    ].sort(
      (x, y) =>
        String(datosDe(x).fecha).slice(0, 10).localeCompare(String(datosDe(y).fecha).slice(0, 10)) ||
        registro(datosDe(x).fechaRegistro) - registro(datosDe(y).fechaRegistro),
    );
    if (reflejos.length === 0) {
      return [...caja].sort((a, b) => (Number(b.folio) || 0) - (Number(a.folio) || 0));
    }

    // Recorrido correlativo: la caja conserva su orden (fecha, folio) y cada
    // reflejo entra antes del primer movimiento de caja registrado después
    // que él (misma fecha → por hora de registro), con el saldo de caja
    // vigente en ese momento.
    const periodo = this.periodos().find(
      (p) => p.tipo === 'MENSUAL' && p.gestion === this.gestionSel() && p.mes === this.mesSel(),
    );
    const posteriorA = (m: MovimientoCaja, r: Reflejo) => {
      const b = datosDe(r);
      const porFecha = String(m.fecha).slice(0, 10).localeCompare(String(b.fecha).slice(0, 10));
      return (
        porFecha > 0 ||
        (porFecha === 0 && registro(m.fechaRegistro) > registro(b.fechaRegistro))
      );
    };
    let saldo = Number(periodo?.saldoInicial ?? resp?.caja.saldoInicial ?? 0);
    const filas: FilaCaja[] = [];
    let i = 0;
    for (const r of reflejos) {
      while (i < caja.length && !posteriorA(caja[i], r)) {
        if (caja[i].activo !== false) saldo = Number(caja[i].saldo);
        filas.push(caja[i++]);
      }
      filas.push(r.tipo === 'BANCO' ? this.filaReflejo(r.b, saldo) : this.filaReflejoDeuda(r.d, saldo));
    }
    filas.push(...caja.slice(i));
    return filas.reverse();
  });

  /** Buscador universal sobre la lista ya cargada (recibo, comprobante,
   *  código de kardex, cheque, n° de transacción, persona, concepto, monto,
   *  fecha...). Varias palabras = todas deben aparecer. */
  readonly busqueda = signal('');

  readonly movimientosFiltrados = computed<FilaCaja[]>(() =>
    filtrarPorBusqueda(this.movimientos(), this.busqueda(), (m) => this.textoFila(m)),
  );

  /** Suma de lo filtrado (solo movimientos de caja activos: los reflejos de
   *  banco y deuda no mueven la caja). */
  readonly totalesFiltrados = computed(() => {
    let ingreso = 0, egreso = 0;
    for (const m of this.movimientosFiltrados()) {
      if (m.reflejoBanco || m.reflejoDeuda || m.activo === false) continue;
      ingreso += Number(m.ingreso) || 0;
      egreso += Number(m.egreso) || 0;
    }
    return { ingreso, egreso, neto: ingreso - egreso };
  });

  private textoFila(m: FilaCaja): string {
    const plan = (p: unknown) =>
      !p ? '' : typeof p === 'string' ? p : textoPlanCuentas(p as never);
    const b = m.reflejoBanco;
    const d = m.reflejoDeuda;
    const persona = m.persona as unknown as Record<string, unknown> | null | undefined;
    return textoBuscable([
      m.id, m.folio, m.fecha, this.fechaFmt(m.fecha),
      m.concepto, m.entregaFondosA, m.facturaRecibo, m.nroComprobante,
      kardexBuscable(m.kardexDestino), kardexBuscable(m.kardexReferencia),
      persona ? Object.values(persona).join(' ') : '',
      plan(m.planCuentas), plan(m.planCuentasMedio),
      m.origen?.etiqueta, montoBuscable(m.ingreso), montoBuscable(m.egreso),
      b ? `${b.cuenta} ${b.medio ?? ''} ${b.nroComprobante ?? ''} ${montoBuscable(b.ingresoBanco)} ${montoBuscable(b.egresoBanco)}` : '',
      d ? `${d.codigo ?? ''} ${d.facturaRecibo ?? ''} ${montoBuscable(d.monto)}` : '',
      m.usuarioUltimaModificacion,
    ]);
  }

  /** "KA-005 TOQA KASA": kardex al que fue dirigido ('' si ninguno). */
  kardexDestino(m: { entregaFondosA?: string | null; kardexDestino?: { codigo: string; titular: string }[] }): string {
    return textoKardexDestino(m.entregaFondosA, m.kardexDestino);
  }

  /** Sin kardex destino: el kardex de la persona, solo de referencia. */
  kardexReferencia(m: { entregaFondosA?: string | null; kardexDestino?: unknown[]; kardexReferencia?: { codigo: string; titular: string }[] }): string {
    if (m.kardexDestino?.length) return '';
    return textoKardexDestino(m.entregaFondosA, m.kardexReferencia);
  }

  /** Fila de la tabla para un movimiento bancario reflejado en la caja. */
  private filaReflejo(b: ReflejoBancoCaja, saldoCaja: number): FilaCaja {
    return {
      id: b.id,
      folio: null,
      fecha: b.fecha,
      concepto: b.concepto,
      entregaFondosA: b.entregaFondosA,
      kardexDestino: b.kardexDestino ?? [],
      kardexReferencia: b.kardexReferencia ?? [],
      facturaRecibo: b.facturaRecibo,
      nroComprobante: b.nroComprobante,
      planCuentas: b.planCuentas,
      idPlanCuentas: b.planCuentas?.id ?? null,
      planCuentasMedio: b.planCuentasMedio ?? null,
      idPlanCuentasMedio: b.planCuentasMedio?.id ?? null,
      idRecibo: b.idRecibo,
      idTraspaso: b.idTraspaso,
      ingreso: '0',
      egreso: '0',
      saldo: String(saldoCaja),
      reflejoBanco: b,
    } as unknown as FilaCaja;
  }

  /** Fila para lo que una valorización dejó a pago de deuda (sin importes). */
  private filaReflejoDeuda(d: ReflejoDeudaCaja, saldoCaja: number): FilaCaja {
    return {
      id: d.id,
      folio: null,
      fecha: d.fecha,
      concepto: d.concepto,
      entregaFondosA: d.entregaFondosA,
      kardexDestino: d.kardexDestino ?? [],
      facturaRecibo: d.facturaRecibo,
      nroComprobante: d.codigo,
      planCuentas: null,
      idPlanCuentas: null,
      planCuentasMedio: null,
      idPlanCuentasMedio: null,
      idRecibo: null,
      idTraspaso: null,
      ingreso: '0',
      egreso: '0',
      saldo: String(saldoCaja),
      reflejoDeuda: d,
    } as unknown as FilaCaja;
  }

  readonly mesesFaltantesGestion = computed(() => {
    const g = this.gestionSel();
    if (g == null) return [] as number[];
    const cerrados = new Set(
      this.periodos()
        .filter(
          (p) =>
            p.tipo === 'MENSUAL' && p.gestion === g && p.estado === 'CERRADO',
        )
        .map((p) => p.mes),
    );
    return Array.from({ length: 12 }, (_, i) => i + 1).filter(
      (m) => !cerrados.has(m),
    );
  });

  // ---------- Ciclo de vida ----------

  /** Enlace desde el buscador global: ?gestion=2026&mes=10&buscar=C-12. */
  private periodoPedido: { gestion: number; mes: number | null } | null = null;

  ngOnInit(): void {
    const q = this.ruta.snapshot.queryParamMap;
    const gestion = Number(q.get('gestion'));
    if (gestion) {
      this.periodoPedido = { gestion, mes: Number(q.get('mes')) || null };
    }
    if (q.get('buscar')) this.busqueda.set(q.get('buscar') ?? '');
    if (q.keys.length) {
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }

    this.cargandoCajas.set(true);
    this.parametricasService.obtenerCajas().subscribe({
      next: (cajas) => {
        this.cajasCargadas.set(cajas);
        this.cargandoCajas.set(false);
        const activas = cajas.filter((c) => c.activo !== false);
        if (activas.length && this.cajaSelId() == null) {
          this.onCajaChange(activas[0].id);
        }
      },
      error: () => {
        this.cargandoCajas.set(false);
        this.snackBar.open('No se pudieron cargar las cajas', 'Cerrar', {
          duration: 4000,
        });
      },
    });
  }

  onCajaChange(id: number): void {
    this.cajaSelId.set(id);
    this.reiniciarFiltros();
  }

  onMonedaChange(moneda: MonedaCuenta): void {
    this.monedaSel.set(moneda);
    this.reiniciarFiltros();
  }

  private reiniciarFiltros(): void {
    this.gestionSel.set(null);
    this.mesSel.set(null);
    this.periodos.set([]);
    this.resp.set(null);
    if (!this.saldoInicialConfigurado()) return;
    // La lista se pide una sola vez, ya con el mes elegido (antes se pedía
    // también la gestión entera mientras llegaban los períodos).
    this.cargarPeriodos(true);
  }

  private cargarPeriodos(autoSeleccionarGestion = false): void {
    const id = this.cajaSelId();
    if (id == null) return;
    this.movimientoCajaService.listarPeriodos(id, this.monedaSel()).subscribe({
      next: (periodos) => {
        this.periodos.set(periodos);
        if (autoSeleccionarGestion && !periodos.length) {
          this.cargarCajaFlujo();
        } else if (autoSeleccionarGestion && periodos.length) {
          const pedido = this.periodoPedido;
          this.periodoPedido = null;
          if (pedido && periodos.some((p) => p.gestion === pedido.gestion)) {
            this.gestionSel.set(pedido.gestion);
            this.mesSel.set(pedido.mes);
          } else {
            const nuevaGestion = Math.max(...periodos.map((p) => p.gestion));
            this.gestionSel.set(nuevaGestion);
            this.autoSeleccionarMes(periodos, nuevaGestion);
          }
          this.cargarCajaFlujo();
        }
      },
      error: () => {
        this.periodos.set([]);
        this.cargarCajaFlujo();
      },
    });
  }

  /** Al abrir la caja, deja seleccionado el mes actual si tiene período en la
   *  gestión; si no, el último mes disponible. */
  private autoSeleccionarMes(periodos: PeriodoCaja[], gestion: number): void {
    const meses = periodos
      .filter((p) => p.tipo === 'MENSUAL' && p.gestion === gestion)
      .map((p) => p.mes)
      .filter((m): m is number => m != null);
    if (!meses.length) {
      this.mesSel.set(null);
      return;
    }
    const hoy = fechaPropuesta();
    const mesActual = hoy.getMonth() + 1;
    this.mesSel.set(
      gestion === hoy.getFullYear() && meses.includes(mesActual)
        ? mesActual
        : Math.max(...meses),
    );
  }

  private consultaCaja = 0;

  private cargarCajaFlujo(): void {
    const id = this.cajaSelId();
    if (id == null || !this.saldoInicialConfigurado()) {
      this.resp.set(null);
      return;
    }
    this.cargando.set(true);
    // Al abrir se piden "todo" y el mes elegido casi a la vez: solo vale la
    // última consulta (si la anterior llega después, no pisa el mes).
    const consulta = ++this.consultaCaja;
    this.movimientoCajaService
      .listar({
        idCaja: id,
        moneda: this.monedaSel(),
        gestion: this.gestionSel() ?? undefined,
        mes: this.mesSel() ?? undefined,
      })
      .subscribe({
        next: (data) => {
          if (consulta !== this.consultaCaja) return;
          this.resp.set(data);
          this.cargando.set(false);
        },
        error: (err) => {
          if (consulta !== this.consultaCaja) return;
          this.cargando.set(false);
          this.resp.set(null);
          this.snackBar.open(
            err?.error?.message ?? 'No se pudo cargar la caja de flujo',
            'Cerrar',
            { duration: 4000 },
          );
        },
      });
  }

  private recargar(): void {
    this.cargarPeriodos();
    this.cargarCajaFlujo();
  }

  onGestionChange(g: number | null): void {
    this.gestionSel.set(g);
    this.mesSel.set(null);
    this.cargarCajaFlujo();
  }

  onMesChange(m: number | null): void {
    this.mesSel.set(m);
    this.cargarCajaFlujo();
  }

  // ---------- Movimientos ----------

  private get fechaSugerida(): string | undefined {
    // Migración: la fecha de trabajo elegida en la barra superior.
    const trabajo = fechaTrabajoIso();
    if (trabajo) return trabajo;
    const g = this.gestionSel();
    const m = this.mesSel();
    if (g != null && m != null) {
      return `${g}-${String(m).padStart(2, '0')}-01`;
    }
    return undefined;
  }

  nuevoMovimiento(): void {
    const id = this.cajaSelId();
    if (id == null) return;
    const data: MovimientoCajaFormDialogData = {
      idCaja: id,
      moneda: this.monedaSel(),
      fechaSugerida: this.fechaSugerida,
    };
    this.dialog
      .open(MovimientoCajaFormDialogComponent, {
        data,
        width: ANCHO_DIALOGO_PAGO,
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((r) => {
        if (r?.abrirTraspaso) {
          this.abrirTraspasoSugerido(r.abrirTraspaso);
          return;
        }
        if (r) this.recargar();
      });
  }

  /** El aviso del formulario sugirió registrarlo como traspaso (retiro del
   *  banco, depósito o compra de USD): se abre ese formulario con lo escrito. */
  private abrirTraspasoSugerido(p: { tipo: TipoTraspaso; prefill: TraspasoFormDialogData['prefill'] }): void {
    const data: TraspasoFormDialogData = { tipo: p.tipo, prefill: p.prefill };
    this.dialog
      .open(TraspasoFormDialogComponent, { data, width: ANCHO_DIALOGO_PAGO, maxWidth: '95vw', autoFocus: false })
      .afterClosed()
      .subscribe((r) => {
        if (r) this.recargar();
      });
  }

  editarMovimiento(m: MovimientoCaja): void {
    const id = this.cajaSelId();
    if (id == null) return;
    const data: MovimientoCajaFormDialogData = {
      idCaja: id,
      moneda: this.monedaSel(),
      movimiento: m,
    };
    this.dialog
      .open(MovimientoCajaFormDialogComponent, {
        data,
        width: ANCHO_DIALOGO_PAGO,
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((r) => {
        if (r) this.recargar();
      });
  }

  iconoOrigen(m: MovimientoCaja): string {
    return m.origen ? DESTINO_ORIGEN_MOVIMIENTO[m.origen.tipo].icono : '';
  }

  tooltipOrigen(m: MovimientoCaja): string {
    if (!m.origen) return '';
    const referencia = m.facturaRecibo ? ` ${m.facturaRecibo}` : '';
    const { pantalla } = DESTINO_ORIGEN_MOVIMIENTO[m.origen.tipo];
    if (m.origen.tipo === 'FONDO_RENDIR') {
      return `${m.origen.etiqueta}: clic para ver su rendición (gastos y devolución) aquí mismo.`;
    }
    return `${m.origen.etiqueta}${referencia}: se anula o corrige desde ${pantalla}. Clic para ir.`;
  }

  async irAOrigen(m: MovimientoCaja): Promise<void> {
    if (!m.origen) return;
    // Fondo a rendir: su rendición (gastos, devolución) se ve acá mismo.
    if (m.origen.tipo === 'FONDO_RENDIR') {
      const { FondoRendirDetalleDialogComponent } = await import(
        '../fondo-rendir/fondo-rendir-detalle-dialog/fondo-rendir-detalle-dialog.component'
      );
      this.dialog
        .open(FondoRendirDetalleDialogComponent, {
          data: { id: m.origen.id },
          width: '820px',
          maxWidth: '95vw',
          autoFocus: false,
        })
        .afterClosed()
        .subscribe((huboCambios: boolean) => {
          if (huboCambios) this.recargar();
        });
      return;
    }
    // Recibo: abre su detalle en la bandeja (?ver=<id>).
    const queryParams = m.origen.tipo === 'RECIBO' ? { ver: m.origen.id } : {};
    this.router.navigate([DESTINO_ORIGEN_MOVIMIENTO[m.origen.tipo].ruta], { queryParams });
  }

  desactivarMovimiento(m: MovimientoCaja): void {
    const avisoKardex = m.idMovimientoKardex
      ? ' También se dará de baja su línea en el kardex y se recalculará su saldo.'
      : '';
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Desactivar movimiento',
          message: `¿Confirmas desactivar el movimiento folio ${m.folio} — "${m.concepto}"? Dejará de sumar al saldo del mes.${avisoKardex}`,
          confirmLabel: 'Desactivar',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.movimientoCajaService.cambiarEstadoMovimiento(m.id, false).subscribe({
          next: () => {
            this.snackBar.open('Movimiento desactivado', 'Cerrar', {
              duration: 3000,
            });
            this.recargar();
          },
          error: (err) =>
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo desactivar',
              'Cerrar',
              { duration: 4000 },
            ),
        });
      });
  }

  movimientoEditable(m: MovimientoCaja): boolean {
    const estado =
      m.periodoCaja?.estado ??
      this.periodos().find((p) => String(p.id) === String(m.idPeriodoCaja))
        ?.estado;
    return estado !== 'CERRADO';
  }

  // ---------- Períodos ----------

  /** Caja de flujo del mes en Excel o, con `formato` PDF, en hoja carta apaisada. */
  descargarExcel(formato: FormatoReporte = 'EXCEL'): void {
    const id = this.cajaSelId();
    const gestion = this.gestionSel();
    const mes = this.mesSel();
    if (id == null || gestion == null || mes == null || this.descargandoExcel()) {
      return;
    }
    this.descargandoExcel.set(true);
    this.movimientoCajaService
      .descargarExcel(
        { idCaja: id, moneda: this.monedaSel(), gestion, mes },
        formato,
      )
      .subscribe({
        next: (blob) => {
          this.descargandoExcel.set(false);
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const mesStr = String(mes).padStart(2, '0');
          a.download = `caja-flujo-${id}-${this.monedaSel()}-${gestion}-${mesStr}.${extensionReporte(formato)}`;
          a.click();
          window.URL.revokeObjectURL(url);
        },
        error: async (err) => {
          this.descargandoExcel.set(false);
          this.snackBar.open(
            (await mensajeErrorBlob(err)) ?? 'No se pudo generar el reporte de la caja',
            'Cerrar',
            { duration: 5000 },
          );
        },
      });
  }

  descargarExcelCompleto(formato: FormatoReporte = 'EXCEL'): void {
    const id = this.cajaSelId();
    const gestion = this.gestionSel();
    const mes = this.mesSel();
    if (id == null || gestion == null || mes == null || this.descargandoExcelCompleto()) {
      return;
    }
    this.descargandoExcelCompleto.set(true);
    this.movimientoCajaService
      .descargarExcelCompleto({ idCaja: id, gestion, mes }, formato)
      .subscribe({
        next: (blob) => {
          this.descargandoExcelCompleto.set(false);
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const mesStr = String(mes).padStart(2, '0');
          a.download = `caja-flujo-completa-${gestion}-${mesStr}.${extensionReporte(formato)}`;
          a.click();
          window.URL.revokeObjectURL(url);
        },
        error: async (err) => {
          this.descargandoExcelCompleto.set(false);
          this.snackBar.open(
            (await mensajeErrorBlob(err)) ?? 'No se pudo generar el reporte completo de la caja',
            'Cerrar',
            { duration: 5000 },
          );
        },
      });
  }

  cerrarMes(): void {
    const p = this.periodoMesSel();
    const id = this.cajaSelId();
    if (!p || id == null || p.mes == null) return;
    this.confirmarYaccion(
      `¿Cerrar el período ${this.etiquetaMes(p.mes)} ${p.gestion} (${this.monedaSel()})? El saldo final quedará fijo.`,
      'Cerrar mes',
      'lock',
      () =>
        this.movimientoCajaService.cerrarPeriodo({
          idCaja: id,
          moneda: this.monedaSel(),
          gestion: p.gestion,
          mes: p.mes!,
        }),
      'Período cerrado',
    );
  }

  reabrirMes(): void {
    const p = this.periodoMesSel();
    const id = this.cajaSelId();
    if (!p || id == null || p.mes == null) return;
    this.confirmarYaccion(
      `¿Reabrir el período ${this.etiquetaMes(p.mes)} ${p.gestion} (${this.monedaSel()})?`,
      'Reabrir mes',
      'lock_open',
      () =>
        this.movimientoCajaService.reabrirPeriodo({
          idCaja: id,
          moneda: this.monedaSel(),
          gestion: p.gestion,
          mes: p.mes!,
        }),
      'Período reabierto',
    );
  }

  cerrarGestion(): void {
    const g = this.gestionSel();
    const id = this.cajaSelId();
    if (g == null || id == null) return;
    this.confirmarYaccion(
      `¿Cerrar la gestión ${g} (${this.monedaSel()})? Requiere los 12 meses cerrados.`,
      'Cerrar gestión',
      'lock',
      () =>
        this.movimientoCajaService.cerrarGestion({
          idCaja: id,
          moneda: this.monedaSel(),
          gestion: g,
        }),
      'Gestión cerrada',
    );
  }

  reabrirGestion(): void {
    const g = this.gestionSel();
    const id = this.cajaSelId();
    if (g == null || id == null) return;
    this.confirmarYaccion(
      `¿Reabrir la gestión ${g} (${this.monedaSel()})?`,
      'Reabrir gestión',
      'lock_open',
      () =>
        this.movimientoCajaService.reabrirGestion({
          idCaja: id,
          moneda: this.monedaSel(),
          gestion: g,
        }),
      'Gestión reabierta',
    );
  }

  private confirmarYaccion(
    message: string,
    title: string,
    icon: string,
    accion: () => Observable<unknown>,
    okMsg: string,
  ): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title,
          message,
          confirmLabel: title,
          cancelLabel: 'Cancelar',
          tone: 'default',
          icon,
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        accion().subscribe({
          next: () => {
            this.snackBar.open(okMsg, 'Cerrar', { duration: 3000 });
            this.recargar();
          },
          error: (err) =>
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo completar la operación',
              'Cerrar',
              { duration: 5000 },
            ),
        });
      });
  }

  // ---------- Helpers de vista ----------

  etiquetaMes(m: number | null | undefined): string {
    return m == null ? '—' : (MESES[m - 1] ?? String(m));
  }

  etiquetaCaja(c: Caja): string {
    return c.nombre;
  }

  fechaFmt(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return d && m && a ? `${d}/${m}/${a}` : iso;
  }

  num(v: string | null | undefined): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  /** El plan de cuentas puede venir como objeto del catálogo (movimiento de
   *  recibo) o como texto libre (carga manual). */
  /** Migración: botón para corregir cuenta del medio y contrapartida. */
  readonly editarPlanCuentas = APP_CONFIG.migracion.editarPlanCuentasMovimiento;

  /** Cuenta del medio (caja o banco) para mostrar bajo la contrapartida. */
  medioLabel(m: MovimientoCaja): string {
    return m.planCuentasMedio ? textoPlanCuentas(m.planCuentasMedio) : '';
  }

  /** Caja: edita su fila; reflejo bancario: la fila de la libreta. */
  editarCuentasContables(m: FilaCaja): void {
    const data: EditarPlanCuentasDialogData = {
      origen: m.reflejoBanco ? 'BANCO' : 'CAJA',
      id: String(m.id),
      descripcion: (m.folio ? 'Folio ' + m.folio + ' — ' : '') + m.concepto,
      idPlanCuentas: m.idPlanCuentas ?? (typeof m.planCuentas === 'object' ? m.planCuentas?.id : null) ?? null,
      idPlanCuentasMedio: m.idPlanCuentasMedio ?? m.planCuentasMedio?.id ?? null,
    };
    this.dialog
      .open(EditarPlanCuentasDialogComponent, { data, autoFocus: false, maxWidth: '95vw' })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.recargar();
      });
  }

  planCuentasLabel(m: MovimientoCaja): string {
    const d = m.planCuentas;
    if (!d) return '—';
    return typeof d === 'string' ? d : textoPlanCuentas(d) || '—';
  }
}
