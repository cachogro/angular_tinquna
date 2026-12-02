// src/app/pages/contabilidad/models/pago-valorizacion.models.ts
// Pago del líquido pagable de una valorización: transacción interna, SIN
// recibo (el respaldo es el PDF de la valorización firmado). Lo que se paga
// sale de la caja de flujo o de la libreta bancaria y no toca ningún kardex;
// lo que el proveedor deja a kardex, y los anticipos que la valorización ya
// le descontó, se anotan como HABER. Los montos vienen como string.
import {
  PlanCuentas,
  FormaPago,
} from '../../configurations/parametricas/models/parametricas.models';
import { TipoKardex } from './kardex.models';
import { MedioPago } from './medio-pago.models';
import { DatosPagoRequest } from './prestamo-personal.models';

/** Dueño de un kardex abierto: persona (PERSONAL o ASOCIADO), actor o cliente. */
export type DestinoKardexPago = 'PERSONAL' | 'ACTOR' | 'CLIENTE';

export interface KardexDestinoRequest {
  destino: DestinoKardexPago;
  idPersona?: string;
  idActorProductivoMinero?: string;
  idCliente?: string;
  /** Kardex elegido (principal o sub-kardex, ej. KA-005-2). */
  idKardex?: string;
}

/** Parte del líquido pagable que se deja a un kardex (HABER). */
export interface AbonoKardexRequest extends KardexDestinoRequest {
  /** > 0, hasta 2 decimales. */
  monto: number;
  /** Detalle del DEBE en el kardex de la valorización (abono a otro kardex). */
  detalle?: string;
  /** N° del talonario, ej. REC:R-0030. */
  nroComprobante?: string;
}

/** Parte del líquido que se deja sin pasar a otro kardex (ej. ingreso por
 *  deuda, REC:R-0030): no sale de caja, DEBE en el kardex de la valorización. */
export interface DescuentoPagoRequest {
  monto: number;
  detalle: string;
  nroComprobante?: string;
  idPlanCuentas?: number;
}

/** POST /contabilidad/pago-valorizacion */
/** Pago del transporte (reconocimiento), aparte del líquido. */
export interface TransportePagoRequest {
  monto: number;
  idFormaPago?: number;
  idCuentaBancaria?: number;
  nroComprobante?: string;
}

export interface RegistrarPagoValorizacionRequest extends DatosPagoRequest {
  /** Reconocimiento de transporte: su monto y medio (efectivo o banco). */
  transporte?: TransportePagoRequest;
  /** Entregué fondos a: quien físicamente recibió el pago (texto libre). */
  entregaFondosA?: string;
  /** Concepto del egreso en caja / libreta (editable). Sin él: "VALORIZACIÓN <código>". */
  concepto?: string;
  idValorizacionMineral: string;
  /** "YYYY-MM-DD" */
  fecha: string;
  /** La suma no puede superar el líquido; el resto es lo que se paga. */
  abonos?: AbonoKardexRequest[];
  /** Descuentos sin otro kardex (abonos + descuentos ≤ líquido). */
  descuentos?: DescuentoPagoRequest[];
  /** Obligatorio si la valorización tiene "otros anticipos". */
  kardexOtrosAnticipos?: KardexDestinoRequest;
  /** Kardex de la valorización elegido a mano (HABER del mineral y DEBE de
   *  lo pagado, abonos fuera y descuentos). Sin él, el back elige solo. */
  kardexValorizacion?: KardexDestinoRequest;
  /** true = el pago no se anota en ningún kardex. */
  sinKardexValorizacion?: boolean;
  /** true = los otros anticipos ya están en el kardex de la valorización
   *  (recibo anterior o migración): sin egreso de caja ni DEBE nuevo. */
  otrosAnticiposEnKardex?: boolean;
  /** Lo que deja a pago de su deuda en el kardex de la valorización (sin caja). */
  montoDeuda?: number;
}

/** Kardex tal como lo resume el back en el pago. */
export interface KardexEnPago {
  idKardex: string;
  codigo: string;
  tipo: TipoKardex;
  nombre: string;
  idPersona: string | null;
  idActorProductivoMinero: string | null;
  idCliente: string | null;
}

export type ConceptoPagoValorizacion =
  | 'ABONO'
  | 'ANTICIPO'
  | 'OTROS_ANTICIPOS'
  | 'VALORIZACION'
  | 'CANCELADO'
  /** DEBE en el kardex de la valorización por un descuento (ej. REC:R-0030). */
  | 'DESCUENTO'
  /** DEBE por los descuentos de ley, debajo del HABER (que va por el VBV). */
  | 'DESCUENTO_LEY';
export type EstadoPagoValorizacion = 'REGISTRADO' | 'ANULADO';

export interface PagoValorizacionDetalle {
  id: string;
  concepto: ConceptoPagoValorizacion;
  idKardex: string;
  monto: string;
  kardex?: {
    id: string;
    codigo: string;
    tipo: TipoKardex;
    persona?: { nombres: string; apellidoPaterno?: string | null; apellidoMaterno?: string | null } | null;
    actorProductivoMinero?: { nombre: string } | null;
    cliente?: { nombre: string } | null;
  } | null;
}

