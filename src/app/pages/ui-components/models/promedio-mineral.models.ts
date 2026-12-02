// src/app/pages/ui-components/models/promedio-mineral.models.ts

export type EstadoDisponibles = 'ambas' | 'pre_valorizadas' | 'valorizadas';

export interface LeyDisponible {
  idMineral: string;
  mineral: string;
  ley: number;
  unidad: string;
}

/** Fila de `GET /promedio_mineral/disponibles`. */
export interface ValorizacionDisponible {
  idValorizacion: string;
  codigoOperacion: string;
  /** Codificación efectiva (con la que se valorizó). */
  codificacion: string;
  /** Codificación original de la recepción; si difiere de `codificacion`
   *  se muestra "ICC → BCL". */
  codificacionRecepcion?: string | null;
  proveedor: string;
  numeroSacos: number | null;
  pesoKg: number;
  /** Valor neto de venta (Bs) de la valorización. */
  valorNetoVentaBolivianos: number;
  /** Humedad (%) de la valorización; si no la tiene, la de la recepción. */
  humedadPorcentaje: number | null;
  leyes: LeyDisponible[];
  idEstadoValorizacion: number;
  estadoValorizacion: string;
  entregado: boolean;
  fechaValorizacion: string;
}

export interface FiltrosDisponibles {
  codificacion?: string;
  idCodificacion?: number;
  estado?: EstadoDisponibles;
  busqueda?: string;
  page?: number;
  limit?: number;
  orderBy?: 'codigoOperacion' | 'peso' | 'id';
  orderDirection?: 'ASC' | 'DESC';
}

export interface Paginado<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ==========================================================
// REPORTE EXCEL DE PROMEDIOS (GET promedio_mineral/reporte/excel)
// ==========================================================

/** diario = ese día; semanal = su semana de lunes a domingo; mensual = su mes. */
export type PeriodoReportePromedio = 'diario' | 'semanal' | 'mensual' | 'rango';

/** Estado de venta del lote (ver Ventas de Lote). */
export type EstadoVentaReportePromedio =
  | 'todos'
  | 'sin_vender'
  | 'vendidos'
  | 'venta_abierta'
  | 'liquidados'
  | 'anulados';

export interface FiltroReportePromedio {
  /** Por defecto 'diario'. */
  periodo?: PeriodoReportePromedio;
  /** 'YYYY-MM-DD'; por defecto hoy. Fecha de referencia del período. */
  fecha?: string;
  /** 'YYYY-MM-DD', con periodo = 'rango'. */
  fechaDesde?: string;
  /** 'YYYY-MM-DD', con periodo = 'rango'. */
  fechaHasta?: string;
  /** Por defecto 'todos'. */
  estado?: EstadoVentaReportePromedio;
  /** Codificación del lote (MC, TM, C, RV...). */
  idCodificacionLote?: string;
  /** Lotes con valorizaciones de esa codificación (ICC, AC, BCL...). */
  idCodificacion?: number;
}

/** Totales de un grupo del resumen (por estado o por codificación de lote). */
export interface GrupoResumenPromedio {
  nombre: string;
  cantidad: number;
  totalPesoKg: number;
  totalEfectivoInvertido: number;
}

/** GET promedio_mineral/reporte/resumen: mismos lotes que el Excel, sin filas. */
export interface ResumenReportePromedio {
  rango: { desde: string; hasta: string; etiqueta: string };
  cantidad: number;
  totalValorizaciones: number;
  totalSacos: number;
  totalPesoKg: number;
  totalEfectivoInvertido: number;
  /** Ley ponderada por peso, como la fila TOTAL DEL PERÍODO del Excel. */
  leyes: { mineral: string; leyPromedio: number | null }[];
  porEstado: GrupoResumenPromedio[];
  porCodificacionLote: GrupoResumenPromedio[];
}

export const ESTADOS_REPORTE_PROMEDIO: {
  value: EstadoVentaReportePromedio;
  label: string;
}[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'sin_vender', label: 'Faltantes por vender' },
  { value: 'vendidos', label: 'Vendidos' },
  { value: 'venta_abierta', label: 'Vendidos pendientes de liquidar' },
  { value: 'liquidados', label: 'Vendidos liquidados' },
  { value: 'anulados', label: 'Anulados' },
];

/** Fila de `GET /promedio_mineral/codificaciones_lote`. */
export interface CodificacionLote {
  id: string;
  codigo: string;
  nombre: string;
  ultimoCorrelativo: string;
  activo: boolean;
}

export interface LeyPromedio {
  idMineral: string;
  mineral: string;
  leyPromedio: number;
  leyUnidad: string;
  pesoBaseKilogramos: number;
}

