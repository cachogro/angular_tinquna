import { Observable, catchError, map, of } from 'rxjs';
import { Kardex, TipoKardex } from '../../models/kardex.models';
import { KardexService } from '../../services/kardex.service';

/** Campo del kardex que identifica a su titular, según el tipo. */
export type CampoTitularKardex =
  | 'idActorProductivoMinero'
  | 'idPersona'
  | 'idCliente'
  | 'idLaboratorio'
  | 'idInversion';

/**
 * Kardex ABIERTOS de un tipo, agrupados por titular (una sola consulta para
 * toda la lista): id del titular → [principal, sub-kardex 2, 3…].
 * Si falla, devuelve un mapa vacío (la columna muestra "—").
 */
export function kardexAbiertosPorTitular(
  servicio: KardexService,
  tipo: TipoKardex,
  campo: CampoTitularKardex,
): Observable<Map<string, Kardex[]>> {
  return servicio
    .listar({ tipo, estado: 'ABIERTO', limit: 2000, orderBy: 'codigo', orderDirection: 'ASC' })
    .pipe(
      map((res) => {
        const mapa = new Map<string, Kardex[]>();
        for (const k of res.data ?? []) {
          const id = String(k[campo] ?? '');
          if (!id) continue;
          mapa.set(id, [...(mapa.get(id) ?? []), k]);
        }
        for (const lista of mapa.values()) {
          lista.sort((a, b) => (a.subKardex ?? 0) - (b.subKardex ?? 0));
        }
        return mapa;
      }),
      catchError(() => of(new Map<string, Kardex[]>())),
    );
}
