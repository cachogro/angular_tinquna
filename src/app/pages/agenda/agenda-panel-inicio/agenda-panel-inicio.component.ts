import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MaterialModule } from 'src/app/material.module';
import { EventoAgenda, NotificacionAgenda, ResumenAgenda } from '../models/agenda.models';
import { AgendaService } from '../services/agenda.service';
import { AgendaNotificacionesService } from '../services/agenda-notificaciones.service';
import { AgendaEventoItemComponent } from '../agenda-evento-item/agenda-evento-item.component';
import { abrirDetalleEvento, abrirNuevoEvento } from '../agenda-dialogos.util';
import { hoyBolivia, iconoNotificacion, textoFechaLarga, textoNotificacion } from '../agenda.util';

type Pestana = 'hoy' | 'proximos' | 'atrasados';

/**
 * "Tu agenda" en el panel principal: lo de hoy, la semana y lo atrasado,
 * más las novedades que le programaron. Lo ve cualquier usuario.
 */
@Component({
  selector: 'app-agenda-panel-inicio',
  imports: [MaterialModule, RouterLink, AgendaEventoItemComponent],
  templateUrl: './agenda-panel-inicio.component.html',
  styleUrl: './agenda-panel-inicio.component.scss',
})
export class AgendaPanelInicioComponent implements OnInit {
  private readonly agendaService = inject(AgendaService);
  private readonly notificaciones = inject(AgendaNotificacionesService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly datos = signal<ResumenAgenda | null>(null);
  readonly error = signal(false);
  readonly pestana = signal<Pestana>('hoy');
  readonly marcando = signal<string | null>(null);
  readonly hoyTexto = textoFechaLarga(hoyBolivia());

  /** Novedades sin leer (lo nuevo, cambiado o cancelado por otra persona). */
  readonly novedades = computed(() =>
    this.notificaciones
      .items()
      .filter((n) => n.clase !== 'RECORDATORIO')
      .slice(0, 3),
  );
  readonly totalNovedades = computed(
    () => this.notificaciones.items().filter((n) => n.clase !== 'RECORDATORIO').length,
  );

  readonly lista = computed<EventoAgenda[]>(() => {
    const d = this.datos();
    if (!d) return [];
    return this.pestana() === 'hoy' ? d.hoy : this.pestana() === 'proximos' ? d.proximos : d.atrasados;
  });

  readonly saludo = computed(() => {
    const d = this.datos();
    if (!d) return '';
    const p = d.pendientesHoy;
    if (!d.hoy.length) return 'Hoy no tienes nada programado.';
    if (!p) return '¡Terminaste todo lo de hoy!';
    return `Tienes ${p} ${p === 1 ? 'pendiente' : 'pendientes'} para hoy.`;
  });

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.error.set(false);
    this.agendaService.resumen().subscribe({
      next: (d) => {
        this.datos.set(d);
        // Si hoy está vacío pero hay atrasadas, se muestran primero.
        if (!d.hoy.length && d.atrasados.length && this.pestana() === 'hoy') this.pestana.set('atrasados');
      },
      error: () => this.error.set(true),
    });
  }

  nueva(): void {
    abrirNuevoEvento(this.dialog, {
      puedeProgramarEquipo: !!this.datos()?.puedeProgramarEquipo,
    }).subscribe((creado) => {
      if (creado) this.cargar();
    });
  }

  abrir(id: string): void {
    abrirDetalleEvento(this.dialog, id, !!this.datos()?.puedeProgramarEquipo).subscribe((cambio) => {
      if (cambio) this.cargar();
    });
  }

  alternarHecho(e: EventoAgenda): void {
    this.marcando.set(e.id);
    this.agendaService.completar(e.id, !e.completado).subscribe({
      next: (act) => {
        this.marcando.set(null);
        const cambiar = (l: EventoAgenda[]) => l.map((x) => (x.id === act.id ? act : x));
        this.datos.update((d) =>
          d
            ? {
                ...d,
                hoy: cambiar(d.hoy),
                proximos: cambiar(d.proximos),
                atrasados: cambiar(d.atrasados),
                pendientesHoy: cambiar(d.hoy).filter((x) => !x.completado).length,
              }
            : d,
        );
        if (act.completado) this.snackBar.open('¡Bien! Marcada como hecha.', 'Cerrar', { duration: 2000 });
      },
      error: (err: HttpErrorResponse) => {
        this.marcando.set(null);
        this.snackBar.open(err.error?.message || 'No se pudo marcar.', 'Cerrar', { duration: 4000 });
      },
    });
  }

  marcarNovedadesLeidas(): void {
    this.notificaciones.marcarLeidas(
      this.notificaciones
        .items()
        .filter((n) => n.clase !== 'RECORDATORIO')
        .map((n) => n.idEvento),
    );
  }

  textoNovedad(n: NotificacionAgenda): string {
    return textoNotificacion(n);
  }

  iconoNovedad(n: NotificacionAgenda): string {
    return iconoNotificacion(n);
  }
}
