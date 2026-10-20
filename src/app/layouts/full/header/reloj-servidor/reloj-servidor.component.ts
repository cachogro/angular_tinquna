import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
} from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { HoraServidorService } from 'src/app/services/hora-servidor.service';

/** Fecha y hora del servidor en la barra superior. */
@Component({
  selector: 'app-reloj-servidor',
  imports: [MatTooltipModule],
  templateUrl: './reloj-servidor.component.html',
  styleUrl: './reloj-servidor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelojServidorComponent implements OnInit {
  private readonly hora = inject(HoraServidorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sincronizado = this.hora.sincronizado;

  /** "martes, 20 de octubre de 2026" */
  readonly fecha = computed(() =>
    new Intl.DateTimeFormat('es-BO', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: this.hora.zonaHoraria(),
    }).format(this.hora.ahora()),
  );

  /** "20/10/2026" para pantallas chicas */
  readonly fechaCorta = computed(() =>
    new Intl.DateTimeFormat('es-BO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: this.hora.zonaHoraria(),
    }).format(this.hora.ahora()),
  );

  readonly horaMinutos = computed(() => {
    const partes = new Intl.DateTimeFormat('es-BO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: this.hora.zonaHoraria(),
    }).formatToParts(this.hora.ahora());
    const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '00';
    return { h: valor('hour'), m: valor('minute') };
  });

  readonly ayuda = computed(() =>
    this.sincronizado()
      ? `Hora del servidor (${this.hora.zonaHoraria()})`
      : 'Sin conexión con el servidor: se muestra la hora de este equipo',
  );

  ngOnInit(): void {
    this.hora.iniciar(this.destroyRef);
  }
}
