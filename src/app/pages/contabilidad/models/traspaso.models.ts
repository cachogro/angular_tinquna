// src/app/pages/contabilidad/models/traspaso.models.ts
// Traspaso interno caja de flujo <-> libreta bancaria: en una sola
// transacción genera un movimiento en movimiento_caja y otro en
// libreta_banco, enlazados entre sí. El back devuelve los montos como
// string ("1000.00").
import {
  PlanCuentas,
  MonedaCuenta,
} from '../../configurations/parametricas/models/parametricas.models';
import { MovimientoCaja } from './movimiento-caja.models';
import { MovimientoBanco } from './libreta-banco.models';

/** DEPOSITO = sale de caja y entra al banco. RETIRO = sale del banco y entra a caja.
 *  COMPRA_USD = con Bs de la caja o de una cuenta en Bs se compran dólares
 *  que entran a la caja en $us. ENTRE_BANCOS = de una cuenta bancaria a otra
 *  de la misma moneda; solo mueve las dos libretas, no la caja. */
export type TipoTraspaso = 'DEPOSITO' | 'RETIRO' | 'COMPRA_USD' | 'ENTRE_BANCOS';

/** Lo que costó en Bs una compra de dólares ($us × T.C.), al centavo, sea desde
 *  la caja o desde una cuenta. Mismo cálculo que el back. */
export function costoCompraUsd(montoUsd: number, tipoCambio: number): number {
  const bs = montoUsd * tipoCambio;
  if (!Number.isFinite(bs) || bs <= 0) return 0;
  return Math.round(bs * 100 + 1e-6) / 100;
}

export interface CajaEnTraspaso {
  id: number;
  nombre: string;
}

export interface EntidadFinancieraEnTraspaso {
  nombre: string;
  sigla?: string | null;
}

export interface CuentaBancariaEnTraspaso {
  id: number;
  numeroCuenta: string;
  alias?: string | null;
  entidadFinanciera?: EntidadFinancieraEnTraspaso | null;
}

/** Datos del autorizador congelados al registrar el traspaso (jsonb): si
 *  después se edita a la persona, el traspaso sigue mostrando el nombre de
 *  ese día. Los traspasos anteriores a la migración 069 traen null. */
export interface PersonaAutorizoEnTraspaso {
  id: string;
  nombres: string;
  apellidoPaterno?: string | null;
  apellidoMaterno?: string | null;
}

export interface Traspaso {
  id: string;
  tipo: TipoTraspaso;
  fecha: string;
  idCaja: number;
  caja?: CajaEnTraspaso | null;
  /** Derivada de la cuenta bancaria elegida (BS o USD). */
  moneda: MonedaCuenta;
  /** Bs por 1 USD; null en BS y en los traspasos en USD anteriores a la 084.
   *  Solo referencial: caja y banco se mueven en la moneda de la cuenta. */
  tipoCambio?: string | number | null;
  /** Null solo en una compra de dólares pagada con la caja. */
  idCuentaBancaria: number | null;
  cuentaBancaria?: CuentaBancariaEnTraspaso | null;
  /** Solo ENTRE_BANCOS: la cuenta que recibe (idCuentaBancaria entrega). */
  idCuentaBancariaDestino?: number | null;
  cuentaBancariaDestino?: CuentaBancariaEnTraspaso | null;
  /** Compra de dólares: lo que costó en Bs (los $us van en `monto`). */
  montoBs?: string | number | null;
  nroComprobante?: string | null;
  /** Cuenta imputable del plan (tipo D), p. ej. la del banco o la de caja.
   *  Se refleja en el movimiento de caja generado (la libreta bancaria no
   *  tiene esta columna, igual que en recibos). */
  idPlanCuentas?: number | null;
  planCuentas?: PlanCuentas | null;
  concepto: string;
  monto: string;
  /** Quién autorizó el traspaso; null en los registrados antes de la 069. */
  personaAutorizo?: PersonaAutorizoEnTraspaso | null;
  activo: boolean;
  movimientosCaja: MovimientoCaja[];
  movimientosBanco: MovimientoBanco[];
  usuarioRegistro?: string | null;
  fechaRegistro?: string | null;
}

/** POST /contabilidad/traspaso — sin `id` crea, con `id` edita. En edición
 *  no se puede cambiar `tipo` ni `idCuentaBancaria`. Sin `idCaja`: el back
 *  usa siempre la Caja id=1 ("CAJA PRINCIPAL"); mandarlo tira 400. */
export interface GuardarTraspasoRequest {
  id?: string | number;
  /** "YYYY-MM-DD" */
  fecha: string;
  /** Obligatoria en depósito y retiro; en una compra de dólares, la cuenta
   *  en Bs con que se pagó (sin ella, se pagó con la caja). */
  idCuentaBancaria?: number;
  /** Solo ENTRE_BANCOS: cuenta que recibe (misma moneda, distinta de la que entrega). */
  idCuentaBancariaDestino?: number;
  tipo: TipoTraspaso;
  nroComprobante?: string;
  /** Opcional. En edición, si se omite se limpia el que tenía antes —
   *  hay que reenviarlo si se quiere conservar. */
  idPlanCuentas?: number;
  concepto: string;
  /** > 0, hasta 2 decimales. */
  monto: number;
  /** Bs por 1 USD (> 0, hasta 4 decimales). Obligatorio si la cuenta
   *  bancaria es en USD, también al editar; en BS no se envía. */
  tipoCambio?: number;
  /** Debe salir de `GET /comercio_interno/persona_ci/autorizadas` (existe,
   *  activa y autorizada). En edición, si llega el mismo id el back conserva
   *  los datos originales; con otro id guarda los del nuevo autorizador. */
  idPersonaAutorizo: string;
}

export type OrdenTraspaso = 'fecha' | 'id' | 'monto';

/** GET /contabilidad/traspaso — paginado; sin page/limit el back usa
 *  page=1, limit=10. `busqueda` busca en concepto, N° de comprobante y
 *  nombres de quien autorizó. */
export interface FiltroTraspasoRequest {
  page?: number;
  limit?: number;
  idCaja?: number;
  idCuentaBancaria?: number;
  tipo?: TipoTraspaso;
  gestion?: number;
  busqueda?: string;
  orderBy?: OrdenTraspaso;
  orderDirection?: 'ASC' | 'DESC';
}

export interface TraspasosPaginados {
  data: Traspaso[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** GET /contabilidad/traspaso/reporte/excel — "Libro de traspasos". Todos
 *  opcionales; no acepta idCaja ni gestion (la gestión va como rango de fechas). */
export interface FiltroLibroTraspasos {
  idCuentaBancaria?: number;
  tipo?: TipoTraspaso;
  moneda?: MonedaCuenta;
  /** ACTIVO = vigentes, INACTIVO = desactivados; sin valor salen todos. */
  estado?: 'ACTIVO' | 'INACTIVO';
  fechaDesde?: string;
  fechaHasta?: string;
  /** Busca en el concepto o el N° de comprobante. */
  busqueda?: string;
}
