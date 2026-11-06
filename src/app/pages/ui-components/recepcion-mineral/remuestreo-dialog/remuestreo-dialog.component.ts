import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';
import { Laboratorio } from '../../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import { DatosRemuestreo, RegistroMineral } from '../../models/registro-mineral.models';

/**
 * Al pasar una recepción a REMUESTREO: a qué laboratorio se manda la nueva
 * muestra y por qué. Devuelve `DatosRemuestreo` (o undefined si se cancela).
 * Sin laboratorio elegido, el back usa el de la valorización o el de la
 * recepción. El remuestreo lo paga la empresa.
 */
@Component({
  selector: 'app-remuestreo-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatIconModule,
    MayusculasDirective,
  ],
  templateUrl: './remuestreo-dialog.component.html',
})
export class RemuestreoDialogComponent implements OnInit {
  readonly registro = inject<RegistroMineral>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject(
    MatDialogRef<RemuestreoDialogComponent, DatosRemuestreo>,
  );
  private readonly parametricasService = inject(ParametricasService);

  readonly laboratorios = signal<Laboratorio[]>([]);
  readonly idLaboratorio = new FormControl<string | null>(null);
  readonly observacion = new FormControl<string>('');

  ngOnInit(): void {
    this.parametricasService.obtenerLaboratorios().subscribe((lista) =>
      this.laboratorios.set(lista.filter((l) => l.activo !== false)),
    );
  }

  confirmar(): void {
    const observacion = (this.observacion.value ?? '').trim();
    this.dialogRef.close({
      ...(this.idLaboratorio.value ? { idLaboratorio: this.idLaboratorio.value } : {}),
      ...(observacion ? { observacion } : {}),
    });
  }
}
