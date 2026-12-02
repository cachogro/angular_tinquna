// Nombres parecidos: para avisar cuando se escribe como "externo" a alguien
// que ya está registrado con una letra distinta ("CRISOLOGO VARGAS" ->
// CRISOLDO VARGAS). Compara palabra por palabra con tolerancia a errores de
// tipeo (distancia de edición).

function normalizar(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter((p) => p.length >= 3);
}

/** Distancia de Levenshtein (inserciones, borrados y cambios de letra). */
function distancia(a: string, b: string): number {
  if (a === b) return 0;
  const fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previo = fila[0];
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = fila[j];
      fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = tmp;
    }
  }
  return fila[b.length];
}

/** Palabras parecidas: iguales, una contiene a la otra, o 1-2 letras distintas. */
function palabrasParecidas(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
  const tolerancia = Math.max(1, Math.floor(Math.min(a.length, b.length) / 4));
  return distancia(a, b) <= tolerancia;
}

/**
 * Puntaje de parecido entre lo escrito y un nombre registrado: cuántas
 * palabras de lo escrito tienen una parecida en el registrado (0 = nada).
 */
export function parecidoNombre(escrito: string, registrado: string): number {
  const a = normalizar(escrito);
  const b = normalizar(registrado);
  if (!a.length || !b.length) return 0;
  return a.filter((x) => b.some((y) => palabrasParecidas(x, y))).length;
}

/**
 * Los registrados más parecidos a lo escrito (máx. `limite`). Pide al menos
 * dos palabras parecidas, o una sola si lo escrito tiene una palabra.
 */
export function nombresParecidos<T>(
  escrito: string,
  lista: T[],
  nombreDe: (x: T) => string,
  limite = 3,
): T[] {
  const palabras = normalizar(escrito);
  if (!palabras.length) return [];
  const minimo = palabras.length === 1 ? 1 : 2;
  return lista
    .map((x) => ({ x, p: parecidoNombre(escrito, nombreDe(x)) }))
    .filter((r) => r.p >= minimo)
    .sort((r1, r2) => r2.p - r1.p)
    .slice(0, limite)
    .map((r) => r.x);
}
