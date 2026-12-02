// src/app/pages/ui-components/models/lote-mineral.models.ts
import { Paginado, PromedioMineral } from './promedio-mineral.models';

/** DISPONIBLE = sin cliente; RESERVADO = asignado a un cliente sin precio ni pagos;
 *  VENDIDO = con precio o algún pago (ya no se modifica). */
export type EstadoLote = 'DISPONIBLE' | 'RESERVADO' | 'VENDIDO';

export interface LeyLote {
  idMineral: string;
  mineral: string | null;
  leyPromedio: number;
  leyUnidad: string | null;
}

/**
 * Lote armado antes de vender: uno o varios promedios (de una misma
 * codificación) con su código propio (ej. RV-0002). Peso, ley e invertido
 * salen de sus promedios. VENDIDO = tiene una venta vigente.
 */
export interface LoteMineral {
  id: string;
  idCodificacionLote: string;
  codificacionLote?: { id: string; codigo: string; nombre: string };
  correlativo: string;
  codigo: string;
  fecha: string;
  descripcion: string | null;
  observaciones: string | null;
  activo: boolean;
  promedios?: PromedioMineral[];
  estado: EstadoLote;
  /** Se puede modificar (él y sus promedios): sin venta, o reservado sin pagos. */
  editable: boolean;
  venta: {
    id: string;
    estado: string;
    fechaVenta: string;
    idCliente: string;
    cliente: string | null;
    montoVentaBolivianos: number | null;
    cantidadRecibos: number;
    cobradoBolivianos: number;
  } | null;
  cantidadPromedios: number;
  numeroSacosTotal: number;
  pesoTotalKilogramos: number;
  humedadPromedioPorcentaje: number | null;
  totalEfectivoInvertido: number;
  leyes: LeyLote[];
  codificaciones: string[];
}

export type LotesPaginados = Paginado<LoteMineral>;

export interface FiltrosLote {
  busqueda?: string;
  estado?: 'todos' | 'disponible' | 'reservado' | 'vendido';
  /** Codificación de sus promedios (AC, ICC...). */
  idCodificacion?: string;
  idCodificacionLote?: string;
  orderDirection?: 'ASC' | 'DESC';
  page?: number;
  limit?: number;
}

export interface GuardarLoteRequest {
  /** Solo al crear. */
  idCodificacionLote?: string;
  idsPromedioMineral?: string[];
  fecha?: string;
  descripcion?: string;
  observaciones?: string;
}

/** Ley ponderada por el peso base de cada mineral (mismo cálculo que el back). */
export function leyesDePromedios(promedios: PromedioMineral[]): LeyLote[] {
  const acc = new Map<string, { s: number; p: number; mineral: string | null; unidad: string | null }>();
  for (const pr of promedios) {
    for (const l of pr.leyes ?? []) {
      const base = Number(l.pesoBaseKilogramos ?? 0);
      const a = acc.get(String(l.idMineral)) ?? { s: 0, p: 0, mineral: l.mineral ?? null, unidad: l.leyUnidad ?? null };
      a.s += Number(l.leyPromedio) * base;
      a.p += base;
      acc.set(String(l.idMineral), a);
    }
  }
  return [...acc].map(([idMineral, a]) => ({
    idMineral,
    mineral: a.mineral,
    leyPromedio: a.p > 0 ? a.s / a.p : 0,
    leyUnidad: a.unidad,
  }));
}
