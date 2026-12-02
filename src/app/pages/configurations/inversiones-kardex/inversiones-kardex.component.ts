import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, debounceTime, forkJoin, of, startWith } from 'rxjs';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { irAGestionKardex } from '../../contabilidad/kardex/kardex-gestion/kardex-gestion.component';
import { Kardex } from '../../contabilidad/models/kardex.models';
import { KardexService } from '../../contabilidad/services/kardex.service';
import {
  ESTADOS_INVERSION,
  Inversion,
  TIPOS_INVERSION,
} from '../parametricas/models/parametricas.models';
import { ParametricasService } from '../services/parametricas.service';
import { InversionFormDialogComponent } from './inversion-form-dialog/inversion-form-dialog.component';
import { KardexCodigosComponent } from '../../contabilidad/components/kardex-codigos/kardex-codigos.component';
import { kardexAbiertosPorTitular } from '../../contabilidad/components/kardex-codigos/kardex-por-titular.util';

/**
 * Bandeja de inversiones de la empresa (construcciones, vehículos,
 * maquinaria) dentro de "Actores productivos y clientes": cada una tiene su
 * kardex (tipo INVERSION, KI-…) donde se va registrando lo invertido. Son
 * pocas: el back las devuelve todas y el filtro se hace en el front. El
 * total invertido es el saldo de su kardex abierto.
 */
