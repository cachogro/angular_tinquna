import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import {
  MatAutocompleteModule,
  MatAutocompleteSelectedEvent,
} from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';

import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import {
  Cotizacion,
  FiltrosCotizacion,
  Mineral,
  fechaMinimaPrecios,
} from '../models/parametricas.models';
import { ParametricasService } from '../../services/parametricas.service';
import { ParametricaDialogShellComponent } from '../shared/parametrica-dialog-shell.component';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { RangoFechasComponent } from '../../../../shared/components/rango-fechas/rango-fechas.component';
import {
  estaVigente,
  fechaBoliviaAInputDate,
  formatearFechaBolivia,
} from 'src/app/shared/utils/fecha-bolivia.util';

import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
interface OpcionOrden {
  value: string;
  label: string;
}

export interface CotizacionDialogData {
  cotizacion?: Cotizacion;
  /** Al abrir en modo "nueva" (sin `cotizacion`), preselecciona este mineral.
   *  Útil cuando el modal se abre desde valorización porque un mineral no
   *  tiene cotización vigente. */
  idMineralPreseleccionado?: number;
}

@Component({
  selector: 'app-cotizacion-form-dialog',
  standalone: true,
  imports: [
    MontoInputDirective,
    FechaInputDirective,
    RangoFechasComponent,
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatDialogModule,
    MatSnackBarModule,
    MatTableModule,
    MatIconModule,
    MatSelectModule,
    MatTooltipModule,
    MatCardModule,
    MatPaginatorModule,
    MatCheckboxModule,
    ParametricaDialogShellComponent,
  ],
  templateUrl: './cotizacion-form-dialog.component.html',
  styleUrl: './cotizacion-form-dialog.component.scss',
})
export class CotizacionFormDialogComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly parametricasService = inject(ParametricasService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly dialogRef = inject(
    MatDialogRef<CotizacionFormDialogComponent>,
  );
  private readonly data =
    inject<CotizacionDialogData>(MAT_DIALOG_DATA, { optional: true }) ?? {};

  minerales: Mineral[] = [];
  mineralesFiltrados: Mineral[] = [];
  /** Control aparte del `form`: guarda lo que se ve en el input (texto
   *  mientras se busca, o el Mineral una vez seleccionado). El id real
   *  seleccionado sigue viviendo en `form.get('idMineral')`. */
  readonly mineralCtrl = new FormControl<Mineral | string | null>('');
  guardando = false;
  columnas = [
    'id',
    'mineral',
    'cotizacion',
    'vigenciaInicial',
    'vigenciaFinal',
    'estado',
    'acciones',
  ];

  // ---------- Búsqueda y paginación ----------
  searchControl = new FormControl('');
  soloVigentes = false;
  pageIndex = 0; // 0-based, como espera mat-paginator
  pageSize = 10;
  private readonly busquedaChange$ = new Subject<void>();

  readonly opcionesOrden: OpcionOrden[] = [
    { value: 'id', label: 'ID' },
    { value: 'mineral', label: 'Mineral' },
    { value: 'fechaVigenciaInicial', label: 'Vigencia desde' },
    { value: 'fechaVigenciaFinal', label: 'Vigencia hasta' },
  ];
  readonly orderByControl = new FormControl<string>('id');
  readonly orderDirectionControl = new FormControl<'ASC' | 'DESC'>('DESC');

  // Estado propio del componente: permite pasar de "nuevo" a "edición"
  // sin depender solo de `data`.
  cotizacionEditando: Cotizacion | null = null;

  get modoEdicion(): boolean {
    return !!this.cotizacionEditando;
  }

  /** Hoy a las 00:00 (hora local): tope del "desde" al crear. Por ahora
   *  (migración) no se controlan vigencias: se admiten fechas pasadas y se
   *  puede editar cualquier cotización. */
  readonly fechaMinima = this.obtenerFechaHoyLocal();

  /** 01/10/2026: no se registran cotizaciones anteriores. */
  readonly fechaInicioPrecios = fechaMinimaPrecios();

  /** Al crear, el "desde" del rango es obligatorio y no puede ser posterior a
   *  hoy (hoy = rige desde que se crea; un día anterior = cotización pasada).
   *  Al editar no aplica: el inicio de una cotización no se modifica. */
  private validarDesde = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    if (this.modoEdicion) return null;
    if (!control.value) return { required: true };
    if (control.value < this.fechaInicioPrecios) return { antesDeOctubre: true };
    return control.value > this.fechaMinima ? { desdeFutura: true } : null;
  };

  form: FormGroup = this.fb.group({
    idMineral: [null as number | null, [Validators.required]],
    cotizacionMineralDolares: [
      null as number | null,
      [Validators.required, Validators.min(0), this.validarMaxDecimales(7)],
    ],
    fechaVigenciaFinal: [null as Date | null, [Validators.required]],
    // Solo al crear: inicio del rango "Vigencia (desde – hasta)".
    fechaVigenciaInicial: [null as Date | null, [this.validarDesde]],
  });

  /** Controles tipados para el selector de rango (app-rango-fechas). */
  get desdeCtrl(): FormControl<Date | null> {
    return this.form.get('fechaVigenciaInicial') as FormControl<Date | null>;
  }

  get hastaCtrl(): FormControl<Date | null> {
    return this.form.get('fechaVigenciaFinal') as FormControl<Date | null>;
  }

  /** Mensaje bajo el rango (el componente de rango no muestra mat-error). */
  get errorRango(): string | null {
    const { desdeCtrl: desde, hastaCtrl: hasta } = this;
    if (!desde.touched && !hasta.touched) return null;
    if (desde.hasError('required') || hasta.hasError('required'))
      return 'Indica desde y hasta cuándo rige la cotización';
    if (desde.hasError('matStartDateInvalid') || hasta.hasError('matEndDateInvalid'))
      return 'El "desde" no puede ser posterior al "hasta"';
    if (desde.hasError('desdeFutura'))
      return 'El "desde" no puede ser posterior a hoy';
    if (desde.hasError('antesDeOctubre'))
      return 'La cotización debe ser del 01/10/2026 en adelante';
    return null;
  }

  private obtenerFechaHoyLocal(): Date {
    const hoy = ahoraServidor();
    return new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  }

  /** El back acepta como máximo 5 decimales en cotización */
  private validarMaxDecimales(max: number) {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = control.value;
      if (value === null || value === undefined || value === '') return null;
      const decimales = value.toString().split('.')[1]?.length ?? 0;
      return decimales > max ? { maxDecimales: { max } } : null;
    };
  }

  /** Equivalente en USD por tonelada métrica (como la hoja LME, ej. Zn
   *  3.858 $/t) para los minerales que se cotizan en USD/libra fina: se
   *  puede escribir aquí y la cotización (USD/lb) se calcula sola, para no
   *  confundir unidades (ej. 3,858 en vez de 1,74996). */
  readonly toneladaCtrl = new FormControl<number | null>(null);

  /** Mineral elegido en el formulario. */
  get mineralElegido(): Mineral | undefined {
    const id = this.form.get('idMineral')?.value;
    return this.minerales.find((m) => Number(m.id) === Number(id));
  }

  /** true = se cotiza en USD/libra fina (unidad LF, ej. Zn y Pb). */
  get cotizaPorLibra(): boolean {
    const mineral = this.mineralElegido;
    return (
      (mineral?.unidadCotizacion ?? '').toUpperCase() === 'LF' &&
      Number(mineral?.factorConversion ?? 0) > 0
    );
  }

  /** Libras por tonelada métrica del mineral elegido (factor × 1000). */
  private librasPorTonelada(): number {
    return Number(this.mineralElegido?.factorConversion ?? 0) * 1000;
  }

  private sincronizarTonelada(): void {
    const cotizacion = this.form.get('cotizacionMineralDolares')?.value;
    const libras = this.librasPorTonelada();
    this.toneladaCtrl.setValue(
      this.cotizaPorLibra && cotizacion != null && cotizacion !== ''
        ? Math.round(Number(cotizacion) * libras * 100) / 100
        : null,
      { emitEvent: false },
    );
  }

  ngOnInit(): void {
    this.cargarMinerales();

    this.form
      .get('cotizacionMineralDolares')!
      .valueChanges.subscribe(() => this.sincronizarTonelada());
    this.form
      .get('idMineral')!
      .valueChanges.subscribe(() => this.sincronizarTonelada());
    this.toneladaCtrl.valueChanges.subscribe((valor) => {
      const libras = this.librasPorTonelada();
      if (!this.cotizaPorLibra || valor == null || !(libras > 0)) return;
      this.form.get('cotizacionMineralDolares')!.setValue(
        Math.round((Number(valor) / libras) * 10000000) / 10000000,
        { emitEvent: false },
      );
      this.form.get('cotizacionMineralDolares')!.markAsDirty();
    });

    this.busquedaChange$
      .pipe(debounceTime(400), distinctUntilChanged())
      .subscribe(() => {
        this.pageIndex = 0;
        this.recargarTabla();
      });

    this.searchControl.valueChanges.subscribe(() =>
      this.busquedaChange$.next(),
    );

    this.mineralCtrl.valueChanges.subscribe((valor) => {
      const texto = typeof valor === 'string' ? valor : (valor?.descripcion ?? '');
      this.mineralesFiltrados = this.filtrarMinerales(texto);
    });

    this.orderByControl.valueChanges.subscribe(() => {
      this.pageIndex = 0;
      this.recargarTabla();
    });
    this.orderDirectionControl.valueChanges.subscribe(() => {
      this.pageIndex = 0;
      this.recargarTabla();
    });

    this.recargarTabla();

    if (this.data.cotizacion) {
      this.editar(this.data.cotizacion);
    } else if (this.data.idMineralPreseleccionado) {
      this.form.patchValue({ idMineral: this.data.idMineralPreseleccionado });
    }
  }

  private cargarMinerales(): void {
    this.parametricasService.obtenerMinerales().subscribe({
      next: (data) => {
        this.minerales = data.filter((m) => m.activo !== false);
        this.mineralesFiltrados = this.minerales;
        this.sincronizarMineralCtrl();
        this.sincronizarTonelada();
      },
      error: () =>
        this.snackBar.open('Error al cargar los minerales', 'Cerrar', {
          duration: 3000,
        }),
    });
  }

  /** Refleja en el input de búsqueda el mineral que ya está seleccionado en
   *  `form.get('idMineral')` (al editar, o al preseleccionar). Se llama tras
   *  cargar los minerales por si el id ya estaba seteado antes de tenerlos. */
  private sincronizarMineralCtrl(): void {
    const id = this.form.get('idMineral')?.value;
    if (id == null) return;
    const mineral = this.minerales.find((m) => m.id === id);
    if (mineral) this.mineralCtrl.setValue(mineral, { emitEvent: false });
  }

  private filtrarMinerales(texto: string): Mineral[] {
    const filtro = texto.trim().toLowerCase();
    if (!filtro) return this.minerales;
    return this.minerales.filter(
      (m) =>
        m.descripcion.toLowerCase().includes(filtro) ||
        (m.simbolo ?? '').toLowerCase().includes(filtro),
    );
  }

  mostrarMineral = (mineral: Mineral | string | null): string => {
    if (!mineral) return '';
    if (typeof mineral === 'string') return mineral;
    return `${mineral.descripcion} (${mineral.simbolo ?? ''})`;
  };

  onMineralSeleccionado(event: MatAutocompleteSelectedEvent): void {
    const mineral = event.option.value as Mineral;
    this.form.get('idMineral')!.setValue(mineral.id);
    this.form.get('idMineral')!.markAsTouched();
  }

  /** Si al salir del campo no se llegó a seleccionar un mineral real de la
   *  lista (p. ej. el usuario escribió y no eligió ninguna opción), se
   *  intenta hacer match exacto por descripción; si no hay match, se limpia
   *  el campo para que el validator `required` de idMineral lo marque. */
  onMineralBlur(): void {
    const valor = this.mineralCtrl.value;
    if (valor && typeof valor === 'object') return;

    const texto = (valor ?? '').toString().trim().toLowerCase();
    const coincidencia = this.minerales.find(
      (m) => m.descripcion.toLowerCase() === texto,
    );
    if (coincidencia) {
      this.mineralCtrl.setValue(coincidencia);
      this.form.get('idMineral')!.setValue(coincidencia.id);
    } else {
      this.mineralCtrl.setValue('');
      this.form.get('idMineral')!.setValue(null);
    }
    this.form.get('idMineral')!.markAsTouched();
  }

  /** El buscador de mineral solo admite letras, espacios y acentos */
  soloLetras(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.length > 1) return; // teclas de control: Backspace, Tab, ArrowLeft, etc.
    if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s]$/.test(event.key)) {
      event.preventDefault();
    }
  }


  private recargarTabla(): void {
    this.parametricasService.cargarCotizaciones({
      page: this.pageIndex + 1,
      limit: this.pageSize,
      busqueda: this.searchControl.value?.trim() || undefined,
      vigente: this.soloVigentes || undefined,
      orderBy: (this.orderByControl.value as FiltrosCotizacion['orderBy']) ?? undefined,
      orderDirection: this.orderDirectionControl.value ?? undefined,
    });
  }

  onPageChange(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.recargarTabla();
  }

  onToggleSoloVigentes(): void {
    this.pageIndex = 0;
    this.recargarTabla();
  }

  toggleOrden(): void {
    this.orderDirectionControl.setValue(
      this.orderDirectionControl.value === 'ASC' ? 'DESC' : 'ASC',
    );
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const mineral = this.minerales.find(
      (m) => m.id === this.form.get('idMineral')!.value,
    );
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: this.modoEdicion ? 'Actualizar cotización' : 'Crear cotización',
        message: this.modoEdicion
          ? `¿Confirmas actualizar la cotización de "${mineral?.descripcion ?? ''}"?`
          : `¿Confirmas crear la cotización de "${mineral?.descripcion ?? ''}"?`,
        confirmLabel: this.modoEdicion ? 'Actualizar' : 'Crear',
        cancelLabel: 'Cancelar',
        tone: 'default',
        icon: this.modoEdicion ? 'edit' : 'add_circle_outline',
      },
    });
    dialogRef.afterClosed().subscribe((confirmado: boolean) => {
      if (confirmado) {
        this.persistir();
      }
    });
  }

  private persistir(): void {
    this.guardando = true;
    const {
      idMineral,
      cotizacionMineralDolares,
      fechaVigenciaFinal,
      fechaVigenciaInicial,
    } = this.form.getRawValue();

    const request$ =
      this.modoEdicion && this.cotizacionEditando
        ? this.parametricasService.actualizarCotizacion({
            id: this.cotizacionEditando.id,
            cotizacionMineralDolares,
            fechaVigenciaFinal: this.aIso(fechaVigenciaFinal),
          })
        : this.parametricasService.crearCotizacion({
            idMineral,
            cotizacionMineralDolares,
            fechaVigenciaFinal: this.aIso(fechaVigenciaFinal),
            fechaVigenciaInicial: this.aIso(fechaVigenciaInicial),
          });

    request$.subscribe({
      next: () => {
        this.snackBar.open(
          this.modoEdicion
            ? 'Cotización actualizada correctamente'
            : 'Cotización creada correctamente',
          'Cerrar',
          { duration: 3000 },
        );
        this.guardando = false;
        // No cerramos el modal: la tabla vive adentro, solo limpiamos
        // el formulario para dejarlo listo para un nuevo registro.
        this.limpiar();
      },
      error: (err) => {
        this.snackBar.open(
          err?.error?.message ?? 'Ocurrió un error al guardar',
          'Cerrar',
          { duration: 4000 },
        );
        this.guardando = false;
      },
    });
  }

  /** Pone el formulario en modo edición con los datos de la fila seleccionada.
   *  idMineral no se puede cambiar en edición (regla del back), por eso se
   *  deshabilita el control en vez de solo bloquearlo visualmente. */
  editar(cotizacion: Cotizacion): void {
    this.cotizacionEditando = cotizacion;
    this.form.patchValue({
      idMineral: cotizacion.idMineral,
      cotizacionMineralDolares: cotizacion.cotizacionMineralDolares,
      fechaVigenciaFinal: this.aInputDate(cotizacion.fechaVigenciaFinal),
    });
    this.form.get('idMineral')!.disable();
    // El "desde" deja de exigirse en edición.
    this.desdeCtrl.updateValueAndValidity();
    this.sincronizarMineralCtrl();
  }

  /** Limpia el formulario y sale del modo edición, sin cerrar el modal */
  limpiar(): void {
    this.form.reset({
      idMineral: null,
      cotizacionMineralDolares: null,
      fechaVigenciaFinal: null,
      fechaVigenciaInicial: null,
    });
    this.form.get('idMineral')!.enable();
    this.mineralCtrl.setValue('');
    this.mineralesFiltrados = this.minerales;
    this.cotizacionEditando = null;
    // Vuelve a modo creación: el "desde" se exige otra vez.
    this.desdeCtrl.updateValueAndValidity();
  }

  cancelar(): void {
    this.limpiar();
  }

  /** El back devuelve el fin de vigencia como "2026-09-26T03:59:59.999Z"
   *  (= 25/09 23:59 en Bolivia); el datepicker necesita el día en Bolivia,
   *  si no cada edición correría la vigencia un día. */
  private aInputDate(fecha: string): Date | null {
    return fechaBoliviaAInputDate(fecha);
  }

  /** Date del datepicker → "YYYY-MM-DD", lo que espera el back. */
  private aIso(fecha: Date): string {
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const dd = String(fecha.getDate()).padStart(2, '0');
    return `${fecha.getFullYear()}-${mm}-${dd}`;
  }

  /** "dd/mm/aaaa" del día en Bolivia (el back manda `timestamptz` en UTC). */
  formatearFecha(fecha: string | null | undefined): string {
    return formatearFechaBolivia(fecha);
  }

  /** Vigencia real por fechas, igual que el filtro "vigente" del back.
   *  `activo` es la baja lógica: una cotización vencida sigue con activo=true. */
  esVigente(cotizacion: Cotizacion): boolean {
    return estaVigente(cotizacion);
  }

  get cotizaciones(): Cotizacion[] {
    return this.parametricasService.cotizaciones();
  }

  get totalCotizaciones(): number {
    return this.parametricasService.totalCotizaciones();
  }

  get cargando(): boolean {
    return this.parametricasService.cargandoCotizaciones();
  }
}
