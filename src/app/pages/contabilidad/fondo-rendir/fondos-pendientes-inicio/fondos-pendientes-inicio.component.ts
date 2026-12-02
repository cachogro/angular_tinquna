// "Fondos a rendir pendientes" en el panel principal: quién tiene dinero
// entregado sin rendir y desde hace cuántos días. Clic abre el fondo.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import {
  AsistenteRegistroService,
  FondoPendienteAviso,
} from '../../services/asistente-registro.service';

/** Días sin rendir a partir de los cuales el fondo se marca en rojo. */
const DIAS_ALERTA = 15;

@Component({
  selector: 'app-fondos-pendientes-inicio',
  standalone: true,
  imports: [CommonModule, MatCardModule, MatIconModule, MatButtonModule, MatTooltipModule, RouterLink],
  template: `
    @if (puede() && fondos().length) {
    <mat-card class="cardWithShadow fp tema-contabilidad">
      <div class="fp-cabecera">
        <h2><mat-icon>request_quote</mat-icon> {{ titulo() }}</h2>
        <a mat-stroked-button routerLink="/contabilidad/fondo-rendir"><mat-icon>list</mat-icon> Ver fondos</a>
      </div>
      <p class="fp-sub">
        Bs {{ total() | number:'1.2-2' }} entregados sin rendir.
        @for (p of porPersona(); track p.nombre; let ultimo = $last) {
        <b>{{ p.nombre }}</b> {{ p.monto | number:'1.2-2' }}{{ ultimo ? '.' : ' · ' }}
        }
      </p>
      <div class="fp-lista">
        @for (f of fondos(); track f.id) {
        <button type="button" class="fp-item" [class.fp-item--viejo]="f.dias >= diasAlerta" (click)="abrir(f)"
          matTooltip="Abrir el fondo para cargar su rendición">
          <span class="fp-item__txt">
            <b>Fondo N° {{ f.id }}@if (f.numeroHoja) { · hoja {{ f.numeroHoja }} } · {{ f.nombre }}</b>
            <small>{{ f.concepto }}</small>
          </span>
          <span class="fp-item__der">
            <b>{{ f.saldoPendiente | number:'1.2-2' }}</b>
            <small>{{ f.dias }} {{ f.dias === 1 ? 'día' : 'días' }} · {{ f.estado === 'PENDIENTE' ? 'sin rendir' : 'rendido en parte' }}</small>
          </span>
        </button>
        }
      </div>
    </mat-card>
    }
  `,
  styles: [`
    :host { display: block; }
    :host:empty { display: none; }
    .fp { margin-bottom: 0 !important; padding: 16px 20px; border-left: 5px solid #f59e0b; }
    .fp-cabecera { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
    .fp-cabecera h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 18px; font-weight: 700; }
    .fp-cabecera h2 mat-icon { color: #f59e0b; }
    .fp-sub { margin: 6px 0 10px; font-size: 13px; opacity: .85; }
    .fp-lista { display: flex; flex-direction: column; gap: 6px; max-height: 320px; overflow: auto; }
    .fp-item { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; border: 0; cursor: pointer;
      padding: 8px 12px; border-radius: 10px; color: inherit;
      background: color-mix(in srgb, var(--mat-sys-on-surface, #000) 4%, transparent); }
    .fp-item:hover { background: color-mix(in srgb, var(--mat-sys-primary, #1976d2) 10%, transparent); }
    .fp-item--viejo { border-left: 4px solid #c62828; }
    .fp-item__txt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .fp-item__txt small { opacity: .75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .fp-item__der { display: flex; flex-direction: column; align-items: flex-end; }
    .fp-item__der small { opacity: .75; white-space: nowrap; }
  `],
})
export class FondosPendientesInicioComponent implements OnInit {
  private readonly asistente = inject(AsistenteRegistroService);
  private readonly router = inject(Router);

  readonly puede = tienePermiso(PERMISO.FONDO_RENDIR);
  readonly fondos = signal<FondoPendienteAviso[]>([]);
  readonly diasAlerta = DIAS_ALERTA;

  readonly total = computed(() => this.fondos().reduce((a, f) => a + f.saldoPendiente, 0));
  readonly titulo = computed(() => {
    const n = this.fondos().length;
    return n === 1 ? 'Hay 1 fondo a rendir pendiente' : `Hay ${n} fondos a rendir pendientes`;
  });
  /** Total sin rendir por persona, de mayor a menor. */
  readonly porPersona = computed(() => {
    const m = new Map<string, number>();
    for (const f of this.fondos()) m.set(f.nombre, (m.get(f.nombre) ?? 0) + f.saldoPendiente);
    return [...m.entries()].map(([nombre, monto]) => ({ nombre, monto })).sort((a, b) => b.monto - a.monto);
  });

  ngOnInit(): void {
    if (!this.puede()) return;
    this.asistente.fondosPendientes().subscribe({
      next: (f) => this.fondos.set(f),
      error: () => this.fondos.set([]),
    });
  }

  abrir(f: FondoPendienteAviso): void {
    this.router.navigate(['/contabilidad/fondo-rendir'], { queryParams: { ver: f.id } });
  }
}
