// src/app/pages/contabilidad/fondo-rendir/fondo-rendir-detalle-dialog/fondo-rendir-detalle-dialog.component.ts
import { AnulacionPipe } from 'src/app/shared/pipes/anulacion.pipe';
import { ANCHO_DIALOGO_PAGO } from 'src/app/shared/utils/dialogo.util';
import { CommonModule } from '@angular/common';
import { Component, OnInit, ViewChild, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import {
  DetalleFondoRendir,
  EstadoFondoRendir,
  FondoRendirCuentas,
} from '../../models/fondo-rendir.models';
import { FondoRendirService } from '../../services/fondo-rendir.service';
import { FondoRendirComprobanteBarraComponent } from '../fondo-rendir-comprobante-barra/fondo-rendir-comprobante-barra.component';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  FondoRendirExcelDialogComponent,
  FondoRendirExcelDialogData,
} from '../fondo-rendir-excel-dialog/fondo-rendir-excel-dialog.component';
import {
  FondoRendirReposicionDialogComponent,
  FondoRendirReposicionDialogData,
} from '../fondo-rendir-reposicion-dialog/fondo-rendir-reposicion-dialog.component';
import {
  FondoRendirDevolucionDialogComponent,
  FondoRendirDevolucionDialogData,
} from '../fondo-rendir-devolucion-dialog/fondo-rendir-devolucion-dialog.component';
import { ReciboService } from '../../services/recibo.service';
import {
  FormatoReporte,
  mensajeErrorBlob,
} from '../../../../shared/utils/descarga-archivo.util';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import { PlanCuentaPipe } from '../../../../shared/pipes/plan-cuenta.pipe';

export interface FondoRendirDetalleDialogData {
  id: string | number;
}

