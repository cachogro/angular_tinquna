// src/app/pages/contabilidad/services/pago-valorizacion.service.ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import {
  PagoValorizacion,
  PrepararPagoValorizacion,
  RegistrarPagoValorizacionRequest,
  RegistrarValorizacionAnteriorRequest,
  ValorizacionesAnterioresPaginado,
} from '../models/pago-valorizacion.models';

@Injectable({ providedIn: 'root' })
export class PagoValorizacionService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/contabilidad/pago-valorizacion`;

  /** Montos de la valorización, kardex del anticipo y pago vigente (si hay). */
  preparar(idValorizacion: string): Observable<PrepararPagoValorizacion> {
    return this.http.get<PrepararPagoValorizacion>(
      `${this.baseUrl}/preparar/${idValorizacion}`,
    );
  }

  /** Registra el pago: egreso de caja/libreta + HABER en los kardex. */
  registrar(data: RegistrarPagoValorizacionRequest): Observable<PagoValorizacion> {
    return this.http.post<PagoValorizacion>(this.baseUrl, data);
  }

  /** Da de baja los movimientos del pago; la valorización queda sin pagar. */
  anular(id: string): Observable<PagoValorizacion> {
    return this.http.patch<PagoValorizacion>(`${this.baseUrl}/${id}/anular`, {});
  }

  /** Cambia la fecha del pago (caja/banco y kardex se mueven con él). */
  /** Pasa el pago (todas sus líneas del kardex del titular) a otro kardex, sin anularlo. */
  cambiarKardex(id: string, idKardex: string): Observable<PagoValorizacion> {
    return this.http.patch<PagoValorizacion>(`${this.baseUrl}/${id}/kardex`, { idKardex });
  }

  cambiarFecha(id: string, fecha: string): Observable<PagoValorizacion> {
    return this.http.patch<PagoValorizacion>(`${this.baseUrl}/${id}/fecha`, { fecha });
  }

  /** Valorización anterior al sistema: solo su líquido pagable. */
  registrarAnterior(data: RegistrarValorizacionAnteriorRequest): Observable<PagoValorizacion> {
    return this.http.post<PagoValorizacion>(`${this.baseUrl}/anterior`, data);
  }

  listarAnteriores(filtro: {
    q?: string;
    estado?: string;
    page?: number;
    limit?: number;
  }): Observable<ValorizacionesAnterioresPaginado> {
    let params = new HttpParams();
    if (filtro.q?.trim()) params = params.set('q', filtro.q.trim());
    if (filtro.estado) params = params.set('estado', filtro.estado);
    if (filtro.page) params = params.set('page', filtro.page);
    if (filtro.limit) params = params.set('limit', filtro.limit);
    return this.http.get<ValorizacionesAnterioresPaginado>(`${this.baseUrl}/anteriores`, { params });
  }
}
