import { AnulacionPipe } from 'src/app/shared/pipes/anulacion.pipe';
import { CommonModule } from '@angular/common';
import { ANCHO_DIALOGO_PAGO } from 'src/app/shared/utils/dialogo.util';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import {
  ChequerasDialogComponent,
  ChequerasDialogData,
} from '../cheques/chequeras-dialog/chequeras-dialog.component';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import {
  MonedaCuentaBancaria,
  etiquetaMonedaCuenta,
} from '../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../configurations/services/parametricas.service';
import { textoPlanCuentas } from '../../configurations/parametricas/models/parametricas.models';
import { APP_CONFIG } from 'src/app/config';
import {
  EditarPlanCuentasDialogComponent,
  EditarPlanCuentasDialogData,
} from '../components/editar-plan-cuentas-dialog/editar-plan-cuentas-dialog.component';
import {
  LibretaBancoResponse,
  MovimientoBanco,
  PeriodoBanco,
} from '../models/libreta-banco.models';
import { LibretaBancoService } from '../services/libreta-banco.service';
import {
  CambiarFechaPagoDialogComponent,
  CambiarFechaPagoDialogData,
} from '../components/cambiar-fecha-pago-dialog/cambiar-fecha-pago-dialog.component';
import {
  descargarBlob,
  extensionReporte,
  FormatoReporte,
  mensajeErrorBlob,
} from '../../../shared/utils/descarga-archivo.util';
import {
  MovimientoBancoDetalleDialogComponent,
  MovimientoBancoDetalleDialogData,
} from './movimiento-banco-detalle-dialog/movimiento-banco-detalle-dialog.component';
import {
  MovimientoFormDialogComponent,
  MovimientoFormDialogData,
} from './movimiento-form-dialog/movimiento-form-dialog.component';
import {
  CambiarCuentaDialogComponent,
  CambiarCuentaDialogData,
  CuentaDestinoOpcion,
} from './cambiar-cuenta-dialog/cambiar-cuenta-dialog.component';
import {
  SaldoInicialDialogComponent,
  SaldoInicialDialogData,
} from './saldo-inicial-dialog/saldo-inicial-dialog.component';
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
import { MatInputModule } from '@angular/material/input';
interface CuentaOpcion {
  idCuenta: number;
  numeroCuenta: string;
  moneda: MonedaCuentaBancaria;
  saldoInicial: string | null;
  fechaSaldoInicial: string | null;
  idEntidad: number;
  nombreEntidad: string;
  siglaEntidad: string;
  activo: boolean;
  manejaCheques: boolean;
}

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
  selector: 'app-libreta-bancaria',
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
  templateUrl: './libreta-bancaria.component.html',
  styleUrl: './libreta-bancaria.component.scss',
})
export class LibretaBancariaComponent implements OnInit {
  /** "KA-005 TOQA KASA": kardex al que fue dirigido ('' si ninguno). */
  kardexDestino(m: { nombresApellidos?: string | null; kardexDestino?: { codigo: string; titular: string }[] }): string {
    return textoKardexDestino(m.nombresApellidos, m.kardexDestino);
  }

  /** Sin kardex destino: el kardex de la persona, solo de referencia. */
  kardexReferencia(m: { nombresApellidos?: string | null; kardexDestino?: unknown[]; kardexReferencia?: { codigo: string; titular: string }[] }): string {
    if (m.kardexDestino?.length) return '';
    return textoKardexDestino(m.nombresApellidos, m.kardexReferencia);
  }

  /** El Excel de los reportes es un permiso aparte (Roles y Permisos); el
   *  PDF lo descarga cualquiera que entre a la pantalla. */
  readonly puedeDescargarExcel = tienePermiso(
    PERMISO.DESCARGAR_EXCEL_CONTABILIDAD,
  );

