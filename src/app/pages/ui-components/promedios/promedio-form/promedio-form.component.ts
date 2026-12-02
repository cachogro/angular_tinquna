// src/app/pages/ui-components/promedios/promedio-form/promedio-form.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import {
  CodificacionCatalogo,
  nombreProveedorRecepcion,
} from '../../models/registro-mineral.models';
import {
  EstadoDisponibles,
  PromedioMineral,
  ValorizacionDisponible,
} from '../../models/promedio-mineral.models';
import { PromedioMineralService } from '../../services/promedio-mineral.service';
import { RegistroMineralService } from '../../services/registro-mineral.service';
import {
  FilaSinRegistroUI,
  PromedioSinRegistroDialogComponent,
  PromedioSinRegistroDialogData,
} from '../promedio-sin-registro-dialog/promedio-sin-registro-dialog.component';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { fechaBoliviaAInputDate } from '../../../../shared/utils/fecha-bolivia.util';
import { formatFechaIso } from '../../../contabilidad/components/personal-interno.util';

import { fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';
/** Fila de la tabla de seleccionadas: del sistema o sin registro (manualIdx). */
type FilaTabla = ValorizacionDisponible & {
  manualIdx?: number;
  tipoManual?: 'historica' | 'anterior';
};

interface LeyPreview {
  idMineral: string;
  mineral: string;
  unidad: string;
  ley: number;
  pesoBase: number;
}

@Component({
  selector: 'app-promedio-form',
  standalone: true,
  imports: [
    MayusculasDirective,
    FechaInputDirective,
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatTooltipModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatTableModule,
    MatPaginatorModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './promedio-form.component.html',
  styleUrl: './promedio-form.component.scss',
})
export class PromedioFormComponent implements OnInit {
  private readonly service = inject(PromedioMineralService);
  private readonly registroService = inject(RegistroMineralService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = inject(MatDialog);

  /** Sin `:id` en la ruta -> crear. Con `:id` -> editar. */
  private readonly idPromedio = this.route.snapshot.paramMap.get('id');
  readonly editando = !!this.idPromedio;
  readonly promedio = signal<PromedioMineral | null>(null);
  readonly cargandoPromedio = signal(this.editando);
  readonly columnas = [
    'sel',
    'codigo',
    'proveedor',
    'sacos',
    'peso',
    'humedad',
    'leyes',
    'monto',
    'estado',
  ];
  readonly columnasSel = [
    'codigo',
    'proveedor',
    'sacos',
    'peso',
    'humedad',
    'leyes',
    'monto',
    'estado',
    'quitar',
  ];

  readonly codificaciones = signal<CodificacionCatalogo[]>([]);
  readonly disponibles = signal<ValorizacionDisponible[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  pageIndex = 0;
  pageSize = 10;

  /** Selección que sobrevive a cambios de página y de filtros. */
  readonly seleccion = signal<Map<string, ValorizacionDisponible>>(new Map());

  /** Valorizaciones sin registro (históricas / anteriores al sistema),
   *  cargadas a mano. No tocan kardex ni caja; se mandan siempre completas. */
  readonly sinRegistro = signal<FilaSinRegistroUI[]>([]);

  readonly seleccionadas = computed<FilaTabla[]>(() => [
    ...this.seleccion().values(),
    ...this.sinRegistro().map((f, i) => this.aFilaTabla(f, i)),
  ]);


  /** Codificación del promedio (id): todas sus valorizaciones son de ella y
   *  el código sale de ella (AC-P-01). Se elige primero; no cambia al editar. */
  readonly codificacionControl = new FormControl<string | null>(null);
  readonly idCodificacion = signal<string | null>(null);
  readonly codificacionElegida = computed(
    () => this.codificaciones().find((c) => c.id === this.idCodificacion()) ?? null,
  );
  /** Vista previa del código del nuevo promedio (ej. AC-P-02). */
  readonly codigoPreview = signal<string | null>(null);
  /** Promedio antiguo que mezcla codificaciones (sin codificación propia). */
  readonly esAntiguoMezclado = computed(
    () => this.editando && !!this.promedio() && !this.promedio()!.idCodificacion,
  );
  /** Ya se puede elegir valorizaciones (hay codificación o es antiguo). */
  readonly puedeElegir = computed(() => !!this.idCodificacion() || this.esAntiguoMezclado());
  readonly estadoControl = new FormControl<EstadoDisponibles>('ambas');
  readonly searchControl = new FormControl('');
  readonly descripcionControl = new FormControl('', { nonNullable: true });
  readonly fechaControl = new FormControl<Date | null>(fechaPropuesta());

  readonly totalKg = computed(() =>
    this.seleccionadas().reduce((s, f) => s + f.pesoKg, 0),
  );
  readonly totalMonto = computed(() =>
    this.seleccionadas().reduce((s, f) => s + (f.valorNetoVentaBolivianos ?? 0), 0),
  );
  readonly totalSacos = computed(() =>
    this.seleccionadas().reduce((s, f) => s + (f.numeroSacos ?? 0), 0),
  );
  /** Filas ya incluidas en un promedio guardado no traen `leyes` (el detalle
   *  del back no las devuelve): la vista previa las deja fuera. */
  readonly sinLeyes = computed(
    () => [...this.seleccion().values()].filter((f) => f.leyes.length === 0).length,
  );

  /** Σ(humedad × peso) / Σ(peso), solo con las filas que tienen humedad. */
  readonly humedadPromedio = computed<number | null>(() => {
    let sp = 0;
    let peso = 0;
    for (const f of this.seleccionadas()) {
      if (f.humedadPorcentaje == null) continue;
      sp += Number(f.humedadPorcentaje) * f.pesoKg;
      peso += f.pesoKg;
    }
    return peso ? sp / peso : null;
  });

  /** Σ(ley × peso) / Σ(peso) por mineral — igual que el SUMPRODUCT/SUM del Excel. */
  readonly preview = computed<LeyPreview[]>(() => {
    const acc = new Map<string, LeyPreview & { sp: number }>();
    for (const f of this.seleccionadas()) {
      for (const l of f.leyes) {
        const a = acc.get(l.idMineral) ?? {
          idMineral: l.idMineral,
          mineral: l.mineral,
          unidad: l.unidad,
          ley: 0,
          pesoBase: 0,
          sp: 0,
        };
        a.sp += l.ley * f.pesoKg;
        a.pesoBase += f.pesoKg;
        acc.set(l.idMineral, a);
      }
    }
    return [...acc.values()].map((a) => ({
      idMineral: a.idMineral,
      mineral: a.mineral,
      unidad: a.unidad,
      pesoBase: a.pesoBase,
      ley: a.pesoBase ? a.sp / a.pesoBase : 0,
    }));
  });

  ngOnInit(): void {
    this.codificacionControl.valueChanges.subscribe((id) => this.cambiarCodificacion(id));
    this.estadoControl.valueChanges.subscribe(() => this.reiniciar());
    this.searchControl.valueChanges
      .pipe(debounceTime(400), distinctUntilChanged())
      .subscribe(() => this.reiniciar());
    // Al crear, no se listan valorizaciones hasta elegir la codificación.
    if (!this.editando) this.cargar();

    this.registroService.getAllCodificaciones().subscribe({
      next: (cods) => this.codificaciones.set(cods),
      error: () =>
        this.snackBar.open(
          'No se pudieron cargar las codificaciones',
          'Cerrar',
          { duration: 4000 },
        ),
    });


    // El listado no trae `detalles`: se pide el promedio completo.
    if (this.idPromedio) {
      this.service.obtener(this.idPromedio).subscribe({
        next: (p) => {
          this.precargar(p);
          this.cargandoPromedio.set(false);
        },
        error: (err) => {
          this.snackBar.open(
            err?.error?.message ?? 'No se pudo cargar el promedio',
            'Cerrar',
            { duration: 4000 },
          );
          this.cancelar();
        },
      });
    }
  }

  private precargar(p: PromedioMineral): void {
    this.promedio.set(p);
    // La codificación de un promedio no cambia.
    this.idCodificacion.set(p.idCodificacion ?? null);
    this.codificacionControl.setValue(p.idCodificacion ?? null, { emitEvent: false });
    this.codificacionControl.disable({ emitEvent: false });
    this.cargar();
    {
      this.descripcionControl.setValue(p.descripcion ?? '');
      this.fechaControl.setValue(fechaBoliviaAInputDate(p.fecha));
      const map = new Map<string, ValorizacionDisponible>();
      const manuales: FilaSinRegistroUI[] = [];
      for (const d of p.detalles ?? []) {
        if (!d.idValorizacion) {
          manuales.push({
            tipo: d.idPagoValorizacion ? 'anterior' : 'historica',
            idPagoValorizacion: d.idPagoValorizacion ?? undefined,
            codigoOperacion: d.codigoOperacion ?? '',
            nombreReferencia: d.nombreReferencia ?? '',
            montoPagado: Number(d.valorNetoVentaBolivianos ?? 0),
            numeroSacos: d.numeroSacos ?? undefined,
            pesoKilogramos: Number(d.pesoKilogramos) || undefined,
            humedadPorcentaje:
              d.humedadPorcentaje != null ? Number(d.humedadPorcentaje) : undefined,
            leyes: (d.leyes ?? []).map((l) => ({ ...l, ley: Number(l.ley) })),
            observaciones: d.observaciones ?? undefined,
          });
          continue;
        }
        const rec = d.valorizacion?.recepcionMineral;
        map.set(d.idValorizacion, {
          idValorizacion: d.idValorizacion,
          codigoOperacion: rec?.codigoOperacion ?? `#${d.idValorizacion}`,
          codificacion:
            d.valorizacion?.codificacionValorizacion?.codigo ??
            rec?.codificacion?.codigo ??
            '',
          codificacionRecepcion: rec?.codificacion?.codigo ?? null,
          proveedor: nombreProveedorRecepcion(rec),
          numeroSacos: d.numeroSacos,
          pesoKg: Number(d.pesoKilogramos),
          valorNetoVentaBolivianos: Number(d.valorNetoVentaBolivianos ?? 0),
          humedadPorcentaje:
            d.humedadPorcentaje != null ? Number(d.humedadPorcentaje) : null,
          leyes: [],
          idEstadoValorizacion: 0,
          estadoValorizacion: '',
          entregado: false,
          fechaValorizacion: '',
        });
      }
      this.seleccion.set(map);
      this.sinRegistro.set(manuales);
    }
  }

  private reiniciar(): void {
    this.pageIndex = 0;
    this.cargar();
  }

  /** Al elegir otra codificación se vacía lo seleccionado (era de la otra). */
  private cambiarCodificacion(id: string | null): void {
    const habia = this.seleccion().size + this.sinRegistro().length;
    if (habia && id !== this.idCodificacion()) {
      this.seleccion.set(new Map());
      this.sinRegistro.set([]);
      this.snackBar.open(
        'Se quitaron las valorizaciones elegidas: un promedio junta solo lotes de una misma codificación.',
        'Cerrar',
        { duration: 5000 },
      );
    }
    this.idCodificacion.set(id);
    this.codigoPreview.set(null);
    if (id && !this.editando) {
      this.service.siguienteCodigo(id).subscribe({
        next: (r) => this.codigoPreview.set(r.codigo),
        error: () => this.codigoPreview.set(null),
      });
    }
    this.reiniciar();
  }

  cargar(): void {
    // Sin codificación se listan todas: así se puede buscar un lote por su
    // número (p. ej. 2112) sin saber antes cómo se codificó.
    if (!this.puedeElegir()) {
      this.disponibles.set([]);
      this.total.set(0);
      return;
    }
    this.cargando.set(true);
    this.service
      .disponibles({
        idCodificacion: this.idCodificacion() ? Number(this.idCodificacion()) : undefined,
        estado: this.estadoControl.value ?? 'ambas',
        busqueda: this.searchControl.value?.trim() || undefined,
        page: this.pageIndex + 1,
        limit: this.pageSize,
      })
      .subscribe({
        next: (res) => {
          this.disponibles.set(res.data);
          this.total.set(res.total);
          this.cargando.set(false);
        },
        error: (err) => {
          this.cargando.set(false);
          this.disponibles.set([]);
          this.total.set(0);
          this.snackBar.open(
            err?.error?.message ?? 'No se pudieron cargar las valorizaciones',
            'Cerrar',
            { duration: 4000 },
          );
        },
      });
  }

  onPageChange(e: PageEvent): void {
    this.pageIndex = e.pageIndex;
    this.pageSize = e.pageSize;
    this.cargar();
  }

  // ---------- Selección ----------

  estaSeleccionada(f: ValorizacionDisponible): boolean {
    return this.seleccion().has(f.idValorizacion);
  }

  toggle(f: ValorizacionDisponible): void {
    const m = new Map(this.seleccion());
    if (m.has(f.idValorizacion)) m.delete(f.idValorizacion);
    else m.set(f.idValorizacion, f);
    this.seleccion.set(m);
  }

  quitar(f: FilaTabla): void {
    if (f.manualIdx !== undefined) {
      this.sinRegistro.update((l) => l.filter((_, i) => i !== f.manualIdx));
      return;
    }
    const m = new Map(this.seleccion());
    m.delete(f.idValorizacion);
    this.seleccion.set(m);
  }

  paginaCompleta(): boolean {
    const d = this.disponibles();
    return d.length > 0 && d.every((f) => this.estaSeleccionada(f));
  }

  paginaParcial(): boolean {
    const d = this.disponibles();
    return !this.paginaCompleta() && d.some((f) => this.estaSeleccionada(f));
  }

  togglePagina(): void {
    const m = new Map(this.seleccion());
    const marcar = !this.paginaCompleta();
    for (const f of this.disponibles()) {
      if (marcar) m.set(f.idValorizacion, f);
      else m.delete(f.idValorizacion);
    }
    this.seleccion.set(m);
  }

  // ---------- Sin registro ----------

  /** Abre el diálogo para agregar (sin fila) o editar una sin registro. */
  abrirSinRegistro(f?: FilaTabla): void {
    const actual =
      f?.manualIdx !== undefined ? this.sinRegistro()[f.manualIdx] : undefined;
    const otras = this.sinRegistro().filter((x) => x !== actual);
    const data: PromedioSinRegistroDialogData = {
      codificacion: this.codificacionElegida()?.codigo ?? null,
      fila: actual,
      idPromedio: this.idPromedio,
      idsPagoUsados: otras
        .map((x) => x.idPagoValorizacion)
        .filter((x): x is string => !!x),
      codigosUsados: [
        ...otras.map((x) => x.codigoOperacion),
        ...[...this.seleccion().values()].map((x) => x.codigoOperacion),
      ],
    };
    this.dialog
      .open<PromedioSinRegistroDialogComponent, PromedioSinRegistroDialogData, FilaSinRegistroUI>(
        PromedioSinRegistroDialogComponent,
        { data, width: '680px', maxWidth: '96vw', autoFocus: false },
      )
      .afterClosed()
      .subscribe((fila) => {
        if (!fila) return;
        this.sinRegistro.update((l) =>
          actual ? l.map((x) => (x === actual ? fila : x)) : [...l, fila],
        );
      });
  }

  private aFilaTabla(f: FilaSinRegistroUI, i: number): FilaTabla {
    return {
      manualIdx: i,
      tipoManual: f.tipo,
      idValorizacion: 'sr-' + i,
      codigoOperacion: f.codigoOperacion,
      codificacion: '',
      codificacionRecepcion: null,
      proveedor: f.nombreReferencia,
      numeroSacos: f.numeroSacos ?? null,
      pesoKg: f.pesoKilogramos ?? 0,
      valorNetoVentaBolivianos: f.montoPagado,
      humedadPorcentaje: f.humedadPorcentaje ?? null,
      // Sin peso, sus leyes no entran al ponderado.
      leyes: (f.pesoKilogramos ? f.leyes : []).map((l) => ({
        idMineral: l.idMineral,
        mineral: l.mineral ?? '',
        ley: l.ley,
        unidad: l.unidad ?? '%',
      })),
      idEstadoValorizacion: 0,
      estadoValorizacion: f.tipo === 'anterior' ? 'ANTERIOR AL SISTEMA' : 'SIN REGISTRO',
      entregado: false,
      fechaValorizacion: '',
    };
  }

  // ---------- Guardar ----------

  guardar(): void {
    if (this.seleccionadas().length === 0 || this.guardando()) return;
    if (!this.editando && !this.idCodificacion()) {
      this.snackBar.open('Elige primero la codificación del promedio.', 'Cerrar', { duration: 4000 });
      return;
    }
    this.guardando.set(true);

    const body = {
      idCodificacion: this.editando ? undefined : this.idCodificacion() ?? undefined,
      descripcion: this.descripcionControl.value.trim() || undefined,
      fecha: this.fechaControl.value
        ? formatFechaIso(this.fechaControl.value)
        : undefined,
      idsValorizacion: [...this.seleccion().keys()],
      sinRegistro: this.sinRegistro().map((f) =>
        f.idPagoValorizacion
          ? {
              idPagoValorizacion: f.idPagoValorizacion,
              numeroSacos: f.numeroSacos,
              pesoKilogramos: f.pesoKilogramos,
              humedadPorcentaje: f.humedadPorcentaje,
              leyes: f.leyes.map((l) => ({ idMineral: l.idMineral, ley: l.ley, unidad: l.unidad })),
              observaciones: f.observaciones,
            }
          : {
              codigoOperacion: f.codigoOperacion,
              nombreReferencia: f.nombreReferencia || undefined,
              montoPagado: f.montoPagado,
              numeroSacos: f.numeroSacos,
              pesoKilogramos: f.pesoKilogramos,
              humedadPorcentaje: f.humedadPorcentaje,
              leyes: f.leyes.map((l) => ({ idMineral: l.idMineral, ley: l.ley, unidad: l.unidad })),
              observaciones: f.observaciones,
            },
      ),
    };

    const req = this.idPromedio
      ? this.service.actualizar(this.idPromedio, body)
      : this.service.crear(body);

    req.subscribe({
      next: (res) => {
        this.guardando.set(false);
        this.snackBar.open(
          (this.editando
            ? `Promedio ${res.codigo} actualizado`
            : `Promedio ${res.codigo} creado`) +
            (res.codigoLote ? ` · Lote ${res.codigoLote}` : ''),
          'Cerrar',
          { duration: 3500 },
        );
        this.cancelar();
      },
      error: (err) => {
        this.guardando.set(false);
        const msg = err?.error?.message;
        this.snackBar.open(
          (Array.isArray(msg) ? msg.join(', ') : msg) ??
            'No se pudo guardar el promedio',
          'Cerrar',
          { duration: 6000 },
        );
        // Si otra persona tomó alguna valorización, refrescar la lista.
        if (err?.status === 400) this.cargar();
      },
    });
  }

  cancelar(): void {
    this.router.navigate(['/ui-components/promedios']);
  }

  // ---------- Presentación ----------

  numFmt(n: number | null | undefined): string {
    return n == null ? '—' : String(n);
  }
}
