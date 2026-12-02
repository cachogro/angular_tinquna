// Valorización SIN REGISTRO en el sistema para un promedio (sql 174):
// histórica (código, nombre de referencia, monto pagado) o una valorización
// anterior al sistema ya registrada (sus datos salen del pago). No toca
// kardex, caja ni banco. Peso, sacos, humedad y leyes son opcionales.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { Mineral } from 'src/app/pages/configurations/parametricas/models/parametricas.models';
import { ParametricasService } from 'src/app/pages/configurations/services/parametricas.service';
import {
  AnteriorDisponible,
  LeySinRegistro,
} from '../../models/promedio-mineral.models';
import { PromedioMineralService } from '../../services/promedio-mineral.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';

/** Fila sin registro tal como la maneja el formulario del promedio. */
export interface FilaSinRegistroUI {
  tipo: 'historica' | 'anterior';
  idPagoValorizacion?: string;
  codigoOperacion: string;
  nombreReferencia: string;
  montoPagado: number;
  numeroSacos?: number;
  pesoKilogramos?: number;
  humedadPorcentaje?: number;
  leyes: LeySinRegistro[];
  observaciones?: string;
  /** Solo para mostrar (anterior al sistema). */
  kardex?: string | null;
  fechaValorizacion?: string | null;
}

export interface PromedioSinRegistroDialogData {
  /** Codificación del promedio (ej. AC): el código debe empezar con ella. */
  codificacion?: string | null;
  fila?: FilaSinRegistroUI;
  idPromedio: string | null;
  /** Pagos anteriores ya puestos en el formulario (no se ofrecen). */
  idsPagoUsados: string[];
  /** Códigos ya puestos en el formulario (no se repiten). */
  codigosUsados: string[];
}

// Minerales que se ven primero en la lista.
const COMUNES = ['Sn', 'Zn', 'Pb', 'Ag', 'Au', 'Cu', 'Sb', 'W', 'Bi'];