export interface PromedioMineral {
  id: string;
  uuid?: string;
  correlativo?: string;
  /** <codificación>-P-<nn>, ej. AC-P-01 (los antiguos mezclados: PRM-0001). */
  codigo: string;
  /** Codificación de todas sus valorizaciones (AC, ICC...). */
  idCodificacion?: string | null;
  codificacion?: { id: string; codigo: string; nombre: string } | null;
  correlativoCodificacion?: number | null;
  /** Lote de la venta (nace al venderlo; ver venta de lote). */
  idCodificacionLote?: string;
  correlativoLote?: string;
  /** Ej. `MC-0006`. */
  codigoLote?: string;
  codificacionLote?: { id: string; codigo: string; nombre: string };
  descripcion: string | null;
  fecha: string;
  cantidadValorizaciones: number;
  numeroSacosTotal: number | null;
  pesoTotalKilogramos: number;
  leyes: LeyPromedio[];
  /** Humedad promedio (%) ponderada por peso; null si ninguna valorización la tiene. */
  humedadPromedioPorcentaje?: number | null;
  /** TOTAL DE EFECTIVO INVERTIDO (Bs): suma del valor neto de venta de las
   *  valorizaciones; se guarda al crear o al reemplazar la composición. */
  totalEfectivoInvertido?: number;
  observaciones: string | null;
  activo: boolean;
  usuarioUltimaModificacion?: string;
  fechaUltimaModificacion?: string;
  /** Solo en el detalle. */
  detalles?: PromedioDetalle[];
}

export interface PromedioDetalle {
  id: string;
  /** null = fila sin registro (histórica o anterior al sistema). */
  idValorizacion: string | null;
  /** Fila sin registro de una valorización anterior al sistema ya pagada. */
  idPagoValorizacion?: string | null;
  codigoOperacion?: string | null;
  nombreReferencia?: string | null;
  leyes?: LeySinRegistro[] | null;
  observaciones?: string | null;
  numeroSacos: number | null;
  pesoKilogramos: number;
  /** Monto (Bs) con el que la valorización entró al promedio. */
  valorNetoVentaBolivianos?: number;
  /** Humedad (%) con la que la valorización entró al promedio. */
  humedadPorcentaje?: number | null;
  valorizacion?: {
    id: string;
    codificacionValorizacion?: { codigo: string } | null;
    recepcionMineral?: {
      codigoOperacion: string;
      persona?: {
        nombres: string;
        apellidoPaterno: string;
        apellidoMaterno?: string | null;
      } | null;
      nombresApellidos?: string | null;
      codificacion?: { codigo: string };
    };
  };
}

export type PromediosPaginados = Paginado<PromedioMineral>;

export interface FiltrosPromedio {
  busqueda?: string;
  /** Solo los promedios de esta codificación. */
  idCodificacion?: string;
  page?: number;
  limit?: number;
  orderBy?: 'id' | 'codigo' | 'fecha' | 'pesoTotalKilogramos';
  orderDirection?: 'ASC' | 'DESC';
}

export interface GuardarPromedioRequest {
  /** Solo al crear: codificación del promedio (no cambia después). */
  idCodificacion?: string;
  descripcion?: string;
  fecha?: string;
  observaciones?: string;
  idsValorizacion?: string[];
  /** Se manda completo: reemplaza las valorizaciones sin registro. */
  sinRegistro?: SinRegistroPromedio[];
}

export interface LeySinRegistro {
  idMineral: string;
  mineral?: string | null;
  ley: number;
  unidad?: string | null;
}

/**
 * Valorización sin registro en el sistema, cargada a mano en el promedio:
 * histórica (código, nombre, monto) o anterior al sistema ya pagada
 * (idPagoValorizacion: código, titular y monto salen del pago). No toca
 * kardex, caja ni banco. Peso, sacos, humedad y leyes son opcionales; las
 * leyes solo se promedian si hay peso.
 */
export interface SinRegistroPromedio {
  idPagoValorizacion?: string;
  codigoOperacion?: string;
  nombreReferencia?: string;
  montoPagado?: number;
  numeroSacos?: number;
  pesoKilogramos?: number;
  humedadPorcentaje?: number;
  leyes?: LeySinRegistro[];
  observaciones?: string;
}

/** GET promedio_mineral/anteriores_disponibles */
export interface AnteriorDisponible {
  idPagoValorizacion: string;
  codigoOperacion: string;
  fechaValorizacion: string | null;
  titular: string;
  kardex: string | null;
  montoLiquido: number;
}
