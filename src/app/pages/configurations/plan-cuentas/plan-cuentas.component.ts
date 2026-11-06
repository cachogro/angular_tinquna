// src/app/pages/configurations/plan-cuentas/plan-cuentas.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';

import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';

import {
  CATEGORIAS_PLAN_CUENTAS,
  CategoriaPlanCuentas,
  CategoriaPlanCuentasOpcion,
  DIGITOS_POR_NIVEL_PLAN_CUENTAS,
  GuardarPlanCuentasRequest,
  NIVEL_MAXIMO_PLAN_CUENTAS,
  NIVEL_MINIMO_DETALLE_PLAN_CUENTAS,
  TipoPlanCuentas,
  NOMBRES_NIVEL_PLAN_CUENTAS,
  NaturalezaPlanCuentas,
  PlanCuentas,
  nombreCategoriaPlanCuentas,
} from '../parametricas/models/parametricas.models';
import { ParametricasService } from '../services/parametricas.service';

type ModoPanel = 'ver' | 'nuevo' | 'editar';

/**
 * Plan de cuentas contable (5 niveles) en página propia: árbol a la izquierda
 * y, a la derecha, el detalle de la cuenta seleccionada o el formulario de
 * alta/edición. El código lo genera el back (padre + correlativo).
 */
@Component({
  selector: 'app-plan-cuentas',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatAutocompleteModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    MatCardModule,
    MatDialogModule,
    MatSnackBarModule,
    MatIconModule,
    MatTooltipModule,
  ],
  templateUrl: './plan-cuentas.component.html',
  styleUrl: './plan-cuentas.component.scss',
})
export class PlanCuentasComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly parametricasService = inject(ParametricasService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  readonly nombresNivel = NOMBRES_NIVEL_PLAN_CUENTAS;
  guardando = false;

  // ---------------- Estado ----------------

  readonly modo = signal<ModoPanel>('ver');
  readonly seleccionadaId = signal<number | null>(null);
  /** Padre elegido para el alta. */
  readonly padreId = signal<number | null>(null);

  readonly cuentas = computed(() => this.parametricasService.cuentasPlanAdmin());

  private readonly porId = computed(
    () => new Map(this.cuentas().map((c) => [c.id, c])),
  );

  /** Cantidad de subcuentas directas por cuenta. */
  private readonly hijos = computed(() => {
    const conteo = new Map<number, number>();
    for (const c of this.cuentas()) {
      if (c.idPadre) conteo.set(c.idPadre, (conteo.get(c.idPadre) ?? 0) + 1);
    }
    return conteo;
  });

  readonly seleccionada = computed(() => {
    const id = this.seleccionadaId();
    return id ? (this.porId().get(id) ?? null) : null;
  });

  readonly padre = computed(() => {
    const id = this.padreId();
    return id ? (this.porId().get(id) ?? null) : null;
  });

  readonly cuentaEditando = computed(() =>
    this.modo() === 'editar' ? this.seleccionada() : null,
  );

  /** Ruta de ancestros de la cuenta seleccionada (clase → ... → padre). */
  readonly rutaSeleccionada = computed(() => {
    const ruta: PlanCuentas[] = [];
    const porId = this.porId();
    for (let id = this.seleccionada()?.idPadre ?? null; id; id = porId.get(id)?.idPadre ?? null) {
      const c = porId.get(id);
      if (c) ruta.unshift(c);
    }
    return ruta;
  });

  readonly padreDeSeleccionada = computed(() => this.rutaSeleccionada().at(-1) ?? null);

  readonly totales = computed(() => {
    const cuentas = this.cuentas();
    return {
      total: cuentas.length,
      imputables: cuentas.filter((c) => c.tipo === 'D').length,
      bajas: cuentas.filter((c) => c.activo === false).length,
    };
  });

  get modoEdicion(): boolean {
    return this.modo() === 'editar';
  }

  get cargando(): boolean {
    return this.parametricasService.cargandoCuentasPlanAdmin();
  }

  // ---------------- Formulario ----------------

  form: FormGroup = this.fb.group({
    nombre: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(150)]],
    naturaleza: ['D' as NaturalezaPlanCuentas, Validators.required],
    // Solo en el nivel 4: con subcuentas (R) o imputable sin subcuentas (D).
    tipo: ['R' as TipoPlanCuentas],
    // Cómo cuenta en la ganancia estimada del dashboard.
    categoria: ['GASTO_OPERATIVO' as CategoriaPlanCuentas],
  });

  /** Texto del buscador de la cuenta padre (autocomplete). */
  readonly textoPadre = signal('');
  /** Texto del padre elegido; si el campo lo conserva, la lista no se filtra. */
  private readonly textoPadreElegido = signal('');

  /** Cuentas de resumen activas que pueden recibir subcuentas. */
  readonly padresDisponibles = computed(() => {
    // Con el padre ya elegido en el campo se muestran todos, para poder cambiarlo.
    const texto =
      this.textoPadre() === this.textoPadreElegido()
        ? ''
        : this.textoPadre().trim().toLowerCase();
    return this.cuentas()
      .filter((c) => c.tipo === 'R' && c.activo !== false)
      .filter(
        (c) =>
          !texto ||
          c.codigo.startsWith(texto) ||
          this.textoCuenta(c).toLowerCase().includes(texto),
      );
  });

  /** Nivel de la cuenta que se crea o edita. */
  get nivelFormulario(): number | null {
    const editando = this.cuentaEditando();
    if (editando) return editando.nivel;
    const padre = this.padre();
    return padre ? padre.nivel + 1 : null;
  }

  /** En el nivel 4 se elige si la cuenta se abre en subcuentas o es imputable. */
  get eligeTipo(): boolean {
    return this.nivelFormulario === NIVEL_MINIMO_DETALLE_PLAN_CUENTAS;
  }

  get esImputable(): boolean {
    if (this.nivelFormulario === NIVEL_MAXIMO_PLAN_CUENTAS) return true;
    return this.eligeTipo && this.form.get('tipo')?.value === 'D';
  }

  /** Vista previa del código que generará el back (padre + siguiente correlativo). */
  get codigoPrevisto(): string | null {
    const editando = this.cuentaEditando();
    if (editando) return editando.codigo;
    const padre = this.padre();
    if (!padre) return null;
    const digitos = DIGITOS_POR_NIVEL_PLAN_CUENTAS[padre.nivel + 1];
    const ultimo = this.cuentas()
      .filter((c) => c.idPadre === padre.id)
      .reduce((max, c) => Math.max(max, Number(c.codigo.slice(padre.codigo.length))), 0);
    return padre.codigo + String(ultimo + 1).padStart(digitos, '0');
  }

  readonly categoriasDisponibles: ReadonlyArray<CategoriaPlanCuentasOpcion> = CATEGORIAS_PLAN_CUENTAS;

  get efectoCategoria(): string {
    const categoria = this.form.get('categoria')?.value;
    return CATEGORIAS_PLAN_CUENTAS.find((c) => c.valor === categoria)?.efecto ?? '';
  }

  nombreCategoria(categoria: string | null): string {
    return categoria ? nombreCategoriaPlanCuentas(categoria) : '';
  }

  // ---------------- Árbol ----------------

  readonly filtroTexto = signal('');
  readonly filtroClase = signal<string>('');
  readonly mostrarInactivas = signal(true);
  /** Cuentas de resumen contraídas elegidas por el usuario; null = por defecto. */
  private readonly contraidasElegidas = signal<Set<number> | null>(null);

  /** Por defecto se ven clases, grupos y subgrupos (niveles 3 y 4 contraídos). */
  readonly contraidas = computed(
    () =>
      this.contraidasElegidas() ??
      new Set(this.cuentas().filter((c) => c.nivel >= 3 && c.tipo === 'R').map((c) => c.id)),
  );

  readonly clases = computed(() => this.cuentas().filter((c) => c.nivel === 1));

  /** Filas visibles: con búsqueda, las coincidencias y sus ancestros; sin ella, según lo expandido. */
  readonly filas = computed<PlanCuentas[]>(() => {
    const texto = this.filtroTexto().trim().toLowerCase();
    const clase = this.filtroClase();
    const inactivas = this.mostrarInactivas();
    const contraidas = this.contraidas();
    const porId = this.porId();

    const base = this.cuentas().filter(
      (c) => (!clase || c.codigo.startsWith(clase)) && (inactivas || c.activo !== false),
    );

    if (texto) {
      const visibles = new Set<number>();
      for (const c of base) {
        if (!c.codigo.startsWith(texto) && !c.nombre.toLowerCase().includes(texto)) continue;
        for (let a: PlanCuentas | undefined = c; a; a = a.idPadre ? porId.get(a.idPadre) : undefined) {
          visibles.add(a.id);
        }
      }
      return base.filter((c) => visibles.has(c.id));
    }

    return base.filter((c) => {
      for (let id = c.idPadre; id; id = porId.get(id)?.idPadre ?? null) {
        if (contraidas.has(id)) return false;
      }
      return true;
    });
  });

  ngOnInit(): void {
    this.parametricasService.cargarCuentasPlanAdmin();
  }

  cantidadHijos(cuenta: PlanCuentas): number {
    return this.hijos().get(cuenta.id) ?? 0;
  }

  estaContraida(cuenta: PlanCuentas): boolean {
    return this.contraidas().has(cuenta.id);
  }

  alternar(cuenta: PlanCuentas, evento?: Event): void {
    evento?.stopPropagation();
    const siguiente = new Set(this.contraidas());
    if (siguiente.has(cuenta.id)) siguiente.delete(cuenta.id);
    else siguiente.add(cuenta.id);
    this.contraidasElegidas.set(siguiente);
  }

  /** Abre toda la rama hasta la cuenta para que se vea en el árbol. */
  private expandirHasta(cuenta: PlanCuentas): void {
    const siguiente = new Set(this.contraidas());
    for (let id = cuenta.idPadre; id; id = this.porId().get(id)?.idPadre ?? null) {
      siguiente.delete(id);
    }
    siguiente.delete(cuenta.id);
    this.contraidasElegidas.set(siguiente);
  }

  expandirTodo(): void {
    this.contraidasElegidas.set(new Set());
  }

  contraerTodo(): void {
    this.contraidasElegidas.set(
      new Set(this.cuentas().filter((c) => c.tipo === 'R').map((c) => c.id)),
    );
  }

  textoCuenta = (c: PlanCuentas | string | null): string =>
    !c ? '' : typeof c === 'string' ? c : `${c.codigo} ${c.nombre}`;

  // ---------------- Panel: acciones ----------------

  seleccionar(cuenta: PlanCuentas): void {
    if (this.modo() !== 'ver' && this.form.dirty) {
      this.snackBar.open('Guarde o cancele el formulario antes de cambiar de cuenta.', 'Cerrar', {
        duration: 3000,
      });
      return;
    }
    this.modo.set('ver');
    this.seleccionadaId.set(cuenta.id);
    this.mostrarPanelEnCelular();
  }

  /** En pantallas chicas el panel queda arriba del árbol: se lleva la vista
   *  hasta él para que se vea el detalle de la cuenta tocada. */
  private mostrarPanelEnCelular(): void {
    if (typeof window === 'undefined' || window.innerWidth > 1100) return;
    setTimeout(() =>
      document.querySelector('.pc-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  }

  /** Alta de una subcuenta de `padre` (o con el padre vacío para elegirlo). */
  nuevaSubcuenta(padre: PlanCuentas | null): void {
    this.modo.set('nuevo');
    this.padreId.set(padre?.id ?? null);
    this.textoPadre.set(this.textoCuenta(padre));
    this.textoPadreElegido.set(this.textoCuenta(padre));

    // Valores por defecto como los aplica el back: de una hermana o según la clase.
    const hermana = padre
      ? this.cuentas().find((c) => c.idPadre === padre.id && c.tipo === 'D')
      : undefined;
    this.form.reset({
      nombre: '',
      naturaleza: padre?.naturaleza ?? 'D',
      tipo: 'R',
      categoria:
        hermana?.categoria ?? (padre?.codigo[0] === '4' ? 'OTRO_INGRESO' : 'GASTO_OPERATIVO'),
    });

    if (padre) this.expandirHasta(padre);
    this.mostrarPanelEnCelular();
  }

  editar(cuenta: PlanCuentas): void {
    this.seleccionadaId.set(cuenta.id);
    this.modo.set('editar');
    this.form.reset({
      nombre: cuenta.nombre,
      naturaleza: cuenta.naturaleza,
      tipo: cuenta.tipo,
      categoria: cuenta.categoria ?? 'GASTO_OPERATIVO',
    });
  }

  cancelar(): void {
    this.modo.set('ver');
    this.padreId.set(null);
    this.textoPadre.set('');
    this.textoPadreElegido.set('');
    this.form.reset({ nombre: '', naturaleza: 'D', tipo: 'R', categoria: 'GASTO_OPERATIVO' });
  }

  guardar(): void {
    const padre = this.padre();
    const editando = this.cuentaEditando();
    if (!editando && !padre) {
      this.snackBar.open('Elija la cuenta padre.', 'Cerrar', { duration: 3000 });
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const nombre = String(this.form.getRawValue().nombre).trim();
    const destino = editando
      ? `${editando.codigo} "${nombre}"`
      : `"${nombre}" con el código ${this.codigoPrevisto} dentro de ${padre!.codigo} ${padre!.nombre}`;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: editando ? 'Actualizar cuenta' : 'Crear cuenta',
          message: editando ? `¿Confirmas actualizar ${destino}?` : `¿Confirmas crear ${destino}?`,
          confirmLabel: editando ? 'Actualizar' : 'Crear',
          cancelLabel: 'Cancelar',
          tone: 'default',
          icon: editando ? 'edit' : 'add_circle_outline',
        },
      })
      .afterClosed()
      .subscribe((confirmado: boolean) => {
        if (confirmado) this.persistir(nombre);
      });
  }

  private persistir(nombre: string): void {
    this.guardando = true;
    const { naturaleza, tipo, categoria } = this.form.getRawValue();
    const editando = this.cuentaEditando();
    const padre = this.padre();

    // Un solo POST: con id actualiza, sin id crea dentro del padre.
    const data: GuardarPlanCuentasRequest = editando
      ? { id: editando.id, nombre, naturaleza }
      : { idPadre: padre!.id, nombre, naturaleza };
    if (this.eligeTipo) data.tipo = tipo;
    if (this.esImputable) data.categoria = categoria;

    this.parametricasService.guardarPlanCuentas(data).subscribe({
      next: (cuenta) => {
        this.snackBar.open(
          editando
            ? `Cuenta ${cuenta.codigo} actualizada correctamente`
            : `Cuenta ${cuenta.codigo} creada correctamente`,
          'Cerrar',
          { duration: 3000 },
        );
        this.guardando = false;
        if (editando) {
          this.modo.set('ver');
          this.form.markAsPristine();
        } else {
          // Se queda en el mismo padre para cargar varias seguidas.
          this.seleccionadaId.set(cuenta.id);
          this.nuevaSubcuenta(padre);
        }
      },
      error: (err) => {
        this.snackBar.open(this.mensajeError(err, 'Ocurrió un error al guardar'), 'Cerrar', {
          duration: 5000,
        });
        this.guardando = false;
      },
    });
  }

  cambiarEstado(cuenta: PlanCuentas): void {
    const activo = cuenta.activo !== false;
    const rama = cuenta.tipo === 'R' ? ' y todas sus subcuentas' : '';
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: activo ? 'Dar de baja' : 'Reactivar',
          message: `¿Confirmas ${activo ? 'dar de baja' : 'reactivar'} ${cuenta.codigo} "${cuenta.nombre}"${rama}?`,
          confirmLabel: activo ? 'Dar de baja' : 'Reactivar',
          cancelLabel: 'Cancelar',
          tone: 'default',
          icon: activo ? 'toggle_off' : 'toggle_on',
        },
      })
      .afterClosed()
      .subscribe((confirmado: boolean) => {
        if (!confirmado) return;
        this.parametricasService.cambiarEstadoPlanCuentas(cuenta.id, !activo).subscribe({
          next: (r) =>
            this.snackBar.open(
              `${activo ? 'Dada(s) de baja' : 'Reactivada(s)'}: ${r.cuentasAfectadas} cuenta(s)`,
              'Cerrar',
              { duration: 3000 },
            ),
          error: (err) =>
            this.snackBar.open(
              this.mensajeError(err, 'Ocurrió un error al cambiar el estado'),
              'Cerrar',
              { duration: 4000 },
            ),
        });
      });
  }

  /** Los 409 (nombre repetido) traen el mensaje listo; los de validación vienen como arreglo. */
  private mensajeError(err: any, porDefecto: string): string {
    const msg = err?.error?.message;
    return (Array.isArray(msg) ? msg.join(', ') : msg) ?? porDefecto;
  }
}
