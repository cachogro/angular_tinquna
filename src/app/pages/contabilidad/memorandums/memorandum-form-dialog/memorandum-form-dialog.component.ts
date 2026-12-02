// src/app/pages/contabilidad/memorandums/memorandum-form-dialog/memorandum-form-dialog.component.ts
// Emitir un memorándum de llamada de atención (con o sin sanción) a una
// persona del personal interno. El back genera el CITE correlativo de la
// gestión; al guardar se abre el PDF para imprimir y firmar. La sanción se
// descuenta en la siguiente boleta de sueldo de la persona.
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { sinSoloEspacios } from '../../../../shared/utils/texto.util';
import { precargarAutorizoUsuario } from '../../../../shared/utils/autorizo.util';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { PersonaCI } from '../../../configurations/models/persona.models';
import { PersonaService } from '../../../configurations/services/persona.service';
import {
  CrearMemorandumRequest,
  ETIQUETA_TIPO_SANCION,
  PrepararMemorandumResponse,
  TipoSancionMemorandum,
} from '../../models/memorandum.models';
import { MemorandumService } from '../../services/memorandum.service';
import {
  cargarPersonalInterno,
  fechaFmt,
  formatFechaIso,
  nombrePersona,
} from '../../components/personal-interno.util';
import { abrirPdfMemorandum } from '../memorandum-pdf.util';
import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';

export interface MemorandumFormDialogData {
  /** Persona preseleccionada (p. ej. desde el filtro de la bandeja). */
  idPersona?: string | null;
}

const ORDINALES = ['PRIMERA', 'SEGUNDA', 'TERCERA', 'CUARTA', 'QUINTA', 'SEXTA', 'SÉPTIMA', 'OCTAVA', 'NOVENA', 'DÉCIMA'];

