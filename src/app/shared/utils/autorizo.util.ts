import { AbstractControl } from '@angular/forms';
import { Usuario } from '../../core/auth/models/auth.models';

/** Carnet normalizado para comparar (sin espacios y en mayúsculas). */
function carnet(valor: string | null | undefined): string {
  return (valor ?? '').replace(/\s+/g, '').toUpperCase();
}

/**
 * "Autorizó" con el propio usuario: si el usuario logueado figura entre las
 * personas autorizadas (mismo carnet que su persona de seguridad), se deja
 * elegido él mismo. Si no está autorizado, el campo queda vacío para que lo
 * elija de la lista. No pisa un valor ya cargado (borrador o edición).
 */
export function precargarAutorizoUsuario(
  control: AbstractControl<string | null>,
  autorizadas: { id: string | number; numeroDocumento?: string | null }[],
  usuario: Usuario | null,
): void {
  if (control.value) return;
  const ci = carnet(usuario?.persona?.numeroDocumento);
  if (!ci) return;
  const propia = autorizadas.find((p) => carnet(p.numeroDocumento) === ci);
  if (propia) control.setValue(String(propia.id));
}