export interface PagoValorizacion {
  id: string;
  idValorizacionMineral: string;
  /** Kardex del titular donde quedó el pago (null = pagado sin kardex). */
  idKardexTitular?: string | null;
  /** "YYYY-MM-DD" */
  fecha: string;
  montoLiquido: string;
  montoAbonoKardex: string;
  /** Lo que salió de caja o de la libreta. */
  montoPagado: string;
  idFormaPago?: number | null;
  formaPago?: FormaPago | null;
  idCuentaBancaria?: number | null;
  cuentaBancaria?: {
    id: number;
    numeroCuenta: string;
    entidadFinanciera?: { nombre: string; sigla?: string | null } | null;
  } | null;
  nroComprobante?: string | null;
  /** Medios de un pago mixto; vacío si salió por un solo medio (ese es
   *  `formaPago` / `cuentaBancaria` / `nroComprobante`). */
  medios?: MedioPago[];
  planCuentas?: PlanCuentas | null;
  personaAutorizo?: {
    id: string;
    nombres: string;
    apellidoPaterno: string | null;
    apellidoMaterno: string | null;
  } | null;
  estado: EstadoPagoValorizacion;
  detalles?: PagoValorizacionDetalle[];
}

/** GET /contabilidad/pago-valorizacion/preparar/:idValorizacion */
export interface PrepararPagoValorizacion {
  idValorizacionMineral: string;
  codigoOperacion: string;
  valorizada: boolean;
  proveedor: {
    idPersona: string | null;
    idActorProductivoMinero: string | null;
    nombre: string;
    /** Quien dejó el mineral, cuando lo entregó a nombre de su actor
     *  (corporación): `nombre` es entonces el actor. */
    entregadoPor?: string | null;
  };
  /** "YYYY-MM-DD" de la recepción del mineral. */
  fechaRecepcion?: string | null;
  /** "YYYY-MM-DD" de la valorización. */
  fechaValorizacion?: string | null;
  /** Puede ser negativo si los anticipos superan lo que vale el mineral. */
  liquidoPagable: number;
  /** max(líquido, 0): de acá salen los abonos a kardex y lo que se paga. */
  montoAPagar: number;
  /** Transporte de la valorización: se paga aparte (no está en montoAPagar). */
  transporte?: number;
  /** Anticipo de la recepción que la valorización descontó. */
  anticipo: number;
  otrosAnticipos: number;
  /** Otros anticipos entregados (entero): lo que saldría de caja si se dieron de palabra. */
  otrosAnticiposEgresoCaja: number;
  /** HABER automático que cancela el anticipo, por kardex. */
  anticipoEnKardex: (KardexEnPago & { monto: number })[];
  /** Parte del anticipo que no está cargada en ningún kardex. */
  anticipoSinKardex: number;
  /** Kardex que el sistema propone para la valorización (del anticipo o el
   *  principal del titular); se puede cambiar o dejar sin kardex. */
  kardexValorizacionPropuesto?: KardexEnPago | null;
  pagoVigente: PagoValorizacion | null;
}

// ---------------------------------------------------------------------------
// Valorización ANTERIOR AL SISTEMA (sin recepción ni valorización cargadas):
// solo código, fecha, kardex del titular y líquido pagable del papel.

/** POST /contabilidad/pago-valorizacion/anterior */
export interface RegistrarValorizacionAnteriorRequest extends DatosPagoRequest {
  /** Ej. BZL-2050 (único; no puede existir como recepción). */
  codigoOperacion: string;
  /** "YYYY-MM-DD": fecha del HABER en el kardex. */
  fechaValorizacion: string;
  /** "YYYY-MM-DD": fecha de lo que sale de caja/banco (por defecto, la de la valorización). */
  fecha?: string;
  idKardex: string;
  liquidoPagable: number;
  /** Anticipo del papel: ya es deuda en su kardex, se descuenta del líquido (sin caja). */
  anticipo?: number;
  /** Lo que deja a pago de su deuda (sin caja), del saldo = líquido − anticipo. */
  montoDeuda?: number;
  /** Descuentos de ley del papel: HABER = líquido + descuentos y DEBE aparte (sin caja). */
  descuentoLey?: number;
  entregaFondosA?: string;
}

/** Fila del listado de valorizaciones anteriores al sistema. */
export interface ValorizacionAnterior extends Omit<PagoValorizacion, 'idValorizacionMineral'> {
  idValorizacionMineral: null;
  codigoOperacion: string;
  /** "YYYY-MM-DD" */
  fechaValorizacion: string;
  idKardexTitular: string;
  kardexTitular?: PagoValorizacionDetalle['kardex'];
}

export interface ValorizacionesAnterioresPaginado {
  data: ValorizacionAnterior[];
  total: number;
  page: number;
  limit: number;
}
