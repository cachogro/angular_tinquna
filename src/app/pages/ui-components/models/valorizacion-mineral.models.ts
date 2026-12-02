// src/app/pages/ui-components/models/valorizacion-mineral.models.ts
import {
  CodificacionCatalogo,
  LeyUnidad,
  ReciboAnticipoResumen,
  RegistroMineral,
} from './registro-mineral.models';
import {
  DetalleAporte,
  EntidadAporte,
  TipoBaseAporte as TipoBaseAporteCatalogo,
} from 'src/app/pages/configurations/parametricas/models/parametricas.models';

export type { DetalleAporte, EntidadAporte, TipoBaseAporteCatalogo };

export interface EstadoValorizacion {
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  id: number;
  nombre: string;
  descripcion?: string | null;
}

/**
 * Catálogo de respaldo con los mismos ids/nombres que devuelve
 * GET parametricas/valorizacion_mineral/allEstados, por si el catálogo
 * remoto tarda en cargar. La fuente de verdad es el endpoint
 * (ValorizacionMineralService.obtenerEstadosValorizacion()).
 */
export const ESTADOS_VALORIZACION: EstadoValorizacion[] = [
  { id: 1, nombre: 'BORRADOR' },
  { id: 2, nombre: 'PRE-VALORIZADO' },
  { id: 3, nombre: 'VALORIZADO' },
];

export const ESTADO_VALORIZACION_BORRADOR_ID = 1;
export const ESTADO_VALORIZACION_PREVALORIZADO_ID = 2;
export const ESTADO_VALORIZACION_VALORIZADO_ID = 3;

/**
 * TODO: falta confirmar con backend la fórmula exacta de cálculo
 * (ver preguntas sobre la planilla de referencia). Estos tipos ya reflejan
 * la forma del PATCH que sí está confirmada.
 */
export type DetalleValorizacion = Record<string, unknown>;
export type CalculoAporteValorizacion = Record<string, unknown>;
export type CalculoValorizacion = Record<string, unknown>;

export interface ValorizacionMineral {
  activo: boolean;
  /** Login del usuario que registró la valorización. */
  usuarioRegistro?: string | null;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion: string | null;
  id: string;
  uuid: string;
  idRecepcionMineral: string;
  recepcionMineral?: RegistroMineral;
  /** Tipo con el que se valoriza cuando difiere del de la recepción (ej. una
   *  recepción ICC que en laboratorio salió con más minerales y se valoriza
   *  como BCL). null = se valoriza con la codificación de la recepción. El
   *  código de operación (ICC-xxx) no cambia. Ver codificacionEfectiva. */
  idCodificacionValorizacion?: string | null;
  codificacionValorizacion?: CodificacionCatalogo | null;
  /** Solo BCL: false = hoja corta (P/KL de plata × peso neto, como ICC);
   *  true = hoja extendida con maquila (contrato de fundición). Sql 168. */
  hojaExtendida?: boolean;
  idLaboratorio?: string | null;
  laboratorio?: unknown | null; // TODO: tipar cuando exista catálogo de laboratorios
  idEstadoValorizacion: number;
  estadoValorizacion?: EstadoValorizacion;
  /** true = el material ya salió del ingenio (marca manual del operador).
   *  Solo aplica a valorizaciones PRE-VALORIZADO o VALORIZADO. */
  entregado?: boolean;
  /** ISO string con el momento en que se marcó como entregada; null al revertir. */
  fechaEntregado?: string | null;
  pesoBrutoHumedoKilogramos: string | null;
  pesoNetoHumedoKilogramos: string | null;
  /** Solo BCL: peso bruto húmedo − agua (peso bruto húmedo × humedad%).
   *  No aplica en RAM/estándar. */
  pesoBrutoSecoKilogramos?: string | null;
  pesoNetoSecoKilogramos: string | null;
  taraKilogramos: string | null;
  humedadPorcentaje: string | null;
  mermaPorcentaje: string | null;
  mermaKilogramos: string | null;
  valorBrutoVentaBs: string | null;
  totalDescuentosLeyBs: string | null;
  tipoCambio: string | null;
  anticipo: string;
  /** Ajuste manual de transporte que teclea el operador: positivo suma al
   *  saldo a pagar, negativo resta. 0 si no se ingresó nada. */
  ajusteTransporte?: string | null;
  /** Migración: LP que dice el papel (null = se usa el calculado). */
  liquidoPagablePapelBs?: string | null;
  /** Migración: LP del papel − LP calculado ("Ajuste de migración"). */
  ajusteMigracionBs?: string | null;
  /** Otro anticipo aparte del de la recepción: siempre resta al saldo a
   *  pagar. 0 si no se ingresó nada. */
  otrosAnticipo?: string | null;
  liquidoPagableBs: string;
  liquidoPagableUsd: string | null;
  observaciones?: string | null;
  fechaValorizacion: string | null;
  detalles: DetalleValorizacion[];
  calculoAportes: CalculoAporteValorizacion[];
  /** Solo BCL: Gastos de Tratamiento y Penalidades ya guardados. */
  calculos?: CalculoValorizacion[];
  /** Recibo de pago del saldo de las valorizaciones anteriores (ya no se
   *  emite: ver `pagos`). El back devuelve solo el vigente; si existe, la
   *  valorización cuenta como pagada. */
  recibos?: ReciboAnticipoResumen[];
  /** Pago del líquido pagable (transacción interna, sin recibo): el back
   *  devuelve solo el vigente. Vacío + VALORIZADO = falta registrar el pago
   *  (ver pago-valorizacion.util). */
  pagos?: { id: string; estado: 'REGISTRADO' | 'ANULADO'; fecha: string; montoPagado: string }[];
}

