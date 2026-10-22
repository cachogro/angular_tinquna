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
  inactivity: {
    // <-- NUEVO: usado por InactivityService
    timeoutMinutes: 15, // cierra sesión tras 15 min sin actividad
    warningMinutes: 1, // muestra el aviso 1 min antes de cerrar
  },
};
