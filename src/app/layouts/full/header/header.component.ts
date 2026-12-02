import {
  Component,
  Output,
  EventEmitter,
  Input,
  ViewEncapsulation,
  inject,
  computed,
} from '@angular/core';
import { TablerIconsModule } from 'angular-tabler-icons';
import { MaterialModule } from 'src/app/material.module';
import { RouterModule } from '@angular/router';

import { NgScrollbarModule } from 'ngx-scrollbar';
import { MatDialog } from '@angular/material/dialog';
import { RelojServidorComponent } from './reloj-servidor/reloj-servidor.component';
import { FechaTrabajoComponent } from './fecha-trabajo/fecha-trabajo.component';
import { NotificacionesAgendaComponent } from './notificaciones-agenda/notificaciones-agenda.component';
import { BuscadorGlobalComponent } from './buscador-global/buscador-global.component';
import { TipoCambioHeaderComponent } from './tipo-cambio-header/tipo-cambio-header.component';
import { AuthService } from 'src/app/core/auth/services/auth.service';
import {
  confirmarCerrarSesion,
  inicialesPersona,
} from 'src/app/shared/utils/sesion.util';

@Component({
  selector: 'app-header',
  imports: [
    RouterModule,
    NgScrollbarModule,
    TablerIconsModule,
    MaterialModule,
    RelojServidorComponent,
    FechaTrabajoComponent,
    NotificacionesAgendaComponent,
    BuscadorGlobalComponent,
    TipoCambioHeaderComponent,
  ],
  templateUrl: './header.component.html',
  encapsulation: ViewEncapsulation.None,
})
export class HeaderComponent {
  private authService = inject(AuthService);
  private dialog = inject(MatDialog);

  @Input() showToggle = true;
  @Input() toggleChecked = false;
  @Output() toggleMobileNav = new EventEmitter<void>();
  @Output() toggleCollapsed = new EventEmitter<void>();
  @Input() isDark: boolean = false;
  @Output() toggleTheme = new EventEmitter<void>();

  readonly iniciales = computed(() => inicialesPersona(this.authService.user()?.persona));

  cerrarSesion(): void {
    confirmarCerrarSesion(this.dialog, this.authService);
  }
}
