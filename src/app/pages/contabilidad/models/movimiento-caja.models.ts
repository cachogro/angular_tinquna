// src/app/pages/contabilidad/models/movimiento-caja.models.ts
// Caja de flujo: registro maestro de la empresa. Mismo mecanismo que
// LibretaBanco, pero por (caja, moneda) — una caja opera en BS y USD a la
// vez, cada una con su propia cadena de períodos y saldo. Un recibo puede
// generar hasta dos movimientos acá (un INGRESO por lo aplicado a kardex y
// un EGRESO por la porción EFECTIVO). El back devuelve los montos como
// string ("3300.00").
import {
  PlanCuentas,
  MonedaCuenta,
} from '../../configurations/parametricas/models/parametricas.models';
import { PersonaMovimientoRef } from './libreta-banco.models';
import { KardexDestino } from 'src/app/shared/utils/kardex-destino.util';

export type TipoMovimientoCaja = 'INGRESO' | 'EGRESO';
export type TipoPeriodoCaja = 'MENSUAL' | 'GESTION';
export type EstadoPeriodoCaja = 'ABIERTO' | 'CERRADO';

export interface PeriodoCaja {
  id: string;
  idCaja: number;
  moneda: MonedaCuenta;
  tipo: TipoPeriodoCaja;
  gestion: number;
  /** 1-12 en MENSUAL; null en GESTION (fila de cierre anual). */
  mes: number | null;
  estado: EstadoPeriodoCaja;
  saldoInicial: string;
  totalIngreso: string;
  totalEgreso: string;
  /** Se fija al cerrar. */
  saldoFinal: string | null;
  responsable?: string | null;
  fechaCierre: string | null;
  cerradoPor: string | null;
}

export type TipoOrigenMovimiento =
  | 'RECIBO'
  | 'TRASPASO'
  | 'PAGO_VALORIZACION'
  | 'BIEN_DACION_VENTA'
  | 'BIEN_DACION_GASTO'
  // Constancia en 0 de una liquidación de minerales del kardex de un cliente.
  | 'LIQUIDACION_KARDEX'
  // Fondo a rendir entregado sin recibo, o devolución de su saldo sin recibo.
  | 'FONDO_RENDIR';

/** Documento que generó un movimiento de caja o de libreta. Con origen, el
 *  movimiento se corrige o anula desde ese documento, no desde la bandeja. */
export interface OrigenMovimiento {
  tipo: TipoOrigenMovimiento;
  id: string;
  etiqueta: string;
}

interface DestinoOrigen {
  icono: string;
  /** Pantalla desde la que se gestiona el documento. */
  ruta: string;
  pantalla: string;
}

export const DESTINO_ORIGEN_MOVIMIENTO: Record<TipoOrigenMovimiento, DestinoOrigen> = {
  RECIBO: { icono: 'receipt', ruta: '/contabilidad/recibos', pantalla: 'Recibos' },
  TRASPASO: { icono: 'sync_alt', ruta: '/contabilidad/traspasos', pantalla: 'Traspasos' },
  PAGO_VALORIZACION: {
    icono: 'payments',
    ruta: '/ui-components/valorizacion',
    pantalla: 'Valorización',
  },
  BIEN_DACION_VENTA: { icono: 'sell', ruta: '/contabilidad/kardex', pantalla: 'Kardex' },
  BIEN_DACION_GASTO: { icono: 'sell', ruta: '/contabilidad/kardex', pantalla: 'Kardex' },
  LIQUIDACION_KARDEX: { icono: 'menu_book', ruta: '/contabilidad/kardex', pantalla: 'Kardex' },
  FONDO_RENDIR: {
    icono: 'request_quote',
    ruta: '/contabilidad/fondo-rendir',
    pantalla: 'Fondos a rendir',
  },
};

