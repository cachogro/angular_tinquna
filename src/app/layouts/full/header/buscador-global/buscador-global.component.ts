// Buscador global del encabezado: recibos, kardex, valorizaciones,
// recepciones, movimientos de caja / banco y fondos a rendir de cualquier
// mes. Al elegir un resultado navega a su pantalla con el filtro puesto.
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, of, switchMap, catchError } from 'rxjs';
import {
  AsistenteRegistroService,
  ResultadoBusquedaGlobal,
} from 'src/app/pages/contabilidad/services/asistente-registro.service';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import { fechaPropuesta } from 'src/app/services/hora-servidor.service';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/** El mes de trabajo y los 11 anteriores, más "Todos los meses". */
function CrearPeriodos(): { valor: string; texto: string }[] {
  const base = fechaPropuesta();
  const lista: { valor: string; texto: string }[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    lista.push({ valor: `${d.getFullYear()}-${d.getMonth() + 1}`, texto: `${MESES[d.getMonth()]} ${d.getFullYear()}` });
  }
  lista.push({ valor: 'TODOS', texto: 'Todos' });
  return lista;
}

const ICONOS: Record<ResultadoBusquedaGlobal['tipo'], string> = {
  RECIBO: 'receipt',
  KARDEX: 'menu_book',
  VALORIZACION: 'calculate',
  RECEPCION: 'inventory',
  CAJA: 'point_of_sale',
  BANCO: 'account_balance',
  FONDO: 'request_quote',
};

@Component({
  selector: 'app-buscador-global',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule],
  template: `
    @if (visible()) {
    <div class="bg-wrap" [class.bg-wrap--abierto]="abierto()">
      <mat-icon class="bg-ico">search</mat-icon>
      <input #campo class="bg-input" type="search" [ngModel]="texto()" (ngModelChange)="escribir($event)"
        (focus)="abierto.set(true)" (keydown.escape)="cerrar()" (keydown.enter)="abrirPrimero()"
        placeholder="Buscar recibo, kardex, valorización, N° de comprobante..."
        matTooltip="C-12, KA-008, ICC-2183, N° de transacción, nombre, fondo 12. Busca en el mes elegido a la derecha." />
      <select class="bg-mes" [ngModel]="periodo()" (ngModelChange)="cambiarPeriodo($event)"
        matTooltip="Mes en el que se busca (los kardex se buscan siempre)" aria-label="Mes de búsqueda">
        @for (p of periodos; track p.valor) {
        <option [value]="p.valor">{{ p.texto }}</option>
        }
      </select>
      @if (cargando()) { <mat-spinner diameter="16"></mat-spinner> }
      @if (abierto() && texto().trim().length >= 2) {
      <div class="bg-panel">
        @for (r of resultados(); track $index) {
        <button type="button" class="bg-item" (click)="abrir(r)">
          <mat-icon>{{ icono(r) }}</mat-icon>
          <span class="bg-item__txt">
            <strong>{{ r.titulo }}</strong>
            <small>{{ r.detalle }}</small>
          </span>
          <span class="bg-item__der">
            @if (r.monto != null && r.tipo !== 'KARDEX') { <span>{{ r.monto | number:'1.2-2' }}</span> }
            @if (r.fecha) { <small>{{ r.fecha | date:'dd/MM/yyyy' }}</small> }
          </span>
        </button>
        } @empty {
        @if (!cargando()) { <div class="bg-vacio">Sin resultados para “{{ texto() }}”.</div> }
        }
      </div>
      }
    </div>
    }
  `,
  styles: [`
    :host { display: block; flex: 0 1 340px; min-width: 140px; }
    .bg-wrap { position: relative; display: flex; align-items: center; gap: 6px; padding: 0 10px;
      height: 38px; border-radius: 19px; background: color-mix(in srgb, var(--mat-sys-on-surface, #000) 6%, transparent); }
    .bg-ico { opacity: .6; font-size: 20px; width: 20px; height: 20px; }
    .bg-mes { border: 0; outline: 0; background: transparent; color: inherit; font-size: 12px; opacity: .8;
      cursor: pointer; max-width: 92px; }
    .bg-mes option { color: #000; }
    .bg-input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: inherit; font-size: 14px; }
    .bg-panel { position: absolute; top: 44px; left: 0; width: max(100%, min(520px, 92vw)); max-height: 60vh; overflow: auto; z-index: 1000;
      background: var(--mat-sys-surface, #fff); border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.18); padding: 6px; }
    .bg-item { display: flex; width: 100%; align-items: center; gap: 10px; text-align: left; border: 0; background: transparent;
      color: inherit; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
    .bg-item:hover { background: color-mix(in srgb, var(--mat-sys-primary, #1976d2) 10%, transparent); }
    .bg-item__txt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .bg-item__txt strong, .bg-item__txt small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bg-item__txt small, .bg-item__der small { opacity: .7; }
    .bg-item__der { flex: 0 0 auto; display: flex; flex-direction: column; align-items: flex-end; font-size: 13px; white-space: nowrap; }
    .bg-vacio { padding: 10px; opacity: .7; font-size: 13px; }
    @media (max-width: 700px) { :host { flex: 1 1 auto; } .bg-item__der { display: none; } }
  `],
})
export class BuscadorGlobalComponent {
  private readonly asistente = inject(AsistenteRegistroService);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly visible = tienePermiso(PERMISO.RECIBOS, PERMISO.KARDEX, PERMISO.CAJA_FLUJO);
  readonly texto = signal('');
  readonly abierto = signal(false);
  readonly cargando = signal(false);
  readonly resultados = signal<ResultadoBusquedaGlobal[]>([]);
  readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');

