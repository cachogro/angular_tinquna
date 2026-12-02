export type TipoEvento = 'ACTIVIDAD' | 'REUNION' | 'RECORDATORIO';
export type PrioridadEvento = 'NORMAL' | 'ALTA';
export type AlcanceEvento = 'PERSONAL' | 'TODOS' | 'ROLES' | 'USUARIOS';
export type EstadoEvento = 'PROGRAMADO' | 'CANCELADO';
export type FiltroAgenda = 'TODOS' | 'PERSONALES' | 'EQUIPO';
export type ClaseNotificacion = 'RECORDATORIO' | 'NUEVO' | 'MODIFICADO' | 'CANCELADO';

/** GET /agenda, /agenda/:id. Fechas en ISO (UTC); se muestran en hora de Bolivia. */
export interface EventoAgenda {
  id: string;
  titulo: string;
  descripcion: string | null;
  tipo: TipoEvento;
  prioridad: PrioridadEvento;
  fechaInicio: string;
  fechaFin: string | null;
  todoElDia: boolean;
  lugar: string | null;
  avisoMinutos: number | null;
  alcance: AlcanceEvento;
  idsRoles: string[];
  idsUsuarios: string[];
  estado: EstadoEvento;
  motivoCancelacion: string | null;
  creador: { idUsuario: string; nombre: string };
  /** "Todo el equipo", "Operador, Técnico"... null si es personal. */
  destinatarios: string | null;
  esMio: boolean;
  puedeEditar: boolean;
  completado: boolean;
  completadoEn: string | null;
}

/** GET /agenda/resumen (panel principal). */
export interface ResumenAgenda {
  hoy: EventoAgenda[];
  proximos: EventoAgenda[];
  atrasados: EventoAgenda[];
  pendientesHoy: number;
  puedeProgramarEquipo: boolean;
}

/** POST /agenda, PATCH /agenda/:id */
export interface GuardarEvento {
  titulo: string;
  descripcion: string | null;
  tipo: TipoEvento;
  prioridad: PrioridadEvento;
  fechaInicio: string;
  fechaFin: string | null;
  todoElDia: boolean;
  lugar: string | null;
  avisoMinutos: number | null;
  alcance: AlcanceEvento;
  idsRoles: string[];
  idsUsuarios: string[];
}

export interface NotificacionAgenda {
  idEvento: string;
  clase: ClaseNotificacion;
  tambienNovedad: boolean;
  titulo: string;
  tipo: TipoEvento;
  prioridad: PrioridadEvento;
  fechaInicio: string;
  fechaFin: string | null;
  todoElDia: boolean;
  lugar: string | null;
  creador: string;
  /** Cuándo saltó el aviso o cuándo fue la novedad. */
  fecha: string;
}

export interface NotificacionesAgenda {
  noLeidas: number;
  items: NotificacionAgenda[];
}

export interface RolDestinatario {
  id: string;
  nombre: string;
  codigo: string;
  usuarios: number;
}

export interface UsuarioDestinatario {
  id: string;
  usuario: string;
  nombre: string;
  roles: string;
}

export interface DestinatariosAgenda {
  roles: RolDestinatario[];
  usuarios: UsuarioDestinatario[];
}
