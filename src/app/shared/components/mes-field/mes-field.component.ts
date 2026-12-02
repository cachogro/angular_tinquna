import { Component, Input, forwardRef, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatDatepicker, MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { SubscriptSizing } from '@angular/material/form-field';

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/**
 * Selector de MES del sistema (valor "YYYY-MM"), con el mismo calendario de
 * Material que el resto de las fechas: se abre en la vista de meses del año
 * (en el mes actual si está vacío) y muestra "noviembre 2026".
 * Reemplaza al <input type="month"> nativo del navegador.
 *
 *   <app-mes-field label="Mes" [(ngModel)]="mes" (cambio)="cargar()" />
 *   <app-mes-field label="Desde el mes" formControlName="mesInicio" />
 */
@Component({
  selector: 'app-mes-field',
  standalone: true,
  imports: [MatFormFieldModule, MatInputModule, MatDatepickerModule, MatIconModule],
  templateUrl: './mes-field.component.html',
  styleUrl: './mes-field.component.scss',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MesFieldComponent), multi: true },
  ],
})
export class MesFieldComponent implements ControlValueAccessor {
  @Input() label = 'Mes';
  @Input() subscriptSizing: SubscriptSizing = 'fixed';
  /** Tope opcional "YYYY-MM" (ej. no elegir meses futuros). */
  @Input() max: string | null = null;

  /** Valor "YYYY-MM" o null. */
  readonly valor = signal<string | null>(null);
  readonly deshabilitado = signal(false);

  private onChange: (v: string | null) => void = () => {};
  private onTouched: () => void = () => {};

  /** Primer día del mes elegido (para que el calendario lo marque). */
  get fecha(): Date | null {
    const v = this.valor();
    if (!v || !/^\d{4}-\d{2}$/.test(v)) return null;
    const [a, m] = v.split('-').map(Number);
    return new Date(a, m - 1, 1);
  }

  get maxFecha(): Date | null {
    if (!this.max || !/^\d{4}-\d{2}$/.test(this.max)) return null;
    const [a, m] = this.max.split('-').map(Number);
    return new Date(a, m, 0); // último día del mes tope
  }

  /** "noviembre 2026". */
  get texto(): string {
    const f = this.fecha;
    return f ? `${MESES[f.getMonth()]} ${f.getFullYear()}` : '';
  }

  elegirMes(mes: Date, dp: MatDatepicker<Date>): void {
    const v = `${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, '0')}`;
    dp.close();
    this.onTouched();
    if (v === this.valor()) return;
    this.valor.set(v);
    this.onChange(v);
  }

  abrir(dp: MatDatepicker<Date>): void {
    if (!this.deshabilitado()) dp.open();
  }

  writeValue(v: string | null): void {
    this.valor.set(v ? String(v).slice(0, 7) : null);
  }

  registerOnChange(fn: (v: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(d: boolean): void {
    this.deshabilitado.set(d);
  }
}
