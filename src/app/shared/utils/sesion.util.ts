import { MatDialog } from '@angular/material/dialog';
import { Persona } from 'src/app/core/auth/models/auth.models';
import { AuthService } from 'src/app/core/auth/services/auth.service';
import { ConfirmDialogComponent } from '../components/confirm-dialog/confirm-dialog.component';

/** "Grover Choque" → "GC" (avatar de la barra lateral y de Mi perfil). */
export function inicialesPersona(persona?: Pick<Persona, 'nombres' | 'apellidoPaterno'> | null): string {
  if (!persona) return '';
  return `${persona.nombres?.charAt(0) ?? ''}${persona.apellidoPaterno?.charAt(0) ?? ''}`.toUpperCase();
}

export function nombreCompletoPersona(
  persona?: Pick<Persona, 'nombres' | 'apellidoPaterno' | 'apellidoMaterno'> | null,
): string {
  if (!persona) return '';
  return [persona.nombres, persona.apellidoPaterno, persona.apellidoMaterno].filter(Boolean).join(' ');
}

/** Pide confirmación y cierra la sesión. */
export function confirmarCerrarSesion(dialog: MatDialog, auth: AuthService): void {
  dialog
    .open(ConfirmDialogComponent, {
      data: {
        title: 'Cerrar sesión',
        message: '¿Deseas salir del sistema?',
        confirmLabel: 'Salir',
        tone: 'danger',
        icon: 'logout',
      },
    })
    .afterClosed()
    .subscribe((confirmado) => {
      if (confirmado) auth.logout(true);
    });
}
