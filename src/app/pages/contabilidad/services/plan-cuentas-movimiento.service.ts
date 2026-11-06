import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';

/** Dónde está el movimiento cuya imputación se corrige. */
export type OrigenPlanCuentas = 'CAJA' | 'BANCO' | 'KARDEX';

/**
 * Body de PATCH .../:id/plan-cuentas (etapa de migración, back:
 * MOVIMIENTO_PERMITIR_EDITAR_PLAN_CUENTAS=true). Solo se cambia lo que se
 * manda; null = sin asignar. No toca montos ni saldos.
 */
export interface EditarPlanCuentasMovimientoRequest {
  /** Contrapartida (el motivo). En el kardex es la única cuenta. */
  idPlanCuentas?: number | null;
  /** Solo caja/banco: cuenta del medio (110101001 Caja, 110103001 Banco Unión...). */
  idPlanCuentasMedio?: number | null;
}

const RUTA: Record<OrigenPlanCuentas, string> = {
  CAJA: 'movimiento-caja',
  BANCO: 'libreta-banco',
  KARDEX: 'movimiento-kardex',
};

@Injectable({ providedIn: 'root' })
export class PlanCuentasMovimientoService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/contabilidad`;

  /** En el kardex el back copia la cuenta también al detalle del recibo y a
   *  los movimientos de caja/banco de la misma operación. */
  editar(origen: OrigenPlanCuentas, id: string, data: EditarPlanCuentasMovimientoRequest): Observable<unknown> {
    return this.http.patch(`${this.baseUrl}/${RUTA[origen]}/${id}/plan-cuentas`, data);
  }
}
