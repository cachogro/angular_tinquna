import { Injectable, Provider } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';

/** Textos del paginador de Material en español para todas las bandejas. */
@Injectable()
export class PaginadorEs extends MatPaginatorIntl {
  override itemsPerPageLabel = 'Por página:';
  override nextPageLabel = 'Página siguiente';
  override previousPageLabel = 'Página anterior';
  override firstPageLabel = 'Primera página';
  override lastPageLabel = 'Última página';

  override getRangeLabel = (page: number, pageSize: number, length: number): string => {
    if (length === 0 || pageSize === 0) return `0 de ${length}`;
    const desde = page * pageSize;
    const hasta = Math.min(desde + pageSize, length);
    return `${desde + 1} – ${hasta} de ${length}`;
  };
}

export function providePaginadorEs(): Provider {
  return { provide: MatPaginatorIntl, useClass: PaginadorEs };
}