  private readonly parametricasService = inject(ParametricasService);
  private readonly libretaService = inject(LibretaBancoService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly columnas = [
    'idRegistro',
    'fecha',
    'tipoTransaccion',
    'nroTransaccion',
    'nombresApellidos',
    'concepto',
    'planCuentas',
    'debe',
    'haber',
    'saldo',
    'usuarioRegistro',
    'acciones',
  ];

  private readonly ruta = inject(ActivatedRoute);
  private readonly enrutadorLb = inject(Router);

  readonly cargandoCuentas = signal(true);
  readonly cargando = signal(false);

  readonly cuentas = signal<CuentaOpcion[]>([]);
  readonly cuentaSelId = signal<number | null>(null);

  readonly periodos = signal<PeriodoBanco[]>([]);
  readonly gestionSel = signal<number | null>(null);
  readonly mesSel = signal<number | null>(null);

  readonly resp = signal<LibretaBancoResponse | null>(null);

  // ---------- Derivados ----------

  readonly cuentaSel = computed(
    () =>
      this.cuentas().find((c) => c.idCuenta === this.cuentaSelId()) ?? null,
  );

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

  /** Último generado primero: se invierte y se ordena por folio descendente
   *  (el saldo de cada fila sigue siendo el de su momento). */
  readonly movimientos = computed(() => {
    const lista = [...(this.resp()?.movimientos ?? [])].reverse();
    lista.sort((a, b) => (Number(b.folio) || 0) - (Number(a.folio) || 0));
    return lista;
  });

  /** Suma de lo filtrado: DEBE (sale del banco) y HABER (entra). */
  readonly totalesFiltrados = computed(() => {
    let debe = 0, haber = 0;
    for (const m of this.movimientosFiltrados()) {
      if (m.activo === false) continue;
      debe += Number(m.debe) || 0;
      haber += Number(m.haber) || 0;
    }
    return { debe, haber };
  });

  /** Buscador universal sobre la lista ya cargada (recibo, N° de
   *  transacción, cheque, código de kardex, persona, concepto, monto,
   *  fecha...). Varias palabras = todas deben aparecer. */
  readonly busqueda = signal('');

  readonly movimientosFiltrados = computed(() =>
    filtrarPorBusqueda(this.movimientos(), this.busqueda(), (m) => {
      const persona = m.persona
        ? `${m.persona.nombres} ${m.persona.apellidoPaterno} ${m.persona.apellidoMaterno ?? ''} ${m.persona.numeroDocumento ?? ''}`
        : '';
      return textoBuscable([
        m.id, m.folio, m.fecha, this.fechaFmt(m.fecha),
        m.nroTransaccion, m.tipoTransaccion, m.facturaRecibo,
        m.concepto, m.nombresApellidos, persona,
        kardexBuscable(m.kardexDestino), kardexBuscable(m.kardexReferencia),
        m.actorProductivoMinero?.nombre, m.cliente?.nombre,
        m.laboratorio?.nombre, m.inversion?.nombre,
        m.planCuentas ? textoPlanCuentas(m.planCuentas as never) : '',
        m.planCuentasMedio ? textoPlanCuentas(m.planCuentasMedio as never) : '',
        m.origen?.etiqueta, montoBuscable(m.debe), montoBuscable(m.haber),
        m.usuarioRegistro, m.usuarioUltimaModificacion,
      ]);
    }),
  );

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

  /** Enlace desde el buscador global: ?cuenta=2&gestion=2026&mes=10&buscar=... */
  private pedido: { cuenta: number | null; gestion: number; mes: number | null } | null = null;

  ngOnInit(): void {
    const q = this.ruta.snapshot.queryParamMap;
    const gestion = Number(q.get('gestion'));
    if (gestion) {
      this.pedido = { cuenta: Number(q.get('cuenta')) || null, gestion, mes: Number(q.get('mes')) || null };
    }
    if (q.get('buscar')) this.busqueda.set(q.get('buscar') ?? '');
    if (q.keys.length) {
      this.enrutadorLb.navigate([], { queryParams: {}, replaceUrl: true });
    }
    this.cargarCuentas();
  }

  private cargarCuentas(): void {
    this.cargandoCuentas.set(true);
    this.parametricasService.obtenerEntidadesFinancieras().subscribe({
      next: (entidades) => {
        const opciones: CuentaOpcion[] = [];
        for (const e of entidades) {
          for (const c of e.cuentas ?? []) {
            opciones.push({
              idCuenta: c.id,
              numeroCuenta: c.numeroCuenta,
              moneda: c.moneda,
              saldoInicial: c.saldoInicial ?? null,
              fechaSaldoInicial: c.fechaSaldoInicial ?? null,
              idEntidad: e.id,
              nombreEntidad: e.nombre,
              siglaEntidad: e.sigla,
              activo: c.activo !== false,
              manejaCheques: !!c.manejaCheques,
            });
          }
        }
        opciones.sort((a, b) => a.nombreEntidad.localeCompare(b.nombreEntidad));
        this.cuentas.set(opciones);
        this.cargandoCuentas.set(false);
        if (opciones.length && this.cuentaSelId() == null) {
          // Por defecto: Banco Unión ("BANCO UNIÓN S.A."); si no está, la
          // primera de la lista. Se ignoran acentos en el match.
          const norm = (s: string) =>
            s
              .toUpperCase()
              .replace(/[ÁÀÄÂ]/g, 'A')
              .replace(/[ÉÈËÊ]/g, 'E')
              .replace(/[ÍÌÏÎ]/g, 'I')
              .replace(/[ÓÒÖÔ]/g, 'O')
              .replace(/[ÚÙÜÛ]/g, 'U');
          const porDefecto =
            opciones.find((c) => c.idCuenta === this.pedido?.cuenta) ??
            opciones.find((c) => norm(c.nombreEntidad).includes('UNION')) ??
            opciones[0];
          this.onCuentaChange(porDefecto.idCuenta);
        }
      },
      error: () => {
        this.cargandoCuentas.set(false);
        this.snackBar.open(
          'No se pudieron cargar las cuentas bancarias',
          'Cerrar',
          { duration: 4000 },
        );
      },
    });
  }

  onCuentaChange(id: number): void {
    this.cuentaSelId.set(id);
    this.gestionSel.set(null);
    this.mesSel.set(null);
    this.periodos.set([]);
    this.resp.set(null);
    // La libreta se pide una sola vez, ya con el mes elegido.
    this.cargarPeriodos(true);
  }

  private cargarPeriodos(autoSeleccionarGestion = false): void {
    const id = this.cuentaSelId();
    if (id == null) return;
    this.libretaService.listarPeriodos(id).subscribe({
      next: (periodos) => {
        this.periodos.set(periodos);
        if (autoSeleccionarGestion && !periodos.length) {
          this.cargarLibreta();
        } else if (autoSeleccionarGestion && periodos.length) {
          const pedido = this.pedido;
          this.pedido = null;
          if (pedido && periodos.some((p) => p.gestion === pedido.gestion)) {
            this.gestionSel.set(pedido.gestion);
            this.mesSel.set(pedido.mes);
          } else {
            const nuevaGestion = Math.max(...periodos.map((p) => p.gestion));
            this.gestionSel.set(nuevaGestion);
            this.autoSeleccionarMes(periodos, nuevaGestion);
          }
          this.cargarLibreta();
        }
      },
      error: () => {
        this.periodos.set([]);
        this.cargarLibreta();
      },
    });
  }

  /** Al abrir la cuenta, deja seleccionado el mes actual si tiene período en
   *  la gestión; si no, el último mes disponible. */
  private autoSeleccionarMes(periodos: PeriodoBanco[], gestion: number): void {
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

  private consultaLibreta = 0;

  private cargarLibreta(): void {
    const id = this.cuentaSelId();
    if (id == null) {
      this.resp.set(null);
      return;
    }
    this.cargando.set(true);
    // Solo vale la última consulta: una anterior que llega tarde no pisa el mes.
    const consulta = ++this.consultaLibreta;
    this.libretaService
      .listar(id, this.gestionSel(), this.mesSel())
      .subscribe({
        next: (data) => {
          if (consulta !== this.consultaLibreta) return;
          this.resp.set(data);
          this.cargando.set(false);
        },
        error: (err) => {
          if (consulta !== this.consultaLibreta) return;
          this.cargando.set(false);
          this.resp.set(null);
          this.snackBar.open(
            err?.error?.message ?? 'No se pudo cargar la libreta',
            'Cerrar',
            { duration: 4000 },
          );
        },
      });
  }

  /** Migración: botón para corregir cuenta del medio y contrapartida. */
  readonly editarPlanCuentas = APP_CONFIG.migracion.editarPlanCuentasMovimiento;

  cuentaTexto(c: { codigo: string; nombre: string } | null | undefined): string {
    return c ? textoPlanCuentas(c) : '';
  }

  editarCuentasContables(m: MovimientoBanco): void {
    const data: EditarPlanCuentasDialogData = {
      origen: 'BANCO',
      id: String(m.id),
      descripcion: 'Folio ' + m.folio + ' — ' + m.concepto,
      idPlanCuentas: m.idPlanCuentas ?? m.planCuentas?.id ?? null,
      idPlanCuentasMedio: m.idPlanCuentasMedio ?? m.planCuentasMedio?.id ?? null,
    };
    this.dialog
      .open(EditarPlanCuentasDialogComponent, { data, autoFocus: false, maxWidth: '95vw' })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.recargar();
      });
  }

