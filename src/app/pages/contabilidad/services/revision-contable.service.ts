import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import { SKIP_LOADING } from 'src/app/core/loading/loading.interceptor';
import {
  FilaRevision,
  ItemRevision,
  ListaRevision,
  ResumenRevision,
} from '../models/revision-contable.models';

const INTERVALO_MS = 60_000;

/**
 * Revisión contable: la bandeja (listar / marcar revisado) y el aviso que la
 * campana y el panel principal muestran a los contadores. El resumen se
 * consulta cada minuto mientras hay sesión (lo arranca la campana).
 */
@Injectable({ providedIn: 'root' })
export class RevisionContableService {
  private readonly http = inject(HttpClient);
  private readonly url = `${APP_CONFIG.apiUrl}/contabilidad/revision-contable`;
  private readonly sinCarga = () => new HttpContext().set(SKIP_LOADING, true);

  /** Último resumen (null hasta la primera respuesta). */
  readonly resumen = signal<ResumenRevision | null>(null);
  /** Pendientes que le tocan revisar a este usuario (0 si no es revisor). */
  readonly pendientes = computed(() => {
    const r = this.resumen();
    return r?.esRevisor ? r.total : 0;
  });
  /** Llegaron operaciones nuevas desde la consulta anterior. */
  readonly nuevas$ = new Subject<{ nuevas: number; resumen: ResumenRevision }>();

  private temporizador?: ReturnType<typeof setInterval>;
  private consultando = false;
  private totalAnterior: number | null = null;

  iniciar(): void {
    if (this.temporizador) return;
    this.temporizador = setInterval(() => this.refrescar(), INTERVALO_MS);
    this.refrescar();
  }

  detener(): void {
    clearInterval(this.temporizador);
    this.temporizador = undefined;
    this.resumen.set(null);
    this.totalAnterior = null;
  }

  refrescar(): void {
    if (this.consultando) return;
    this.consultando = true;
    this.http.get<ResumenRevision>(`${this.url}/resumen`, { context: this.sinCarga() }).subscribe({
      next: (r) => {
        this.consultando = false;
        this.resumen.set(r);
        if (r.esRevisor && this.totalAnterior !== null && r.total > this.totalAnterior) {
          this.nuevas$.next({ nuevas: r.total - this.totalAnterior, resumen: r });
        }
        this.totalAnterior = r.total;
      },
      error: () => (this.consultando = false),
    });
  }

  listar(filtro: { usuario?: string | null; soloSinCuenta?: boolean } = {}): Observable<ListaRevision> {
    let params = new HttpParams();
    if (filtro.usuario) params = params.set('usuario', filtro.usuario);
    if (filtro.soloSinCuenta) params = params.set('soloSinCuenta', 'true');
    return this.http.get<ListaRevision>(this.url, { params });
  }

  /** Marca revisadas todas las filas de las operaciones indicadas. */
  marcarRevisado(items: ItemRevision[]): Observable<{ revisadas: number }> {
    const filas = items.flatMap((i) => i.filas.map((f: FilaRevision) => ({ tabla: f.tabla, id: f.id })));
    return this.http
      .post<{ revisadas: number }>(`${this.url}/revisar`, { filas }, { context: this.sinCarga() })
      .pipe(
        tap(() => {
          // Que la campana baje sin esperar al próximo minuto (y sin avisar "nuevas").
          this.totalAnterior = Math.max(0, (this.totalAnterior ?? 0) - items.length);
          this.refrescar();
        }),
      );
  }
}
