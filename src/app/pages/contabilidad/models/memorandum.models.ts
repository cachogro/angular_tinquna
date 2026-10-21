// src/app/pages/contabilidad/models/memorandum.models.ts
// Memorándums de llamada de atención (y sanción) al personal interno.

export type TipoSancionMemorandum = 'NINGUNA' | 'DIAS' | 'MONTO';
export type EstadoMemorandum = 'EMITIDO' | 'ANULADO';
export type EstadoDescuentoMemorandum = 'SIN_SANCION' | 'PENDIENTE' | 'DESCONTADO';

/** Persona autorizada que puede firmar; cargo = sus roles. */
export interface FirmanteMemorandum {
  id: string;
  nombre: string;
  numeroDocumento: string | null;
  tratamiento: string | null;
  cargo: string | null;
}

export const ETIQUETA_TIPO_SANCION: Record<TipoSancionMemorandum, string> = {
  NINGUNA: 'Sin sanción (solo llamada de atención)',
  DIAS: 'Descuento de días de haber',
  MONTO: 'Multa en bolivianos',
};

export interface EmisorMemorandum {
  idPersona: string | null;
  nombre: string;
  ci: string | null;
  cargo: string | null;
  tratamiento: string | null;
}

/** Fila del listado y del historial de `preparar`. */
export interface MemorandumResumen {
  id: string;
  cite: string;
  fecha: string;
  asunto: string;
  numeroLlamada: number;
  ordinal: string;
  motivo: string;
  tipoSancion: TipoSancionMemorandum;
  /** "Tres (3) días", "Multa", "Ninguna". */
  sancion: string;
  importeSancion: number;
  /** SIN_SANCION | PENDIENTE (aún no entra a una boleta) | DESCONTADO. */
  estadoDescuento: EstadoDescuentoMemorandum;
  /** Boleta de sueldo en que se descontó la sanción. */
  boleta: { id: string; numero: number; fechaPago: string } | null;
  motivoAnulacion?: string | null;
  estado: EstadoMemorandum;
  /** `nombreCorto`: primer nombre y primer apellido (solo en el listado). */
  persona?: { id: string; nombre: string; nombreCorto?: string; numeroDocumento: string | null } | null;
  emisor?: EmisorMemorandum;
}

export interface MemorandumsPaginados {
  data: MemorandumResumen[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface FiltrosMemorandum {
  page?: number;
  limit?: number;
  idPersona?: string;
  gestion?: number;
  estado?: EstadoMemorandum;
}

export interface PrepararMemorandumResponse {
  persona: {
    id: string;
    nombre: string;
    numeroDocumento: string | null;
    /** El de persona_ci o Sr./Sra. según el sexo; null = solo el nombre. */
    tratamiento: string | null;
    cargo: string | null;
    /** Salario mensual / 30; null sin salario registrado. */
    haberDiario: number | null;
  };
  citeSugerido: string;
  numeroLlamadaSugerido: number;
  ordinalSugerido: string;
  /** Llamadas vigentes (no anuladas) con fecha hasta la del memorándum. */
  llamadasVigentes: number;
  /** Si la fecha es anterior a un memorándum ya emitido: por qué no se puede emitir. */
  avisoFecha: string | null;
  lugar: string | null;
  /** Personas con el check autorizado (sin el destinatario). */
  firmantes: FirmanteMemorandum[];
  historial: MemorandumResumen[];
}

export interface CrearMemorandumRequest {
  idPersona: string;
  cargo?: string;
  /** Persona autorizada que firma. */
  idPersonaEmisor: string;
  fecha: string;
  lugar?: string;
  asunto?: string;
  numeroLlamada?: number;
  motivo: string;
  tipoSancion?: TipoSancionMemorandum;
  diasSancion?: number;
  importeSancion?: number;
  /** Solo para cargar memorándums ya emitidos en papel. */
  numero?: number;
  observaciones?: string;
}

/** Respuesta de POST (el registro guardado). */
export interface Memorandum {
  id: string;
  gestion: number;
  numero: number;
  cite: string;
  fecha: string;
  asunto: string;
  numeroLlamada: number;
  tipoSancion: TipoSancionMemorandum;
  importeSancion: number | string;
  estado: EstadoMemorandum;
}
