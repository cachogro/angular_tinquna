// src/app/pages/contabilidad/fondo-rendir/fondo-rendir-comprobante-barra/fondo-rendir-comprobante-barra.component.ts
// Barra para cargar los comprobantes de un fondo a rendir uno tras otro, como
// la hoja física: fecha, concepto, N° de comprobante y monto (Enter guarda).
// Opcional: cargar la línea a un kardex (ej. anticipo de sueldo que el
// destinatario le dio a otro con la plata del fondo → DEBE en ese kardex, sin
// recibo ni caja) y la cuenta contable. Al guardar queda lista para la
// siguiente línea con la misma fecha. Editar una línea la trae a la barra.
import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  FormGroupDirective,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, forkJoin, of } from 'rxjs';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { unirComprobante } from 'src/app/shared/utils/comprobante.util';
import { fechaPropuesta, fechaTrabajoIso } from 'src/app/services/hora-servidor.service';
import { PlanCuentas } from '../../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import { PlanCuentasFieldComponent } from '../../components/plan-cuentas-field/plan-cuentas-field.component';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';
import { Kardex } from '../../models/kardex.models';
import { KardexService } from '../../services/kardex.service';
import { titularDeKardex } from '../../utils/kardex-sugerido.util';
import {
  DetalleFondoRendir,
  FondoRendirCuentas,
  GuardarDetalleFondoRendirRequest,
} from '../../models/fondo-rendir.models';
import { FondoRendirService } from '../../services/fondo-rendir.service';

/** En la barra los campos vacíos se marcan solo al intentar guardar, no al
 *  salir de ellos (se carga una línea tras otra). */
const SOLO_AL_GUARDAR: ErrorStateMatcher = {
  isErrorState: (control, form) => !!(control?.invalid && form?.submitted),
};

