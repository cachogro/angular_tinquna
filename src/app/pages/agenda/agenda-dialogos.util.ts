import { MatDialog } from '@angular/material/dialog';
import { Observable, map } from 'rxjs';
import { EventoAgenda, TipoEvento } from './models/agenda.models';
import {
  AgendaEventoDetalleData,
  AgendaEventoDetalleDialogComponent,
} from './agenda-evento-detalle-dialog/agenda-evento-detalle-dialog.component';
import {
  AgendaEventoFormData,
  AgendaEventoFormDialogComponent,
} from './agenda-evento-form-dialog/agenda-evento-form-dialog.component';

/** Abre el detalle; emite true si algo cambió. */
export function abrirDetalleEvento(
  dialog: MatDialog,
  id: string,
  puedeProgramarEquipo: boolean,
): Observable<boolean> {
  return dialog
    .open<AgendaEventoDetalleDialogComponent, AgendaEventoDetalleData, boolean>(
      AgendaEventoDetalleDialogComponent,
      {
        data: { id, puedeProgramarEquipo },
        width: '520px',
        maxWidth: '96vw',
        autoFocus: false,
        panelClass: 'tema-agenda',
      },
    )
    .afterClosed()
    .pipe(map((cambio) => !!cambio));
}

/** Abre el formulario de alta; emite la actividad creada o undefined. */
export function abrirNuevoEvento(
  dialog: MatDialog,
  opciones: { puedeProgramarEquipo: boolean; dia?: string; tipo?: TipoEvento },
): Observable<EventoAgenda | undefined> {
  return dialog
    .open<AgendaEventoFormDialogComponent, AgendaEventoFormData, EventoAgenda>(
      AgendaEventoFormDialogComponent,
      { data: opciones, width: '640px', maxWidth: '96vw', autoFocus: false, panelClass: 'tema-agenda' },
    )
    .afterClosed();
}
