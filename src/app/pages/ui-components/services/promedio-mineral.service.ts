// src/app/pages/ui-components/services/promedio-mineral.service.ts
import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import { aHttpParams } from 'src/app/shared/utils/http-params.util';
import {
  AnteriorDisponible,
  CodificacionLote,
  FiltrosDisponibles,
  FiltroReportePromedio,
  FiltrosPromedio,
  GuardarPromedioRequest,
  ResumenReportePromedio,
  Paginado,
  PromedioMineral,
  PromediosPaginados,
  ValorizacionDisponible,
} from '../models/promedio-mineral.models';

@Injectable({ providedIn: 'root' })
export class PromedioMineralService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/comercio_interno/promedio_mineral`;

  /** Solo activas (paramétrica `codificacion-lote`); reemplaza a
   *  `promedio_mineral/codificaciones_lote`, que el back mantiene por compatibilidad. */
  codificacionesLote(): Observable<CodificacionLote[]> {
    return this.http.get<CodificacionLote[]>(
      `${APP_CONFIG.apiUrl}/parametricas/codificacion-lote`,
    );
  }

  disponibles(
    filtros: FiltrosDisponibles,
  ): Observable<Paginado<ValorizacionDisponible>> {
    return this.http.get<Paginado<ValorizacionDisponible>>(
      `${this.baseUrl}/disponibles`,
      { params: aHttpParams(filtros) },
    );
  }

  /** Valorizaciones anteriores al sistema que aún no están en un promedio
   *  vigente (con idPromedio, también las de ese promedio). */
  anterioresDisponibles(
    busqueda?: string,
    idPromedio?: string | null,
    codificacion?: string | null,
  ): Observable<AnteriorDisponible[]> {
    return this.http.get<AnteriorDisponible[]>(
      `${this.baseUrl}/anteriores_disponibles`,
      {
        params: aHttpParams({
          busqueda,
          idPromedio: idPromedio ?? undefined,
          codificacion: codificacion ?? undefined,
        }),
      },
    );
  }

  /** Código que tomará el próximo promedio de la codificación (vista previa). */
  siguienteCodigo(idCodificacion: string): Observable<{ codigo: string }> {
    return this.http.get<{ codigo: string }>(`${this.baseUrl}/siguiente_codigo`, {
      params: aHttpParams({ idCodificacion }),
    });
  }

  listar(filtros: FiltrosPromedio): Observable<PromediosPaginados> {
    return this.http.get<PromediosPaginados>(this.baseUrl, {
      params: aHttpParams(filtros),
    });
  }

  obtener(id: string): Observable<PromedioMineral> {
    return this.http.get<PromedioMineral>(`${this.baseUrl}/${id}`);
  }

  crear(data: GuardarPromedioRequest): Observable<PromedioMineral> {
    return this.http.post<PromedioMineral>(this.baseUrl, data);
  }

  /** `idsValorizacion` reemplaza la composición completa; omitirlo para
   *  editar solo los textos. */
  actualizar(
    id: string,
    data: GuardarPromedioRequest,
  ): Observable<PromedioMineral> {
    return this.http.patch<PromedioMineral>(`${this.baseUrl}/${id}`, data);
  }

  anular(id: string): Observable<PromedioMineral> {
    return this.http.delete<PromedioMineral>(`${this.baseUrl}/${id}`);
  }

  /** Totales del período con los mismos filtros que el Excel. */
  resumenReporte(
    filtros: FiltroReportePromedio,
  ): Observable<ResumenReportePromedio> {
    return this.http.get<ResumenReportePromedio>(
      `${this.baseUrl}/reporte/resumen`,
      { params: aHttpParams(filtros) },
    );
  }

  /** Excel de promedios. Se pide la respuesta completa para leer el nombre
   *  del archivo del header Content-Disposition. */
  descargarReporteExcel(
    filtros: FiltroReportePromedio,
  ): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.baseUrl}/reporte/excel`, {
      params: aHttpParams(filtros),
      responseType: 'blob',
      observe: 'response',
    });
  }
}