@Component({
  selector: 'app-promedio-sin-registro-dialog',
  standalone: true,
  imports: [
    MayusculasDirective,
    MontoInputDirective,
    EnteroInputDirective,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './promedio-sin-registro-dialog.component.html',
  styleUrl: './promedio-sin-registro-dialog.component.scss',
})
export class PromedioSinRegistroDialogComponent implements OnInit {
  private readonly ref = inject(
    MatDialogRef<PromedioSinRegistroDialogComponent, FilaSinRegistroUI>,
  );
  readonly data = inject<PromedioSinRegistroDialogData>(MAT_DIALOG_DATA);
  private readonly service = inject(PromedioMineralService);
  private readonly parametricas = inject(ParametricasService);

  readonly editando = !!this.data.fila;
  readonly tipo = new FormControl<'historica' | 'anterior'>(
    this.data.fila?.tipo ?? 'historica',
    { nonNullable: true },
  );
  readonly tipoActual = signal(this.tipo.value);

  readonly minerales = signal<Mineral[]>([]);
  readonly anteriores = signal<AnteriorDisponible[]>([]);
  readonly cargandoAnteriores = signal(false);
  readonly busquedaAnterior = new FormControl('', { nonNullable: true });
  readonly anteriorElegido = signal<AnteriorDisponible | null>(null);
  readonly anterioresOfrecidos = computed(() =>
    this.anteriores().filter(
      (a) =>
        a.idPagoValorizacion === this.data.fila?.idPagoValorizacion ||
        !this.data.idsPagoUsados.includes(a.idPagoValorizacion),
    ),
  );

  readonly form = new FormGroup({
    codigoOperacion: new FormControl('', { nonNullable: true }),
    nombreReferencia: new FormControl('', { nonNullable: true }),
    montoPagado: new FormControl<number | null>(null),
    numeroSacos: new FormControl<number | null>(null, [Validators.min(0)]),
    pesoKilogramos: new FormControl<number | null>(null, [Validators.min(0)]),
    humedadPorcentaje: new FormControl<number | null>(null, [Validators.min(0)]),
    observaciones: new FormControl('', { nonNullable: true }),
    leyes: new FormArray<
      FormGroup<{
        idMineral: FormControl<string | null>;
        ley: FormControl<number | null>;
        unidad: FormControl<string>;
      }>
    >([]),
  });
  readonly error = signal<string | null>(null);

  get leyes() {
    return this.form.controls.leyes;
  }

  ngOnInit(): void {
    this.parametricas.obtenerMinerales().subscribe({
      next: (ms) => {
        const orden = (m: Mineral) => {
          const i = COMUNES.indexOf((m.simbolo ?? '').trim());
          return i < 0 ? 99 : i;
        };
        this.minerales.set(
          [...ms].sort(
            (a, b) =>
              orden(a) - orden(b) || a.descripcion.localeCompare(b.descripcion),
          ),
        );
      },
    });

    this.tipo.valueChanges.subscribe((t) => {
      this.tipoActual.set(t);
      this.error.set(null);
      if (t === 'anterior' && !this.anteriores().length) this.buscarAnteriores();
    });
    this.busquedaAnterior.valueChanges
      .pipe(debounceTime(350), distinctUntilChanged())
      .subscribe(() => this.buscarAnteriores());

    const f = this.data.fila;
    // Nueva: el código ya empieza con la codificación del promedio.
    if (!f && this.data.codificacion) {
      this.form.patchValue({ codigoOperacion: `${this.data.codificacion}-` });
    }
    if (f) {
      this.form.patchValue({
        codigoOperacion: f.codigoOperacion,
        nombreReferencia: f.nombreReferencia,
        montoPagado: f.montoPagado,
        numeroSacos: f.numeroSacos ?? null,
        pesoKilogramos: f.pesoKilogramos ?? null,
        humedadPorcentaje: f.humedadPorcentaje ?? null,
        observaciones: f.observaciones ?? '',
      });
      for (const l of f.leyes) this.agregarLey(l);
      if (f.tipo === 'anterior' && f.idPagoValorizacion) {
        this.anteriorElegido.set({
          idPagoValorizacion: f.idPagoValorizacion,
          codigoOperacion: f.codigoOperacion,
          titular: f.nombreReferencia,
          montoLiquido: f.montoPagado,
          kardex: f.kardex ?? null,
          fechaValorizacion: f.fechaValorizacion ?? null,
        });
        this.buscarAnteriores();
      }
    }
  }

  buscarAnteriores(): void {
    this.cargandoAnteriores.set(true);
    this.service
      .anterioresDisponibles(
        this.busquedaAnterior.value.trim() || undefined,
        this.data.idPromedio,
        this.data.codificacion,
      )
      .subscribe({
        next: (r) => {
          this.anteriores.set(r);
          this.cargandoAnteriores.set(false);
        },
        error: () => {
          this.anteriores.set([]);
          this.cargandoAnteriores.set(false);
        },
      });
  }

  elegirAnterior(a: AnteriorDisponible): void {
    this.anteriorElegido.set(a);
    this.error.set(null);
  }

  agregarLey(l?: LeySinRegistro): void {
    this.leyes.push(
      new FormGroup({
        idMineral: new FormControl<string | null>(l?.idMineral ?? null, [
          Validators.required,
        ]),
        ley: new FormControl<number | null>(l?.ley ?? null, [
          Validators.required,
          Validators.min(0),
        ]),
        unidad: new FormControl(l?.unidad ?? '%', { nonNullable: true }),
      }),
    );
  }

  quitarLey(i: number): void {
    this.leyes.removeAt(i);
  }

  nombreMineral(m: Mineral): string {
    const s = (m.simbolo ?? '').trim();
    return s ? `${s} · ${m.descripcion}` : m.descripcion;
  }

  aceptar(): void {
    this.error.set(null);
    const v = this.form.getRawValue();
    const num = (x: number | null) =>
      x === null || x === undefined || (x as unknown) === '' ? undefined : Number(x);

    let base: Pick<
      FilaSinRegistroUI,
      'tipo' | 'idPagoValorizacion' | 'codigoOperacion' | 'nombreReferencia' | 'montoPagado' | 'kardex' | 'fechaValorizacion'
    >;
    if (this.tipoActual() === 'anterior') {
      const a = this.anteriorElegido();
      if (!a) {
        this.error.set('Elige la valorización anterior.');
        return;
      }
      base = {
        tipo: 'anterior',
        idPagoValorizacion: a.idPagoValorizacion,
        codigoOperacion: a.codigoOperacion,
        nombreReferencia: a.titular,
        montoPagado: a.montoLiquido,
        kardex: a.kardex,
        fechaValorizacion: a.fechaValorizacion,
      };
    } else {
      const codigo = v.codigoOperacion.trim().toUpperCase();
      const monto = num(v.montoPagado);
      const cod = this.data.codificacion?.toUpperCase();
      if (!codigo || (cod && codigo === `${cod}-`)) {
        this.error.set(`Escribe el código del lote (ej. ${cod ?? 'ICC'}-1850).`);
        return;
      }
      if (cod && codigo.split('-')[0] !== cod) {
        this.error.set(`Este promedio es ${cod}: el código debe empezar con ${cod}- (ej. ${cod}-1850).`);
        return;
      }
      if (monto === undefined || monto < 0) {
        this.error.set('Escribe el monto pagado.');
        return;
      }
      base = {
        tipo: 'historica',
        codigoOperacion: codigo,
        nombreReferencia: v.nombreReferencia.trim().toUpperCase(),
        montoPagado: monto,
      };
    }

    if (
      this.data.codigosUsados.includes(base.codigoOperacion) &&
      base.codigoOperacion !== this.data.fila?.codigoOperacion
    ) {
      this.error.set(`El código ${base.codigoOperacion} ya está en el promedio.`);
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Revisa las leyes: cada una necesita mineral y ley.');
      return;
    }

    const peso = num(v.pesoKilogramos);
    const leyes: LeySinRegistro[] = v.leyes.map((l) => {
      const m = this.minerales().find((x) => String(x.id) === l.idMineral);
      return {
        idMineral: String(l.idMineral),
        mineral: m ? (m.simbolo?.trim() || m.descripcion) : null,
        ley: Number(l.ley),
        unidad: l.unidad,
      };
    });
    if (new Set(leyes.map((l) => l.idMineral)).size !== leyes.length) {
      this.error.set('Hay un mineral repetido en las leyes.');
      return;
    }
    if (leyes.length && !(peso && peso > 0)) {
      this.error.set('Para promediar las leyes hace falta el peso (kg).');
      return;
    }

    this.ref.close({
      ...base,
      numeroSacos: num(v.numeroSacos),
      pesoKilogramos: peso,
      humedadPorcentaje: num(v.humedadPorcentaje),
      leyes,
      observaciones: v.observaciones.trim() || undefined,
    });
  }

  cancelar(): void {
    this.ref.close();
  }
}