/** Codificación con la que realmente se valoriza: la elegida en la
 *  valorización si hay una, si no la de la recepción. Decide fórmulas,
 *  minerales esperados, formato del PDF y en qué lista de promedios cae. */
export function codificacionEfectiva(
  v: ValorizacionMineral | null | undefined,
): CodificacionCatalogo | null {
  return (
    v?.codificacionValorizacion ?? v?.recepcionMineral?.codificacion ?? null
  );
}

/** Body para crear el borrador de valorización a partir de una recepción de mineral. */
export interface CrearBorradorValorizacionRequest {
  idRecepcionMineral: string;
}

// ==========================================================
// ACTUALIZAR VALORIZACIÓN (PATCH) — estructura confirmada
// ==========================================================

/**
 * Una fila por mineral valorizado, con su ley de laboratorio. El back
 * mergea por idMineral: mandar solo los minerales que cambiaron no afecta a
 * los demás ya guardados (upsert), y reenviar el mismo payload sin cambios
 * es seguro (no duplica ni desactiva nada).
 */
export interface DetalleValorizacionRequest {
  idMineral: number;
  ley: number;
  leyUnidad: LeyUnidad;
  /** Entero tecleado por el liquidador para armar el factor de "precio"
   *  (ej. 45 → 0.000045). Se persiste para poder retomar el borrador más
   *  tarde sin perder este dato manual. */
  precio?: number;
  /** Solo se manda si ya se resolvió la cotización vigente del mineral. */
  idCotizacionMineral?: number;
  porcentajeCotizacion?: number;
  cotizacionAplicada?: number;
  leyPagable?: number;
  precioKilo?: number;
  // ---- Solo para codificación RAM: precio por tabla de Escala de Precio
  // en vez de cotización de mercado (ver ParametricasService/EscalaPrecio).
  // No se manda idCotizacionMineral, porcentajeCotizacion, cotizacionAplicada,
  // leyPagable, precioKilo ni precio en estas filas. ----
  /** Entero que se resta a la ley (negativo suma). En RAM sirve para buscar
   *  el tramo en la tabla de Escala de Precio (resultado = "ley ajustada");
   *  en BCL/BZL es el mismo concepto pero se resta antes de aplicar el
   *  factor (%) (ver recalcularFilaLeyBcl). Mismo campo para ambas
   *  codificaciones ("Ajuste Puntos" en la UI). */
  ajustePuntosLey?: number;
  /** ley − ajustePuntosLey, truncada al entero: la que efectivamente se usó
   *  para encontrar el tramo de la tabla vigente. */
  leyAjustada?: number;
  /** id del tramo (fila) de Escala de Precio encontrado para leyAjustada;
   *  solo se manda si la tabla vigente tenía un tramo para esa ley. */
  idEscalaPrecio?: number;
  /** USD/TM: en RAM, del tramo encontrado (ver EscalaPrecio.precioTm); en
   *  BCL/BZL, el total de la fila (ver recalcularFilaLeyBcl). Reemplaza a
   *  precioKilo, que no aplica en ninguna de las dos. */
  precioUsdTm?: number;
  // ---- Solo para codificación BCL/BZL (Plata + Plomo o Plata + Zinc):
  // fórmula propia del contrato de fundición (ver
  // ValorizacionFormComponent.recalcularFilaLeyBcl). No se manda leyPagable
  // en estas filas. ----
  /** Factor (%): en Plata multiplica directo a la ley aplicada; en
   *  Plomo/Zinc topea el máximo pagable (MIN(ley−ajuste, ley×factor)).
   *  Se guarda como porcentaje (ej. 83), no como fracción. */
  factorPorsentaje?: number;
  /** Estándar/ICC y AC: P/KL tecleado a mano (etapa de migración). null = se usa el
   *  calculado (precio por kilo truncado). */
  pKlManual?: number | null;
  /** BCL/BZL: cotización con la que se calcula la regalía de este mineral
   *  (la oficial; por defecto la misma de la fila). sql 156. */
  cotizacionRegalia?: number | null;
  /** BCL/BZL: alícuota (%) de regalía del mineral (por defecto su
   *  alícuota externa). */
  alicuotaRegalia?: number | null;
  /** BCL/BZL: regalía del mineral en USD = contenido fino × cotización de
   *  regalía × alícuota. */
  importeRegalia?: number | null;
}

