// src/app/pages/contabilidad/services/memorandum.service.ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import {
  CrearMemorandumRequest,
  FiltrosMemorandum,
  Memorandum,
  MemorandumsPaginados,
  PrepararMemorandumResponse,
} from '../models/memorandum.models';

@Injectable({ providedIn: 'root' })
export class MemorandumService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/contabilidad/memorandum`;

  listar(filtros: FiltrosMemorandum = {}): Observable<MemorandumsPaginados> {
    let params = new HttpParams();
    if (filtros.page) params = params.set('page', filtros.page);
    if (filtros.limit) params = params.set('limit', filtros.limit);
    if (filtros.idPersona) params = params.set('idPersona', filtros.idPersona);
    if (filtros.gestion) params = params.set('gestion', filtros.gestion);
    if (filtros.estado) params = params.set('estado', filtros.estado);
    return this.http.get<MemorandumsPaginados>(this.baseUrl, { params });
  }

  /** CITE que tendría, N° de llamada sugerido, cargo, haber diario e historial. */
  preparar(idPersona: string, fecha?: string): Observable<PrepararMemorandumResponse> {
    let params = new HttpParams();
    if (fecha) params = params.set('fecha', fecha);
    return this.http.get<PrepararMemorandumResponse>(`${this.baseUrl}/preparar/${idPersona}`, { params });
  }

  crear(data: CrearMemorandumRequest): Observable<Memorandum> {
    return this.http.post<Memorandum>(this.baseUrl, data);
  }

  anular(id: string, motivo: string): Observable<Memorandum> {
    return this.http.patch<Memorandum>(`${this.baseUrl}/anular/${id}`, { motivo });
  }

  obtenerPdf(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/pdf`, { responseType: 'blob' });
  }
}
