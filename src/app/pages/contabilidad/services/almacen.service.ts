import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import {
  AlmacenOpcion,
  EntregaAlmacenRequest,
  EntregaAlmacenResponse,
  ResumenAlmacen,
} from '../models/almacen.models';

/** Almacén de la empresa (kardex de inversión tipo ALMACEN). */
@Injectable({ providedIn: 'root' })
export class AlmacenService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/contabilidad/almacen`;

  listar(): Observable<AlmacenOpcion[]> {
    return this.http.get<AlmacenOpcion[]>(this.baseUrl);
  }

  entregar(data: EntregaAlmacenRequest): Observable<EntregaAlmacenResponse> {
    return this.http.post<EntregaAlmacenResponse>(`${this.baseUrl}/entrega`, data);
  }

  resumen(idKardex: string, desde?: string | null, hasta?: string | null): Observable<ResumenAlmacen> {
    let params = new HttpParams();
    if (desde) params = params.set('desde', desde);
    if (hasta) params = params.set('hasta', hasta);
    return this.http.get<ResumenAlmacen>(`${this.baseUrl}/${idKardex}/resumen`, { params });
  }
}
