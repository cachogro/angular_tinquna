// src/app/pages/ui-components/lotes/lote-form/lote-form.component.ts
// Armar o editar un lote, igual que un promedio: 1) codificación del lote
// (MC, TM, C, RV), 2) mineral de los promedios (AC, ICC...), 3) marcar los
// promedios. Se suman en vivo sacos, peso, humedad, ley e invertido.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';
import { fechaBoliviaAInputDate } from 'src/app/shared/utils/fecha-bolivia.util';
import { formatFechaIso, fechaFmt } from 'src/app/pages/contabilidad/components/personal-interno.util';
import { fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { CodificacionCatalogo } from '../../models/registro-mineral.models';
import { CodificacionLote, PromedioMineral } from '../../models/promedio-mineral.models';
import { LoteMineral, leyesDePromedios } from '../../models/lote-mineral.models';
import { LoteMineralService } from '../../services/lote-mineral.service';
import { PromedioMineralService } from '../../services/promedio-mineral.service';
import { RegistroMineralService } from '../../services/registro-mineral.service';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';

const CLAVE_CODIFICACION_LOTE = 'venta_lote_codificacion';

@Component({
  selector: 'app-lote-form',
  standalone: true,
  imports: [
    MayusculasDirective,
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatTooltipModule,
    FechaInputDirective,
  ],
  templateUrl: './lote-form.component.html',
  styleUrl: './lote-form.component.scss',
})
export class LoteFormComponent implements OnInit {
  private readonly loteService = inject(LoteMineralService);
  private readonly promedioService = inject(PromedioMineralService);
  private readonly registroService = inject(RegistroMineralService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly idLote = this.route.snapshot.paramMap.get('id');
  readonly editando = !!this.idLote;
  readonly lote = signal<LoteMineral | null>(null);
  readonly cargando = signal(true);
  readonly guardando = signal(false);

  readonly codificacionesLote = signal<CodificacionLote[]>([]);
  /** Codificaciones de mineral (AC, ICC...) para filtrar los promedios. */
  readonly codificaciones = signal<CodificacionCatalogo[]>([]);
  /** Promedios libres (al editar, también los de este lote). */
  readonly promedios = signal<PromedioMineral[]>([]);
  readonly codigoPreview = signal<string | null>(null);

  readonly codificacionLoteControl = new FormControl<string | null>(null, [Validators.required]);
  readonly mineralControl = new FormControl<string | null>(null);
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly fechaControl = new FormControl<Date | null>(fechaPropuesta(), [Validators.required]);
  readonly descripcionControl = new FormControl('', { nonNullable: true });

  /** ids elegidos (en orden de selección). */
  readonly seleccion = signal<string[]>([]);
  readonly mineral = signal<string | null>(null);
  readonly busqueda = signal('');

  readonly disponibles = computed(() => {
    const cod = this.mineral();
    const b = this.busqueda().trim().toUpperCase();
    return this.promedios().filter(
      (p) =>
        (!cod || p.idCodificacion === cod) &&
        (!b || p.codigo.toUpperCase().includes(b) || (p.descripcion ?? '').toUpperCase().includes(b)),
    );
  });
  readonly seleccionados = computed(() => {
    const porId = new Map(this.promedios().map((p) => [p.id, p]));
    return this.seleccion().map((id) => porId.get(id)).filter((p): p is PromedioMineral => !!p);
  });
  readonly totalSacos = computed(() =>
    this.seleccionados().reduce((s, p) => s + Number(p.numeroSacosTotal ?? 0), 0),
  );
  readonly totalPeso = computed(() =>
    this.seleccionados().reduce((s, p) => s + Number(p.pesoTotalKilogramos ?? 0), 0),
  );
  readonly totalInvertido = computed(
    () =>
      Math.round(
        this.seleccionados().reduce((s, p) => s + Number(p.totalEfectivoInvertido ?? 0), 0) * 100,
      ) / 100,
  );
  /** Humedad ponderada por peso (mismo cálculo que el back). */
  readonly humedad = computed(() => {
    let hp = 0;
    let ph = 0;
    for (const p of this.seleccionados()) {
      const peso = Number(p.pesoTotalKilogramos ?? 0);
      if (p.humedadPromedioPorcentaje != null && peso > 0) {
        hp += Number(p.humedadPromedioPorcentaje) * peso;
        ph += peso;
      }
    }
    return ph > 0 ? hp / ph : null;
  });
  readonly leyes = computed(() => leyesDePromedios(this.seleccionados()));
  readonly codificacionMineral = computed(
    () => this.codificaciones().find((c) => c.id === this.mineral()) ?? null,
  );

  ngOnInit(): void {
    this.codificacionLoteControl.valueChanges.subscribe((id) => this.cargarPreview(id));
    this.mineralControl.valueChanges.subscribe((id) => this.cambiarMineral(id));
    this.searchControl.valueChanges.subscribe((t) => this.busqueda.set(t));

    forkJoin({
      codLote: this.promedioService.codificacionesLote(),
      cods: this.registroService.getAllCodificaciones(),
      promedios: this.loteService.promediosDisponibles(this.idLote),
      lote: this.idLote ? this.loteService.obtener(this.idLote) : of(null),
    }).subscribe({
      next: ({ codLote, cods, promedios, lote }) => {
        this.codificacionesLote.set(codLote ?? []);
        this.codificaciones.set((cods ?? []).filter((c) => c.activo !== false));
        this.promedios.set(promedios ?? []);
        if (lote) this.precargar(lote);
        else {
          const recordada = this.leerRecordada();
          if (recordada && codLote?.some((c) => c.id === recordada)) {
            this.codificacionLoteControl.setValue(recordada);
          }
        }
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.snackBar.open(err?.error?.message ?? 'No se pudo cargar el lote', 'Cerrar', { duration: 4000 });
      },
    });
  }

  private precargar(l: LoteMineral): void {
    this.lote.set(l);
    if (!l.editable) {
      this.snackBar.open(
        `El lote ${l.codigo} ya está vendido o tiene pagos: no se puede modificar.`,
        'Cerrar',
        { duration: 6000 },
      );
      this.volver();
      return;
    }
    this.codificacionLoteControl.setValue(l.idCodificacionLote, { emitEvent: false });
    this.codificacionLoteControl.disable({ emitEvent: false });
    this.fechaControl.setValue(fechaBoliviaAInputDate(l.fecha));
    this.descripcionControl.setValue(l.descripcion ?? '');
    const ids = (l.promedios ?? []).map((p) => p.id);
    this.seleccion.set(ids);
    const cod = (l.promedios ?? []).find((p) => p.idCodificacion)?.idCodificacion ?? null;
    this.mineral.set(cod);
    this.mineralControl.setValue(cod, { emitEvent: false });
  }

  private cargarPreview(id: string | null): void {
    this.codigoPreview.set(null);
    if (!id || this.editando) return;
    this.loteService.siguienteCodigo(id).subscribe({ next: (r) => this.codigoPreview.set(r.codigo) });
  }

  /** Un lote no mezcla minerales: al cambiar, se quitan los elegidos de otro. */
  private cambiarMineral(id: string | null): void {
    const otros = this.seleccionados().filter((p) => p.idCodificacion && p.idCodificacion !== id);
    if (otros.length) {
      this.seleccion.update((s) => s.filter((x) => !otros.some((o) => o.id === x)));
      this.snackBar.open(
        'Se quitaron los promedios de otro mineral: un lote junta promedios de una sola codificación.',
        'Cerrar',
        { duration: 5000 },
      );
    }
    this.mineral.set(id);
  }

  estaSeleccionado(p: PromedioMineral): boolean {
    return this.seleccion().includes(p.id);
  }

  toggle(p: PromedioMineral): void {
    this.seleccion.update((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]));
  }

  quitar(p: PromedioMineral): void {
    this.seleccion.update((s) => s.filter((x) => x !== p.id));
  }

  todosMarcados(): boolean {
    const d = this.disponibles();
    return d.length > 0 && d.every((p) => this.estaSeleccionado(p));
  }

  algunoMarcado(): boolean {
    return !this.todosMarcados() && this.disponibles().some((p) => this.estaSeleccionado(p));
  }

  toggleTodos(): void {
    const marcar = !this.todosMarcados();
    const ids = this.disponibles().map((p) => p.id);
    this.seleccion.update((s) =>
      marcar ? [...s, ...ids.filter((id) => !s.includes(id))] : s.filter((x) => !ids.includes(x)),
    );
  }

  private leerRecordada(): string | null {
    try {
      return localStorage.getItem(CLAVE_CODIFICACION_LOTE);
    } catch {
      return null;
    }
  }

  guardar(): void {
    if (this.guardando()) return;
    if (!this.editando && this.codificacionLoteControl.invalid) {
      this.codificacionLoteControl.markAsTouched();
      this.snackBar.open('Elige la codificación del lote.', 'Cerrar', { duration: 4000 });
      return;
    }
    if (!this.seleccion().length) {
      this.snackBar.open('Marca al menos un promedio.', 'Cerrar', { duration: 4000 });
      return;
    }
    const body = {
      idsPromedioMineral: this.seleccion(),
      fecha: this.fechaControl.value ? formatFechaIso(this.fechaControl.value) : undefined,
      descripcion: this.descripcionControl.value.trim() || undefined,
    };
    this.guardando.set(true);
    const req = this.idLote
      ? this.loteService.actualizar(this.idLote, body)
      : this.loteService.crear({ ...body, idCodificacionLote: this.codificacionLoteControl.value! });
    req.subscribe({
      next: (l) => {
        this.guardando.set(false);
        try {
          localStorage.setItem(CLAVE_CODIFICACION_LOTE, l.idCodificacionLote);
        } catch {
          /* sin almacenamiento */
        }
        this.snackBar.open(`Lote ${l.codigo} ${this.editando ? 'actualizado' : 'creado'}`, 'Cerrar', {
          duration: 3500,
        });
        this.volver();
      },
      error: (err) => {
        this.guardando.set(false);
        const msg = err?.error?.message;
        this.snackBar.open((Array.isArray(msg) ? msg.join(', ') : msg) ?? 'No se pudo guardar el lote', 'Cerrar', {
          duration: 6000,
        });
      },
    });
  }

  volver(): void {
    this.router.navigate(['/ui-components/lotes']);
  }

  readonly fechaFmt = fechaFmt;
}
