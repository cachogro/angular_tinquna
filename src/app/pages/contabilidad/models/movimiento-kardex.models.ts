// src/app/pages/contabilidad/models/movimiento-kardex.models.ts
// Líneas del kardex de anticipos (contabilidad.movimiento_kardex).
//   DEBE  = anticipo entregado (sube la deuda del destinatario)
//   HABER = pago / descuento (la baja)
import {
  PlanCuentas,
  FormaPago,
  KardexSubcuenta,
  MonedaCuenta,
} from '../../configurations/parametricas/models/parametricas.models';
import { Kardex } from './kardex.models';
import { MedioPagoRequest } from './medio-pago.models';

export type { PlanCuentas, FormaPago, KardexSubcuenta };

/** RECONOCIMIENTO: bono con el mismo monto en DEBE y HABER; no cambia el saldo. */
export type TipoMovimientoKardexLinea = 'DEBE' | 'HABER' | 'RECONOCIMIENTO';

/** Persona tal como viene anidada como cobrador (subset). */
export interface PersonaEnMovimientoKardex {
  id: string | number;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno?: string | null;
}

export interface MovimientoKardex {
  id: string;
  idKardex: string;
  numeroLinea: number;
  fecha: string;
  /** N° real de la transacción bancaria (transferencia / QR / depósito). */
  nroComprobante?: string | null;
  /** Documento que respalda la línea (ej. "REC:C-406", "DET. ADJ."). */
  facturaRecibo?: string | null;
  detalle: string;
  /** Lote de mineral (venta / liquidación a un cliente). */
  lote?: string | null;
  idSubcuenta?: number | null;
  subcuenta?: KardexSubcuenta | null;
  idFormaPago?: number | null;
  formaPago?: FormaPago | null;
  /** Cuenta bancaria usada (solo formas de pago bancarias / transacción). */
  idCuentaBancaria?: number | null;
  cuentaBancaria?: {
    id: number;
    numeroCuenta: string;
    moneda?: string;
    alias?: string | null;
    entidadFinanciera?: { id: number; nombre: string; sigla: string } | null;
  } | null;
  /** Categoría contable (catálogo plan-cuentas). */
  idPlanCuentas?: number | null;
  planCuentas?: PlanCuentas | null;
  idCobrador?: string | null;
  cobrador?: PersonaEnMovimientoKardex | null;
  /** Cobrador que no es una persona registrada (titular cliente / actor). */
  cobradorNombre?: string | null;
  /** Quién aprobó una línea sin recibo (las de recibo lo toman del recibo). */
  idPersonaAutorizo?: string | null;
  idValorizacion?: string | null;
  valorizacion?: { id: string | number } | null;
  /** Moneda de la línea (BS por defecto). En USD la caja o el banco reciben
   *  dólares y el kardex el equivalente en Bs. */
  moneda?: MonedaCuenta;
  /** Bs por 1 USD ("6.9600"); null en BS. */
  tipoCambio?: string | null;
  /** Importe original en USD ("0.00" si la línea es BS). */
  debeUsd?: string;
  haberUsd?: string;
  /** Kardex de almacén: costo de lo entregado en la línea HABER de una entrega (sql 236). */
  costoAlmacen?: string | null;
  /** Línea del deudor en una entrega de almacén: id de la línea del almacén (sql 236). */
  idMovimientoAlmacen?: string | null;
  /** SIEMPRE en Bs (en USD, ya convertidos con el tipo de cambio). */
  debe: string;
  haber: string;
  saldo: string;
  /** Documento que generó la línea (recibo, pago de valorización, bien en
   *  dación, fondo a rendir, venta de lote, préstamo): no se desactiva acá y
   *  solo se reclasifica. null = cargada a mano (su movimiento de caja o de
   *  libreta se corrige junto con ella). */
  origen?: { tipo: string; id: string; etiqueta: string } | null;
  /** Solo en la respuesta de registrar el pago de una deuda personal (HABER
   *  en un kardex PERSONAL/ASOCIADO): el recibo de ingreso, ya PROCESADO,
   *  que se generó en el mismo paso. */
  recibo?: { id: string; serie: string; numero: number; estado: string } | null;
  activo?: boolean;
  usuarioRegistro?: string | null;
  usuarioUltimaModificacion?: string | null;
  fechaRegistro?: string | null;
  fechaUltimaModificacion?: string | null;
}

/** POST /contabilidad/movimiento-kardex — sin `id` crea, con `id` edita. */
export interface GuardarMovimientoKardexRequest {
  /** Migración (RECIBO_NUMERO_MANUAL): N° del recibo físico si el registro emite recibo. */
  numeroRecibo?: number;
  id?: string | number;
  idKardex: string;
  fecha: string;
  /** N° real de la transacción bancaria. */
  nroComprobante?: string;
  /** Documento que respalda la línea (ej. "REC:C-406", "DET. ADJ."). */
  facturaRecibo?: string;
  detalle: string;
  lote?: string;
  idSubcuenta?: number;
  idFormaPago?: number;
  /** Obligatorio cuando la forma de pago es bancaria (transacción, QR, cheque…). */
  idCuentaBancaria?: number;
  idPlanCuentas?: number;
  idCobrador?: string;
  /** Cobrador como texto cuando no es una persona registrada. */
  cobradorNombre?: string;
  /** "Aprobado por": va al recibo si la línea genera uno; si no, a la línea. */
  idPersonaAutorizo?: string;
  idValorizacion?: string;
  /** Pago de deuda mixto (HABER nuevo): genera recibo de ingreso. */
  pagos?: MedioPagoRequest[];
  tipo: TipoMovimientoKardexLinea;
  /** En la moneda de la línea: en USD va en dólares. */
  monto: number;
  /** Por defecto BS. */
  moneda?: MonedaCuenta;
  /** Bs por 1 USD, > 0 y hasta 4 decimales. Obligatorio solo en USD. */
  tipoCambio?: number;
}

/** GET /contabilidad/movimiento-kardex?idKardex= */
/** GET /contabilidad/movimiento-kardex?idKardex&page&limit — paginado, la
 *  última línea primero (numeroLinea descendente). Sin page/limit el back
 *  usa page=1, limit=10. */
export interface MovimientosKardexResponse {
  kardex: Kardex;
  data: MovimientoKardex[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
