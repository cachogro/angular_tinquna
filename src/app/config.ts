import { environment } from '../environments/environment';
// Única fuente de la versión del sistema: package.json. Se sube con
// `npm version patch|minor|major --no-git-tag-version` (patch = corrección,
// minor = módulo o funcionalidad nueva terminada, major = 1.0.0 entrega final).
import { version } from '../../package.json';

export interface AppSettings {
  sidenavOpened: boolean;
  sidenavCollapsed: boolean;
}
export const defaults: AppSettings = {
  sidenavOpened: false,
  sidenavCollapsed: false,
};
export const APP_CONFIG = {

  production: environment.production,
  apiUrl: environment.apiUrl,

  applicationName: 'Sistema Tinkuriquna',
  version,
  /** Aperturas temporales mientras se migra el talonario manual. Al
   *  terminar la migración se ponen en false (y en el back se quitan sus
   *  flags del .env). */
  migracion: {
    /** Muestra el campo "N° de recibo (talonario)" para teclear el número
     *  del recibo físico y la acción "Cambiar N°" en la bandeja de recibos.
     *  Back: RECIBO_NUMERO_MANUAL=true. */
    reciboNumeroManual: true,
    /** Botón "Cuentas contables" en caja de flujo, libreta y kardex para
     *  corregir la cuenta del medio y la contrapartida de movimientos ya
     *  registrados. Back: MOVIMIENTO_PERMITIR_EDITAR_PLAN_CUENTAS=true. */
    editarPlanCuentasMovimiento: true,
  },
  inactivity: {
    // <-- NUEVO: usado por InactivityService
    timeoutMinutes: 15, // cierra sesión tras 15 min sin actividad
    warningMinutes: 1, // muestra el aviso 1 min antes de cerrar
  },
};
