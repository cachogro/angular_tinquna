// src/app/pages/contabilidad/components/kardex-buscador/kardex-buscador.component.ts
// Buscador único de kardex: se escribe el código, el nombre o el documento y
// muestra las coincidencias de TODOS los tipos habilitados para la
// transacción (persona, actor, cliente, laboratorio, inversión…). Al elegir
// uno emite la opción: el formulario dueño marca el tipo que le corresponde
// (el botón de arriba) y llena su campo. El buscador queda vacío para otra
// búsqueda.
//
//   <app-kardex-buscador [opciones]="opcionesBuscador()" (elegido)="alElegirDelBuscador($event)" />
import { Component, EventEmitter, Input, Output, computed, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface OpcionBuscadorKardex<T = unknown> {
  /** Valor del tipo en el formulario dueño (PERSONA, ACTOR, CLIENTE…). */
  tipo: string;
  /** Lo que se muestra del tipo: "Persona CI", "Actor productivo"… */
  tipoLabel: string;
  /** Clave única dentro de la lista (para el track). */
  clave: string;
  codigo?: string | null;
  nombre: string;
  /** Dato extra que también se busca (documento, sub-kardex…). */
  detalle?: string | null;
  /** Lo que el dueño necesita para llenar su campo (persona, id, opción…). */
  dato: T;
}

/** Minúsculas y sin tildes, para buscar "peña" con "pena". */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-kardex-buscador',
  standalone: true,
  imports: [ReactiveFormsModule, MatAutocompleteModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <mat-form-field appearance="outline" class="kb-campo">
      <mat-label>Buscar kardex</mat-label>
      <mat-icon matPrefix class="kb-lupa">search</mat-icon>
      <input matInput [formControl]="texto" [matAutocomplete]="panel"
        #trg="matAutocompleteTrigger" (focus)="trg.openPanel()"
        placeholder="Escribe código, nombre o documento" autocomplete="off" />
      <mat-autocomplete #panel="matAutocomplete" (optionSelected)="elegir($event)">
        @for (o of filtradas(); track o.clave) {
        <mat-option [value]="o">
          <span class="kb-opcion">
            @if (o.codigo) { <span class="kb-cod">{{ o.codigo }}</span> }
            <span class="kb-nombre">{{ o.nombre }}</span>
            @if (o.detalle) { <small class="kb-detalle">· {{ o.detalle }}</small> }
            <span class="kb-tipo">{{ o.tipoLabel }}</span>
          </span>
        </mat-option>
        } @empty {
        <mat-option disabled>Ningún kardex habilitado coincide</mat-option>
        }
      </mat-autocomplete>
      <mat-hint>Busca en todos los tipos; al elegir se marca a cuál corresponde</mat-hint>
    </mat-form-field>
  `,
  styles: [
    `
      :host { display: block; }
      .kb-campo { width: 100%; }
      .kb-lupa { margin: 0 4px 0 8px; opacity: 0.6; }
      .kb-opcion { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .kb-cod {
        flex: none;
        padding: 1px 6px;
        border-radius: 4px;
        font-size: 12px;
        font-weight: 600;
        color: var(--mat-sys-primary);
        background: color-mix(in srgb, var(--mat-sys-primary) 12%, transparent);
      }
      .kb-nombre { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .kb-detalle { flex: none; opacity: 0.6; }
      .kb-tipo {
        flex: none;
        margin-left: auto;
        padding: 1px 8px;
        border-radius: 999px;
        font-size: 11px;
        border: 1px solid rgb(var(--tk-ink, 0 0 0) / 0.15);
        opacity: 0.8;
      }
    `,
  ],
})
export class KardexBuscadorComponent<T = unknown> {
  private readonly lista = signal<OpcionBuscadorKardex<T>[]>([]);
  private readonly consulta = signal('');

  /** Kardex habilitados para la transacción, de todos los tipos. */
  @Input({ required: true }) set opciones(v: OpcionBuscadorKardex<T>[] | null | undefined) {
    this.lista.set(
      (v ?? []).map((o) => ({
        ...o,
        _buscar: normalizar([o.codigo, o.nombre, o.detalle, o.tipoLabel].filter(Boolean).join(' ')),
      })),
    );
  }
  /** Cuántas coincidencias mostrar. */
  @Input() limite = 50;

  @Output() readonly elegido = new EventEmitter<OpcionBuscadorKardex<T>>();

  readonly texto = new FormControl<string | OpcionBuscadorKardex<T> | null>('');

  readonly filtradas = computed(() => {
    // Cada palabra debe aparecer (en cualquier orden): "toqa ka-005", "puma victor".
    const palabras = normalizar(this.consulta()).split(/\s+/).filter(Boolean);
    return this.lista()
      .filter((o) => {
        const b = (o as OpcionBuscadorKardex<T> & { _buscar: string })._buscar;
        return palabras.every((p) => b.includes(p));
      })
      .slice(0, this.limite);
  });

  constructor() {
    this.texto.valueChanges.subscribe((v) => this.consulta.set(typeof v === 'string' ? v : ''));
  }

  elegir(ev: MatAutocompleteSelectedEvent): void {
    const o = ev.option.value as OpcionBuscadorKardex<T> & { _buscar?: string };
    const { _buscar, ...limpia } = o;
    this.texto.setValue('');
    ev.option.deselect();
    this.elegido.emit(limpia as OpcionBuscadorKardex<T>);
  }
}

const ETIQUETA_TIPO_KARDEX: Record<string, string> = {
  ACTOR: 'Actor productivo',
  ASOCIADO: 'Asociado',
  PERSONAL: 'Personal',
  CLIENTE: 'Cliente',
  LABORATORIO: 'Laboratorio',
  INVERSION: 'Inversión',
};

/**
 * Opciones del buscador a partir de una lista de kardex ya cargada (caja de
 * flujo, libreta): cada kardex abierto, con su código, titular y, si es un
 * sub-kardex, su descripción. `dato` es el propio kardex.
 */
export function opcionesDesdeKardex<K extends { id: string | number; codigo?: string | null; tipo: string; subKardex?: number | null; descripcion?: string | null }>(
  lista: K[],
  titular: (k: K) => string,
): OpcionBuscadorKardex<K>[] {
  return lista.map((k) => ({
    tipo: k.tipo,
    tipoLabel: ETIQUETA_TIPO_KARDEX[k.tipo] ?? k.tipo,
    clave: String(k.id),
    codigo: k.codigo ?? null,
    nombre: (titular(k) ?? '').toUpperCase(),
    detalle: k.subKardex ? k.descripcion || `sub-kardex ${k.subKardex}` : null,
    dato: k,
  }));
}
