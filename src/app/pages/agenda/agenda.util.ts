import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { diaCalendarioBolivia } from 'src/app/shared/utils/fecha-bolivia.util';
import { EventoAgenda, NotificacionAgenda, TipoEvento } from './models/agenda.models';

/** Bolivia no tiene horario de verano: siempre UTC−4. */
const DESFASE_BOLIVIA = '-04:00';

export interface OpcionTipo {
  valor: TipoEvento;
  etiqueta: string;
  icono: string;
  ayuda: string;
}

export const TIPOS_EVENTO: OpcionTipo[] = [
  { valor: 'ACTIVIDAD', etiqueta: 'Actividad', icono: 'task_alt', ayuda: 'Algo que hay que hacer' },
  { valor: 'REUNION', etiqueta: 'Reunión', icono: 'groups', ayuda: 'Encuentro con otras personas' },
  {
    valor: 'RECORDATORIO',
    etiqueta: 'Recordatorio',
    icono: 'notifications_active',
    ayuda: 'Un aviso para no olvidar algo',
  },
];

export function tipoEvento(tipo: TipoEvento): OpcionTipo {
  return TIPOS_EVENTO.find((t) => t.valor === tipo) ?? TIPOS_EVENTO[0];
}

export interface OpcionAviso {
  valor: number | null;
  etiqueta: string;
}

export const AVISOS_CON_HORA: OpcionAviso[] = [
  { valor: null, etiqueta: 'Sin aviso' },
  { valor: 0, etiqueta: 'A la hora de inicio' },
  { valor: 10, etiqueta: '10 minutos antes' },
  { valor: 30, etiqueta: '30 minutos antes' },
  { valor: 60, etiqueta: '1 hora antes' },
  { valor: 120, etiqueta: '2 horas antes' },
  { valor: 1440, etiqueta: '1 día antes' },
];

export const AVISOS_TODO_EL_DIA: OpcionAviso[] = [
  { valor: null, etiqueta: 'Sin aviso' },
  { valor: 0, etiqueta: 'Ese mismo día' },
  { valor: 1440, etiqueta: '1 día antes' },
  { valor: 2880, etiqueta: '2 días antes' },
  { valor: 10080, etiqueta: '1 semana antes' },
];

export function textoAviso(minutos: number | null, todoElDia: boolean): string {
  const lista = todoElDia ? AVISOS_TODO_EL_DIA : AVISOS_CON_HORA;
  const opcion = lista.find((o) => o.valor === minutos);
  if (opcion) return opcion.etiqueta;
  if (minutos == null) return 'Sin aviso';
  if (minutos % 1440 === 0) return `${minutos / 1440} días antes`;
  if (minutos % 60 === 0) return `${minutos / 60} horas antes`;
  return `${minutos} minutos antes`;
}

// ---------------------------------------------------------------------------
// Días y horas (todo en hora de Bolivia, sin depender del reloj de la PC)
// ---------------------------------------------------------------------------

/** "YYYY-MM-DD" de hoy en Bolivia, según la hora del servidor. */
export function hoyBolivia(): string {
  return diaCalendarioBolivia(ahoraServidor().toISOString());
}

