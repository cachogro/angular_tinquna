import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, NgZone, inject, signal } from '@angular/core';
import { APP_CONFIG } from '../config';
import { SKIP_LOADING } from '../core/loading/loading.interceptor';

interface HoraServidorResponse {
  fechaHora: string;
  epoch: number;
  zonaHoraria: string;
}

/** Cada cuánto se vuelve a pedir la hora al servidor. */
const RESINCRONIZAR_MS = 15 * 60 * 1000;

/** Diferencia (ms) entre el reloj del servidor y el de esta PC. */
let desfaseGlobalMs = 0;

/**
 * "Ahora" según el SERVIDOR. Usarlo en lugar de `new Date()` / `Date.now()`
 * para toda fecha u hora que el sistema registre o proponga (fecha del
 * recibo, de la recepción, topes de "no fechas futuras", etc.), así una PC
 * con la hora mal configurada no altera los registros. Mientras no se
 * sincronizó (primeros instantes o servidor caído) devuelve la hora local.
 */
export function ahoraServidor(): Date {
  return new Date(Date.now() + desfaseGlobalMs);
}

/** localStorage: día elegido como "Fecha de trabajo" (migración). */
const CLAVE_FECHA_TRABAJO = 'migracion_fecha_trabajo';

function leerFechaTrabajo(): string | null {
  if (!APP_CONFIG.migracion.fechaTrabajo) {
    // Apagado: se borra la que haya quedado guardada en este navegador.
    try {
      localStorage.removeItem(CLAVE_FECHA_TRABAJO);
    } catch {
      /* sin almacenamiento */
    }
    return null;
  }
  try {
    const v = localStorage.getItem(CLAVE_FECHA_TRABAJO);
    return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * Migración: "Fecha de trabajo" (YYYY-MM-DD) elegida en la barra superior,
 * o null = se trabaja con la fecha actual. Al migrar por días, todos los
 * calendarios se abren en ese día y los formularios nuevos lo proponen.
 */
export const fechaTrabajoIso = signal<string | null>(leerFechaTrabajo());

export function cambiarFechaTrabajo(iso: string | null): void {
  fechaTrabajoIso.set(iso);
  try {
    if (iso) localStorage.setItem(CLAVE_FECHA_TRABAJO, iso);
    else localStorage.removeItem(CLAVE_FECHA_TRABAJO);
  } catch {
    /* sin almacenamiento: vale solo mientras la pestaña esté abierta */
  }
}

/**
 * Fecha que se PROPONE al registrar algo (y el "hoy" de los calendarios):
 * la fecha de trabajo de la migración, con la hora actual del servidor, o
 * ahoraServidor() si no hay. Los topes de "no fechas futuras" siguen con
 * ahoraServidor().
 */
export function fechaPropuesta(): Date {
  const ahora = ahoraServidor();
  const iso = fechaTrabajoIso();
  if (!iso) return ahora;
  const [anio, mes, dia] = iso.split('-').map(Number);
  return new Date(anio, mes - 1, dia, ahora.getHours(), ahora.getMinutes(), ahora.getSeconds());
}

/**
 * Reloj del sistema con la hora del servidor. Pide GET /hora-servidor al
 * abrir la aplicación (ver app.config), guarda la diferencia con el reloj
 * local (compensando la mitad de la demora de la red) y avanza localmente;
 * no consulta al back cada segundo. Se re-sincroniza cada 15 min y al
 * volver a la pestaña.
 */
@Injectable({ providedIn: 'root' })
export class HoraServidorService {
  private readonly http = inject(HttpClient);
  private readonly zone = inject(NgZone);

  private iniciado = false;
  private temporizador?: ReturnType<typeof setTimeout>;
  private ultimaSincronizacion = 0;

  /** Hora actual del servidor; se actualiza al cambiar de minuto. */
  readonly ahora = signal(ahoraServidor());
  readonly zonaHoraria = signal('America/La_Paz');
  /** false mientras no se pudo hablar con el servidor (se muestra la hora local). */
  readonly sincronizado = signal(false);

  /** Arranca la sincronización (una sola vez, dura toda la vida de la app). */
  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;

    this.sincronizar();
    document.addEventListener('visibilitychange', () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - this.ultimaSincronizacion > 60_000
      ) {
        this.sincronizar();
      }
    });

    // El tic corre fuera de Angular: solo el signal avisa a la vista,
    // una vez por minuto, sin disparar detección de cambios cada segundo.
    this.zone.runOutsideAngular(() => {
      this.programarTic();
      setInterval(() => this.zone.run(() => this.sincronizar()), RESINCRONIZAR_MS);
    });
  }

  private sincronizar(): void {
    const inicio = Date.now();
    this.http
      // En segundo plano: no muestra el indicador de carga.
      .get<HoraServidorResponse>(`${APP_CONFIG.apiUrl}/hora-servidor`, {
        context: new HttpContext().set(SKIP_LOADING, true),
      })
      .subscribe({
        next: (r) => {
          const fin = Date.now();
          desfaseGlobalMs = r.epoch + (fin - inicio) / 2 - fin;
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
    this.ahora.set(ahoraServidor());
  }

  /** Despierta justo al cambiar de minuto (según la hora del servidor). */
  private programarTic(): void {
    const ms = ahoraServidor().getTime();
    const hastaProximoMinuto = 60_000 - (ms % 60_000) + 20;
    this.temporizador = setTimeout(() => {
      this.actualizar();
      this.programarTic();
    }, hastaProximoMinuto);
  }
}
