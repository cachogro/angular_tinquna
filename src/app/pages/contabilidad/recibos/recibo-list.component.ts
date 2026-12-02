// src/app/pages/contabilidad/recibos/recibo-list.component.ts
import { AnulacionPipe } from 'src/app/shared/pipes/anulacion.pipe';
import { ANCHO_DIALOGO_PAGO } from 'src/app/shared/utils/dialogo.util';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, debounceTime, distinctUntilChanged } from 'rxjs';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import {
  EstadoRecibo,
  OrdenRecibo,
  Recibo,
  TipoRecibo,
} from '../models/recibo.models';
import { ReciboService } from '../services/recibo.service';
import { APP_CONFIG } from 'src/app/config';
import { CambiarNumeroReciboDialogComponent } from './cambiar-numero-recibo-dialog/cambiar-numero-recibo-dialog.component';
import {
  ReciboDetalleDialogComponent,
  ReciboDetalleDialogData,
} from './recibo-detalle-dialog/recibo-detalle-dialog.component';
import {
  ReciboFormDialogComponent,
  ReciboFormDialogData,
  ReciboFormModo,
} from './recibo-form-dialog/recibo-form-dialog.component';
import { RangoFechasComponent } from '../../../shared/components/rango-fechas/rango-fechas.component';
import {
  descargarBlob,
  extensionReporte,
  FormatoReporte,
  mensajeErrorBlob,
} from '../../../shared/utils/descarga-archivo.util';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { AuthService } from 'src/app/core/auth/services/auth.service';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import { ActivatedRoute, Router } from '@angular/router';
import { textoKardexDestino } from 'src/app/shared/utils/kardex-destino.util';

@Component({
  selector: 'app-recibo-list',
  standalone: true,
  imports: [
    AnulacionPipe,
    RangoFechasComponent,
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    MatTableModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatDialogModule,
    MatDatepickerModule,
  ],
  templateUrl: './recibo-list.component.html',
  styleUrl: './recibo-list.component.scss',
})
export class ReciboListComponent implements OnInit {
  /** El Excel de los reportes es un permiso aparte (Roles y Permisos); el
   *  PDF lo descarga cualquiera que entre a la pantalla. */
  readonly puedeDescargarExcel = tienePermiso(
    PERMISO.DESCARGAR_EXCEL_CONTABILIDAD,
  );

  private readonly reciboService = inject(ReciboService);
  /** Corregir recibos procesados y cambiar su N°: permiso de acción (el
   *  administrador siempre; el OPERADOR por Roles y Permisos). El back también lo valida. */
  readonly puedeCorregir = tienePermiso(PERMISO.CORREGIR_RECIBOS);
  private readonly dialog = inject(MatDialog);
  private readonly rutaActual = inject(ActivatedRoute);
  private readonly enrutador = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  readonly columnas = [
    'idRegistro', 'numero',
    'estado',
    'fecha',
    'persona',
    'concepto',
    'formaPago',
    'monto',
    'usuarioRegistro',
    'acciones',
  ];

  readonly cargando = signal(true);
  readonly registros = signal<Recibo[]>([]);
  readonly total = signal(0);

  pageIndex = 0;
  pageSize = 10;

  readonly tipoControl = new FormControl<TipoRecibo | null>(null);
  readonly estadoControl = new FormControl<EstadoRecibo | null>(null);
  readonly fechaDesdeControl = new FormControl<Date | null>(null);
  readonly fechaHastaControl = new FormControl<Date | null>(null);
  readonly searchControl = new FormControl('');
  readonly orderDirectionControl = new FormControl<'ASC' | 'DESC'>('DESC');
  /** Por id (orden real de registro), no por fecha ni por número: la fecha es
   *  editable por el usuario, y el número es correlativo POR SERIE (R/C), así
   *  que mezclando ingresos y egresos un R-0021 quedaría detrás de un C-0150.
   *  Con "id" el último creado siempre queda primero. */
  readonly orderBy: OrdenRecibo = 'id';

