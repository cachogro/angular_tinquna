import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { catchError, debounceTime, forkJoin, map, of, startWith } from 'rxjs';
import {
  KardexGestionData,
  irAGestionKardex,
} from '../../../contabilidad/kardex/kardex-gestion/kardex-gestion.component';
import {
  TIPOS_KARDEX_ETIQUETAS,
  TOOLTIP_VER_KARDEX,
  etiquetaTipoKardex,
  pestanaTipoKardex,
} from '../../../contabilidad/kardex/kardex-tipos';
import { nombrePersona } from '../../../contabilidad/components/personal-interno.util';
import { Kardex, TipoKardex } from '../../../contabilidad/models/kardex.models';
import { KardexService } from '../../../contabilidad/services/kardex.service';
import { PersonaCI } from '../../models/persona.models';
import { ParametricasService } from '../../services/parametricas.service';
import { PersonaService } from '../../services/persona.service';
import { KardexCodigosComponent } from '../../../contabilidad/components/kardex-codigos/kardex-codigos.component';

/** Actor que representa a la propia empresa (TINKURIKUNA): su gente es
 *  "Personal interno" y él mismo no se lista entre los actores. */
const ID_ACTOR_EMPRESA = '1';

/** Una fila de la búsqueda unificada, venga de donde venga. */
export interface FilaTodos {
  tipo: TipoKardex;
  id: string;
  nombre: string;
  /** CI, NIT o placa/serie. */
  documento: string | null;
  /** N° de CI (solo personas): con él se ubica en su pestaña. */
  ci?: string | null;
  /** Dato que ubica al registro (tipo de actor, actor de la persona...). */
  detalle: string | null;
  activo: boolean;
  /** Kardex abiertos del titular: el principal y sus sub-kardex. */
  kardex: Kardex[];
  /** Datos para abrir su kardex (en personas con kardex en su actor, el del actor). */
  destinoKardex: KardexGestionData;
  /** Texto normalizado donde se busca. */
  indice: string;
}

/** Pedido al contenedor: ir a la pestaña del tipo con la búsqueda puesta. */
export interface IrAPestana {
  tipo: TipoKardex;
  texto: string;
  /** CI de la persona: su pestaña filtra por documento (más preciso que el nombre). */
  ci?: string | null;
}

/**
 * Pestaña "Todos" de Actores y Clientes: busca de una vez en actores,
 * asociados, clientes, laboratorios, inversiones y personal interno, como la
 * pestaña "Todos" de la bandeja de Kardex. Todo se carga una sola vez (son
 * pocos cientos) y se filtra en el navegador, así la búsqueda encuentra por
 * nombre completo, CI/NIT o código de kardex (KA-008). Para editar o ver más
 * datos lleva a la pestaña propia del registro con la búsqueda puesta.
 */
@Component({
  selector: 'app-todos-actores-clientes',
  standalone: true,
  imports: [
    KardexCodigosComponent,
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatTableModule,
    MatTooltipModule,
  ],
  templateUrl: './todos-actores-clientes.component.html',
  styleUrl: './todos-actores-clientes.component.scss',
})
export class TodosActoresClientesComponent implements OnInit {
  private readonly parametricasService = inject(ParametricasService);
  private readonly personaService = inject(PersonaService);
  private readonly kardexService = inject(KardexService);
  private readonly router = inject(Router);

  /** El contenedor cambia de pestaña y pone la búsqueda. */
  readonly irAPestana = output<IrAPestana>();

  readonly displayedColumns = ['tipo', 'nombre', 'kardex', 'documento', 'estado', 'acciones'];
  readonly tipos = TIPOS_KARDEX_ETIQUETAS;
  readonly etiquetaTipo = etiquetaTipoKardex;
  readonly tooltipVerKardex = TOOLTIP_VER_KARDEX;

  readonly cargando = signal(false);
  readonly error = signal(false);
  private readonly filas = signal<FilaTodos[]>([]);

  readonly searchControl = new FormControl('');
  readonly tipoControl = new FormControl<TipoKardex | null>(null);
  readonly estadoControl = new FormControl<string | null>(null); // 'true' | 'false' | null

