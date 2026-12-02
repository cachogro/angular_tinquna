import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';

import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';
import { ParametricaDialogShellComponent } from '../shared/parametrica-dialog-shell.component';
import {
  TipoCambioOficial,
  TipoCambioOficialVigente,
} from '../models/parametricas.models';
import { ParametricasService } from '../../services/parametricas.service';
import { AuthService } from 'src/app/core/auth/services/auth.service';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import { TipoCambioEstadoService } from 'src/app/services/tipo-cambio-estado.service';

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/**
 * Tipo de cambio oficial (TCO) del BCB, régimen flexible (R.D. 142/2026): el
 * BCB publica cada noche el valor que rige desde el día siguiente; el de corte
 * viernes rige sábado, domingo y lunes. Se registra tal cual lo publica:
 * valor, fecha de corte y vigencia "del ... al ...". "Traer del BCB" lee la
 * página pública y llena el formulario para revisarlo y guardarlo.
 */
@Component({
  selector: 'app-tipo-cambio-oficial-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatDialogModule,
    MatDatepickerModule,
    MatSnackBarModule,
    MatTableModule,
    MatIconModule,
    MatTooltipModule,
    MatCardModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
    ParametricaDialogShellComponent,
  ],
  templateUrl: './tipo-cambio-oficial-dialog.component.html',
  styleUrl: './tipo-cambio-oficial-dialog.component.scss',
})
export class TipoCambioOficialDialogComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly parametricasService = inject(ParametricasService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly estadoTipoCambio = inject(TipoCambioEstadoService);

  /** Registrar lo puede cualquier rol (se abre desde la barra superior);
   *  eliminar, solo quien administra paramétricas. */
  readonly puedeEliminar = inject(AuthService).hasPermiso(PERMISO.PARAMETRICAS);

  columnas = ['vigencia', 'corte', 'valor', 'acciones'];
  lista: TipoCambioOficial[] = [];
  vigente: TipoCambioOficialVigente | null = null;
  cargando = false;
  guardando = false;
  trayendo = false;

  form = this.fb.group({
    valorBolivianos: [null as number | null, [Validators.required, Validators.min(0.0001), Validators.max(1000)]],
    fechaVigenciaInicial: [null as Date | null, Validators.required],
    fechaVigenciaFinal: [null as Date | null, Validators.required],
    fechaCorte: [null as Date | null],
  });

  ngOnInit(): void {
    // Al cambiar el "desde" a mano se proponen el "hasta" y el corte.
    this.form.controls.fechaVigenciaInicial.valueChanges.subscribe((d) => {
      if (d instanceof Date && !Number.isNaN(d.getTime())) this.proponer(d, false);
    });
    this.cargar(true);
  }

  /** Vigencia usual: sábado → lunes (corte viernes); los demás días, solo ese día. */
  private proponer(desde: Date, conDesde = true): void {
    this.form.patchValue(
      {
        ...(conDesde ? { fechaVigenciaInicial: desde } : {}),
        fechaVigenciaFinal: desde.getDay() === 6 ? this.sumarDias(desde, 2) : desde,
        fechaCorte: this.sumarDias(desde, -1),
      },
      { emitEvent: false },
    );
  }

  cargar(limpiarAlFinal = false): void {
    this.cargando = true;
    this.parametricasService.listarTiposCambioOficial().subscribe({
      next: (l) => {
        this.lista = l;
        this.parametricasService.tipoCambioOficialVigente().subscribe({
          next: (v) => {
            this.vigente = v;
            this.cargando = false;
            if (limpiarAlFinal) this.limpiar();
          },
          error: () => (this.cargando = false),
        });
      },
      error: (err) => {
        this.cargando = false;
        this.avisar(err?.error?.message ?? 'No se pudo cargar los tipos de cambio');
      },
    });
  }

  /** Deja el formulario listo para el que toca registrar. */
  limpiar(): void {
    this.form.reset();
    // Si hoy ya está cubierto, lo que toca es el que publica el BCB esta
    // noche (rige al día siguiente de la vigencia actual).
    const desde = this.vigente?.alDia
      ? this.sumarDias(this.parseFecha(this.vigente.fechaVigenciaFinal)!, 1)
      : this.hoy();
    this.proponer(desde);
  }

  traerDelBcb(): void {
    this.trayendo = true;
    this.parametricasService.traerTipoCambioBcb().subscribe({
      next: (t) => {
        this.trayendo = false;
        this.form.patchValue(
          {
            valorBolivianos: t.valorBolivianos,
            fechaVigenciaInicial: this.parseFecha(t.fechaVigenciaInicial),
            fechaVigenciaFinal: this.parseFecha(t.fechaVigenciaFinal),
            fechaCorte: this.parseFecha(t.fechaCorte),
          },
          { emitEvent: false },
        );
        this.avisar(
          t.registrado
            ? `Ya está registrado: Bs ${this.num(t.valorBolivianos)}, rige ${this.vigencia(t)}.`
            : `Leído del BCB: Bs ${this.num(t.valorBolivianos)}, rige ${this.vigencia(t)}. Revise y guarde.`,
          6000,
        );
      },
      error: (err) => {
        this.trayendo = false;
        this.avisar(err?.error?.message ?? 'No se pudo traer del BCB', 6000);
      },
    });
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const body = {
      valorBolivianos: Number(v.valorBolivianos),
      fechaVigenciaInicial: this.formatFecha(v.fechaVigenciaInicial!),
      fechaVigenciaFinal: this.formatFecha(v.fechaVigenciaFinal!),
      fechaCorte: v.fechaCorte ? this.formatFecha(v.fechaCorte) : null,
    };
    const existe = this.lista.some((c) => c.fechaVigenciaInicial === body.fechaVigenciaInicial);
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: existe ? 'Corregir tipo de cambio' : 'Registrar tipo de cambio',
          message: `¿Confirmas ${existe ? 'corregir' : 'registrar'} Bs ${this.num(body.valorBolivianos)} que rige ${this.vigencia(body)}?`,
          confirmLabel: existe ? 'Corregir' : 'Registrar',
          cancelLabel: 'Cancelar',
          tone: 'default',
          icon: existe ? 'edit' : 'add_circle_outline',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.guardando = true;
        this.parametricasService.guardarTipoCambioOficial(body).subscribe({
          next: (c) => {
            this.guardando = false;
            this.avisar(`Tipo de cambio ${this.num(c.valorBolivianos)} guardado: rige ${this.vigencia(c)}.`);
            this.cargar(true);
            this.estadoTipoCambio.refrescar();
          },
          error: (err) => {
            this.guardando = false;
            this.avisar(err?.error?.message ?? 'No se pudo guardar', 6000);
          },
        });
      });
  }

  editar(c: TipoCambioOficial): void {
    this.form.patchValue(
      {
        valorBolivianos: c.valorBolivianos,
        fechaVigenciaInicial: this.parseFecha(c.fechaVigenciaInicial),
        fechaVigenciaFinal: this.parseFecha(c.fechaVigenciaFinal),
        fechaCorte: this.parseFecha(c.fechaCorte),
      },
      { emitEvent: false },
    );
  }

  eliminar(c: TipoCambioOficial): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Eliminar tipo de cambio',
          message: `Se elimina el ${this.num(c.valorBolivianos)} que rige ${this.vigencia(c)}. Esos días quedarán sin tipo de cambio oficial.`,
          confirmLabel: 'Eliminar',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'delete',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.parametricasService.eliminarTipoCambioOficial(c.id).subscribe({
          next: (r) => {
            this.avisar(r.mensaje);
            this.cargar();
            this.estadoTipoCambio.refrescar();
          },
          error: (err) => this.avisar(err?.error?.message ?? 'No se pudo eliminar', 6000),
        });
      });
  }

  // ---------------- textos ----------------

  vigencia(c: { fechaVigenciaInicial: string; fechaVigenciaFinal: string }): string {
    const dia = (iso: string) => `${DIAS[this.parseFecha(iso)!.getDay()]} ${this.fechaFmt(iso)}`;
    return c.fechaVigenciaInicial === c.fechaVigenciaFinal
      ? `el ${dia(c.fechaVigenciaInicial)}`
      : `del ${dia(c.fechaVigenciaInicial)} al ${dia(c.fechaVigenciaFinal)}`;
  }

  fechaFmt(iso: string | null | undefined): string {
    return iso ? iso.split('-').reverse().join('/') : '—';
  }

  num(v: number, dec = 2): string {
    return Number(v).toLocaleString('es-BO', { minimumFractionDigits: dec, maximumFractionDigits: 4 });
  }

  // ---------------- fechas ----------------

  private avisar(msg: string, duration = 4000): void {
    this.snackBar.open(msg, 'Cerrar', { duration });
  }

  private hoy(): Date {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  private sumarDias(d: Date, n: number): Date {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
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
    return new Date(anio, mes - 1, dia);
  }
}