  ngOnInit(): void {
    // Enlace directo (revisión contable, avisos): ?ver=<id> abre el detalle.
    const ver = this.rutaActual.snapshot.queryParamMap.get('ver');
    if (ver) {
      this.verDetalle({ id: ver } as unknown as Recibo);
      this.enrutador.navigate([], { queryParams: { ver: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    this.searchControl.valueChanges
      .pipe(debounceTime(400), distinctUntilChanged())
      .subscribe(() => this.reiniciarYcargar());

    this.tipoControl.valueChanges.subscribe(() => this.reiniciarYcargar());
    this.estadoControl.valueChanges.subscribe(() => this.reiniciarYcargar());
    this.fechaDesdeControl.valueChanges.subscribe(() =>
      this.reiniciarYcargar(),
    );
    this.fechaHastaControl.valueChanges.subscribe(() =>
      this.reiniciarYcargar(),
    );
    this.orderDirectionControl.valueChanges.subscribe(() =>
      this.reiniciarYcargar(),
    );

    this.cargar();
  }

  private reiniciarYcargar(): void {
    this.pageIndex = 0;
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.reciboService
      .listar({
        page: this.pageIndex + 1,
        limit: this.pageSize,
        tipo: this.tipoControl.value ?? undefined,
        estado: this.estadoControl.value ?? undefined,
        fechaDesde: this.formatFecha(this.fechaDesdeControl.value),
        fechaHasta: this.formatFecha(this.fechaHastaControl.value),
        busqueda: this.searchControl.value?.trim() || undefined,
        orderBy: this.orderBy,
        orderDirection: this.orderDirectionControl.value ?? undefined,
      })
      .subscribe({
        next: (res) => {
          this.registros.set(res.data);
          this.total.set(res.total);
          this.cargando.set(false);
        },
        error: (err) => {
          this.cargando.set(false);
          this.registros.set([]);
          this.total.set(0);
          this.snackBar.open(
            err?.error?.message ?? 'No se pudo cargar el listado de recibos',
            'Cerrar',
            { duration: 4000 },
          );
        },
      });
  }

  onPageChange(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.cargar();
  }

  toggleOrden(): void {
    this.orderDirectionControl.setValue(
      this.orderDirectionControl.value === 'ASC' ? 'DESC' : 'ASC',
    );
  }

  // ---------- Libro de recibos (Excel) ----------

  readonly descargandoLibro = signal(false);

  /** Excel "Libro de recibos" con los mismos filtros de la bandeja (sin
   *  paginar: trae todos los que cumplan, procesados, borradores y anulados). */
  descargarLibro(formato: FormatoReporte = 'EXCEL'): void {
    if (this.descargandoLibro()) return;
    const fechaDesde = this.formatFecha(this.fechaDesdeControl.value);
    const fechaHasta = this.formatFecha(this.fechaHastaControl.value);
    this.descargandoLibro.set(true);
    this.reciboService
      .descargarLibroExcel({
        tipo: this.tipoControl.value ?? undefined,
        estado: this.estadoControl.value ?? undefined,
        fechaDesde,
        fechaHasta,
        busqueda: this.searchControl.value?.trim() || undefined,
      }, formato)
      .subscribe({
        next: (blob) => {
          this.descargandoLibro.set(false);
          const periodo =
            fechaDesde || fechaHasta
              ? `-${fechaDesde ?? 'inicio'}_al_${fechaHasta ?? 'hoy'}`
              : '';
          descargarBlob(
            blob,
            `libro-recibos${periodo}.${extensionReporte(formato)}`,
          );
        },
        error: async (err) => {
          this.descargandoLibro.set(false);
          this.snackBar.open(
            (await mensajeErrorBlob(err)) ??
              'No se pudo generar el libro de recibos',
            'Cerrar',
            { duration: 5000 },
          );
        },
      });
  }

  limpiarFiltros(): void {
    this.tipoControl.setValue(null, { emitEvent: false });
    this.estadoControl.setValue(null, { emitEvent: false });
    this.fechaDesdeControl.setValue(null, { emitEvent: false });
    this.fechaHastaControl.setValue(null, { emitEvent: false });
    this.searchControl.setValue('', { emitEvent: false });
    this.orderDirectionControl.setValue('DESC', { emitEvent: false });
    this.reiniciarYcargar();
  }

  // ---------- Acciones ----------

  /** Botón "Generar recibo": alta rápida en BORRADOR (solo cabecera). */
  generarRecibo(tipo: TipoRecibo): void {
    this.abrirFormulario(tipo, 'GENERAR');
  }

  /** Botón "Procesar recibo": alta directa procesada (one-shot). */
  procesarDirecto(tipo: TipoRecibo): void {
    this.abrirFormulario(tipo, 'PROCESAR');
  }

  /** Acción de fila: procesar un BORRADOR existente. La fila de la bandeja
   *  viene de un listado liviano (solo `persona`/`formaPago` con join; sin
   *  `personaAutorizo`, `actorProductivoMinero`, `cliente`) — hay que pedir
   *  el detalle completo antes de abrir el diálogo para que la cabecera fija
   *  (Autorizó, contraparte ACTOR/CLIENTE) se muestre bien. */
  procesarBorrador(r: Recibo): void {
    this.reciboService.obtener(r.id).subscribe({
      next: (completo) => this.abrirFormulario(r.tipo, 'PROCESAR', completo),
      error: (err) => {
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo cargar el recibo',
          'Cerrar',
          { duration: 4000 },
        );
      },
    });
  }

  /** Migración: muestra "Cambiar N°" (back: RECIBO_NUMERO_MANUAL=true). */
  readonly numeroReciboManual = APP_CONFIG.migracion.reciboNumeroManual;

  /** Acción de fila (etapa de migración): poner el N° del talonario físico. */
  cambiarNumero(r: Recibo): void {
    this.dialog
      .open(CambiarNumeroReciboDialogComponent, {
        data: { recibo: r },
        width: '440px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((actualizado?: Recibo) => {
        if (actualizado) this.cargar();
      });
  }

  /** Acción de fila (etapa de migración): corregir todo el recibo. Igual que
   *  al procesar, pide el detalle completo (detalles, pagos, contraparte). */
  corregir(r: Recibo): void {
    this.reciboService.obtener(r.id).subscribe({
      next: (completo) => this.abrirFormulario(r.tipo, 'CORREGIR', completo),
      error: (err) => {
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo cargar el recibo',
          'Cerrar',
          { duration: 4000 },
        );
      },
    });
  }

  private abrirFormulario(
    tipo: TipoRecibo,
    modo: ReciboFormModo,
    recibo?: Recibo,
  ): void {
    const data: ReciboFormDialogData = { tipo, modo, recibo };
    this.dialog
      .open(ReciboFormDialogComponent, {
        data,
        width: ANCHO_DIALOGO_PAGO,
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado) this.reiniciarYcargar();
      });
  }

  anular(r: Recibo): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: `Anular recibo ${this.codigoRecibo(r)}`,
          message:
            r.estado === 'PROCESADO'
              ? 'El recibo pasará a ANULADO y se revertirá todo lo que movió: caja de flujo, libreta bancaria y kardex, recalculando sus saldos. No se puede deshacer.'
              : 'El recibo pasará a ANULADO. Al estar en borrador todavía no movió kardex ni caja.',
          confirmLabel: 'Anular',
          tone: 'danger',
          icon: 'block',
        },
        width: '440px',
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        const procesado = r.estado === 'PROCESADO';
        this.reciboService.anular(r.id).subscribe({
          next: () => {
            this.snackBar.open(
              procesado
                ? 'Recibo anulado: se revirtieron sus movimientos y se recalcularon los saldos'
                : 'Recibo anulado',
              'Cerrar',
              { duration: 4000 },
            );
            this.cargar();
          },
          error: (err) => {
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo anular el recibo',
              'Cerrar',
              { duration: 8000 },
            );
          },
        });
      });
  }

  verDetalle(r: Recibo): void {
    const data: ReciboDetalleDialogData = { id: r.id };
    this.dialog.open(ReciboDetalleDialogComponent, {
      data,
      width: '720px',
      maxWidth: '95vw',
      autoFocus: false,
    });
  }

  readonly descargandoPdf = signal<string | null>(null);

  /** PDF del recibo generado (sirve en cualquier estado). */
  verPdf(r: Recibo): void {
    this.abrirPdf(r, this.reciboService.obtenerPdf(r.id));
  }

  /** PDF del recibo procesado, con el detalle del reparto. */
  verPdfDetallado(r: Recibo): void {
    this.abrirPdf(r, this.reciboService.obtenerPdfDetallado(r.id));
  }

  private abrirPdf(r: Recibo, obs: Observable<Blob>): void {
    if (this.descargandoPdf()) return;
    this.descargandoPdf.set(r.id);
    obs.subscribe({
      next: (blob) => {
        this.descargandoPdf.set(null);
        const url = window.URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => window.URL.revokeObjectURL(url), 60000);
      },
      error: async (err) => {
        this.descargandoPdf.set(null);
        this.snackBar.open(
          (await mensajeErrorBlob(err)) ?? 'No se pudo generar el PDF del recibo',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  // ---------- Presentación ----------

  /** Código legible: "R-0020" / "C-0003" (serie + numero con 4 dígitos). */
  codigoRecibo(r: Recibo): string {
    return `${r.serie}-${String(r.numero).padStart(4, '0')}`;
  }

  estadoLabel(estado: EstadoRecibo): string {
    return { BORRADOR: 'Borrador', PROCESADO: 'Procesado', ANULADO: 'Anulado' }[
      estado
    ];
  }

  /** Quien recibió / entregó la plata (nombre impreso del recibo) y, solo si
   *  corresponde, " - " el titular del kardex al que fue dirigido
   *  (ej. "MARTA MARCA RAMOS - TOQA KASA R.L."). */
  nombrePersona(r: Recibo): string {
    const titular = this.titularRecibo(r).toUpperCase();
    const nombre = (r.nombresApellidos ?? '').trim().toUpperCase();
    if (!nombre) return titular || '—';
    // Con kardex, el titular va debajo junto al código (kardexDestino).
    if (!titular || titular === nombre || r.kardexDestino?.length) return nombre;
    return `${nombre} - ${titular}`;
  }

  /** "KA-005 TOQA KASA": kardex al que fue dirigido ('' si ninguno). */
  kardexDestino(r: Recibo): string {
    return textoKardexDestino(r.nombresApellidos, r.kardexDestino);
  }

  /** Sin kardex destino: el kardex de su titular, solo de referencia. */
  kardexReferencia(r: Recibo): string {
    if (r.kardexDestino?.length) return '';
    return textoKardexDestino(r.nombresApellidos, r.kardexReferencia);
  }

  /** Titular del kardex del recibo ('' si no afecta ningún kardex). */
  private titularRecibo(r: Recibo): string {
    if (r.persona) {
      return `${r.persona.nombres} ${r.persona.apellidoPaterno ?? ''} ${
        r.persona.apellidoMaterno ?? ''
      }`
        .trim()
        .replace(/\s+/g, ' ');
    }
    if (r.actorProductivoMinero) return r.actorProductivoMinero.nombre;
    if (r.cliente) return r.cliente.nombre;
    if (r.laboratorio) return r.laboratorio.nombre;
    if (r.inversion) return r.inversion.nombre;
    return '';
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

  private formatFecha(fecha: Date | null): string | undefined {
    if (!fecha) return undefined;
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }
}
