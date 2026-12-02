// Caché corto de catálogos (plan de cuentas, bancos, cajas, formas de pago,
// personas, actores, laboratorios, minerales...): cada formulario los pedía
// otra vez al abrirse y en el servidor cada petición suma ~0,3 s de red.
// Se guardan 2 minutos y se vacían con CUALQUIER guardado (POST/PUT/PATCH/
// DELETE), así nunca se muestra un dato viejo después de cambiar algo.
import { HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Observable, finalize, of, share, tap } from 'rxjs';

const DURACION_MS = 2 * 60 * 1000;

/** URLs (sin el host) que son catálogos: cambian poco y se piden mucho. */
const CATALOGOS: RegExp[] = [
  /\/parametricas\/plan-cuentas(\?|$)/,
  /\/parametricas\/forma-pago(\?|$)/,
  /\/parametricas\/allMinerales(\?|$)/,
  /\/parametricas\/allCodificacion(\?|$)/,
  /\/parametricas\/municipio(\?|$)/,
  /\/parametricas\/lugar-acopio(\?|$)/,
  /\/parametricas\/allPersonaTipo(\?|$)/,
  /\/parametricas\/actor-productivo-minero\/allActorMineros(\?|$)/,
  /\/parametricas\/entidad-financiera(\?|$)/,
  /\/parametricas\/caja(\?|$)/,
  /\/parametricas\/laboratorio(\?|$)/,
  /\/parametricas\/inversion(\?|$)/,
  /\/persona_ci\/autorizadas(\?|$)/,
  // Kardex abiertos para los autocompletes de los formularios (limit=1000).
  /\/contabilidad\/kardex\?.*limit=1000.*estado=ABIERTO/,
  // Lista grande de personas para los autocompletes (limit=1000).
  /\/persona_ci\?.*limit=(5\d\d|[6-9]\d\d|\d{4,})/,
];

interface Entrada {
  expira: number;
  respuesta?: HttpResponse<unknown>;
  enCurso?: Observable<HttpEvent<unknown>>;
}

const cache = new Map<string, Entrada>();

/** Vacía el caché (también lo hace cualquier guardado). */
export function limpiarCacheCatalogos(): void {
  cache.clear();
}

export const cacheCatalogoInterceptor: HttpInterceptorFn = (req, next) => {
  // Solo en el navegador (en el render del servidor sería compartido).
  if (typeof window === 'undefined') return next(req);
  // Los avisos del asistente son POST de solo consulta: no cambian nada.
  if (req.method !== 'GET' && !req.url.includes('/contabilidad/asistente/')) {
    // Algo cambió: lo próximo se vuelve a pedir (antes y al terminar el guardado).
    cache.clear();
    return next(req).pipe(finalize(() => cache.clear()));
  }
  const url = req.urlWithParams;
  if (!CATALOGOS.some((r) => r.test(url))) return next(req);

  const ahora = Date.now();
  const e = cache.get(url);
  if (e && e.expira > ahora) {
    if (e.respuesta) return of(e.respuesta.clone());
    if (e.enCurso) return e.enCurso;
  }

  // Dos pantallas que piden lo mismo a la vez comparten la petición.
  const entrada: Entrada = { expira: ahora + DURACION_MS };
  entrada.enCurso = next(req).pipe(
    tap((ev) => {
      if (ev instanceof HttpResponse) entrada.respuesta = ev.clone();
    }),
    finalize(() => {
      entrada.enCurso = undefined;
      if (!entrada.respuesta && cache.get(url) === entrada) cache.delete(url);
    }),
    share(),
  );
  cache.set(url, entrada);
  return entrada.enCurso;
};
