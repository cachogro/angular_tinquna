// src/app/pages/ui-components/services/registro-mineral.service.ts
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import { aHttpParams } from 'src/app/shared/utils/http-params.util';
import {
  CodificacionCatalogo,
  DatosRemuestreo,
  FiltrosRegistroMineral,
  GuardarRegistroMineralRequest,
  RegistroMineral,
  RegistrosMineralPaginados,
  ResumenReporteRecepcion,
  ServiciosLaboratorio,
} from '../models/registro-mineral.models';

@Injectable({ providedIn: 'root' })
export class RegistroMineralService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/comercio_interno`;
  private readonly parametricasUrl = `${APP_CONFIG.apiUrl}/parametricas`;

  /** Sin `id` en el request -> crea. Con `id` -> actualiza. */
  guardarRegistro(
    data: GuardarRegistroMineralRequest,
  ): Observable<RegistroMineral> {
    return this.http.post<RegistroMineral>(
      `${this.baseUrl}/recepcion_mineral`,
      data,
    );
  }

  listarRegistros(
    filtros: FiltrosRegistroMineral,
  ): Observable<RegistrosMineralPaginados> {
    return this.http.get<RegistrosMineralPaginados>(
      `${this.baseUrl}/recepcion_mineral`,
      { params: aHttpParams(filtros) },
    );
  }

  /** Recepción completa por id. El back responde null si no existe. */
  obtenerPorId(id: string): Observable<RegistroMineral | null> {
    return this.http.get<RegistroMineral | null>(
      `${this.baseUrl}/recepcion_mineral/busqueda/${id}`,
    );
  }

  /** Totales de todo el rango filtrado, con los mismos filtros que el Excel/PDF. */
  resumenReporte(
    filtros: FiltrosRegistroMineral,
  ): Observable<ResumenReporteRecepcion> {
    return this.http.get<ResumenReporteRecepcion>(
      `${this.baseUrl}/recepcion_mineral/reporte_resumen`,
      { params: aHttpParams(filtros) },
    );
  }

  /** Descarga el Excel del listado con los filtros actuales (todas las páginas que apliquen, según el backend). */
  exportarExcel(filtros: FiltrosRegistroMineral): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/recepcion_mineral/excel`, {
      params: aHttpParams(filtros),
      responseType: 'blob',
    });
  }

  /** Descarga el PDF del listado con los mismos filtros/columnas que el Excel. */
  exportarReportePdf(filtros: FiltrosRegistroMineral): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/recepcion_mineral/reporte_pdf`, {
      params: aHttpParams(filtros),
      responseType: 'blob',
    });
  }

  /** Excel completo: todos los datos de la recepción (menos balanza T), mismos filtros. */
  exportarReporteCompletoExcel(filtros: FiltrosRegistroMineral): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/recepcion_mineral/reporte_completo_excel`,
      { params: aHttpParams(filtros), responseType: 'blob' },
    );
  }

  /** PDF completo (oficio horizontal) con los mismos datos que el Excel completo. */
  exportarReporteCompletoPdf(filtros: FiltrosRegistroMineral): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/recepcion_mineral/reporte_completo_pdf`,
      { params: aHttpParams(filtros), responseType: 'blob' },
    );
  }

  /** `remuestreo` solo aplica al pasar a REMUESTREO (6): queda en el
   *  historial de remuestreos. Sin `idLaboratorio`, el back usa el de la
   *  valorización o, si no tiene, el de la recepción. */
  cambiarEstado(
    id: string,
    idEstado: number,
    remuestreo?: DatosRemuestreo,
  ): Observable<RegistroMineral> {
    return this.http.patch<RegistroMineral>(
      `${this.baseUrl}/recepcion_mineral/cambiar_estado/${id}`,
      { idEstado, ...(remuestreo ?? {}) },
    );
  }

  /** Cantidad de muestras y remuestreos por laboratorio (sin precio). */
  serviciosLaboratorio(filtros: {
    anio?: number;
    mes?: number;
    /** "YYYY-MM-DD"; no combinar con mes. */
    fechaDesde?: string;
    fechaHasta?: string;
  } = {}): Observable<ServiciosLaboratorio> {
    return this.http.get<ServiciosLaboratorio>(
      `${this.baseUrl}/reportes/recepcion_mineral/servicios_laboratorio`,
      { params: aHttpParams(filtros) },
    );
  }

  /** Sin caché: las codificaciones (y sus minerales) se editan desde
   *  paramétricas y recepción/valorización/reportes deben verlas al instante. */
  getAllCodificaciones(): Observable<CodificacionCatalogo[]> {
    return this.http.get<CodificacionCatalogo[]>(
      `${this.parametricasUrl}/allCodificacion`,
    );
  }

  /** Comprobante RM- de la recepción (constancia de entrega, sin montos). Se
   *  emite para toda recepción, tenga o no anticipo. */
  obtenerPdf(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/recepcion_mineral/pdf/${id}`, {
      responseType: 'blob',
    });
  }
}
