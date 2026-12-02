/** Kardex al que fue dirigido un movimiento de caja / banco (viene del back). */
export interface KardexDestino {
  codigo: string;
  /** Titular del kardex (persona, actor, cliente, laboratorio o inversión). */
  titular: string;
}

/**
 * Texto del kardex al que fue dirigido un movimiento, para mostrarlo al lado
 * de quien recibió/entregó la plata: "MARTA MARCA RAMOS - KA-005 TOQA KASA".
 * Solo si corresponde: sin kardex devuelve ''. Si el titular es la misma
 * persona que recibió, va solo el código ("ANTONIO FLORES - KS-004").
 */
export function textoKardexDestino(
  nombre: string | null | undefined,
  destinos: KardexDestino[] | null | undefined,
): string {
  if (!destinos?.length) return '';
  const quien = (nombre ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  return destinos
    .map((d) => {
      const titular = (d.titular ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
      return !titular || titular === quien ? d.codigo : `${d.codigo} ${titular}`;
    })
    .join(', ');
}
