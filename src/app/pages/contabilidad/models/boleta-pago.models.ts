// src/app/pages/contabilidad/models/boleta-pago.models.ts
// Boleta de pago del personal: muestra el salario completo por ley; el
// recibo de EGRESO sale solo por el neto (líquido pagable − descuentos de
// préstamos). Si todo el sueldo va a la deuda, no se genera recibo.
import {
  DatosPagoRequest,
  MovimientoPrestamo,
  PersonaAutorizoEnPrestamo,
  PersonaEnPrestamo,
  ReciboEnPrestamo,
} from './prestamo-personal.models';
import type { LineaDetalleBoleta, TipoBoletaPago } from './planilla.models';

export type EstadoBoletaPago = 'PAGADA' | 'ANULADA';

export interface BoletaPago {
  id: string;
  numero: number;
  /** SUELDO, AGUINALDO, FINIQUITO o RETROACTIVO. */
  tipo: TipoBoletaPago;
  idPersona: string;
  persona?: PersonaEnPrestamo | null;
  fechaDesde: string;
  fechaHasta: string;
  fechaPago: string;
  /** Fecha y hora reales en que se emitió la boleta (ISO, la pone el servidor). */
  fechaHoraGeneracion?: string | null;
  diasTrabajados?: number | null;
  concepto: string;
  salarioBase: string;
  bonoAntiguedad: string;
  horasExtra: string;
  montoHorasExtra: string;
  diasDominicales?: string;
  montoDominicales?: string;
  otrosIngresos: string;
  /** Beneficios del mes (lactancia, natalidad...). */
  montoBeneficios?: string;
  totalGanado: string;
  aporteLaboral: string;
  rcIva: string;
  otrosDescuentosLey: string;
  /** Atrasos, salidas antes de hora y faltas descontados. */
  descuentoAtrasos?: string;
  /** Sanciones de memorándums descontadas (detalle en líneas SANCION). */
  descuentoSanciones?: string;
  minutosAtraso?: number;
  diasFalta?: string;
  totalDescuentosLey: string;
  liquidoPagable: string;
  /** Aportes que paga la empresa encima del sueldo (CNS, riesgo profesional...). */
  totalAportePatronal: string;
  totalDescuentoPrestamos: string;
  montoPagado: string;
  idRecibo?: string | null;
  recibo?: ReciboEnPrestamo | null;
  estado: EstadoBoletaPago;
  personaAutorizo?: PersonaAutorizoEnPrestamo | null;
  observaciones?: string | null;
  usuarioRegistro?: string | null;
  /** Solo en el detalle: líneas DESCUENTO_SUELDO del sub-libro de cada préstamo. */
  descuentosPrestamo?: MovimientoPrestamo[];
  /** Solo en el detalle: descuentos laborales, aportes patronales y rubros
   *  de aguinaldo / finiquito / retroactivo. */
  detalles?: LineaDetalleBoleta[];
}

export interface BoletasPaginadas {
  data: BoletaPago[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** GET /contabilidad/boleta-pago/resumen — personal interno que trabajaba
 *  en el mes: pagado = tiene boleta PAGADA con fecha de pago en ese mes. */
export interface ResumenBoletasMes {
  gestion: number;
  mes: number;
  totalPersonal: number;
  pagados: number;
  pendientes: number;
  totalNetoPagado: number;
  pendientesDetalle: { id: string; nombre: string }[];
}

export interface FiltrosBoleta {
  page?: number;
  limit?: number;
  idPersona?: string;
  tipo?: TipoBoletaPago;
  fechaDesde?: string;
  fechaHasta?: string;
}

/** GET /contabilidad/boleta-pago/preparar/:idPersona — montos como número. */
export interface PrestamoParaBoleta {
  id: string;
  numero: number;
  fecha: string;
  descripcion: string;
  monto: number;
  saldo: number;
  cuotaMensual: number;
  /** Cuota pactada, o el saldo si es menor. */
  descuentoSugerido: number;
}

export interface PrepararBoletaResponse {
  persona: {
    id: string;
    nombres: string;
    apellidoPaterno?: string | null;
    apellidoMaterno?: string | null;
    numeroDocumento?: string | null;
    fechaInicioLaboral?: string | null;
    /** Último día trabajado, si se registró su retiro: la boleta corta ahí. */
    fechaFinLabores?: string | null;
    motivoRetiro?: string | null;
    salarioMensual: number | null;
  };
  /** Configuración de sueldo de la persona; null = no configurada (nada automático). */
  configuracionSueldo: {
    tipoContrato: string | null;
    cargo: string | null;
    aplicaBonoAntiguedad: boolean;
    aplicaHorasExtra: boolean;
    aplicaAguinaldo: boolean;
    aplicaVacaciones: boolean;
    aplicaIndemnizacion: boolean;
    aplicaDesahucio: boolean;
    /** Marca asistencia: la boleta ofrece descontar atrasos. */
    controlaAsistencia: boolean;
    /** Sin el check, RC-IVA / otros descuentos no aparecen en la boleta. */
    aplicaRcIva?: boolean;
    aplicaOtrosDescuentosLey?: boolean;
    idHorarioTrabajo: number | null;
    conceptos: string[];
    /** Códigos de los descuentos al trabajador (AFP...); vacío = sin aporte laboral. */
    descuentosLaborales?: string[];
  } | null;
  /** Kardex PERSONAL abierto; null si no tiene (no se puede descontar préstamos). */
  kardex: { id: string; codigo: string; numero: number; saldoActual: number } | null;
  prestamos: PrestamoParaBoleta[];
  totalDescuentoSugerido: number;
}

export interface DescuentoPrestamoRequest {
  idPrestamo: string;
  monto: number;
}

/** POST /contabilidad/boleta-pago — emite y paga en un solo paso. Cada
 *  importe es opcional: si se envía, se usa tal cual; si se omite, el back lo
 *  calcula con la configuración de sueldos de la persona (ver
 *  PlanillaService.calcularSueldo). */
export interface EmitirBoletaRequest extends DatosPagoRequest {
  idPersona: string;
  fechaDesde: string;
  fechaHasta: string;
  fechaPago: string;
  diasTrabajados?: number;
  salarioBase?: number;
  bonoAntiguedad?: number;
  horasExtra?: number;
  valorHoraExtra?: number;
  montoHorasExtra?: number;
  diasDominicales?: number;
  valorDominical?: number;
  montoDominicales?: number;
  otrosIngresos?: number;
  /** false = no pagar en esta boleta los beneficios del mes. Por defecto true. */
  incluirBeneficios?: boolean;
  aporteLaboral?: number;
  descontarAtrasos?: boolean;
  descuentoAtrasos?: number;
  rcIva?: number;
  otrosDescuentosLey?: number;
  /** Omitido = cuota pactada de cada préstamo; enviado (aunque sea []) = tal cual. */
  descuentos?: DescuentoPrestamoRequest[];
  /** Anticipo de su kardex PERSONAL descontado del sueldo (Bs). El recibo sale por neto + anticipo. */
  descuentoAnticipo?: number;
  concepto?: string;
  observaciones?: string;
}
