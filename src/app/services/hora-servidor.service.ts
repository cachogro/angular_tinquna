import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, NgZone, inject, signal } from '@angular/core';
import { APP_CONFIG } from '../config';

interface HoraServidorResponse {
  fechaHora: string;
  epoch: number;
  zonaHoraria: string;
}

/** Cada cuánto se vuelve a pedir la hora al servidor. */
const RESINCRONIZAR_MS = 15 * 60 * 1000;

/**
 * Reloj del sistema con la hora del SERVIDOR (no la de la PC del usuario).
 * Pide GET /hora-servidor, guarda la diferencia con el reloj local
 * (compensando la mitad de la demora de la red) y avanza localmente; así no
 * se consulta al back cada segundo. Se re-sincroniza cada 15 min y al
 * volver a la pestaña.
 */
@Injectable({ providedIn: 'root' })
export class HoraServidorService {
  private readonly http = inject(HttpClient);
  private readonly zone = inject(NgZone);

  private desfaseMs = 0;
  private iniciado = false;
  private temporizador?: ReturnType<typeof setTimeout>;
  private ultimaSincronizacion = 0;

  /** Hora actual del servidor; se actualiza al cambiar de minuto. */
  readonly ahora = signal(new Date());
  readonly zonaHoraria = signal('America/La_Paz');
  /** false mientras no se pudo hablar con el servidor (se muestra la hora local). */
  readonly sincronizado = signal(false);

  iniciar(destroyRef: DestroyRef): void {
    if (this.iniciado) return;
    this.iniciado = true;

    this.sincronizar();
    const alVolver = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - this.ultimaSincronizacion > 60_000
      ) {
        this.sincronizar();
      }
    };
    document.addEventListener('visibilitychange', alVolver);

    // El tic corre fuera de Angular: solo el signal avisa a la vista,
    // una vez por minuto, sin disparar detección de cambios cada segundo.
    this.zone.runOutsideAngular(() => this.programarTic());
    const resync = setInterval(() => this.sincronizar(), RESINCRONIZAR_MS);

    destroyRef.onDestroy(() => {
      document.removeEventListener('visibilitychange', alVolver);
      clearInterval(resync);
      clearTimeout(this.temporizador);
      this.iniciado = false;
    });
  }

  private sincronizar(): void {
    const inicio = Date.now();
    this.http
      .get<HoraServidorResponse>(`${APP_CONFIG.apiUrl}/hora-servidor`)
      .subscribe({
        next: (r) => {
          const fin = Date.now();
          this.desfaseMs = r.epoch + (fin - inicio) / 2 - fin;
          this.ultimaSincronizacion = fin;
          this.zonaHoraria.set(r.zonaHoraria || 'America/La_Paz');
          this.sincronizado.set(true);
          this.actualizar();
          // El minuto pudo cambiar con el desfase: se reprograma el tic.
          clearTimeout(this.temporizador);
          this.zone.runOutsideAngular(() => this.programarTic());
        },
        error: () => this.sincronizado.set(false),
      });
  }

  private actualizar(): void {
    this.ahora.set(new Date(Date.now() + this.desfaseMs));
  }

  /** Despierta justo al cambiar de minuto (según la hora del servidor). */
  private programarTic(): void {
    const ms = Date.now() + this.desfaseMs;
    const hastaProximoMinuto = 60_000 - (ms % 60_000) + 20;
    this.temporizador = setTimeout(() => {
      this.actualizar();
      this.programarTic();
    }, hastaProximoMinuto);
  }
}
