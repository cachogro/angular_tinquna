import {
  Directive,
  ElementRef,
  Input,
  OnChanges,
  SimpleChanges,
  booleanAttribute,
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
import { redondearADecimos } from '../utils/numero.util';

/**
 * Input decimal único del sistema (montos, pesos, humedad, leyes, tipo de
 * cambio, porcentajes...): reemplaza a `type="number"` y a los
 * `restringirEntradaNumerica` sueltos de cada formulario.
 *
 *   <input matInput appMonto="2" formControlName="monto" />        montos
 *   <input matInput appMonto="5" formControlName="balanzaL" />     pesos / humedad
 *   <input matInput appMonto="4" formControlName="tipoCambio" />   tipo de cambio
 *   <input matInput appMonto formControlName="ley" />              sin límite
 *   <input matInput appMonto="2" permiteNegativo ... />            admite "-"
 *
 * - Texto alineado a la derecha (.input-monto), teclado numérico en móviles
 *   y sin autocompletado del navegador.
 * - Solo dígitos y UN separador decimal; la coma se convierte en punto. Nada
 *   de "e", "+" ni "-" (salvo `permiteNegativo`, y solo al inicio).
 * - El valor de appMonto es el máximo de decimales: no deja teclear más y
 *   recorta lo que llegue pegado o desde teclados de móviles.
 * - Es el ControlValueAccessor del control: el formulario recibe un número
 *   (o null si está vacío), igual que con type="number", así los cálculos
 *   no cambian. Las reglas de negocio (obligatorio, mínimo, máximo) siguen
 *   siendo validadores del control.
 */
@Directive({
  selector: 'input[appMonto]',
  standalone: true,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => MontoInputDirective),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => MontoInputDirective),
      multi: true,
    },
  ],
  host: {
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    class: 'input-monto',
    '(keydown)': 'alTeclear($event)',
    '(paste)': 'alPegar($event)',
    '(input)': 'alCambiar()',
    '(blur)': 'alSalir()',
  },
})
export class MontoInputDirective implements ControlValueAccessor, Validator, OnChanges {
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

  /** Máximo de decimales (appMonto="2"); vacío = sin límite. */
  @Input() appMonto: string | number | null = '';
  /** Deja escribir un "-" al inicio (ej. ajuste de transporte). */
  @Input({ transform: booleanAttribute }) permiteNegativo = false;
  /** Igual que min/max de type="number" (Angular solo los valida en ese
   *  tipo de input): mismos errores `min` / `max`. */
  @Input() min: string | number | null = null;
  @Input() max: string | number | null = null;
  /** Efectivo o depósito en Bs: no hay monedas de menos de 10 centavos, así
   *  que al salir del campo el monto se redondea a décimos (100.37 → 100.4,
   *  100.34 → 100.3). Ver `redondearADecimos`. */
  @Input({ transform: booleanAttribute }) aDecimos = false;

  private onChange: (valor: number | null) => void = () => {};
  private onTouched: () => void = () => {};

  private get maxDecimales(): number | null {
    if (this.appMonto === '' || this.appMonto == null) return null;
    const n = Number(this.appMonto);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  alTeclear(event: KeyboardEvent): void {
    const el = this.el;
    if (event.ctrlKey || event.metaKey) return;
    if (MontoInputDirective.TECLAS_CONTROL.has(event.key)) return;

    const inicio = el.selectionStart ?? el.value.length;
    const fin = el.selectionEnd ?? inicio;
    const seleccion = el.value.slice(inicio, fin);

    if (event.key === '-') {
      const yaTiene = el.value.includes('-') && !seleccion.includes('-');
      if (!this.permiteNegativo || inicio !== 0 || yaTiene) event.preventDefault();
      return;
    }
    if (event.key === '.' || event.key === ',') {
      // Un solo separador (salvo que se reemplace la selección que lo tiene);
      // la coma la convierte alCambiar en punto.
      const yaTiene = el.value.includes('.') && !seleccion.includes('.');
      if (this.maxDecimales === 0 || yaTiene) event.preventDefault();
      return;
    }
    if (!/^\d$/.test(event.key)) {
      event.preventDefault();
      return;
    }
    // Tope de decimales: no deja agregar uno más detrás del punto.
    const max = this.maxDecimales;
    const punto = el.value.indexOf('.');
    if (max != null && punto >= 0 && inicio > punto && inicio === fin) {
      if (el.value.length - punto - 1 >= max) event.preventDefault();
    }
  }

  alPegar(event: ClipboardEvent): void {
    const texto = (event.clipboardData?.getData('text') ?? '')
      .trim()
      .replace(',', '.');
    const patron = this.permiteNegativo ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
    if (!patron.test(texto)) event.preventDefault();
  }

  /** Normaliza lo que haya quedado en el input y avisa al formulario. */
  alCambiar(): void {
    const el = this.el;
    const limpio = this.limpiar(el.value);
    if (limpio !== el.value) {
      const cursor = Math.max(
        (el.selectionStart ?? limpio.length) - (el.value.length - limpio.length),
        0,
      );
      el.value = limpio;
      el.setSelectionRange(cursor, cursor);
    }
    this.onChange(this.aNumero(limpio));
  }

  alSalir(): void {
    if (this.aDecimos) this.redondear();
    this.onTouched();
  }

  ngOnChanges(cambios: SimpleChanges): void {
    // Al pasar a efectivo (o depósito) con un monto ya escrito.
    if (cambios['aDecimos'] && this.aDecimos && !cambios['aDecimos'].firstChange) {
      this.redondear();
    }
  }

  /** Redondea el valor escrito a décimos y avisa al formulario si cambió. */
  private redondear(): void {
    if (this.el.disabled) return;
    const n = this.aNumero(this.el.value);
    if (n == null) return;
    const r = redondearADecimos(n);
    if (r === n) return;
    this.el.value = String(r);
    this.onChange(r);
  }

  /** Coma -> punto; solo dígitos, un punto y (si se permite) un "-" inicial;
   *  decimales recortados al máximo. */
  private limpiar(valor: string): string {
    const texto = valor.replace(/,/g, '.');
    const negativo = this.permiteNegativo && texto.trimStart().startsWith('-');
    const [entero, ...resto] = texto.replace(/[^\d.]/g, '').split('.');
    const max = this.maxDecimales;
    let decimales = resto.join('');
    if (max != null) decimales = decimales.slice(0, max);
    const conPunto = resto.length > 0 && max !== 0;
    return `${negativo ? '-' : ''}${entero}${conPunto ? `.${decimales}` : ''}`;
  }

  private aNumero(texto: string): number | null {
    if (texto === '' || texto === '-' || texto === '.' || texto === '-.') {
      return null;
    }
    const n = Number(texto);
    return Number.isFinite(n) ? n : null;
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
