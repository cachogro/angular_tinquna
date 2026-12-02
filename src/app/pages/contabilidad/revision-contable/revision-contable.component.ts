import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MaterialModule } from 'src/app/material.module';
import { ConfirmDialogComponent } from 'src/app/shared/components/confirm-dialog/confirm-dialog.component';
import { ItemRevision, ListaRevision } from '../models/revision-contable.models';
import { RevisionContableService } from '../services/revision-contable.service';
import { abrirDetalleRevision } from './revision-dialogos.util';
import { cuandoRegistro, fechaRevision, iconoRevision, irAlOrigen, textoMontos } from './revision-contable.util';

/**
 * Bandeja del contador: operaciones que registraron otros usuarios y esperan
 * que se revise (o corrija) su plan de cuentas.
 */
@Component({
  selector: 'app-revision-contable',
  imports: [MaterialModule],
  templateUrl: './revision-contable.component.html',
  styleUrl: './revision-contable.component.scss',
})
export class RevisionContableComponent implements OnInit {
  private readonly service = inject(RevisionContableService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  readonly datos = signal<ListaRevision | null>(null);
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly usuario = signal<string | null>(null);
  readonly soloSinCuenta = signal(false);
  readonly seleccion = signal<Set<string>>(new Set());
  readonly marcando = signal(false);

  readonly items = computed(() => this.datos()?.items ?? []);
  readonly seleccionados = computed(() => this.items().filter((i) => this.seleccion().has(i.clave)));
  readonly todosMarcados = computed(
    () => this.items().length > 0 && this.seleccionados().length === this.items().length,
  );

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set(null);
    this.service.listar({ usuario: this.usuario(), soloSinCuenta: this.soloSinCuenta() }).subscribe({
      next: (d) => {
        this.datos.set(d);
        this.cargando.set(false);
        // Lo seleccionado que ya no está (lo revisó otra persona) se suelta.
        const claves = new Set(d.items.map((i) => i.clave));
        this.seleccion.update((s) => new Set([...s].filter((c) => claves.has(c))));
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err?.error?.message ?? 'No se pudo cargar la bandeja.');
      },
    });
  }

  filtrarUsuario(usuario: string | null): void {
    this.usuario.set(usuario);
    this.cargar();
  }

  alternarSinCuenta(valor: boolean): void {
    this.soloSinCuenta.set(valor);
    this.cargar();
  }

  alternar(item: ItemRevision): void {
    this.seleccion.update((s) => {
      const n = new Set(s);
      n.has(item.clave) ? n.delete(item.clave) : n.add(item.clave);
      return n;
    });
  }

  alternarTodos(): void {
    this.seleccion.set(this.todosMarcados() ? new Set() : new Set(this.items().map((i) => i.clave)));
  }

  abrir(item: ItemRevision): void {
    abrirDetalleRevision(this.dialog, item).subscribe((r) => {
      if (r === 'revisado' || r === 'cambio') this.cargar();
    });
  }

  verOrigen(item: ItemRevision): void {
    if (!irAlOrigen(this.router, item)) this.abrir(item);
  }

  marcar(items: ItemRevision[]): void {
    if (!items.length) return;
    const conFaltas = items.filter((i) => i.sinCuenta > 0).length;
    const hacer = () => {
      this.marcando.set(true);
      this.service.marcarRevisado(items).subscribe({
        next: () => {
          this.marcando.set(false);
          this.snackBar.open(
            items.length === 1 ? 'Listo: quedó revisado.' : `Listo: ${items.length} operaciones revisadas.`,
            'Cerrar',
            { duration: 2500 },
          );
          this.cargar();
        },
        error: (err) => {
          this.marcando.set(false);
          this.snackBar.open(err?.error?.message ?? 'No se pudo marcar.', 'Cerrar', { duration: 4000 });
          this.cargar();
        },
      });
    };
    if (!conFaltas) {
      hacer();
      return;
    }
    this.dialog
      .open(ConfirmDialogComponent, {
        data: {
          title: 'Hay cuentas sin asignar',
          message:
            conFaltas === 1
              ? 'Una de estas operaciones tiene movimientos sin plan de cuentas. ¿Deseas marcarla como revisada igual?'
              : `${conFaltas} de estas operaciones tienen movimientos sin plan de cuentas. ¿Deseas marcarlas como revisadas igual?`,
          confirmLabel: 'Marcar igual',
          cancelLabel: 'Volver',
          icon: 'warning',
        },
      })
      .afterClosed()
      .subscribe((ok) => ok && hacer());
  }

  icono = iconoRevision;
  montos = (i: ItemRevision) => textoMontos(i.montos);
  cuando = (i: ItemRevision) => cuandoRegistro(i.fechaRegistro);

  /** Cuentas asignadas en la operación (sin repetir), para verlas sin abrir el detalle. */
  cuentas(i: ItemRevision): string[] {
    return [...new Set(i.filas.map((f) => f.planCuentas).filter((c): c is string => !!c))];
  }
  fecha = (i: ItemRevision) => fechaRevision(i.fecha);
}