@Component({
  selector: 'app-fondo-rendir-detalle-dialog',
  standalone: true,
  imports: [
    AnulacionPipe,
    FondoRendirComprobanteBarraComponent,
    PlanCuentaPipe,
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './fondo-rendir-detalle-dialog.component.html',
  styleUrl: './fondo-rendir-detalle-dialog.component.scss',
})
export class FondoRendirDetalleDialogComponent implements OnInit {
  /** El Excel de los reportes es un permiso aparte (Roles y Permisos); el
   *  PDF lo descarga cualquiera que entre a la pantalla. */
  readonly puedeDescargarExcel = tienePermiso(
    PERMISO.DESCARGAR_EXCEL_CONTABILIDAD,
  );

  private readonly dialogRef = inject(
    MatDialogRef<FondoRendirDetalleDialogComponent>,
  );
  readonly data = inject<FondoRendirDetalleDialogData>(MAT_DIALOG_DATA);
  private readonly fondoRendirService = inject(FondoRendirService);
  private readonly reciboService = inject(ReciboService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly columnas = [
    'fecha',
    'concepto',
    'nroComprobante',
    'planCuentas',
    'monto',
    'acciones',
  ];

  readonly cargando = signal(true);
  readonly fondo = signal<FondoRendirCuentas | null>(null);
  /** Se marca en true en cuanto se hace algún cambio, para avisarle a la
   *  lista que debe recargar al cerrar este diálogo. */
  private huboCambios = false;

  ngOnInit(): void {
    this.cargar();
  }

  private cargar(): void {
    this.cargando.set(true);
    this.fondoRendirService.obtener(this.data.id).subscribe({
      next: (fondo) => {
        this.fondo.set(fondo);
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo cargar el fondo',
          'Cerrar',
          { duration: 4000 },
        );
      },
    });
  }

  cerrar(): void {
    this.dialogRef.close(this.huboCambios);
  }

  // ---------- Comprobantes ----------

  /** En el orden de la hoja física: por fecha y, dentro del día, como se cargaron. */
  readonly detalles = () =>
    [...(this.fondo()?.detalles ?? [])].sort(
      (a, b) =>
        String(a.fecha).localeCompare(String(b.fecha)) || Number(a.id) - Number(b.id),
    );

  /** Suma de las líneas activas (lo que se muestra al pie de la tabla). */
  totalLineas(): number {
    return this.detalles()
      .filter((d) => d.activo !== false)
      .reduce((s, d) => s + this.num(d.monto), 0);
  }

  @ViewChild(FondoRendirComprobanteBarraComponent)
  private barra?: FondoRendirComprobanteBarraComponent;

  /** La barra guardó una línea: el fondo viene con los totales al día. */
  alGuardarComprobante(fondo: FondoRendirCuentas): void {
    this.fondo.set(fondo);
    this.huboCambios = true;
  }

  /** Se puede corregir la entrega (monto, concepto, fecha, destinatario)
   *  mientras siga PENDIENTE y sin comprobantes activos. Si se entregó con
   *  recibo, el back corrige también el recibo y su salida de caja/banco. */
  get puedeEditarEntrega(): boolean {
    const f = this.fondo();
    return (
      !!f &&
      f.estado === 'PENDIENTE' &&
      !(f.detalles ?? []).some((d) => d.activo !== false)
    );
  }

  async editarEntrega(): Promise<void> {
    const f = this.fondo();
    if (!f) return;
    const { FondoRendirFormDialogComponent } = await import(
      '../fondo-rendir-form-dialog/fondo-rendir-form-dialog.component'
    );
    this.dialog
      .open(FondoRendirFormDialogComponent, {
        data: { fondo: f },
        width: ANCHO_DIALOGO_PAGO,
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        this.huboCambios = true;
        this.cargar();
      });
  }

  /** Trae la línea a la barra de carga para corregirla. */
  editarComprobante(d: DetalleFondoRendir): void {
    this.barra?.editar(d);
  }

  /** "6" de la hoja física; sin N° de hoja, el N° del fondo. */
  numeroHoja(f: FondoRendirCuentas | null | undefined): string {
    return f ? String(f.numeroHoja ?? f.id) : String(this.data.id);
  }

  cambiarNumeroHoja(f: FondoRendirCuentas): void {
    const actual = f.numeroHoja != null ? String(f.numeroHoja) : '';
    const texto = window.prompt(
      'N° de la hoja física "RENDICIÓN DE CUENTAS N° …" (vacío = usar el N° ' + f.id + ' del sistema):',
      actual,
    );
    if (texto === null) return;
    const limpio = texto.trim();
    const numero = limpio === '' ? null : Number(limpio);
    if (numero !== null && (!Number.isInteger(numero) || numero < 1)) {
      this.snackBar.open('El N° de hoja debe ser un número entero mayor a 0', 'Cerrar', { duration: 4000 });
      return;
    }
    this.fondoRendirService.cambiarNumeroHoja(f.id, numero).subscribe({
      next: (fondo) => {
        this.fondo.set(fondo);
        this.huboCambios = true;
      },
      error: (err) =>
        this.snackBar.open(err?.error?.message ?? 'No se pudo cambiar el N° de hoja', 'Cerrar', {
          duration: 5000,
        }),
    });
  }

  anularComprobante(d: DetalleFondoRendir): void {
    const esDevolucion = d.tipo === 'DEVOLUCION';
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: esDevolucion ? 'Anular devolución' : 'Anular comprobante',
          message: esDevolucion
            ? `¿Confirmas anular la devolución de ${this.num(d.monto).toFixed(2)}? Se revierte su ingreso en caja/banco${d.idRecibo ? ' y se anula su recibo' : ''}, y el monto vuelve a quedar pendiente.`
            : `¿Confirmas anular el comprobante "${d.concepto}" por ${this.num(d.monto).toFixed(2)}? Deja de contar como justificado.`,
          confirmLabel: 'Anular',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.fondoRendirService.cambiarEstadoDetalle(d.id, false).subscribe({
          next: (fondo) => {
            this.fondo.set(fondo);
            this.huboCambios = true;
            this.snackBar.open(esDevolucion ? 'Devolución anulada' : 'Comprobante anulado', 'Cerrar', {
              duration: 3000,
            });
          },
          error: (err) =>
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo anular el comprobante',
              'Cerrar',
              { duration: 5000 },
            ),
        });
      });
  }

  // ---------- Cargar a kardex ----------

  /** Le queda saldo por rendir: se puede devolver, dar por rendido o cargar a kardex. */
  get tieneSaldoPendiente(): boolean {
    const f = this.fondo();
    return (
      !!f &&
      (f.estado === 'PENDIENTE' || f.estado === 'RENDIDO_PARCIAL') &&
      this.num(f.saldoPendiente) > 0
    );
  }

  /** Un externo no está registrado: no tiene kardex. */
  esExterno(f: FondoRendirCuentas): boolean {
    return !f.idPersona && !f.idActorProductivoMinero;
  }

  get puedeCerrarConDeuda(): boolean {
    const f = this.fondo();
    // Solo si el destinatario todavía debe rendir cuentas y tiene kardex.
    return !!f && this.tieneSaldoPendiente && !this.esExterno(f);
  }

  // ---------- Devolver el saldo no gastado (ingresa a caja o banco) ----------

  devolverSaldo(): void {
    const f = this.fondo();
    if (!f) return;
    const data: FondoRendirDevolucionDialogData = {
      fondo: f,
      destinatario: this.nombreDestinatario(f),
    };
    this.dialog
      .open(FondoRendirDevolucionDialogComponent, {
        data,
        width: ANCHO_DIALOGO_PAGO,
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((fondo: FondoRendirCuentas | undefined) => {
        if (!fondo) return;
        this.fondo.set(fondo);
        this.huboCambios = true;
      });
  }

  // ---------- Hoja "Rendición de cuentas N° X" ----------

  readonly descargandoRendicion = signal(false);

  descargarRendicion(f: FondoRendirCuentas, formato: FormatoReporte = 'PDF'): void {
    if (this.descargandoRendicion()) return;
    this.descargandoRendicion.set(true);
    this.fondoRendirService.descargarRendicion(f.id, formato).subscribe({
      next: (blob) => {
        this.descargandoRendicion.set(false);
        const url = window.URL.createObjectURL(blob);
        if (formato === 'PDF') {
          window.open(url, '_blank');
        } else {
          const a = document.createElement('a');
          a.href = url;
          a.download = `rendicion-cuentas-fondo-${f.id}.xlsx`;
          a.click();
        }
        setTimeout(() => window.URL.revokeObjectURL(url), 60000);
      },
      error: async (err) => {
        this.descargandoRendicion.set(false);
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ?? 'No se pudo generar la rendición de cuentas',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  cerrarConDeuda(): void {
    const f = this.fondo();
    if (!f) return;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Cargar saldo pendiente al kardex',
          message: `Se cargará ${this.num(f.saldoPendiente).toFixed(2)} como deuda en el kardex de ${this.nombreDestinatario(f)}. Esta acción no se puede deshacer justificando después — requiere que el destinatario tenga un kardex ABIERTO. ¿Confirmas?`,
          confirmLabel: 'Cargar a kardex',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'warning_amber',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.fondoRendirService.cerrarConDeuda(f.id).subscribe({
          next: (fondo) => {
            this.fondo.set(fondo);
            this.huboCambios = true;
            this.snackBar.open('Saldo pendiente cargado al kardex', 'Cerrar', {
              duration: 4000,
            });
          },
          error: (err) =>
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo cargar el saldo al kardex',
              'Cerrar',
              { duration: 5000 },
            ),
        });
      });
  }

  // ---------- Marcar como rendido (sin comprobantes) ----------

  rendirSinComprobantes(): void {
    const f = this.fondo();
    if (!f) return;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Marcar como rendido',
          message: `Se dará por rendido el saldo de ${this.num(f.saldoPendiente).toFixed(2)} sin registrar comprobantes y el fondo pasará a RENDIDO TOTAL. No se carga nada al kardex de ${this.nombreDestinatario(f)}. ¿Confirmas?`,
          confirmLabel: 'Marcar como rendido',
          cancelLabel: 'Cancelar',
          icon: 'task_alt',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.fondoRendirService.rendirSinComprobantes(f.id).subscribe({
          next: (fondo) => {
            this.fondo.set(fondo);
            this.huboCambios = true;
            this.snackBar.open('Fondo marcado como rendido total', 'Cerrar', {
              duration: 4000,
            });
          },
          error: (err) =>
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo marcar el fondo como rendido',
              'Cerrar',
              { duration: 5000 },
            ),
        });
      });
  }

  // ---------- Excedente: reponer o saldo a favor ----------

  /** true si el excedente ya se repuso con recibo o se aplicó a otro fondo:
   *  el fondo queda congelado (no admite cambios en sus comprobantes). */
  get excedenteSaldado(): boolean {
    const f = this.fondo();
    return !!f && (this.num(f.montoRepuesto) > 0 || this.num(f.montoCompensado) > 0);
  }

  get soloLectura(): boolean {
    return this.fondo()?.estado === 'CERRADO_CON_DEUDA' || this.excedenteSaldado;
  }

  /** Devuelve el excedente con un recibo de egreso (caja o libreta). */
  reponer(): void {
    const f = this.fondo();
    if (!f) return;
    const data: FondoRendirReposicionDialogData = {
      fondo: f,
      destinatario: this.nombreDestinatario(f),
    };
    this.dialog
      .open(FondoRendirReposicionDialogComponent, {
        data,
        width: ANCHO_DIALOGO_PAGO,
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((fondo: FondoRendirCuentas | undefined) => {
        if (!fondo) return;
        this.fondo.set(fondo);
        this.huboCambios = true;
      });
  }

  /** Trae a este fondo, como ya justificado, lo que el destinatario tiene a
   *  favor en fondos anteriores. */
  aplicarSaldoFavor(): void {
    const f = this.fondo();
    if (!f) return;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Aplicar saldo a favor',
          message: `${this.nombreDestinatario(f)} tiene ${this.num(f.saldoFavorDisponible).toFixed(2)} a favor de fondos anteriores (justificó de más y no se le repuso). Entrará a este fondo como ya justificado y esos fondos quedarán como rendidos. No mueve dinero. ¿Confirmas?`,
          confirmLabel: 'Aplicar',
          cancelLabel: 'Cancelar',
          icon: 'swap_horiz',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.fondoRendirService.aplicarSaldoFavor(f.id).subscribe({
          next: (fondo) => {
            this.fondo.set(fondo);
            this.huboCambios = true;
            this.snackBar.open('Saldo a favor aplicado como justificado', 'Cerrar', {
              duration: 4000,
            });
          },
          error: (err) =>
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo aplicar el saldo a favor',
              'Cerrar',
              { duration: 5000 },
            ),
        });
      });
  }

  /** Anula el pago/reposición (su recibo) para corregir fecha o montos:
   *  el back revierte caja/banco y kardex y el fondo vuelve a por pagar. */
  anularReposicion(f: FondoRendirCuentas): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Anular pago',
          message: `Se anula ${f.idReciboReposicion ? 'el recibo ' + this.codigoReciboReposicion(f) + ' d' : 'el movimiento sin recibo d'}el pago (Bs ${this.num(f.montoRepuesto).toFixed(2)}): se revierte su egreso de caja o banco y, si se cargó a un kardex, esa deuda; los saldos se recalculan. El fondo vuelve a quedar por pagar y sus comprobantes se pueden corregir. ¿Confirmas?`,
          confirmLabel: 'Anular pago',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'undo',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.fondoRendirService.anularReposicion(f.id).subscribe({
          next: (fondo) => {
            this.fondo.set(fondo);
            this.huboCambios = true;
            this.snackBar.open('Pago anulado: corrige y vuelve a pagar', 'Cerrar', { duration: 4000 });
          },
          error: (err) =>
            this.snackBar.open(err?.error?.message ?? 'No se pudo anular el pago', 'Cerrar', { duration: 6000 }),
        });
      });
  }

  /** "C-0007" — código del recibo de devolución del excedente. */
  codigoReciboReposicion(f: FondoRendirCuentas): string {
    const r = f.reciboReposicion;
    return r ? `${r.serie}-${String(r.numero).padStart(4, '0')}` : '';
  }

  readonly descargandoPdf = signal(false);

  verPdfReposicion(f: FondoRendirCuentas): void {
    if (!f.idReciboReposicion || this.descargandoPdf()) return;
    this.descargandoPdf.set(true);
    this.reciboService.obtenerPdf(f.idReciboReposicion).subscribe({
      next: (blob) => {
        this.descargandoPdf.set(false);
        const url = window.URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => window.URL.revokeObjectURL(url), 60000);
      },
      error: async (err) => {
        this.descargandoPdf.set(false);
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ?? 'No se pudo generar el PDF del recibo',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  tipoLineaLabel(d: DetalleFondoRendir): string {
    if (d.tipo === 'SALDO_FAVOR') return 'Saldo a favor';
    if (d.tipo === 'SIN_COMPROBANTE') return 'Sin comprobante';
    if (d.tipo === 'DEVOLUCION') return 'Devolución a caja';
    return '';
  }

  // ---------- Excel ----------

  /** Abre el reporte precargado con el destinatario y el mes del fondo. */
  exportarExcel(f: FondoRendirCuentas): void {
    const [anio, mes] = (f.fecha ?? '').slice(0, 10).split('-').map(Number);
    const data: FondoRendirExcelDialogData = {
      idPersona: f.idPersona ?? f.persona?.id ?? null,
      idActorProductivoMinero:
        f.idActorProductivoMinero ?? f.actorProductivoMinero?.id ?? null,
      ...(anio ? { gestion: anio } : {}),
      ...(mes ? { mes } : {}),
    };
    this.dialog.open(FondoRendirExcelDialogComponent, {
      data,
      width: '520px',
      maxWidth: '95vw',
      autoFocus: false,
    });
  }

  // ---------- Presentación ----------

  /** Quien aprobó la entrega: guardado en el fondo (también sin recibo); en
   *  fondos antiguos, del recibo de la entrega. */
  nombreAprobador(f: FondoRendirCuentas): string {
    const p = f.personaAutorizo ?? f.recibo?.personaAutorizo;
    if (!p) return '—';
    return `${p.nombres} ${p.apellidoPaterno ?? ''} ${p.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ');
  }

  nombreDestinatario(f: FondoRendirCuentas): string {
    if (f.persona) {
      return `${f.persona.nombres} ${f.persona.apellidoPaterno} ${f.persona.apellidoMaterno ?? ''}`
        .trim()
        .replace(/\s+/g, ' ');
    }
    if (f.actorProductivoMinero) return f.actorProductivoMinero.nombre;
    if (f.nombresApellidos) return `${f.nombresApellidos} (externo)`;
    return '—';
  }

  /** "C-1030" del recibo de la entrega, o "Sin recibo" (respaldo: la hoja de rendición). */
  respaldoEntrega(f: FondoRendirCuentas): string {
    const r = f.recibo;
    return r ? `Recibo ${r.serie}-${String(r.numero).padStart(4, '0')}` : `Sin recibo · Rendición N° ${this.numeroHoja(f)}`;
  }

  estadoLabel(estado: EstadoFondoRendir): string {
    return {
      PENDIENTE: 'Pendiente',
      RENDIDO_PARCIAL: 'Rendido parcial',
      RENDIDO_TOTAL: 'Rendido total',
      RENDIDO_EN_EXCESO: 'Rendido en exceso',
      CERRADO_CON_DEUDA: 'Cerrado con deuda',
      ANULADO: 'Anulado',
    }[estado];
  }

  fechaFmt(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return d && m && a ? `${d}/${m}/${a}` : iso;
  }

  num(v: number | string | null | undefined): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
}
