import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { ItemRevision } from '../models/revision-contable.models';
import {
  RevisionDetalleData,
  RevisionDetalleDialogComponent,
  RevisionDetalleResultado,
} from './revision-detalle-dialog/revision-detalle-dialog.component';

/** Abre el detalle de una operación por revisar (también desde el inicio o la campana). */
export function abrirDetalleRevision(dialog: MatDialog, item: ItemRevision): Observable<RevisionDetalleResultado> {
  return dialog
    .open<RevisionDetalleDialogComponent, RevisionDetalleData, RevisionDetalleResultado>(
      RevisionDetalleDialogComponent,
      {
        data: { item },
        width: '680px',
        maxWidth: '96vw',
        autoFocus: false,
        panelClass: 'tema-contabilidad',
      },
    )
    .afterClosed();
}