/** Minúsculas y sin tildes, para buscar "peña" con "pena". */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-fondo-rendir-comprobante-barra',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    FechaInputDirective,
    MontoInputDirective,
    MayusculasDirective,
    PlanCuentasFieldComponent,
    ConceptoAutocompleteComponent,
  ],
  templateUrl: './fondo-rendir-comprobante-barra.component.html',
  styleUrl: './fondo-rendir-comprobante-barra.component.scss',
})
export class FondoRendirComprobanteBarraComponent implements OnInit {
  private readonly fondoRendirService = inject(FondoRendirService);
  private readonly kardexService = inject(KardexService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly snackBar = inject(MatSnackBar);

  @Input({ required: true }) fondo!: FondoRendirCuentas;
  /** Devuelve el fondo con los totales recalculados después de guardar. */
  @Output() readonly guardado = new EventEmitter<FondoRendirCuentas>();

  @ViewChild('inputConcepto') private inputConcepto?: ElementRef<HTMLInputElement>;
  /** Para limpiar también el "enviado" (si no, los campos vacíos quedan en rojo). */
  @ViewChild(FormGroupDirective) private formDir?: FormGroupDirective;

  readonly errorAlGuardar = SOLO_AL_GUARDAR;
  readonly guardando = signal(false);
  /** Línea que se está editando (null = agregando una nueva). */
  readonly editando = signal<DetalleFondoRendir | null>(null);
  /** Kardex y cuenta contable: ocultos hasta que se necesiten. */
  readonly verOpciones = signal(false);

  readonly cuentasPlan = signal<PlanCuentas[]>([]);
  private readonly kardexAbiertos = signal<Kardex[]>([]);

  readonly form = new FormGroup({
    fecha: new FormControl<Date | null>(null, [Validators.required]),
    concepto: new FormControl('', [Validators.required, Validators.maxLength(255)]),
    nroComprobante: new FormControl('', [Validators.maxLength(30)]),
    monto: new FormControl<number | string | null>(null, [
      Validators.required,
      montoDosDecimales,
      Validators.min(0.01),
    ]),
    /** Texto que se escribe o el kardex elegido. */
    kardex: new FormControl<string | Kardex | null>(null),
    idPlanCuentas: new FormControl<number | null>(null),
  });
  /** Factura que tenía la línea editada además del comprobante (se conserva). */
  private facturaConservada: string | null = null;

  get f() {
    return this.form.controls;
  }

  private readonly textoKardex = signal('');

  readonly kardexFiltrados = computed(() => {
    const palabras = normalizar(this.textoKardex()).split(/\s+/).filter(Boolean);
    const lista = this.kardexAbiertos();
    if (palabras.length === 0) return lista.slice(0, 50);
    return lista
      .filter((k) => {
        const texto = normalizar(`${k.codigo} ${titularDeKardex(k)} ${k.descripcion ?? ''}`);
        return palabras.every((p) => texto.includes(p));
      })
      .slice(0, 50);
  });

  ngOnInit(): void {
    this.f.fecha.setValue(this.fechaInicial());
    this.f.kardex.valueChanges.subscribe((v) =>
      this.textoKardex.set(typeof v === 'string' ? v : ''),
    );
    forkJoin({
      cuentas: this.parametricasService.obtenerCuentasPlan().pipe(catchError(() => of([]))),
      kardex: this.kardexService
        .listar({ estado: 'ABIERTO', soloActivos: true, limit: 2000, orderBy: 'codigo', orderDirection: 'ASC' })
        .pipe(catchError(() => of({ data: [] as Kardex[] }))),
    }).subscribe(({ cuentas, kardex }) => {
      this.cuentasPlan.set(cuentas.filter((c) => c.activo !== false));
      this.kardexAbiertos.set(kardex.data ?? []);
    });
  }

  // ---------- Kardex ----------

  textoOpcionKardex = (k: Kardex | string | null): string =>
    !k ? '' : typeof k === 'string' ? k : `${k.codigo} · ${titularDeKardex(k)}`;

  titular(k: Kardex): string {
    return titularDeKardex(k);
  }

  get kardexElegido(): Kardex | null {
    const v = this.f.kardex.value;
    return v && typeof v === 'object' ? v : null;
  }

  quitarKardex(): void {
    this.f.kardex.setValue(null);
  }

  // ---------- Editar / cancelar ----------

  /** Trae una línea a la barra para corregirla. */
  editar(d: DetalleFondoRendir): void {
    const { comprobante, facturaConservada } = unirComprobante(d.nroComprobante, d.facturaRecibo);
    this.facturaConservada = facturaConservada || null;
    const kardex = d.idKardex
      ? this.kardexAbiertos().find((k) => String(k.id) === String(d.idKardex)) ??
        ({ id: d.idKardex, codigo: d.kardex?.codigo ?? '', descripcion: d.kardex?.descripcion ?? '' } as Kardex)
      : null;
    this.form.reset({
      fecha: this.parseFecha(d.fecha),
      concepto: d.concepto,
      nroComprobante: comprobante,
      monto: Number(d.monto),
      kardex,
      idPlanCuentas: d.idPlanCuentas ?? null,
    });
    this.verOpciones.set(!!kardex || d.idPlanCuentas != null);
    this.editando.set(d);
    this.enfocarConcepto();
  }

  cancelarEdicion(): void {
    const fecha = this.f.fecha.value;
    this.editando.set(null);
    this.limpiar(fecha);
  }

  // ---------- Guardar ----------

  guardar(): void {
    if (this.guardando()) return;
    if (typeof this.f.kardex.value === 'string' && this.f.kardex.value.trim()) {
      this.f.kardex.setErrors({ sinElegir: true });
      this.f.kardex.markAsTouched();
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const editando = this.editando();
    const request: GuardarDetalleFondoRendirRequest = {
      ...(editando ? { id: editando.id } : {}),
      idFondoRendir: this.fondo.id,
      fecha: this.formatFecha(v.fecha!),
      concepto: v.concepto!.trim(),
      monto: Number(v.monto),
    };
    const nro = (v.nroComprobante ?? '').trim();
    if (nro) request.nroComprobante = nro;
    if (this.facturaConservada) request.facturaRecibo = this.facturaConservada;
    if (v.idPlanCuentas != null) request.idPlanCuentas = v.idPlanCuentas;
    if (this.kardexElegido) request.idKardex = this.kardexElegido.id;

    this.guardando.set(true);
    this.fondoRendirService.guardarDetalle(request).subscribe({
      next: (fondo) => {
        this.guardando.set(false);
        this.editando.set(null);
        this.guardado.emit(fondo);
        // Lista para la siguiente línea, con la misma fecha.
        this.limpiar(v.fecha);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err?.error?.message ?? 'No se pudo guardar el comprobante', 'Cerrar', {
          duration: 5000,
        });
      },
    });
  }

  private limpiar(fecha: Date | null): void {
    this.facturaConservada = null;
    const valores = {
      fecha: fecha ?? this.fechaInicial(),
      concepto: '',
      nroComprobante: '',
      monto: null,
      kardex: null,
      idPlanCuentas: null,
    };
    if (this.formDir) this.formDir.resetForm(valores);
    else this.form.reset(valores);
    this.verOpciones.set(false);
    this.enfocarConcepto();
  }

  private enfocarConcepto(): void {
    setTimeout(() => this.inputConcepto?.nativeElement.focus());
  }

  // ---------- Fechas ----------

  /** Fecha de trabajo (migración) o la de entrega del fondo. */
  private fechaInicial(): Date | null {
    if (fechaTrabajoIso()) return fechaPropuesta();
    return this.parseFecha(this.fondo?.fecha);
  }

  private formatFecha(fecha: Date): string {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }

  private parseFecha(valor?: string | null): Date | null {
    if (!valor) return null;
    const [anio, mes, dia] = valor.slice(0, 10).split('-').map(Number);
    if (!anio || !mes || !dia) return null;
    return new Date(anio, mes - 1, dia);
  }
}
