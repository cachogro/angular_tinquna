/**
 * Un solo campo "N° de comprobante, transacción, factura o recibo" en todos
 * los formularios de registro (caja, kardex, libreta bancaria, fondos a
 * rendir). En la BD siguen las dos columnas (nro_comprobante / factura_recibo):
 * lo que se teclea va al comprobante y factura_recibo queda vacío.
 *
 * Al editar un registro viejo:
 *  - solo con factura/recibo → se muestra en el campo único (y al guardar
 *    pasa al comprobante);
 *  - con los dos llenos y distintos → el campo muestra el comprobante y la
 *    factura se CONSERVA tal cual (se avisa debajo del campo), para no
 *    perderla ni pasar el largo máximo juntándolos.
 */
export function unirComprobante(
  nroComprobante: string | null | undefined,
  facturaRecibo: string | null | undefined,
): { comprobante: string; facturaConservada: string } {
  const nro = (nroComprobante ?? '').trim();
  const factura = (facturaRecibo ?? '').trim();
  if (!nro) return { comprobante: factura, facturaConservada: '' };
  if (!factura || factura.toUpperCase() === nro.toUpperCase()) {
    return { comprobante: nro, facturaConservada: '' };
  }
  return { comprobante: nro, facturaConservada: factura };
}
