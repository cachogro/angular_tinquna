// src/app/pages/contabilidad/services/kardex.service.ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import {
  AbrirKardexRequest,
  CerrarKardexResponse,
  FiltroResumenDeudas,
  FiltrosKardex,
  Kardex,
  KardexPaginado,
} from '../models/kardex.models';
import { FormatoReporte } from '../../../shared/utils/descarga-archivo.util';

@Injectable({ providedIn: 'root' })
export class KardexService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/contabilidad/kardex`;

  /** Bandeja paginada; sin filtros trae todo (default page=1, limit=10). */
  listar(filtros: FiltrosKardex): Observable<KardexPaginado> {
    let params = new HttpParams();
    if (filtros.page != null) params = params.set('page', filtros.page);
    if (filtros.limit != null) params = params.set('limit', filtros.limit);
    if (filtros.tipo) params = params.set('tipo', filtros.tipo);
    if (filtros.estado) params = params.set('estado', filtros.estado);
    if (filtros.gestion != null)
      params = params.set('gestion', filtros.gestion);
    if (filtros.idActorProductivoMinero)
      params = params.set(
        'idActorProductivoMinero',
        filtros.idActorProductivoMinero,
      );
    if (filtros.idPersona) params = params.set('idPersona', filtros.idPersona);
    if (filtros.idCliente) params = params.set('idCliente', filtros.idCliente);
    if (filtros.codigo) params = params.set('codigo', filtros.codigo);
    if (filtros.busqueda) params = params.set('busqueda', filtros.busqueda);
    if (filtros.orderBy) params = params.set('orderBy', filtros.orderBy);
    if (filtros.orderDirection)
      params = params.set('orderDirection', filtros.orderDirection);
    return this.http.get<KardexPaginado>(this.baseUrl, { params });
  }

  obtener(id: string): Observable<Kardex> {
    return this.http.get<Kardex>(`${this.baseUrl}/${id}`);
  }

  /** Abre el N°1 de un destinatario (actor o persona). */
  abrir(data: AbrirKardexRequest): Observable<Kardex> {
    return this.http.post<Kardex>(this.baseUrl, data);
  }

  /** Cierra y abre el siguiente número con el arrastre del saldo.
   *  `fechaCierre` ("YYYY-MM-DD") es también la apertura del siguiente; sin
   *  ella el back usa hoy. */
  cerrar(id: string, fechaCierre?: string): Observable<CerrarKardexResponse> {
    return this.http.patch<CerrarKardexResponse>(
      `${this.baseUrl}/${id}/cerrar`,
      fechaCierre ? { fechaCierre } : {},
    );
  }

  /** Corrige el saldo de apertura del N°1; el back recalcula las líneas y,
   *  en cadena, el cierre y la apertura de los N° siguientes. */
  modificarSaldoInicial(id: string, saldoInicial: number): Observable<Kardex> {
    return this.http.patch<Kardex>(`${this.baseUrl}/${id}/saldo-inicial`, {
      saldoInicial,
    });
  }

  /** Reabre; borra el N°+1 si no tuvo movimientos. */
  reabrir(id: string): Observable<Kardex> {
    return this.http.patch<Kardex>(`${this.baseUrl}/${id}/reabrir`, {});
  }

  /** Baja lógica — solo permitida en el N°1 sin historial. */
  cambiarEstado(id: string, activo: boolean): Observable<Kardex> {
    return this.http.patch<Kardex>(`${this.baseUrl}/${id}/cambiar_estado`, {
      activo,
    });
  }

  /** Reactiva un kardex INACTIVO (solo ADMINISTRADOR / OPERADOR); reinicia
   *  el conteo de días de inactividad desde hoy. */
  reactivar(id: string): Observable<Kardex> {
    return this.http.patch<Kardex>(`${this.baseUrl}/${id}/reactivar`, {});
  }

  /** Excel (o PDF) del kardex (cabecera + movimientos). */
  descargarExcel(
    id: string,
    formato: FormatoReporte = 'EXCEL',
  ): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${id}/excel`, {
      params: new HttpParams().set('formato', formato),
      responseType: 'blob',
    });
  }

  /** Excel (o PDF) del resumen de deudas de todos los kardex. Sin `tipo` salen todos. */
  descargarResumenDeudas(
    filtro: FiltroResumenDeudas,
    formato: FormatoReporte = 'EXCEL',
  ): Observable<Blob> {
    let params = new HttpParams().set('formato', formato);
    if (filtro.tipo) params = params.set('tipo', filtro.tipo);
    return this.http.get(`${this.baseUrl}/reporte/deudas-totales/excel`, {
      params,
      responseType: 'blob',
    });
  }
}
