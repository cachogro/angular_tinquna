import { Component, computed, input, output } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { diaCalendarioBolivia } from 'src/app/shared/utils/fecha-bolivia.util';
import { EventoAgenda } from '../models/agenda.models';
import { textoDiaCorto, textoHorario, tipoEvento, yaPaso } from '../agenda.util';

/**
 * Una actividad en una lista (agenda, panel principal): casilla para
 * marcarla como hecha, hora, título y a quién va. El color del borde
 * indica el tipo.
 */
@Component({
  selector: 'app-agenda-evento-item',
  imports: [MatCheckboxModule, MatIconModule, MatTooltipModule],
  templateUrl: './agenda-evento-item.component.html',
  styleUrl: './agenda-evento-item.component.scss',
})
export class AgendaEventoItemComponent {
  readonly evento = input.required<EventoAgenda>();
  /** Antepone el día ("Mañana", "jue, 14 nov") a la hora. */
  readonly mostrarDia = input(false);
  /** Resalta en rojo lo que ya pasó sin marcarse como hecho. */
  readonly marcarAtrasado = input(false);
  readonly ocupado = input(false);

  readonly abrir = output<EventoAgenda>();
  readonly alternarHecho = output<EventoAgenda>();

  readonly tipo = computed(() => tipoEvento(this.evento().tipo));
  readonly cancelado = computed(() => this.evento().estado === 'CANCELADO');
  readonly horario = computed(() => textoHorario(this.evento()));
  readonly dia = computed(() => textoDiaCorto(diaCalendarioBolivia(this.evento().fechaInicio)));
  readonly atrasado = computed(
    () =>
      this.marcarAtrasado() &&
      !this.evento().completado &&
      !this.cancelado() &&
      this.evento().tipo !== 'REUNION' &&
      yaPaso(this.evento()),
  );

  textoCasilla(): string {
    return this.evento().completado ? 'Marcar como pendiente' : 'Marcar como hecha';
  }
}