  /** Meses para elegir: desde el mes de trabajo hacia atrás (12) y "todos". */
  readonly periodos = CrearPeriodos();
  /** "2026-11" o "TODOS". Por defecto el mes de trabajo: más rápido y suele
   *  ser lo que se busca. */
  readonly periodo = signal(this.periodos[0].valor);

  private readonly consultas = new Subject<string>();

  constructor() {
    this.consultas
      .pipe(
        debounceTime(350),
        distinctUntilChanged(),
        switchMap((clave) => {
          const [periodo, ...resto] = clave.split('|');
          const q = resto.join('|').trim();
          if (q.length < 2) {
            this.cargando.set(false);
            return of([] as ResultadoBusquedaGlobal[]);
          }
          this.cargando.set(true);
          const [g, m] = periodo === 'TODOS' ? [null, null] : periodo.split('-').map(Number);
          return this.asistente.buscar(q, g, m).pipe(catchError(() => of([] as ResultadoBusquedaGlobal[])));
        }),
      )
      .subscribe((r) => {
        this.cargando.set(false);
        this.resultados.set(r);
      });
  }

  escribir(valor: string): void {
    this.texto.set(valor);
    this.abierto.set(true);
    this.consultas.next(`${this.periodo()}|${valor}`);
  }

  cambiarPeriodo(valor: string): void {
    this.periodo.set(valor);
    this.consultas.next(`${valor}|${this.texto()}`);
    this.campo()?.nativeElement.focus();
  }

  icono(r: ResultadoBusquedaGlobal): string {
    return ICONOS[r.tipo] ?? 'search';
  }

  abrir(r: ResultadoBusquedaGlobal): void {
    const queryParams = Object.fromEntries(
      Object.entries(r.queryParams).filter(([, v]) => v !== null && v !== undefined && v !== ''),
    );
    this.cerrar();
    // Misma ruta: forzar la recarga para que tome los nuevos parámetros.
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate([r.ruta], { queryParams }));
  }

  abrirPrimero(): void {
    const r = this.resultados()[0];
    if (r) this.abrir(r);
  }

  cerrar(): void {
    this.abierto.set(false);
    this.campo()?.nativeElement.blur();
  }

  @HostListener('document:click', ['$event'])
  clicFuera(ev: MouseEvent): void {
    if (!this.host.nativeElement.contains(ev.target as Node)) this.abierto.set(false);
  }

  /** Ctrl+K enfoca el buscador desde cualquier pantalla. */
  @HostListener('document:keydown', ['$event'])
  atajo(ev: KeyboardEvent): void {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      this.campo()?.nativeElement.focus();
    }
  }
}
