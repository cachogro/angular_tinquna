// src/app/pages/contabilidad/models/reporte-plan-cuentas.models.ts
import {
  CategoriaPlanCuentas,
  MonedaCuenta,
  NaturalezaPlanCuentas,
  PlanCuentasResumen,
} from '../../configurations/parametricas/models/parametricas.models';

/** Filtros de GET /contabilidad/reportes/plan-cuentas[/:id]. Todos los
 *  opcionales salen del query string si no tienen valor. */
export interface FiltroReportePlanCuentas {
  moneda: MonedaCuenta;
  idCaja?: number;
  /** YYYY-MM-DD */
  fechaDesde?: string;
  /** YYYY-MM-DD */
  fechaHasta?: string;
}

export interface TotalesReporte {
  totalIngreso: number;
  totalEgreso: number;
  neto: number;
}

/** Cuenta imputable (tipo D) con movimientos. */
export interface FilaPlanCuentas extends TotalesReporte {
  /** null = "SIN PLAN DE CUENTAS" (no tiene detalle por id). */
  idPlanCuentas: number | null;
  codigo: string | null;
  nombre: string;
  nivel: number | null;
  naturaleza: NaturalezaPlanCuentas | null;
  categoria: CategoriaPlanCuentas | null;
  idPadre: number | null;
  cantidadMovimientos: number;
}

/** Subtotal de una cuenta de resumen (niveles 1-4) por la que suben movimientos. */
export interface GrupoPlanCuentas extends TotalesReporte {
  idPlanCuentas: number;
  codigo: string;
  nombre: string;
  nivel: number;
  naturaleza: NaturalezaPlanCuentas;
  idPadre: number | null;
  cantidadMovimientos: number;
}

export interface ResumenCuentasPlan {
  totales: TotalesReporte;
  planCuentas: FilaPlanCuentas[];
  grupos: GrupoPlanCuentas[];
}

export interface MovimientoReporteDestino {
  id: string;
  origen: 'CAJA' | 'BANCO';
  fecha: string;
  /** Caja (efectivo) o cuenta bancaria. */
  cuenta: string | null;
  concepto: string;
  contraparte: string | null;
  facturaRecibo: string | null;
  nroComprobante: string | null;
  formaPago: string | null;
  /** Subcuenta del movimiento (útil al ver el detalle de un grupo). */
  planCuentas: PlanCuentasResumen | null;
  ingreso: number;
  egreso: number;
}

/** Kardex con líneas en la cuenta (p. ej. a quiénes se dio anticipo con 110205). En Bs. */
export interface KardexDeCuenta {
  idKardex: string;
  codigo: string | null;
  numero: number;
  tipo: string;
  estado: string;
  titular: string;
  /** DEBE de las líneas en la cuenta (anticipos entregados). */
  cargos: number;
  /** HABER de las líneas en la cuenta (pagos, descuentos). */
  abonos: number;
  neto: number;
  /** Saldo actual del kardex completo (todas sus cuentas). */
  saldoActual: number;
  lineas: number;
  ultimaFecha: string;
}

export interface DetallePlanCuentas {
  planCuentas: PlanCuentasResumen & {
    naturaleza: NaturalezaPlanCuentas;
    categoria: CategoriaPlanCuentas | null;
  };
  totales: TotalesReporte & { cantidadMovimientos: number };
  movimientos: MovimientoReporteDestino[];
  kardex: KardexDeCuenta[];
}
