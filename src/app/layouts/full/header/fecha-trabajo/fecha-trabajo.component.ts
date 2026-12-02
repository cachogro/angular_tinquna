import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { APP_CONFIG } from 'src/app/config';
import {
  ahoraServidor,
  cambiarFechaTrabajo,
  fechaTrabajoIso,
} from 'src/app/services/hora-servidor.service';

/**
 * Migración: "Fecha de trabajo" en la barra superior. Se elige el día que se
 * está migrando (ej. 12/10/2026) y todos los calendarios se abren en él y
 * los formularios nuevos lo proponen como fecha. Las flechas pasan al día
 * anterior / siguiente. "Quitar" vuelve a la fecha actual. Se guarda en este
 * navegador. Se apaga con APP_CONFIG.migracion.fechaTrabajo = false.
 */
@Component({
  selector: 'app-fecha-trabajo',
  imports: [MatButtonModule, MatDatepickerModule, MatIconModule, MatTooltipModule],
  templateUrl: './fecha-trabajo.component.html',
  styleUrl: './fecha-trabajo.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FechaTrabajoComponent {
  readonly habilitado = APP_CONFIG.migracion.fechaTrabajo;
  readonly iso = fechaTrabajoIso;

  /** Tope: no se trabaja con fechas futuras. */
  readonly hoy = ahoraServidor();

  readonly fecha = computed(() => {
    const iso = this.iso();
    if (!iso) return null;
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(a, m - 1, d);
  });

  /** "12/10/2026" */
  readonly texto = computed(() => {
    const iso = this.iso();
    return iso ? iso.split('-').reverse().join('/') : '';
  });

  readonly esHoyOFutura = computed(() => {
    const f = this.fecha();
    if (!f) return true;
    const h = ahoraServidor();
    return f >= new Date(h.getFullYear(), h.getMonth(), h.getDate());
  });

  elegir(fecha: Date | null): void {
    if (!fecha) return;
    cambiarFechaTrabajo(this.aIso(fecha));
  }

  moverDia(dias: number): void {
    const f = this.fecha();
    if (!f) return;
    const nueva = new Date(f.getFullYear(), f.getMonth(), f.getDate() + dias);
    if (nueva > ahoraServidor()) return;
    cambiarFechaTrabajo(this.aIso(nueva));
  }

  quitar(): void {
    cambiarFechaTrabajo(null);
  }

  private aIso(f: Date): string {
    return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
  }
}
