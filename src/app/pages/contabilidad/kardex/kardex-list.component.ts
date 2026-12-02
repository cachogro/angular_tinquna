// src/app/pages/contabilidad/kardex/kardex-list.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import {
  EstadoKardex,
  Kardex,
  OrdenKardex,
  TipoKardex,
} from '../models/kardex.models';
import { KardexService } from '../services/kardex.service';
import {
  descargarBlob,
  extensionReporte,
  FormatoReporte,
  mensajeErrorBlob,
} from '../../../shared/utils/descarga-archivo.util';
import {
  KardexGestionData,
  irAGestionKardex,
} from './kardex-gestion/kardex-gestion.component';
import { AuthService } from 'src/app/core/auth/services/auth.service';
import { RolCodigo } from 'src/app/core/auth/models/auth.models';
import { ConfirmDialogComponent, ConfirmDialogValor } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { PERMISO } from 'src/app/core/auth/models/permisos';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
import {
  TIPOS_KARDEX_ETIQUETAS,
  TOOLTIP_VER_KARDEX,
  etiquetaTipoKardex,
} from './kardex-tipos';
@Component({
  selector: 'app-kardex-list',
  standalone: true,
  imports: [
    EnteroInputDirective,
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatTableModule,
    MatTabsModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatDialogModule,
  ],
  templateUrl: './kardex-list.component.html',
  styleUrl: './kardex-list.component.scss',
})
export class KardexListComponent implements OnInit {
  /** El Excel de los reportes es un permiso aparte (Roles y Permisos); el
   *  PDF lo descarga cualquiera que entre a la pantalla. */
  readonly puedeDescargarExcel = tienePermiso(
    PERMISO.DESCARGAR_EXCEL_CONTABILIDAD,
  );

