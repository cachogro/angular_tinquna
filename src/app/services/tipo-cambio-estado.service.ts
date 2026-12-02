import { Injectable, NgZone, computed, inject, signal } from '@angular/core';
import { TipoCambioOficialVigente } from '../pages/configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../pages/configurations/services/parametricas.service';

/** Cada cuánto se vuelve a consultar (al cambiar el día deja de estar al día). */
const REFRESCAR_MS = 10 * 60 * 1000;

/**
 * Estado del tipo de cambio oficial (TCO) del BCB vigente hoy, compartido
 * por la barra superior (lo ven todos los roles) y el diálogo donde se
 * registra: al guardar o eliminar se llama refrescar() y la barra se
 * actualiza sola.
 */
@Injectable({ providedIn: 'root' })
export class TipoCambioEstadoService {
  private readonly parametricas = inject(ParametricasService);
  private readonly zone = inject(NgZone);
  private iniciado = false;

  /** null = no hay ninguno registrado (o aún no se consultó). */
  readonly vigente = signal<TipoCambioOficialVigente | null>(null);
  readonly cargado = signal(false);

  /** Falta registrar el de hoy (ninguno cubre la fecha, o no hay ninguno). */
  readonly desactualizado = computed(
    () => this.cargado() && !this.vigente()?.alDia,
  );

  /** Primera consulta y refresco periódico (una sola vez por sesión). */
  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;
    this.refrescar();
    this.zone.runOutsideAngular(() =>
      setInterval(() => this.zone.run(() => this.refrescar()), REFRESCAR_MS),
    );
  }

  refrescar(): void {
    this.parametricas.tipoCambioOficialVigente().subscribe({
      next: (v) => {
        this.vigente.set(v);
        this.cargado.set(true);
      },
      // Sin conexión: se mantiene lo último que se mostró.
      error: () => undefined,
    });
  }
}
