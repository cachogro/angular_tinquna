import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MaterialModule } from 'src/app/material.module';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { EventoAgenda, FiltroAgenda, TipoEvento } from './models/agenda.models';
import { AgendaService } from './services/agenda.service';
import { AgendaEventoItemComponent } from './agenda-evento-item/agenda-evento-item.component';
import { abrirDetalleEvento, abrirNuevoEvento } from './agenda-dialogos.util';
import {
  TIPOS_EVENTO,
  diasDelEvento,
  hoyBolivia,
  isoBolivia,
  sumarDias,
  textoDia,
  tipoEvento,
} from './agenda.util';

type Vista = 'mes' | 'lista';

interface CeldaDia {
  dia: string;
  numero: number;
  delMes: boolean;
  esHoy: boolean;
  pasado: boolean;
  eventos: EventoAgenda[];
}

interface GrupoDia {
  dia: string;
  titulo: string;
  esHoy: boolean;
  pasado: boolean;
  eventos: EventoAgenda[];
}

const CLAVE_VISTA = 'tk-agenda-vista';
const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

@Component({
  selector: 'app-agenda',
  imports: [MaterialModule, AgendaEventoItemComponent],
  templateUrl: './agenda.component.html',
  styleUrl: './agenda.component.scss',
})
export class AgendaComponent implements OnInit {
  private readonly agendaService = inject(AgendaService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly route = inject(ActivatedRoute);

  readonly puedeProgramarEquipo = tienePermiso(PERMISO.AGENDA_PROGRAMAR_EQUIPO);
  readonly diasSemana = DIAS_SEMANA;
  readonly tipos = TIPOS_EVENTO;

  readonly hoy = signal(hoyBolivia());
  /** Primer día del mes que se ve ("YYYY-MM-01"). */
  readonly mes = signal(hoyBolivia().slice(0, 8) + '01');
  readonly diaSeleccionado = signal(hoyBolivia());
  readonly vista = signal<Vista>(this.vistaInicial());
  readonly filtro = signal<FiltroAgenda>('TODOS');
  readonly ocultarHechas = signal(false);

  readonly eventos = signal<EventoAgenda[]>([]);
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly marcando = signal<string | null>(null);

  readonly tituloMes = computed(() => {
    const [a, m] = this.mes().split('-').map(Number);
    return `${MESES[m - 1]} ${a}`;
  });
  readonly esMesActual = computed(() => this.mes().slice(0, 7) === this.hoy().slice(0, 7));

  /** Lunes anterior (o igual) al 1 del mes. */
  private readonly inicioGrilla = computed(() => {
    const [a, m] = this.mes().split('-').map(Number);
    const diaSemana = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7; // 0 = lunes
    return sumarDias(this.mes(), -diaSemana);
  });

  private readonly visibles = computed(() =>
    this.ocultarHechas() ? this.eventos().filter((e) => !e.completado) : this.eventos(),
  );

  private readonly porDia = computed(() => {
    const mapa = new Map<string, EventoAgenda[]>();
    for (const e of this.visibles()) {
      for (const dia of diasDelEvento(e)) {
        const lista = mapa.get(dia) ?? [];
        lista.push(e);
        mapa.set(dia, lista);
      }
    }
    return mapa;
  });

  readonly semanas = computed<CeldaDia[][]>(() => {
    const semanas: CeldaDia[][] = [];
    const mesClave = this.mes().slice(0, 7);
    const hoy = this.hoy();
    let dia = this.inicioGrilla();
    for (let s = 0; s < 6; s++) {
      const semana: CeldaDia[] = [];
      for (let d = 0; d < 7; d++) {
        semana.push({
          dia,
          numero: Number(dia.slice(8)),
          delMes: dia.slice(0, 7) === mesClave,
          esHoy: dia === hoy,
          pasado: dia < hoy,
          eventos: this.porDia().get(dia) ?? [],
        });
        dia = sumarDias(dia, 1);
      }
      // La sexta fila solo si todavía tiene días del mes.
      if (s === 5 && !semana.some((c) => c.delMes)) break;
      semanas.push(semana);
    }
    return semanas;
  });

  readonly eventosDelDia = computed(() => this.porDia().get(this.diaSeleccionado()) ?? []);
  readonly tituloDia = computed(() => textoDia(this.diaSeleccionado(), this.hoy()));

  /** Vista lista: días del mes con actividades. */
  readonly grupos = computed<GrupoDia[]>(() => {
    const mesClave = this.mes().slice(0, 7);
    const hoy = this.hoy();
    return [...this.porDia().entries()]
      .filter(([dia]) => dia.slice(0, 7) === mesClave)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dia, eventos]) => ({
        dia,
        titulo: textoDia(dia, hoy),
        esHoy: dia === hoy,
        pasado: dia < hoy,
        eventos,
      }));
  });

  readonly resumenMes = computed(() => {
    const mesClave = this.mes().slice(0, 7);
    const delMes = this.eventos().filter((e) =>
      diasDelEvento(e).some((d) => d.slice(0, 7) === mesClave),
    );
    const activos = delMes.filter((e) => e.estado !== 'CANCELADO');
    return {
      total: activos.length,
      pendientes: activos.filter((e) => !e.completado).length,
      equipo: activos.filter((e) => e.alcance !== 'PERSONAL').length,
    };
  });

  ngOnInit(): void {
    const dia = this.route.snapshot.queryParamMap.get('dia');
    if (dia && /^\d{4}-\d{2}-\d{2}$/.test(dia)) {
      this.diaSeleccionado.set(dia);
      this.mes.set(dia.slice(0, 8) + '01');
    }
    this.cargar();
  }

  cargar(): void {
    const desde = this.inicioGrilla();
    const hasta = sumarDias(desde, 42);
    this.cargando.set(true);
    this.error.set(null);
    this.agendaService.listar(isoBolivia(desde), isoBolivia(hasta), this.filtro()).subscribe({
      next: (lista) => {
        this.eventos.set(lista);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.cargando.set(false);
        this.error.set(err.error?.message || 'No se pudo cargar la agenda.');
      },
    });
  }

  // ---- Navegación ----

  moverMes(delta: number): void {
    const [a, m] = this.mes().split('-').map(Number);
    const nuevo = new Date(Date.UTC(a, m - 1 + delta, 1)).toISOString().slice(0, 10);
    this.mes.set(nuevo);
    this.diaSeleccionado.set(nuevo.slice(0, 7) === this.hoy().slice(0, 7) ? this.hoy() : nuevo);
    this.cargar();
  }

  irAHoy(): void {
    this.hoy.set(hoyBolivia());
    this.diaSeleccionado.set(this.hoy());
    if (!this.esMesActual()) {
      this.mes.set(this.hoy().slice(0, 8) + '01');
      this.cargar();
    }
  }

  elegirDia(celda: CeldaDia): void {
    this.diaSeleccionado.set(celda.dia);
    if (!celda.delMes) {
      this.mes.set(celda.dia.slice(0, 8) + '01');
      this.cargar();
    }
  }

  cambiarVista(vista: Vista): void {
    this.vista.set(vista);
    try {
      localStorage.setItem(CLAVE_VISTA, vista);
    } catch {
      // Sin almacenamiento: solo no se recuerda.
    }
  }

  cambiarFiltro(filtro: FiltroAgenda): void {
    this.filtro.set(filtro);
    this.cargar();
  }

  // ---- Acciones ----

  nueva(tipo?: TipoEvento, dia?: string): void {
    abrirNuevoEvento(this.dialog, {
      puedeProgramarEquipo: this.puedeProgramarEquipo(),
      dia: dia ?? (this.diaSeleccionado() >= this.hoy() ? this.diaSeleccionado() : this.hoy()),
      tipo,
    }).subscribe((creado) => {
      if (creado) this.cargar();
    });
  }

  abrir(e: EventoAgenda): void {
    abrirDetalleEvento(this.dialog, e.id, this.puedeProgramarEquipo()).subscribe((cambio) => {
      if (cambio) this.cargar();
    });
  }

  alternarHecho(e: EventoAgenda): void {
    this.marcando.set(e.id);
    this.agendaService.completar(e.id, !e.completado).subscribe({
      next: (act) => {
        this.marcando.set(null);
        this.eventos.update((lista) => lista.map((x) => (x.id === act.id ? act : x)));
      },
      error: (err: HttpErrorResponse) => {
        this.marcando.set(null);
        this.snackBar.open(err.error?.message || 'No se pudo marcar.', 'Cerrar', { duration: 4000 });
      },
    });
  }

  colorTipo(e: EventoAgenda): string {
    return e.estado === 'CANCELADO' ? 'cancelado' : e.tipo.toLowerCase();
  }

  iconoTipo(e: EventoAgenda): string {
    return tipoEvento(e.tipo).icono;
  }

  etiquetaCelda(c: CeldaDia): string {
    const n = c.eventos.length;
    return `${textoDia(c.dia, this.hoy())}${n ? `, ${n} ${n === 1 ? 'actividad' : 'actividades'}` : ''}`;
  }

  private vistaInicial(): Vista {
    try {
      const guardada = localStorage.getItem(CLAVE_VISTA);
      if (guardada === 'mes' || guardada === 'lista') return guardada;
    } catch {
      // Sin almacenamiento.
    }
    // En el celular la lista se lee mejor que la grilla.
    return typeof window !== 'undefined' && window.innerWidth < 700 ? 'lista' : 'mes';
  }
}