/**
 * Confirmado: "VBV" = Valor Bruto de Venta, "VNV" = Valor Neto de Venta
 * (ver TipoBaseAporteCatalogo más abajo, junto al modelo de entidad_aporte).
 */
export type TipoBaseAporte = TipoBaseAporteCatalogo;

export interface AporteValorizacionRequest {
  idEntidadAporte: number;
  /** Alícuota del catálogo que se aplicó (VBV/VNV); el importe siempre es sobre el VBV. */
  tipoAlicuota: TipoBaseAporte;
  porcentajeAporte: number;
  baseCalculo: number;
  importeBolivianos: number;
}

/**
 * Solo BCL: una fila por cada Gasto de Tratamiento o Penalidad activa (ver
 * catálogo `tipo-calculo-valorizacion`, grupo 1 y 2 respectivamente).
 * `extras` es un snapshot de los valores del catálogo usados en el cálculo
 * (más `ley` en penalidades), para que la valorización guardada no cambie
 * si el catálogo se edita después.
 */
export interface CalculoValorizacionRequest {
  idTipoCalculoValorizacion: number;
  /** Base sobre la que se aplicó la tasa: en Penalidades, peso neto seco
   *  en TMS; en Gastos de Tratamiento, la diferencia Actual−Base (ver
   *  extras.diferencia; ya no usan TMS/oz). */
  baseCalculo: number;
  importeBolivianos: number;
  /** Solo Gastos de Tratamiento: "Actual" tecleado por el liquidador. */
  valorAplicado?: number;
  extras?: {
    /** Gastos de Tratamiento: tecleado por el liquidador al momento de liquidar. */
    actual?: number;
    /** Gastos de Tratamiento: valor de referencia, tecleado por el
     *  liquidador (precargado con el del catálogo, pero editable). */
    base?: number;
    /** Gastos de Tratamiento: actual − base. */
    diferencia?: number;
    escalador?: number;
    /** Importe (Bs) tecleado directo por el liquidador, pisando la fórmula:
     *  en Gastos de Tratamiento, solo para gastos "simples" sin escalador
     *  en el catálogo (ej. Maquila), sin Actual/Base/Escalador (ver
     *  ValorizacionFormComponent.esGastoSimple); en Penalidades, cualquier
     *  fila (ver penalidadImporteManual). */
    importeManual?: number;
    ley?: number;
    leyLibre?: number;
    cargo?: number;
    cada?: number;
  };
}

