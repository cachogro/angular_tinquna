import { Injectable, computed, signal } from '@angular/core';

/**
 * Pantalla de carga global. Se muestra solo si una petición tarda más que su
 * demora: así no parpadea en cada consulta. En el servidor la red sola ya
 * suma ~0,3 s por petición, por eso las consultas (GET) esperan más que los
 * guardados: las listas tienen su propio indicador de carga.
 */
@Injectable({ providedIn: 'root' })
export class LoadingService {
  private pending = 0;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly _visible = signal(false);

  readonly visible = computed(() => this._visible());

  /** `demoraMs`: cuánto debe tardar la petición para mostrar el loader. */
  start(demoraMs = 300): () => void {
    this.pending++;
    let terminado = false;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!terminado) this._visible.set(true);
    }, demoraMs);
    this.timers.add(timer);
    return () => {
      if (terminado) return;
      terminado = true;
      clearTimeout(timer);
      this.timers.delete(timer);
      this.stop();
    };
  }

  stop(): void {
    this.pending = Math.max(0, this.pending - 1);
    if (this.pending > 0) return;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this._visible.set(false);
  }
}
