import { TipoKardex } from '../models/kardex.models';

/**
 * Nombres ÚNICOS de cada tipo de kardex, en el mismo orden, para todas las
 * pantallas: bandeja de Kardex (pestañas y columna Tipo) y "Actores
 * productivos y clientes" (pestañas y columna del nombre). Cambiar un nombre
 * aquí lo cambia en todas.
 *  - pestana: título de la pestaña / sección.
 *  - singular: un registro de ese tipo (columna Tipo del kardex, encabezado
 *    de la columna del nombre en su lista).
 */
export const TIPOS_KARDEX_ETIQUETAS: ReadonlyArray<{
  tipo: TipoKardex;
  pestana: string;
  singular: string;
}> = [
  { tipo: 'ACTOR', pestana: 'Compras (Actores)', singular: 'Actor productivo' },
  { tipo: 'ASOCIADO', pestana: 'Compras (Asociados)', singular: 'Asociado' },
  { tipo: 'CLIENTE', pestana: 'Ventas (Clientes)', singular: 'Cliente' },
  { tipo: 'LABORATORIO', pestana: 'Laboratorios', singular: 'Laboratorio' },
  { tipo: 'INVERSION', pestana: 'Inversiones', singular: 'Inversión' },
  { tipo: 'PERSONAL', pestana: 'Personal interno', singular: 'Personal interno' },
];

/** Nombre singular de un tipo de kardex (ej. ACTOR → "Actor productivo"). */
export function etiquetaTipoKardex(tipo: TipoKardex | null | undefined): string {
  return TIPOS_KARDEX_ETIQUETAS.find((t) => t.tipo === tipo)?.singular ?? '';
}

/** Título de la pestaña de un tipo de kardex (ej. ACTOR → "Compras (Actores productivos)"). */
export function pestanaTipoKardex(tipo: TipoKardex): string {
  return TIPOS_KARDEX_ETIQUETAS.find((t) => t.tipo === tipo)?.pestana ?? '';
}

/** Texto del botón que lleva al kardex, igual en todas las listas. */
export const TOOLTIP_VER_KARDEX = 'Ver kardex';