  private recargar(): void {
    this.cargarPeriodos();
    this.cargarLibreta();
    // Refresca el saldo inicial de la cuenta en el selector.
    this.refrescarCuentaSel();
  }

  /** Talonarios y cheques de la cuenta elegida (si maneja chequera). */
  abrirChequeras(): void {
    const cuenta = this.cuentaSel();
    if (!cuenta) return;
    this.dialog.open<ChequerasDialogComponent, ChequerasDialogData>(
      ChequerasDialogComponent,
      {
        maxWidth: '96vw',
        data: {
          idCuentaBancaria: cuenta.idCuenta,
          etiqueta: this.etiquetaCuenta(cuenta),
        },
      },
    );
  }

  private refrescarCuentaSel(): void {
    this.parametricasService.obtenerEntidadesFinancieras().subscribe({
      next: (entidades) => {
        const actual = this.cuentas();
        const map = new Map<number, { saldoInicial: string | null; fechaSaldoInicial: string | null }>();
        for (const e of entidades)
          for (const c of e.cuentas ?? [])
            map.set(c.id, {
              saldoInicial: c.saldoInicial ?? null,
              fechaSaldoInicial: c.fechaSaldoInicial ?? null,
            });
        this.cuentas.set(
          actual.map((c) => ({ ...c, ...(map.get(c.idCuenta) ?? {}) })),
        );
      },
      error: () => {},
    });
  }

