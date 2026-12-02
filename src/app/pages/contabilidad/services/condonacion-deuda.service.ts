// src/app/pages/contabilidad/services/condonacion-deuda.service.ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';

/** Deuda perdonada por acuerdo (historial; deja una línea HABER en el kardex). */
export interface CondonacionDeuda {
  id: string;
  idKardex: string;
  idMovimientoKardex: string | null;
  fecha: string;
  saldoAnterior: string;
  montoCondonado: string;
  saldoResultante: string;
  motivo: string;
  nroDocumento: string | null;
  personaAutorizo: { id: string; nombres: string; apellidoPaterno: string | null; apellidoMaterno: string | null };
  cerroKardex: boolean;
  estado: 'VIGENTE' | 'ANULADA';
  motivoAnulacion: string | null;
  anuladoPor: string | null;
  fechaAnulacion: string | null;
}

export interface CondonarDeudaRequest {
  idKardex: string;
  fecha: string;
  monto: number;
  motivo: string;
  nroDocumento?: string;
  idPersonaAutorizo: string;
  cerrarKardex?: boolean;
}

@Injectable({ providedIn: 'root' })
export class CondonacionDeudaService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${APP_CONFIG.apiUrl}/contabilidad/condonacion-deuda`;

  listar(idKardex?: string): Observable<CondonacionDeuda[]> {
    const params = idKardex ? new HttpParams().set('idKardex', idKardex) : undefined;
    return this.http.get<CondonacionDeuda[]>(this.baseUrl, { params });
  }

  condonar(data: CondonarDeudaRequest): Observable<CondonacionDeuda> {
    return this.http.post<CondonacionDeuda>(this.baseUrl, data);
  }

  anular(id: string, motivo: string): Observable<CondonacionDeuda> {
    return this.http.patch<CondonacionDeuda>(`${this.baseUrl}/${id}/anular`, { motivo });
  }
}
