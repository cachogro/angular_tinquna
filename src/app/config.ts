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
    /** Campo "Correlativo del cuaderno" al registrar una recepción, para
     *  una recepción manual que quedó atrás (ej. BZL-2111): solo números
     *  libres y menores que el primero del sistema (2112).
     *  Back: RECEPCION_CORRELATIVO_MANUAL=true. */
    recepcionCorrelativoManual: true,
    /** Selector "Fecha de trabajo" en la barra superior: al migrar por días
     *  se elige el día (ej. 12/10/2026) y todos los calendarios se abren en
     *  él y los formularios nuevos lo proponen como fecha. Se guarda en este
     *  navegador. Sin elegir, todo usa la fecha actual. Solo front.
     *  Apagado (26/11/2026): la caja de flujo ya está al día. */
    fechaTrabajo: false,
    /** "Fecha de transacción" de la valorización anterior a la fecha de
     *  recepción (recepciones del cuaderno cargadas con otra fecha, ej.
     *  ICC-2180: recibida el 19/10 en el sistema, valorizada el 17/10). Al
     *  valorizar y en "Corregir datos" el calendario no se limita a la
     *  recepción y se muestra un aviso. Back: VALORIZACION_PERMITIR_EDITAR_DATOS=true. */
    valorizarAntesDeRecepcion: true,
  },
  inactivity: {
    // <-- NUEVO: usado por InactivityService
    timeoutMinutes: 15, // cierra sesión tras 15 min sin actividad
    warningMinutes: 1, // muestra el aviso 1 min antes de cerrar
  },
};
