// src/app/pages/contabilidad/components/concepto-autocomplete/concepto-autocomplete.component.ts
// Panel de sugerencias para los campos "Concepto" / "Detalle": a medida que se
// escribe muestra los conceptos ya usados en contabilidad que se parecen.
// El campo sigue siendo texto libre. Uso, dentro del mat-form-field:
//
//   <input matInput formControlName="concepto"
//     [matAutocomplete]="sugConcepto.panel" #trgConcepto="matAutocompleteTrigger"
//     (focus)="trgConcepto.openPanel()" />
//   <app-concepto-autocomplete #sugConcepto [control]="f.concepto" />
import {
  Component,
  DestroyRef,
  Input,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import {
  MatAutocomplete,
  MatAutocompleteModule,
} from '@angular/material/autocomplete';
import { debounceTime, distinctUntilChanged, map, startWith, switchMap } from 'rxjs';
import { ConceptoSugerenciaService } from '../../services/concepto-sugerencia.service';

@Component({
  selector: 'app-concepto-autocomplete',
  standalone: true,
  imports: [MatAutocompleteModule],
  template: `
    <mat-autocomplete #panel="matAutocomplete">
      @for (s of sugerencias(); track s) {
      <mat-option [value]="s">{{ s }}</mat-option>
      }
    </mat-autocomplete>
  `,
  styles: [':host { display: none; }'],
})
export class ConceptoAutocompleteComponent implements OnInit {
  /** Control del concepto/detalle del formulario dueño. */
  @Input({ required: true }) control!: AbstractControl<string | null>;
  /** Cuántas sugerencias mostrar. */
  @Input() limite = 30;

  @ViewChild('panel', { static: true }) panel!: MatAutocomplete;

  private readonly servicio = inject(ConceptoSugerenciaService);
  private readonly destroyRef = inject(DestroyRef);
  readonly sugerencias = signal<string[]>([]);

  ngOnInit(): void {
    this.control.valueChanges
      .pipe(
        startWith(this.control.value),
        map((v) => (typeof v === 'string' ? v.trim().toUpperCase() : '')),
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) => this.servicio.sugerir(q, this.limite).pipe(map((lista) => ({ q, lista })))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ q, lista }) =>
        // Si lo escrito ya es exactamente la única sugerencia, no hace falta el panel.
        this.sugerencias.set(lista.length === 1 && lista[0] === q ? [] : lista),
      );
  }
}
