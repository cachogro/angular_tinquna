import { Component, EventEmitter, Output, computed, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterModule } from '@angular/router';
import { AuthService } from 'src/app/core/auth/services/auth.service';
import { CoreService } from 'src/app/services/core.service';
import {
  confirmarCerrarSesion,
  inicialesPersona,
  nombreCompletoPersona,
} from 'src/app/shared/utils/sesion.util';

/** Tarjeta "Mi cuenta" al pie de la barra lateral: abre Mi perfil y cierra sesión. */
@Component({
  selector: 'app-sidebar-usuario',
  imports: [RouterModule, MatTooltipModule],
  templateUrl: './sidebar-usuario.component.html',
  styleUrl: './sidebar-usuario.component.scss',
})
export class SidebarUsuarioComponent {
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);

  /** Para cerrar el drawer en móvil al ir a Mi perfil. */
  @Output() navegar = new EventEmitter<void>();

  readonly sidebarMini = inject(CoreService).sidebarMini;
  readonly user = this.auth.user;
  readonly iniciales = computed(() => inicialesPersona(this.user()?.persona));
  readonly nombre = computed(() => {
    const p = this.user()?.persona;
    return p ? `${p.nombres} ${p.apellidoPaterno ?? ''}`.trim() : '';
  });
  readonly nombreCompleto = computed(() => nombreCompletoPersona(this.user()?.persona));
  readonly rol = computed(() => this.user()?.roles[0]?.nombre ?? 'Sin rol');

  salir(): void {
    confirmarCerrarSesion(this.dialog, this.auth);
  }
}
