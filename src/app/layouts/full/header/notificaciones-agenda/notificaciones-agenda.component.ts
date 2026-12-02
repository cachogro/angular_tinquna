import { Component, DestroyRef, OnDestroy, OnInit, computed, inject, viewChild } from '@angular/core';
import { MatMenuTrigger } from '@angular/material/menu';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { MaterialModule } from 'src/app/material.module';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { NotificacionAgenda } from 'src/app/pages/agenda/models/agenda.models';
import { AgendaNotificacionesService } from 'src/app/pages/agenda/services/agenda-notificaciones.service';
import { abrirDetalleEvento } from 'src/app/pages/agenda/agenda-dialogos.util';
import { iconoNotificacion, textoNotificacion } from 'src/app/pages/agenda/agenda.util';
import { RevisionContableService } from 'src/app/pages/contabilidad/services/revision-contable.service';
import { ItemRevision } from 'src/app/pages/contabilidad/models/revision-contable.models';
import { abrirDetalleRevision } from 'src/app/pages/contabilidad/revision-contable/revision-dialogos.util';
import { iconoRevision, irAlOrigen, textoMontos } from 'src/app/pages/contabilidad/revision-contable/revision-contable.util';

const TITULO_CLASE: Record<NotificacionAgenda['clase'], string> = {
  RECORDATORIO: 'Recordatorio',
  NUEVO: 'Nueva actividad',
  MODIFICADO: 'Actividad modificada',
  CANCELADO: 'Actividad cancelada',
};

/**
 * Campana de la barra superior: recordatorios que llegaron a su hora y lo
 * que otra persona programó, cambió o canceló. Al llegar algo nuevo muestra
 * un mensaje emergente con "Ver". A los contadores (revisores) además les
 * avisa cuántos movimientos registrados por otros esperan su revisión.
 */
@Component({
  selector: 'app-notificaciones-agenda',
  imports: [MaterialModule, RouterLink],
  templateUrl: './notificaciones-agenda.component.html',
  styleUrl: './notificaciones-agenda.component.scss',
})
export class NotificacionesAgendaComponent implements OnInit, OnDestroy {
  readonly servicio = inject(AgendaNotificacionesService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly puedeProgramarEquipo = tienePermiso(PERMISO.AGENDA_PROGRAMAR_EQUIPO);
  private readonly disparador = viewChild(MatMenuTrigger);
  private readonly router = inject(Router);
  readonly revision = inject(RevisionContableService);

  /** Avisos de la agenda + operaciones por revisar (si es revisor). */
  readonly total = computed(() => this.servicio.noLeidas() + this.revision.pendientes());
  readonly ultimosRevision = computed(() => (this.revision.resumen()?.ultimos ?? []).slice(0, 3));

  ngOnInit(): void {
    this.servicio.iniciar();
    this.revision.iniciar();
    this.revision.nuevas$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ nuevas, resumen }) => {
      const quien = resumen.ultimos[0]?.registradoPor.nombre;
      this.encolar(() => {
        const ref = this.snackBar.open(
          `🧾 ${quien ? quien + ' registró' : 'Se registraron'} ${
            nuevas === 1 ? 'un movimiento nuevo' : nuevas + ' movimientos nuevos'
          }. Hay ${resumen.total} por revisar.`,
          'Revisar',
          { duration: 8000, verticalPosition: 'top', horizontalPosition: 'end' },
        );
        ref.onAction().subscribe(() => this.router.navigate(['/contabilidad/revision-contable']));
        return ref;
      });
    });

    this.servicio.nuevos$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((nuevos) => this.anunciar(nuevos));
    this.servicio.abrir$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((id) => this.abrir(id));
  }

  ngOnDestroy(): void {
    this.servicio.detener();
    this.revision.detener();
  }

  abrirRevision(item: ItemRevision): void {
    this.disparador()?.closeMenu();
    if (!irAlOrigen(this.router, item)) abrirDetalleRevision(this.dialog, item).subscribe();
  }

  irARevision(): void {
    this.disparador()?.closeMenu();
    this.router.navigate(['/contabilidad/revision-contable']);
  }

  iconoRevision = iconoRevision;
  montosRevision = (i: ItemRevision) => textoMontos(i.montos);

  abrir(id: string): void {
    this.disparador()?.closeMenu();
    abrirDetalleEvento(this.dialog, id, this.puedeProgramarEquipo()).subscribe(() => {
      // Abrirlo ya cuenta como leída la novedad; el recordatorio se descarta aparte.
      const n = this.servicio.items().find((x) => x.idEvento === id);
      if (n?.clase === 'RECORDATORIO') this.servicio.marcarLeidas([id]);
      else this.servicio.refrescar();
    });
  }

  descartar(n: NotificacionAgenda, evento: Event): void {
    evento.stopPropagation();
    this.servicio.marcarLeidas([n.idEvento]);
  }

  titulo(n: NotificacionAgenda): string {
    return TITULO_CLASE[n.clase];
  }

  texto(n: NotificacionAgenda): string {
    return textoNotificacion(n);
  }

  icono(n: NotificacionAgenda): string {
    return iconoNotificacion(n);
  }

  private anunciar(nuevos: NotificacionAgenda[]): void {
    if (nuevos.length === 1) {
      const n = nuevos[0];
      this.encolar(() => {
        const ref = this.snackBar.open(
          `${n.clase === 'RECORDATORIO' ? '⏰' : '📅'} ${n.titulo} — ${textoNotificacion(n)}`,
          'Ver',
          { duration: 8000, verticalPosition: 'top', horizontalPosition: 'end', panelClass: 'agenda-snack' },
        );
        ref.onAction().subscribe(() => this.abrir(n.idEvento));
        return ref;
      });
      return;
    }
    this.encolar(() =>
      this.snackBar.open(
        `Tienes ${nuevos.length} avisos de la agenda. Míralos en la campana.`,
        'Cerrar',
        { duration: 8000, verticalPosition: 'top', horizontalPosition: 'end', panelClass: 'agenda-snack' },
      ),
    );
  }

  // Los mensajes emergentes se muestran de a uno: Material reemplaza el que
  // está abierto, y un aviso de la agenda y uno de revisión pueden llegar en
  // la misma consulta.
  private readonly cola: Array<() => MatSnackBarRef<unknown>> = [];
  private mostrando = false;

  private encolar(abrir: () => MatSnackBarRef<unknown>): void {
    this.cola.push(abrir);
    this.siguiente();
  }

  private siguiente(): void {
    if (this.mostrando) return;
    const abrir = this.cola.shift();
    if (!abrir) return;
    this.mostrando = true;
    abrir()
      .afterDismissed()
      .subscribe(() => {
        this.mostrando = false;
        this.siguiente();
      });
  }
}
