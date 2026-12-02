import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { SKIP_LOADING } from 'src/app/core/loading/loading.interceptor';

/** Todo lo del asistente corre de fondo: nunca la pantalla de carga. */
const DE_FONDO = () => new HttpContext().set(SKIP_LOADING, true);
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';

export type TipoAdvertencia =
  | 'POSIBLE_DUPLICADO'
  | 'COMPROBANTE_USADO'
  | 'MONTO_IGUAL_NUMERO'
  | 'RECIBO_REPETIDO'
  | 'USAR_TRASPASO';

export interface CoincidenciaRegistro {
  origen: 'CAJA' | 'BANCO' | 'RECIBO';
  id: string;
  fecha: string;
  folio: number | null;
  documento: string | null;
  nombre: string | null;
  concepto: string | null;
  monto: number;
  gestion: number;
  mes: number;
  idCuentaBancaria?: number | null;
}

export interface AdvertenciaRegistro {
  tipo: TipoAdvertencia;
  mensaje: string;
  coincidencias?: CoincidenciaRegistro[];
  traspasoSugerido?: 'RETIRO' | 'DEPOSITO' | 'COMPRA_USD';
}

/** POST contabilidad/asistente/advertencias: lo que se está por registrar. */
export interface AdvertenciasRegistroRequest {
  origen?: 'CAJA' | 'BANCO' | 'RECIBO';
  idExcluir?: string | null;
  fecha?: string | null;
  monto?: number | null;
  ingreso?: boolean | null;
  nombre?: string | null;
  idPersona?: string | null;
  nroComprobante?: string | null;
  facturaRecibo?: string | null;
  concepto?: string | null;
  serie?: 'C' | 'R' | null;
  numeroRecibo?: number | null;
  idReciboExcluir?: string | null;
}

export interface AdvertenciasRegistroResponse {
  advertencias: AdvertenciaRegistro[];
  siguienteNumeroRecibo: number | null;
}

export interface ResultadoBusquedaGlobal {
  tipo: 'RECIBO' | 'KARDEX' | 'VALORIZACION' | 'RECEPCION' | 'CAJA' | 'BANCO' | 'FONDO';
  titulo: string;
  detalle: string;
  fecha: string | null;
  monto: number | null;
  ruta: string;
  queryParams: Record<string, string | number | null>;
}

export interface FondoPendienteAviso {
  id: string;
  numeroHoja: number | null;
  nombre: string;
  concepto: string;
  fecha: string;
  dias: number;
  estado: string;
  montoEntregado: number;
  justificado: number;
  saldoPendiente: number;
}

@Injectable({ providedIn: 'root' })
export class AsistenteRegistroService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/contabilidad/asistente`;

  advertencias(req: AdvertenciasRegistroRequest): Observable<AdvertenciasRegistroResponse> {
    // Sin nulos: el back valida cada campo que llega.
    const body = Object.fromEntries(
      Object.entries(req).filter(([, v]) => v !== null && v !== undefined && v !== ''),
    );
    return this.http.post<AdvertenciasRegistroResponse>(`${this.baseUrl}/advertencias`, body, { context: DE_FONDO() });
  }

  /** Sin gestión busca en todos los meses; con gestión y mes, solo en ese mes. */
  buscar(q: string, gestion?: number | null, mes?: number | null): Observable<ResultadoBusquedaGlobal[]> {
    let params = new HttpParams().set('q', q);
    if (gestion) params = params.set('gestion', gestion);
    if (gestion && mes) params = params.set('mes', mes);
    return this.http.get<ResultadoBusquedaGlobal[]>(`${this.baseUrl}/buscar`, {
      params,
      context: DE_FONDO(),
    });
  }

  fondosPendientes(): Observable<FondoPendienteAviso[]> {
    return this.http.get<FondoPendienteAviso[]>(`${this.baseUrl}/fondos-pendientes`, { context: DE_FONDO() });
  }
}
