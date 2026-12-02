import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import { SKIP_LOADING } from 'src/app/core/loading/loading.interceptor';
import {
  DestinatariosAgenda,
  EventoAgenda,
  FiltroAgenda,
  GuardarEvento,
  ResumenAgenda,
} from '../models/agenda.models';
import { AgendaNotificacionesService } from './agenda-notificaciones.service';

@Injectable({ providedIn: 'root' })
export class AgendaService {
  private readonly http = inject(HttpClient);
  private readonly notificaciones = inject(AgendaNotificacionesService);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/agenda`;

  /** Actividades que se cruzan con [desde, hasta) (ISO). Máximo 62 días. */
  listar(desde: string, hasta: string, filtro: FiltroAgenda = 'TODOS'): Observable<EventoAgenda[]> {
    const params = new HttpParams().set('desde', desde).set('hasta', hasta).set('filtro', filtro);
    return this.http.get<EventoAgenda[]>(this.baseUrl, { params });
  }

  /** Hoy, próximos 7 días y atrasados (panel principal). Sin overlay de carga. */
  resumen(): Observable<ResumenAgenda> {
    return this.http.get<ResumenAgenda>(`${this.baseUrl}/resumen`, {
      context: new HttpContext().set(SKIP_LOADING, true),
    });
  }

  obtener(id: string): Observable<EventoAgenda> {
    return this.http
      .get<EventoAgenda>(`${this.baseUrl}/${id}`)
      .pipe(tap(() => this.notificaciones.refrescar()));
  }

  destinatarios(): Observable<DestinatariosAgenda> {
    return this.http.get<DestinatariosAgenda>(`${this.baseUrl}/destinatarios`);
  }

  crear(datos: GuardarEvento): Observable<EventoAgenda> {
    return this.http
      .post<EventoAgenda>(this.baseUrl, datos)
      .pipe(tap(() => this.notificaciones.refrescar()));
  }

  actualizar(id: string, datos: GuardarEvento): Observable<EventoAgenda> {
    return this.http
      .patch<EventoAgenda>(`${this.baseUrl}/${id}`, datos)
      .pipe(tap(() => this.notificaciones.refrescar()));
  }

  /** Personal: se elimina. De equipo: queda cancelada y se avisa. */
  cancelar(id: string, motivo: string | null): Observable<{ eliminado: boolean }> {
    return this.http
      .patch<{ eliminado: boolean }>(`${this.baseUrl}/${id}/cancelar`, { motivo })
      .pipe(tap(() => this.notificaciones.refrescar()));
  }

  completar(id: string, completado: boolean): Observable<EventoAgenda> {
    return this.http
      .patch<EventoAgenda>(`${this.baseUrl}/${id}/completar`, { completado })
      .pipe(tap(() => this.notificaciones.refrescar()));
  }
}
