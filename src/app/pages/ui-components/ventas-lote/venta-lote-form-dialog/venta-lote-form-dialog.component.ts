// src/app/pages/ui-components/ventas-lote/venta-lote-form-dialog/venta-lote-form-dialog.component.ts
// Nueva venta: un lote ya armado (uno o varios promedios) a un cliente. Con precio de
// venta nace LIQUIDADA en el mismo paso y muestra invertido / venta / ganancia;
// si el cliente ya pagó, quien abre el diálogo registra enseguida el recibo de
// INGRESO. Sin precio nace ABIERTA (la liquidación se registra después).
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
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
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { forkJoin } from 'rxjs';
import { LoteMineral } from '../../models/lote-mineral.models';
import { LoteMineralService } from '../../services/lote-mineral.service';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';
import {
  montoDosDecimales,
  tipoCambioCuatroDecimales,
} from 'src/app/shared/utils/numero.util';
import { MontoInputDirective } from 'src/app/shared/directives/monto-input.directive';
import {
  Cliente,
  esClienteExportacion,
} from 'src/app/pages/configurations/parametricas/models/parametricas.models';
import { ParametricasService } from 'src/app/pages/configurations/services/parametricas.service';
import { KardexService } from 'src/app/pages/contabilidad/services/kardex.service';
import { formatFechaIso } from 'src/app/pages/contabilidad/components/personal-interno.util';
import {
  CrearVentaLoteRequest,
  MonedaVentaLote,
} from '../../models/venta-lote.models';
import { VentaLoteService } from '../../services/venta-lote.service';
import type { ResultadoVenderLote } from '../cobro-venta-lote.util';

import { ahoraServidor, fechaPropuesta } from 'src/app/services/hora-servidor.service';
import { MayusculasDirective } from 'src/app/shared/directives/mayusculas.directive';
export interface VentaLoteFormDialogData {
  idCliente?: string;
  /** Lote ya elegido (ej. "Vender" desde la lista de lotes). */
  idLote?: string;
  /** Asignar el lote a un cliente (reserva): venta sin precio ni cobro. */
  reservar?: boolean;
}

