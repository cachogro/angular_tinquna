// src/app/shared/utils/campos-pendientes.util.ts
// Aviso común para todos los formularios (recibos, pagos, préstamos...): además
// de marcar en rojo, dice exactamente qué falta llenar y qué hay que corregir,
// con el nombre de cada campo tal como se ve en pantalla.
import { MatSnackBar } from '@angular/material/snack-bar';

/** Ventana (dialog) abierta más arriba; si no hay, la página. */
function contenedorActual(): Element | null {
  const dialogos = document.querySelectorAll('mat-dialog-container');
  return dialogos.length ? dialogos[dialogos.length - 1] : document.body;
}

function limpiar(texto: string | null | undefined): string {
  return (texto ?? '')
    .replace(/\(opcional\)/gi, '')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Arma el mensaje con los campos inválidos visibles. Se llama justo después de
 * `markAllAsTouched()`: espera a que Angular pinte los errores y los lee.
 */
export function avisarCamposPendientes(
  snackBar: MatSnackBar,
  contenedor?: Element | null,
): void {
  setTimeout(() => {
    const raiz = contenedor ?? contenedorActual();
    const campos = raiz
      ? Array.from(raiz.querySelectorAll('.mat-mdc-form-field.mat-form-field-invalid'))
      : [];
    const faltan: string[] = [];
    const revisar: string[] = [];
    for (const campo of campos) {
      const el = campo as HTMLElement;
      if (!el.offsetParent) continue; // oculto
      const etiqueta = limpiar(campo.querySelector('mat-label')?.textContent) || 'Un campo';
      const error = limpiar(campo.querySelector('mat-error')?.textContent);
      const input = campo.querySelector('input, textarea') as HTMLInputElement | null;
      const selectVacio = !!campo.querySelector('.mat-mdc-select-empty');
      const vacio = selectVacio || (!!input && !input.value.trim());
      if (vacio || /obligatori/i.test(error)) {
        if (!faltan.includes(etiqueta)) faltan.push(etiqueta);
      } else {
        const texto = error ? `${etiqueta} (${error.charAt(0).toLowerCase()}${error.slice(1)})` : etiqueta;
        if (!revisar.includes(texto)) revisar.push(texto);
      }
    }
    const partes = [
      faltan.length ? 'Falta llenar: ' + faltan.join(', ') + '.' : '',
      revisar.length ? 'Revisa: ' + revisar.join(', ') + '.' : '',
    ].filter(Boolean);
    snackBar.open(
      partes.length ? partes.join(' ') : 'Revisa los campos marcados en rojo.',
      'Cerrar',
      { duration: 7000 },
    );
  });
}
