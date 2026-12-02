export type TablaRevision = 'CAJA' | 'BANCO' | 'KARDEX';

export interface MontoRevision {
  etiqueta: string;
  valor: number;
  moneda: 'BOB' | 'USD' | string;
}

/** Lo que pide irAGestionKardex para abrir el kardex de la persona. */
export interface KardexDestinoRevision {
  tipo: string;
  idActorProductivoMinero: string | null;
  idPersona: string | null;
  idCliente: string | null;
  idLaboratorio: string | null;
  idInversion: string | null;
  subKardex: string | null;
  nombreDestinatario: string | null;
}

export interface FilaRevision {
  tabla: TablaRevision;
  id: string;
  fecha: string;
  folio: string | null;
  concepto: string;
  lugar: string;
  montos: MontoRevision[];
  idPlanCuentas: number | null;
  planCuentas: string | null;
  idPlanCuentasMedio: number | null;
  planCuentasMedio: string | null;
  sinCuenta: boolean;
  kardex: KardexDestinoRevision | null;
}

export interface DestinoRevision {
  ruta: string;
  queryParams?: Record<string, string>;
  kardex?: KardexDestinoRevision;
}

/** Una operación (recibo, traspaso, pago, movimiento suelto...) por revisar. */
export interface ItemRevision {
  clave: string;
  tipo: string;
  idOrigen: string;
  titulo: string;
  detalle: string;
  fecha: string;
  fechaRegistro: string;
  registradoPor: { usuario: string; nombre: string };
  montos: MontoRevision[];
  sinCuenta: number;
  filas: FilaRevision[];
  destino: DestinoRevision | null;
}

export interface UsuarioRevision {
  usuario: string;
  nombre: string;
  cantidad: number;
}

/** GET contabilidad/revision-contable */
export interface ListaRevision {
  total: number;
  usuarios: UsuarioRevision[];
  items: ItemRevision[];
}

/** GET contabilidad/revision-contable/resumen (campana y panel principal). */
export interface ResumenRevision {
  esRevisor: boolean;
  total: number;
  sinCuenta: number;
  usuarios: UsuarioRevision[];
  ultimos: ItemRevision[];
}
