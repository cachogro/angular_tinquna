// src/app/core/auth/services/auth.service.ts
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import {
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { APP_CONFIG } from '../../../config';
import {
  CambiarContrasenaRequest,
  LoginRequest,
  LoginResponse,
  RefreshResponse,
  RolCodigo,
  Usuario,
} from '../models/auth.models';
import { TokenStorageService } from './token-storage.service';
import { PERMISO } from '../models/permisos';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';

/**
 * Pantallas que el administrador NO ve aunque tenga todos los permisos: son
 * del rol al que se le asignan en Roles y Permisos. La bandeja de Revisión
 * contable es del contador (el OPERADOR). El administrador conserva el
 * permiso en el back (p. ej. para corregir el plan de cuentas de un
 * movimiento), solo no ve la bandeja.
 */
const PANTALLAS_SIN_ADMINISTRADOR = new Set<string>([PERMISO.REVISION_CONTABLE]);
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly tokenStorage = inject(TokenStorageService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  private readonly apiUrl = `${APP_CONFIG.apiUrl}/auth`;
  private readonly LOGIN_PATH = '/authentication/login';

  // Estado reactivo centralizado con signals
  private readonly _user = signal<Usuario | null>(this.loadUserFromStorage());
  readonly user = this._user.asReadonly();

  readonly isAuthenticated = computed(
    () => !!this._user() && !!this.tokenStorage.getAccessToken(),
  );

  readonly roles = computed<string[]>(
    () => this._user()?.roles.map((r) => r.codigo) ?? [],
  );

  readonly isAdmin = computed(() =>
    this.roles().includes(RolCodigo.ADMINISTRADOR),
  );

  /** Operador y técnico no ven ni editan el celular / teléfono de asociados,
   *  actores y clientes compradores (sí el del personal interno). El back
   *  ya los quita de sus respuestas. */
  readonly ocultaDatosContacto = computed(
    () =>
      !this.isAdmin() &&
      (this.roles().includes(RolCodigo.OPERADOR) ||
        this.roles().includes(RolCodigo.TECNICO)),
  );

  readonly permisos = computed<string[]>(() => this._user()?.permisos ?? []);

  constructor() {
    if (!this.isBrowser) return; // en servidor no hay window/eventos de storage

    // Sincroniza el logout entre pestañas: si otra pestaña borra el token, esta también cierra sesión
    window.addEventListener('storage', (event) => {
      if (event.key === null) {
        // storage.clear() fue llamado en otra pestaña
        this._user.set(null);
      }
    });
  }

  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${this.apiUrl}/login`, credentials)
      .pipe(
        tap((response) => this.persistSession(response)),
        catchError((err) => throwError(() => err)),
      );
  }

  /**
   * Ajusta la ruta '/refresh' y el nombre del campo si tu backend usa otro.
   * Se asume: POST /api/auth/refresh { refreshToken } -> { token, refreshToken }
   */
  refreshToken(): Observable<RefreshResponse> {
    const refreshToken = this.tokenStorage.getRefreshToken();
    // Seteamos el header tal como lo pide tu RefreshTokenStrategy
    const headers = new HttpHeaders().set(
      'Authorization',
      `Bearer ${refreshToken}`,
    );
    return this.http
      .post<RefreshResponse>(`${this.apiUrl}/refresh_token`, {}, { headers })
      .pipe(
        tap((response) => {
          this.tokenStorage.setAccessToken(response.token);
          this.tokenStorage.setRefreshToken(response.refreshToken);
        }),
      );
  }

  logout(navigateToLogin = true): void {
    const refreshToken = this.tokenStorage.getRefreshToken();
    if (refreshToken) {
      // Revoca el refresh token en el backend. Best-effort: si falla (red caída,
      // token ya expirado, etc.) igual cerramos sesión localmente.
      const headers = new HttpHeaders().set(
        'Authorization',
        `Bearer ${refreshToken}`,
      );
      this.http
        .post(`${this.apiUrl}/logout`, {}, { headers })
        .pipe(catchError(() => throwError(() => null)))
        .subscribe();
    }

    this.tokenStorage.clear();
    this._user.set(null);
    if (navigateToLogin) {
      this.router.navigate([this.LOGIN_PATH]);
    }
  }

  hasRole(...codigos: string[]): boolean {
    const userRoles = this.roles();
    return codigos.some((c) => userRoles.includes(c));
  }

  /**
   * true si el usuario tiene al menos uno de los permisos de pantalla
   * (códigos de core/auth/models/permisos.ts). El administrador tiene
   * siempre todos, menos las pantallas de PANTALLAS_SIN_ADMINISTRADOR.
   */
  hasPermiso(...codigos: string[]): boolean {
    if (this.isAdmin()) {
      return codigos.length === 0 || codigos.some((c) => !PANTALLAS_SIN_ADMINISTRADOR.has(c));
    }
    const propios = this.permisos();
    return codigos.some((c) => propios.includes(c));
  }

  /**
   * Vuelve a pedir al back el usuario con sus permisos y actualiza la sesión
   * guardada. Así un cambio hecho en Roles y Permisos se refleja al volver a
   * abrir la aplicación, sin obligar a cerrar sesión. Si falla (sin red) se
   * sigue con lo guardado.
   */
  refrescarSesion(): void {
    if (!this.isAuthenticated()) return;
    this.http.get<Usuario>(`${this.apiUrl}/check-status`).subscribe({
      next: (user) => {
        this.tokenStorage.setUserRaw(JSON.stringify(user));
        this._user.set(user);
      },
      error: () => undefined,
    });
  }

  /**
   * El usuario cambia su propia contraseña. El back cierra sus sesiones en
   * otros equipos y devuelve tokens nuevos para seguir en esta.
   */
  cambiarContrasena(datos: CambiarContrasenaRequest): Observable<RefreshResponse> {
    return this.http
      .post<RefreshResponse>(`${this.apiUrl}/cambiar_contrasena`, datos)
      .pipe(
        tap((response) => {
          this.tokenStorage.setAccessToken(response.token);
          this.tokenStorage.setRefreshToken(response.refreshToken);
        }),
      );
  }

  getAccessToken(): string | null {
    return this.tokenStorage.getAccessToken();
  }

  /** true si el JWT ya expiró (o no se puede leer) */
  isAccessTokenExpired(): boolean {
    const token = this.tokenStorage.getAccessToken();
    if (!token) return true;
    const payload = this.decodeJwt(token);
    if (!payload?.exp) return true;
    const nowInSeconds = Math.floor(ahoraServidor().getTime() / 1000);
    return payload.exp <= nowInSeconds;
  }

  private persistSession(response: LoginResponse): void {
    this.tokenStorage.setAccessToken(response.token);
    this.tokenStorage.setRefreshToken(response.refreshToken);
    this.tokenStorage.setUserRaw(JSON.stringify(response.user));
    this._user.set(response.user);
  }

  private loadUserFromStorage(): Usuario | null {
    const raw = this.tokenStorage.getUserRaw();
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Usuario;
    } catch {
      return null;
    }
  }

  private decodeJwt(
    token: string,
  ): { exp?: number; [key: string]: unknown } | null {
    try {
      const payload = token.split('.')[1];
      const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }
}