/** Suma días a un "YYYY-MM-DD". */
export function sumarDias(dia: string, dias: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" de un Date local (el que devuelve el datepicker). */
export function diaDeDate(fecha: Date): string {
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${m}-${d}`;
}

/** Date local 00:00 de un "YYYY-MM-DD" (para el datepicker). */
export function dateDeDia(dia: string): Date {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(a, m - 1, d);
}

/** Instante ISO de un día y hora de Bolivia: ("2026-11-14", "09:30"). */
export function isoBolivia(dia: string, hora = '00:00'): string {
  return `${dia}T${hora}:00${DESFASE_BOLIVIA}`;
}

const formatoHora = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "09:30" en hora de Bolivia. */
export function horaBolivia(iso: string | null | undefined): string {
  if (!iso) return '';
  const fecha = new Date(iso);
  return isNaN(fecha.getTime()) ? '' : formatoHora.format(fecha);
}

const formatoDiaLargo = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const formatoDiaCorto = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

function dateUtc(dia: string): Date {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

/** "jueves 14 de noviembre", sin "Hoy" ni "Mañana". */
export function textoFechaLarga(dia: string): string {
  return formatoDiaLargo.format(dateUtc(dia));
}

/** "Hoy", "Mañana", "Ayer" o "jueves 14 de noviembre". */
export function textoDia(dia: string, hoy = hoyBolivia()): string {
  if (dia === hoy) return 'Hoy';
  if (dia === sumarDias(hoy, 1)) return 'Mañana';
  if (dia === sumarDias(hoy, -1)) return 'Ayer';
  const texto = formatoDiaLargo.format(dateUtc(dia));
  return dia.slice(0, 4) === hoy.slice(0, 4) ? texto : `${texto} de ${dia.slice(0, 4)}`;
}

/** "Hoy", "Mañana" o "jue, 14 nov". */
export function textoDiaCorto(dia: string, hoy = hoyBolivia()): string {
  if (dia === hoy) return 'Hoy';
  if (dia === sumarDias(hoy, 1)) return 'Mañana';
  if (dia === sumarDias(hoy, -1)) return 'Ayer';
  return formatoDiaCorto.format(dateUtc(dia));
}

/** "Todo el día", "09:00" o "09:00 – 10:30". */
export function textoHorario(e: Pick<EventoAgenda, 'todoElDia' | 'fechaInicio' | 'fechaFin'>): string {
  if (e.todoElDia) return 'Todo el día';
  const inicio = horaBolivia(e.fechaInicio);
  if (!e.fechaFin) return inicio;
  const mismoDia = diaCalendarioBolivia(e.fechaFin) === diaCalendarioBolivia(e.fechaInicio);
  const fin = mismoDia
    ? horaBolivia(e.fechaFin)
    : `${textoDiaCorto(diaCalendarioBolivia(e.fechaFin))} ${horaBolivia(e.fechaFin)}`;
  return `${inicio} – ${fin}`;
}

/** Días ("YYYY-MM-DD") que ocupa el evento, para pintarlo en el calendario. */
export function diasDelEvento(e: EventoAgenda): string[] {
  const inicio = diaCalendarioBolivia(e.fechaInicio);
  if (e.todoElDia || !e.fechaFin) return [inicio];
  const fin = diaCalendarioBolivia(e.fechaFin);
  const dias = [inicio];
  let dia = inicio;
  while (dia < fin && dias.length < 32) {
    dia = sumarDias(dia, 1);
    dias.push(dia);
  }
  return dias;
}

/** Ya terminó (para resaltar lo atrasado o atenuar lo pasado). */
export function yaPaso(e: Pick<EventoAgenda, 'todoElDia' | 'fechaInicio' | 'fechaFin'>): boolean {
  const ahora = ahoraServidor().getTime();
  if (e.todoElDia) return diaCalendarioBolivia(e.fechaInicio) < hoyBolivia();
  return new Date(e.fechaFin ?? e.fechaInicio).getTime() < ahora;
}

/** Frase corta que explica una notificación. */
export function textoNotificacion(n: NotificacionAgenda): string {
  const dia = diaCalendarioBolivia(n.fechaInicio);
  const cuando = n.todoElDia
    ? `${textoDia(dia)} (todo el día)`
    : `${textoDia(dia)} a las ${horaBolivia(n.fechaInicio)}`;
  switch (n.clase) {
    case 'RECORDATORIO':
      return new Date(n.fechaInicio).getTime() <= ahoraServidor().getTime() && !n.todoElDia
        ? `Empezó ${cuando.charAt(0).toLowerCase()}${cuando.slice(1)}`
        : `Es ${cuando.charAt(0).toLowerCase()}${cuando.slice(1)}`;
    case 'NUEVO':
      return `${n.creador} te la programó · ${cuando}`;
    case 'MODIFICADO':
      return `${n.creador} hizo cambios · ${cuando}`;
    case 'CANCELADO':
      return `Se canceló · era ${cuando.charAt(0).toLowerCase()}${cuando.slice(1)}`;
  }
}

export function iconoNotificacion(n: NotificacionAgenda): string {
  switch (n.clase) {
    case 'RECORDATORIO':
      return 'alarm';
    case 'NUEVO':
      return 'event_available';
    case 'MODIFICADO':
      return 'edit_calendar';
    case 'CANCELADO':
      return 'event_busy';
  }
}
