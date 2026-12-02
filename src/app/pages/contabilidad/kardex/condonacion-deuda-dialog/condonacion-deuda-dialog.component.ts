// src/app/pages/contabilidad/kardex/condonacion-deuda-dialog/condonacion-deuda-dialog.component.ts
// Condonación de deuda por acuerdo (la decide la representante legal): ej.
// debe 1.500, paga 1.000 con su recibo y se le perdonan 500. Deja una línea
// HABER en el kardex sin caja ni banco y un historial con saldo antes y
// después, motivo, N° de acta y quién autorizó. Se puede anular (queda en el
// historial como ANULADA).
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { ConfirmDialogComponent, ConfirmDialogValor } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { formatearFechaBolivia } from '../../../../shared/utils/fecha-bolivia.util';
import { PersonaService } from '../../../configurations/services/persona.service';
import { CondonacionDeuda, CondonacionDeudaService } from '../../services/condonacion-deuda.service';
import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';

export interface CondonacionDeudaDialogData {
  idKardex: string;
  codigoKardex: string;
  nombreDestinatario: string;
  saldoActual: number;
}

interface Autorizada {
  id: string;
  nombre: string;
  representanteLegal?: boolean;
}

@Component({
  selector: 'app-condonacion-deuda-dialog',
  standalone: true,
  imports: [
    FechaInputDirective,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
    MatDatepickerModule,
    MayusculasDirective,
    MontoInputDirective,
  ],
  templateUrl: './condonacion-deuda-dialog.component.html',
  styleUrl: './condonacion-deuda-dialog.component.scss',
})
export class CondonacionDeudaDialogComponent implements OnInit {
  readonly data = inject<CondonacionDeudaDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<CondonacionDeudaDialogComponent>);
  private readonly service = inject(CondonacionDeudaService);
  private readonly personaService = inject(PersonaService);
  private readonly snack = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  readonly hoy = ahoraServidor();
  readonly saldo = signal(Number(this.data.saldoActual) || 0);
  readonly historial = signal<CondonacionDeuda[]>([]);
  readonly autorizadas = signal<Autorizada[]>([]);
  readonly guardando = signal(false);
  readonly cargando = signal(true);
  /** Se guardó o anuló algo: el kardex debe recargarse al cerrar. */
  private huboCambios = false;

  readonly form = new FormGroup({
    fecha: new FormControl<Date | null>(fechaPropuesta(), Validators.required),
    monto: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01)]),
    motivo: new FormControl<string>('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(500)] }),
    nroDocumento: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    idPersonaAutorizo: new FormControl<string | null>(null, Validators.required),
    cerrarKardex: new FormControl<boolean>(true, { nonNullable: true }),
  });
  readonly f = this.form.controls;

  private readonly montoValor = signal(0);
  /** Saldo que queda después de condonar. */
  readonly saldoResultante = computed(() => Math.round((this.saldo() - this.montoValor()) * 100) / 100);
  readonly superaDeuda = computed(() => this.montoValor() > this.saldo());

  ngOnInit(): void {
    this.f.monto.valueChanges.subscribe((v) => this.montoValor.set(Number(v) || 0));
    this.personaService.listarPersonasAutorizadas().subscribe((ps) => {
      const lista = (ps ?? []).map((p: any) => ({
        id: String(p.id),
        nombre: [p.nombres, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(' '),
        representanteLegal: !!p.representanteLegal,
      }));
      this.autorizadas.set(lista);
      // La decisión es de la representante legal: propuesta por defecto.
      const rep = lista.find((p) => p.representanteLegal) ?? lista[0];
      if (rep && !this.f.idPersonaAutorizo.value) this.f.idPersonaAutorizo.setValue(rep.id);
    });
    this.cargarHistorial();
  }

  private cargarHistorial(): void {
    this.cargando.set(true);
    this.service.listar(this.data.idKardex).subscribe({
      next: (h) => {
        this.historial.set(h ?? []);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
  }

  /** Condonar todo lo que debe. */
  todo(): void {
    this.f.monto.setValue(this.saldo());
  }

  fechaFmt(f: string): string {
    return formatearFechaBolivia(f);
  }

  autorizoNombre(c: CondonacionDeuda): string {
    const p = c.personaAutorizo;
    return p ? [p.nombres, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(' ') : '';
  }

  private iso(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  guardar(): void {
    if (this.form.invalid || this.superaDeuda()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.guardando.set(true);
    this.service
      .condonar({
        idKardex: this.data.idKardex,
        fecha: this.iso(v.fecha!),
        monto: Number(v.monto),
        motivo: v.motivo.trim(),
        ...(v.nroDocumento.trim() ? { nroDocumento: v.nroDocumento.trim() } : {}),
        idPersonaAutorizo: v.idPersonaAutorizo!,
        cerrarKardex: this.saldoResultante() === 0 && v.cerrarKardex,
      })
      .subscribe({
        next: (c) => {
          this.guardando.set(false);
          this.huboCambios = true;
          this.saldo.set(Number(c.saldoResultante));
          this.form.reset({ fecha: fechaPropuesta(), monto: null, motivo: '', nroDocumento: '', idPersonaAutorizo: v.idPersonaAutorizo, cerrarKardex: true });
          this.snack.open(
            c.cerroKardex ? 'Deuda condonada y kardex cerrado' : 'Deuda condonada',
            'OK',
            { duration: 3500 },
          );
          if (c.cerroKardex) this.ref.close(true);
          else this.cargarHistorial();
        },
        error: (e) => {
          this.guardando.set(false);
          this.snack.open(this.mensaje(e), 'OK', { duration: 6000 });
        },
      });
  }

  anular(c: CondonacionDeuda): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Anular condonación',
          message: `Se borra su línea del kardex y la deuda vuelve a subir Bs ${c.montoCondonado}. La condonación queda en el historial como ANULADA.`,
          confirmLabel: 'Sí, anular',
          icon: 'undo',
          tone: 'danger',
          input: { label: 'Motivo', maxLength: 500, required: true, mayusculas: true },
        },
      })
      .afterClosed()
      .subscribe((res) => {
        if (!res || typeof res !== 'object') return;
        this.ejecutarAnular(c, (res as ConfirmDialogValor).valor);
      });
  }

  private ejecutarAnular(c: CondonacionDeuda, motivo: string): void {
    this.guardando.set(true);
    this.service.anular(c.id, motivo).subscribe({
      next: () => {
        this.guardando.set(false);
        this.huboCambios = true;
        this.saldo.set(Math.round((this.saldo() + Number(c.montoCondonado)) * 100) / 100);
        this.snack.open('Condonación anulada', 'OK', { duration: 3000 });
        this.cargarHistorial();
      },
      error: (e) => {
        this.guardando.set(false);
        this.snack.open(this.mensaje(e), 'OK', { duration: 6000 });
      },
    });
  }

  cerrar(): void {
    this.ref.close(this.huboCambios);
  }

  private mensaje(e: any): string {
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(' ') : m || 'No se pudo completar la operación.';
  }
}