  private readonly busqueda = toSignal(
    this.searchControl.valueChanges.pipe(debounceTime(250), startWith('')),
    { initialValue: '' },
  );
  private readonly tipo = toSignal(this.tipoControl.valueChanges, { initialValue: null });
  private readonly estado = toSignal(this.estadoControl.valueChanges, { initialValue: null });

  readonly pageIndex = signal(0);
  readonly pageSize = signal(25);

  readonly filtradas = computed(() => {
    // Cada palabra debe aparecer en algún dato (nombre, CI, kardex...).
    const palabras = normalizar(this.busqueda() ?? '').split(' ').filter(Boolean);
    const tipo = this.tipo();
    const estado = this.estado();
    return this.filas().filter(
      (f) =>
        (!tipo || f.tipo === tipo) &&
        (estado === null || String(f.activo) === estado) &&
        palabras.every((p) => f.indice.includes(p)),
    );
  });

  readonly pagina = computed(() => {
    const inicio = this.pageIndex() * this.pageSize();
    return this.filtradas().slice(inicio, inicio + this.pageSize());
  });

  ngOnInit(): void {
    this.searchControl.valueChanges.subscribe(() => this.pageIndex.set(0));
    this.tipoControl.valueChanges.subscribe(() => this.pageIndex.set(0));
    this.estadoControl.valueChanges.subscribe(() => this.pageIndex.set(0));
    this.cargar();
  }

  /** Se llama también al volver a la pestaña, para ver lo recién registrado. */
  cargar(): void {
    this.cargando.set(true);
    this.error.set(false);
    forkJoin({
      actores: this.parametricasService
        .listarActoresProductivosMineros({ page: 1, limit: 1000, orderBy: 'id', orderDirection: 'DESC' })
        .pipe(map((r) => r.data ?? []), catchError(() => of([]))),
      personas: this.personaService
        .listarPersonas({ page: 1, limit: 1000, orderBy: 'id', orderDirection: 'DESC' })
        .pipe(map((r) => r.data ?? []), catchError(() => of([]))),
      clientes: this.parametricasService
        .listarClientes({ page: 1, limit: 1000, orderBy: 'id', orderDirection: 'DESC' })
        .pipe(map((r) => r.data ?? []), catchError(() => of([]))),
      laboratorios: this.parametricasService.obtenerLaboratorios().pipe(catchError(() => of([]))),
      inversiones: this.parametricasService.obtenerInversiones().pipe(catchError(() => of([]))),
      kardex: this.kardexService
        .listar({ estado: 'ABIERTO', limit: 5000 })
        .pipe(map((r) => r.data ?? []), catchError(() => of([]))),
    }).subscribe({
      next: (d) => {
        this.filas.set(this.armarFilas(d));
        this.cargando.set(false);
      },
      error: () => {
        this.error.set(true);
        this.cargando.set(false);
      },
    });
  }

  onPageChange(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
  }

  limpiarFiltros(): void {
    this.searchControl.setValue('');
    this.tipoControl.setValue(null);
    this.estadoControl.setValue(null);
  }

  abrirKardex(f: FilaTodos, k?: Kardex): void {
    irAGestionKardex(this.router, {
      ...f.destinoKardex,
      subKardex: k?.subKardex ?? undefined,
    });
  }

  verEnPestana(f: FilaTodos): void {
    this.irAPestana.emit({ tipo: f.tipo, texto: f.nombre, ci: f.ci ?? null });
  }

  tooltipPestana(f: FilaTodos): string {
    return `Ver en ${pestanaTipoKardex(f.tipo)} (editar, estado y más datos)`;
  }

  // ---------------------------------------------------------------------------

