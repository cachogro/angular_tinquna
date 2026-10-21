import {
  Component,
  EventEmitter,
  Input,
  Output,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CoreService } from 'src/app/services/core.service';
import { NavItem } from './nav-item';
import { Router } from '@angular/router';
import { NavService } from '../../../../services/nav.service';

import { TranslateModule } from '@ngx-translate/core';
import { TablerIconsModule } from 'angular-tabler-icons';
import { MaterialModule } from 'src/app/material.module';
import { CommonModule } from '@angular/common';
import { FilterByPermisoPipe } from 'src/app/shared/pipes/filter-by-permiso.pipe';

/** true si la url es la ruta o una subpantalla suya (/ruta/nuevo, /ruta/editar/5). */
function coincide(url: string, ruta?: string): boolean {
  if (!ruta) return false;
  return url === ruta || url.startsWith(`${ruta}/`);
}

@Component({
  selector: 'app-nav-item',
  imports: [
    TranslateModule,
    TablerIconsModule,
    MaterialModule,
    CommonModule,
    FilterByPermisoPipe,
  ],
  templateUrl: './nav-item.component.html',
  styleUrls: [],
  host: { '[attr.aria-expanded]': 'tieneHijos() ? expandido() : null' },
})
export class AppNavItemComponent {
  /** Avisa al layout que se eligió una pantalla (en móvil cierra el menú). */
  @Output() notify = new EventEmitter<void>();

  private readonly itemSignal = signal<NavItem>({});
  @Input({ required: true }) set item(valor: NavItem) {
    this.itemSignal.set(valor);
  }
  get item(): NavItem {
    return this.itemSignal();
  }

  @Input() depth = 0;

  // Con el sidebar en modo mini el nombre del ítem se ve como tooltip.
  readonly sidebarMini = inject(CoreService).sidebarMini;

  private readonly router = inject(Router);
  private readonly navService = inject(NavService);

  /** Url actual sin query ni fragmento. */
  private readonly url = computed(
    () => (this.navService.currentUrl() ?? this.router.url).split(/[?#]/)[0],
  );

  readonly tieneHijos = computed(() => !!this.itemSignal().children?.length);

  /** Pantalla activa: solo ítems sin hijos (un padre no es una pantalla). */
  readonly activo = computed(
    () => !this.tieneHijos() && coincide(this.url(), this.itemSignal().route),
  );

  /** Algún hijo es la pantalla actual. */
  readonly hijoActivo = computed(() =>
    (this.itemSignal().children ?? []).some((h) => coincide(this.url(), h.route)),
  );

  readonly expandido = signal(false);

  constructor() {
    // Al llegar a una pantalla de un submenú (por clic o por url directa)
    // el submenú se abre solo; el usuario puede cerrarlo después.
    effect(() => {
      if (this.hijoActivo()) this.expandido.set(true);
    });
  }

  onItemSelected(item: NavItem): void {
    if (item.disabled) return;
    if (this.tieneHijos()) {
      // Abrir/cerrar un submenú no navega ni cierra el menú en móvil.
      this.expandido.update((v) => !v);
      return;
    }
    if (item.route) this.router.navigateByUrl(item.route);
    this.notify.emit();
  }

  openExternalLink(url?: string): void {
    if (url) window.open(url, '_blank');
  }
}
