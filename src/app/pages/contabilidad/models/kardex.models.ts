// src/app/pages/contabilidad/models/kardex.models.ts
// Kardex: cuenta corriente de anticipos por actor productivo minero o por
// persona. Un solo kardex ABIERTO por destinatario; al cerrar se abre el
// siguiente número arrastrando el saldo (saldoCierre(N) = saldoInicial(N+1)).

// 'PERSONAL' = personal interno de la propia empresa (persona con
// idActorProductivoMinero === '1'); 'ASOCIADO' = el resto de personas
// (ligadas a otro actor, o sueltas — incluye null/vacío). El front decide
// cuál mandar mirando `persona.idActorProductivoMinero` antes de abrir el
// kardex; el back igual lo valida y rechaza si no coincide.
import { ResumenInteresKardex } from './kardex-interes.models';

export type TipoKardex =
  | 'ACTOR'
  | 'ASOCIADO'
  | 'PERSONAL'
  | 'CLIENTE'
  | 'LABORATORIO'
  | 'INVERSION';
export type EstadoKardex = 'ABIERTO' | 'CERRADO';

/** Actividad calculada por el back: baja lógica por días sin movimientos
 *  (KARDEX_DIAS_INACTIVIDAD del .env). Un kardex INACTIVO sigue en los
 *  listados pero no admite transacciones hasta que un ADMINISTRADOR /
 *  OPERADOR lo reactive. */
export type EstadoActividadKardex = 'ACTIVO' | 'INACTIVO';

export interface ActividadKardex {
  estado: EstadoActividadKardex;
  /** "YYYY-MM-DD": último movimiento, apertura o reactivación (lo más reciente). */
  ultimaActividad: string;
  /** "YYYY-MM-DD": día en que pasa (o pasó) a INACTIVO. */
  inactivoDesde: string;
  diasSinActividad: number;
  /** Límite vigente en días. */
  diasInactividad: number;
  /** Inactivado a mano (no por días): quién y por qué. */
  manual?: { por: string | null; motivo: string | null } | null;
}

/** Actor tal como viene anidado en el kardex (subset). */
export interface ActorEnKardex {
  id: string;
  nombre: string;
}

/** Persona tal como viene anidada en el kardex (subset). */
export interface PersonaEnKardex {
  id: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno?: string | null;
}

/** Cliente tal como viene anidado en el kardex (subset). */
export interface ClienteEnKardex {
  id: string;
  nombre: string;
}

/** Laboratorio tal como viene anidado en el kardex (subset). */
export interface LaboratorioEnKardex {
  id: string;
  nombre: string;
}

/** Inversión (construcción, vehículo, maquinaria) anidada en el kardex. */
export interface InversionEnKardex {
  id: string;
  nombre: string;
  tipo?: string;
}

export interface Kardex {
  id: string;
  tipo: TipoKardex;
  idActorProductivoMinero?: string | null;
  idPersona?: string | null;
  idCliente?: string | null;
  idLaboratorio?: string | null;
  idInversion?: string | null;
  actorProductivoMinero?: ActorEnKardex | null;
  persona?: PersonaEnKardex | null;
  cliente?: ClienteEnKardex | null;
  laboratorio?: LaboratorioEnKardex | null;
  inversion?: InversionEnKardex | null;
  /** N° del libro (1, 2, 3…), correlativo por destinatario. No es el id. */
  numero: number;
  /** Código legible y único, ej. "KA-001" (A = actor, S = asociado,
   *  P = personal, C = cliente, L = laboratorio, I = inversión). Lo asigna el back: nunca se envía. Al
   *  cerrar, el kardex nuevo recibe el siguiente código libre de su sigla. */
  codigo: string;
  /** null = kardex principal; 2, 3... = sub-kardex del mismo titular
   *  (código "KA-005-2"), con apertura, movimientos, saldo y cierre propios. */
  subKardex?: number | null;
  /** Solo con `agruparSubKardex`: sub-kardex del principal (para desplegar). */
  subKardexes?: Kardex[];
  gestion: number;
  descripcion: string;
  estado: EstadoKardex;
  saldoInicial: string;
  /** "TOTAL ANTICIPOS POR COBRAR": DEBE sube, HABER baja. */
  saldoActual: string;
  /** Se llena al cerrar. */
  saldoCierre?: string | null;
  idKardexAnterior?: string | null;
  kardexAnterior?: Partial<Kardex> | null;
  /** "YYYY-MM-DD" */
  fechaApertura?: string | null;
  fechaCierre?: string | null;
  cerradoPor?: string | null;
  /** ISO; se llena al reactivar un kardex INACTIVO. */
  fechaReactivacion?: string | null;
  reactivadoPor?: string | null;
  /** Null en kardex cerrados o anulados. */
  actividad?: ActividadKardex | null;
  /** Intereses por mora (van aparte del saldo). Null si nunca tuvo. */
  interes?: ResumenInteresKardex | null;
  activo?: boolean;
  usuarioRegistro?: string | null;
  usuarioUltimaModificacion?: string | null;
  fechaRegistro?: string | null;
  fechaUltimaModificacion?: string | null;
}