  private armarFilas(d: {
    actores: any[];
    personas: PersonaCI[];
    clientes: any[];
    laboratorios: any[];
    inversiones: any[];
    kardex: Kardex[];
  }): FilaTodos[] {
    // Kardex abiertos por titular: "TIPO:id" → principal primero, luego sub-kardex.
    const kardexDe = new Map<string, Kardex[]>();
    for (const k of d.kardex) {
      const id =
        k.idActorProductivoMinero ?? k.idPersona ?? k.idCliente ?? k.idLaboratorio ?? k.idInversion;
      if (!id) continue;
      const clave = `${k.tipo}:${id}`;
      kardexDe.set(clave, [...(kardexDe.get(clave) ?? []), k]);
    }
    for (const lista of kardexDe.values()) {
      lista.sort((a, b) => (a.subKardex ?? 0) - (b.subKardex ?? 0));
    }
    const kx = (tipo: TipoKardex, id: string | number) => kardexDe.get(`${tipo}:${id}`) ?? [];

    const filas: FilaTodos[] = [];

    for (const a of d.actores) {
      if (String(a.id) === ID_ACTOR_EMPRESA) continue;
      filas.push(
        this.fila({
          tipo: 'ACTOR',
          id: String(a.id),
          nombre: a.nombre,
          documento: a.nim ? `NIM ${a.nim}` : null,
          detalle: a.tipoActorProductivoMinero?.descripcion ?? null,
          activo: a.activo !== false,
          kardex: kx('ACTOR', a.id),
          destinoKardex: {
            tipo: 'ACTOR',
            idActorProductivoMinero: String(a.id),
            nombreDestinatario: a.nombre,
          },
        }),
      );
    }

    for (const p of d.personas) {
      const actor = p.actorProductivoMinero;
      const idActor = String(actor?.id ?? p.idActorProductivoMinero ?? '');
      const personal = idActor === ID_ACTOR_EMPRESA;
      const tipo: TipoKardex = personal ? 'PERSONAL' : 'ASOCIADO';
      const nombre = nombrePersona(p);
      // Quien entrega a nombre de su actor no tiene kardex propio: el del actor.
      const enActor = !personal && !!p.kardexEnActor && !!actor;
      filas.push(
        this.fila({
          tipo,
          id: String(p.id),
          nombre,
          documento: p.numeroDocumento ? `CI ${p.numeroDocumento}` : null,
          ci: p.numeroDocumento || null,
          detalle: personal ? null : actor?.nombre ?? null,
          activo: p.activo !== false,
          kardex: enActor ? kx('ACTOR', actor!.id) : kx(tipo, p.id),
          destinoKardex: enActor
            ? {
                tipo: 'ACTOR',
                idActorProductivoMinero: String(actor!.id),
                nombreDestinatario: actor!.nombre,
              }
            : { tipo, idPersona: String(p.id), nombreDestinatario: nombre },
        }),
      );
    }

    for (const c of d.clientes) {
      filas.push(
        this.fila({
          tipo: 'CLIENTE',
          id: String(c.id),
          nombre: c.nombre,
          documento: c.nit ? `NIT ${c.nit}` : null,
          detalle: null,
          activo: c.activo !== false,
          kardex: kx('CLIENTE', c.id),
          destinoKardex: { tipo: 'CLIENTE', idCliente: String(c.id), nombreDestinatario: c.nombre },
        }),
      );
    }

    for (const l of d.laboratorios) {
      filas.push(
        this.fila({
          tipo: 'LABORATORIO',
          id: String(l.id),
          nombre: l.nombre,
          documento: l.nit ? `NIT ${l.nit}` : null,
          detalle: null,
          activo: l.activo !== false,
          kardex: kx('LABORATORIO', l.id),
          destinoKardex: {
            tipo: 'LABORATORIO',
            idLaboratorio: String(l.id),
            nombreDestinatario: l.nombre,
          },
        }),
      );
    }

    for (const i of d.inversiones) {
      filas.push(
        this.fila({
          tipo: 'INVERSION',
          id: String(i.id),
          nombre: i.nombre,
          documento: i.placaSerie || null,
          detalle: null,
          activo: i.activo !== false,
          kardex: kx('INVERSION', i.id),
          destinoKardex: { tipo: 'INVERSION', idInversion: String(i.id), nombreDestinatario: i.nombre },
        }),
      );
    }

    return filas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  private fila(f: Omit<FilaTodos, 'indice'>): FilaTodos {
    const indice = normalizar(
      [f.nombre, f.documento, f.detalle, ...f.kardex.map((k) => `${k.codigo} ${k.descripcion ?? ''}`)]
        .filter(Boolean)
        .join(' '),
    );
    return { ...f, indice };
  }
}

/** Minúsculas y sin tildes, para buscar "jose" y encontrar "JOSÉ". */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
