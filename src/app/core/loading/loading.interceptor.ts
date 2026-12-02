import { HttpContextToken, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { LoadingService } from './loading.service';

/** Uso: `http.get(url, { context: new HttpContext().set(SKIP_LOADING, true) })` para peticiones en segundo plano. */
export const SKIP_LOADING = new HttpContextToken<boolean>(() => false);

/** Guardar (POST/PUT/PATCH/DELETE): loader casi enseguida, evita el doble clic. */
const DEMORA_GUARDADO_MS = 300;
/** Consultas: solo si de verdad demoran; las pantallas ya muestran su propio
 *  indicador y en el servidor la red sola suma ~0,3 s por petición. */
const DEMORA_CONSULTA_MS = 1500;

export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.context.get(SKIP_LOADING)) {
    return next(req);
  }

  const loading = inject(LoadingService);
  const esConsulta = req.method === 'GET' || req.method === 'HEAD';
  const terminar = loading.start(esConsulta ? DEMORA_CONSULTA_MS : DEMORA_GUARDADO_MS);
  return next(req).pipe(finalize(terminar));
};
