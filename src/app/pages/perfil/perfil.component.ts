import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from 'src/app/core/auth/services/auth.service';
import {
  confirmarCerrarSesion,
  inicialesPersona,
  nombreCompletoPersona,
} from 'src/app/shared/utils/sesion.util';
import { CambiarContrasenaFormComponent } from './cambiar-contrasena-form/cambiar-contrasena-form.component';

interface DatoPerfil {
  etiqueta: string;
  valor: string | null | undefined;
  icono: string;
}

/** Mi cuenta: datos del usuario logueado y cambio de su contraseña. */
@Component({
  selector: 'app-perfil',
  imports: [MatButtonModule, MatIconModule, CambiarContrasenaFormComponent],
  templateUrl: './perfil.component.html',
  styleUrl: './perfil.component.scss',
})
export class PerfilComponent {
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);

  readonly user = this.auth.user;
  readonly iniciales = computed(() => inicialesPersona(this.user()?.persona));
  readonly nombre = computed(() => nombreCompletoPersona(this.user()?.persona));

  readonly datos = computed<DatoPerfil[]>(() => {
    const p = this.user()?.persona;
    return [
      { etiqueta: 'Cédula de identidad', valor: p?.numeroDocumento, icono: 'solar:card-2-line-duotone' },
      { etiqueta: 'Celular', valor: p?.celular, icono: 'solar:phone-line-duotone' },
      { etiqueta: 'Correo', valor: p?.correoElectronico, icono: 'solar:letter-line-duotone' },
      { etiqueta: 'Fecha de nacimiento', valor: this.fecha(p?.fechaNacimiento), icono: 'solar:calendar-line-duotone' },
    ];
  });

  salir(): void {
    confirmarCerrarSesion(this.dialog, this.auth);
  }

  /** El back la manda como '18-07-1995'; también acepta '1995-07-18'. → '18/07/1995' */
  private fecha(valor?: string | null): string | null {
    if (!valor) return null;
    const partes = valor.slice(0, 10).split(/[-/]/);
    if (partes.length !== 3) return valor;
    const [d, m, a] = partes[0].length === 4 ? [...partes].reverse() : partes;
    return `${d}/${m}/${a}`;
  }
}
