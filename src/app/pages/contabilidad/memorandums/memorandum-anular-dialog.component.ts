// src/app/pages/contabilidad/memorandums/memorandum-anular-dialog.component.ts
// Pide el motivo y anula el memorándum. El CITE no se reutiliza.
import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { sinSoloEspacios } from '../../../shared/utils/texto.util';
import { MayusculasDirective } from '../../../shared/directives/mayusculas.directive';
import { MemorandumResumen } from '../models/memorandum.models';
import { MemorandumService } from '../services/memorandum.service';

@Component({
  selector: 'app-memorandum-anular-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatProgressSpinnerModule,
    MayusculasDirective,
  ],
  template: `
    <h2 mat-dialog-title>Anular memorándum {{ memo.cite }}</h2>
    <mat-dialog-content>
      <p class="ma-texto">
        Deja de contar para el N° de llamada de la persona y su PDF sale con el sello ANULADO.
        El número no se vuelve a usar.
      </p>
      <mat-form-field appearance="outline" class="ma-campo">
        <mat-label>Motivo de la anulación</mat-label>
        <input matInput appMayusculas [formControl]="motivo" maxlength="255" />
        @if (motivo.invalid && motivo.touched) {
        <mat-error>Obligatorio</mat-error>
        }
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button (click)="dialogRef.close()" [disabled]="guardando()">Cancelar</button>
      <button mat-flat-button color="warn" (click)="anular()" [disabled]="guardando()">
        @if (guardando()) { <mat-spinner diameter="18"></mat-spinner> } @else { Anular }
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `.ma-texto { font-size: 13px; margin: 0 0 12px; max-width: 460px; }
     .ma-campo { width: 100%; }`,
  ],
})
export class MemorandumAnularDialogComponent {
  readonly dialogRef = inject(MatDialogRef<MemorandumAnularDialogComponent>);
  readonly memo = inject<MemorandumResumen>(MAT_DIALOG_DATA);
  private readonly memorandumService = inject(MemorandumService);
  private readonly snackBar = inject(MatSnackBar);

  readonly guardando = signal(false);
  readonly motivo = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, sinSoloEspacios, Validators.maxLength(255)],
  });

  anular(): void {
    if (this.motivo.invalid) {
      this.motivo.markAsTouched();
      return;
    }
    this.guardando.set(true);
    this.memorandumService.anular(this.memo.id, this.motivo.value.trim()).subscribe({
      next: (r) => {
        this.guardando.set(false);
        this.snackBar.open(`Memorándum ${this.memo.cite} anulado`, 'Cerrar', { duration: 3000 });
        this.dialogRef.close(r);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err?.error?.message ?? 'No se pudo anular el memorándum', 'Cerrar', { duration: 5000 });
      },
    });
  }
}
