// src/app/pages/ui-components/lotes/lote-list.component.ts
// Lotes: uno o varios promedios agrupados con su código (RV-0002...). Desde
// acá se arman, se editan (sin venta o reservados sin pagos), se asignan a un
// cliente (reserva), se venden y se anulan.
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { fechaFmt } from 'src/app/pages/contabilidad/components/personal-interno.util';
import { LoteMineral } from '../models/lote-mineral.models';
import { LoteMineralService } from '../services/lote-mineral.service';
import { VentaLoteService } from '../services/venta-lote.service';
import {
  abrirCobroVentaLote,
  abrirLiquidarVentaLote,
  abrirVenderLote,
  puedeCobrarVentaLote,
} from '../ventas-lote/cobro-venta-lote.util';
import { VentaLoteDetalleDialogComponent } from '../ventas-lote/venta-lote-detalle-dialog/venta-lote-detalle-dialog.component';

type FiltroEstado = 'todos' | 'disponible' | 'reservado' | 'vendido';

@Component({
  selector: 'app-lote-list',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
  ],
  templateUrl: './lote-list.component.html',
  styleUrl: './lote-list.component.scss',
})
export class LoteListComponent implements OnInit {
  private readonly service = inject(LoteMineralService);
  private readonly ventaService = inject(VentaLoteService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  readonly cargando = signal(true);
  readonly lotes = signal<LoteMineral[]>([]);
  readonly total = signal(0);
  pageIndex = 0;
  pageSize = 10;

  readonly estadoControl = new FormControl<FiltroEstado>('todos', { nonNullable: true });
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly orderDirectionControl = new FormControl<'ASC' | 'DESC'>('DESC', { nonNullable: true });

  ngOnInit(): void {
    this.estadoControl.valueChanges.subscribe(() => this.reiniciar());
    this.orderDirectionControl.valueChanges.subscribe(() => this.reiniciar());
    this.searchControl.valueChanges
      .pipe(debounceTime(400), distinctUntilChanged())
      .subscribe(() => this.reiniciar());
    this.cargar();
  }

  private reiniciar(): void {
    this.pageIndex = 0;
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.service
      .listar({
        estado: this.estadoControl.value,
        busqueda: this.searchControl.value.trim() || undefined,
        orderDirection: this.orderDirectionControl.value,
        page: this.pageIndex + 1,
        limit: this.pageSize,
      })
      .subscribe({
        next: (r) => {
          this.lotes.set(r.data);
          this.total.set(r.total);
          this.cargando.set(false);
        },
        error: () => {
          this.cargando.set(false);
          this.snackBar.open('No se pudieron cargar los lotes', 'Cerrar', { duration: 4000 });
        },
      });
  }

  toggleOrden(): void {
    this.orderDirectionControl.setValue(this.orderDirectionControl.value === 'ASC' ? 'DESC' : 'ASC');
  }

  onPage(e: PageEvent): void {
    this.pageIndex = e.pageIndex;
    this.pageSize = e.pageSize;
    this.cargar();
  }

  // ---------- Acciones ----------

  nuevo(): void {
    this.router.navigate(['/ui-components/lotes/nuevo']);
  }

  editar(l: LoteMineral): void {
    this.router.navigate(['/ui-components/lotes/editar', l.id]);
  }

  /** Reserva el lote para un cliente: venta sin precio (nadie más puede venderlo). */
  asignarCliente(l: LoteMineral): void {
    abrirVenderLote(this.dialog, undefined, l.id, true).subscribe((venta) => {
      if (venta) {
        this.snackBar.open(`Lote ${l.codigo} reservado para ${venta.cliente?.nombre ?? 'el cliente'}`, 'Cerrar', {
          duration: 3500,
        });
        this.cargar();
      }
    });
  }

  /** Sin cliente: venta con precio (y cobro). Reservado: registrar el precio y cobrar. */
  vender(l: LoteMineral): void {
    if (l.estado === 'DISPONIBLE') {
      abrirVenderLote(this.dialog, undefined, l.id).subscribe((venta) => {
        if (venta) this.cargar();
      });
      return;
    }
    if (!l.venta) return;
    this.ventaService.obtener(l.venta.id).subscribe((venta) => {
      abrirLiquidarVentaLote(this.dialog, venta).subscribe((liquidada) => {
        if (!liquidada) return;
        this.cargar();
        this.preguntarCobro(liquidada.id);
      });
    });
  }

  /** Tras registrar el precio: si el cliente ya pagó, abre el recibo precargado. */
  private preguntarCobro(idVenta: string): void {
    this.ventaService.obtener(idVenta).subscribe((venta) => {
      if (!puedeCobrarVentaLote(venta)) return;
      this.dialog
        .open(ConfirmDialogComponent, {
          data: {
            title: '¿El cliente ya pagó?',
            message: `Registra ahora el ingreso (caja o banco) de la venta del lote ${venta.codigoLote}. Si todavía no pagó, puedes hacerlo después desde Venta de Lotes.`,
            confirmLabel: 'Sí, registrar el pago',
            icon: 'payments',
          },
          width: '440px',
        })
        .afterClosed()
        .subscribe((ok) => {
          if (!ok) return;
          abrirCobroVentaLote(this.dialog, venta).subscribe(() => this.cargar());
        });
    });
  }

  quitarReserva(l: LoteMineral): void {
    if (!l.venta) return;
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: `Quitar la reserva del lote ${l.codigo}`,
          message: `El lote deja de estar asignado a ${l.venta.cliente ?? 'el cliente'} y queda disponible para cualquier cliente.`,
          confirmLabel: 'Quitar reserva',
          icon: 'person_remove',
        },
        width: '420px',
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.ventaService.anular(l.venta!.id).subscribe({
          next: () => {
            this.snackBar.open(`Lote ${l.codigo} disponible otra vez`, 'Cerrar', { duration: 3000 });
            this.cargar();
          },
          error: (err) =>
            this.snackBar.open(err?.error?.message ?? 'No se pudo quitar la reserva', 'Cerrar', {
              duration: 5000,
            }),
        });
      });
  }

  verVenta(l: LoteMineral): void {
    if (!l.venta) return;
    this.dialog
      .open(VentaLoteDetalleDialogComponent, {
        data: l.venta.id,
        width: '980px',
        maxWidth: '96vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((cambios) => {
        if (cambios) this.cargar();
      });
  }

  anular(l: LoteMineral): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: `Anular el lote ${l.codigo}`,
          message: 'Sus promedios quedan libres para armar otro lote. El número del lote no se vuelve a usar.',
          confirmLabel: 'Anular',
          tone: 'danger',
          icon: 'block',
        },
        width: '420px',
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.service.anular(l.id).subscribe({
          next: () => {
            this.snackBar.open(`Lote ${l.codigo} anulado`, 'Cerrar', { duration: 3000 });
            this.cargar();
          },
          error: (err) =>
            this.snackBar.open(err?.error?.message ?? 'No se pudo anular el lote', 'Cerrar', {
              duration: 5000,
            }),
        });
      });
  }

  // ---------- Presentación ----------

  promediosTexto(l: LoteMineral): string {
    return (l.promedios ?? []).map((p) => p.codigo).join(', ');
  }

  /** Lo cobrado de la venta (recibos del lote) frente al precio. */
  pagoTexto(l: LoteMineral): string | null {
    const v = l.venta;
    if (!v) return null;
    if (v.montoVentaBolivianos == null) {
      return v.cantidadRecibos ? `${v.cantidadRecibos} pago(s) a cuenta` : 'sin precio';
    }
    if (v.cobradoBolivianos >= v.montoVentaBolivianos - 0.005) return 'pagado';
    return v.cobradoBolivianos > 0 ? 'pago parcial' : 'por cobrar';
  }

  readonly fechaFmt = fechaFmt;
}
