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
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { debounceTime, startWith } from 'rxjs';
import {
  KardexGestionData,
  irAGestionKardex,
} from '../../contabilidad/kardex/kardex-gestion/kardex-gestion.component';
import { LaboratorioFormDialogComponent } from '../parametricas/laboratorio/laboratorio-form-dialog.component';
import { Laboratorio } from '../parametricas/models/parametricas.models';
import { ParametricasService } from '../services/parametricas.service';
import {
  ServicioLaboratorio,
  ServiciosLaboratorio,
} from '../../ui-components/models/registro-mineral.models';
import { RegistroMineralService } from '../../ui-components/services/registro-mineral.service';
import { KardexCodigosComponent } from '../../contabilidad/components/kardex-codigos/kardex-codigos.component';
import { kardexAbiertosPorTitular } from '../../contabilidad/components/kardex-codigos/kardex-por-titular.util';
import { Kardex } from '../../contabilidad/models/kardex.models';
import { KardexService } from '../../contabilidad/services/kardex.service';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
  'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/**
 * Bandeja de laboratorios dentro de "Actores productivos y clientes": desde
 * acá se abre su kardex (tipo 'LABORATORIO', código KL-…). Son pocos (~10),
 * así que el back los devuelve todos y el filtro se hace en el front. El alta,
 * edición y baja siguen en `LaboratorioFormDialogComponent`. Cada fila
 * muestra cuántos servicios hizo en el período: muestras (una por recepción)
 * y remuestreos (los paga la empresa); sin precio por ahora.
 */
@Component({
  selector: 'app-laboratorios-kardex',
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
  templateUrl: './laboratorios-kardex.component.html',
  styleUrl: '../clientes-compradores/clientes-compradores.component.scss',
})
export class LaboratoriosKardexComponent implements OnInit {
  private readonly parametricasService = inject(ParametricasService);
  private readonly registroMineralService = inject(RegistroMineralService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  readonly displayedColumns = [
    'idRegistro', 'laboratorio',
    'kardex',
    'muestras',
    'remuestreos',
    'total',
    'estado',
    'acciones',
  ];

  readonly meses = MESES;
  readonly anios = Array.from(
    { length: 4 },
    (_, i) => new Date().getFullYear() - i,
  );
  /** Período de los conteos: año + mes (mes null = todo el año; año null = todo). */
  readonly anioControl = new FormControl<number | null>(new Date().getFullYear());
  readonly mesControl = new FormControl<number | null>(new Date().getMonth() + 1);

  readonly servicios = signal<ServiciosLaboratorio | null>(null);
  readonly cargandoServicios = signal(false);
  private readonly serviciosPorId = computed(
    () =>
      new Map(
        (this.servicios()?.laboratorios ?? []).map((s) => [s.idLaboratorio, s]),
      ),
  );

  servicio(l: Laboratorio): ServicioLaboratorio | undefined {
    return this.serviciosPorId().get(String(l.id));
  }

  readonly loading = this.parametricasService.cargandoLaboratorios;

  readonly searchControl = new FormControl('');
  readonly estadoControl = new FormControl<string | null>(null); // 'true' | 'false' | null

  private readonly busqueda = toSignal(
    this.searchControl.valueChanges.pipe(debounceTime(300), startWith('')),
    { initialValue: '' },
  );
  private readonly estado = toSignal(this.estadoControl.valueChanges, {
    initialValue: null,
  });

  readonly laboratorios = computed<Laboratorio[]>(() => {
    const texto = (this.busqueda() ?? '').trim().toUpperCase();
    const estado = this.estado();
    return this.parametricasService
      .laboratorios()
      .filter(
        (l) => !texto || l.nombre.toUpperCase().includes(texto) || String(l.id) === texto,
      )
      .filter((l) => estado === null || String(l.activo) === estado);
  });

  private readonly kardexService = inject(KardexService);
  /** Kardex abiertos de cada titular: principal y sub-kardex (columna Kardex). */
  readonly kardexPorTitular = signal(new Map<string, Kardex[]>());

  kardexDe(fila: { id: string | number }): Kardex[] {
    return this.kardexPorTitular().get(String(fila.id)) ?? [];
  }

  private cargarKardexTitulares(): void {
    kardexAbiertosPorTitular(this.kardexService, 'LABORATORIO', 'idLaboratorio').subscribe((mapa) =>
      this.kardexPorTitular.set(mapa),
    );
  }

  ngOnInit(): void {
    this.cargarKardexTitulares();
    this.parametricasService.cargarLaboratorios();
    this.anioControl.valueChanges.subscribe((anio) => {
      if (!anio) this.mesControl.setValue(null, { emitEvent: false });
      this.cargarServicios();
    });
    this.mesControl.valueChanges.subscribe(() => this.cargarServicios());
    this.cargarServicios();
  }

  cargarServicios(): void {
    const anio = this.anioControl.value;
    const mes = this.mesControl.value;
    // Sin mes, el año completo como rango explícito (el back pide mes o semana
    // junto con el año).
    const filtros = !anio
      ? {}
      : mes
        ? { anio, mes }
        : { fechaDesde: `${anio}-01-01`, fechaHasta: `${anio}-12-31` };
    this.cargandoServicios.set(true);
    this.registroMineralService.serviciosLaboratorio(filtros).subscribe({
      next: (res) => {
        this.servicios.set(res);
        this.cargandoServicios.set(false);
      },
      error: () => {
        this.servicios.set(null);
        this.cargandoServicios.set(false);
      },
    });
  }

  limpiarFiltros(): void {
    this.searchControl.setValue('');
    this.estadoControl.setValue(null);
  }

  abrirKardex(laboratorio: Laboratorio, kardex?: Kardex): void {
    const data: KardexGestionData = {
      tipo: 'LABORATORIO',
      idLaboratorio: laboratorio.id,
      nombreDestinatario: laboratorio.nombre,
      subKardex: kardex?.subKardex ?? undefined,
    };
    irAGestionKardex(this.router, data);
  }

  /** Alta / edición / baja: el diálogo de laboratorios ya lo resuelve y
   *  refresca el listado compartido del servicio. */
  gestionarLaboratorios(): void {
    this.dialog
      .open(LaboratorioFormDialogComponent, {
        width: '800px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe(() => this.parametricasService.cargarLaboratorios());
  }
}