export interface MovimientoCaja {
  id: string;
  idCaja: number;
  idPeriodoCaja: string;
  periodoCaja?: PeriodoCaja;
  moneda: MonedaCuenta;
  /** Bs por 1 USD con el que entró o salió el monto ("6.9600"); null en BS.
   *  Solo informativo: la caja en USD lleva su saldo en dólares. */
  tipoCambio?: string | null;
  /** Correlativo por (caja, moneda, gestión). */
  folio?: number | null;
  fecha: string;
  /** "Nº CPTE" — n° de transacción / comprobante del pago. */
  nroComprobante?: string | null;
  /** "FACTURA Y/O RECIBO" — referencia del recibo que originó el movimiento
   *  (ej. "R-0009"); presente cuando `idRecibo` no es null. */
  facturaRecibo?: string | null;
  idFormaPago?: number | null;
  /** Beneficiario / contraparte ("ENTREGA DE FONDOS A:"). Columna
   *  `entrega_fondos_a` (antes `nombres_apellidos`). */
  entregaFondosA?: string | null;
  /** Kardex al que fue dirigido (solo si corresponde): "- KA-005 TOQA KASA". */
  kardexDestino?: KardexDestino[];
  /** Sin kardex destino: kardex de la persona/actor, solo de referencia. */
  kardexReferencia?: KardexDestino[];
  /** Persona CI vinculada (null = solo texto libre en entregaFondosA). */
  idPersona?: string | null;
  persona?: PersonaMovimientoRef | null;
  concepto: string;
  /** "PLAN DE CUENTAS". Los movimientos que nacen de un recibo lo traen como
   *  objeto del catálogo (`idPlanCuentas` + `planCuentas`); los cargados a
   *  mano pueden traerlo como texto libre. */
  idPlanCuentas?: number | null;
  planCuentas?: PlanCuentas | string | null;
  /** Cuenta contable del medio (la caja): 110101001 Caja Moneda Nacional
   *  por defecto; editable durante la migración. */
  idPlanCuentasMedio?: number | null;
  planCuentasMedio?: PlanCuentas | null;
  /** Presente cuando el movimiento nace de generar un recibo. */
  idRecibo?: string | null;
  /** Presente cuando el movimiento nace de un traspaso caja↔banco. */
  idTraspaso?: string | null;
  /** Presente cuando el movimiento se cargó desde un kardex: al editarlo o
   *  desactivarlo acá, el back sincroniza esa línea. */
  idMovimientoKardex?: string | null;
  /** Documento que lo generó (recibo, traspaso, pago de valorización, bien en
   *  dación). null = manual o de kardex directo. */
  origen?: OrigenMovimiento | null;
  /** = entrada de efectivo. */
  ingreso: string;
  /** = salida de efectivo. */
  egreso: string;
  /** Saldo corriente tras el movimiento (por moneda). */
  saldo: string;
  activo: boolean;
  /** Hora en que se registró: ordena los reflejos bancarios del mismo día. */
  fechaRegistro?: string | null;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
}

export interface CajaEnMovimiento {
  id: number;
  nombre: string;
  moneda: MonedaCuenta;
  saldoInicial: number;
  fechaSaldoInicial: string | null;
}

/** Movimiento de una libreta bancaria (misma moneda) reflejado en la caja
 *  de flujo principal: solo informativo, no mueve el saldo de caja. */
export interface ReflejoBancoCaja {
  id: string;
  fecha: string;
  folio: number | null;
  /** "BNB 1234567" */
  cuenta: string;
  idCuentaBancaria: number;
  concepto: string;
  entregaFondosA: string | null;
  /** Kardex al que fue dirigido (solo si corresponde): "- KA-005 TOQA KASA". */
  kardexDestino?: KardexDestino[];
  /** Sin kardex destino: kardex de la persona/actor, solo de referencia. */
  kardexReferencia?: KardexDestino[];
  facturaRecibo: string | null;
  nroComprobante: string | null;
  medio: string | null;
  planCuentas: PlanCuentas | null;
  /** Cuenta contable del medio (la cuenta bancaria). */
  planCuentasMedio?: PlanCuentas | null;
  ingresoBanco: number;
  egresoBanco: number;
  idRecibo: string | null;
  idTraspaso: string | null;
  fechaRegistro: string | null;
}

