// src/app/pages/contabilidad/utils/busqueda.util.ts
// Búsqueda de los autocompletes de kardex: cada palabra escrita debe aparecer
// (en cualquier orden), sin distinguir mayúsculas ni tildes.
//   "colavi terreno" encuentra "KA-003-2 · VARGAS COLQUE · COMPRA DE TERRENO COLAVI".

/** Minúsculas y sin tildes ("CAMIÓN" → "camion"). */
export function normalizarBusqueda(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** true si todas las palabras de `consulta` están en alguno de los `campos`. */
export function coincideBusqueda(
  consulta: string | null | undefined,
  ...campos: (string | number | null | undefined)[]
): boolean {
  const palabras = normalizarBusqueda(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return true;
  const base = normalizarBusqueda(campos.filter((c) => c != null && c !== '').join(' '));
  return palabras.every((p) => base.includes(p));
}

/** Descripción que entra en la búsqueda: solo la de los sub-kardex (la del
 *  principal es genérica, "ANTICIPO A CUENTA DE…", y llenaría la lista). */
export function descripcionBuscable(k: { subKardex?: number | null; descripcion?: string | null }): string {
  return k.subKardex ? (k.descripcion ?? '') : '';
}
