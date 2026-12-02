import { Kardex } from '../models/kardex.models';

/** Persona con lo necesario para saber a qué kardex entrega por defecto. */
export interface PersonaParaKardex {
  id: string | number;
  idActorProductivoMinero?: string | number | null;
  kardexEnActor?: boolean;
}

const igual = (a: unknown, b: unknown) => a != null && b != null && String(a) === String(b);

/** Nombre del titular de un kardex (persona, actor, cliente, laboratorio o inversión). */
export function titularDeKardex(k: Kardex): string {
  if (k.persona) {
    return `${k.persona.nombres ?? ''} ${k.persona.apellidoPaterno ?? ''} ${k.persona.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ')
      .toUpperCase();
  }
  return (
    k.actorProductivoMinero?.nombre ??
    k.cliente?.nombre ??
    k.laboratorio?.nombre ??
    k.inversion?.nombre ??
    ''
  ).toUpperCase();
}

/**
 * Kardex que se propone al elegir a una persona como "Entregué fondos a":
 *  - representante de un actor (`kardexEnActor`, ej. un Puma de TOQA KASA):
 *    el kardex principal abierto de su actor;
 *  - si no: su propio kardex principal abierto (personal o asociado).
 * Solo es una sugerencia: el nombre no obliga a ningún kardex.
 */
export function kardexPorDefectoDePersona(
  persona: PersonaParaKardex,
  abiertos: Kardex[],
): Kardex | null {
  const principales = abiertos.filter((k) => k.subKardex == null);
  if (persona.kardexEnActor && persona.idActorProductivoMinero) {
    const delActor = principales.find(
      (k) => k.tipo === 'ACTOR' &&
        igual(k.idActorProductivoMinero ?? k.actorProductivoMinero?.id, persona.idActorProductivoMinero),
    );
    if (delActor) return delActor;
  }
  return (
    principales.find(
      (k) => (k.tipo === 'PERSONAL' || k.tipo === 'ASOCIADO') && igual(k.idPersona ?? k.persona?.id, persona.id),
    ) ?? null
  );
}
