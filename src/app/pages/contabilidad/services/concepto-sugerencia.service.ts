// src/app/pages/contabilidad/services/concepto-sugerencia.service.ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';

/** Conceptos / detalles ya usados en contabilidad (recibos, caja, banco,
 *  kardex, fondos, traspasos...), para autocompletar al escribir. */
@Injectable({ providedIn: 'root' })
export class ConceptoSugerenciaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${APP_CONFIG.apiUrl}/contabilidad/conceptos/sugerencias`;

  sugerir(q: string, limit = 30): Observable<string[]> {
    let params = new HttpParams().set('limit', limit);
    const texto = (q ?? '').trim();
    if (texto) params = params.set('q', texto);
    return this.http
      .get<string[]>(this.url, { params })
      .pipe(catchError(() => of([] as string[])));
  }
}
