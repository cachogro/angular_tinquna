import {
  Directive,
  ElementRef,
  Input,
  forwardRef,
  inject,
} from '@angular/core';
import {
  AbstractControl,
  ControlValueAccessor,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  ValidationErrors,
  Validator,
} from '@angular/forms';
import { validarMinMax } from './numero-input.util';

/**
 * Input de cantidades enteras (N° de sacos, gestión, meses, N° de cheque...),
 * hermana de `appMonto`: `<input matInput appEntero formControlName="numeroSacos" />`.
 *
 * - Texto alineado a la derecha (.input-monto), teclado numérico en móviles
 *   y sin autocompletado del navegador.
 * - Solo dígitos (nada de punto, coma, "e", "-" ni "+"); lo que llegue pegado
 *   o desde teclados de móviles se limpia.
 * - Es el ControlValueAccessor del control: el formulario recibe un número
 *   entero (o null si está vacío), igual que con type="number". Las reglas
 *   (obligatorio, mínimo, máximo) siguen siendo validadores del control.
 */
@Directive({
  selector: 'input[appEntero]',
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => EnteroInputDirective),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => EnteroInputDirective),
      multi: true,
    },
  ],
  host: {
    type: 'text',
    inputmode: 'numeric',
    autocomplete: 'off',
    class: 'input-monto',
    '(keydown)': 'alTeclear($event)',
    '(paste)': 'alPegar($event)',
    '(input)': 'alCambiar()',
    '(blur)': 'alSalir()',
  },
})
export class EnteroInputDirective implements ControlValueAccessor, Validator {
  private static readonly TECLAS_CONTROL = new Set([
    'Backspace',
    'Delete',
    'Tab',
    'Escape',
    'Enter',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Home',
    'End',
  ]);

  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef)
    .nativeElement;

  /** Igual que min/max de type="number" (Angular solo los valida en ese
   *  tipo de input): mismos errores `min` / `max`. */
  @Input() min: string | number | null = null;
  @Input() max: string | number | null = null;

  private onChange: (valor: number | null) => void = () => {};
  private onTouched: () => void = () => {};

  alTeclear(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey) return;
    if (EnteroInputDirective.TECLAS_CONTROL.has(event.key)) return;
    if (!/^\d$/.test(event.key)) event.preventDefault();
  }

  alPegar(event: ClipboardEvent): void {
    const texto = (event.clipboardData?.getData('text') ?? '').trim();
    if (!/^\d*$/.test(texto)) event.preventDefault();
  }

  alCambiar(): void {
    const el = this.el;
    const limpio = el.value.replace(/\D/g, '');
    if (limpio !== el.value) el.value = limpio;
    this.onChange(limpio === '' ? null : Number(limpio));
  }

  alSalir(): void {
    this.onTouched();
  }

  validate(control: AbstractControl): ValidationErrors | null {
    return validarMinMax(control.value, this.min, this.max);
  }

  // ---- ControlValueAccessor ----

  writeValue(valor: unknown): void {
    this.el.value = valor == null || valor === '' ? '' : String(valor);
  }

  registerOnChange(fn: (valor: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(deshabilitado: boolean): void {
    this.el.disabled = deshabilitado;
  }
}