export interface ActualizarValorizacionRequest {
  idLaboratorio?: number;
  /** Cambia el tipo con el que se valoriza (ver codificacionEfectiva). null
   *  o el mismo id de la recepción vuelve a la original. El back lo rechaza
   *  si la valorización ya está en un promedio. */
  idCodificacionValorizacion?: string | null;
  /** Solo BCL: cambia entre hoja corta (false) y extendida con maquila (true). */
  hojaExtendida?: boolean;
  idEstadoValorizacion?: number;
  fechaValorizacion?: string; // 'YYYY-MM-DD'
  pesoBrutoHumedoKilogramos?: number;
  pesoNetoHumedoKilogramos?: number;
  /** Solo BCL (ver ValorizacionFormComponent.recalcularPesoNetoSecoBcl). */
  pesoBrutoSecoKilogramos?: number | null;
  pesoNetoSecoKilogramos?: number;
  taraKilogramos?: number;
  humedadPorcentaje?: number;
  mermaPorcentaje?: number;
  mermaKilogramos?: number;
  /** No aplica en RAM (ver precioKiloBs/precioTmUsd). */
  valorBrutoVentaBs?: number;
  /** No aplica en RAM. */
  totalDescuentosLeyBs?: number;
  /** Solo RAM: USD/TM Total × tipo de cambio ÷ 1000 (ver
   *  ValorizacionFormComponent.valorToneladaBsRam). */
  precioKiloBs?: number;
  /** Solo RAM: suma de USD/TM (tabla) de todas las filas de ley (ver
   *  ValorizacionFormComponent.totalUsdTmRam). */
  precioTmUsd?: number;
  tipoCambio?: number;
  /** Positivo suma al saldo a pagar, negativo resta; 0 si no se ingresó nada. */
  ajusteTransporte?: number;
  /** Migración: LP del papel; null lo quita y vuelve el calculado. */
  liquidoPagablePapelBs?: number | null;
  /** Migración: LP del papel − LP calculado (0 sin LP del papel). */
  ajusteMigracionBs?: number;
  /** 0 o mayor; siempre resta al saldo a pagar. */
  otrosAnticipo?: number;
  liquidoPagableBs?: number;
  liquidoPagableUsd?: number;
  /** "Total Liquidación": Valor Bruto de Venta − Total aportes (descuentos de
   *  ley), sin restar anticipos/transporte. En BCL/BZL: monto AL − rollback −
   *  flete transporte − aportes. Aplica a todas las codificaciones (ver
   *  ValorizacionFormComponent.totalLiquidacion). */
  valorNetoVentaBs?: number;
  observaciones?: string;
  detalles?: DetalleValorizacionRequest[];
  aportes?: AporteValorizacionRequest[];
  /** Solo BCL: Gastos de Tratamiento, Penalidades y Otros (AL, ROLLBACK —
   *  ver ValorizacionFormComponent.construirCalculosBcl). Ya no se mandan
   *  alPorcentaje/rollback como columnas propias: viven acá, en las filas
   *  con idTipoCalculoValorizacion del grupo "Otros". */
  calculos?: CalculoValorizacionRequest[];
  /** true = desactiva explícitamente todos los aportes activos, sin
   *  necesidad de mandar `aportes`. Es la única forma de comunicar "el
   *  usuario desmarcó todo": mandar `aportes: []` no hace nada en el back
   *  (solo reemplaza si el array trae contenido). */
  limpiarAportes?: boolean;
}