/** Respuesta de GET /contabilidad/movimiento-caja */
export interface CajaFlujoResponse {
  caja: CajaEnMovimiento;
  periodos: PeriodoCaja[];
  movimientos: MovimientoCaja[];
  /** Solo en la caja principal: movimientos bancarios reflejados. */
  movimientosBanco?: ReflejoBancoCaja[];
  /** Solo en la caja principal (Bs): lo que un pago de valorización dejó a
   *  pago de deuda en un kardex. Se refleja sin sumar ni restar. */
  movimientosDeuda?: ReflejoDeudaCaja[];
}

/** Lo que un pago de valorización dejó a pago de deuda (abonos a kardex y
 *  descuentos): solo informativo, no mueve el saldo de caja. */
export interface ReflejoDeudaCaja {
  id: string;
  idPagoValorizacion: string;
  fecha: string;
  /** "VALORIZACIÓN ICC-2097" */
  concepto: string;
  entregaFondosA: string | null;
  kardexDestino?: KardexDestino[];
  /** Sin kardex destino: kardex de la persona/actor, solo de referencia. */
  kardexReferencia?: KardexDestino[];
  /** "VAL:ICC-2097" */
  facturaRecibo: string | null;
  codigo: string | null;
  /** Abonos a kardex + descuentos. */
  monto: number;
  descuentos: number;
  fechaRegistro: string | null;
}

/** POST /contabilidad/movimiento-caja — sin `id` crea, con `id` edita. */
export interface GuardarMovimientoCajaRequest {
  id?: string | number;
  idCaja: number;
  moneda: MonedaCuenta;
  /** Bs por 1 USD del día. Obligatorio si `moneda` = USD. */
  tipoCambio?: number;
  /** "YYYY-MM-DD" — define el mes/gestión del movimiento. */
  fecha: string;
  nroComprobante?: string;
  /** "FACTURA Y/O RECIBO" (ej. "FACT:19877"). Vacío = sin respaldo. */
  facturaRecibo?: string;
  idFormaPago?: number;
  /** Texto del beneficiario ("entrega de fondos a"). Con `idPersona` y sin
   *  esto, el back lo deriva de la persona. */
  entregaFondosA?: string;
  /** Persona CI elegida de la lista. Sin `idPersona` = texto libre. */
  idPersona?: string;
  /** Kardex ABIERTO de cualquier tipo (persona, actor, cliente, laboratorio,
   *  inversión): además de la caja, postea una línea en ese kardex
   *  (EGRESO = DEBE, INGRESO = HABER). Sin él, solo caja. */
  idKardex?: string;
  /** Al editar uno ya cargado en un kardex: true lo saca del kardex (queda solo en caja). */
  quitarKardex?: boolean;
  /** Cuenta bancaria de la empresa si el pago pasó por banco (depósito,
   *  transferencia, QR, cheque…): el movimiento va a la libreta de esa cuenta
   *  (la caja lo muestra como reflejo bancario). Al editar, lo pasa a banco. */
  idCuentaBancaria?: number;
  concepto: string;
  /** Id del catálogo de cuentas del plan de cuentas (parametrica.plan_cuentas). */
  idPlanCuentas?: number;
  tipo: TipoMovimientoCaja;
  /** > 0, hasta 2 decimales. */
  monto: number;
}

export interface FiltroMovimientoCajaRequest {
  idCaja: number;
  moneda: MonedaCuenta;
  gestion?: number;
  mes?: number;
}

/** Body de cerrar/reabrir mes. Para gestión se omite `mes`. */
export interface PeriodoCajaAccionRequest {
  idCaja: number;
  moneda: MonedaCuenta;
  gestion: number;
  mes?: number;
}
