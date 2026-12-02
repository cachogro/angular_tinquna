import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import { SKIP_LOADING } from 'src/app/core/loading/loading.interceptor';
import { NotificacionAgenda, NotificacionesAgenda } from '../models/agenda.models';
import { textoNotificacion } from '../agenda.util';

/** Cada cuánto se consulta si hay avisos nuevos. */
const INTERVALO_MS = 60_000;
/** Avisos ya mostrados en esta pestaña (para no repetir el mensaje emergente). */
const CLAVE_ANUNCIADOS = 'tk-agenda-anunciados';

type PermisoEscritorio = NotificationPermission | 'no-soportado';

/**
 * Notificaciones de la agenda (campana de la barra superior). Consulta al
 * back cada minuto y al volver a la pestaña; los recordatorios se calculan
 * allá según la hora del aviso. Lo que no se había anunciado en esta pestaña
 * sale por `nuevos$` (mensaje emergente) y, si el usuario lo permitió, como
 * notificación del escritorio.
 */
@Injectable({ providedIn: 'root' })
export class AgendaNotificacionesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${APP_CONFIG.apiUrl}/agenda/notificaciones`;
  private readonly contexto = () => new HttpContext().set(SKIP_LOADING, true);

  readonly items = signal<NotificacionAgenda[]>([]);
  readonly noLeidas = computed(() => this.items().length);
  readonly hayRecordatorio = computed(() => this.items().some((n) => n.clase === 'RECORDATORIO'));

  /** Avisos que todavía no se mostraron en esta pestaña. */
  readonly nuevos$ = new Subject<NotificacionAgenda[]>();
  /** El usuario hizo clic en una notificación del escritorio. */
  readonly abrir$ = new Subject<string>();

  readonly permisoEscritorio = signal<PermisoEscritorio>(
    typeof Notification === 'undefined' ? 'no-soportado' : Notification.permission,
  );

  private temporizador?: ReturnType<typeof setInterval>;
  private consultando = false;
  private readonly alVolver = () => {
    if (document.visibilityState === 'visible') this.refrescar();
  };

  iniciar(): void {
    if (this.temporizador) return;
    this.temporizador = setInterval(() => {
      // Con la pestaña oculta igual se consulta: así el aviso del escritorio
      // sale aunque el usuario esté en otra ventana.
      this.refrescar();
    }, INTERVALO_MS);
    document.addEventListener('visibilitychange', this.alVolver);
    // Después de crear el temporizador: refrescar() no consulta si está detenido.
    this.refrescar();
  }

  detener(): void {
    clearInterval(this.temporizador);
    this.temporizador = undefined;
    document.removeEventListener('visibilitychange', this.alVolver);
    this.items.set([]);
  }

  refrescar(): void {
    if (this.consultando || !this.temporizador) return;
    this.consultando = true;
    this.http.get<NotificacionesAgenda>(this.url, { context: this.contexto() }).subscribe({
      next: (r) => {
        this.consultando = false;
        this.actualizar(r.items);
      },
      // Sin conexión o sesión vencida: se reintenta en la próxima vuelta.
      error: () => (this.consultando = false),
    });
  }

  /** Sin ids: todas. */
  marcarLeidas(idsEventos?: string[]): void {
    const antes = this.items();
    // Se quitan de inmediato para que la campana responda al toque.
    this.items.set(idsEventos ? antes.filter((n) => !idsEventos.includes(n.idEvento)) : []);
    this.http
      .post<NotificacionesAgenda>(`${this.url}/leer`, { idsEventos }, { context: this.contexto() })
      .subscribe({
        next: (r) => this.items.set(r.items),
        error: () => this.items.set(antes),
      });
  }

  async pedirPermisoEscritorio(): Promise<void> {
    if (typeof Notification === 'undefined') return;
    try {
      this.permisoEscritorio.set(await Notification.requestPermission());
    } catch {
      // Navegadores viejos: sin promesa. Se queda como estaba.
    }
  }

  private actualizar(items: NotificacionAgenda[]): void {
    this.items.set(items);
    const anunciados = this.leerAnunciados();
    const nuevos = items.filter((n) => !anunciados.has(this.clave(n)));
    if (!nuevos.length) return;

    nuevos.forEach((n) => anunciados.add(this.clave(n)));
    this.guardarAnunciados(anunciados);
    this.nuevos$.next(nuevos);
    this.avisarEscritorio(nuevos);
  }

  private avisarEscritorio(nuevos: NotificacionAgenda[]): void {
    if (this.permisoEscritorio() !== 'granted' || document.visibilityState === 'visible') return;
    for (const n of nuevos.slice(0, 3)) {
      try {
        const aviso = new Notification(n.titulo, {
          body: textoNotificacion(n),
          tag: `agenda-${n.idEvento}`,
          icon: 'assets/images/logos/logo-icono.svg',
        });
        aviso.onclick = () => {
          window.focus();
          this.abrir$.next(n.idEvento);
          aviso.close();
        };
      } catch {
        // Algunos navegadores móviles solo permiten avisos desde un service worker.
      }
    }
  }

  private clave(n: NotificacionAgenda): string {
    return `${n.idEvento}|${n.clase}|${n.fecha}`;
  }

  private leerAnunciados(): Set<string> {
    try {
      return new Set<string>(JSON.parse(sessionStorage.getItem(CLAVE_ANUNCIADOS) ?? '[]'));
    } catch {
      return new Set();
    }
  }

  private guardarAnunciados(claves: Set<string>): void {
    try {
      sessionStorage.setItem(CLAVE_ANUNCIADOS, JSON.stringify([...claves].slice(-200)));
    } catch {
      // Sin almacenamiento: a lo sumo se repite el mensaje emergente.
    }
  }
}