  onGestionChange(g: number | null): void {
    this.gestionSel.set(g);
    this.mesSel.set(null);
    this.cargarLibreta();
  }

  onMesChange(m: number | null): void {
    this.mesSel.set(m);
    this.cargarLibreta();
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
    const id = this.cuentaSelId();
    if (id == null) return;
    const data: MovimientoFormDialogData = {
      idCuentaBancaria: id,
      moneda: this.cuentaSel()?.moneda,
      fechaSugerida: this.fechaSugerida,
    };
    this.dialog
      .open(MovimientoFormDialogComponent, {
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

  // ---------- Excel ----------

  readonly descargandoExcel = signal(false);

  /** Excel de la libreta con el filtro actual: el mes elegido (o la gestión,
   *  o toda la historia de la cuenta si no hay filtro). */
  descargarExcel(formato: FormatoReporte = 'EXCEL'): void {
    const id = this.cuentaSelId();
    if (id == null || this.descargandoExcel()) return;
    const gestion = this.gestionSel();
    const mes = gestion != null ? this.mesSel() : null;

    this.descargandoExcel.set(true);
    this.libretaService.descargarExcel(id, gestion, mes, formato).subscribe({
      next: (blob) => {
        this.descargandoExcel.set(false);
        const sufijo = [
          gestion,
          mes != null ? String(mes).padStart(2, '0') : null,
        ]
          .filter((v) => v != null)
          .join('-');
        descargarBlob(
          blob,
          `libreta-banco-${id}${sufijo ? `-${sufijo}` : ''}.${extensionReporte(formato)}`,
        );
      },
      error: async (err) => {
        this.descargandoExcel.set(false);
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ??
            'No se pudo generar el reporte de la libreta bancaria',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  /** El visor pide el movimiento completo por id; la bandeja trae solo lo
   *  que muestra la tabla. */
  verDetalle(m: MovimientoBanco): void {
    const data: MovimientoBancoDetalleDialogData = { id: m.id };
    this.dialog.open(MovimientoBancoDetalleDialogComponent, {
      data,
      width: '760px',
      maxWidth: '95vw',
      autoFocus: false,
    });
  }

  /** Generado por un pago de valorización: se mueve el pago entero de fecha
   *  (libreta/caja y kardex) y se recalculan los saldos. */
  cambiarFechaPago(m: MovimientoBanco): void {
    if (!m.origen) return;
    this.dialog
      .open(CambiarFechaPagoDialogComponent, {
        data: {
          idPago: m.origen.id,
          codigo: m.concepto?.replace(/^VALORIZACIÓN\s+/i, '') ?? null,
          fecha: m.fecha,
        } as CambiarFechaPagoDialogData,
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((pago) => {
        if (pago) this.recargar();
      });
  }

  editarMovimiento(m: MovimientoBanco): void {
    const id = this.cuentaSelId();
    if (id == null) return;
    const data: MovimientoFormDialogData = {
      idCuentaBancaria: id,
      moneda: this.cuentaSel()?.moneda,
      movimiento: m,
    };
    this.dialog
      .open(MovimientoFormDialogComponent, {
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

  /** Corrige un movimiento cargado en la cuenta equivocada: lo pasa a otra
   *  cuenta de la misma moneda, aperturada hasta la fecha del movimiento. */
  cambiarCuenta(m: MovimientoBanco): void {
    const actual = this.cuentaSel();
    if (!actual) return;
    const fecha = String(m.fecha ?? '').slice(0, 10);
    const cuentas: CuentaDestinoOpcion[] = this.cuentas()
      .filter((c) => c.idCuenta !== actual.idCuenta && c.activo && c.moneda === actual.moneda)
      .map((c) => {
        const apertura = c.fechaSaldoInicial?.slice(0, 10) ?? null;
        let bloqueo: string | null = null;
        if (!apertura) bloqueo = 'sin aperturar';
        else if (fecha < apertura) bloqueo = `aperturada el ${this.fechaFmt(apertura)}`;
        return { idCuenta: c.idCuenta, etiqueta: this.etiquetaCuenta(c), bloqueo };
      });
    if (!cuentas.length) {
      this.snackBar.open(
        `No hay otra cuenta activa en ${etiquetaMonedaCuenta(actual.moneda)} a la que pasar el movimiento.`,
        'Cerrar',
        { duration: 4000 },
      );
      return;
    }
    const data: CambiarCuentaDialogData = {
      movimiento: m,
      cuentaActual: this.etiquetaCuenta(actual),
      cuentas,
    };
    this.dialog
      .open(CambiarCuentaDialogComponent, {
        data,
        width: '560px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.recargar();
      });
  }

  desactivarMovimiento(m: MovimientoBanco): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Desactivar movimiento',
          message: `¿Confirmas desactivar el movimiento folio ${m.folio} — "${m.concepto}"? Dejará de sumar al saldo del mes.`,
          confirmLabel: 'Desactivar',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.libretaService.cambiarEstadoMovimiento(m.id, false).subscribe({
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

  movimientoEditable(m: MovimientoBanco): boolean {
    const estado =
      m.periodoBanco?.estado ??
      this.periodos().find((p) => String(p.id) === String(m.idPeriodoBanco))
        ?.estado;
    return estado !== 'CERRADO';
  }

  // ---------- Períodos ----------

  cerrarMes(): void {
    const p = this.periodoMesSel();
    const id = this.cuentaSelId();
    if (!p || id == null || p.mes == null) return;
    this.confirmarYaccion(
      `¿Cerrar el período ${this.etiquetaMes(p.mes)} ${p.gestion}? El saldo final quedará fijo.`,
      'Cerrar mes',
      'lock',
      () =>
        this.libretaService.cerrarMes({
          idCuentaBancaria: id,
          gestion: p.gestion,
          mes: p.mes!,
        }),
      'Período cerrado',
    );
  }

  reabrirMes(): void {
    const p = this.periodoMesSel();
    const id = this.cuentaSelId();
    if (!p || id == null || p.mes == null) return;
    this.confirmarYaccion(
      `¿Reabrir el período ${this.etiquetaMes(p.mes)} ${p.gestion}?`,
      'Reabrir mes',
      'lock_open',
      () =>
        this.libretaService.reabrirMes({
          idCuentaBancaria: id,
          gestion: p.gestion,
          mes: p.mes!,
        }),
      'Período reabierto',
    );
  }

  cerrarGestion(): void {
    const g = this.gestionSel();
    const id = this.cuentaSelId();
    if (g == null || id == null) return;
    this.confirmarYaccion(
      `¿Cerrar la gestión ${g}? Requiere los 12 meses cerrados.`,
      'Cerrar gestión',
      'lock',
      () => this.libretaService.cerrarGestion({ idCuentaBancaria: id, gestion: g }),
      'Gestión cerrada',
    );
  }

  reabrirGestion(): void {
    const g = this.gestionSel();
    const id = this.cuentaSelId();
    if (g == null || id == null) return;
    this.confirmarYaccion(
      `¿Reabrir la gestión ${g}?`,
      'Reabrir gestión',
      'lock_open',
      () =>
        this.libretaService.reabrirGestion({ idCuentaBancaria: id, gestion: g }),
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

  // ---------- Saldo inicial ----------

  abrirSaldoInicial(): void {
    const c = this.cuentaSel();
    if (!c) return;
    const data: SaldoInicialDialogData = {
      idEntidad: c.idEntidad,
      nombreEntidad: c.nombreEntidad,
      siglaEntidad: c.siglaEntidad,
      idCuenta: c.idCuenta,
      numeroCuenta: c.numeroCuenta,
      moneda: c.moneda,
      saldoInicialActual: c.saldoInicial,
      fechaSaldoInicialActual: c.fechaSaldoInicial,
    };
    this.dialog
      .open(SaldoInicialDialogComponent, {
        data,
        width: '460px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((r) => {
        if (r) this.recargar();
      });
  }

  // ---------- Helpers de vista ----------

  etiquetaMes(m: number | null | undefined): string {
    return m == null ? '—' : (MESES[m - 1] ?? String(m));
  }

  etiquetaCuenta(c: CuentaOpcion): string {
    return `${c.nombreEntidad} · ${c.numeroCuenta} (${etiquetaMonedaCuenta(c.moneda)})`;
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

  get saldoInicialConfigurado(): boolean {
    return !!this.cuentaSel()?.fechaSaldoInicial;
  }

  get etiquetaMonedaSel(): string {
    return etiquetaMonedaCuenta(this.cuentaSel()?.moneda ?? 'BS');
  }
}
