import { Pipe, PipeTransform } from '@angular/core';

/** Lo que trae cualquier registro con auditoría (columnas de Auditoria del back). */
export interface RegistroConAuditoria {
  fechaUltimaModificacion?: string | Date | null;
  usuarioUltimaModificacion?: string | null;
}

/**
 * "Anulado el 24/11/2026 14:33 por grover.ch". Un registro anulado ya no se
 * reactiva ni se edita, así que su última modificación es la anulación: la
 * fecha, la hora (de Bolivia) y el usuario salen de la auditoría que ya tiene
 * el registro. Si falta alguno de los dos datos, devuelve solo lo que haya.
 */
export function textoAnulacion(
  valor: object | null | undefined,
  etiqueta = 'Anulado',
): string {
  // Cualquier modelo: los campos de auditoría vienen en la respuesta del back
  // aunque la interfaz del front no los declare.
  const registro = valor as RegistroConAuditoria | null | undefined;
  if (!registro) return etiqueta;
  const partes = [etiqueta];
  const fecha = registro.fechaUltimaModificacion
    ? new Date(registro.fechaUltimaModificacion)
    : null;
  if (fecha && !Number.isNaN(fecha.getTime())) {
    const texto = fecha.toLocaleString('es-BO', {
      timeZone: 'America/La_Paz',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    partes.push(`el ${texto.replace(',', '')}`);
  }
  const usuario = registro.usuarioUltimaModificacion?.trim();
  if (usuario) partes.push(`por ${usuario}`);
  return partes.join(' ');
}

/** Uso: {{ movimiento | anulacion }} · {{ boleta | anulacion: 'Anulada' }} */
@Pipe({ name: 'anulacion', standalone: true })
export class AnulacionPipe implements PipeTransform {
  transform(registro: object | null | undefined, etiqueta = 'Anulado'): string {
    return textoAnulacion(registro, etiqueta);
  }
}
