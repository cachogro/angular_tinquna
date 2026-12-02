// src/app/pages/contabilidad/components/select-buscable/select-buscable.component.ts
// Reemplazo de mat-select donde se puede escribir: filtra por código o nombre
// (sin tildes, palabras en cualquier orden) y el valor del control sigue siendo
// el id de la opción elegida, igual que con mat-select.
//
//   <app-select-buscable formControlName="idActorContraparte" label="Actor productivo"
//     [opciones]="opcionesActor()" />
import { Component, EventEmitter, Input, Output, computed, forwardRef, signal } from '@angular/core';
import { ControlValueAccessor, FormControl, NG_VALUE_ACCESSOR, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface OpcionBuscable {
  id: string | number;
  nombre: string;
  codigo?: string | null;
}

type IdBuscable = string | number | null;

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-select-buscable',
  standalone: true,
  imports: [ReactiveFormsModule, MatAutocompleteModule, MatFormFieldModule, MatIconModule, MatInputModule],
  templateUrl: './select-buscable.component.html',
  styleUrl: './select-buscable.component.scss',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SelectBuscableComponent), multi: true },
  ],
})
export class SelectBuscableComponent implements ControlValueAccessor {
  @Input() label = '';
  @Input() placeholder = 'Escribe para buscar';
  @Input() hint = '';
  @Input() vacio = 'Ninguno coincide';
  @Input() limite = 50;
  @Input() set opciones(v: OpcionBuscable[] | null | undefined) {
    this.lista.set(v ?? []);
    // Si las opciones llegan después del valor, mostrar el nombre.
    this.mostrarSeleccion();
  }

  /** Se emite al elegir (o limpiar) por el usuario, como selectionChange. */
  @Output() readonly cambio = new EventEmitter<IdBuscable>();

  readonly texto = new FormControl<string | OpcionBuscable | null>('');

  private readonly lista = signal<OpcionBuscable[]>([]);
  private readonly consulta = signal('');
  private valor: IdBuscable = null;
  private onChange: (v: IdBuscable) => void = () => {};
  private onTouched: () => void = () => {};

  readonly filtradas = computed(() => {
    const palabras = normalizar(this.consulta()).split(/\s+/).filter(Boolean);
    return this.lista()
      .filter((o) => {
        const b = normalizar(`${o.codigo ?? ''} ${o.nombre}`);
        return palabras.every((p) => b.includes(p));
      })
      .slice(0, this.limite);
  });

  constructor() {
    this.texto.valueChanges.subscribe((v) => this.consulta.set(typeof v === 'string' ? v : ''));
  }

  mostrar = (o: OpcionBuscable | string | null): string => {
    if (!o) return '';
    if (typeof o === 'string') return o;
    return o.codigo ? `${o.codigo} · ${o.nombre}` : o.nombre;
  };

  alAbrir(): void {
    // Al abrir se ve la lista completa aunque ya haya algo elegido.
    this.consulta.set('');
  }

  elegir(ev: MatAutocompleteSelectedEvent): void {
    const o = ev.option.value as OpcionBuscable;
    this.valor = o.id;
    this.onChange(o.id);
    this.cambio.emit(o.id);
  }

  alSalir(): void {
    this.onTouched();
    const v = this.texto.value;
    if (typeof v === 'string') {
      if (!v.trim() && this.valor != null) {
        // Borró el texto: queda sin elegir.
        this.valor = null;
        this.onChange(null);
        this.cambio.emit(null);
      }
      this.mostrarSeleccion();
    }
  }

  writeValue(v: IdBuscable): void {
    this.valor = v ?? null;
    this.mostrarSeleccion();
  }
  registerOnChange(fn: (v: IdBuscable) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(deshabilitado: boolean): void {
    if (deshabilitado) this.texto.disable({ emitEvent: false });
    else this.texto.enable({ emitEvent: false });
  }

  private mostrarSeleccion(): void {
    const sel = this.valor == null ? null : this.lista().find((o) => String(o.id) === String(this.valor)) ?? null;
    this.texto.setValue(sel, { emitEvent: false });
    this.consulta.set('');
  }
}
