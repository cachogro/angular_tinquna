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

/**
 * Las cuentas bancarias de la empresa están a nombre de la representante
 * legal y ella hace todas las transacciones (QR, transferencia, banca móvil,
 * cheque). Si el pago va por una de nuestras cuentas, "autorizó" es ella
 * (`representanteLegal` en GET persona_ci/autorizadas). El back hace lo
 * mismo al guardar; esto solo lo muestra en el formulario.
 */
export function fijarAutorizoBancario(
  control: AbstractControl<string | null>,
  autorizadas: { id: string | number; representanteLegal?: boolean }[],
  porBanco: boolean,
): void {
  if (!porBanco) return;
  const representante = autorizadas.find((p) => p.representanteLegal);
  if (representante && control.value !== String(representante.id)) {
    control.setValue(String(representante.id));
  }
}
