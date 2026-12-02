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
  ModificarAperturaKardexRequest,
  ResumenInversion,
  ValorizacionesDeKardexPaginado,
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
    if (filtros.idLaboratorio)
      params = params.set('idLaboratorio', filtros.idLaboratorio);
    if (filtros.idInversion)
      params = params.set('idInversion', filtros.idInversion);
    if (filtros.codigo) params = params.set('codigo', filtros.codigo);
    if (filtros.busqueda) params = params.set('busqueda', filtros.busqueda);
    if (filtros.orderBy) params = params.set('orderBy', filtros.orderBy);
    if (filtros.orderDirection)
      params = params.set('orderDirection', filtros.orderDirection);
    if (filtros.agruparSubKardex) params = params.set('agruparSubKardex', 'true');
    if (filtros.soloActivos) params = params.set('soloActivos', 'true');
    return this.http.get<KardexPaginado>(this.baseUrl, { params });
  }

  obtener(id: string): Observable<Kardex> {
    return this.http.get<Kardex>(`${this.baseUrl}/${id}`);
  }

  /** Valorizaciones del titular del kardex, solo para consulta. */
  valorizaciones(
    id: string,
    page: number,
    limit: number,
  ): Observable<ValorizacionesDeKardexPaginado> {
    return this.http.get<ValorizacionesDeKardexPaginado>(
      `${this.baseUrl}/${id}/valorizaciones`,
      { params: new HttpParams().set('page', page).set('limit', limit) },
    );
  }

  /** Abre el N°1 de un destinatario (actor o persona). */
  abrir(data: AbrirKardexRequest): Observable<Kardex> {
    return this.http.post<Kardex>(this.baseUrl, data);
  }

  /** Cierra y abre el siguiente número con el arrastre del saldo.
   *  `fechaCierre` ("YYYY-MM-DD") es también la apertura del siguiente; sin
   *  ella el back usa hoy. */
  cerrar(id: string, fechaCierre?: string, abrirSiguiente = true): Observable<CerrarKardexResponse> {
    return this.http.patch<CerrarKardexResponse>(`${this.baseUrl}/${id}/cerrar`, {
      ...(fechaCierre ? { fechaCierre } : {}),
      // false = cierre definitivo (inversiones: sin abrir el N° siguiente).
      ...(abrirSiguiente ? {} : { abrirSiguiente: false }),
    });
  }

  /** Corrige el saldo de apertura del N°1; el back recalcula las líneas y,
   *  en cadena, el cierre y la apertura de los N° siguientes. */
  modificarSaldoInicial(id: string, cambios: ModificarAperturaKardexRequest): Observable<Kardex> {
    return this.http.patch<Kardex>(`${this.baseUrl}/${id}/saldo-inicial`, cambios);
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
  /** Inactiva a mano un kardex abierto (hasta reactivarlo); el saldo no cambia. */
  inactivar(id: string, motivo?: string): Observable<Kardex> {
    return this.http.patch<Kardex>(`${this.baseUrl}/${id}/inactivar`, motivo ? { motivo } : {});
  }

  reactivar(id: string): Observable<Kardex> {
    return this.http.patch<Kardex>(`${this.baseUrl}/${id}/reactivar`, {});
  }

  /** Excel (o PDF) del kardex (cabecera + movimientos). En una inversión
   *  trae debajo el resumen con sus sub-kardex; con `consolidado`, además
   *  el detalle de las líneas de cada sub-kardex. */
  descargarExcel(
    id: string,
    formato: FormatoReporte = 'EXCEL',
    consolidado = false,
  ): Observable<Blob> {
    let params = new HttpParams().set('formato', formato);
    if (consolidado) params = params.set('consolidado', true);
    return this.http.get(`${this.baseUrl}/${id}/excel`, {
      params,
      responseType: 'blob',
    });
  }

  /** Resumen de una inversión: principal + sub-kardex + total invertido. */
  resumenInversion(id: string): Observable<ResumenInversion> {
    return this.http.get<ResumenInversion>(`${this.baseUrl}/${id}/inversion/resumen`);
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

  /** Excel (o PDF) con el saldo de TODOS los kardex abiertos (nos debe /
   *  le debemos / saldado), agrupados: principal, sub-kardex, asociados y
   *  quienes entregan a nombre del actor. Sin `tipo` salen todos. */
  descargarSaldosKardex(
    filtro: FiltroResumenDeudas,
    formato: FormatoReporte = 'EXCEL',
  ): Observable<Blob> {
    let params = new HttpParams().set('formato', formato);
    if (filtro.tipo) params = params.set('tipo', filtro.tipo);
    return this.http.get(`${this.baseUrl}/reporte/saldos/excel`, {
      params,
      responseType: 'blob',
    });
  }
}
