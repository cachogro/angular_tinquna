import { ValidatorFn, Validators } from '@angular/forms';

/**
 * Formatea un número (o string numérico, como los que devuelve el backend
 * para campos decimales) mostrando solo los decimales significativos:
 * enteros sin decimales, y valores con decimales sin ceros de relleno.
 * Ej: '10.0000' -> '10', '45.2500' -> '45.25', '45.2000' -> '45.2'.
 */
export function formatNumeroSinCeros(
  valor: number | string | null | undefined,
): string {
  if (valor === null || valor === undefined || valor === '') return '';
  const num = typeof valor === 'number' ? valor : parseFloat(valor);
  if (Number.isNaN(num)) return String(valor);
  if (Number.isInteger(num)) return String(num);
  return String(parseFloat(num.toFixed(4)));
}

/**
 * Igual que formatNumeroSinCeros, pero agrega separador de miles (coma)
 * manteniendo el punto como separador decimal.
 * Ej: '12345' -> '12,345', '12345.25' -> '12,345.25'.
 */
export function formatNumeroConMiles(
  valor: number | string | null | undefined,
): string {
  const sinCeros = formatNumeroSinCeros(valor);
  if (sinCeros === '') return '';
  const num = parseFloat(sinCeros);
  if (Number.isNaN(num)) return sinCeros;
  const decimales = sinCeros.includes('.') ? sinCeros.split('.')[1].length : 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });
}

/**
 * Efectivo y depósitos en Bs: no existen monedas de menos de 10 centavos, así
 * que el banco y la caja trabajan en décimos. Redondeo común al décimo más
 * cercano (el 5 sube): 100.37 → 100.4 · 100.34 → 100.3 · 100.35 → 100.4.
 */
export function redondearADecimos(monto: number): number {
  const signo = monto < 0 ? -1 : 1;
  return (signo * Math.round(Math.abs(monto) * 10 + 1e-9)) / 10;
}

/** Formas de pago que mueven billetes y monedas: se redondean a décimos. */
const CODIGOS_EFECTIVO = new Set(['EFECTIVO', 'DEPOSITO']);

/**
 * true si la forma de pago es efectivo o depósito (por código o nombre). Las
 * transferencias, QR y cheques conservan los centavos exactos.
 */
export function esFormaEnEfectivo(
  forma?: { codigo?: string | null; nombre?: string | null } | null,
): boolean {
  const codigo = (forma?.codigo ?? forma?.nombre ?? '').toUpperCase().trim();
  return CODIGOS_EFECTIVO.has(codigo);
}

/**
 * Validador para montos que van al backend como numeric(16,2): número con
 * punto decimal, sin separador de miles y hasta 2 decimales. El signo lo
 * controla cada formulario con Validators.min. Error: `pattern`.
 * Ej. válidos: 2800, 2800.5, 2800.50 · inválidos: 2800.555, 2.800,50.
 */
export const montoDosDecimales: ValidatorFn = Validators.pattern(
  /^-?\d+(\.\d{1,2})?$/,
);

/**
 * Pesos (kg) y humedad (%), que van al backend como numeric(…,5): número
 * positivo con punto decimal y hasta 5 decimales. Error: `pattern`.
 * Ej. válidos: 4526, 4526.12345 · inválidos: 4526.123456.
 */
export const cincoDecimales: ValidatorFn = Validators.pattern(
  /^\d+(\.\d{1,5})?$/,
);

/**
 * Tipo de cambio (Bs por 1 USD) de recibos y movimientos de kardex en USD:
 * número positivo con hasta 4 decimales (ej. 6.96, 6.9650). Error: `pattern`.
 */
export const tipoCambioCuatroDecimales: ValidatorFn = Validators.pattern(
  /^\d+(\.\d{1,4})?$/,
);
