// src/app/pages/contabilidad/services/recibo.service.ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import {
  FiltroLibroRecibos,
  FiltrosRecibo,
  GenerarReciboRequest,
  ProcesarReciboRequest,
  Recibo,
  RecibosPaginados,
} from '../models/recibo.models';
import { FormatoReporte } from '../../../shared/utils/descarga-archivo.util';

@Injectable({ providedIn: 'root' })
export class ReciboService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/contabilidad/recibo`;

  /** Bandeja paginada; sin filtros trae todo (default page=1, limit=10). */
  listar(filtros: FiltrosRecibo): Observable<RecibosPaginados> {
    let params = new HttpParams();
    if (filtros.page != null) params = params.set('page', filtros.page);
    if (filtros.limit != null) params = params.set('limit', filtros.limit);
    if (filtros.tipo) params = params.set('tipo', filtros.tipo);
    if (filtros.estado) params = params.set('estado', filtros.estado);
    if (filtros.idPersona) params = params.set('idPersona', filtros.idPersona);
    if (filtros.idCliente) params = params.set('idCliente', filtros.idCliente);
    if (filtros.fechaDesde)
      params = params.set('fechaDesde', filtros.fechaDesde);
    if (filtros.fechaHasta)
      params = params.set('fechaHasta', filtros.fechaHasta);
    if (filtros.busqueda) params = params.set('busqueda', filtros.busqueda);
    if (filtros.orderBy) params = params.set('orderBy', filtros.orderBy);
    if (filtros.orderDirection)
      params = params.set('orderDirection', filtros.orderDirection);
    return this.http.get<RecibosPaginados>(this.baseUrl, { params });
  }

  obtener(id: string): Observable<Recibo> {
    return this.http.get<Recibo>(`${this.baseUrl}/${id}`);
  }

  /** PDF del recibo generado (disponible desde que existe, incluso en BORRADOR). */
  obtenerPdf(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/pdf`, {
      responseType: 'blob',
    });
  }

  /** PDF del recibo procesado, con el detalle del reparto (kardex + caja). */
  obtenerPdfDetallado(id: string): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/pdf`, {
      params: new HttpParams().set('procesado', true),
      responseType: 'blob',
    });
  }

  /** POST — sin `detalles` crea un BORRADOR; con `detalles` crea y procesa
   *  en el acto (queda PROCESADO). */
  generar(data: GenerarReciboRequest): Observable<Recibo> {
    return this.http.post<Recibo>(this.baseUrl, data);
  }

  /** PATCH /:id/procesar — procesa un BORRADOR: puebla kardex + caja de flujo. */
  procesar(id: string, data: ProcesarReciboRequest): Observable<Recibo> {
    return this.http.patch<Recibo>(`${this.baseUrl}/${id}/procesar`, data);
  }

  /** Excel "Libro de recibos": todos los recibos que cumplen los filtros,
   *  sin paginar (procesados, borradores y anulados). */
  descargarLibroExcel(
    filtro: FiltroLibroRecibos,
    formato: FormatoReporte = 'EXCEL',
  ): Observable<Blob> {
    let params = new HttpParams().set('formato', formato);
    if (filtro.tipo) params = params.set('tipo', filtro.tipo);
    if (filtro.estado) params = params.set('estado', filtro.estado);
    if (filtro.idPersona) params = params.set('idPersona', filtro.idPersona);
    if (filtro.fechaDesde) params = params.set('fechaDesde', filtro.fechaDesde);
    if (filtro.fechaHasta) params = params.set('fechaHasta', filtro.fechaHasta);
    if (filtro.busqueda) params = params.set('busqueda', filtro.busqueda);
    return this.http.get(`${this.baseUrl}/reporte/excel`, {
      params,
      responseType: 'blob',
    });
  }

  /** PATCH /:id/anular — solo si el recibo sigue en BORRADOR. */
  anular(id: string): Observable<Recibo> {
    return this.http.patch<Recibo>(`${this.baseUrl}/${id}/anular`, {});
  }

  /** PUT /:id/corregir — etapa de migración: reemplaza el recibo completo
   *  (mismo cuerpo que generar; conserva serie y número) y rehace sus
   *  movimientos de kardex, caja y banco, recalculando los saldos. */
  corregir(id: string, data: GenerarReciboRequest): Observable<Recibo> {
    return this.http.put<Recibo>(`${this.baseUrl}/${id}/corregir`, data);
  }

  /** PATCH /:id/numero — etapa de migración (RECIBO_NUMERO_MANUAL): cambia el
   *  N° por el del talonario físico; la serie y los movimientos no cambian. */
  cambiarNumero(id: string, numero: number): Observable<Recibo> {
    return this.http.patch<Recibo>(`${this.baseUrl}/${id}/numero`, { numero });
  }
}
