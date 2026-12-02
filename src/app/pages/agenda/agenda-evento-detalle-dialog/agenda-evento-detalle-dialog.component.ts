import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MaterialModule } from 'src/app/material.module';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { cerrarDevolviendo } from 'src/app/shared/utils/dialogo.util';
import { diaCalendarioBolivia } from 'src/app/shared/utils/fecha-bolivia.util';
import { EventoAgenda } from '../models/agenda.models';
import { AgendaService } from '../services/agenda.service';
import {
  AgendaEventoFormData,
  AgendaEventoFormDialogComponent,
} from '../agenda-evento-form-dialog/agenda-evento-form-dialog.component';
import { textoAviso, textoDia, textoHorario, tipoEvento } from '../agenda.util';

export interface AgendaEventoDetalleData {
  id: string;
  puedeProgramarEquipo: boolean;
}

/** Devuelve true si algo cambió (para recargar la lista que lo abrió). */
@Component({
  selector: 'app-agenda-evento-detalle-dialog',
  imports: [MaterialModule],
  templateUrl: './agenda-evento-detalle-dialog.component.html',
  styleUrl: './agenda-evento-detalle-dialog.component.scss',
})
export class AgendaEventoDetalleDialogComponent implements OnInit {
  private readonly agendaService = inject(AgendaService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialogRef = inject(MatDialogRef<AgendaEventoDetalleDialogComponent, boolean>);
  readonly data = inject<AgendaEventoDetalleData>(MAT_DIALOG_DATA);

  readonly evento = signal<EventoAgenda | null>(null);
  readonly error = signal<string | null>(null);
  readonly ocupado = signal(false);
  private cambio = false;

  readonly tipo = computed(() => {
    const e = this.evento();
    return e ? tipoEvento(e.tipo) : null;
  });
  readonly cancelado = computed(() => this.evento()?.estado === 'CANCELADO');
  readonly cuando = computed(() => {
    const e = this.evento();
    if (!e) return '';
    return `${textoDia(diaCalendarioBolivia(e.fechaInicio))} · ${textoHorario(e)}`;
  });
  readonly aviso = computed(() => {
    const e = this.evento();
    return e ? textoAviso(e.avisoMinutos, e.todoElDia) : '';
  });
  readonly textoBorrar = computed(() =>
    this.evento()?.alcance === 'PERSONAL' ? 'Eliminar' : 'Cancelar actividad',
  );

  ngOnInit(): void {
    cerrarDevolviendo(this.dialogRef, () => this.cambio);
    this.cargar();
  }

  cargar(): void {
    this.error.set(null);
    this.agendaService.obtener(this.data.id).subscribe({
      next: (e) => this.evento.set(e),
      error: (err: HttpErrorResponse) =>
        this.error.set(err.error?.message || 'No se pudo abrir la actividad.'),
    });
  }

  alternarHecho(): void {
    const e = this.evento();
    if (!e) return;
    this.ocupado.set(true);
    this.agendaService.completar(e.id, !e.completado).subscribe({
      next: (act) => {
        this.ocupado.set(false);
        this.evento.set(act);
        this.cambio = true;
        this.snackBar.open(act.completado ? '¡Bien! Marcada como hecha.' : 'Vuelve a estar pendiente.', 'Cerrar', {
          duration: 2500,
        });
      },
      error: (err: HttpErrorResponse) => this.fallo(err),
    });
  }

  editar(): void {
    const e = this.evento();
    if (!e) return;
    this.dialog
      .open<AgendaEventoFormDialogComponent, AgendaEventoFormData, EventoAgenda>(
        AgendaEventoFormDialogComponent,
        {
          data: { evento: e, puedeProgramarEquipo: this.data.puedeProgramarEquipo },
          width: '640px',
          maxWidth: '96vw',
          autoFocus: false,
          panelClass: 'tema-agenda',
        },
      )
      .afterClosed()
      .subscribe((act) => {
        if (!act) return;
        this.evento.set(act);
        this.cambio = true;
      });
  }

  borrar(): void {
    const e = this.evento();
    if (!e) return;
    const personal = e.alcance === 'PERSONAL';
    this.dialog
      .open(ConfirmDialogComponent, {
        panelClass: 'tema-agenda',
        data: {
          title: personal ? 'Eliminar de tu agenda' : 'Cancelar actividad',
          message: personal
            ? `¿Deseas eliminar "${e.titulo}"? No se puede deshacer.`
            : `¿Deseas cancelar "${e.titulo}"? Se avisará a ${e.destinatarios ?? 'los participantes'} y quedará tachada en su agenda.`,
          confirmLabel: personal ? 'Eliminar' : 'Cancelar actividad',
          cancelLabel: 'Volver',
          tone: 'danger',
          icon: personal ? 'delete' : 'event_busy',
        },
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.ocupado.set(true);
        this.agendaService.cancelar(e.id, null).subscribe({
          next: (r) => {
            this.ocupado.set(false);
            this.snackBar.open(r.eliminado ? 'Se eliminó de tu agenda.' : 'Actividad cancelada; se avisó a los participantes.', 'Cerrar', {
              duration: 3500,
            });
            this.dialogRef.close(true);
          },
          error: (err: HttpErrorResponse) => this.fallo(err),
        });
      });
  }

  cerrar(): void {
    this.dialogRef.close(this.cambio);
  }

  private fallo(err: HttpErrorResponse): void {
    this.ocupado.set(false);
    this.snackBar.open(err.error?.message || 'No se pudo completar la acción.', 'Cerrar', {
      duration: 4500,
    });
  }
}
