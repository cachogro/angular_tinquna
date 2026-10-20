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
import { MatBadgeModule } from '@angular/material/badge';
import { MatDialog } from '@angular/material/dialog';
import { RelojServidorComponent } from './reloj-servidor/reloj-servidor.component';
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
    MatBadgeModule,
    RelojServidorComponent,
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
