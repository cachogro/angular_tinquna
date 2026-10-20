import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from 'src/app/core/auth/services/auth.service';

/** El usuario logueado cambia su propia contraseña (pide la actual). */
@Component({
  selector: 'app-cambiar-contrasena-form',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './cambiar-contrasena-form.component.html',
  styleUrl: './cambiar-contrasena-form.component.scss',
})
export class CambiarContrasenaFormComponent {
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  readonly form = new FormGroup({
    actual: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    nueva: new FormControl('', { nonNullable: true }),
    confirmar: new FormControl('', { nonNullable: true }),
  });

  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  readonly ver = signal({ actual: false, nueva: false, confirmar: false });

  private readonly valores = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  /** Mismas reglas que valida el back (CambiarContrasenaDto). */
  readonly reglas = computed(() => {
    const { nueva = '', confirmar = '' } = this.valores();
    return [
      { texto: 'Al menos 8 caracteres', ok: nueva.length >= 8 },
      { texto: 'Al menos una letra', ok: /[A-Za-z]/.test(nueva) },
      { texto: 'Al menos un número', ok: /\d/.test(nueva) },
      { texto: 'Las dos contraseñas coinciden', ok: !!nueva && nueva === confirmar },
    ];
  });

  readonly valida = computed(
    () => this.reglas().every((r) => r.ok) && !!this.valores().actual,
  );

  alternarVer(campo: 'actual' | 'nueva' | 'confirmar'): void {
    this.ver.update((v) => ({ ...v, [campo]: !v[campo] }));
  }

  guardar(): void {
    if (!this.valida() || this.guardando()) return;
    this.error.set(null);
    this.guardando.set(true);

    const { actual, nueva } = this.form.getRawValue();
    this.auth.cambiarContrasena({ contrasenaActual: actual, contrasenaNueva: nueva }).subscribe({
      next: () => {
        this.guardando.set(false);
        this.form.reset();
        this.snackBar.open('Contraseña actualizada. Se cerraron sus otras sesiones.', 'Cerrar', {
          duration: 4000,
        });
      },
      error: (err) => {
        this.guardando.set(false);
        const mensaje = err?.error?.message;
        this.error.set(
          (Array.isArray(mensaje) ? mensaje[0] : mensaje) ?? 'No se pudo cambiar la contraseña',
        );
      },
    });
  }
}