@Component({
  selector: 'app-memorandum-form-dialog',
  standalone: true,
  imports: [
    EnteroInputDirective,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
    MayusculasDirective,
    MontoInputDirective,
  ],
  templateUrl: './memorandum-form-dialog.component.html',
  styleUrl: './memorandum-form-dialog.component.scss',
})
export class MemorandumFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<MemorandumFormDialogComponent>);
  private readonly data = inject<MemorandumFormDialogData | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly memorandumService = inject(MemorandumService);
  private readonly personaService = inject(PersonaService);
  private readonly authService = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  readonly guardando = signal(false);
  readonly cargandoPreparar = signal(false);
  readonly personal = signal<PersonaCI[]>([]);
  readonly preparado = signal<PrepararMemorandumResponse | null>(null);

  readonly hoy = ahoraServidor();
  readonly tiposSancion: TipoSancionMemorandum[] = ['NINGUNA', 'DIAS', 'MONTO'];
  readonly etiquetaSancion = ETIQUETA_TIPO_SANCION;

  readonly form = new FormGroup({
    idPersona: new FormControl<string | null>(null, [Validators.required]),
    cargo: new FormControl('', [Validators.maxLength(100)]),
    fecha: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    numeroLlamada: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]),
    motivo: new FormControl('', [Validators.required, sinSoloEspacios, Validators.maxLength(1000)]),
    tipoSancion: new FormControl<TipoSancionMemorandum>('NINGUNA', { nonNullable: true }),
    diasSancion: new FormControl<number | null>(null),
    importeSancion: new FormControl<string | null>(null, [montoDosDecimales, Validators.min(0.01)]),
    idPersonaEmisor: new FormControl<string | null>(null, [Validators.required]),
    enPapel: new FormControl(false, { nonNullable: true }),
    numero: new FormControl<number | null>(null),
    observaciones: new FormControl('', [Validators.maxLength(500)]),
  });

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  get f() {
    return this.form.controls;
  }

  nombre = nombrePersona;
  fechaFmt = fechaFmt;

  readonly ordinal = computed(() => {
    const n = Number(this.valores().numeroLlamada);
    return n > 0 ? (ORDINALES[n - 1] ?? `${n}.ª`) : '';
  });

  readonly asunto = computed(() =>
    this.valores().tipoSancion === 'NINGUNA' ? 'LLAMADA DE ATENCIÓN' : 'LLAMADA DE ATENCIÓN Y SANCIÓN',
  );

  /** "Lic. VANIA CONDORI ZURITA" tal como saldrá en el memorándum. */
  readonly destinatarioImpreso = computed(() => {
    const p = this.preparado()?.persona;
    return p ? [p.tratamiento, p.nombre].filter(Boolean).join(' ') : '';
  });

  /** Firmante elegido (tratamiento y cargo según sus roles). */
  readonly firmante = computed(() => {
    const id = this.valores().idPersonaEmisor;
    return this.preparado()?.firmantes.find((x) => String(x.id) === String(id)) ?? null;
  });

  /** Importe que calcularía el back para la sanción en días (haber diario × días). */
  readonly importeCalculado = computed(() => {
    const v = this.valores();
    const diario = this.preparado()?.persona.haberDiario;
    const dias = Number(v.diasSancion);
    if (v.tipoSancion !== 'DIAS' || !diario || !(dias > 0)) return null;
    return Math.round(diario * dias * 100) / 100;
  });

  /** Sin salario registrado el back no puede calcular el importe en días. */
  readonly faltaImporteDias = computed(() => {
    const v = this.valores();
    const p = this.preparado();
    return v.tipoSancion === 'DIAS' && !!p && p.persona.haberDiario == null && !v.importeSancion;
  });

  ngOnInit(): void {
    cargarPersonalInterno(this.personaService).subscribe({
      next: (lista) => this.personal.set(lista),
      error: () => this.personal.set([]),
    });
    this.f.idPersona.valueChanges.subscribe(() => this.preparar(true));
    this.f.fecha.valueChanges.subscribe(() => this.preparar(false));
    this.f.tipoSancion.valueChanges.subscribe((t) => this.ajustarSancion(t));
    this.f.enPapel.valueChanges.subscribe((enPapel) => {
      this.f.numero.setValidators(
        enPapel ? [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)] : [],
      );
      if (!enPapel) {
        this.f.numero.setValue(null);
        const sugerido = this.preparado()?.numeroLlamadaSugerido;
        if (sugerido) this.f.numeroLlamada.setValue(sugerido);
      }
      this.f.numero.updateValueAndValidity();
    });
    if (this.data?.idPersona) this.f.idPersona.setValue(this.data.idPersona);
  }

  /** `nuevaPersona`: además de refrescar el CITE, carga cargo, N° de llamada y firmantes. */
  private preparar(nuevaPersona: boolean): void {
    const id = this.f.idPersona.value;
    if (!id) {
      this.preparado.set(null);
      return;
    }
    const fecha = this.f.fecha.value;
    this.cargandoPreparar.set(true);
    this.memorandumService.preparar(id, fecha ? formatFechaIso(fecha) : undefined).subscribe({
      next: (r) => {
        this.cargandoPreparar.set(false);
        this.preparado.set(r);
        // El N° de llamada depende de la persona Y de la fecha: se recalcula
        // siempre (salvo en un memorándum en papel, que trae el suyo).
        if (!this.f.enPapel.value) this.f.numeroLlamada.setValue(r.numeroLlamadaSugerido);
        if (!nuevaPersona) return;
        this.f.cargo.setValue(r.persona.cargo ?? '');
        // El destinatario no puede firmar su propio memorándum.
        const emisor = this.f.idPersonaEmisor.value;
        if (emisor && !r.firmantes.some((x) => String(x.id) === String(emisor))) {
          this.f.idPersonaEmisor.setValue(null);
        }
        precargarAutorizoUsuario(this.f.idPersonaEmisor, r.firmantes, this.authService.user());
      },
      error: (err) => {
        this.cargandoPreparar.set(false);
        this.preparado.set(null);
        this.snackBar.open(err?.error?.message ?? 'No se pudo cargar los datos de la persona', 'Cerrar', {
          duration: 5000,
        });
      },
    });
  }

  private ajustarSancion(tipo: TipoSancionMemorandum): void {
    const { diasSancion, importeSancion } = this.f;
    diasSancion.setValidators(
      tipo === 'DIAS'
        ? [Validators.required, Validators.min(0.5), Validators.pattern(/^\d+(\.\d)?$/)]
        : [],
    );
    importeSancion.setValidators(
      tipo === 'MONTO'
        ? [Validators.required, montoDosDecimales, Validators.min(0.01)]
        : [montoDosDecimales, Validators.min(0.01)],
    );
    if (tipo !== 'DIAS') diasSancion.setValue(null);
    if (tipo === 'NINGUNA') importeSancion.setValue(null);
    diasSancion.updateValueAndValidity();
    importeSancion.updateValueAndValidity();
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.form.invalid || this.faltaImporteDias()) {
      this.form.markAllAsTouched();
      if (this.faltaImporteDias()) {
        this.snackBar.open('La persona no tiene salario registrado: escribe el importe de la sanción.', 'Cerrar', {
          duration: 5000,
        });
      }
      return;
    }
    const aviso = this.preparado()?.avisoFecha;
    if (aviso && !this.f.enPapel.value) {
      this.snackBar.open(aviso, 'Cerrar', { duration: 8000 });
      return;
    }
    const v = this.form.getRawValue();
    const texto = (s: string | null | undefined) => (s ?? '').trim();
    const request: CrearMemorandumRequest = {
      idPersona: v.idPersona!,
      idPersonaEmisor: v.idPersonaEmisor!,
      fecha: formatFechaIso(v.fecha!),
      numeroLlamada: Number(v.numeroLlamada),
      motivo: texto(v.motivo).toUpperCase(),
      tipoSancion: v.tipoSancion,
    };
    if (texto(v.cargo)) request.cargo = texto(v.cargo);
    if (v.tipoSancion === 'DIAS') request.diasSancion = Number(v.diasSancion);
    if (v.tipoSancion !== 'NINGUNA' && texto(v.importeSancion)) request.importeSancion = Number(v.importeSancion);
    if (v.enPapel && v.numero) request.numero = Number(v.numero);
    if (texto(v.observaciones)) request.observaciones = texto(v.observaciones).toUpperCase();

    this.guardando.set(true);
    this.memorandumService.crear(request).subscribe({
      next: (memo) => {
        this.guardando.set(false);
        this.snackBar.open(`Memorándum ${memo.cite} emitido`, 'Cerrar', { duration: 3000 });
        abrirPdfMemorandum(this.memorandumService, this.snackBar, memo.id);
        this.dialogRef.close(memo);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(err?.error?.message ?? 'No se pudo emitir el memorándum', 'Cerrar', { duration: 5000 });
      },
    });
  }
}