/**
 * Body del PATCH dedicado a cambiar de estado (.../valorizacion_mineral/:id/estado).
 * Solo acepta 2 (PRE-VALORIZADO) o 3 (VALORIZADO); ambos exigen que la
 * valorización esté activa, tenga liquidoPagableBs > 0 y al menos un
 * detalle de mineral registrado. Pasar a VALORIZADO además marca la
 * recepción de mineral asociada como TRANZADO.
 */
export interface CambiarEstadoValorizacionRequest {
  idEstadoValorizacion: number;
}

/**
 * Body del PATCH .../valorizacion_mineral/:id/datos: corrige solo datos de
 * fondo (no tocan el cálculo). Sirve también con la valorización ya
 * VALORIZADA mientras el back tenga VALORIZACION_PERMITIR_EDITAR_DATOS=true
 * (etapa de migración); si no, responde 400. Solo se toca lo que se manda.
 */
export interface ActualizarDatosValorizacionRequest {
  fechaValorizacion?: string; // 'YYYY-MM-DD'
  /** Cadena vacía = sin observaciones. */
  observaciones?: string;
}

// ==========================================================
// ENTIDADES DE APORTE
//
// `EntidadAporte` y `DetalleAporte` son los mismos tipos que usa
// ParametricasService (fuente de verdad: parametricas.models.ts).
// ==========================================================

export type OrdenDireccionValorizacion = 'ASC' | 'DESC';

export interface FiltrosValorizacionMineral {
  page: number;
  limit: number;
  /** Busca por nombre del proveedor (de la recepción asociada) */
  busqueda?: string;
  /** Código o número de operación de la recepción asociada */
  codigoOperacion?: string;
  /** N° de carnet del proveedor de la recepción asociada */
  numeroDocumento?: string;
  idEstadoValorizacion?: number;
  fechaDesde?: string; // 'YYYY-MM-DD'
  fechaHasta?: string; // 'YYYY-MM-DD'
  /** Campo por el que se ordena. Por defecto 'id' */
  orderBy?: 'id' | 'codigoOperacion' | 'fechaValorizacion' | 'numeroDocumento' | 'estado';
  /** Por defecto 'DESC' (más nuevos primero) */
  orderDirection?: OrdenDireccionValorizacion;
}

export interface ValorizacionesMineralPaginadas {
  data: ValorizacionMineral[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ==========================================================
// REPORTE DE VALORIZACIONES (solo genera el Excel; no hay vista de resultados)
// ==========================================================

export type EstadoReporteValorizacion =
  | 'ambas'
  | 'pre_valorizadas'
  | 'valorizadas';

export type EntregadoReporteValorizacion =
  | 'ambos'
  | 'entregados'
  | 'no_entregados';

/** Filtros del reporte de valorizaciones. Las 3 formas de acotar por fecha
 *  son EXCLUYENTES: rango (fechaDesde + fechaHasta), año + mes, o año + semana
 *  ISO. Sin ninguna → todo el histórico. `mes` y `semana` requieren `anio`. */
export interface FiltroReporteValorizacion {
  /** Por defecto 'ambas' (pre-valorizadas y valorizadas). */
  estado?: EstadoReporteValorizacion;
  /** Por defecto 'ambos'. */
  entregado?: EntregadoReporteValorizacion;
  /** Opcional: limita a una sola codificación. */
  idCodificacion?: number;
  fechaDesde?: string; // 'YYYY-MM-DD'
  fechaHasta?: string; // 'YYYY-MM-DD'
  anio?: number;
  mes?: number; // 1-12
  semana?: number; // 1-53 (ISO)
}

/** GET reportes/valorizacion_mineral/resumen: mismos filtros que el Excel, sin filas. */
export interface ResumenReporteValorizacion {
  cantidad: number;
  cantidadPreValorizadas: number;
  cantidadValorizadas: number;
  cantidadEntregados: number;
  cantidadNoEntregados: number;
  totalSacos: number;
  totalPesoKg: number;
  totalMontoBrutoBs: number;
  totalMontoPagarBs: number;
  totalMontoNetoBs: number;
  porCodificacion: {
    codigo: string;
    cantidad: number;
    totalSacos: number;
    totalPesoKg: number;
    totalMontoPagarBs: number;
  }[];
}
