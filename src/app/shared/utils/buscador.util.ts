// Buscador universal de las listas contables (caja de flujo, libretas
// bancarias): filtra en el front sobre lo ya cargado.

/** Mayúsculas, sin tildes, y "C-0012" / "C 12" / "C12" iguales a "C-12"
 *  (también "KA-008" = "KA 8", "ICC2183" = "ICC-2183"). */
export function normalizarBusqueda(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\b([A-Z]{1,4})[\s:-]*0*(\d)/g, '$1-$2')
    .replace(/[^A-Z0-9.,/\-]+/g, ' ')
    .trim();
}

/** Arma el texto buscable de una fila a partir de sus partes. */
export function textoBuscable(partes: unknown[]): string {
  return normalizarBusqueda(
    partes.filter((x) => x != null && x !== '').map(String).join(' '),
  );
}

/** Un monto en sus formas habituales: "600 600.00 600,00". */
export function montoBuscable(v: unknown): string {
  const n = Number(v);
  if (!n) return '';
  return `${n} ${n.toFixed(2)} ${n.toLocaleString('es-BO', { minimumFractionDigits: 2 })}`;
}

/** "KA-005 TOQA KASA ..." de una lista de kardex. */
export function kardexBuscable(l?: { codigo: string; titular: string }[] | null): string {
  return (l ?? []).map((k) => `${k.codigo} ${k.titular}`).join(' ');
}

/** Filtra filas: varias palabras = todas deben aparecer en el texto de la fila. */
export function filtrarPorBusqueda<T>(
  filas: T[],
  consulta: string,
  texto: (fila: T) => string,
): T[] {
  const terminos = normalizarBusqueda(consulta).split(' ').filter(Boolean);
  if (terminos.length === 0) return filas;
  return filas.filter((f) => {
    const t = texto(f);
    return terminos.every((x) => t.includes(x));
  });
}
