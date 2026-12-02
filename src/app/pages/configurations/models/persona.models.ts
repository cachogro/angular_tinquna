// src/app/pages/configurations/models/persona.models.ts

export interface TipoDocumentoCatalogo {
  id: number;
  nombre: string;
}

export interface PersonaTipoCatalogo {
  id: number;
  nombre: string;
}

/** POST /parametricas/persona-tipo — sin `id` crea, con `id` actualiza.
 *  Solo el nombre (único); el backend lo guarda en mayúsculas. */
export interface GuardarPersonaTipoRequest {
  id?: number;
  nombre: string;
}

export interface TipoActorProductivoMineroCatalogo {
  id: string;
  descripcion: string;
}

export interface ActorProductivoMinero {
  id: string;
  idTipoActorProductivoMinero: string;
  tipoActorProductivoMinero?: TipoActorProductivoMineroCatalogo;
  nombre: string;
  direccion?: string;
  telefono?: string;
}

export interface PersonaTipoAsignado {
  idPersona: string;
  idPersonaTipo: number;
  personaTipo?: PersonaTipoCatalogo; // puede venir undefined si el backend tiene el bug de paginación+join
}

export interface PersonaCI {
  activo: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  id: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  idTipoDocumento: number;
  tipoDocumento?: TipoDocumentoCatalogo;
  numeroDocumento: string;
  celular: string;
  observaciones?: string | null;
  idActorProductivoMinero?: string | null;
  actorProductivoMinero?: ActorProductivoMinero | null;
  /** Entrega mineral a nombre de su actor (ej. una corporación): no tiene
   *  kardex propio, sus anticipos y pagos van al kardex del actor. */
  kardexEnActor?: boolean;
  personaTipos: PersonaTipoAsignado[];
  /** Solo para personal de la propia empresa (actor productivo minero id 1).
   *  Formato "YYYY-MM-DD". */
  fechaNacimiento?: string | null;
  fechaInicioLaboral?: string | null;
  /** Retiro (despido, renuncia...): último día trabajado y motivo. */
  fechaFinLabores?: string | null;
  motivoRetiro?: string | null;
  observacionRetiro?: string | null;
  direccion?: string | null;
  /** Salario mensual vigente en Bs (base de su boleta de pago). Solo personal
   *  de la empresa. El back lo devuelve como número o string decimal. */
  salarioMensual?: number | string | null;
  /** Opcionales, solo personal interno (salen en la planilla de sueldos). */
  nacionalidad?: string | null;
  sexo?: 'F' | 'M' | null;
  /** Sr., Lic., Ing.... null = Sr./Sra. según el sexo (o solo el nombre). */
  tratamiento?: string | null;
  /** true si puede figurar como "autorizó" en un recibo (ver
   *  `GET /comercio_interno/persona_ci/autorizadas`). */
  autorizado?: boolean;
  /** Solo en GET persona_ci/autorizadas: es la representante legal (autoriza todo pago por banco). */
  representanteLegal?: boolean;
}

/** id presente = actualizar (solo se mandan los campos a cambiar); sin id = crear (todos requeridos) */
export interface GuardarPersonaRequest {
  id?: string;
  nombres?: string;
  apellidoPaterno?: string;
  apellidoMaterno?: string;
  idTipoDocumento?: string | number;
  numeroDocumento?: string;
  celular?: string;
  tiposPersona?: number[];
  idActorProductivoMinero?: string | number | null;
  /** Ver PersonaCI.kardexEnActor. Requiere un actor que no sea la empresa. */
  kardexEnActor?: boolean;
  /** Solo se envían cuando el actor productivo minero es la propia empresa
   *  (id 1, "TINKURIKUNA"): registro completo de personal. Formato "YYYY-MM-DD". */
  fechaNacimiento?: string;
  fechaInicioLaboral?: string;
  direccion?: string;
  /** Obligatorio para personal de la empresa (> 0, hasta 2 decimales). */
  salarioMensual?: number;
  /** Opcionales, solo personal de la empresa; null para limpiarlos. */
  nacionalidad?: string | null;
  sexo?: 'F' | 'M' | null;
  /** Cualquier persona; null lo borra (vuelve a Sr./Sra. según el sexo). */
  tratamiento?: string | null;
}

export interface FiltrosPersona {
  page: number;
  limit: number;
  busqueda?: string;
  numeroDocumento?: string;
  idTipoPersona?: number;
  activo?: boolean;
  /** Campo por el que se ordena. Por defecto 'id' */
  orderBy?: 'id' | 'nombres' | 'numeroDocumento';
  /** Por defecto 'DESC' (más nuevos primero) */
  orderDirection?: 'ASC' | 'DESC';
}

export interface PersonasPaginadas {
  data: PersonaCI[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Tratamientos que se imprimen antes del nombre (memorándums y documentos). */
export const TRATAMIENTOS = ['Sr.', 'Sra.', 'Lic.', 'Ing.', 'Dr.', 'Dra.', 'Arq.', 'Univ.', 'Abog.', 'Prof.'];
