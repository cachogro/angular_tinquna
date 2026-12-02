// Avisos antes de guardar un movimiento (caja, libreta, recibo): posible
// duplicado, comprobante ya usado, monto igual a un N° de factura, recibo
// repetido o movimiento que debería ir como traspaso. No bloquean: solo
// muestran lo que encontró el back para que el usuario decida.
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Subject, Subscription, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { inject } from '@angular/core';
import {
  AdvertenciaRegistro,
  AdvertenciasRegistroRequest,
  AsistenteRegistroService,
} from '../../services/asistente-registro.service';

const ICONOS: Record<AdvertenciaRegistro['tipo'], string> = {
  POSIBLE_DUPLICADO: 'content_copy',
  COMPROBANTE_USADO: 'confirmation_number',
  MONTO_IGUAL_NUMERO: 'pin',
  RECIBO_REPETIDO: 'receipt_long',
  USAR_TRASPASO: 'sync_alt',
};

const ETIQUETA_TRASPASO = {
  RETIRO: 'Registrar como retiro del banco',
  DEPOSITO: 'Registrar como depósito al banco',
  COMPRA_USD: 'Registrar como compra de USD',
} as const;

@Component({
  selector: 'app-advertencias-registro',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatButtonModule],
  template: `
    @for (a of advertencias(); track $index) {
    <div class="adv" [class.adv--info]="a.tipo === 'USAR_TRASPASO'">
      <mat-icon class="adv__ico">{{ icono(a) }}</mat-icon>
      <div class="adv__cuerpo">
        <span>{{ a.mensaje }}</span>
        @if (a.coincidencias?.length) {
        <ul>
          @for (c of a.coincidencias; track c.origen + c.id) {
          <li>
            {{ c.origen === 'CAJA' ? 'Caja' : c.origen === 'BANCO' ? 'Banco' : 'Recibo' }}
            {{ c.fecha | date:'dd/MM/yyyy' }}
            @if (c.folio) { · folio {{ c.folio }} }
            @if (c.documento) { · {{ c.documento }} }
            · {{ c.monto | number:'1.2-2' }}
            @if (c.nombre) { · {{ c.nombre }} }
          </li>
          }
        </ul>
        }
        @if (a.tipo === 'RECIBO_REPETIDO' && siguiente() != null) {
        <button mat-stroked-button type="button" class="adv__btn" (click)="usarNumero.emit(siguiente()!)">
          Usar el {{ siguiente() }}
        </button>
        }
        @if (a.traspasoSugerido) {
        <button mat-stroked-button color="primary" type="button" class="adv__btn"
          (click)="usarTraspaso.emit(a.traspasoSugerido)">
          <mat-icon>sync_alt</mat-icon> {{ etiquetaTraspaso(a) }}
        </button>
        }
      </div>
    </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .adv { display: flex; gap: 10px; align-items: flex-start; padding: 8px 12px; margin: 6px 0; border-radius: 10px;
      font-size: 13px; background: color-mix(in srgb, #f59e0b 14%, transparent); border: 1px solid color-mix(in srgb, #f59e0b 40%, transparent); }
    .adv--info { background: color-mix(in srgb, var(--mat-sys-primary, #1976d2) 10%, transparent);
      border-color: color-mix(in srgb, var(--mat-sys-primary, #1976d2) 35%, transparent); }
    .adv__ico { flex: 0 0 auto; font-size: 20px; width: 20px; height: 20px; }
    .adv__cuerpo { flex: 1; min-width: 0; }
    .adv__cuerpo ul { margin: 4px 0 0; padding-left: 18px; }
    .adv__btn { margin-top: 6px; }
  `],
})
export class AdvertenciasRegistroComponent implements OnChanges, OnDestroy {
  private readonly asistente = inject(AsistenteRegistroService);

  /** Lo que se está por registrar; se consulta 600 ms después del último cambio. */
  @Input() datos: AdvertenciasRegistroRequest | null = null;
  /** Clic en "Registrar como traspaso". */
  @Output() readonly usarTraspaso = new EventEmitter<'RETIRO' | 'DEPOSITO' | 'COMPRA_USD'>();
  /** Clic en "Usar el N° siguiente" de un recibo repetido. */
  @Output() readonly usarNumero = new EventEmitter<number>();

  readonly advertencias = signal<AdvertenciaRegistro[]>([]);
  readonly siguiente = signal<number | null>(null);

  private readonly cambios = new Subject<string>();
  private readonly sub: Subscription;

  constructor() {
    this.sub = this.cambios
      .pipe(
        debounceTime(600),
        distinctUntilChanged(),
        switchMap((json) => {
          const datos = JSON.parse(json) as AdvertenciasRegistroRequest | null;
          if (!datos || !this.vale(datos)) return of({ advertencias: [], siguienteNumeroRecibo: null });
          return this.asistente
            .advertencias(datos)
            .pipe(catchError(() => of({ advertencias: [], siguienteNumeroRecibo: null })));
        }),
      )
      .subscribe((r) => {
        this.advertencias.set(r.advertencias);
        this.siguiente.set(r.siguienteNumeroRecibo);
      });
  }

  ngOnChanges(): void {
    this.cambios.next(JSON.stringify(this.datos ?? null));
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  /** Hay algo que revisar (no consulta con el formulario vacío). */
  private vale(d: AdvertenciasRegistroRequest): boolean {
    return !!(d.monto || d.nroComprobante || d.numeroRecibo || d.concepto);
  }

  icono(a: AdvertenciaRegistro): string {
    return ICONOS[a.tipo] ?? 'warning';
  }

  etiquetaTraspaso(a: AdvertenciaRegistro): string {
    return a.traspasoSugerido ? ETIQUETA_TRASPASO[a.traspasoSugerido] : '';
  }
}
