// src/app/shared/pipes/plan-cuenta.pipe.ts
import { Pipe, PipeTransform } from '@angular/core';
import { textoPlanCuentas } from 'src/app/pages/configurations/parametricas/models/parametricas.models';

/**
 * Muestra una cuenta del plan como "código nombre" (110204001 Eraldio
 * Francisco Vargas). Sin cuenta devuelve `vacio` (por defecto "—").
 *
 *   {{ m.planCuentas | planCuenta }}
 */
@Pipe({ name: 'planCuenta' })
export class PlanCuentaPipe implements PipeTransform {
  transform(
    cuenta: { codigo?: string | null; nombre?: string | null } | string | null | undefined,
    vacio = '—',
  ): string {
    if (!cuenta) return vacio;
    if (typeof cuenta === 'string') return cuenta;
    return textoPlanCuentas({ codigo: cuenta.codigo ?? '', nombre: cuenta.nombre ?? '' }) || vacio;
  }
}
