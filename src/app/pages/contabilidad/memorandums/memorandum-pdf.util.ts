// src/app/pages/contabilidad/memorandums/memorandum-pdf.util.ts
import { MatSnackBar } from '@angular/material/snack-bar';
import { mensajeErrorBlob } from '../../../shared/utils/descarga-archivo.util';
import { MemorandumService } from '../services/memorandum.service';

/** Abre en otra pestaña el PDF del memorándum (hoja carta). */
export function abrirPdfMemorandum(
  memorandumService: MemorandumService,
  snackBar: MatSnackBar,
  id: string,
  alTerminar: () => void = () => {},
): void {
  memorandumService.obtenerPdf(id).subscribe({
    next: (blob) => {
      alTerminar();
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank');
      setTimeout(() => window.URL.revokeObjectURL(url), 60000);
    },
    error: async (err) => {
      alTerminar();
      snackBar.open(
        (await mensajeErrorBlob(err)) ?? 'No se pudo generar el PDF del memorándum',
        'Cerrar',
        { duration: 5000 },
      );
    },
  });
}