@Component({
  selector: 'app-venta-lote-form-dialog',
  standalone: true,
  imports: [
    MayusculasDirective,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MontoInputDirective,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    FechaInputDirective,
  ],
  templateUrl: './venta-lote-form-dialog.component.html',
  styleUrl: './venta-lote-form-dialog.component.scss',
})
export class VentaLoteFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(MatDialogRef<VentaLoteFormDialogComponent>);
  /** Opcional: cliente fijo cuando se abre desde su cuenta corriente. */
  private readonly data = inject<VentaLoteFormDialogData | null>(MAT_DIALOG_DATA, {
    optional: true,
  });
  private readonly ventaService = inject(VentaLoteService);
  private readonly loteService = inject(LoteMineralService);
  private readonly router = inject(Router);
  /** Reserva: solo lote + cliente (sin precio ni cobro). */
  readonly reservar = !!this.data?.reservar;
  private readonly parametricasService = inject(ParametricasService);
  private readonly kardexService = inject(KardexService);
  private readonly snackBar = inject(MatSnackBar);

  readonly cargando = signal(true);
  readonly guardando = signal(false);
  /** Lotes armados y DISPONIBLES (sin venta vigente). */
  readonly lotes = signal<LoteMineral[]>([]);
  /** Solo clientes con kardex CLIENTE abierto (ahí van sus anticipos). */
  readonly clientes = signal<Cliente[]>([]);
  /** Separados para el select por la modalidad de venta del cliente. */
  readonly clientesInternos = computed(() =>
    this.clientes().filter((c) => !esClienteExportacion(c)),
  );
  readonly clientesExportacion = computed(() =>
    this.clientes().filter((c) => esClienteExportacion(c)),
  );
  readonly hoy = ahoraServidor();

  readonly form = new FormGroup({
    /** Lote que se vende (uno o varios promedios). */
    idLoteMineral: new FormControl<string | null>(null, [Validators.required]),
    idCliente: new FormControl<string | null>(null, [Validators.required]),
    fechaVenta: new FormControl<Date | null>(fechaPropuesta(), [Validators.required]),
    moneda: new FormControl<MonedaVentaLote>('BS', { nonNullable: true }),
    tipoCambio: new FormControl<string | null>(null),
    observaciones: new FormControl('', [Validators.maxLength(255)]),
    /** Precio de venta (lo que paga el cliente). Vacío = liquidar después. */
    montoVenta: new FormControl<string | null>(null, [
      montoDosDecimales,
      Validators.min(0.01),
    ]),
    /** El cliente ya pagó: registrar el ingreso a caja/banco ahora. */
    cobrarAhora: new FormControl<boolean>(true, { nonNullable: true }),
  });

  private readonly montoTexto = toSignal(this.form.controls.montoVenta.valueChanges, {
    initialValue: null,
  });
  private readonly idLote = toSignal(this.form.controls.idLoteMineral.valueChanges, {
    initialValue: null,
  });
  readonly loteElegido = computed(
    () => this.lotes().find((l) => l.id === this.idLote()) ?? null,
  );

  private readonly tipoCambioTexto = toSignal(this.form.controls.tipoCambio.valueChanges, {
    initialValue: null,
  });
  private readonly monedaSel = toSignal(this.form.controls.moneda.valueChanges, {
    initialValue: 'BS' as MonedaVentaLote,
  });

  /** Precio de venta en Bs (en $us × tipo de cambio); null si no hay. */
  readonly ventaBs = computed<number | null>(() => {
    const monto = Number(this.montoTexto());
    if (!(monto > 0)) return null;
    if (this.monedaSel() !== 'USD') return monto;
    const tc = Number(this.tipoCambioTexto());
    return tc > 0 ? Math.round(monto * tc * 100) / 100 : null;
  });

  /** Efectivo invertido del lote (suma de sus promedios). */
  readonly invertido = computed<number | null>(() => {
    const lote = this.loteElegido();
    return lote ? Number(lote.totalEfectivoInvertido) : null;
  });

  /** Ganancia = venta − efectivo invertido (mismo cálculo que el back). */
  readonly ganancia = computed<number | null>(() => {
    const venta = this.ventaBs();
    const invertido = this.invertido();
    if (venta == null || invertido == null) return null;
    return Math.round((venta - invertido) * 100) / 100;
  });

  get f() {
    return this.form.controls;
  }

  get esUsd(): boolean {
    return this.f.moneda.value === 'USD';
  }

  ngOnInit(): void {
    this.f.moneda.valueChanges.subscribe(() => this.sincronizarTipoCambio());
    this.f.idCliente.valueChanges.subscribe(() => this.sugerirMoneda());
    forkJoin({
      lotes: this.loteService.listar({ estado: 'disponible', limit: 200 }),
      clientes: this.parametricasService.getAllClientes(),
      kardex: this.kardexService.listar({
        tipo: 'CLIENTE',
        estado: 'ABIERTO', soloActivos: true,
        limit: 1000,
      }),
    }).subscribe({
      next: ({ lotes, clientes, kardex }) => {
        this.lotes.set(lotes.data ?? []);
        if (this.data?.idLote && this.lotes().some((l) => l.id === this.data!.idLote)) {
          this.f.idLoteMineral.setValue(this.data.idLote);
        }
        const conKardex = new Set(
          (kardex.data ?? [])
            .map((k) => String(k.idCliente ?? k.cliente?.id ?? ''))
            .filter(Boolean),
        );
        this.clientes.set(
          (clientes ?? []).filter(
            (c) => c.activo !== false && conKardex.has(String(c.id)),
          ),
        );
        this.cargando.set(false);
        this.fijarClienteInicial();
      },
      error: () => {
        this.cargando.set(false);
        this.snackBar.open('No se pudieron cargar lotes y clientes', 'Cerrar', {
          duration: 4000,
        });
      },
    });
  }

  /** Abierto desde la cuenta de un cliente: lo deja elegido y fijo. */
  private fijarClienteInicial(): void {
    const idCliente = this.data?.idCliente;
    if (!idCliente) return;
    const cliente = this.clientes().find((c) => String(c.id) === String(idCliente));
    if (!cliente) {
      this.snackBar.open(
        'El cliente no tiene un kardex abierto: ábrelo antes de venderle un lote.',
        'Cerrar',
        { duration: 6000 },
      );
      return;
    }
    this.f.idCliente.setValue(cliente.id);
    this.f.idCliente.disable({ emitEvent: false });
  }

  /** Sugiere la moneda según la modalidad del cliente: exportación en $us,
   *  comercio interno en Bs. Queda editable. */
  private sugerirMoneda(): void {
    const cliente = this.clienteSeleccionado();
    if (!cliente) return;
    this.f.moneda.setValue(esClienteExportacion(cliente) ? 'USD' : 'BS');
  }

  clienteSeleccionado(): Cliente | undefined {
    return this.clientes().find((c) => c.id === this.f.idCliente.value);
  }

  get esVentaExportacion(): boolean {
    const cliente = this.clienteSeleccionado();
    return !!cliente && esClienteExportacion(cliente);
  }

  private sincronizarTipoCambio(): void {
    const tc = this.f.tipoCambio;
    if (this.esUsd) {
      tc.setValidators([
        Validators.required,
        tipoCambioCuatroDecimales,
        Validators.min(0.0001),
      ]);
    } else {
      tc.clearValidators();
      tc.setValue(null, { emitEvent: false });
    }
    tc.updateValueAndValidity({ emitEvent: false });
  }

  etiquetaLote(l: LoteMineral): string {
    const proms = (l.promedios ?? []).map((p) => p.codigo).join(', ');
    return `${l.codigo}${proms ? ' · ' + proms : ''}`;
  }

  leyesTexto(l: LoteMineral): string {
    return (l.leyes ?? [])
      .map((x) => `${x.mineral ?? ''} ${Number(x.leyPromedio).toLocaleString('es-BO', { maximumFractionDigits: 3 })}`)
      .join(' · ');
  }

  /** Los lotes se arman en Promedios › Lotes. */
  armarLote(): void {
    this.dialogRef.close();
    this.router.navigate(['/ui-components/lotes/nuevo']);
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const req: CrearVentaLoteRequest = {
      idLoteMineral: v.idLoteMineral!,
      idCliente: v.idCliente!,
      fechaVenta: formatFechaIso(v.fechaVenta!),
      moneda: v.moneda,
      observaciones: v.observaciones?.trim() || undefined,
    };
    if (v.moneda === 'USD') req.tipoCambio = Number(v.tipoCambio);
    const montoVenta = Number(v.montoVenta);
    if (!this.reservar && v.montoVenta && montoVenta > 0) req.montoVenta = montoVenta;

    this.guardando.set(true);
    this.ventaService.crear(req).subscribe({
      next: (venta) => {
        this.guardando.set(false);
        this.snackBar.open(`Lote ${venta.codigoLote ?? ''} ${this.reservar ? 'reservado' : 'vendido'}`, 'Cerrar', {
          duration: 3000,
        });
        const resultado: ResultadoVenderLote = {
          venta,
          cobrarAhora: !!req.montoVenta && v.cobrarAhora,
        };
        this.dialogRef.close(resultado);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo registrar la venta',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  cancelar(): void {
    this.dialogRef.close();
  }
}
