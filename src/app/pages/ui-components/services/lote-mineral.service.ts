// src/app/pages/ui-components/services/lote-mineral.service.ts
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import { aHttpParams } from 'src/app/shared/utils/http-params.util';
import { PromedioMineral } from '../models/promedio-mineral.models';
import {
  FiltrosLote,
  GuardarLoteRequest,
  LoteMineral,
  LotesPaginados,
} from '../models/lote-mineral.models';

@Injectable({ providedIn: 'root' })
export class LoteMineralService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/comercio_interno/lote_mineral`;

  listar(filtros: FiltrosLote): Observable<LotesPaginados> {
    return this.http.get<LotesPaginados>(this.baseUrl, { params: aHttpParams(filtros) });
  }

  obtener(id: string): Observable<LoteMineral> {
    return this.http.get<LoteMineral>(`${this.baseUrl}/${id}`);
  }

  /** Promedios libres (con idLote, también los de ese lote). */
  promediosDisponibles(idLote?: string | null): Observable<PromedioMineral[]> {
    return this.http.get<PromedioMineral[]>(`${this.baseUrl}/promedios_disponibles`, {
      params: aHttpParams({ idLote: idLote ?? undefined }),
    });
  }

  siguienteCodigo(idCodificacionLote: string): Observable<{ codigo: string }> {
    return this.http.get<{ codigo: string }>(`${this.baseUrl}/siguiente_codigo`, {
      params: aHttpParams({ idCodificacionLote }),
    });
  }

  crear(data: GuardarLoteRequest): Observable<LoteMineral> {
    return this.http.post<LoteMineral>(this.baseUrl, data);
  }

  actualizar(id: string, data: GuardarLoteRequest): Observable<LoteMineral> {
    return this.http.patch<LoteMineral>(`${this.baseUrl}/${id}`, data);
  }

  anular(id: string): Observable<LoteMineral> {
    return this.http.delete<LoteMineral>(`${this.baseUrl}/${id}`);
  }
}
