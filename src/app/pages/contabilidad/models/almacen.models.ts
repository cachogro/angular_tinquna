/** Almacén (sql 236): kardex de una inversión tipo ALMACEN, solo montos. */
export interface AlmacenOpcion {
  id: string;
  codigo: string;
  nombre: string;
  saldoActual: string;
}

/** POST contabilidad/almacen/entrega */
export interface EntregaAlmacenRequest {
  /** Kardex del deudor (actor, asociado o personal). */
  idKardex: string;
  idKardexAlmacen?: string;
  fecha: string;
  /** Lo cobrado al deudor (DEBE en su kardex, HABER en el almacén). */
  monto: number;
  /** Lo que costó lo entregado. */
  costo: number;
  detalle: string;
  nroComprobante?: string;
}

export interface EntregaAlmacenResponse {
  almacen: { idKardex: string; codigo: string; idMovimiento: string };
  deudor: { idKardex: string; codigo: string; idMovimiento: string };
  monto: number;
  costo: number;
  ganancia: number;
}

export interface EntregaAlmacenFila {
  idMovimiento: string;
  fecha: string;
  detalle: string;
  deudor: { codigo: string; idKardex: string } | null;
  cobrado: number;
  costo: number;
  ganancia: number;
}

/** GET contabilidad/almacen/:idKardex/resumen */
export interface ResumenAlmacen {
  kardex: { id: string; codigo: string; nombre: string; saldoInicial: number; fechaApertura: string | null };
  desde: string | null;
  hasta: string | null;
  compras: number;
  cobrado: number;
  costoEntregado: number;
  ganancia: number;
  otrasSalidas: number;
  /** Lo que queda en el almacén, a costo. */
  enAlmacen: number;
  entregas: EntregaAlmacenFila[];
}
