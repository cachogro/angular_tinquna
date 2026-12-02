// TU app.config.ts, con SOLO 2 líneas nuevas marcadas con "// <-- NUEVO"
import {
  ApplicationConfig,
  provideZoneChangeDetection,
  importProvidersFrom,
  inject,
  provideAppInitializer,
} from '@angular/core';
import {
  provideHttpClient,
  withInterceptorsFromDi,
  withInterceptors, // <-- NUEVO
} from '@angular/common/http';
import { routes } from './app.routes';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withPreloading,
  PreloadAllModules,
} from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideClientHydration } from '@angular/platform-browser';
// icons
import { TablerIconsModule } from 'angular-tabler-icons';
import * as TablerIcons from 'angular-tabler-icons/icons';
// perfect scrollbar
import { NgScrollbarModule } from 'ngx-scrollbar';
//Import all material modules
import { MaterialModule } from './material.module';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
// auth interceptors <-- NUEVO
import { authInterceptor } from './core/auth/interceptors/auth.interceptor';
import { errorInterceptor } from './core/auth/interceptors/error.interceptor';
import { loadingInterceptor } from './core/loading/loading.interceptor';
import { cacheCatalogoInterceptor } from './core/cache/cache-catalogo.interceptor';
import { provideFechaDdMmAaaa } from './shared/utils/fecha-date-adapter';
import { HoraServidorService } from './services/hora-servidor.service';
import { providePaginadorEs } from './shared/utils/paginador-es';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'enabled',
        anchorScrolling: 'enabled',
      }),
      withComponentInputBinding(),
      // Tras el primer render descarga en segundo plano el código de todas las
      // bandejas: la primera visita a cada una ya no espera su chunk. Los
      // guards de rol se siguen evaluando al navegar.
      withPreloading(PreloadAllModules),
    ),
    provideHttpClient(
      withInterceptorsFromDi(),
      withInterceptors([cacheCatalogoInterceptor, loadingInterceptor, authInterceptor, errorInterceptor]), // el orden importa: loading primero, luego auth y error
    ),
    provideClientHydration(),
    provideAnimationsAsync(),
    // Fechas dd/mm/aaaa en todos los datepicker del sistema.
    provideFechaDdMmAaaa(),
    // Paginador de las bandejas en español.
    providePaginadorEs(),
    // Hora del servidor para todo el sistema (ahoraServidor()); no bloquea el arranque.
    provideAppInitializer(() => inject(HoraServidorService).iniciar()),
    importProvidersFrom(
      FormsModule,
      ReactiveFormsModule,
      MaterialModule,
      TablerIconsModule.pick(TablerIcons),
      NgScrollbarModule,
    ),
  ],
};

/*
 * NOTA: withInterceptorsFromDi() y withInterceptors() pueden convivir sin problema.
 * El primero es para interceptores basados en clases (@Injectable con HTTP_INTERCEPTORS),
 * el segundo para interceptores funcionales como los que creamos (HttpInterceptorFn).
 * Si en el futuro no usas ningún interceptor de clase, puedes quitar withInterceptorsFromDi().
 */
