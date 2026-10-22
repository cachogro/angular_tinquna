import { ValidationErrors } from '@angular/forms';

/**
 * Validación min/max de `appMonto` y `appEntero`: la misma que hacen los
 * atributos min/max de un input type="number" (Angular solo la aplica en ese
 * tipo de input), con los mismos errores `min` / `max`.
 */
export function validarMinMax(
  valor: unknown,
  min: string | number | null,
  max: string | number | null,
): ValidationErrors | null {
  if (valor == null || valor === '' || Number.isNaN(Number(valor))) return null;
  const actual = Number(valor);
  const minimo = min == null || min === '' ? null : Number(min);
  const maximo = max == null || max === '' ? null : Number(max);
  if (minimo != null && actual < minimo) return { min: { min: minimo, actual } };
  if (maximo != null && actual > maximo) return { max: { max: maximo, actual } };
  return null;
}