/** POST /contabilidad/kardex — abre el N°1 de un destinatario. */
export interface AbrirKardexRequest {
  tipo: TipoKardex;
  idActorProductivoMinero?: string;
  idPersona?: string;
  idCliente?: string;
  idLaboratorio?: string;
  idInversion?: string;
  descripcion?: string;
  gestion?: number;
  /** "YYYY-MM-DD"; sin ella el back usa hoy. */
  fechaApertura?: string;
  saldoInicial: number;
  /** true = abre un sub-kardex del titular (KA-005-2, KA-005-3...). */
  subKardex?: boolean;
}

/** Código con el sub-kardex resaltado: "KA-005-2 · CAMIÓN". */
export function etiquetaKardex(k: Pick<Kardex, 'codigo' | 'descripcion' | 'subKardex'>): string {
  return k.subKardex && k.descripcion ? `${k.codigo} · ${k.descripcion}` : k.codigo;
}

export type OrdenKardex =
  | 'id'
  | 'codigo'
  | 'numero'
  | 'gestion'
  | 'estado'
  | 'fechaApertura';

/** GET /contabilidad/kardex/reporte/deudas-totales/excel. El back marca
 *  INACTIVO según KARDEX_DIAS_INACTIVIDAD (.env), igual que el listado. */
export interface FiltroResumenDeudas {
  /** Sin tipo, el reporte incluye todos los tipos de kardex. */
  tipo?: TipoKardex;
}

/** GET /contabilidad/kardex — todos los parámetros son opcionales; sin
 *  ninguno trae todo paginado (default page=1, limit=10). */
export interface FiltrosKardex {
  page?: number;
  limit?: number;
  tipo?: TipoKardex;
  estado?: EstadoKardex;
  gestion?: number;
  /** Historial completo (N°1, N°2…) de un actor puntual. */
  idActorProductivoMinero?: string;
  /** Historial completo de una persona puntual. */
  idPersona?: string;
  /** Historial completo de un cliente puntual. */
  idCliente?: string;
  /** Historial completo de un laboratorio puntual. */
  idLaboratorio?: string;
  /** Historial completo de una inversión puntual. */
  idInversion?: string;
  /** Coincidencia parcial sin distinguir mayúsculas: "KA-001" trae ese
   *  kardex; "KA" trae todos los de actor. */
  codigo?: string;
  /** Busca en código, nombre de actor, nombres/apellidos de persona y descripción. */
  busqueda?: string;
  orderBy?: OrdenKardex;
  orderDirection?: 'ASC' | 'DESC';
  /** Pagina solo principales con sus sub-kardex en `subKardexes` (sin búsqueda). */
  agruparSubKardex?: boolean;
  /** Sin los INACTIVOS: listas donde se elige un kardex para un pago o movimiento nuevo. */
  soloActivos?: boolean;
}

export interface KardexPaginado {
  data: Kardex[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Valorización del titular de un kardex (solo consulta: no toca su saldo). */
export interface ValorizacionDeKardex {
  id: string;
  codigoOperacion: string;
  fechaValorizacion: string | null;
  estado: string | null;
  entregadoPor: string;
  totalLiquidacion: string | number;
  anticipos: number;
  liquidoPagable: string | number;
  /** null: no hay un pago registrado para esta valorización. */
  pago: {
    fecha: string;
    montoPagado: string | number;
    montoAbonoKardex: string | number;
  } | null;
}

export interface ValorizacionesDeKardexPaginado {
  data: ValorizacionDeKardex[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Respuesta de PATCH /contabilidad/kardex/:id/cerrar */
export interface CerrarKardexResponse {
  cerrado: Kardex;
  nuevo: Kardex;
}

/** Una fila de GET kardex/:id/inversion/resumen (principal o sub-kardex). */
export interface FilaResumenInversion {
  idKardex: string;
  codigo: string;
  numero: number;
  subKardex: number | null;
  principal: boolean;
  descripcion: string | null;
  estado: string;
  fechaApertura: string;
  saldoInicial: number;
  /** DEBE de sus líneas. */
  invertido: number;
  /** HABER (venta, devolución). */
  recuperado: number;
  /** Saldo actual = apertura + invertido − recuperado. */
  total: number;
  lineas: number;
}

/** GET kardex/:id/inversion/resumen — desde cualquier kardex de la inversión. */
export interface ResumenInversion {
  /** true = inversión (invertido / recuperado); false = un titular con sus
   *  sub-kardex (KA-011, KA-011-2...): DEBE / HABER / saldo. */
  esInversion: boolean;
  tipoKardex: string;
  /** En una inversión, la inversión; en otro kardex, el titular. */
  inversion:{ id: string; nombre: string; tipo: string | null; estado: string | null; presupuesto: number | null };
  kardex: FilaResumenInversion[];
  totales: { saldoInicial: number; invertido: number; recuperado: number; total: number };
  /** % del presupuesto ya invertido; null sin presupuesto. */
  porcentajePresupuesto: number | null;
  saldoPresupuesto: number | null;
}

/** PATCH kardex/:id/saldo-inicial — solo lo que cambia (al menos uno). */
export interface ModificarAperturaKardexRequest {
  /** Con signo: positivo nos debe / invertido (DEBE), negativo le debemos. */
  saldoInicial?: number;
  /** "YYYY-MM-DD"; su año pasa a ser la gestión. */
  fechaApertura?: string;
}
