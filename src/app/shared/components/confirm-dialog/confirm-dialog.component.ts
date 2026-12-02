// src/app/shared/components/confirm-dialog/confirm-dialog.component.ts
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

/** Campo de texto opcional del diálogo (ej. motivo). */
export interface ConfirmDialogInput {
  label: string;
  placeholder?: string;
  maxLength?: number;
  /** true: no deja confirmar con el campo vacío. */
  required?: boolean;
  /** Pasa el texto a mayúsculas al escribir. */
  mayusculas?: boolean;
}

export interface ConfirmDialogData {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  icon?: string;
  /**
   * Con `input`, al confirmar el diálogo cierra con `{ valor: string }`
   * (texto sin espacios de los bordes) en vez de `true`. Cancelar: `false`.
   */
  input?: ConfirmDialogInput;
}

/** Resultado al confirmar un diálogo con `input`. */
export interface ConfirmDialogValor {
  valor: string;
}

@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, FormsModule],
  templateUrl: './confirm-dialog.component.html',
  styleUrl: './confirm-dialog.component.scss',
})
export class ConfirmDialogComponent {
  readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(MatDialogRef<ConfirmDialogComponent>);

  readonly valor = signal('');

  onInput(texto: string): void {
    this.valor.set(this.data.input?.mayusculas ? texto.toUpperCase() : texto);
  }

  get puedeConfirmar(): boolean {
    return !this.data.input?.required || this.valor().trim().length > 0;
  }

  confirmar(): void {
    if (!this.puedeConfirmar) return;
    this.dialogRef.close(this.data.input ? ({ valor: this.valor().trim() } as ConfirmDialogValor) : true);
  }
}
