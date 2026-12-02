// src/app/pages/contabilidad/valorizaciones-anteriores/valorizaciones-anteriores.component.ts
// Valorizaciones ANTERIORES AL SISTEMA: lotes sin recepción ni valorización
// cargadas, registrados solo con su líquido pagable (ver el diálogo).
import { AnulacionPipe } from 'src/app/shared/pipes/anulacion.pipe';
import { ANCHO_DIALOGO_PAGO } from 'src/app/shared/utils/dialogo.util';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { CambiarKardexLineaDialogComponent } from '../kardex/cambiar-kardex-linea-dialog/cambiar-kardex-linea-dialog.component';
import { ValorizacionAnterior } from '../models/pago-valorizacion.models';
import { PagoValorizacionService } from '../services/pago-valorizacion.service';
import { ValorizacionAnteriorDialogComponent } from './valorizacion-anterior-dialog/valorizacion-anterior-dialog.component';
import {
  CambiarFechaPagoDialogComponent,
  CambiarFechaPagoDialogData,
} from '../components/cambiar-fecha-pago-dialog/cambiar-fecha-pago-dialog.component';

@Component({
  selector: 'app-valorizaciones-anteriores',
  standalone: true,
  imports: [
    AnulacionPipe,
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    MatDialogModule,
  ],
  templateUrl: './valorizaciones-anteriores.component.html',
  styleUrl: './valorizaciones-anteriores.component.scss',
})
export class ValorizacionesAnterioresComponent implements OnInit {
  private readonly pagoService = inject(PagoValorizacionService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly filas = signal<ValorizacionAnterior[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(false);
  readonly busqueda = signal('');
  readonly estado = signal<'' | 'REGISTRADO' | 'ANULADO'>('REGISTRADO');
  readonly page = signal(1);
  readonly limit = signal(20);
  private readonly busqueda$ = new Subject<string>();

  ngOnInit(): void {
    this.busqueda$.pipe(debounceTime(400), distinctUntilChanged()).subscribe(() => {
      this.page.set(1);
      this.cargar();
    });
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.pagoService
      .listarAnteriores({
        q: this.busqueda(),
        estado: this.estado() || undefined,
        page: this.page(),
        limit: this.limit(),
      })
      .subscribe({
        next: (r) => {
          this.filas.set(r.data ?? []);
          this.total.set(r.total ?? 0);
          this.cargando.set(false);
        },
        error: () => {
          this.filas.set([]);
          this.total.set(0);
          this.cargando.set(false);
        },
      });
  }

  onBusqueda(v: string): void {
    this.busqueda.set(v);
    this.busqueda$.next(v);
  }

  onEstado(v: '' | 'REGISTRADO' | 'ANULADO'): void {
    this.estado.set(v);
    this.page.set(1);
    this.cargar();
  }

  onPage(e: PageEvent): void {
    this.page.set(e.pageIndex + 1);
    this.limit.set(e.pageSize);
    this.cargar();
  }

  nueva(): void {
    this.dialog
      .open(ValorizacionAnteriorDialogComponent, { width: ANCHO_DIALOGO_PAGO, maxWidth: '95vw', disableClose: true })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.cargar();
      });
  }

  titular(v: ValorizacionAnterior): string {
    const k = v.kardexTitular;
    if (!k) return '';
    if (k.actorProductivoMinero) return k.actorProductivoMinero.nombre;
    if (k.cliente) return k.cliente.nombre;
    const p = k.persona;
    return p ? [p.nombres, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(' ') : '';
  }

  fecha(iso: string | null | undefined): string {
    if (!iso) return '';
    const [a, m, d] = String(iso).slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  }

  num(v: string | number | null | undefined): number {
    return Number(v ?? 0);
  }

  /** Descuentos de ley del papel (línea DESCUENTO_LEY del pago). */
  descuentoLey(v: ValorizacionAnterior): number {
    return (v.detalles ?? [])
      .filter((d) => d.concepto === 'DESCUENTO_LEY')
      .reduce((s, d) => s + this.num(d.monto), 0);
  }

  /** Anticipo del papel descontado del líquido (detalle ANTICIPO del pago). */
  anticipo(v: ValorizacionAnterior): number {
    return (v.detalles ?? [])
      .filter((d) => d.concepto === 'ANTICIPO')
      .reduce((s, d) => s + this.num(d.monto), 0);
  }

  /** Mueve el pago a otra fecha (caja/banco y kardex con él). */
  cambiarFecha(v: ValorizacionAnterior): void {
    this.dialog
      .open(CambiarFechaPagoDialogComponent, {
        data: { idPago: v.id, codigo: v.codigoOperacion, fecha: v.fecha } as CambiarFechaPagoDialogData,
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((pago) => {
        if (pago) this.cargar();
      });
  }

  /** Se cargó al kardex equivocado: se pasa a otro sin anularla. */
  cambiarKardex(v: ValorizacionAnterior): void {
    this.dialog
      .open(CambiarKardexLineaDialogComponent, {
        data: {
          pago: {
            id: v.id,
            idKardex: String(v.idKardexTitular),
            codigoOperacion: v.codigoOperacion,
            monto: Number(v.montoLiquido),
            fecha: v.fecha,
          },
          codigoActual: v.kardexTitular?.codigo ?? 'su kardex',
        },
        width: '640px',
        maxWidth: '95vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.cargar();
      });
  }

  anular(v: ValorizacionAnterior): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Anular valorización',
          message: `¿Confirmas anular la valorización ${v.codigoOperacion}? Se quitan sus líneas del kardex ${v.kardexTitular?.codigo ?? ''} y, si se le pagó algo, su egreso de caja o banco.`,
          confirmLabel: 'Anular',
          cancelLabel: 'Cancelar',
          tone: 'danger',
          icon: 'block',
        },
      })
      .afterClosed()
      .subscribe((ok: boolean) => {
        if (!ok) return;
        this.pagoService.anular(v.id).subscribe({
          next: () => {
            this.snackBar.open(`Valorización ${v.codigoOperacion} anulada`, 'Cerrar', { duration: 3000 });
            this.cargar();
          },
          error: (err) => {
            const msg = err?.error?.message;
            this.snackBar.open(
              (Array.isArray(msg) ? msg.join(', ') : msg) ?? 'No se pudo anular',
              'Cerrar',
              { duration: 6000 },
            );
          },
        });
      });
  }
}