  private readonly kardexService = inject(KardexService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly snackBar = inject(MatSnackBar);
  private readonly authService = inject(AuthService);

  readonly columnas = [
    'idRegistro', 'codigo',
    'destinatario',
    'tipo',
    'descripcion',
    // Estado + actividad en una sola columna (ver estado en el .html).
    'estado',
    'saldoInicial',
    'saldo',
    'acciones',
  ];

  readonly cargando = signal(true);
  readonly descargandoDeudas = signal(false);
  readonly registros = signal<Kardex[]>([]);
  readonly total = signal(0);
  /** Principales desplegados (muestran sus sub-kardex debajo). */
  readonly expandidos = signal<ReadonlySet<string>>(new Set());
  /** Ids de las filas que son sub-kardex desplegados (sangría y fondo). */
  private idsHijas = new Set<string>();
  /** Filas de la tabla: cada principal y, si está desplegado, sus sub-kardex. */
  readonly filas = computed(() => {
    const abiertos = this.expandidos();
    const hijas = new Set<string>();
    const filas: Kardex[] = [];
    for (const k of this.registros()) {
      filas.push(k);
      if (abiertos.has(k.id)) {
        for (const s of k.subKardexes ?? []) {
          hijas.add(s.id);
          filas.push(s);
        }
      }
    }
    this.idsHijas = hijas;
    return filas;
  });
  /** Id del kardex que se está reactivando (spinner del botón). */
  readonly reactivandoId = signal<string | null>(null);

  pageIndex = 0;
  pageSize = 10;

  /** Pestañas de la bandeja: cada una filtra por un tipo de kardex. */
  readonly pestanas: { label: string; tipo: TipoKardex | null }[] = [
    { label: 'Todos', tipo: null },
    // Mismos nombres y orden que "Actores productivos y clientes" (kardex-tipos.ts).
    ...TIPOS_KARDEX_ETIQUETAS.map((t) => ({ label: t.pestana, tipo: t.tipo })),
  ];

  readonly tooltipVerKardex = TOOLTIP_VER_KARDEX;
  pestanaIndex = 0;

  readonly tipoControl = new FormControl<TipoKardex | null>(null);
  // Por defecto solo los kardex abiertos; "Limpiar" los muestra todos.
  readonly estadoControl = new FormControl<EstadoKardex | null>('ABIERTO');
  // Por defecto solo la gestión en curso; "Limpiar" las muestra todas.
  readonly gestionControl = new FormControl<number | null>(
    ahoraServidor().getFullYear(),
  );
  readonly searchControl = new FormControl('');
  // Por defecto por id, el más nuevo (id más alto) primero.
  readonly orderDirectionControl = new FormControl<'ASC' | 'DESC'>('DESC');
  readonly opcionesOrden: { value: OrdenKardex; label: string }[] = [
    { value: 'id', label: 'Más reciente' },
    { value: 'codigo', label: 'Código' },
    { value: 'fechaApertura', label: 'Fecha de apertura' },
  ];
  readonly orderByControl = new FormControl<OrdenKardex>('id', {
    nonNullable: true,
  });

  ngOnInit(): void {
    // Pestaña guardada en la URL (?tipo=INVERSION): al volver de un kardex
    // con el botón Atrás se regresa a la misma pestaña, no a "Todos".
    const tipoUrl = this.route.snapshot.queryParamMap.get('tipo');
    const indiceUrl = this.pestanas.findIndex((p) => p.tipo === tipoUrl);
    if (tipoUrl && indiceUrl > 0) {
      this.pestanaIndex = indiceUrl;
      this.tipoControl.setValue(this.pestanas[indiceUrl].tipo, {
        emitEvent: false,
      });
    }

    this.searchControl.valueChanges
      .pipe(debounceTime(400), distinctUntilChanged())
      .subscribe(() => this.reiniciarYcargar());

    this.tipoControl.valueChanges.subscribe(() => this.reiniciarYcargar());
    this.estadoControl.valueChanges.subscribe(() => this.reiniciarYcargar());
    this.gestionControl.valueChanges
      .pipe(debounceTime(400), distinctUntilChanged())
      .subscribe(() => this.reiniciarYcargar());
    this.orderDirectionControl.valueChanges.subscribe(() =>
      this.reiniciarYcargar(),
    );
    this.orderByControl.valueChanges.subscribe(() => this.reiniciarYcargar());

    this.cargar();
  }

  private reiniciarYcargar(): void {
    this.pageIndex = 0;
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.kardexService
      .listar({
        page: this.pageIndex + 1,
        limit: this.pageSize,
        tipo: this.tipoControl.value ?? undefined,
        estado: this.estadoControl.value ?? undefined,
        gestion: this.gestionControl.value ?? undefined,
        busqueda: this.searchControl.value?.trim() || undefined,
        orderBy: this.orderByControl.value,
        orderDirection: this.orderDirectionControl.value ?? undefined,
        // Sub-kardex colapsados bajo su principal (con búsqueda, lista plana).
        agruparSubKardex: true,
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
            err?.error?.message ?? 'No se pudo cargar el listado de kardex',
            'Cerrar',
            { duration: 4000 },
          );
        },
      });
  }

  /** Cantidad de sub-kardex que cuelgan del principal (0 = no despliega). */
  cantidadSubs(k: Kardex): number {
    return k.subKardexes?.length ?? 0;
  }

  esHija(k: Kardex): boolean {
    return this.idsHijas.has(k.id);
  }

  estaExpandido(k: Kardex): boolean {
    return this.expandidos().has(k.id);
  }

  alternarSubs(k: Kardex, ev?: Event): void {
    ev?.stopPropagation();
    this.expandidos.update((actual) => {
      const nuevo = new Set(actual);
      if (nuevo.has(k.id)) nuevo.delete(k.id);
      else nuevo.add(k.id);
      return nuevo;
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

  /** Clic en la cabecera "Código": ordena por código, o invierte el sentido
   *  si ya estaba ordenado así. */
  ordenarPorCodigo(): void {
    if (this.orderByControl.value === 'codigo') return this.toggleOrden();
    this.orderDirectionControl.setValue('ASC', { emitEvent: false });
    this.orderByControl.setValue('codigo');
  }

  /** Excel del resumen de deudas de la pestaña activa: cada pestaña baja el
   *  de su tipo y "Todos" el de todos los kardex. El back marca "INACTIVO
   *  DESDE" con la misma regla de días del listado (KARDEX_DIAS_INACTIVIDAD). */
  descargarResumenDeudas(formato: FormatoReporte = 'EXCEL'): void {
    if (this.descargandoDeudas()) return;
    const tipo = this.pestanas[this.pestanaIndex].tipo;
    this.descargandoDeudas.set(true);
    this.kardexService
      .descargarResumenDeudas(tipo ? { tipo } : {}, formato)
      .subscribe({
        next: (blob) => {
          this.descargandoDeudas.set(false);
          descargarBlob(
            blob,
            `resumen-deudas${tipo ? '-' + tipo.toLowerCase() : ''}.${extensionReporte(formato)}`,
          );
        },
        error: async (err) => {
          this.descargandoDeudas.set(false);
          this.snackBar.open(
            (await mensajeErrorBlob(err)) ??
              'No se pudo generar el resumen de deudas',
            'Cerrar',
            { duration: 5000 },
          );
        },
      });
  }

  /** Saldos de todos los kardex abiertos de la pestaña activa (nos debe /
   *  le debemos), agrupados por titular con sus sub-kardex y asociados. */
  descargarSaldosKardex(formato: FormatoReporte = 'EXCEL'): void {
    if (this.descargandoDeudas()) return;
    const tipo = this.pestanas[this.pestanaIndex].tipo;
    this.descargandoDeudas.set(true);
    this.kardexService
      .descargarSaldosKardex(tipo ? { tipo } : {}, formato)
      .subscribe({
        next: (blob) => {
          this.descargandoDeudas.set(false);
          descargarBlob(
            blob,
            `saldos-kardex${tipo ? '-' + tipo.toLowerCase() : ''}.${extensionReporte(formato)}`,
          );
        },
        error: async (err) => {
          this.descargandoDeudas.set(false);
          this.snackBar.open(
            (await mensajeErrorBlob(err)) ?? 'No se pudo generar el reporte de saldos',
            'Cerrar',
            { duration: 5000 },
          );
        },
      });
  }

  onPestanaChange(index: number): void {
    this.pestanaIndex = index;
    const tipo = this.pestanas[index].tipo;
    this.tipoControl.setValue(tipo);
    // Se anota en la URL (sin agregar historial) para volver a esta pestaña.
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tipo: tipo ?? null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  etiquetaTipo(tipo: TipoKardex): string {
    return etiquetaTipoKardex(tipo);
  }

  limpiarFiltros(): void {
    this.pestanaIndex = 0;
    this.tipoControl.setValue(null, { emitEvent: false });
    this.estadoControl.setValue(null, { emitEvent: false });
    this.gestionControl.setValue(null, { emitEvent: false });
    this.searchControl.setValue('', { emitEvent: false });
    this.orderDirectionControl.setValue('DESC', { emitEvent: false });
    this.orderByControl.setValue('id', { emitEvent: false });
    this.reiniciarYcargar();
  }

  nombreDestinatario(k: Kardex): string {
    if (k.tipo === 'ACTOR') {
      return (
        k.actorProductivoMinero?.nombre ??
        `Actor #${k.idActorProductivoMinero}`
      );
    }
    if (k.tipo === 'CLIENTE') {
      return k.cliente?.nombre ?? `Cliente #${k.idCliente}`;
    }
    if (k.tipo === 'LABORATORIO') {
      return k.laboratorio?.nombre ?? `Laboratorio #${k.idLaboratorio}`;
    }
    if (k.tipo === 'INVERSION') {
      return k.inversion?.nombre ?? `Inversión #${k.idInversion}`;
    }
    const p = k.persona;
    return p
      ? `${p.nombres} ${p.apellidoPaterno ?? ''} ${p.apellidoMaterno ?? ''}`
          .trim()
          .replace(/\s+/g, ' ')
      : `Persona #${k.idPersona}`;
  }

  gestionarKardex(k: Kardex): void {
    const data: KardexGestionData = {
      tipo: k.tipo,
      idActorProductivoMinero: k.idActorProductivoMinero ?? undefined,
      idPersona: k.idPersona ?? undefined,
      idCliente: k.idCliente ?? undefined,
      idLaboratorio: k.idLaboratorio ?? undefined,
      idInversion: k.idInversion ?? undefined,
      nombreDestinatario: this.nombreDestinatario(k),
      subKardex: k.subKardex ?? undefined,
    };
    irAGestionKardex(this.router, data);
  }

  // ------------------------------------------------ actividad (baja lógica)
  /** Solo ADMINISTRADOR y OPERADOR pueden reactivar (el back también lo valida). */
  get puedeReactivar(): boolean {
    return this.authService.hasRole(
      RolCodigo.ADMINISTRADOR,
      RolCodigo.OPERADOR,
    );
  }

  esInactivo(k: Kardex): boolean {
    return k.actividad?.estado === 'INACTIVO';
  }

  /** ACTIVO con 7 días o menos para quedar inactivo. */
  porVencer(k: Kardex): boolean {
    const a = k.actividad;
    return !!a && a.estado === 'ACTIVO' && a.diasInactividad - a.diasSinActividad <= 7;
  }

  detalleActividad(k: Kardex): string {
    const a = k.actividad;
    if (!a) return 'No aplica (kardex cerrado o anulado)';
    if (a.estado === 'INACTIVO' && a.manual) {
      return (
        `Inactivado a mano el ${this.fechaFmt(a.inactivoDesde)}${a.manual.por ? ' por ' + a.manual.por : ''}` +
        `${a.manual.motivo ? ': ' + a.manual.motivo : ''}. No admite transacciones hasta reactivarlo.`
      );
    }
    if (a.estado === 'INACTIVO') {
      return (
        `Inactivo desde el ${this.fechaFmt(a.inactivoDesde)} · ${a.diasSinActividad} días sin movimientos ` +
        `(límite ${a.diasInactividad}). Último: ${this.fechaFmt(a.ultimaActividad)}. ` +
        'No admite transacciones hasta reactivarlo.'
      );
    }
    const restantes = a.diasInactividad - a.diasSinActividad;
    return (
      `Último movimiento: ${this.fechaFmt(a.ultimaActividad)} · pasa a inactivo el ` +
      `${this.fechaFmt(a.inactivoDesde)} (en ${restantes} días)`
    );
  }

  /** Inactivar a mano (deudor que ya no trabaja con la empresa, etc.). */
  inactivar(k: Kardex): void {
    if (this.reactivandoId()) return;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Inactivar kardex',
          message:
            `"${this.nombreDestinatario(k)}" (kardex ${k.codigo}) tiene un saldo de Bs ${this.num(k.saldoActual).toFixed(2)}. ` +
            'No aparecerá para pagos nuevos ni admitirá transacciones hasta reactivarlo; el saldo no cambia.',
          confirmLabel: 'Sí, inactivar',
          icon: 'do_not_disturb_on',
          tone: 'danger',
          input: { label: 'Motivo (opcional)', placeholder: 'EJ. YA NO TRABAJA CON LA EMPRESA', maxLength: 300, mayusculas: true },
        },
      })
      .afterClosed()
      .subscribe((res) => {
        if (!res || typeof res !== 'object') return;
        this.ejecutarInactivar(k, (res as ConfirmDialogValor).valor);
      });
  }

  private ejecutarInactivar(k: Kardex, motivo: string): void {
    this.reactivandoId.set(k.id);
    this.kardexService.inactivar(k.id, motivo || undefined).subscribe({
      next: () => {
        this.reactivandoId.set(null);
        this.snackBar.open('Kardex inactivado', 'Cerrar', { duration: 3000 });
        this.cargar();
      },
      error: (err) => {
        this.reactivandoId.set(null);
        this.snackBar.open(err?.error?.message ?? 'No se pudo inactivar el kardex', 'Cerrar', { duration: 5000 });
      },
    });
  }

  reactivar(k: Kardex): void {
    const a = k.actividad;
    if (!a || this.reactivandoId()) return;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Reactivar kardex',
          message:
            `"${this.nombreDestinatario(k)}" (kardex ${k.codigo}) lleva ${a.diasSinActividad} días sin movimientos ` +
            `y tiene un saldo de Bs ${this.num(k.saldoActual).toFixed(2)}. ` +
            `¿Deseas reactivarlo? Podrá registrar transacciones otra vez por ${a.diasInactividad} días.`,
          confirmLabel: 'Sí, reactivar',
          icon: 'restart_alt',
        },
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.reactivandoId.set(k.id);
        this.kardexService.reactivar(k.id).subscribe({
          next: (actualizado) => {
            this.reactivandoId.set(null);
            this.registros.update((lista) =>
              lista.map((x) => (x.id === actualizado.id ? { ...x, ...actualizado } : x)),
            );
            this.snackBar.open('Kardex reactivado', 'Cerrar', { duration: 3000 });
            this.cargar();
          },
          error: (err) => {
            this.reactivandoId.set(null);
            this.snackBar.open(
              err?.error?.message ?? 'No se pudo reactivar el kardex',
              'Cerrar',
              { duration: 5000 },
            );
          },
        });
      });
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

  /** Saldo sin signo: cuando le debemos al titular no se muestra en negativo. */
  abs(v: string | null | undefined): number {
    return Math.abs(this.num(v));
  }
}
