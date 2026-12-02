import { DecimalPipe } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Kardex } from '../../models/kardex.models';

/**
 * Columna "Kardex" de las listas de Actores productivos y clientes: el
 * kardex principal (KA-005) y debajo sus sub-kardex (↳ KA-005-2 y su
 * descripción). Clic en un código: abre ese kardex.
 *
 *   <app-kardex-codigos [kardex]="kardexDe(row)" (abrir)="abrirKardex(row, $event)" />
 */
@Component({
  selector: 'app-kardex-codigos',
  standalone: true,
  imports: [DecimalPipe, MatIconModule, MatTooltipModule],
  templateUrl: './kardex-codigos.component.html',
  styleUrl: './kardex-codigos.component.scss',
})
export class KardexCodigosComponent {
  /** Kardex abiertos del titular (principal primero y luego sus sub-kardex). */
  @Input() kardex: Kardex[] = [];
  /** Texto cuando no tiene kardex. */
  @Input() vacio = '—';
  @Output() abrir = new EventEmitter<Kardex>();
}