@Component({
  selector: 'app-inversiones-kardex',
  standalone: true,
  imports: [
    KardexCodigosComponent,
    CommonModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatSelectModule,
    MatButtonModule,
    MatTableModule,
    MatInputModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatDialogModule,
  ],
  templateUrl: './inversiones-kardex.component.html',
  styleUrl: './inversiones-kardex.component.scss',
})
export class InversionesKardexComponent implements OnInit {
  private readonly parametricasService = inject(ParametricasService);
  private readonly kardexService = inject(KardexService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  readonly displayedColumns = [
    'idRegistro',
    'inversion',
    'kardex',
    'tipo',
    'situacion',
    'presupuesto',
    'invertido',
    'estado',
    'acciones',
  ];

  readonly tipos = TIPOS_INVERSION;
  readonly cargando = signal(false);
  readonly todas = signal<Inversion[]>([]);
  /** Kardex abierto (principal) de cada inversión, por id de inversión. */
  private readonly kardexPorInversion = signal(new Map<string, Kardex>());

  readonly searchControl = new FormControl('');
  readonly tipoControl = new FormControl<string | null>(null);
  readonly estadoControl = new FormControl<string | null>(null); // 'true' | 'false' | null

  private readonly busqueda = toSignal(
    this.searchControl.valueChanges.pipe(debounceTime(300), startWith('')),
    { initialValue: '' },
  );
  private readonly tipo = toSignal(this.tipoControl.valueChanges, { initialValue: null });
  private readonly estado = toSignal(this.estadoControl.valueChanges, { initialValue: null });

  readonly inversiones = computed<Inversion[]>(() => {
    const texto = (this.busqueda() ?? '').trim().toUpperCase();
    const tipo = this.tipo();
    const estado = this.estado();
    return this.todas()
      .filter(
        (i) =>
          !texto ||
          i.nombre.toUpperCase().includes(texto) ||
          (i.placaSerie ?? '').toUpperCase().includes(texto) ||
          String(i.id) === texto,
      )
      .filter((i) => !tipo || i.tipo === tipo)
      .filter((i) => estado === null || String(i.activo) === estado);
  });

  /** Suma de lo invertido en las inversiones de la lista. */
  readonly totalInvertido = computed(() =>
    this.inversiones().reduce((s, i) => s + (this.invertido(i) ?? 0), 0),
  );

  /** Kardex abiertos de cada titular: principal y sub-kardex (columna Kardex). */
  readonly kardexPorTitular = signal(new Map<string, Kardex[]>());

  kardexDe(fila: { id: string | number }): Kardex[] {
    return this.kardexPorTitular().get(String(fila.id)) ?? [];
  }

  private cargarKardexTitulares(): void {
    kardexAbiertosPorTitular(this.kardexService, 'INVERSION', 'idInversion').subscribe((mapa) =>
      this.kardexPorTitular.set(mapa),
    );
  }

  ngOnInit(): void {
    this.cargarKardexTitulares();
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    forkJoin({
      inversiones: this.parametricasService.obtenerInversiones(),
      kardex: this.kardexService
        .listar({ tipo: 'INVERSION', estado: 'ABIERTO', limit: 500 })
        .pipe(catchError(() => of({ data: [] as Kardex[] }))),
    }).subscribe({
      next: ({ inversiones, kardex }) => {
        this.todas.set(inversiones ?? []);
        this.kardexPorInversion.set(
          new Map(
            (kardex.data ?? [])
              .filter((k) => !k.subKardex && k.idInversion)
              .map((k) => [String(k.idInversion), k]),
          ),
        );
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.snackBar.open('No se pudieron cargar las inversiones', 'Cerrar', { duration: 4000 });
      },
    });
  }

  /** Total invertido: el saldo del kardex abierto; null si todavía no tiene. */
  invertido(i: Inversion): number | null {
    const k = this.kardexPorInversion().get(String(i.id));
    return k ? Number(k.saldoActual) : null;
  }

  codigoKardex(i: Inversion): string | null {
    return this.kardexPorInversion().get(String(i.id))?.codigo ?? null;
  }

  /** Porcentaje del presupuesto ya invertido (null sin presupuesto o sin kardex). */
  avance(i: Inversion): number | null {
    const presupuesto = Number(i.presupuesto);
    const invertido = this.invertido(i);
    if (!presupuesto || invertido == null) return null;
    return Math.round((invertido / presupuesto) * 100);
  }

  num(v: string | number | null | undefined): number {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  nombreTipo(i: Inversion): string {
    return TIPOS_INVERSION.find((t) => t.valor === i.tipo)?.nombre ?? i.tipo;
  }

  nombreSituacion(i: Inversion): string {
    return ESTADOS_INVERSION.find((e) => e.valor === i.estado)?.nombre ?? i.estado;
  }

  limpiarFiltros(): void {
    this.searchControl.setValue('');
    this.tipoControl.setValue(null);
    this.estadoControl.setValue(null);
  }

  abrirKardex(i: Inversion, kardex?: Kardex): void {
    irAGestionKardex(this.router, {
      tipo: 'INVERSION',
      idInversion: i.id,
      nombreDestinatario: i.nombre,
      subKardex: kardex?.subKardex ?? undefined,
    });
  }

  abrirFormulario(inversion?: Inversion): void {
    this.dialog
      .open(InversionFormDialogComponent, {
        data: { inversion: inversion ?? null },
        width: '720px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((guardada) => {
        if (guardada) this.cargar();
      });
  }

  cambiarEstado(i: Inversion): void {
    const activar = !i.activo;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: activar ? 'Activar inversión' : 'Dar de baja la inversión',
          message: activar
            ? `¿Confirmas activar "${i.nombre}"?`
            : `¿Confirmas dar de baja "${i.nombre}"? Su kardex se conserva, pero ya no se le podrán imputar nuevos pagos.`,
          confirmLabel: activar ? 'Activar' : 'Dar de baja',
          cancelLabel: 'Cancelar',
          tone: activar ? 'default' : 'danger',
          icon: activar ? 'check_circle_outline' : 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.parametricasService.cambiarEstadoInversion(i.id, activar).subscribe({
          next: () => {
            this.snackBar.open(activar ? 'Inversión activada' : 'Inversión dada de baja', 'Cerrar', {
              duration: 3000,
            });
            this.cargar();
          },
          error: (err) =>
            this.snackBar.open(err?.error?.message ?? 'No se pudo cambiar el estado', 'Cerrar', {
              duration: 4000,
            }),
        });
      });
  }
}
